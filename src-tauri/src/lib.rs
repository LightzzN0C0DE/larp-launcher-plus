mod cache;
mod config;
mod crash;
mod hardware;
mod health;
mod ini;
mod launcher;
mod models;
mod ports;
mod report;
mod shell;
mod mods;
mod saves;
mod saveimport;
mod selfupdate;
mod updater;
mod window;

use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

use crate::config::{
    load_config, read_build_info, resolve_title_data_dir, save_config,
};
use crate::hardware::collect_hardware_info;
use crate::health::evaluate_health;
use crate::ini::{
    classic_pc_bindings, export_f10_bundle, import_f10_bundle, read_controls_ini,
    read_native_settings, sync_options_ini, write_controls_ini, write_native_settings,
};
use crate::launcher::{
    apply_nv_profile_elevated, launch_larp, open_in_explorer, open_url,
    open_windows_graphics_settings, run_zip_logs, stop_larp, AppState,
};
use crate::models::{
    BuildInfo, CacheOverview, ControlsConfig, CrashDiagnosis, HardwareInfo, HealthReport,
    LauncherConfig, LogLineEvent, ModsOverview, NativeLarpSettings, ProcessStatus,
    ReleaseAssetInfo, ReleaseInfo, SaveBackupItem, SavesOverview,
};

