use anyhow::{Context, Result};
use regex::Regex;
use std::fs;
use std::path::{Path, PathBuf};

use crate::ini::decode_text;
use crate::models::{BuildInfo, LauncherConfig};

pub const DEFAULT_TITLE_ID: &str = "7952987A";

/// Resolves config file path: portable `larp-launcher.json` beside exe if writable/present,
/// otherwise `%LOCALAPPDATA%\larp-launcher\config.json`.
pub fn config_file_path() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let portable = dir.join("larp-launcher.json");
            if portable.is_file() {
                return portable;
            }
        }
    }
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("larp-launcher").join("config.json")
}

/// Auto-detects an existing `Larp\` directory near the launcher executable or workspace.
pub fn detect_larp_dir() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("Larp"));
        candidates.push(cwd.clone());
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("Larp"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("Larp"));
            candidates.push(dir.to_path_buf());
            if let Some(parent) = dir.parent() {
                candidates.push(parent.join("Larp"));
                if let Some(grand) = parent.parent() {
                    candidates.push(grand.join("Larp"));
                    if let Some(great) = grand.parent() {
                        candidates.push(great.join("Larp"));
                    }
                }
            }
        }
    }
    candidates
        .into_iter()
        .find(|p| has_larp(p))
}

/// The AMD build's name beside `larp.exe` in ports that ship both (the
/// PowerShell Larp-Launcher and its PGO builds).
pub const LARP_AMD_EXE: &str = "larp-amd.exe";

/// `dir` holds a larp build: `bin\larp.exe` or `bin\larp-amd.exe`.
pub fn has_larp(dir: &Path) -> bool {
    let bin = dir.join("bin");
    bin.join("larp.exe").is_file() || bin.join(LARP_AMD_EXE).is_file()
}

/// The exe to run for this GPU vendor: on AMD, `bin\larp-amd.exe` when the
/// port has it; otherwise `bin\larp.exe` (or the AMD one if it is the only
/// one). A port with a single `larp.exe` (an AMD-channel build included)
/// runs as before.
pub fn larp_exe_for(larp_dir: &Path, vendor: Option<&str>) -> std::path::PathBuf {
    let bin = larp_dir.join("bin");
    let main = bin.join("larp.exe");
    let amd = bin.join(LARP_AMD_EXE);
    if (vendor == Some("amd") || !main.is_file()) && amd.is_file() {
        amd
    } else {
        main
    }
}

/// [`larp_exe_for`] with this PC's main GPU.
pub fn larp_exe(larp_dir: &Path) -> std::path::PathBuf {
    larp_exe_for(larp_dir, crate::hardware::primary_gpu_vendor().as_deref())
}

/// Up to v1.4.9 the VRAM presets wrote a fixed stream budget (1500/2500/3000
/// MB) and kept-mips cap (256/512 MB). Larp sizes both itself; the fixed
/// budget filled up and textures stopped streaming (blurry/broken
/// characters). Clears exactly those values once, so the player's own
/// other choices stay.
pub fn undo_old_presets(cfg: &mut LauncherConfig) {
    if cfg.presets_v2 {
        return;
    }
    let env = &mut cfg.env_options;
    if matches!(env.stream_budget_mb, Some(1500 | 2500 | 3000)) {
        env.stream_budget_mb = None;
    }
    if matches!(env.kept_mips_mb, Some(256 | 512)) {
        env.kept_mips_mb = None;
    }
    cfg.presets_v2 = true;
}

pub fn load_config() -> LauncherConfig {
    let path = config_file_path();
    let mut cfg: LauncherConfig = fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    undo_old_presets(&mut cfg);

    // Auto-fill Larp dir if empty or missing
    if cfg.larp_dir.trim().is_empty()
        || !has_larp(Path::new(&cfg.larp_dir))
    {
        if let Some(found) = detect_larp_dir() {
            cfg.larp_dir = found.display().to_string();
        }
    }

    // If game_dir is empty, try reading `Larp\game-dir.txt`
    if cfg.game_dir.trim().is_empty() && !cfg.larp_dir.trim().is_empty() {
        if let Some(from_txt) = read_game_dir_txt(Path::new(&cfg.larp_dir)) {
            cfg.game_dir = from_txt;
        }
    }

    cfg
}

pub fn save_config(cfg: &LauncherConfig) -> Result<()> {
    let path = config_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(cfg)?;
    fs::write(&path, json).with_context(|| format!("saving {}", path.display()))?;

    // Sync `game-dir.txt` if Larp dir & game dir are set
    if !cfg.larp_dir.trim().is_empty() && !cfg.game_dir.trim().is_empty() {
        let larp = Path::new(&cfg.larp_dir);
        if larp.is_dir() {
            let _ = write_game_dir_txt(larp, &cfg.game_dir);
        }
    }
    Ok(())
}

pub fn read_game_dir_txt(larp_dir: &Path) -> Option<String> {
    let file = larp_dir.join("game-dir.txt");
    let bytes = fs::read(file).ok()?;
    let text = decode_text(&bytes);
    let line = text.lines().next()?.trim().trim_matches('"').to_owned();
    (!line.is_empty()).then_some(line)
}

pub fn write_game_dir_txt(larp_dir: &Path, game_dir: &str) -> Result<()> {
    let file = larp_dir.join("game-dir.txt");
    let clean = game_dir.trim().trim_matches('"');
    fs::write(&file, format!("{clean}\r\n")).with_context(|| format!("writing {}", file.display()))
}

pub fn resolve_data_dir(cfg: &LauncherConfig) -> PathBuf {
    if !cfg.custom_data_dir.trim().is_empty() {
        return PathBuf::from(cfg.custom_data_dir.trim());
    }
    if !cfg.larp_dir.trim().is_empty() {
        return PathBuf::from(cfg.larp_dir.trim()).join("data");
    }
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("larp").join("data")
}

