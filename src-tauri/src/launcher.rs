use anyhow::{Context, Result};
use chrono::Local;
use regex::Regex;
use std::collections::VecDeque;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use crate::config::{
    resolve_cache_dir, resolve_data_dir, resolve_title_data_dir, save_config,
};
use crate::crash::diagnose_exit;
use crate::hardware::CREATE_NO_WINDOW;
use crate::ini::{read_native_settings, sync_options_ini, write_native_settings};
use crate::models::{CrashDiagnosis, LauncherConfig, LogLineEvent, ProcessStatus};

const MAX_LOG_BUFFER: usize = 600;
const SWITCH_PRO_SDL_MAPPING: &str = "0500b7e67e0500000920000000006803,Nintendo Switch Pro Controller,a:b1,b:b0,back:b4,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,dpup:h0.1,guide:b5,leftshoulder:b9,leftstick:b7,lefttrigger:a4,leftx:a0,lefty:a1,rightshoulder:b10,rightstick:b8,righttrigger:a5,rightx:a2,righty:a3,start:b6,x:b3,y:b2,misc1:b11,\n0300b7e67e0500000920000000006803,Nintendo Switch Pro Controller,a:b1,b:b0,back:b4,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,dpup:h0.1,guide:b5,leftshoulder:b9,leftstick:b7,lefttrigger:a4,leftx:a0,lefty:a1,rightshoulder:b10,rightstick:b8,righttrigger:a5,rightx:a2,righty:a3,start:b6,x:b3,y:b2,misc1:b11,";

pub struct LauncherRuntimeState {
    pub running: bool,
    pub pid: Option<u32>,
    pub mode: String,
    pub started_at: Option<String>,
    pub shader_percent: Option<f32>,
    pub shader_done: bool,
    pub status_line: String,
    pub last_exit_code: Option<i32>,
    pub log_path: String,
    pub log_lines: VecDeque<LogLineEvent>,
    pub last_crash: Option<CrashDiagnosis>,
}

impl Default for LauncherRuntimeState {
    fn default() -> Self {
        Self {
            running: false,
            pid: None,
            mode: "idle".into(),
            started_at: None,
            shader_percent: None,
            shader_done: false,
            status_line: String::new(),
            last_exit_code: None,
            log_path: String::new(),
            log_lines: VecDeque::with_capacity(MAX_LOG_BUFFER),
            last_crash: None,
        }
    }
}

impl LauncherRuntimeState {
    pub fn snapshot(&self) -> ProcessStatus {
        ProcessStatus {
            running: self.running,
            pid: self.pid,
            mode: self.mode.clone(),
            started_at: self.started_at.clone(),
            shader_percent: self.shader_percent,
            shader_done: self.shader_done,
            status_line: self.status_line.clone(),
            last_exit_code: self.last_exit_code,
            log_path: self.log_path.clone(),
        }
    }
}

pub struct AppState {
    pub config: Mutex<LauncherConfig>,
    pub runtime: Arc<Mutex<LauncherRuntimeState>>,
}

impl AppState {
    pub fn new(config: LauncherConfig) -> Self {
        Self {
            config: Mutex::new(config),
            runtime: Arc::new(Mutex::new(LauncherRuntimeState::default())),
        }
    }
}

fn classify_log_level(line: &str) -> &'static str {
    let u = line.to_ascii_uppercase();
    if u.contains("ERROR") || u.contains("PANIC") || u.contains("EXCEPTION") || u.contains("DEVICE REMOVED") {
        "error"
    } else if u.contains("WARN") || u.contains("ADVISOR") || u.contains("MISSING") {
        "warn"
    } else {
        "info"
    }
}

