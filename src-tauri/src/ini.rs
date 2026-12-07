use anyhow::{Context, Result};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use crate::models::{ControlsConfig, NativeLarpSettings};

/// Decodes UTF-16 LE/BE, UTF-8 with BOM, or plain UTF-8 / lossy text cleanly,
/// matching larp.exe's own resilient file decoder.
pub fn decode_text(bytes: &[u8]) -> String {
    let utf16 = |rest: &[u8], word: fn([u8; 2]) -> u16| {
        let words = rest.chunks_exact(2).map(|c| word([c[0], c[1]]));
        char::decode_utf16(words)
            .map(|c| c.unwrap_or('\u{FFFD}'))
            .collect::<String>()
    };
    match bytes {
        [0xFF, 0xFE, rest @ ..] => utf16(rest, u16::from_le_bytes),
        [0xFE, 0xFF, rest @ ..] => utf16(rest, u16::from_be_bytes),
        [0xEF, 0xBB, 0xBF, rest @ ..] => String::from_utf8_lossy(rest).into_owned(),
        _ => String::from_utf8_lossy(bytes).into_owned(),
    }
}

/// Comment-preserving INI document compatible with `settings.ini`, `menu_style.ini`,
/// `options.ini`, and `controls.ini`.
pub struct IniDoc {
    lines: Vec<String>,
}

impl IniDoc {
    pub fn load_or_empty(path: &Path) -> Self {
        match fs::read(path) {
            Ok(bytes) => Self::parse(&decode_text(&bytes)),
            Err(_) => Self { lines: Vec::new() },
        }
    }

    pub fn parse(text: &str) -> Self {
        let cleaned = text.trim_start_matches('\u{FEFF}');
        Self {
            lines: cleaned.lines().map(str::to_owned).collect(),
        }
    }

    fn parse_entry(line: &str) -> Option<(&str, &str)> {
        let t = line.trim();
        if t.is_empty() || t.starts_with([';', '#', '[']) {
            return None;
        }
        let (k, v) = t.split_once('=')?;
        let v = v.split([';', '#']).next().unwrap_or("");
        Some((k.trim(), v.trim()))
    }

    fn inline_comment(line: &str) -> Option<&str> {
        let (_, v) = line.split_once('=')?;
        let idx = v.find([';', '#'])?;
        Some(v[idx..].trim_end())
    }

    pub fn get(&self, key: &str) -> Option<String> {
        self.lines.iter().rev().find_map(|l| {
            let (k, v) = Self::parse_entry(l)?;
            k.eq_ignore_ascii_case(key).then(|| v.to_owned())
        })
    }

    pub fn set(&mut self, key: &str, value: &str, section: Option<&str>) {
        let rendered = format!("{key} = {value}");
        if let Some(i) = self
            .lines
            .iter()
            .rposition(|l| Self::parse_entry(l).is_some_and(|(k, _)| k.eq_ignore_ascii_case(key)))
        {
            self.lines[i] = match Self::inline_comment(&self.lines[i]) {
                Some(comment) => format!("{rendered} {comment}"),
                None => rendered,
            };
            return;
        }

        if let Some(sec) = section {
            let header = format!("[{sec}]");
            if let Some(start) = self
                .lines
                .iter()
                .position(|l| l.trim().eq_ignore_ascii_case(&header))
            {
                let end = self.lines[start + 1..]
                    .iter()
                    .position(|l| l.trim().starts_with('['))
                    .map_or(self.lines.len(), |n| start + 1 + n);
                let after = (start + 1..end)
                    .rev()
                    .find(|&i| Self::parse_entry(&self.lines[i]).is_some())
                    .unwrap_or(start);
                self.lines.insert(after + 1, rendered);
                return;
            }
            if !self.lines.is_empty() && !self.lines.last().is_some_and(|l| l.is_empty()) {
                self.lines.push(String::new());
            }
            self.lines.push(header);
            self.lines.push(rendered);
        } else {
            self.lines.push(rendered);
        }
    }

    pub fn remove(&mut self, key: &str) {
        self.lines
            .retain(|l| !Self::parse_entry(l).is_some_and(|(k, _)| k.eq_ignore_ascii_case(key)));
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut out = self.lines.join("\r\n");
        if !out.is_empty() {
            out.push_str("\r\n");
        }
        fs::write(path, out).with_context(|| format!("writing {}", path.display()))
    }
}

