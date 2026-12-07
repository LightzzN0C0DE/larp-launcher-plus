//! Opt-in log report.
//!
//! Flow: the player clicks "Prepare report" -> `prepare_report` builds the exact
//! JSON that would be sent (already scrubbed) and the UI shows it verbatim ->
//! the player ticks the consent box and clicks "Send" -> `send_report` POSTs that
//! same JSON to the single documented endpoint and returns a short report id.
//!
//! What is collected: larp's own `logs\play.log` (tail), the last entry of larp's
//! own `crashes.log`, larp/launcher versions, GPU name/VRAM/driver, OS name, RAM.
//! What is never collected: game files, game dumps, minidumps, saves, screenshots,
//! the user name, the PC name, environment variable values, IP addresses.

use anyhow::{Context, Result};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

use crate::config::{read_build_info, resolve_title_data_dir};
use crate::hardware::detect_gpus;
use crate::ini::decode_text;
use crate::models::{CrashDiagnosis, LauncherConfig};

/// The only network endpoint for reports. Set at build time through the
/// `LARP_REPORT_ENDPOINT` environment variable (see README). When it is not set,
/// the feature is shown but disabled.
pub const REPORT_ENDPOINT: Option<&str> = option_env!("LARP_REPORT_ENDPOINT");

const MAX_LOG_LINES: usize = 1500;
const MAX_LOG_CHARS: usize = 190_000;
const MAX_CRASH_CHARS: usize = 18_000;
const MAX_NOTE_CHARS: usize = 1_000;
/// Optional contact the player types (e.g. a Discord name) so a report can be answered.
const MAX_CONTACT_CHARS: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportGpu {
    pub name: String,
    pub vendor: String,
    pub vram_mb: u64,
    pub driver: String,
}