fn err_str(e: anyhow::Error) -> String {
    format!("{e:#}")
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> LauncherConfig {
    state.config.lock().unwrap().clone()
}

#[tauri::command]
fn update_config(state: State<'_, AppState>, config: LauncherConfig) -> Result<LauncherConfig, String> {
    save_config(&config).map_err(err_str)?;
    *state.config.lock().unwrap() = config.clone();
    Ok(config)
}

#[tauri::command]
fn get_build_info(state: State<'_, AppState>) -> BuildInfo {
    let cfg = state.config.lock().unwrap().clone();
    read_build_info(Path::new(cfg.larp_dir.trim()))
}

#[tauri::command]
async fn get_hardware_and_health(
    state: State<'_, AppState>,
) -> Result<(HardwareInfo, HealthReport), String> {
    let cfg = state.config.lock().unwrap().clone();
    let larp_dir = PathBuf::from(cfg.larp_dir.trim());
    let pipelines_dir = cache::resolve_pipelines_dir(&cfg);
    tokio::task::spawn_blocking(move || {
        let hw = collect_hardware_info(&larp_dir, &pipelines_dir);
        let report = evaluate_health(&cfg, &hw);
        (hw, report)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_native_settings(state: State<'_, AppState>) -> NativeLarpSettings {
    let cfg = state.config.lock().unwrap().clone();
    read_native_settings(&resolve_title_data_dir(&cfg))
}

#[tauri::command]
fn save_native_settings(
    state: State<'_, AppState>,
    settings: NativeLarpSettings,
) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    write_native_settings(&resolve_title_data_dir(&cfg), &settings).map_err(err_str)?;
    if !cfg.larp_dir.trim().is_empty() {
        let _ = sync_options_ini(
            Path::new(cfg.larp_dir.trim()),
            &settings.frame_rate,
            cfg.env_options.stream_budget_mb,
        );
    }
    Ok(())
}

#[tauri::command]
fn get_controls(state: State<'_, AppState>) -> ControlsConfig {
    let cfg = state.config.lock().unwrap().clone();
    read_controls_ini(Path::new(cfg.larp_dir.trim()))
}

#[tauri::command]
fn save_controls(state: State<'_, AppState>, controls: ControlsConfig) -> Result<ControlsConfig, String> {
    let cfg = state.config.lock().unwrap().clone();
    let larp_dir = Path::new(cfg.larp_dir.trim());
    write_controls_ini(larp_dir, &controls).map_err(err_str)?;
    Ok(read_controls_ini(larp_dir))
}

#[tauri::command]
fn get_controls_preset(preset: String) -> ControlsConfig {
    let mut cfg = ControlsConfig::default();
    if preset.eq_ignore_ascii_case("classic") {
        cfg.profile = "classic".into();
        cfg.bindings = classic_pc_bindings();
    } else {
        cfg.profile = "modern".into();
    }
    cfg
}

#[tauri::command]
fn export_settings_file(state: State<'_, AppState>, dest_path: String) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    let native = read_native_settings(&resolve_title_data_dir(&cfg));
    let controls = read_controls_ini(Path::new(cfg.larp_dir.trim()));
    export_f10_bundle(Path::new(&dest_path), &native, &controls).map_err(err_str)
}

#[tauri::command]
fn import_settings_file(
    state: State<'_, AppState>,
    src_path: String,
) -> Result<(NativeLarpSettings, ControlsConfig, usize), String> {
    let cfg = state.config.lock().unwrap().clone();
    import_f10_bundle(
        Path::new(&src_path),
        &resolve_title_data_dir(&cfg),
        Path::new(cfg.larp_dir.trim()),
    )
    .map_err(err_str)
}

#[tauri::command]
fn start_game(
    app: AppHandle,
    state: State<'_, AppState>,
    preload_only: bool,
) -> Result<ProcessStatus, String> {
    launch_larp(&app, &state, preload_only).map_err(err_str)
}

#[tauri::command]
fn stop_game(state: State<'_, AppState>) -> Result<(), String> {
    stop_larp(&state).map_err(err_str)
}

#[tauri::command]
fn get_process_status(state: State<'_, AppState>) -> ProcessStatus {
    state.runtime.lock().unwrap().snapshot()
}

#[tauri::command]
fn get_log_buffer(state: State<'_, AppState>) -> Vec<LogLineEvent> {
    state
        .runtime
        .lock()
        .unwrap()
        .log_lines
        .iter()
        .cloned()
        .collect()
}

#[tauri::command]
fn read_disk_play_log(state: State<'_, AppState>, max_lines: Option<usize>) -> Vec<String> {
    let cfg = state.config.lock().unwrap().clone();
    let path = Path::new(cfg.larp_dir.trim()).join("logs").join("play.log");
    let Ok(bytes) = std::fs::read(&path) else {
        return Vec::new();
    };
    let text = ini::decode_text(&bytes);
    let lines: Vec<String> = text.lines().map(str::to_owned).collect();
    let limit = max_lines.unwrap_or(500);
    if lines.len() > limit {
        lines[lines.len() - limit..].to_vec()
    } else {
        lines
    }
}

#[tauri::command]
fn get_last_crash(state: State<'_, AppState>) -> Option<CrashDiagnosis> {
    state.runtime.lock().unwrap().last_crash.clone()
}

#[tauri::command]
async fn create_zip_logs(state: State<'_, AppState>) -> Result<String, String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || run_zip_logs(&cfg).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn apply_nv_profile(
    state: State<'_, AppState>,
    mb: Option<u32>,
    remove: bool,
) -> Result<(), String> {
    let larp_dir = PathBuf::from(state.config.lock().unwrap().larp_dir.trim());
    tokio::task::spawn_blocking(move || apply_nv_profile_elevated(&larp_dir, mb, remove).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn get_mods_overview(state: State<'_, AppState>) -> ModsOverview {
    let cfg = state.config.lock().unwrap().clone();
    mods::scan_mods_and_runtimes(Path::new(cfg.larp_dir.trim()))
}

#[tauri::command]
fn toggle_mod_enabled(path: String, enabled: bool) -> Result<(), String> {
    mods::toggle_mod(&path, enabled).map_err(err_str)
}

#[tauri::command]
fn install_mod_file(state: State<'_, AppState>, source_file: String) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    mods::add_mod_file(Path::new(cfg.larp_dir.trim()), &source_file).map_err(err_str)
}

#[tauri::command]
fn remove_mod_file(path: String) -> Result<(), String> {
    mods::delete_mod_file(&path).map_err(err_str)
}

#[tauri::command]
async fn get_saves_info(state: State<'_, AppState>) -> Result<SavesOverview, String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || saves::get_saves_overview(&cfg))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn backup_saves(
    state: State<'_, AppState>,
    label: Option<String>,
) -> Result<SaveBackupItem, String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || {
        saves::create_save_backup(&cfg, label.as_deref()).map_err(err_str)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn restore_saves(state: State<'_, AppState>, zip_path: String) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || saves::restore_save_backup(&cfg, &zip_path).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

/// What putting the chosen save (zip or folder) in the active port would do.
#[tauri::command]
async fn inspect_save_import(
    state: State<'_, AppState>,
    path: String,
) -> Result<saveimport::SaveImportPlan, String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || saveimport::inspect(&cfg, Path::new(&path)).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

/// Puts the chosen save in the active port (backup first). Returns the backup name.
#[tauri::command]
async fn apply_save_import(state: State<'_, AppState>, path: String) -> Result<Option<String>, String> {
    if state.runtime.lock().unwrap().running {
        return Err("Feche o jogo antes de trocar o save.".into());
    }
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || {
        saveimport::apply(&cfg, Path::new(&path)).map(|(_, b)| b).map_err(err_str)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn migrate_saves(state: State<'_, AppState>, source_folder: String) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || {
        saves::migrate_saves_from(&cfg, &source_folder).map_err(err_str)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_cache_info(state: State<'_, AppState>) -> Result<CacheOverview, String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || cache::get_cache_overview(&cfg))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn remove_blob_folder(state: State<'_, AppState>, folder_name: String) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || cache::delete_blob_folder(&cfg, &folder_name).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn clear_cache_data(state: State<'_, AppState>, include_shaders: bool) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || cache::clear_cache(&cfg, include_shaders).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_defender_exclusion(state: State<'_, AppState>, add: bool) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || cache::toggle_defender_exclusion(&cfg, add).map_err(err_str))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn get_defender_command(state: State<'_, AppState>, add: bool) -> String {
    let cfg = state.config.lock().unwrap().clone();
    cache::defender_command_text(&cfg, add)
}

/// Builds the scrubbed report and returns it verbatim for the player to review.
#[tauri::command]
async fn prepare_log_report(
    state: State<'_, AppState>,
    note: Option<String>,
    contact: Option<String>,
) -> Result<report::ReportPreview, String> {
    let cfg = state.config.lock().unwrap().clone();
    let (crash, exit_code) = {
        let rt = state.runtime.lock().unwrap();
        (rt.last_crash.clone(), rt.last_exit_code)
    };
    tokio::task::spawn_blocking(move || {
        report::prepare_report(&cfg, crash.as_ref(), exit_code, note.as_deref().unwrap_or(""), contact.as_deref().unwrap_or("")).map_err(err_str)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sends the JSON the player reviewed. Only called after explicit consent in the UI.
#[tauri::command]
async fn send_log_report(
    state: State<'_, AppState>,
    reviewed_json: String,
    consent: bool,
) -> Result<report::ReportSent, String> {
    if !consent {
        return Err("Marque a caixa de consentimento antes de enviar.".into());
    }
    let cfg = state.config.lock().unwrap().clone();
    report::send_report(&cfg, &reviewed_json).await.map_err(err_str)
}

#[tauri::command]
async fn check_launcher_update() -> Result<Option<selfupdate::LauncherUpdate>, String> {
    selfupdate::check().await.map_err(err_str)
}

/// Swaps in the new launcher exe and restarts. Refused while the game runs.
#[tauri::command]
async fn apply_launcher_update(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if state.runtime.lock().unwrap().running {
        return Err("Feche o jogo antes de atualizar o launcher.".into());
    }
    // Looked up again here: the URL and hash never come from the UI.
    let update = selfupdate::check()
        .await
        .map_err(err_str)?
        .ok_or("Nenhuma versão nova do launcher.")?;
    let exe = selfupdate::apply(&update).await.map_err(err_str)?;
    let dir = exe.parent().map(|d| d.to_path_buf()).unwrap_or_default();
    std::process::Command::new(&exe)
        .current_dir(dir)
        .spawn()
        .map_err(|e| format!("launcher atualizado, mas não consegui reabrir: {e}"))?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn check_releases() -> Result<Vec<ReleaseInfo>, String> {
    updater::fetch_releases().await.map_err(err_str)
}

/// With `target_dir`, installs the FULL package as a new port there and makes
/// it the active one; without, updates the active port.
#[tauri::command]
async fn install_release(
    app: AppHandle,
    state: State<'_, AppState>,
    asset: ReleaseAssetInfo,
    target_dir: Option<String>,
) -> Result<BuildInfo, String> {
    if state.runtime.lock().unwrap().running {
        return Err("Feche o jogo antes de aplicar uma atualização.".into());
    }
    let cfg = state.config.lock().unwrap().clone();
    let target = target_dir.filter(|t| !t.trim().is_empty()).map(PathBuf::from);
    let build = updater::download_and_apply_release(&app, &cfg, asset, target.clone())
        .await
        .map_err(err_str)?;
    if let Some(t) = target {
        activate_port(&state, &t)?;
    }
    Ok(build)
}

/// Installs a larp zip from disk as a new port in `target_dir` and activates it.
#[tauri::command]
async fn install_local_port(
    app: AppHandle,
    state: State<'_, AppState>,
    zip_path: String,
    target_dir: String,
) -> Result<BuildInfo, String> {
    if state.runtime.lock().unwrap().running {
        return Err("Feche o jogo antes de instalar um port.".into());
    }
    let target = PathBuf::from(target_dir.trim());
    let (zip, t) = (PathBuf::from(zip_path), target.clone());
    let build = tokio::task::spawn_blocking(move || updater::install_local_zip(&app, &zip, &t))
        .await
        .map_err(|e| e.to_string())?
        .map_err(err_str)?;
    activate_port(&state, &target)?;
    Ok(build)
}

fn activate_port(state: &State<'_, AppState>, dir: &Path) -> Result<(), String> {
    let mut cfg = state.config.lock().unwrap();
    ports::remember_and_activate(&mut cfg, dir);
    save_config(&cfg).map_err(err_str)
}

/// The ports on this PC (saved, active and found in the usual folders).
#[tauri::command]
async fn list_ports(state: State<'_, AppState>) -> Result<Vec<ports::PortInfo>, String> {
    let cfg = state.config.lock().unwrap().clone();
    tokio::task::spawn_blocking(move || ports::list_ports(&cfg))
        .await
        .map_err(|e| e.to_string())
}

/// Switches to (and remembers) a port folder; accepts the folder or its parent.
#[tauri::command]
fn use_port(state: State<'_, AppState>, dir: String) -> Result<LauncherConfig, String> {
    if state.runtime.lock().unwrap().running {
        return Err("Feche o jogo antes de trocar de port.".into());
    }
    let root = ports::larp_root_in(Path::new(dir.trim()))
        .ok_or("Essa pasta não tem um larp (bin\\larp.exe). Escolha a pasta do port, a que tem bin\\ dentro.")?;
    activate_port(&state, &root)?;
    Ok(state.config.lock().unwrap().clone())
}

/// Takes a port off the player's list (files stay on disk).
#[tauri::command]
fn forget_port(state: State<'_, AppState>, dir: String) -> Result<LauncherConfig, String> {
    let mut cfg = state.config.lock().unwrap();
    let key = dir.trim().to_ascii_lowercase();
    cfg.ports.retain(|p| p.trim().to_ascii_lowercase() != key);
    save_config(&cfg).map_err(err_str)?;
    Ok(cfg.clone())
}

#[tauri::command]
fn default_ports_root() -> String {
    ports::default_ports_root().to_string_lossy().into_owned()
}

#[tauri::command]
async fn list_launcher_releases() -> Result<Vec<selfupdate::LauncherRelease>, String> {
    selfupdate::list().await.map_err(err_str)
}

#[tauri::command]
fn open_path(path: String, select_file: bool) -> Result<(), String> {
    open_in_explorer(Path::new(&path), select_file).map_err(err_str)
}

#[tauri::command]
fn open_graphics_settings() -> Result<(), String> {
    open_windows_graphics_settings().map_err(err_str)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    open_url(&url).map_err(err_str)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_cfg = load_config();
    selfupdate::cleanup_old();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::new(initial_cfg))
        .invoke_handler(tauri::generate_handler![
            get_config,
            update_config,
            install_local_port,
            inspect_save_import,
            apply_save_import,
            list_ports,
            use_port,
            forget_port,
            default_ports_root,
            list_launcher_releases,
            get_build_info,
            get_hardware_and_health,
            get_native_settings,
            save_native_settings,
            get_controls,
            save_controls,
            get_controls_preset,
            export_settings_file,
            import_settings_file,
            start_game,
            stop_game,
            get_process_status,
            get_log_buffer,
            read_disk_play_log,
            get_last_crash,
            create_zip_logs,
            apply_nv_profile,
            get_mods_overview,
            toggle_mod_enabled,
            install_mod_file,
            remove_mod_file,
            get_saves_info,
            backup_saves,
            restore_saves,
            migrate_saves,
            get_cache_info,
            remove_blob_folder,
            clear_cache_data,
            set_defender_exclusion,
            get_defender_command,
            prepare_log_report,
            send_log_report,
            check_launcher_update,
            apply_launcher_update,
            check_releases,
            install_release,
            open_path,
            open_graphics_settings,
            open_external_url,
        ])
        .build(tauri::generate_context!())
        .expect("error while building LARP Launcher Plus")
        .run(|_app, event| {
            // Keep running (headless) while the UI is closed for the game.
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                if code.is_none() && window::ui_hidden_for_game() {
                    api.prevent_exit();
                }
            }
        });
}