/// Reads native `settings.ini` + `menu_style.ini` for a given title data directory.
pub fn read_native_settings(title_data_dir: &Path) -> NativeLarpSettings {
    let settings_doc = IniDoc::load_or_empty(&title_data_dir.join("settings.ini"));
    let menu_doc = IniDoc::load_or_empty(&title_data_dir.join("menu_style.ini"));
    let mut s = NativeLarpSettings::default();

    let get_s = |k: &str, def: &str| -> String {
        settings_doc
            .get(k)
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| def.to_owned())
    };
    let get_m = |k: &str, def: &str| -> String {
        menu_doc
            .get(k)
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| def.to_owned())
    };

    s.language = get_s("language", "default");
    s.resolution = get_s("resolution", "default");
    s.frame_rate = get_s("frame_rate", "default");
    s.upscaler = get_s("upscaler", "default");
    s.upscaler_mode = get_s("upscaler_mode", "default");
    s.upscaler_sharpening = get_s("upscaler_sharpening", "default");
    s.hud_placement = get_s("hud_placement", "default");
    s.hud_scale = get_s("hud_scale", "default");
    s.exposure = get_s("exposure", "default");
    s.frame_generation = get_s("frame_generation", "default");
    s.frame_generator = get_s("frame_generator", "default");
    s.reflex = get_s("reflex", "default");
    s.texture_detail = get_s("texture_detail", "default");
    s.nvapi_cvv = get_s("nvapi_cvv", "default");
    s.first_person = get_s("first_person", "default");
    s.scaling_mode = get_s("scaling_mode", "default");
    s.taa = get_s("taa", "default");
    s.motion_blur = get_s("motion_blur", "default");
    s.gamma = get_s("gamma", "default");
    s.sync_interval = get_s("sync_interval", "default");

    s.directional_screen_space_shadow_quality =
        get_s("directional_screen_space_shadow_quality", "default");
    s.rt_directional_shadows = get_s("rt_directional_shadows", "default");
    s.rt_local_shadows = get_s("rt_local_shadows", "default");
    s.shadow_soft_shadows = get_s("shadow_soft_shadows", "default");

    s.pipeline_cache_dir = get_s("pipeline_cache_dir", "default");
    s.keep_graphics_pipelines = get_s("keep_graphics_pipelines", "default");

    s.menu_controls = get_m("controls", "auto");
    s.menu_prompts = get_m("prompts", "auto");
    s.menu_ds_triggers = get_m("ds_triggers", "auto");
    s.menu_mfg_unlocker = get_m("mfg_unlocker", "0");
    s.menu_fg_backend = get_m("fg_backend", "ngx");
    // larp default when the key is absent is "windowed" (first value in larp-hle settings/extra.rs).
    s.menu_display_mode = get_m("display_mode", "windowed");
    s.menu_stretch = get_m("stretch", "0");
    s.menu_perf_overlay = get_m("perf_overlay", "0");
    s.menu_panel_corner = get_m("panel_corner", "top-left");
    s.menu_panel_scale = get_m("panel_scale", "100");
    s.menu_panel_opacity = get_m("panel_opacity", "50");
    s.menu_panel_color = get_m("panel_color", "black");
    s.menu_panel_small_detail = get_m("panel_small_detail", "1");
    s.menu_advisor = get_m("advisor", "1");

    s
}