fn parse_shader_progress(line: &str) -> (Option<f32>, bool) {
    let lower = line.to_ascii_lowercase();
    if lower.contains("every queued one is made") || lower.contains("title gets its input") {
        return (Some(100.0), true);
    }
    if lower.contains("pipeline") || lower.contains("shader") || lower.contains("warm") {
        if let Ok(re_pct) = Regex::new(r"(\d{1,3}(?:\.\d+)?)\s*%") {
            if let Some(cap) = re_pct.captures(line) {
                if let Ok(v) = cap[1].parse::<f32>() {
                    if (0.0..=100.0).contains(&v) {
                        return (Some(v), v >= 100.0);
                    }
                }
            }
        }
        if let Ok(re_frac) = Regex::new(r"\b(\d+)\s*/\s*(\d+)\b") {
            if let Some(cap) = re_frac.captures(line) {
                if let (Ok(cur), Ok(tot)) = (cap[1].parse::<f32>(), cap[2].parse::<f32>()) {
                    if tot >= 10.0 && cur <= tot {
                        let pct = (cur / tot * 100.0).min(100.0);
                        return (Some(pct), cur >= tot);
                    }
                }
            }
        }
    }
    (None, false)
}

/// Launches `larp.exe` using the **Hybrid Smart** strategy:
/// - Keeps F10 settings editable by syncing native INI files (`settings.ini`, `menu_style.ini`)
/// - Only sets `LARP_*` env vars for paths, env-only switches, AMD/Bisect flags, and explicit overrides
pub fn launch_larp(app: &AppHandle, state: &AppState, preload_only: bool) -> Result<ProcessStatus> {
    {
        let rt = state.runtime.lock().unwrap();
        if rt.running {
            anyhow::bail!("larp.exe já está em execução (PID {:?}).", rt.pid);
        }
    }

    let mut cfg = state.config.lock().unwrap().clone();
    let larp_dir = PathBuf::from(cfg.larp_dir.trim());
    let game_dir = PathBuf::from(cfg.game_dir.trim());
    let larp_exe = crate::config::larp_exe(&larp_dir);
    let game_exe = game_dir.join("game_scarlett_master.exe");

    if !larp_exe.is_file() {
        anyhow::bail!("larp.exe não encontrado em {}", larp_exe.display());
    }
    if !game_exe.is_file() {
        anyhow::bail!("game_scarlett_master.exe não encontrado em {}", game_exe.display());
    }

    if let Some((out, root)) = crate::health::source_tree_conflict(&cfg) {
        anyhow::bail!(crate::health::source_tree_message(&out, &root));
    }
    let cache_dir = resolve_cache_dir(&cfg);
    let data_dir = resolve_data_dir(&cfg);
    let title_data_dir = resolve_title_data_dir(&cfg);
    let logs_dir = larp_dir.join("logs");
    let mods_dir = larp_dir.join("mods");

    fs::create_dir_all(&cache_dir)?;
    fs::create_dir_all(&data_dir)?;
    fs::create_dir_all(&title_data_dir)?;
    fs::create_dir_all(&logs_dir)?;
    let _ = fs::create_dir_all(&mods_dir);

    // Hybrid sync: apply input preset into menu_style.ini (so F10 remains live-editable!)
    let mut native = read_native_settings(&title_data_dir);
    match cfg.input_preset.as_str() {
        "kbm" => {
            native.menu_controls = "mnk".into();
            native.menu_prompts = "keys".into();
        }
        "xbox" => {
            native.menu_controls = "pad".into();
            native.menu_prompts = "xbox".into();
        }
        "playstation" => {
            native.menu_controls = "pad".into();
            native.menu_prompts = "playstation".into();
            native.menu_ds_triggers = "1".into();
        }
        _ => {} // "auto" leaves user's F10 settings untouched
    }
    if !cfg.pipeline_cache_dir.trim().is_empty() {
        native.pipeline_cache_dir = cfg.pipeline_cache_dir.trim().to_owned();
    }
    let _ = write_native_settings(&title_data_dir, &native);
    let _ = sync_options_ini(&larp_dir, &native.frame_rate, cfg.env_options.stream_budget_mb);

    // Build clean command (strip any stale inherited LARP_* variables just like launch.ps1)
    let mut cmd = Command::new(&larp_exe);
    cmd.current_dir(&larp_dir);
    cmd.env_clear();
    for (k, v) in std::env::vars_os() {
        let key_str = k.to_string_lossy();
        if !key_str.to_ascii_uppercase().starts_with("LARP_") {
            cmd.env(k, v);
        }
    }

    let bin_dir = larp_dir.join("bin");
    // Mandatory path variables
    cmd.env("LARP_GAME_DIR", &game_dir);
    cmd.env("LARP_CACHE_DIR", &cache_dir);
    cmd.env("LARP_DATA_DIR", &data_dir);
    let dlss_dir = bin_dir.join("dlss");
    if dlss_dir.is_dir() {
        cmd.env("LARP_DLSS_PATH", &dlss_dir);
    }
    let fsr_dir = bin_dir.join("fsr");
    if fsr_dir.is_dir() {
        cmd.env("LARP_FSR_PATH", &fsr_dir);
    }
    let shader_replace = bin_dir.join("shader-replace");
    if cfg.bisect_options.disable_shader_replace {
        cmd.env("LARP_SHADER_REPLACE", "0");
    } else if shader_replace.is_dir() {
        cmd.env("LARP_SHADER_REPLACE", &shader_replace);
    }
    let controls_ini = larp_dir.join("controls.ini");
    if controls_ini.is_file() {
        cmd.env("LARP_CONTROLS_INI", &controls_ini);
    }
    if !cfg.pipeline_cache_dir.trim().is_empty() {
        cmd.env("LARP_PIPELINE_CACHE_DIR", cfg.pipeline_cache_dir.trim());
    }

    // Env-only options (do NOT override settings.ini / menu_style.ini unless env-only!)
    let env = &cfg.env_options;
    if env.skip_intro_bink {
        cmd.env("LARP_SKIP_INTRO", "1");
    }
    if env.skip_bink != "0" && !env.skip_bink.is_empty() {
        cmd.env("LARP_SKIP_BINK", &env.skip_bink);
    }
    if env.dark_title != "auto" && !env.dark_title.is_empty() {
        cmd.env("LARP_DARK_TITLE", &env.dark_title);
    }
    if env.no_tearing {
        cmd.env("LARP_NO_TEARING", "1");
    }
    if env.hdr {
        cmd.env("LARP_HDR", "1");
        if let Some(nits) = env.hdr_max_nits {
            cmd.env("LARP_HDR_MAX_NITS", nits.to_string());
        }
        if let Some(pw) = env.hdr_paper_white {
            cmd.env("LARP_HDR_PAPER_WHITE", pw.to_string());
        }
    }
    if !env.fg_hudless {
        cmd.env("LARP_FG_HUDLESS", "0");
    }
    if !env.fg_pace_made {
        cmd.env("LARP_FG_PACE_MADE", "0");
    }
    if !env.reflex_sleep {
        cmd.env("LARP_REFLEX_SLEEP", "0");
    }
    if !env.mfg_unlocker_dll.trim().is_empty() {
        cmd.env("LARP_MFG_UNLOCKER_DLL", env.mfg_unlocker_dll.trim());
    }
    if !env.streamline_dir.trim().is_empty() {
        cmd.env("LARP_STREAMLINE_DIR", env.streamline_dir.trim());
    }
    if !env.dittosr_dir.trim().is_empty() {
        cmd.env("LARP_DITTOSR_PATH", env.dittosr_dir.trim());
    }
    if env.dlss_log {
        cmd.env("LARP_DLSS_LOG", "1");
    }

    // Input & DualSense env-only
    if env.mouse_camera == "stick" {
        cmd.env("LARP_MOUSE_CAMERA", "stick");
    } else if cfg.input_preset == "kbm" {
        cmd.env("LARP_MOUSE_CAMERA", "direct");
    }
    if !env.mouse_camera_sens.trim().is_empty() {
        cmd.env("LARP_MOUSE_CAMERA_SENS", env.mouse_camera_sens.trim());
    }
    match env.map_mouse.as_str() {
        "0" => {
            cmd.env("LARP_MAP_MOUSE", "0");
        }
        "wheel" => {
            cmd.env("LARP_MAP_MOUSE", "wheel");
        }
        _ => {}
    }
    if env.map_wheel_invert {
        cmd.env("LARP_MAP_WHEEL_INVERT", "1");
    }
    if env.ds_haptics == "0" || env.ds_haptics == "1" {
        cmd.env("LARP_DS_HAPTICS", &env.ds_haptics);
    }
    if !env.haptics_gain_db.trim().is_empty() && env.haptics_gain_db.trim() != "8.0" {
        cmd.env("LARP_HAPTICS_GAIN_DB", env.haptics_gain_db.trim());
    }
    if !env.ds_lightbar.trim().is_empty() {
        cmd.env("LARP_DS_LIGHTBAR", env.ds_lightbar.trim());
    }
    if env.ds_trigger_rumble == "wall" {
        cmd.env("LARP_DS_TRIGGER_RUMBLE", "wall");
    }
    if env.sdl_switch_pro_nintendo_layout {
        cmd.env("SDL_GAMECONTROLLERCONFIG", SWITCH_PRO_SDL_MAPPING);
    }

    // Performance & Memory env-only
    if env.preload_threads != "auto" && !env.preload_threads.trim().is_empty() {
        cmd.env("LARP_PRELOAD_THREADS", env.preload_threads.trim());
    }
    if env.pipeline_hold_priority == "normal" {
        cmd.env("LARP_PIPELINE_HOLD_PRIORITY", "normal");
    }
    if !env.keep_drawn_pipelines {
        cmd.env("LARP_KEEP_DRAWN_PIPELINES", "0");
    }
    if let Some(ms) = env.pipeline_wait_ms.filter(|&v| v > 0) {
        cmd.env("LARP_PIPELINE_WAIT_MS", ms.to_string());
    }
    if let Some(mb) = env.kept_mips_mb {
        cmd.env("LARP_KEPT_MIPS_MB", mb.to_string());
    }
    if env.descriptor_stripes == "1" || env.descriptor_stripes == "2" {
        cmd.env("LARP_DESCRIPTOR_STRIPES", &env.descriptor_stripes);
    }
    if env.audio_lock {
        cmd.env("LARP_AUDIO_LOCK", "1");
    }
    if env.texture_at_cache {
        cmd.env("LARP_TEXTURE_AT_CACHE", "1");
    }
    if env.copy_memo {
        cmd.env("LARP_COPY_MEMO", "1");
    }
    if let Some(w) = env.dstorage_workers.filter(|&v| v > 0) {
        cmd.env("LARP_DSTORAGE_WORKERS", w.to_string());
    }
    if let Some(mb) = env.dstorage_staging_mb.filter(|&v| v >= 16) {
        cmd.env("LARP_DSTORAGE_STAGING_MB", mb.to_string());
    }
    if let Some(mb) = env.host_ram_floor_mb {
        cmd.env("LARP_HOST_RAM_FLOOR_MB", mb.to_string());
    }
    if let Some(n) = env.ownerless_views {
        cmd.env("LARP_OWNERLESS_VIEWS", n.to_string());
    }
    if env.quad_variant_wait {
        cmd.env("LARP_QUAD_VARIANT_WAIT", "1");
    }

    // Mods & Trainer
    if env.trainer {
        cmd.env("LARP_TRAINER", "1");
    }
    if env.no_mods {
        cmd.env("LARP_NO_MODS", "1");
    }
    if !env.host_name.trim().is_empty() {
        cmd.env("LARP_HOST_NAME", env.host_name.trim());
    }
    if !env.log_filter.trim().is_empty() {
        cmd.env("LARP_LOG", env.log_filter.trim());
    }
    if env.no_advisor {
        cmd.env("LARP_NO_ADVISOR", "1");
    }

    // AMD-specific options
    let amd = &cfg.amd_options;
    if amd.antilag2 {
        cmd.env("LARP_ANTILAG2", "1");
    }
    if amd.no_live_quads != "auto" && !amd.no_live_quads.trim().is_empty() {
        cmd.env("LARP_NO_LIVE_QUADS", amd.no_live_quads.trim());
    }
    if amd.heap_first_lane == "0" || amd.heap_first_lane == "1" {
        cmd.env("LARP_HEAP_FIRST_LANE", &amd.heap_first_lane);
    }
    if !amd.compiler_guard {
        cmd.env("LARP_COMPILER_GUARD", "0");
    }
    if !amd.warm_bad {
        cmd.env("LARP_WARM_BAD", "0");
    }
    if !amd.coherent_views {
        cmd.env("LARP_COHERENT_VIEWS", "0");
    }
    if amd.loop_exit == "0" || amd.loop_exit == "1" {
        cmd.env("LARP_LOOP_EXIT", &amd.loop_exit);
    }
    if amd.join_edges == "0" || amd.join_edges == "1" {
        cmd.env("LARP_JOIN_EDGES", &amd.join_edges);
    }
    if amd.even_pacing {
        cmd.env("LARP_EVEN_PACING", "1");
    }
    if amd.defer_discards {
        cmd.env("LARP_DEFER_DISCARDS", "1");
    }
    if amd.amd_glass_prepass {
        cmd.env("LARP_AMD_GLASS_PREPASS", "1");
    }
    if amd.fsr_auto_exposure == "0" {
        cmd.env("LARP_FSR_AUTO_EXPOSURE", "0");
    }
    if !amd.fsr_pre_exposure.trim().is_empty() {
        cmd.env("LARP_FSR_PRE_EXPOSURE", amd.fsr_pre_exposure.trim());
    }

    // Bisect / Diagnostics options
    let b = &cfg.bisect_options;
    // Automatic GPU diagnostics: armed by a GPU crash, cleared by a clean exit.
    if b.d3d12_dred || (cfg.auto_gpu_diag && gpu_diag_marker().is_file()) {
        cmd.env("LARP_D3D12_DRED", "1");
    }
    if b.d3d12_debug {
        cmd.env("LARP_D3D12_DEBUG", "1");
    }
    if b.disable_agility {
        cmd.env("LARP_AGILITY", "0");
    }
    if b.disable_byte_views {
        cmd.env("LARP_BYTE_VIEWS", "0");
    }
    if b.disable_pipeline_blobs {
        cmd.env("LARP_PIPELINE_BLOBS", "0");
    }
    if b.stacks_at_kill {
        cmd.env("LARP_STACKS_AT_KILL", "1");
    }
    if b.disable_watchdog {
        cmd.env("LARP_TITLE_WATCHDOG", "0");
    }
    if !b.leave_out_hashes.trim().is_empty() {
        cmd.env("LARP_LEAVE_OUT", b.leave_out_hashes.trim());
    }

    // Preload shaders mode (`LARP_PRELOAD=1`)
    if preload_only {
        cmd.env("LARP_PRELOAD", "1");
    }

    // User custom env vars
    for (k, v) in &cfg.custom_env {
        if !k.trim().is_empty() {
            cmd.env(k.trim(), v.trim());
        }
    }

    // CLI arguments
    cmd.arg("run");
    cmd.arg(&game_exe);
    cmd.arg("--execute");
    if env.lock_console_cli {
        cmd.arg("--console");
        cmd.arg(if cfg.console_profile == "series-s" {
            "series-s"
        } else {
            "series-x"
        });
    }
    if let Some(sb) = env.stream_budget_mb.filter(|&v| v > 0) {
        cmd.arg("--stream-budget");
        cmd.arg(sb.to_string());
    }
    if let Some(cb) = env.card_budget_mb.filter(|&v| v > 0) {
        cmd.arg("--card-budget");
        cmd.arg(cb.to_string());
    }
    if b.unimplemented_zero {
        cmd.arg("--unimplemented");
        cmd.arg("zero");
    }
    if cfg.skip_intro_arg {
        cmd.arg("--");
        cmd.arg("-skipToIIS");
    }

    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .with_context(|| format!("falha ao iniciar {}", larp_exe.display()))?;
    let pid = child.id();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let log_path = logs_dir.join("play.log");
    let log_file = Arc::new(Mutex::new(
        File::create(&log_path).with_context(|| format!("criando {}", log_path.display()))?,
    ));

    let started_at = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let mode = if preload_only {
        "preloading".to_owned()
    } else {
        "playing".to_owned()
    };

    // Update config launch counter
    cfg.total_launches = cfg.total_launches.saturating_add(1);
    cfg.last_played_at = Some(started_at.clone());
    *state.config.lock().unwrap() = cfg.clone();
    let _ = save_config(&cfg);

    let status_snapshot = {
        let mut rt = state.runtime.lock().unwrap();
        rt.running = true;
        rt.pid = Some(pid);
        rt.mode = mode;
        rt.started_at = Some(started_at);
        rt.shader_percent = Some(0.0);
        rt.shader_done = false;
        let which = larp_exe.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        rt.status_line = format!("PID {pid} iniciado ({}, {which})", cfg.console_profile);
        rt.last_exit_code = None;
        rt.log_path = log_path.display().to_string();
        rt.log_lines.clear();
        rt.last_crash = None;
        rt.snapshot()
    };
    let _ = app.emit("larp-process-status", &status_snapshot);
    let light_mode = cfg.light_mode_while_playing && !preload_only;

    // Helper to stream lines
    let spawn_reader = |stream: Box<dyn std::io::Read + Send>,
                        runtime: Arc<Mutex<LauncherRuntimeState>>,
                        file: Arc<Mutex<File>>,
                        app_handle: AppHandle| {
        std::thread::spawn(move || {
            let reader = BufReader::new(stream);
            for line in reader.lines().map_while(Result::ok) {
                if let Ok(mut f) = file.lock() {
                    let _ = writeln!(f, "{line}");
                }
                let level = classify_log_level(&line).to_owned();
                let ts = Local::now().format("%H:%M:%S").to_string();
                let ev = LogLineEvent {
                    line: line.clone(),
                    level,
                    timestamp: ts,
                };
                let (pct, done) = parse_shader_progress(&line);
                let mut status_to_emit = None;
                if let Ok(mut rt) = runtime.lock() {
                    if rt.log_lines.len() >= MAX_LOG_BUFFER {
                        rt.log_lines.pop_front();
                    }
                    rt.log_lines.push_back(ev.clone());
                    if pct.is_some() || done {
                        if let Some(p) = pct {
                            rt.shader_percent = Some(p);
                        }
                        if done {
                            rt.shader_done = true;
                            rt.shader_percent = Some(100.0);
                            rt.status_line = "Shaders prontos — entrada liberada".into();
                        }
                        status_to_emit = Some(rt.snapshot());
                    }
                }
                let _ = app_handle.emit("larp-log-line", &ev);
                if let Some(st) = status_to_emit {
                    let _ = app_handle.emit("larp-process-status", &st);
                }
            }
        });
    };

    if let Some(out) = stdout {
        spawn_reader(
            Box::new(out),
            Arc::clone(&state.runtime),
            Arc::clone(&log_file),
            app.clone(),
        );
    }
    if let Some(err) = stderr {
        spawn_reader(
            Box::new(err),
            Arc::clone(&state.runtime),
            Arc::clone(&log_file),
            app.clone(),
        );
    }

    // Waiter thread: monitors exit code and triggers crash diagnosis
    let runtime_arc = Arc::clone(&state.runtime);
    let app_clone = app.clone();
    let title_data_clone = title_data_dir.clone();
    let log_path_clone = log_path.clone();
    std::thread::spawn(move || {
        let exit_code = match child.wait() {
            Ok(status) => status.code().unwrap_or(-1),
            Err(_) => -1,
        };
        let total_ram_mb = {
            let mut sys = sysinfo::System::new();
            sys.refresh_memory();
            sys.total_memory() / (1024 * 1024)
        };
        let diagnosis = diagnose_exit(exit_code, &title_data_clone, &log_path_clone, total_ram_mb);
        // Arm (GPU crash) or clear (clean exit) the next session's GPU diagnostics.
        if is_gpu_crash(exit_code) {
            let _ = fs::write(gpu_diag_marker(), exit_code.to_string());
        } else if exit_code == 0 {
            let _ = fs::remove_file(gpu_diag_marker());
        }

        let snap = {
            let mut rt = runtime_arc.lock().unwrap();
            rt.running = false;
            rt.pid = None;
            rt.mode = "idle".into();
            rt.last_exit_code = Some(exit_code);
            rt.status_line = if exit_code == 0 {
                "Sessão encerrada normalmente (exit 0)".into()
            } else {
                format!("Encerrado com código {exit_code}")
            };
            rt.last_crash = diagnosis.clone();
            rt.snapshot()
        };
        let _ = app_clone.emit("larp-process-status", &snap);
        if let Some(diag) = diagnosis {
            let _ = app_clone.emit("larp-crash-diagnosis", &diag);
        }
        crate::window::restore_ui(&app_clone);
    });

    if light_mode {
        crate::window::hide_ui_for_game(app);
    }

    Ok(status_snapshot)
}

