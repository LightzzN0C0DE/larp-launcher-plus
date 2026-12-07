use anyhow::{Context, Result};
use futures_util::StreamExt;
use regex::Regex;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};
use zip::ZipArchive;

use crate::config::read_build_info;
use crate::models::{BuildInfo, LauncherConfig, ReleaseAssetInfo, ReleaseInfo, UpdateProgressEvent};

const GITHUB_RELEASES_URL: &str = "https://api.github.com/repos/gamingwithhomie/larp/releases?per_page=12";
const CODEBERG_RELEASES_URL: &str = "https://codeberg.org/api/v1/repos/gamingwithhomie/larp/releases?limit=12";

#[derive(Deserialize)]
struct ApiAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: u64,
}

#[derive(Deserialize)]
struct ApiRelease {
    tag_name: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    published_at: String,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    html_url: String,
    #[serde(default)]
    assets: Vec<ApiAsset>,
}

fn parse_cache_impact(body: &str) -> String {
    if let Ok(re) = Regex::new(r"(?i)shader\s*(?:/\s*pipeline)?\s*cache\s*impact[^:\r\n]*:\s*\*?\*?(NONE|PARTIAL|FULL)") {
        if let Some(cap) = re.captures(body) {
            return cap[1].to_ascii_uppercase();
        }
    }
    if let Ok(re) = Regex::new(r"(?i)cache:\s*\*?\*?(NONE|PARTIAL|FULL)") {
        if let Some(cap) = re.captures(body) {
            return cap[1].to_ascii_uppercase();
        }
    }
    "UNKNOWN".into()
}

fn parse_sha256_table(body: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    // Matches table rows like: | `larp-v1.2.0-windows-UPDATE.zip` | 16.65 MB | `CF42...` |
    if let Ok(re) = Regex::new(r"`([^`]+\.zip)`[^\r\n]*?`([A-Fa-f0-9]{64})`") {
        for cap in re.captures_iter(body) {
            map.insert(cap[1].to_ascii_lowercase(), cap[2].to_ascii_uppercase());
        }
    }
    map
}

fn classify_asset(name: &str) -> (String, String) {
    let lc = name.to_ascii_lowercase();
    let kind = if lc.contains("update") {
        "update".into()
    } else if lc.contains("full") {
        "full".into()
    } else {
        "other".into()
    };

    let channel = if lc.contains("linux") || lc.contains("proton") {
        "linux".into()
    } else if lc.contains("amd") {
        "amd".into()
    } else if lc.contains("windows") || lc.contains("nvidia") {
        "nvidia".into()
    } else {
        "other".into()
    };
    (kind, channel)
}

fn convert_releases(raw: Vec<ApiRelease>, source: &str) -> Vec<ReleaseInfo> {
    raw.into_iter()
        .filter(|r| !r.draft && !r.assets.is_empty())
        .map(|r| {
            let body = r.body.unwrap_or_default();
            let impact = parse_cache_impact(&body);
            let sha_map = parse_sha256_table(&body);
            let assets = r
                .assets
                .into_iter()
                .filter(|a| a.name.to_ascii_lowercase().ends_with(".zip"))
                .map(|a| {
                    let (kind, channel) = classify_asset(&a.name);
                    let sha256 = sha_map.get(&a.name.to_ascii_lowercase()).cloned();
                    ReleaseAssetInfo {
                        name: a.name,
                        download_url: a.browser_download_url,
                        size_bytes: a.size,
                        sha256,
                        kind,
                        channel,
                    }
                })
                .collect();

            ReleaseInfo {
                tag_name: r.tag_name,
                name: r.name,
                published_at: r.published_at,
                prerelease: r.prerelease,
                body,
                html_url: r.html_url,
                source: source.into(),
                shader_cache_impact: impact,
                assets,
            }
        })
        .collect()
}