/// Writes native settings into `settings.ini` and `menu_style.ini`, preserving comments and unknown keys.
pub fn write_native_settings(title_data_dir: &Path, s: &NativeLarpSettings) -> Result<()> {
    let settings_path = title_data_dir.join("settings.ini");
    let mut doc = IniDoc::load_or_empty(&settings_path);

    let picture_pairs: [(&str, &str); 20] = [
        ("language", &s.language),
        ("resolution", &s.resolution),
        ("frame_rate", &s.frame_rate),
        ("upscaler", &s.upscaler),
        ("upscaler_mode", &s.upscaler_mode),
        ("upscaler_sharpening", &s.upscaler_sharpening),
        ("hud_placement", &s.hud_placement),
        ("hud_scale", &s.hud_scale),
        ("exposure", &s.exposure),
        ("frame_generation", &s.frame_generation),
        ("frame_generator", &s.frame_generator),
        ("reflex", &s.reflex),
        ("texture_detail", &s.texture_detail),
        ("nvapi_cvv", &s.nvapi_cvv),
        ("first_person", &s.first_person),
        ("scaling_mode", &s.scaling_mode),
        ("taa", &s.taa),
        ("motion_blur", &s.motion_blur),
        ("gamma", &s.gamma),
        ("sync_interval", &s.sync_interval),
    ];
    for (k, v) in picture_pairs {
        let val = if v.trim().is_empty() { "default" } else { v.trim() };
        // Only insert key if already present or non-default to keep fresh files clean
        if doc.get(k).is_some() || val != "default" {
            doc.set(k, val, Some("picture"));
        }
    }

    let untested_pairs: [(&str, &str); 4] = [
        ("directional_screen_space_shadow_quality", &s.directional_screen_space_shadow_quality),
        ("rt_directional_shadows", &s.rt_directional_shadows),
        ("rt_local_shadows", &s.rt_local_shadows),
        ("shadow_soft_shadows", &s.shadow_soft_shadows),
    ];
    for (k, v) in untested_pairs {
        let val = if v.trim().is_empty() { "default" } else { v.trim() };
        if doc.get(k).is_some() || val != "default" {
            doc.set(k, val, Some("untested"));
        }
    }

    let layer_pairs: [(&str, &str); 2] = [
        ("pipeline_cache_dir", &s.pipeline_cache_dir),
        ("keep_graphics_pipelines", &s.keep_graphics_pipelines),
    ];
    for (k, v) in layer_pairs {
        let val = if v.trim().is_empty() { "default" } else { v.trim() };
        if doc.get(k).is_some() || val != "default" {
            doc.set(k, val, Some("layer"));
        }
    }
    doc.save(&settings_path)?;

    // menu_style.ini (F10 start options - key = value with no section header)
    let menu_path = title_data_dir.join("menu_style.ini");
    let mut mdoc = IniDoc::load_or_empty(&menu_path);
    let menu_pairs: [(&str, &str, &str); 14] = [
        ("controls", &s.menu_controls, "auto"),
        ("prompts", &s.menu_prompts, "auto"),
        ("ds_triggers", &s.menu_ds_triggers, "auto"),
        ("mfg_unlocker", &s.menu_mfg_unlocker, "0"),
        ("fg_backend", &s.menu_fg_backend, "ngx"),
        ("display_mode", &s.menu_display_mode, "windowed"),
        ("stretch", &s.menu_stretch, "0"),
        ("perf_overlay", &s.menu_perf_overlay, "0"),
        ("panel_corner", &s.menu_panel_corner, "top-left"),
        ("panel_scale", &s.menu_panel_scale, "100"),
        ("panel_opacity", &s.menu_panel_opacity, "50"),
        ("panel_color", &s.menu_panel_color, "black"),
        ("panel_small_detail", &s.menu_panel_small_detail, "1"),
        ("advisor", &s.menu_advisor, "1"),
    ];
    for (k, v, default_val) in menu_pairs {
        let val = v.trim();
        if val.is_empty() || val == default_val {
            mdoc.remove(k);
        } else {
            mdoc.set(k, val, None);
        }
    }
    mdoc.save(&menu_path)?;
    Ok(())
}

/// Keeps `Larp\options.ini` in sync for users who still run `series-x.cmd` / `series-s.cmd`.
pub fn sync_options_ini(larp_dir: &Path, frame_rate: &str, stream_budget: Option<u64>) -> Result<()> {
    let path = larp_dir.join("options.ini");
    let mut doc = IniDoc::load_or_empty(&path);
    let fr = match frame_rate {
        "30" | "40" | "60" => frame_rate,
        _ => "60",
    };
    doc.set("frame_rate", fr, None);
    let sb = match stream_budget {
        Some(mb) if mb > 0 => mb.to_string(),
        _ => "default".to_owned(),
    };
    doc.set("stream_budget", &sb, None);
    doc.save(&path)
}

