use regex::Regex;
use std::path::Path;
use std::process::Command;
use sysinfo::System;

use crate::models::{GpuInfo, HardwareInfo};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn classify_vendor(name: &str) -> String {
    let lc = name.to_ascii_lowercase();
    if lc.contains("nvidia") || lc.contains("geforce") || lc.contains("rtx") || lc.contains("gtx") {
        "nvidia".into()
    } else if lc.contains("amd") || lc.contains("radeon") {
        "amd".into()
    } else if lc.contains("intel") || lc.contains("arc") || lc.contains("uhd") || lc.contains("iris") {
        "intel".into()
    } else {
        "unknown".into()
    }
}

fn is_integrated_gpu(name: &str, vram_mb: u64) -> bool {
    let lc = name.to_ascii_lowercase();
    if lc.contains("uhd graphics")
        || lc.contains("iris")
        || lc.contains("radeon(tm) graphics")
        || lc.contains("vega") && vram_mb <= 2048
        || lc.contains("microsoft basic")
    {
        return true;
    }
    false
}

/// GPU list without spawning any process: names/driver from WMI
/// (`Win32_VideoController`, via COM) and true >4 GB VRAM from the display class
/// key `HardwareInformation.qwMemorySize` in the registry (read-only).
/// The main GPU's vendor ("nvidia" | "amd" | ...), detected once per run.
pub fn primary_gpu_vendor() -> Option<String> {
    static V: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    V.get_or_init(|| {
        let gpus = detect_gpus();
        gpus.iter()
            .find(|g| !g.is_integrated && (g.vendor == "nvidia" || g.vendor == "amd"))
            .or_else(|| gpus.iter().max_by_key(|g| g.vram_mb))
            .map(|g| g.vendor.clone())
    })
    .clone()
}

pub fn detect_gpus() -> Vec<GpuInfo> {
    #[derive(serde::Deserialize)]
    #[serde(rename = "Win32_VideoController")]
    #[serde(rename_all = "PascalCase")]
    struct Vc {
        name: Option<String>,
        driver_version: Option<String>,
        #[serde(rename = "AdapterRAM")]
        adapter_ram: Option<u32>,
    }

    let reg_vram = registry_vram_map();
    let vcs: Vec<Vc> = (|| -> Option<Vec<Vc>> {
        let con = wmi::WMIConnection::new().ok()?;
        con.query::<Vc>().ok()
    })()
    .unwrap_or_default();

    vcs.into_iter()
        .filter_map(|vc| {
            let name = vc.name?.trim().to_owned();
            let lc = name.to_ascii_lowercase();
            if name.is_empty() || lc.contains("virtual") || lc.contains("parsec") {
                return None;
            }
            let vram_mb = reg_vram
                .iter()
                .find(|(desc, _)| desc.eq_ignore_ascii_case(&name))
                .map(|(_, mb)| *mb)
                .unwrap_or_else(|| vc.adapter_ram.map(|b| b as u64 / (1024 * 1024)).unwrap_or(0));
            let vendor = classify_vendor(&name);
            let integrated = is_integrated_gpu(&name, vram_mb);
            Some(GpuInfo {
                name,
                vendor,
                vram_mb,
                driver_version: vc.driver_version.unwrap_or_default(),
                is_integrated: integrated,
            })
        })
        .collect()
}

#[cfg(windows)]
fn registry_vram_map() -> Vec<(String, u64)> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    let mut out = Vec::new();
    let Ok(class) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(
        r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}",
    ) else {
        return out;
    };
    for sub in class.enum_keys().flatten() {
        if sub.len() != 4 || !sub.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let Ok(k) = class.open_subkey(&sub) else { continue };
        let Ok(desc) = k.get_value::<String, _>("DriverDesc") else { continue };
        let bytes = k
            .get_value::<u64, _>("HardwareInformation.qwMemorySize")
            .ok()
            .or_else(|| {
                k.get_raw_value("HardwareInformation.qwMemorySize").ok().and_then(|v| {
                    let b = v.bytes;
                    (b.len() >= 8).then(|| u64::from_le_bytes(b[..8].try_into().unwrap()))
                })
            });
        if let Some(b) = bytes.filter(|b| *b > 0) {
            out.push((desc.trim().to_owned(), b / (1024 * 1024)));
        }
    }
    out
}

