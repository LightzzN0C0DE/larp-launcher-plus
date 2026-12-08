use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeMap;

/// Accepts both legacy boolean `mapMouse` (`true` -> `"on"`, `false` -> `"0"`)
/// and v1.2.3 string values (`"on"` | `"wheel"` | `"0"`).
fn deserialize_map_mouse<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum BoolOrString {
        Bool(bool),
        Str(String),
    }
    match BoolOrString::deserialize(deserializer)? {
        BoolOrString::Bool(true) => Ok("on".to_owned()),
        BoolOrString::Bool(false) => Ok("0".to_owned()),
        BoolOrString::Str(s) => Ok(s),
    }
}

/// Persistent launcher configuration (stored in %LOCALAPPDATA%\larp-launcher\config.json
/// or beside the executable in portable mode).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct LauncherConfig {
    pub ui_language: String, // "pt-BR" | "en"
    pub larp_dir: String,
    pub game_dir: String,
    pub custom_cache_dir: String,
    pub custom_data_dir: String,
    pub pipeline_cache_dir: String,
    pub update_channel: String, // "auto" | "nvidia" | "amd"
    /// Where larp builds come from: "official" (larpcity) or "plus" (our fork).
    pub larp_source: String,
    /// Larp builds ("ports") the player added or installed; `larp_dir` is the active one.
    pub ports: Vec<String>,
    /// Check for a new launcher release at start and install it (verified).
    pub launcher_auto_update: bool,
    /// After a GPU crash (device removed/hung/reset), turn on larp's
    /// device-removed data (LARP_D3D12_DRED) until a session ends cleanly,
    /// so the next report names the faulting command. Off in normal play.
    pub auto_gpu_diag: bool,
    /// The old VRAM presets' fixed stream budget / kept mips were cleared
    /// once (they starved texture streaming); see config::undo_old_presets.
    pub presets_v2: bool,
    pub console_profile: String, // "series-x" | "series-s"
    pub input_preset: String,    // "auto" | "kbm" | "xbox" | "playstation"
    pub skip_intro_arg: bool,    // passes `-- -skipToIIS`
    /// Close the launcher UI while the game runs (keeps only the small Rust process).
    pub light_mode_while_playing: bool,
    pub close_to_tray_unused: bool,
    pub env_options: EnvOptions,
    pub bisect_options: BisectOptions,
    pub amd_options: AmdOptions,
    pub custom_env: BTreeMap<String, String>,
    pub last_exit_code: Option<i32>,
    pub last_played_at: Option<String>,
    pub total_launches: u64,
}

impl Default for LauncherConfig {
    fn default() -> Self {
        Self {
            ui_language: "pt-BR".to_owned(),
            larp_dir: String::new(),
            game_dir: String::new(),
            custom_cache_dir: String::new(),
            custom_data_dir: String::new(),
            pipeline_cache_dir: String::new(),
            update_channel: "auto".to_owned(),
            larp_source: "official".to_owned(),
            ports: Vec::new(),
            launcher_auto_update: true,
            auto_gpu_diag: true,
            presets_v2: false,
            console_profile: "series-x".to_owned(),
            input_preset: "auto".to_owned(),
            skip_intro_arg: true,
            light_mode_while_playing: true,
            close_to_tray_unused: false,
            env_options: EnvOptions::default(),
            bisect_options: BisectOptions::default(),
            amd_options: AmdOptions::default(),
            custom_env: BTreeMap::new(),
            last_exit_code: None,
            last_played_at: None,
            total_launches: 0,
        }
    }
}