/// DXGI device removed / hung / reset: the crashes DRED explains.
fn is_gpu_crash(code: i32) -> bool {
    matches!(code as u32, 0x887A_0005 | 0x887A_0006 | 0x887A_0007)
}

/// Present while the next session should run with device-removed data.
pub fn gpu_diag_marker() -> PathBuf {
    crate::config::config_file_path().with_file_name("gpu-diag-next")
}

/// Terminates the active `larp.exe` process cleanly via `taskkill`.
pub fn stop_larp(state: &AppState) -> Result<()> {
    let pid = state.runtime.lock().unwrap().pid;
    let Some(pid) = pid else {
        return Ok(());
    };
    let mut cmd = Command::new("taskkill");
    cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.status();
    Ok(())
}

/// Runs `larp.exe zip-logs` and returns the generated zip path.
pub fn run_zip_logs(cfg: &LauncherConfig) -> Result<String> {
    let larp_dir = Path::new(cfg.larp_dir.trim());
    let exe = crate::config::larp_exe(larp_dir);
    if !exe.is_file() {
        anyhow::bail!("larp.exe não encontrado em {}", exe.display());
    }
    let mut cmd = Command::new(&exe);
    cmd.arg("zip-logs");
    cmd.current_dir(larp_dir);
    cmd.env("LARP_DATA_DIR", resolve_data_dir(cfg));
    cmd.env("LARP_CACHE_DIR", resolve_cache_dir(cfg));
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().context("executando larp.exe zip-logs")?;
    let text = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    if !out.status.success() {
        anyhow::bail!("zip-logs falhou: {text}");
    }
    // Extract path to `larp-logs-*.zip`
    let re = Regex::new(r"([A-Za-z]:\\[^\r\n]+larp-logs-\d+\.zip)").ok();
    if let Some(path) = re
        .and_then(|r| r.captures(&text))
        .map(|c| c[1].trim().to_owned())
    {
        return Ok(path);
    }
    // Fallback: latest zip in Larp\logs
    let logs = larp_dir.join("logs");
    if let Ok(rd) = fs::read_dir(&logs) {
        let mut zips: Vec<PathBuf> = rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("larp-logs-") && n.ends_with(".zip"))
            })
            .collect();
        zips.sort();
        if let Some(last) = zips.pop() {
            return Ok(last.display().to_string());
        }
    }
    Ok(text.trim().to_owned())
}

