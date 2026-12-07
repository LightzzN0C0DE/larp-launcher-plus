//! Opening URLs/settings and the few admin actions, through ShellExecuteExW.
//!
//! No hidden PowerShell and no `-ExecutionPolicy Bypass`: admin actions always
//! go through the normal Windows UAC prompt and run in a VISIBLE window, so the
//! player sees exactly what runs.

use anyhow::{bail, Result};
use std::path::Path;

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// verb: "open" or "runas". Returns the process exit code when `wait` is true.
#[cfg(windows)]
fn shell_execute(verb: &str, file: &str, params: &str, wait: bool) -> Result<Option<u32>> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let verb_w = wide(verb);
    let file_w = wide(file);
    let params_w = wide(params);
    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = if wait { SEE_MASK_NOCLOSEPROCESS } else { 0 };
    info.lpVerb = verb_w.as_ptr();
    info.lpFile = file_w.as_ptr();
    info.lpParameters = if params.is_empty() { std::ptr::null() } else { params_w.as_ptr() };
    info.nShow = SW_SHOWNORMAL;
    let ok = unsafe { ShellExecuteExW(&mut info) };
    if ok == 0 {
        bail!("A ação foi cancelada ou falhou ({}).", std::io::Error::last_os_error());
    }
    if !wait || info.hProcess.is_null() {
        return Ok(None);
    }
    let mut code: u32 = 0;
    unsafe {
        WaitForSingleObject(info.hProcess, INFINITE);
        GetExitCodeProcess(info.hProcess, &mut code);
        CloseHandle(info.hProcess);
    }
    Ok(Some(code))
}

#[cfg(not(windows))]
fn shell_execute(_verb: &str, _file: &str, _params: &str, _wait: bool) -> Result<Option<u32>> {
    bail!("only supported on Windows")
}

/// Opens an https URL in the default browser. Other schemes are refused.
pub fn open_url(url: &str) -> Result<()> {
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace() || c == '"') {
        bail!("URL recusada: só links https são abertos.");
    }
    shell_execute("open", url, "", false).map(|_| ())
}

/// Opens Windows Settings > Display > Graphics.
pub fn open_graphics_settings() -> Result<()> {
    shell_execute("open", "ms-settings:display-advancedgraphics", "", false).map(|_| ())
}

/// Runs `exe args` elevated (UAC prompt, visible window) and waits.
pub fn run_elevated(exe: &Path, args: &str) -> Result<u32> {
    let code = shell_execute("runas", &exe.display().to_string(), args, true)?;
    Ok(code.unwrap_or(0))
}

/// The exact Defender command, shown to the player before anything runs.
pub fn defender_command(dir: &Path, add: bool) -> String {
    let cmdlet = if add { "Add-MpPreference" } else { "Remove-MpPreference" };
    format!(
        "{cmdlet} -ExclusionPath '{}'",
        dir.display().to_string().replace('\'', "''")
    )
}

/// Runs the Defender command in a visible, elevated PowerShell window.
pub fn run_defender_command(dir: &Path, add: bool) -> Result<()> {
    let cmd = defender_command(dir, add);
    let ps = Path::new(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe");
    let args = format!("-NoProfile -Command \"{}; Start-Sleep -Seconds 3\"", cmd.replace('"', "\\\""));
    let code = run_elevated(ps, &args)?;
    if code != 0 {
        bail!("O Windows Defender recusou a alteração (código {code}).");
    }
    Ok(())
}