/// Environment-only & startup options that do not lock F10 live settings unnecessarily.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EnvOptions {
    // CLI budgets (empty = default)
    pub stream_budget_mb: Option<u64>,
    pub card_budget_mb: Option<u64>,
    pub lock_console_cli: bool, // if true passes --console on CLI

    // Video / Presentation env-only
    pub skip_intro_bink: bool,   // LARP_SKIP_INTRO=1
    pub skip_bink: String,       // "0" | "1" | "all"
    pub dark_title: String,      // "auto" | "1" | "0"
    pub no_tearing: bool,        // LARP_NO_TEARING=1 (v1.2.3, #1397)
    pub hdr: bool,               // LARP_HDR=1
    pub hdr_max_nits: Option<u32>,
    pub hdr_paper_white: Option<u32>,
    pub fg_hudless: bool,        // default true; false => LARP_FG_HUDLESS=0
    pub fg_pace_made: bool,      // default true; false => LARP_FG_PACE_MADE=0
    pub reflex_sleep: bool,      // default true; false => LARP_REFLEX_SLEEP=0
    pub mfg_unlocker_dll: String,
    pub streamline_dir: String,
    pub dittosr_dir: String,
    pub dlss_log: bool,

    // Input / DualSense / SDL env-only
    pub mouse_camera: String,       // "direct" | "stick"
    pub mouse_camera_sens: String,  // default "" (0.0015)
    #[serde(deserialize_with = "deserialize_map_mouse")]
    pub map_mouse: String,          // "on" | "wheel" | "0" (v1.2.3, #1580)
    pub map_wheel_invert: bool,     // LARP_MAP_WHEEL_INVERT=1
    pub ds_haptics: String,         // "auto" | "1" | "0"
    pub haptics_gain_db: String,    // default "8.0"
    pub ds_lightbar: String,        // "" (dynamic) | "off" | "red" | "amber" | "magenta" | "white" | "#RRGGBB"
    pub ds_trigger_rumble: String,  // "dynamic" | "wall"
    pub sdl_switch_pro_nintendo_layout: bool,

    // Performance & Memory
    pub preload_threads: String,        // "auto" | "low" | "medium" | "high" | "max" | "1".."32"
    pub pipeline_hold_priority: String, // "below" | "normal"
    pub keep_drawn_pipelines: bool,     // default true; false => LARP_KEEP_DRAWN_PIPELINES=0
    pub pipeline_wait_ms: Option<u32>,  // e.g. 8
    pub kept_mips_mb: Option<u32>,      // e.g. 512
    pub descriptor_stripes: String,     // "0" | "1" | "2" (v1.2.3, #1064)
    pub audio_lock: bool,               // LARP_AUDIO_LOCK=1
    pub texture_at_cache: bool,         // LARP_TEXTURE_AT_CACHE=1 (v1.2.0)
    pub copy_memo: bool,                // LARP_COPY_MEMO=1 (v1.2.0)
    pub dstorage_workers: Option<u32>,
    pub dstorage_staging_mb: Option<u32>,
    pub host_ram_floor_mb: Option<u32>,
    pub ownerless_views: Option<u32>,
    pub quad_variant_wait: bool,

    // Mods & Trainer
    pub trainer: bool,        // LARP_TRAINER=1 (Z-ROX controller hold)
    pub no_mods: bool,        // LARP_NO_MODS=1
    pub host_name: String,    // LARP_HOST_NAME

    // Logging / Advisor
    pub log_filter: String,   // LARP_LOG
    pub no_advisor: bool,     // LARP_NO_ADVISOR=1
}

impl Default for EnvOptions {
    fn default() -> Self {
        Self {
            stream_budget_mb: None,
            card_budget_mb: None,
            lock_console_cli: true,
            skip_intro_bink: false,
            skip_bink: "0".to_owned(),
            dark_title: "auto".to_owned(),
            no_tearing: false,
            hdr: false,
            hdr_max_nits: None,
            hdr_paper_white: None,
            fg_hudless: true,
            fg_pace_made: true,
            reflex_sleep: true,
            mfg_unlocker_dll: String::new(),
            streamline_dir: String::new(),
            dittosr_dir: String::new(),
            dlss_log: false,
            mouse_camera: "direct".to_owned(),
            mouse_camera_sens: String::new(),
            map_mouse: "on".to_owned(),
            map_wheel_invert: false,
            ds_haptics: "auto".to_owned(),
            haptics_gain_db: "8.0".to_owned(),
            ds_lightbar: String::new(),
            ds_trigger_rumble: "dynamic".to_owned(),
            sdl_switch_pro_nintendo_layout: false,
            preload_threads: "auto".to_owned(),
            pipeline_hold_priority: "below".to_owned(),
            keep_drawn_pipelines: true,
            pipeline_wait_ms: None,
            kept_mips_mb: None,
            descriptor_stripes: "0".to_owned(),
            audio_lock: false,
            texture_at_cache: false,
            copy_memo: false,
            dstorage_workers: None,
            dstorage_staging_mb: None,
            host_ram_floor_mb: None,
            ownerless_views: None,
            quad_variant_wait: false,
            trainer: true,
            no_mods: false,
            host_name: String::new(),
            log_filter: String::new(),
            no_advisor: false,
        }
    }
}