/// Runs `larp.exe nv-profile --mb <1024|2048>` (or `--remove`) with UAC elevation.
pub fn apply_nv_profile_elevated(larp_dir: &Path, mb: Option<u32>, remove: bool) -> Result<()> {
    let exe = larp_dir.join("bin").join("larp.exe");
    if !exe.is_file() {
        anyhow::bail!("larp.exe não encontrado em {}", exe.display());
    }
    let args = if remove {
        "nv-profile --remove".to_owned()
    } else {
        format!("nv-profile --mb {}", mb.unwrap_or(2048))
    };
    let code = crate::shell::run_elevated(&exe, &args).context("solicitando elevação UAC para nv-profile")?;
    if code != 0 {
        anyhow::bail!("Operação nv-profile falhou (código {code})");
    }
    Ok(())
}

/// Opens a folder or selects a file in Windows Explorer.
pub fn open_in_explorer(path: &Path, select_file: bool) -> Result<()> {
    let mut cmd = Command::new("explorer.exe");
    if select_file && path.is_file() {
        cmd.arg(format!("/select,{}", path.display()));
    } else {
        cmd.arg(path);
    }
    cmd.spawn().context("abrindo Explorer")?;
    Ok(())
}

/// Opens Windows Settings -> Graphics Settings.
pub fn open_windows_graphics_settings() -> Result<()> {
    crate::shell::open_graphics_settings()
}

/// Opens an external https URL in the default browser (no `cmd /C start`).
pub fn open_url(url: &str) -> Result<()> {
    crate::shell::open_url(url)
}
