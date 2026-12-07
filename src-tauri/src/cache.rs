use anyhow::{Context, Result};
use chrono::{DateTime, Local};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use walkdir::WalkDir;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use crate::config::resolve_cache_dir;
use crate::hardware::{check_defender_exclusion, CREATE_NO_WINDOW};
use crate::models::{CacheOverview, DriverBlobFolder, LauncherConfig};

fn folder_size_and_count(dir: &Path) -> (u64, usize) {
    if !dir.is_dir() {
        return (0, 0);
    }
    let mut size = 0u64;
    let mut count = 0usize;
    for ent in WalkDir::new(dir).into_iter().flatten() {
        if ent.file_type().is_file() {
            count += 1;
            if let Ok(m) = ent.metadata() {
                size = size.saturating_add(m.len());
            }
        }
    }
    (size, count)
}

pub fn resolve_pipelines_dir(cfg: &LauncherConfig) -> PathBuf {
    if !cfg.pipeline_cache_dir.trim().is_empty() {
        return PathBuf::from(cfg.pipeline_cache_dir.trim());
    }
    resolve_cache_dir(cfg).join("pipelines")
}

pub fn get_cache_overview(cfg: &LauncherConfig) -> CacheOverview {
    let cache_dir = resolve_cache_dir(cfg);
    let pipelines_dir = resolve_pipelines_dir(cfg);

    let (shaders_size, _) = folder_size_and_count(&cache_dir.join("shaders"));
    let (pipelines_size, _) = folder_size_and_count(&pipelines_dir);
    let (images_size, _) = folder_size_and_count(&cache_dir.join("images"));
    let (dstorage_size, _) = folder_size_and_count(&cache_dir.join("dstorage"));

    let total_size_bytes = shaders_size + pipelines_size + images_size + dstorage_size;

    // Inspect drawn-pipelines.txt
    let drawn_path = pipelines_dir.join("drawn-pipelines.txt");
    let (has_drawn_pipelines, drawn_pipelines_count) = if let Ok(txt) = fs::read_to_string(&drawn_path) {
        let count = txt.lines().filter(|l| !l.trim().is_empty()).count();
        (true, count)
    } else {
        (false, 0)
    };

    // Inspect driver blob folders (`blobs-windows-v1-*` and legacy `blobs`)
    let mut blob_folders = Vec::new();
    if let Ok(rd) = fs::read_dir(&pipelines_dir) {
        for ent in rd.flatten() {
            let p = ent.path();
            if !p.is_dir() {
                continue;
            }
            let Some(name) = p.file_name().and_then(|n| n.to_str()).map(str::to_owned) else {
                continue;
            };
            if name == "blobs" || name.starts_with("blobs-") {
                let (size_bytes, file_count) = folder_size_and_count(&p);
                let modified_at = fs::metadata(&p)
                    .and_then(|m| m.modified())
                    .map(|t| {
                        let dt: DateTime<Local> = t.into();
                        dt.format("%Y-%m-%d %H:%M").to_string()
                    })
                    .unwrap_or_default();
                blob_folders.push(DriverBlobFolder {
                    is_legacy: name == "blobs",
                    name,
                    path: p.display().to_string(),
                    size_bytes,
                    file_count,
                    modified_at,
                });
            }
        }
    }
    blob_folders.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));

    let defender_excluded = check_defender_exclusion(&pipelines_dir);

    CacheOverview {
        cache_dir: cache_dir.display().to_string(),
        pipelines_dir: pipelines_dir.display().to_string(),
        total_size_bytes,
        shaders_size_bytes: shaders_size,
        pipelines_size_bytes: pipelines_size,
        images_size_bytes: images_size,
        dstorage_size_bytes: dstorage_size,
        has_drawn_pipelines,
        drawn_pipelines_count,
        blob_folders,
        defender_excluded,
    }
}

/// Safely removes one driver blob folder inside `pipelines_dir` (never touches saves).
pub fn delete_blob_folder(cfg: &LauncherConfig, folder_name: &str) -> Result<()> {
    if folder_name.contains("..") || folder_name.contains('\\') || folder_name.contains('/') {
        anyhow::bail!("Nome de pasta inválido.");
    }
    if !(folder_name == "blobs" || folder_name.starts_with("blobs-")) {
        anyhow::bail!("Apenas pastas blobs* podem ser removidas aqui.");
    }
    let target = resolve_pipelines_dir(cfg).join(folder_name);
    if target.is_dir() {
        fs::remove_dir_all(&target).with_context(|| format!("removendo {}", target.display()))?;
    }
    Ok(())
}

/// Clears shader/pipeline caches cleanly (never touches `data\` saves/settings).
pub fn clear_cache(cfg: &LauncherConfig, include_shaders: bool) -> Result<()> {
    let pipelines_dir = resolve_pipelines_dir(cfg);
    if pipelines_dir.is_dir() {
        fs::remove_dir_all(&pipelines_dir)?;
    }
    if include_shaders {
        let shaders_dir = resolve_cache_dir(cfg).join("shaders");
        if shaders_dir.is_dir() {
            fs::remove_dir_all(&shaders_dir)?;
        }
    }
    Ok(())
}

/// Adds or removes Windows Defender ExclusionPath on `cache\pipelines` with UAC elevation.
pub fn toggle_defender_exclusion(cfg: &LauncherConfig, add: bool) -> Result<()> {
    let pipelines_dir = resolve_pipelines_dir(cfg);
    fs::create_dir_all(&pipelines_dir)?;
    let target = pipelines_dir.display().to_string().replace('\'', "''");
    let cmdlet = if add {
        "Add-MpPreference"
    } else {
        "Remove-MpPreference"
    };
    let inner = format!("{cmdlet} -ExclusionPath '{target}'");
    let ps = format!(
        "$p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-Command', \"{}\") -Verb RunAs -PassThru -Wait; exit $p.ExitCode",
        inner.replace('"', "`\"")
    );
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let status = cmd.status().context("solicitando elevação UAC para Windows Defender")?;
    if !status.success() {
        anyhow::bail!("Exclusão do Windows Defender cancelada ou falhou.");
    }
    Ok(())
}