pub fn classic_pc_bindings() -> BTreeMap<String, String> {
    let mut m = BTreeMap::new();
    for (k, v) in [
        ("move_up", "W"),
        ("move_down", "S"),
        ("move_left", "A"),
        ("move_right", "D"),
        ("sprint", "SPACE"),
        ("confirm", "ENTER"),
        ("jump", "B, MOUSE3"),
        ("melee", "B, MOUSE3"),
        ("reload", "R"),
        ("cancel", "BACKSPACE"),
        ("enter_vehicle", "F, E"),
        ("interact", "E"),
        ("weapon_wheel", "TAB"),
        ("cover", "Q"),
        ("crouch", "SHIFT"),
        ("look_behind", "C"),
        ("focus", "CAPSLOCK"),
        ("view", "V, M"),
        ("menu", "ESC"),
        ("pause", "P"),
        ("map", "M"),
        ("aim_key", "Z"),
        ("shoot_key", "X"),
        ("dpad_up", "T, UP"),
        ("dpad_down", "DOWN"),
        ("dpad_left", "LEFT"),
        ("dpad_right", "RIGHT"),
        ("walk", "ALT"),
        ("horn", "G"),
        ("radio_wheel", "Q"),
        ("headlights", "H"),
        ("left_stick_drag", "MOUSE4"),
        ("right_stick_drag", "MOUSE5"),
        ("flight_throttle_up", "NUMADD"),
        ("flight_throttle_down", "NUMSUBTRACT"),
        ("flight_yaw_left", "Q, NUM7"),
        ("flight_yaw_right", "E, NUM9"),
        ("flight_pitch_down", "W, NUM8"),
        ("flight_pitch_up", "S, NUM5"),
        ("flight_roll_left", "A, NUM4"),
        ("flight_roll_right", "D, NUM6"),
        ("flight_fire", "SPACE, NUM0"),
        ("flight_gear", "G"),
    ] {
        m.insert(k.to_owned(), v.to_owned());
    }
    m
}

pub fn read_controls_ini(larp_dir: &Path) -> ControlsConfig {
    let path = larp_dir.join("controls.ini");
    let mut cfg = ControlsConfig::default();
    cfg.path = path.display().to_string();
    cfg.exists = path.is_file();
    if !cfg.exists {
        return cfg;
    }
    let doc = IniDoc::load_or_empty(&path);
    if let Some(p) = doc.get("profile") {
        cfg.profile = p.to_ascii_lowercase();
    }
    if let Some(v) = doc.get("sensitivity") {
        cfg.sensitivity = v;
    }
    if let Some(v) = doc.get("ads_sensitivity") {
        cfg.ads_sensitivity = v;
    }
    if let Some(v) = doc.get("invert_y") {
        cfg.invert_y = matches!(v.to_ascii_lowercase().as_str(), "1" | "true" | "on");
    }
    if let Some(v) = doc.get("wheel_invert") {
        cfg.wheel_invert = matches!(v.to_ascii_lowercase().as_str(), "1" | "true" | "on");
    }
    if let Some(v) = doc.get("vehicle_auto_center") {
        cfg.vehicle_auto_center = v.to_ascii_lowercase();
    }
    if let Some(v) = doc.get("keyboard_driving") {
        cfg.keyboard_driving = matches!(v.to_ascii_lowercase().as_str(), "1" | "true" | "on");
    }
    if let Some(v) = doc.get("lmb_melee") {
        cfg.lmb_melee = matches!(v.to_ascii_lowercase().as_str(), "1" | "true" | "on");
    }
    if let Some(v) = doc.get("walk_scale") {
        cfg.walk_scale = v;
    }
    if let Some(v) = doc.get("stick_drag_range") {
        cfg.stick_drag_range = v;
    }
    if let Some(v) = doc.get("flight_mouse") {
        cfg.flight_mouse = matches!(v.to_ascii_lowercase().as_str(), "1" | "true" | "on");
    }

    let keys: Vec<String> = cfg.bindings.keys().cloned().collect();
    for k in keys {
        if let Some(v) = doc.get(&k) {
            cfg.bindings.insert(k, v);
        }
    }
    cfg
}