/// AMD Radeon (`amd-test` branch) options.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AmdOptions {
    pub antilag2: bool,            // LARP_ANTILAG2=1
    pub no_live_quads: String,     // "auto" | "all" | "0" | custom hashes
    pub heap_first_lane: String,   // "auto" | "1" | "0"
    pub compiler_guard: bool,      // default true; false => LARP_COMPILER_GUARD=0
    pub warm_bad: bool,            // default true; false => LARP_WARM_BAD=0
    pub coherent_views: bool,      // default true; false => LARP_COHERENT_VIEWS=0
    pub loop_exit: String,         // "auto" | "1" | "0"
    pub join_edges: String,        // "auto" | "1" | "0"
    pub even_pacing: bool,         // LARP_EVEN_PACING=1
    pub defer_discards: bool,      // LARP_DEFER_DISCARDS=1
    pub amd_glass_prepass: bool,   // LARP_AMD_GLASS_PREPASS=1
    pub fsr_auto_exposure: String, // "default" | "0"
    pub fsr_pre_exposure: String,  // "" or float
}

impl Default for AmdOptions {
    fn default() -> Self {
        Self {
            antilag2: false,
            no_live_quads: "auto".to_owned(),
            heap_first_lane: "auto".to_owned(),
            compiler_guard: true,
            warm_bad: true,
            coherent_views: true,
            loop_exit: "auto".to_owned(),
            join_edges: "auto".to_owned(),
            even_pacing: false,
            defer_discards: false,
            amd_glass_prepass: false,
            fsr_auto_exposure: "default".to_owned(),
            fsr_pre_exposure: String::new(),
        }
    }
}

/// Diagnostic / Crash bisect flags.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BisectOptions {
    pub d3d12_dred: bool,        // LARP_D3D12_DRED=1
    pub d3d12_debug: bool,       // LARP_D3D12_DEBUG=1
    pub disable_agility: bool,   // LARP_AGILITY=0
    pub disable_byte_views: bool,// LARP_BYTE_VIEWS=0
    pub disable_shader_replace: bool, // LARP_SHADER_REPLACE=0
    pub disable_pipeline_blobs: bool, // LARP_PIPELINE_BLOBS=0
    pub stacks_at_kill: bool,    // LARP_STACKS_AT_KILL=1
    pub disable_watchdog: bool,  // LARP_TITLE_WATCHDOG=0
    pub leave_out_hashes: String,// LARP_LEAVE_OUT
    pub unimplemented_zero: bool,// --unimplemented zero
}

impl Default for BisectOptions {
    fn default() -> Self {
        Self {
            d3d12_dred: false,
            d3d12_debug: false,
            disable_agility: false,
            disable_byte_views: false,
            disable_shader_replace: false,
            disable_pipeline_blobs: false,
            stacks_at_kill: false,
            disable_watchdog: false,
            leave_out_hashes: String::new(),
            unimplemented_zero: false,
        }
    }
}

