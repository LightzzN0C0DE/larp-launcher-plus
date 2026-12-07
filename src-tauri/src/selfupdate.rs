//! Launcher self-update (portable exe).
//!
//! Only this repository's own GitHub releases are accepted, only the bare
//! `larp-launcher-plus.exe` asset, and only when GitHub publishes its SHA-256
//! digest (the release workflow also attests build provenance). The new exe is
//! downloaded next to the running one, verified, then swapped in: Windows lets a
//! running exe be renamed, so the old one becomes `*.old` and is deleted on the
//! next start.

use anyhow::{Context, Result};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::PathBuf;

const LATEST_URL: &str = "https://api.github.com/repos/LightzzN0C0DE/larp-launcher-plus/releases/latest";
const DOWNLOAD_PREFIX: &str = "https://github.com/LightzzN0C0DE/larp-launcher-plus/releases/download/";
const ASSET_NAME: &str = "larp-launcher-plus.exe";

#[derive(Deserialize)]
struct ApiAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Deserialize)]
struct ApiRelease {
    tag_name: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    published_at: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    html_url: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<ApiAsset>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LauncherUpdate {
    pub current: String,
    pub version: String,
    pub notes_url: String,
    pub download_url: String,
    pub sha256: String,
    pub size_bytes: u64,
}

fn parse_version(v: &str) -> Option<(u64, u64, u64)> {
    let core = v.trim().trim_start_matches('v').split(['-', '+']).next()?;
    let mut it = core.split('.').map(|p| p.parse::<u64>().ok());
    Some((it.next()??, it.next()??, it.next().unwrap_or(Some(0))?))
}

fn is_newer(latest: &str, current: &str) -> bool {
    matches!((parse_version(latest), parse_version(current)), (Some(l), Some(c)) if l > c)
}

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Removes the `*.old` exe left by a previous update (best effort).
pub fn cleanup_old() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = fs::remove_file(exe.with_extension("exe.old"));
        let _ = fs::remove_file(exe.with_extension("exe.new"));
    }
}

/// Newest stable release of this launcher, if it is newer than the running one.
/// One launcher release, for the list in the Updater.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LauncherRelease {
    pub version: String,
    pub name: String,
    pub published_at: String,
    pub notes: String,
    pub url: String,
    pub current: bool,
}

/// The launcher's recent releases, newest first.
pub async fn list() -> Result<Vec<LauncherRelease>> {
    let client = reqwest::Client::builder()
        .user_agent("LARP-Launcher-Plus")
        .timeout(std::time::Duration::from_secs(15))
        .build()?;
    let url = LATEST_URL.replace("/latest", "?per_page=10");
    let resp = client.get(url).send().await?;
    if !resp.status().is_success() {
        anyhow::bail!("GitHub respondeu {}", resp.status());
    }
    let raw: Vec<ApiRelease> = resp.json().await?;
    let cur = parse_version(current_version());
    Ok(raw
        .into_iter()
        .filter(|r| !r.draft)
        .map(|r| LauncherRelease {
            current: parse_version(&r.tag_name) == cur,
            version: r.tag_name,
            name: r.name,
            published_at: r.published_at,
            notes: r.body.unwrap_or_default(),
            url: r.html_url,
        })
        .collect())
}

pub async fn check() -> Result<Option<LauncherUpdate>> {
    let client = reqwest::Client::builder()
        .user_agent("LARP-Launcher-Plus")
        .timeout(std::time::Duration::from_secs(15))
        .build()?;
    let resp = client.get(LATEST_URL).send().await?;
    if !resp.status().is_success() {
        anyhow::bail!("GitHub respondeu {}", resp.status());
    }
    let rel: ApiRelease = resp.json().await?;
    if rel.draft || rel.prerelease || !is_newer(&rel.tag_name, current_version()) {
        return Ok(None);
    }
    let Some(asset) = rel.assets.into_iter().find(|a| a.name == ASSET_NAME) else {
        return Ok(None);
    };
    if !asset.browser_download_url.starts_with(DOWNLOAD_PREFIX) {
        return Ok(None);
    }
    let Some(sha) = asset
        .digest
        .as_deref()
        .and_then(|d| d.strip_prefix("sha256:"))
        .filter(|h| h.len() == 64 && h.chars().all(|c| c.is_ascii_hexdigit()))
        .map(|h| h.to_ascii_lowercase())
    else {
        return Ok(None); // no published hash: never offered
    };
    Ok(Some(LauncherUpdate {
        current: current_version().to_owned(),
        version: rel.tag_name,
        notes_url: rel.html_url,
        download_url: asset.browser_download_url,
        sha256: sha,
        size_bytes: asset.size,
    }))
}

/// Downloads, verifies and swaps in the new exe. Returns the path to start.
pub async fn apply(update: &LauncherUpdate) -> Result<PathBuf> {
    if !update.download_url.starts_with(DOWNLOAD_PREFIX) {
        anyhow::bail!("origem de atualização recusada");
    }
    let exe = std::env::current_exe().context("caminho do launcher")?;
    let new_path = exe.with_extension("exe.new");
    let old_path = exe.with_extension("exe.old");

    let client = reqwest::Client::builder().user_agent("LARP-Launcher-Plus").build()?;
    let resp = client.get(&update.download_url).send().await?;
    if !resp.status().is_success() {
        anyhow::bail!("download falhou: HTTP {}", resp.status());
    }
    let mut file = fs::File::create(&new_path).with_context(|| {
        format!("sem permissão para gravar ao lado do launcher ({})", new_path.display())
    })?;
    let mut hasher = Sha256::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk?;
        file.write_all(&bytes)?;
        hasher.update(&bytes);
    }
    file.flush()?;
    drop(file);

    let got = format!("{:x}", hasher.finalize());
    if got != update.sha256 {
        let _ = fs::remove_file(&new_path);
        anyhow::bail!("SHA-256 não confere (esperado {}, recebido {got}); atualização cancelada", update.sha256);
    }

    let _ = fs::remove_file(&old_path);
    fs::rename(&exe, &old_path).context("não consegui mover o launcher atual")?;
    if let Err(e) = fs::rename(&new_path, &exe) {
        let _ = fs::rename(&old_path, &exe); // put the old one back
        return Err(e).context("não consegui colocar o launcher novo");
    }
    Ok(exe)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions() {
        assert!(is_newer("v1.3.1", "1.3.0"));
        assert!(is_newer("v1.10.0", "1.9.9"));
        assert!(!is_newer("v1.3.0", "1.3.0"));
        assert!(!is_newer("v1.2.9", "1.3.0"));
        assert!(!is_newer("garbage", "1.3.0"));
        assert!(is_newer("v2.0.0-rc.1", "1.9.0"));
    }
}