pub fn write_controls_ini(larp_dir: &Path, cfg: &ControlsConfig) -> Result<()> {
    let path = larp_dir.join("controls.ini");
    let mut doc = IniDoc::load_or_empty(&path);

    if !path.is_file() {
        doc = IniDoc::parse(
            "; Generated by LARP Launcher (compatible with larp.exe F10 -> Controls)\n",
        );
    }

    doc.set("profile", &cfg.profile, None);
    doc.set("sensitivity", &cfg.sensitivity, None);
    doc.set("ads_sensitivity", &cfg.ads_sensitivity, None);
    doc.set("invert_y", if cfg.invert_y { "1" } else { "0" }, None);
    doc.set("wheel_invert", if cfg.wheel_invert { "1" } else { "0" }, None);
    doc.set("vehicle_auto_center", &cfg.vehicle_auto_center, None);
    doc.set("keyboard_driving", if cfg.keyboard_driving { "1" } else { "0" }, None);
    doc.set("lmb_melee", if cfg.lmb_melee { "1" } else { "0" }, None);
    doc.set("walk_scale", &cfg.walk_scale, None);
    doc.set("stick_drag_range", &cfg.stick_drag_range, None);
    doc.set("flight_mouse", if cfg.flight_mouse { "1" } else { "0" }, None);

    for (k, v) in &cfg.bindings {
        let trimmed = v.trim();
        if trimmed.is_empty() {
            doc.remove(k);
        } else {
            doc.set(k, trimmed, None);
        }
    }
    doc.save(&path)
}

/// Exports settings in the official v1.2.0 `larp-settings-export.ini` format
/// (compatible with F10 -> Import settings!).
pub fn export_f10_bundle(
    dest_path: &Path,
    native: &NativeLarpSettings,
    controls: &ControlsConfig,
) -> Result<()> {
    let mut out = String::from(
        "; CNF-Larp settings export (LARP Launcher / F10 compatible)\r\n\
         ; Machine-specific paths and memory budgets are intentionally omitted.\r\n\r\n\
         [larp-settings]\r\n\
         format = larp-settings\r\n\
         version = 1\r\n\r\n\
         [settings]\r\n",
    );
    let settings_entries = [
        ("language", &native.language),
        ("resolution", &native.resolution),
        ("frame_rate", &native.frame_rate),
        ("upscaler", &native.upscaler),
        ("upscaler_mode", &native.upscaler_mode),
        ("upscaler_sharpening", &native.upscaler_sharpening),
        ("hud_placement", &native.hud_placement),
        ("hud_scale", &native.hud_scale),
        ("exposure", &native.exposure),
        ("frame_generation", &native.frame_generation),
        ("frame_generator", &native.frame_generator),
        ("reflex", &native.reflex),
        ("texture_detail", &native.texture_detail),
        ("nvapi_cvv", &native.nvapi_cvv),
        ("first_person", &native.first_person),
        ("scaling_mode", &native.scaling_mode),
        ("taa", &native.taa),
        ("motion_blur", &native.motion_blur),
        ("gamma", &native.gamma),
        ("sync_interval", &native.sync_interval),
        (
            "directional_screen_space_shadow_quality",
            &native.directional_screen_space_shadow_quality,
        ),
        ("rt_directional_shadows", &native.rt_directional_shadows),
        ("rt_local_shadows", &native.rt_local_shadows),
        ("shadow_soft_shadows", &native.shadow_soft_shadows),
    ];
    for (k, v) in settings_entries {
        out.push_str(&format!("{k} = {v}\r\n"));
    }

    out.push_str("\r\n[menu]\r\n");
    let menu_entries = [
        ("controls", &native.menu_controls),
        ("prompts", &native.menu_prompts),
        ("ds_triggers", &native.menu_ds_triggers),
        ("mfg_unlocker", &native.menu_mfg_unlocker),
        ("fg_backend", &native.menu_fg_backend),
        ("display_mode", &native.menu_display_mode),
        ("stretch", &native.menu_stretch),
        ("perf_overlay", &native.menu_perf_overlay),
        ("panel_corner", &native.menu_panel_corner),
        ("panel_scale", &native.menu_panel_scale),
        ("panel_opacity", &native.menu_panel_opacity),
        ("panel_color", &native.menu_panel_color),
        ("panel_small_detail", &native.menu_panel_small_detail),
        ("advisor", &native.menu_advisor),
    ];
    for (k, v) in menu_entries {
        out.push_str(&format!("{k} = {v}\r\n"));
    }

    out.push_str("\r\n[controls]\r\n");
    out.push_str(&format!("profile = {}\r\n", controls.profile));
    out.push_str(&format!("sensitivity = {}\r\n", controls.sensitivity));
    out.push_str(&format!("invert_y = {}\r\n", if controls.invert_y { "1" } else { "0" }));
    out.push_str(&format!(
        "wheel_invert = {}\r\n",
        if controls.wheel_invert { "1" } else { "0" }
    ));
    out.push_str(&format!("vehicle_auto_center = {}\r\n", controls.vehicle_auto_center));
    out.push_str(&format!(
        "keyboard_driving = {}\r\n",
        if controls.keyboard_driving { "1" } else { "0" }
    ));
    if controls.profile == "custom" {
        for (k, v) in &controls.bindings {
            if !v.trim().is_empty() {
                out.push_str(&format!("{k} = {}\r\n", v.trim()));
            }
        }
    }

    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(dest_path, out).with_context(|| format!("exporting {}", dest_path.display()))
}