/// Native INI settings stored in `data\<title_id>\settings.ini` and `menu_style.ini`.
/// Editing these keeps the in-game F10 overlay unlocked and synchronized!
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NativeLarpSettings {
    // [picture] in settings.ini
    pub language: String,
    pub resolution: String,
    pub frame_rate: String,
    pub upscaler: String,
    pub upscaler_mode: String,
    pub upscaler_sharpening: String,
    pub hud_placement: String,
    pub hud_scale: String,
    pub exposure: String,
    pub frame_generation: String,
    pub frame_generator: String,
    pub reflex: String,
    pub texture_detail: String,
    pub nvapi_cvv: String,
    pub first_person: String,
    pub scaling_mode: String,
    pub taa: String,
    pub motion_blur: String,
    pub gamma: String,
    pub sync_interval: String,

    // Useful [untested] shadow workaround keys in settings.ini
    pub directional_screen_space_shadow_quality: String,
    pub rt_directional_shadows: String,
    pub rt_local_shadows: String,
    pub shadow_soft_shadows: String,

    // [layer] in settings.ini
    pub pipeline_cache_dir: String,
    pub keep_graphics_pipelines: String,

    // menu_style.ini (F10 start options)
    pub menu_controls: String,     // "auto" | "mnk" | "pad"
    pub menu_prompts: String,      // "auto" | "xbox" | "playstation" | "keys"
    pub menu_ds_triggers: String,  // "auto" | "1" | "0"
    pub menu_mfg_unlocker: String, // "0" | "1"
    pub menu_fg_backend: String,   // "ngx" | "streamline"
    pub menu_display_mode: String, // "windowed" | "borderless"
    pub menu_stretch: String,      // "0" | "1"
    pub menu_perf_overlay: String, // "0" | "mini" | "1"
    pub menu_panel_corner: String, // "top-left" | "top-right" | "bottom-left" | "bottom-right"
    pub menu_panel_scale: String,  // "50".."150"
    pub menu_panel_opacity: String,// "0"|"25"|"50"|"75"|"100"
    pub menu_panel_color: String,  // "black"|"plum"|"graphite"|...
    pub menu_panel_small_detail: String, // "1" | "0"
    pub menu_advisor: String,      // "1" | "0"
}

impl Default for NativeLarpSettings {
    fn default() -> Self {
        Self {
            language: "default".to_owned(),
            resolution: "default".to_owned(),
            frame_rate: "60".to_owned(),
            upscaler: "default".to_owned(),
            upscaler_mode: "default".to_owned(),
            upscaler_sharpening: "default".to_owned(),
            hud_placement: "default".to_owned(),
            hud_scale: "default".to_owned(),
            exposure: "default".to_owned(),
            frame_generation: "default".to_owned(),
            frame_generator: "default".to_owned(),
            reflex: "default".to_owned(),
            texture_detail: "default".to_owned(),
            nvapi_cvv: "default".to_owned(),
            first_person: "default".to_owned(),
            scaling_mode: "default".to_owned(),
            taa: "default".to_owned(),
            motion_blur: "default".to_owned(),
            gamma: "default".to_owned(),
            sync_interval: "default".to_owned(),
            directional_screen_space_shadow_quality: "default".to_owned(),
            rt_directional_shadows: "default".to_owned(),
            rt_local_shadows: "default".to_owned(),
            shadow_soft_shadows: "default".to_owned(),
            pipeline_cache_dir: "default".to_owned(),
            keep_graphics_pipelines: "default".to_owned(),
            menu_controls: "auto".to_owned(),
            menu_prompts: "auto".to_owned(),
            menu_ds_triggers: "auto".to_owned(),
            menu_mfg_unlocker: "0".to_owned(),
            menu_fg_backend: "ngx".to_owned(),
            menu_display_mode: "windowed".to_owned(),
            menu_stretch: "0".to_owned(),
            menu_perf_overlay: "0".to_owned(),
            menu_panel_corner: "top-left".to_owned(),
            menu_panel_scale: "100".to_owned(),
            menu_panel_opacity: "50".to_owned(),
            menu_panel_color: "black".to_owned(),
            menu_panel_small_detail: "1".to_owned(),
            menu_advisor: "1".to_owned(),
        }
    }
}

/// Parsed `Larp\controls.ini`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ControlsConfig {
    pub exists: bool,
    pub path: String,
    pub profile: String,             // "modern" | "classic" | "custom"
    pub sensitivity: String,         // "1.0"
    pub ads_sensitivity: String,     // "1.0"
    pub invert_y: bool,
    pub wheel_invert: bool,
    pub vehicle_auto_center: String, // "1" | "auto" | "0"
    pub keyboard_driving: bool,
    pub lmb_melee: bool,
    pub walk_scale: String,          // "0.4"
    pub stick_drag_range: String,    // "400"
    pub flight_mouse: bool,
    pub bindings: BTreeMap<String, String>,
}