/// Exactly what goes over the wire. Field order = order shown to the player.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportPayload {
    pub schema: u32,
    pub launcher_version: String,
    pub larp_version: String,
    pub larp_channel: String,
    pub os: String,
    pub gpus: Vec<ReportGpu>,
    pub ram_gb: u64,
    pub last_exit_code: Option<i32>,
    pub crash_summary: String,
    pub crash_log_excerpt: String,
    pub note: String,
    /// Typed by the player, shown in the preview; kept as typed (not scrubbed),
    /// since a Discord name may equal the Windows user name on purpose.
    #[serde(default)]
    pub contact: String,
    /// Launcher options in effect (profile, env/bisect/AMD toggles). No paths survive the scrub.
    #[serde(default)]
    pub launcher_settings: String,
    pub log_excerpt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportPreview {
    pub endpoint: Option<String>,
    pub json: String,
    pub bytes: usize,
    pub log_path: String,
    pub log_found: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportSent {
    pub id: String,
}

pub fn prepare_report(
    cfg: &LauncherConfig,
    last_crash: Option<&CrashDiagnosis>,
    last_exit_code: Option<i32>,
    note: &str,
    contact: &str,
) -> Result<ReportPreview> {
    let scrubber = Scrubber::from_environment(cfg);
    let larp_dir = Path::new(cfg.larp_dir.trim());
    let build = read_build_info(larp_dir);

    let log_path = larp_dir.join("logs").join("play.log");
    let (log_found, log_excerpt) = match fs::read(&log_path) {
        Ok(bytes) => (true, tail(&decode_text(&bytes), MAX_LOG_LINES, MAX_LOG_CHARS)),
        Err(_) => (false, String::new()),
    };

    let crashes = resolve_title_data_dir(cfg).join("crashes.log");
    let crash_log_excerpt = fs::read(&crashes)
        .map(|b| tail(&decode_text(&b), 200, MAX_CRASH_CHARS))
        .unwrap_or_default();

    let crash_summary = last_crash
        .map(|c| format!("{} ({}) {} - {}", c.hex_code, c.exit_code, c.title_key, c.cause))
        .unwrap_or_default();

    let mut sys = sysinfo::System::new();
    sys.refresh_memory();
    let gpus = detect_gpus()
        .into_iter()
        .map(|g| ReportGpu {
            name: g.name,
            vendor: g.vendor,
            vram_mb: g.vram_mb,
            driver: g.driver_version,
        })
        .collect();

    let note: String = note.chars().take(MAX_NOTE_CHARS).collect();
    let payload = ReportPayload {
        schema: 1,
        launcher_version: env!("CARGO_PKG_VERSION").to_owned(),
        larp_version: scrubber.scrub(&build.version),
        larp_channel: build.channel.clone(),
        os: sysinfo::System::long_os_version().unwrap_or_default(),
        gpus,
        ram_gb: sys.total_memory() / (1024 * 1024 * 1024),
        last_exit_code: last_exit_code.or(cfg.last_exit_code),
        crash_summary: scrubber.scrub(&crash_summary),
        crash_log_excerpt: scrubber.scrub(&crash_log_excerpt),
        note: scrubber.scrub(&note),
        contact: contact.trim().chars().filter(|c| !c.is_control()).take(MAX_CONTACT_CHARS).collect(),
        launcher_settings: launcher_settings_json(cfg, &scrubber),
        log_excerpt: scrubber.scrub(&log_excerpt),
    };
    let json = serde_json::to_string_pretty(&payload)?;
    Ok(ReportPreview {
        endpoint: REPORT_ENDPOINT.map(str::to_owned),
        bytes: json.len(),
        json,
        log_path: log_path.display().to_string(),
        log_found,
    })
}

/// Sends the exact JSON the player reviewed. Re-parses it so nothing but the
/// documented fields can be sent, then scrubs once more.
pub async fn send_report(cfg: &LauncherConfig, reviewed_json: &str) -> Result<ReportSent> {
    let endpoint = REPORT_ENDPOINT
        .context("Esta build não tem endpoint de relatório configurado.")?;
    let mut payload: ReportPayload =
        serde_json::from_str(reviewed_json).context("relatório inválido")?;
    let s = Scrubber::from_environment(cfg);
    payload.log_excerpt = s.scrub(&payload.log_excerpt);
    payload.crash_log_excerpt = s.scrub(&payload.crash_log_excerpt);
    payload.note = s.scrub(&payload.note);
    payload.launcher_settings = s.scrub(&payload.launcher_settings);

    let client = reqwest::Client::builder()
        .user_agent(concat!("larp-launcher-plus/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(30))
        .build()?;
    let resp = client
        .post(format!("{}/v1/report", endpoint.trim_end_matches('/')))
        .json(&payload)
        .send()
        .await
        .context("falha ao enviar o relatório")?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.unwrap_or_default();
    if !status.is_success() {
        let err = body.get("error").and_then(|v| v.as_str()).unwrap_or("erro");
        anyhow::bail!("O servidor recusou o relatório (HTTP {status}: {err}).");
    }
    let id = body
        .get("id")
        .and_then(|v| v.as_str())
        .context("resposta sem id")?
        .to_owned();
    Ok(ReportSent { id })
}

fn launcher_settings_json(cfg: &LauncherConfig, scrubber: &Scrubber) -> String {
    let mut v = serde_json::json!({
        "console_profile": cfg.console_profile,
        "input_preset": cfg.input_preset,
        "update_channel": cfg.update_channel,
        "skip_intro_arg": cfg.skip_intro_arg,
        "light_mode_while_playing": cfg.light_mode_while_playing,
        "env_options": cfg.env_options,
        "bisect_options": cfg.bisect_options,
        "amd_options": cfg.amd_options,
        // Only the names of custom variables, never their values.
        "custom_env_keys": cfg.custom_env.keys().collect::<Vec<_>>(),
    });
    // Scrub each string value before encoding: paths inside JSON are escaped
    // (`D:\\x`) and would slip past a scrub of the encoded text.
    fn walk(v: &mut serde_json::Value, s: &Scrubber) {
        match v {
            serde_json::Value::String(t) => *t = s.scrub(t),
            serde_json::Value::Array(a) => a.iter_mut().for_each(|x| walk(x, s)),
            serde_json::Value::Object(o) => o.values_mut().for_each(|x| walk(x, s)),
            _ => {}
        }
    }
    walk(&mut v, scrubber);
    serde_json::to_string(&v).unwrap_or_default()
}

/// larp's log uses ANSI colour codes (`ESC[2m` ...); they are noise in a report.
fn strip_ansi(text: &str) -> String {
    match Regex::new(r"\x1b\[[0-9;?]*[A-Za-z]") {
        Ok(re) => re.replace_all(text, "").into_owned(),
        Err(_) => text.to_owned(),
    }
}

/// The title's own crash uploader prints its parameters, file names and a
/// third-party upload URL with a key into larp's stdout. None of that is ours to
/// forward: those lines are dropped, and any other URL is cut to its host.
fn drop_title_crash_upload(text: &str) -> String {
    let url = Regex::new(r"(?i)\b(https?)://([^/\s'`]+)[^\s'`]*").expect("static regex");
    text.lines()
        .filter(|l| !l.contains("BacktraceBreakpad") && !l.to_ascii_lowercase().contains("minidump"))
        .map(|l| url.replace_all(l, "$1://$2/<path removed>").into_owned())
        .collect::<Vec<_>>()
        .join("\n")
}

fn tail(text: &str, max_lines: usize, max_chars: usize) -> String {
    let text = drop_title_crash_upload(&strip_ansi(text));
    let lines: Vec<&str> = text.lines().collect();
    let start = lines.len().saturating_sub(max_lines);
    let mut out = lines[start..].join("\n");
    if out.len() > max_chars {
        let mut cut = out.len() - max_chars;
        while !out.is_char_boundary(cut) {
            cut += 1;
        }
        out = format!("[...]\n{}", &out[cut..]);
    }
    out
}

/// Removes personal data. Applied before the preview, so the preview is the truth.
pub struct Scrubber {
    literals: Vec<(String, String)>,
    patterns: Vec<(Regex, &'static str)>,
}

/// Environment variables whose values are generic and safe to leave in a log.
const ENV_KEEP: &[&str] = &[
    "OS", "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "PROCESSOR_LEVEL",
    "PROCESSOR_REVISION", "NUMBER_OF_PROCESSORS", "PATHEXT", "COMSPEC", "SYSTEMDRIVE",
    "SYSTEMROOT", "WINDIR", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432",
    "COMMONPROGRAMFILES", "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432", "PROGRAMDATA",
    "PUBLIC", "ALLUSERSPROFILE", "DRIVERDATA", "PSMODULEPATH", "SESSIONNAME",
];

impl Scrubber {
    pub fn from_environment(cfg: &LauncherConfig) -> Self {
        let mut literals: Vec<(String, String)> = Vec::new();
        let mut push = |value: &str, label: &str| {
            let v = value.trim().trim_end_matches(['\\', '/']);
            if v.len() >= 2 {
                literals.push((v.to_owned(), label.to_owned()));
            }
        };
        // Configured folders first (they may contain names), longest first below.
        push(&cfg.game_dir, "<game-dir>");
        push(&cfg.larp_dir, "<larp-dir>");
        push(&cfg.custom_cache_dir, "<cache-dir>");
        push(&cfg.custom_data_dir, "<data-dir>");
        push(&cfg.pipeline_cache_dir, "<pipeline-dir>");
        for (k, v) in std::env::vars() {
            let ku = k.to_ascii_uppercase();
            if ENV_KEEP.contains(&ku.as_str()) || ku.starts_with("LARP_") || ku == "PATH" {
                continue;
            }
            // Names of the player and the PC: scrub even when short.
            let label = match ku.as_str() {
                "USERNAME" | "USERDOMAIN" | "USERDOMAIN_ROAMINGPROFILE" => "<user>",
                "COMPUTERNAME" | "LOGONSERVER" => "<pc>",
                _ => {
                    if !looks_personal(&v) {
                        continue;
                    }
                    "<env>"
                }
            };
            push(&v, label);
        }
        for v in &cfg.custom_env {
            push(v.1, "<custom-env>");
        }
        literals.sort_by(|a, b| b.0.len().cmp(&a.0.len()));
        literals.dedup_by(|a, b| a.0.eq_ignore_ascii_case(&b.0));

        let pat = |re: &str| Regex::new(re).expect("static regex");
        let patterns = vec![
            (pat(r"(?i)([A-Z]:[\\/]+Users[\\/]+)[^\\/\r\n\x22']+"), "${1}<user>"),
            (pat(r"(?i)[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}"), "<email>"),
            (pat(r"\bS-1-5-21-[0-9-]+\b"), "<sid>"),
            (pat(r"(?i)\b(?:DESKTOP|LAPTOP)-[A-Z0-9]{5,}\b"), "<pc>"),
            (pat(r"(?i)https://(?:\w+\.)?discord(?:app)?\.com/api/webhooks/\S+"), "<webhook>"),
            (pat(r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b"), "<ip>"),
        ];
        Self { literals, patterns }
    }

    pub fn scrub(&self, text: &str) -> String {
        let mut out = text.to_owned();
        for (needle, label) in &self.literals {
            out = replace_ci(&out, needle, label);
        }
        for (re, rep) in &self.patterns {
            out = re.replace_all(&out, *rep).into_owned();
        }
        out
    }
}

/// Env values worth scrubbing: paths and long free text. Flags, numbers and
/// short generic words ("true", "1", "auto") are not personal and would
/// corrupt the log and the settings JSON if replaced.
fn looks_personal(v: &str) -> bool {
    let v = v.trim();
    if v.contains(';') {
        return false; // lists like PATH
    }
    if v.contains('\\') || v.contains('/') {
        return v.len() >= 4;
    }
    let generic = ["true", "false", "yes", "no", "on", "off", "auto", "default", "none", "null"];
    if generic.iter().any(|g| v.eq_ignore_ascii_case(g)) {
        return false;
    }
    if v.chars().all(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | '_' | 'x')) {
        return false;
    }
    v.len() >= 8
}

/// Case-insensitive replace. Values that are not paths only match whole words,
/// so a value never eats part of a longer word.
fn replace_ci(haystack: &str, needle: &str, rep: &str) -> String {
    let is_path = needle.contains('\\') || needle.contains('/') || needle.contains(':');
    let body = regex::escape(needle);
    let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
    let pattern = if is_path {
        format!("(?i){body}")
    } else {
        // \b only where the value itself starts/ends with a word character.
        let pre = if word(needle.chars().next()) { r"\b" } else { "" };
        let post = if word(needle.chars().last()) { r"\b" } else { "" };
        format!("(?i){pre}{body}{post}")
    };
    let re = match Regex::new(&pattern) {
        Ok(r) => r,
        Err(_) => return haystack.to_owned(),
    };
    re.replace_all(haystack, regex::NoExpand(rep)).into_owned()
}

#[cfg(test)]
mod tests {
    #[test]
    fn generic_env_values_are_not_scrubbed() {
        assert!(!super::looks_personal("true"));
        assert!(!super::looks_personal("false"));
        assert!(!super::looks_personal("1"));
        assert!(!super::looks_personal("12.5"));
        assert!(!super::looks_personal("auto"));
        assert!(super::looks_personal(r"D:\Games\Someone"));
        assert!(super::looks_personal("some-long-token-value"));
        // whole-word match for non-path literals
        assert_eq!(super::replace_ci("bob bobby", "bob", "<user>"), "<user> bobby");
        assert_eq!(super::replace_ci("{\"a\":true}", "bob", "<user>"), "{\"a\":true}");
    }

    use super::*;

    #[test]
    fn flag_env_values_keep_settings_json_valid() {
        std::env::set_var("ZZ_TEST_FLAG_ON", "true");
        std::env::set_var("ZZ_TEST_FLAG_OFF", "false");
        std::env::set_var("ZZ_TEST_SECRET_DIR", r"D:\Private\Place");
        let s = Scrubber::from_environment(&LauncherConfig::default());
        let out = s.scrub(r#"{"a":true,"b":false,"dir":"D:\\Private\\Place"} raw D:\Private\Place\x"#);
        assert!(out.starts_with(r#"{"a":true,"b":false,"#), "{out}");
        assert!(!out.contains("ZZ_TEST"), "{out}");
        assert!(!out.contains(r"D:\Private\Place"), "{out}");
        // Paths in the settings JSON are scrubbed before encoding.
        let mut cfg = LauncherConfig::default();
        cfg.env_options.streamline_dir = r"D:\Private\Place\sl".into();
        let json = launcher_settings_json(&cfg, &s);
        assert!(serde_json::from_str::<serde_json::Value>(&json).is_ok(), "{json}");
        assert!(!json.contains("Private"), "{json}");
    }

    #[test]
    fn scrubs_paths_names_and_env() {
        let mut cfg = LauncherConfig::default();
        cfg.game_dir = r"D:\Jogos\MariaSilva\Title".into();
        std::env::set_var("LARP_TEST_SECRET_TOKEN_X", "should-stay"); // LARP_* kept
        std::env::set_var("MY_PRIVATE_THING", "abc123secretvalue");
        let s = Scrubber::from_environment(&cfg);
        let out = s.scrub(
            "open C:\\Users\\Joao Silva\\AppData\\x.ini; game D:\\jogos\\mariasilva\\title\\a.bin \
             host DESKTOP-7Q2ABCD mail joao@example.com tok abc123secretvalue ip 192.168.0.12 drv 32.0.15.6094",
        );
        assert!(!out.contains("Joao"), "{out}");
        assert!(!out.to_lowercase().contains("mariasilva"), "{out}");
        assert!(!out.contains("DESKTOP-7Q2ABCD"), "{out}");
        assert!(!out.contains("joao@example.com"), "{out}");
        assert!(!out.contains("abc123secretvalue"), "{out}");
        assert!(!out.contains("192.168.0.12"), "{out}");
        assert!(out.contains("32.0.15.6094"), "{out}");
        assert!(out.contains("C:\\Users\\<user>"), "{out}");
    }

    #[test]
    fn strips_ansi_colours() {
        let t = "\x1b[2m2026-12-07T12:28:39Z\x1b[0m \x1b[32m INFO\x1b[0m msg";
        assert_eq!(tail(t, 10, 1000), "2026-12-07T12:28:39Z  INFO msg");
    }

    #[test]
    fn drops_title_crash_uploader_lines_and_cuts_urls() {
        let t = "a INFO title: BacktraceBreakpad:x:488:parameter `xbox.id`, value: `01`\n\
                 b Added file 'upload_file_minidump' (T:\\x.dmp)\n\
                 c see https://example.com/some/secret/key123 now\n\
                 d keep me";
        let out = tail(t, 10, 10_000);
        assert!(!out.contains("BacktraceBreakpad"));
        assert!(!out.contains("minidump"));
        assert!(!out.contains("key123"));
        assert!(out.contains("https://example.com/<path removed>"));
        assert!(out.contains("d keep me"));
    }

    #[test]
    fn tail_caps_lines_and_chars() {
        let t: String = (0..5000).map(|i| format!("line {i}\n")).collect();
        let out = tail(&t, 1500, 1_000_000);
        assert_eq!(out.lines().count(), 1500);
        assert!(tail(&t, 5000, 100).len() < 120);
    }
}