pub fn resolve_cache_dir(cfg: &LauncherConfig) -> PathBuf {
    if !cfg.custom_cache_dir.trim().is_empty() {
        return PathBuf::from(cfg.custom_cache_dir.trim());
    }
    if !cfg.larp_dir.trim().is_empty() {
        return PathBuf::from(cfg.larp_dir.trim()).join("cache");
    }
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("larp").join("cache")
}

/// Extracts TitleId from `<game_dir>\MicrosoftGame.config` if present, else returns `7952987A`.
pub fn resolve_title_id(cfg: &LauncherConfig) -> String {
    if !cfg.game_dir.trim().is_empty() {
        let manifest = Path::new(&cfg.game_dir).join("MicrosoftGame.config");
        if let Ok(text) = fs::read_to_string(manifest) {
            if let Ok(re) = Regex::new(r"(?i)<TitleId>\s*([0-9a-fA-F]{8})\s*</TitleId>") {
                if let Some(cap) = re.captures(&text) {
                    return cap[1].to_ascii_uppercase();
                }
            }
        }
    }
    DEFAULT_TITLE_ID.to_owned()
}

pub fn resolve_title_data_dir(cfg: &LauncherConfig) -> PathBuf {
    resolve_data_dir(cfg).join(resolve_title_id(cfg))
}

/// Reads `Larp\BUILD.txt` and checks `bin\larp.exe` & `bin\shader-replace`.
pub fn read_build_info(larp_dir: &Path) -> BuildInfo {
    let mut info = BuildInfo::default();
    info.larp_exe_exists = has_larp(larp_dir);

    let shader_dir = larp_dir.join("bin").join("shader-replace");
    if let Ok(rd) = fs::read_dir(&shader_dir) {
        info.shader_replace_count = rd
            .flatten()
            .filter(|e| {
                e.path()
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("dxil"))
            })
            .count();
    }

    let build_txt = larp_dir.join("BUILD.txt");
    if let Ok(bytes) = fs::read(&build_txt) {
        let text = decode_text(&bytes);
        for (idx, line) in text.lines().enumerate() {
            let trimmed = line.trim();
            if idx == 0 {
                info.raw_header = trimmed.to_owned();
                if let Ok(re) = Regex::new(r"(v\d+\.\d+\.\d+[\w\.-]*)") {
                    if let Some(cap) = re.captures(trimmed) {
                        info.version = cap[1].to_owned();
                    }
                }
                let lower = trimmed.to_ascii_lowercase();
                if lower.contains("amd") {
                    info.channel = "amd".to_owned();
                } else if lower.contains("linux") {
                    info.channel = "linux".to_owned();
                } else {
                    info.channel = "nvidia".to_owned();
                }
            } else if let Some(v) = trimmed.strip_prefix("Branch:") {
                info.branch = v.trim().to_owned();
                if info.branch.contains("amd") {
                    info.channel = "amd".to_owned();
                }
            } else if let Some(v) = trimmed.strip_prefix("Commit:") {
                info.commit = v.trim().to_owned();
            } else if let Some(v) = trimmed.strip_prefix("larp.exe SHA-256:") {
                info.sha256 = v.trim().to_owned();
            } else if let Some(v) = trimmed.strip_prefix("Built UTC:") {
                info.built_utc = v.trim().to_owned();
            } else if trimmed.starts_with("Shader Cache Impact") {
                if let Some((_, val)) = trimmed.split_once(':') {
                    info.shader_cache_impact = val.trim().to_owned();
                }
            }
        }
    }

    if info.version.is_empty() && info.larp_exe_exists {
        info.version = "local".to_owned();
        // Self-built larp without BUILD.txt: the channel is not known.
        info.channel = "unknown".to_owned();
    }

    info
}

#[cfg(test)]
mod old_preset_tests {
    use super::*;

    #[test]
    fn picks_the_amd_exe_only_on_amd_when_present() {
        let d = std::env::temp_dir().join(format!("larp-amdexe-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("bin")).unwrap();
        fs::write(d.join("bin").join("larp.exe"), b"x").unwrap();
        let name = |v| larp_exe_for(&d, v).file_name().unwrap().to_string_lossy().into_owned();
        assert_eq!(name(Some("amd")), "larp.exe", "single exe: as before");
        fs::write(d.join("bin").join(LARP_AMD_EXE), b"x").unwrap();
        assert_eq!(name(Some("amd")), LARP_AMD_EXE);
        assert_eq!(name(Some("nvidia")), "larp.exe");
        assert_eq!(name(None), "larp.exe");
        fs::remove_file(d.join("bin").join("larp.exe")).unwrap();
        assert_eq!(name(Some("nvidia")), LARP_AMD_EXE, "only the AMD one");
        assert!(has_larp(&d));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn clears_the_old_preset_budget_once() {
        let mut cfg = LauncherConfig::default();
        cfg.env_options.stream_budget_mb = Some(2500);
        cfg.env_options.kept_mips_mb = Some(512);
        undo_old_presets(&mut cfg);
        assert_eq!(cfg.env_options.stream_budget_mb, None);
        assert_eq!(cfg.env_options.kept_mips_mb, None);
        assert!(cfg.presets_v2);
        // After that, a value the player picks stays.
        cfg.env_options.stream_budget_mb = Some(2500);
        undo_old_presets(&mut cfg);
        assert_eq!(cfg.env_options.stream_budget_mb, Some(2500));
        // A value no preset wrote is never touched.
        let mut other = LauncherConfig::default();
        other.env_options.stream_budget_mb = Some(4000);
        undo_old_presets(&mut other);
        assert_eq!(other.env_options.stream_budget_mb, Some(4000));
    }
}