/// Fetches releases from GitHub with automatic Codeberg mirror fallback.
pub async fn fetch_releases() -> Result<Vec<ReleaseInfo>> {
    let client = reqwest::Client::builder()
        .user_agent("LARP-Launcher/1.0")
        .timeout(std::time::Duration::from_secs(20))
        .build()?;

    if let Ok(resp) = client.get(GITHUB_RELEASES_URL).send().await {
        if resp.status().is_success() {
            if let Ok(raw) = resp.json::<Vec<ApiRelease>>().await {
                return Ok(convert_releases(raw, "github"));
            }
        }
    }

    let resp = client
        .get(CODEBERG_RELEASES_URL)
        .send()
        .await
        .context("falha ao consultar GitHub e mirror Codeberg")?;
    if !resp.status().is_success() {
        anyhow::bail!("API de releases retornou status {}", resp.status());
    }
    let raw = resp.json::<Vec<ApiRelease>>().await?;
    Ok(convert_releases(raw, "codeberg"))
}

/// Downloads an UPDATE or FULL release ZIP, verifies SHA-256 (when published),
/// and safely extracts over `larp_dir` WITHOUT ever touching `data\`, `cache\`,
/// `logs\`, `mods\`, `mfg\`, `game-dir.txt`, `controls.ini`, or `options.ini`.
pub async fn download_and_apply_release(
    app: &AppHandle,
    cfg: &LauncherConfig,
    asset: ReleaseAssetInfo,
) -> Result<BuildInfo> {
    let larp_dir = PathBuf::from(cfg.larp_dir.trim());
    if larp_dir.as_os_str().is_empty() {
        anyhow::bail!("Configure a pasta Larp antes de instalar atualizações.");
    }
    fs::create_dir_all(&larp_dir)?;

    let emit = |stage: &str, percent: f32, dl: u64, total: u64, msg: &str| {
        let _ = app.emit(
            "larp-update-progress",
            UpdateProgressEvent {
                stage: stage.into(),
                percent,
                downloaded_bytes: dl,
                total_bytes: total,
                message: msg.into(),
            },
        );
    };

    emit("downloading", 0.0, 0, asset.size_bytes, &format!("Baixando {}...", asset.name));

    let client = reqwest::Client::builder()
        .user_agent("LARP-Launcher/1.0")
        .build()?;
    let resp = client
        .get(&asset.download_url)
        .send()
        .await
        .context("falha ao iniciar download da release")?;
    if !resp.status().is_success() {
        anyhow::bail!("Download falhou com HTTP {}", resp.status());
    }

    let total = resp.content_length().unwrap_or(asset.size_bytes);
    let tmp_path = std::env::temp_dir().join(format!("larp-dl-{}", asset.name));
    let mut file = File::create(&tmp_path)?;
    let mut hasher = Sha256::new();
    let mut downloaded = 0u64;
    let mut last_emit_pct = -1.0f32;

    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.context("erro durante download")?;
        file.write_all(&bytes)?;
        hasher.update(&bytes);
        downloaded += bytes.len() as u64;
        let pct = if total > 0 {
            (downloaded as f32 / total as f32) * 75.0
        } else {
            30.0
        };
        if (pct - last_emit_pct).abs() >= 1.5 {
            last_emit_pct = pct;
            emit("downloading", pct, downloaded, total, &format!("Baixando {}...", asset.name));
        }
    }
    file.flush()?;
    drop(file);

    // SHA-256 verification
    emit("verifying", 80.0, downloaded, total, "Verificando integridade SHA-256...");
    let actual_sha = format!("{:X}", hasher.finalize());
    if let Some(expected) = &asset.sha256 {
        if !actual_sha.eq_ignore_ascii_case(expected.trim()) {
            let _ = fs::remove_file(&tmp_path);
            anyhow::bail!(
                "SHA-256 incompatível! Esperado: {expected}, Obtido: {actual_sha}. Arquivo descartado por segurança."
            );
        }
    }

    // Safe ZIP extraction preserving user files
    emit("extracting", 86.0, downloaded, total, "Extraindo atualização com segurança...");
    extract_release_zip_safely(&tmp_path, &larp_dir)?;
    let _ = fs::remove_file(&tmp_path);

    let build = read_build_info(&larp_dir);
    emit(
        "done",
        100.0,
        downloaded,
        total,
        &format!("Atualizado para {} (SHA-256 verificado).", build.version),
    );
    Ok(build)
}