#[cfg(not(windows))]
fn registry_vram_map() -> Vec<(String, u64)> {
    Vec::new()
}

/// Queries `larp.exe nv-profile` without admin rights.
pub fn query_nv_profile(larp_dir: &Path) -> (Option<u32>, String) {
    let exe = larp_dir.join("bin").join("larp.exe");
    if !exe.is_file() {
        return (None, String::new());
    }
    let mut cmd = Command::new(&exe);
    cmd.arg("nv-profile");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let Ok(out) = cmd.output() else {
        return (None, String::new());
    };
    let combined = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    )
    .trim()
    .to_owned();

    let mb = Regex::new(r"(\d+)\s*MiB")
        .ok()
        .and_then(|re| re.captures(&combined))
        .and_then(|c| c[1].parse::<u32>().ok());
    (mb, combined)
}

/// Reading Defender's exclusion list needs admin rights, and the launcher never
/// runs hidden PowerShell, so the state is reported as unknown (None). The UI
/// shows the exact command and runs it only on click, through UAC.
pub fn check_defender_exclusion(_pipelines_dir: &Path) -> Option<bool> {
    None
}

/// Detects running processes known to conflict with LARP's native DualSense / SDL3 / Raw Input handling.
pub fn scan_conflicting_processes(sys: &System) -> Vec<String> {
    let mut found = Vec::new();
    let targets = [
        ("steam.exe", "Steam (Steam Input)"),
        ("ds4windows.exe", "DS4Windows"),
        ("betterjoyforcemu.exe", "BetterJoy"),
        ("reWASD.exe", "reWASD"),
        ("x360ce.exe", "x360ce"),
    ];
    for proc_ in sys.processes().values() {
        let name = proc_.name().to_string_lossy();
        for (exe, label) in targets {
            if name.eq_ignore_ascii_case(exe) && !found.iter().any(|x: &String| x == label) {
                found.push(label.to_owned());
            }
        }
    }
    found
}

pub fn collect_hardware_info(larp_dir: &Path, pipelines_dir: &Path) -> HardwareInfo {
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_cpu_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let gpus = detect_gpus();
    let primary_gpu = gpus
        .iter()
        .find(|g| !g.is_integrated && (g.vendor == "nvidia" || g.vendor == "amd"))
        .or_else(|| gpus.iter().max_by_key(|g| g.vram_mb))
        .cloned();
    let has_multiple_gpus = gpus.len() > 1;

    let cpu_name = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_owned())
        .unwrap_or_else(|| "Unknown CPU".into());
    let logical_cores = sys.cpus().len();
    let total_ram_mb = sys.total_memory() / (1024 * 1024);
    let available_ram_mb = sys.available_memory() / (1024 * 1024);
    let pagefile_total_mb = sys.total_swap() / (1024 * 1024);

    let (nv_shader_heap_mb, nv_profile_raw) = if primary_gpu
        .as_ref()
        .is_some_and(|g| g.vendor == "nvidia")
    {
        query_nv_profile(larp_dir)
    } else {
        (None, String::new())
    };

    let defender_excluded = check_defender_exclusion(pipelines_dir);
    let conflicting_processes = scan_conflicting_processes(&sys);

    HardwareInfo {
        gpus,
        primary_gpu,
        has_multiple_gpus,
        cpu_name,
        logical_cores,
        total_ram_mb,
        available_ram_mb,
        pagefile_total_mb,
        nv_shader_heap_mb,
        nv_profile_raw,
        defender_excluded,
        conflicting_processes,
    }
}