impl Default for ControlsConfig {
    fn default() -> Self {
        let mut bindings = BTreeMap::new();
        for (k, v) in [
            ("move_up", "W"),
            ("move_down", "S"),
            ("move_left", "A"),
            ("move_right", "D"),
            ("sprint", "SHIFT"),
            ("confirm", "ENTER"),
            ("jump", "SPACE"),
            ("melee", ""),
            ("reload", "R"),
            ("cancel", "BACKSPACE"),
            ("enter_vehicle", "F"),
            ("interact", "E"),
            ("weapon_wheel", "TAB"),
            ("cover", "Q"),
            ("crouch", "CTRL"),
            ("look_behind", "C"),
            ("focus", "CAPSLOCK"),
            ("view", "V"),
            ("menu", "ESC"),
            ("pause", "P"),
            ("map", "M"),
            ("aim_key", "Z"),
            ("shoot_key", "X"),
            ("dpad_up", "UP"),
            ("dpad_down", "DOWN"),
            ("dpad_left", "LEFT"),
            ("dpad_right", "RIGHT"),
            ("walk", ""),
            ("horn", ""),
            ("radio_wheel", ""),
            ("headlights", ""),
            ("left_stick_drag", ""),
            ("right_stick_drag", ""),
            ("flight_throttle_up", ""),
            ("flight_throttle_down", ""),
            ("flight_yaw_left", ""),
            ("flight_yaw_right", ""),
            ("flight_pitch_down", ""),
            ("flight_pitch_up", ""),
            ("flight_roll_left", ""),
            ("flight_roll_right", ""),
            ("flight_fire", ""),
            ("flight_gear", ""),
        ] {
            bindings.insert(k.to_owned(), v.to_owned());
        }
        Self {
            exists: false,
            path: String::new(),
            profile: "modern".to_owned(),
            sensitivity: "1.0".to_owned(),
            ads_sensitivity: "1.0".to_owned(),
            invert_y: false,
            wheel_invert: false,
            vehicle_auto_center: "1".to_owned(),
            keyboard_driving: false,
            lmb_melee: false,
            walk_scale: "0.4".to_owned(),
            stick_drag_range: "400".to_owned(),
            flight_mouse: false,
            bindings,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildInfo {
    pub raw_header: String,
    pub version: String,
    pub channel: String,
    pub branch: String,
    pub commit: String,
    pub sha256: String,
    pub built_utc: String,
    pub shader_cache_impact: String,
    pub larp_exe_exists: bool,
    pub shader_replace_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub name: String,
    pub vendor: String, // "nvidia" | "amd" | "intel" | "unknown"
    pub vram_mb: u64,
    pub driver_version: String,
    pub is_integrated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HardwareInfo {
    pub gpus: Vec<GpuInfo>,
    pub primary_gpu: Option<GpuInfo>,
    pub has_multiple_gpus: bool,
    pub cpu_name: String,
    pub logical_cores: usize,
    pub total_ram_mb: u64,
    pub available_ram_mb: u64,
    pub pagefile_total_mb: u64,
    pub nv_shader_heap_mb: Option<u32>,
    pub nv_profile_raw: String,
    pub defender_excluded: Option<bool>,
    pub conflicting_processes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheckItem {
    pub id: String,
    pub status: String, // "ok" | "warn" | "error" | "info"
    pub title_key: String,
    pub detail: String,
    pub action: Option<String>, // "select_game" | "fix_nv_profile_1024" | "fix_nv_profile_2048" | "add_defender" | "open_graphics_settings" | "apply_vram_preset"
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HealthReport {
    pub ready_to_launch: bool,
    pub items: Vec<HealthCheckItem>,
    pub recommended_console: String,
    pub recommended_stream_budget: Option<u64>,
    pub recommended_nv_heap: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrashDiagnosis {
    pub exit_code: i32,
    pub hex_code: String,
    pub offset: Option<String>,
    pub severity: String, // "error" | "warn" | "ok"
    pub title_key: String,
    pub cause: String,
    pub fixes: Vec<String>,
    pub suggested_action: Option<String>,
    pub crash_excerpt: Option<String>,
    /// A crash whose cause we know: the launcher shows it as a big notice.
    #[serde(default)]
    pub known: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessStatus {
    pub running: bool,
    pub pid: Option<u32>,
    pub mode: String, // "idle" | "playing" | "preloading"
    pub started_at: Option<String>,
    pub shader_percent: Option<f32>,
    pub shader_done: bool,
    pub status_line: String,
    pub last_exit_code: Option<i32>,
    pub log_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModItem {
    pub name: String,
    pub file_name: String,
    pub extension: String,
    pub path: String,
    pub enabled: bool,
    pub size_bytes: u64,
    pub source_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeComponent {
    pub id: String,
    pub name: String,
    pub path: String,
    pub installed: bool,
    pub required: bool,
    pub details: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModsOverview {
    pub mods: Vec<ModItem>,
    pub runtimes: Vec<RuntimeComponent>,
    pub mods_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBackupItem {
    pub file_name: String,
    pub path: String,
    pub created_at: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationSource {
    pub id: String,
    pub name: String,
    pub path: String,
    pub has_saves: bool,
    pub has_storage: bool,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavesOverview {
    pub title_id: String,
    pub data_dir: String,
    pub has_saves: bool,
    pub has_storage: bool,
    pub saves_file_count: usize,
    pub storage_file_count: usize,
    pub total_size_bytes: u64,
    pub last_modified: Option<String>,
    pub backups: Vec<SaveBackupItem>,
    pub migration_sources: Vec<MigrationSource>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverBlobFolder {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: usize,
    pub modified_at: String,
    pub is_legacy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheOverview {
    pub cache_dir: String,
    pub pipelines_dir: String,
    pub total_size_bytes: u64,
    pub shaders_size_bytes: u64,
    pub pipelines_size_bytes: u64,
    pub images_size_bytes: u64,
    pub dstorage_size_bytes: u64,
    pub has_drawn_pipelines: bool,
    pub drawn_pipelines_count: usize,
    pub blob_folders: Vec<DriverBlobFolder>,
    pub defender_excluded: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseAssetInfo {
    pub name: String,
    pub download_url: String,
    pub size_bytes: u64,
    pub sha256: Option<String>,
    pub kind: String,    // "update" | "full" | "other"
    pub channel: String, // "nvidia" | "amd" | "linux" | "other"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfo {
    pub tag_name: String,
    pub name: String,
    pub published_at: String,
    pub prerelease: bool,
    pub body: String,
    pub html_url: String,
    pub source: String, // "github" | "codeberg"
    pub shader_cache_impact: String, // "NONE" | "PARTIAL" | "FULL" | "UNKNOWN"
    pub assets: Vec<ReleaseAssetInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub stage: String, // "downloading" | "verifying" | "extracting" | "done" | "error"
    pub percent: f32,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogLineEvent {
    pub line: String,
    pub level: String, // "info" | "warn" | "error" | "system"
    pub timestamp: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deserializes_legacy_v101_config_without_reset() {
        let old_json = r#"{
            "uiLanguage": "pt-BR",
            "envOptions": {
                "mapMouse": true,
                "keepGameTaa": false
            }
        }"#;
        let cfg: LauncherConfig = serde_json::from_str(old_json).unwrap();
        assert_eq!(cfg.env_options.map_mouse, "on");
        assert!(!cfg.env_options.no_tearing);
        assert_eq!(cfg.env_options.descriptor_stripes, "0");

        let off_json = r#"{ "envOptions": { "mapMouse": false } }"#;
        let cfg_off: LauncherConfig = serde_json::from_str(off_json).unwrap();
        assert_eq!(cfg_off.env_options.map_mouse, "0");

        let wheel_json = r#"{ "envOptions": { "mapMouse": "wheel" } }"#;
        let cfg_wheel: LauncherConfig = serde_json::from_str(wheel_json).unwrap();
        assert_eq!(cfg_wheel.env_options.map_mouse, "wheel");
    }
}