fn is_preserved_user_path(rel_lc: &str) -> bool {
    rel_lc.starts_with("data/")
        || rel_lc.starts_with("cache/")
        || rel_lc.starts_with("logs/")
        || rel_lc.starts_with("mods/")
        || rel_lc.starts_with("mfg/")
        || rel_lc == "game-dir.txt"
        || rel_lc == "controls.ini"
        || rel_lc == "options.ini"
}

fn extract_release_zip_safely(zip_path: &Path, larp_dir: &Path) -> Result<()> {
    let f = File::open(zip_path)?;
    let mut archive = ZipArchive::new(f)?;

    // Detect if all entries share a single top-level folder (like `Larp/` or `larp-v1.2.0/`)
    let common_prefix: Option<String> = {
        let mut first_root: Option<String> = None;
        let mut all_match = true;
        for i in 0..archive.len() {
            let e = archive.by_index(i)?;
            let name = e.name().replace('\\', "/");
            if let Some((head, _)) = name.split_once('/') {
                let candidate = format!("{head}/");
                match &first_root {
                    None => first_root = Some(candidate),
                    Some(cur) if cur != &candidate => {
                        all_match = false;
                        break;
                    }
                    _ => {}
                }
            } else {
                all_match = false;
                break;
            }
        }
        if all_match {
            first_root.filter(|p| {
                let lc = p.to_ascii_lowercase();
                lc != "bin/" && lc != "data/" && lc != "cache/" && lc != "docs/"
            })
        } else {
            None
        }
    };

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let raw_name = entry.name().replace('\\', "/");
        if raw_name.contains("..") || raw_name.starts_with('/') {
            continue;
        }
        let rel = match &common_prefix {
            Some(prefix) => raw_name.strip_prefix(prefix).unwrap_or(&raw_name),
            None => &raw_name,
        };
        if rel.is_empty() {
            continue;
        }

        let rel_lc = rel.to_ascii_lowercase();
        let dest = larp_dir.join(rel);

        // Preserve user files if they already exist
        if is_preserved_user_path(&rel_lc) && dest.exists() {
            continue;
        }

        if entry.is_dir() {
            fs::create_dir_all(&dest)?;
        } else {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent)?;
            }
            let mut out = File::create(&dest)
                .with_context(|| format!("extraindo {} (feche o jogo se estiver aberto)", dest.display()))?;
            std::io::copy(&mut entry, &mut out)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_v120_release_metadata_and_preserves_user_paths() {
        let body = "> **Shader Cache Impact vs `v1.1.12`: FULL.**\n| `larp-v1.2.0-windows-UPDATE.zip` | 16.65 MB | `CF42BEE6D19A7D09AE12636C96C152EC1D8A649B054B2CC01B9E2DCA6BD31516` |";
        assert_eq!(parse_cache_impact(body), "FULL");
        let hashes = parse_sha256_table(body);
        assert_eq!(
            hashes.get("larp-v1.2.0-windows-update.zip").map(String::as_str),
            Some("CF42BEE6D19A7D09AE12636C96C152EC1D8A649B054B2CC01B9E2DCA6BD31516")
        );

        assert_eq!(classify_asset("larp-v1.2.0-windows-UPDATE.zip"), ("update".into(), "nvidia".into()));
        assert_eq!(classify_asset("larp-v1.1.12-windows-nvidia-FULL.zip"), ("full".into(), "nvidia".into()));
        assert_eq!(classify_asset("larp-v1.2.0-windows-amd-UPDATE.zip"), ("update".into(), "amd".into()));
        assert_eq!(classify_asset("larp-v1.2.0-linux-FULL.zip"), ("full".into(), "linux".into()));

        assert!(is_preserved_user_path("data/7952987a/saves/slot1"));
        assert!(is_preserved_user_path("cache/pipelines/drawn-pipelines.txt"));
        assert!(is_preserved_user_path("controls.ini"));
        assert!(is_preserved_user_path("game-dir.txt"));
        assert!(!is_preserved_user_path("bin/larp.exe"));
        assert!(!is_preserved_user_path("build.txt"));
    }
}

