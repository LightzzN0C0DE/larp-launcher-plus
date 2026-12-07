use anyhow::{Context, Result};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::models::{ModItem, ModsOverview, RuntimeComponent};

pub fn scan_mods_and_runtimes(larp_dir: &Path) -> ModsOverview {
    let primary_mods = larp_dir.join("mods");
    let bin_dir = larp_dir.join("bin");

    let mut search_dirs: Vec<(&str, PathBuf)> = vec![
        ("Larp\\mods", primary_mods.clone()),
        ("Larp\\bin\\mods", bin_dir.join("mods")),
    ];
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        search_dirs.push(("%LOCALAPPDATA%\\larp\\mods", local.join("larp").join("mods")));
    }

    let mut mods = Vec::new();
    let mut seen = HashSet::new();

    for (label, dir) in search_dirs {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for ent in rd.flatten() {
            let path = ent.path();
            if !path.is_file() {
                continue;
            }
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()).map(str::to_owned) else {
                continue;
            };
            let lc = file_name.to_ascii_lowercase();
            let (enabled, base_name, ext) = if lc.ends_with(".dll") {
                (true, file_name[..file_name.len() - 4].to_owned(), "dll".to_owned())
            } else if lc.ends_with(".asi") {
                (true, file_name[..file_name.len() - 4].to_owned(), "asi".to_owned())
            } else if lc.ends_with(".dll.disabled") {
                (
                    false,
                    file_name[..file_name.len() - 13].to_owned(),
                    "dll".to_owned(),
                )
            } else if lc.ends_with(".asi.disabled") {
                (
                    false,
                    file_name[..file_name.len() - 13].to_owned(),
                    "asi".to_owned(),
                )
            } else {
                continue;
            };

            let dedup_key = format!("{base_name}.{ext}").to_ascii_lowercase();
            if !seen.insert(dedup_key) {
                continue;
            }
            let size_bytes = fs::metadata(&path).map_or(0, |m| m.len());
            mods.push(ModItem {
                name: base_name,
                file_name,
                extension: ext,
                path: path.display().to_string(),
                enabled,
                size_bytes,
                source_dir: label.to_owned(),
            });
        }
    }
    mods.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));

    let runtimes = vec![
        check_runtime(
            "agility",
            "DirectX 12 Agility SDK",
            &bin_dir.join("D3D12").join("D3D12Core.dll"),
            true,
            "bin\\D3D12\\D3D12Core.dll (SDK 1.620)",
        ),
        check_runtime(
            "shaders",
            "Replacement Shaders (.dxil)",
            &bin_dir.join("shader-replace"),
            true,
            "bin\\shader-replace\\ (obrigatório)",
        ),
        check_runtime(
            "dlss",
            "NVIDIA DLSS / DLSS-G",
            &bin_dir.join("dlss").join("nvngx_dlss.dll"),
            false,
            "bin\\dlss\\nvngx_dlss.dll",
        ),
        check_runtime(
            "fsr",
            "AMD FidelityFX FSR",
            &bin_dir.join("fsr").join("amd_fidelityfx_loader_dx12.dll"),
            false,
            "bin\\fsr\\amd_fidelityfx_loader_dx12.dll",
        ),
        check_runtime(
            "sdl3",
            "SDL3 Gamepad (Switch Pro / 8BitDo / Genéricos)",
            &bin_dir.join("SDL3.dll"),
            false,
            "Opcional: coloque SDL3.dll (3.4+) em bin\\ para controles fora do XInput/DualSense",
        ),
        check_runtime(
            "streamline",
            "NVIDIA Streamline (FG / MFG Unlocker)",
            &bin_dir.join("streamline").join("sl.interposer.dll"),
            false,
            "Opcional: bin\\streamline\\sl.interposer.dll (necessário para FG Streamline / MFG externo)",
        ),
        check_runtime(
            "dittosr",
            "DittoSR Upscaler & Frame Gen",
            &bin_dir.join("dittosr").join("amd_fidelityfx_dx12.dll"),
            false,
            "Opcional: bin\\dittosr\\amd_fidelityfx_dx12.dll",
        ),
        check_runtime(
            "mfg",
            "External MFG Unlocker (winmm.dll)",
            &larp_dir.join("mfg").join("winmm.dll"),
            false,
            "Opcional (RTX 20/30): mfg\\winmm.dll (RTX 40/50 usam o unlocker nativo)",
        ),
    ];

    ModsOverview {
        mods,
        runtimes,
        mods_dir: primary_mods.display().to_string(),
    }
}

fn check_runtime(
    id: &str,
    name: &str,
    path: &Path,
    required: bool,
    details: &str,
) -> RuntimeComponent {
    let installed = path.exists();
    RuntimeComponent {
        id: id.into(),
        name: name.into(),
        path: path.display().to_string(),
        installed,
        required,
        details: details.into(),
    }
}

pub fn toggle_mod(mod_path: &str, enable: bool) -> Result<()> {
    let p = Path::new(mod_path);
    if !p.is_file() {
        anyhow::bail!("Mod não encontrado: {mod_path}");
    }
    let name = p
        .file_name()
        .and_then(|n| n.to_str())
        .context("nome de arquivo inválido")?;
    let lc = name.to_ascii_lowercase();

    let new_name = if enable {
        if lc.ends_with(".disabled") {
            name[..name.len() - 9].to_owned()
        } else {
            return Ok(());
        }
    } else if lc.ends_with(".dll") || lc.ends_with(".asi") {
        format!("{name}.disabled")
    } else {
        return Ok(());
    };

    let dest = p.with_file_name(new_name);
    fs::rename(p, &dest).with_context(|| format!("renomeando {} para {}", p.display(), dest.display()))?;
    Ok(())
}

pub fn add_mod_file(larp_dir: &Path, source_file: &str) -> Result<()> {
    let src = Path::new(source_file);
    if !src.is_file() {
        anyhow::bail!("Arquivo não encontrado: {source_file}");
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "dll" && ext != "asi" {
        anyhow::bail!("Apenas arquivos .dll ou .asi são suportados em mods\\.");
    }
    let mods_dir = larp_dir.join("mods");
    fs::create_dir_all(&mods_dir)?;
    let file_name = src.file_name().context("nome inválido")?;
    let dest = mods_dir.join(file_name);
    fs::copy(src, &dest).with_context(|| format!("copiando para {}", dest.display()))?;
    Ok(())
}

pub fn delete_mod_file(mod_path: &str) -> Result<()> {
    let p = Path::new(mod_path);
    let lc = p
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !(lc.ends_with(".dll")
        || lc.ends_with(".asi")
        || lc.ends_with(".dll.disabled")
        || lc.ends_with(".asi.disabled"))
    {
        anyhow::bail!("Recusado: arquivo não parece ser um mod (.dll/.asi).");
    }
    fs::remove_file(p).with_context(|| format!("removendo {}", p.display()))?;
    Ok(())
}