/// Imports a `larp-settings-export.ini` file (format = larp-settings, version = 1),
/// filtering out machine-specific paths/budgets just like `crates/larp-hle/src/settings/share.rs`.
pub fn import_f10_bundle(
    src_path: &Path,
    title_data_dir: &Path,
    larp_dir: &Path,
) -> Result<(NativeLarpSettings, ControlsConfig, usize)> {
    let bytes = fs::read(src_path).with_context(|| format!("reading {}", src_path.display()))?;
    let text = decode_text(&bytes);
    let mut section = String::new();
    let mut format_ok = false;
    let mut version_ok = false;

    let mut native = read_native_settings(title_data_dir);
    let mut controls = read_controls_ini(larp_dir);
    let mut applied = 0usize;

    for raw in text.lines() {
        let t = raw.split([';', '#']).next().unwrap_or("").trim();
        if t.is_empty() {
            continue;
        }
        if let Some(sec) = t.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
            section = sec.trim().to_ascii_lowercase();
            continue;
        }
        let Some((k, v)) = t.split_once('=') else { continue };
        let key = k.trim().to_ascii_lowercase();
        let val = v.trim().to_owned();

        // Exclude machine-specific / path values
        if key.ends_with("_dir")
            || key.ends_with("_id")
            || key.contains("path")
            || key.contains("dll")
            || key == "stream_budget"
            || key == "card_budget"
            || val.contains(":\\")
            || val.contains(":/")
        {
            continue;
        }

        match section.as_str() {
            "larp-settings" => {
                if key == "format" && val.eq_ignore_ascii_case("larp-settings") {
                    format_ok = true;
                }
                if key == "version" && val == "1" {
                    version_ok = true;
                }
            }
            "settings" => {
                let target = match key.as_str() {
                    "language" => Some(&mut native.language),
                    "resolution" => Some(&mut native.resolution),
                    "frame_rate" => Some(&mut native.frame_rate),
                    "upscaler" => Some(&mut native.upscaler),
                    "upscaler_mode" => Some(&mut native.upscaler_mode),
                    "upscaler_sharpening" => Some(&mut native.upscaler_sharpening),
                    "hud_placement" => Some(&mut native.hud_placement),
                    "hud_scale" => Some(&mut native.hud_scale),
                    "exposure" => Some(&mut native.exposure),
                    "frame_generation" => Some(&mut native.frame_generation),
                    "frame_generator" => Some(&mut native.frame_generator),
                    "reflex" => Some(&mut native.reflex),
                    "texture_detail" => Some(&mut native.texture_detail),
                    "nvapi_cvv" => Some(&mut native.nvapi_cvv),
                    "first_person" => Some(&mut native.first_person),
                    "scaling_mode" => Some(&mut native.scaling_mode),
                    "taa" => Some(&mut native.taa),
                    "motion_blur" => Some(&mut native.motion_blur),
                    "gamma" => Some(&mut native.gamma),
                    "sync_interval" => Some(&mut native.sync_interval),
                    "directional_screen_space_shadow_quality" => {
                        Some(&mut native.directional_screen_space_shadow_quality)
                    }
                    "rt_directional_shadows" => Some(&mut native.rt_directional_shadows),
                    "rt_local_shadows" => Some(&mut native.rt_local_shadows),
                    "shadow_soft_shadows" => Some(&mut native.shadow_soft_shadows),
                    _ => None,
                };
                if let Some(slot) = target {
                    *slot = val;
                    applied += 1;
                }
            }
            "menu" => {
                let target = match key.as_str() {
                    "controls" => Some(&mut native.menu_controls),
                    "prompts" => Some(&mut native.menu_prompts),
                    "ds_triggers" => Some(&mut native.menu_ds_triggers),
                    "mfg_unlocker" => Some(&mut native.menu_mfg_unlocker),
                    "fg_backend" => Some(&mut native.menu_fg_backend),
                    "display_mode" => Some(&mut native.menu_display_mode),
                    "stretch" => Some(&mut native.menu_stretch),
                    "perf_overlay" => Some(&mut native.menu_perf_overlay),
                    "panel_corner" => Some(&mut native.menu_panel_corner),
                    "panel_scale" => Some(&mut native.menu_panel_scale),
                    "panel_opacity" => Some(&mut native.menu_panel_opacity),
                    "panel_color" => Some(&mut native.menu_panel_color),
                    "panel_small_detail" => Some(&mut native.menu_panel_small_detail),
                    "advisor" => Some(&mut native.menu_advisor),
                    _ => None,
                };
                if let Some(slot) = target {
                    *slot = val;
                    applied += 1;
                }
            }
            "controls" => {
                match key.as_str() {
                    "profile" => {
                        controls.profile = val.to_ascii_lowercase();
                        applied += 1;
                    }
                    "sensitivity" => {
                        controls.sensitivity = val;
                        applied += 1;
                    }
                    "invert_y" => {
                        controls.invert_y = matches!(val.to_ascii_lowercase().as_str(), "1" | "on" | "true");
                        applied += 1;
                    }
                    "wheel_invert" => {
                        controls.wheel_invert = matches!(val.to_ascii_lowercase().as_str(), "1" | "on" | "true");
                        applied += 1;
                    }
                    "vehicle_auto_center" => {
                        controls.vehicle_auto_center = val.to_ascii_lowercase();
                        applied += 1;
                    }
                    "keyboard_driving" => {
                        controls.keyboard_driving =
                            matches!(val.to_ascii_lowercase().as_str(), "1" | "on" | "true");
                        applied += 1;
                    }
                    other if controls.bindings.contains_key(other) => {
                        controls.bindings.insert(other.to_owned(), val);
                        applied += 1;
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }

    if !format_ok || !version_ok {
        anyhow::bail!("Invalid settings export file (expected [larp-settings] format=larp-settings, version=1)");
    }

    write_native_settings(title_data_dir, &native)?;
    write_controls_ini(larp_dir, &controls)?;
    controls.exists = true;
    Ok((native, controls, applied))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ini_preserves_comments_and_handles_bom() {
        let mut doc = IniDoc::parse("\u{FEFF}; header\n[picture]\nupscaler = fsr ; keep me\n");
        assert_eq!(doc.get("upscaler").as_deref(), Some("fsr"));
        doc.set("upscaler", "dlss", Some("picture"));
        doc.set("reflex", "boost", Some("picture"));
        assert_eq!(doc.get("upscaler").as_deref(), Some("dlss"));
        assert_eq!(doc.get("reflex").as_deref(), Some("boost"));
        assert!(doc.lines.iter().any(|l| l.contains("; keep me")));
    }

    #[test]
    fn export_and_import_f10_roundtrip() {
        let dir = std::env::temp_dir().join(format!("larp-launcher-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let export_file = dir.join("larp-settings-export.ini");

        let mut native = NativeLarpSettings::default();
        native.resolution = "2560x1440".into();
        native.upscaler = "dlss".into();
        native.menu_panel_corner = "top-right".into();
        let mut ctrl = ControlsConfig::default();
        ctrl.profile = "custom".into();
        ctrl.keyboard_driving = true;
        ctrl.bindings.insert("melee".into(), "MOUSE4".into());

        export_f10_bundle(&export_file, &native, &ctrl).unwrap();
        let (imported_n, imported_c, count) = import_f10_bundle(&export_file, &dir, &dir).unwrap();
        assert!(count > 10);
        assert_eq!(imported_n.resolution, "2560x1440");
        assert_eq!(imported_n.upscaler, "dlss");
        assert_eq!(imported_n.menu_panel_corner, "top-right");
        assert!(imported_c.keyboard_driving);
        assert_eq!(imported_c.bindings.get("melee").map(String::as_str), Some("MOUSE4"));

        let _ = fs::remove_dir_all(&dir);
    }
}

