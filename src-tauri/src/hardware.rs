use regex::Regex;
use std::path::Path;
use std::process::Command;
use sysinfo::System;

use crate::models::{GpuInfo, HardwareInfo};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn hidden_powershell(script: &str) -> Option<String> {
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    Some(String::from_utf8_lossy(&out.stdout).into_owned())
}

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

/// Queries accurate GPU list with true >4GB VRAM from Windows registry `qwMemorySize`,
/// matched to `Win32_VideoController`.
fn detect_gpus() -> Vec<GpuInfo> {
    let ps = r#"
$regMap = @{}
$keys = Get-ChildItem 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\d{4}$' }
foreach ($k in $keys) {
    try {
        $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
        $desc = $p.DriverDesc
        $qw = $p.'HardwareInformation.qwMemorySize'
        if ($desc -and $qw) {
            $bytes = if ($qw -is [byte[]]) { [BitConverter]::ToUInt64($qw, 0) } else { [uint64]$qw }
            if ($bytes -gt 0) { $regMap[$desc.Trim()] = [math]::Round($bytes / 1MB) }
        }
    } catch {}
}
$vcs = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue
$list = @()
foreach ($vc in $vcs) {
    if (-not $vc.Name) { continue }
    $n = $vc.Name.Trim()
    $vram = if ($regMap.ContainsKey($n)) { [uint64]$regMap[$n] } elseif ($vc.AdapterRAM) { [math]::Round([uint64]$vc.AdapterRAM / 1MB) } else { 0 }
    $list += [PSCustomObject]@{ name = $n; vramMb = $vram; driver = ($vc.DriverVersion -as [string]) }
}
$list | ConvertTo-Json -Compress
"#;
    let Some(raw) = hidden_powershell(ps) else {
        return Vec::new();
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    #[derive(serde::Deserialize)]
    struct RawGpu {
        name: String,
        #[serde(rename = "vramMb")]
        vram_mb: u64,
        driver: Option<String>,
    }

    let parsed: Vec<RawGpu> = if trimmed.starts_with('[') {
        serde_json::from_str(trimmed).unwrap_or_default()
    } else {
        serde_json::from_str::<RawGpu>(trimmed)
            .map(|g| vec![g])
            .unwrap_or_default()
    };

    parsed
        .into_iter()
        .filter(|g| !g.name.to_ascii_lowercase().contains("virtual") && !g.name.to_ascii_lowercase().contains("parsec"))
        .map(|g| {
            let vendor = classify_vendor(&g.name);
            let integrated = is_integrated_gpu(&g.name, g.vram_mb);
            GpuInfo {
                name: g.name,
                vendor,
                vram_mb: g.vram_mb,
                driver_version: g.driver.unwrap_or_default(),
                is_integrated: integrated,
            }
        })
        .collect()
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

/// Checks if `pipelines_dir` is already present in Windows Defender ExclusionPath.
pub fn check_defender_exclusion(pipelines_dir: &Path) -> Option<bool> {
    let target = pipelines_dir.display().to_string().replace('\'', "''");
    let ps = format!(
        "try {{ $p = (Get-MpPreference -ErrorAction Stop).ExclusionPath; if ($p -and ($p | Where-Object {{ $_.TrimEnd('\\') -ieq '{}'.TrimEnd('\\') }})) {{ 'YES' }} else {{ 'NO' }} }} catch {{ 'ERR' }}",
        target
    );
    let out = hidden_powershell(&ps)?;
    match out.trim() {
        "YES" => Some(true),
        "NO" => Some(false),
        _ => None,
    }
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
