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

const GITHUB_RELEASES_URL: &str = "https://api.github.com/repos/larpcity/larp/releases?per_page=12";
const GITHUB_LEGACY_RELEASES_URL: &str = "https://api.github.com/repos/gamingwithhomie/larp/releases?per_page=12";
const CODEBERG_RELEASES_URL: &str = "https://codeberg.org/api/v1/repos/larpcity/larp/releases?limit=12";
/// LARP Plus: official release + extra fixes, built by GitHub Actions in our
/// public fork (see PLUS.md there). UPDATE zips only, applied over the
/// official FULL install they are based on.
const PLUS_RELEASES_URL: &str = "https://api.github.com/repos/LightzzN0C0DE/larp-1/releases?per_page=12";
const PLUS_DOWNLOAD_PREFIX: &str = "https://github.com/LightzzN0C0DE/larp-1/releases/download/";

#[derive(Deserialize)]
struct ApiAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: u64,
    /// GitHub publishes the asset hash as `sha256:<hex>`.
    #[serde(default)]
    digest: Option<String>,
}

/// Hosts the launcher accepts release downloads from.
const ALLOWED_DOWNLOAD_PREFIXES: &[&str] = &[
    "https://github.com/larpcity/larp/releases/download/",
    "https://github.com/gamingwithhomie/larp/releases/download/",
    "https://codeberg.org/larpcity/larp/releases/download/",
    PLUS_DOWNLOAD_PREFIX,
];

fn is_allowed_download(url: &str) -> bool {
    ALLOWED_DOWNLOAD_PREFIXES.iter().any(|p| url.starts_with(p)) && !url.contains("..")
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
    let lc = body.to_ascii_lowercase();
    if lc.contains("no shader/pipeline recompile")
        || lc.contains("no shader recompile")
        || lc.contains("no recompile")
        || lc.contains("no rebuild")
        || lc.contains("keeps your shader cache and pipelines")
    {
        return "NONE".into();
    }
    if lc.contains("rebuilds some pipelines")
        || lc.contains("shader translations are kept")
        || lc.contains("partial recompile")
    {
        return "PARTIAL".into();
    }
    if lc.contains("recompiles the shader cache")
        || lc.contains("recompiles all shaders")
        || lc.contains("full recompile")
    {
        return "FULL".into();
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
                    // Prefer GitHub's own asset digest; fall back to the table in the notes.
                    let sha256 = a
                        .digest
                        .as_deref()
                        .and_then(|d| d.strip_prefix("sha256:"))
                        .filter(|h| h.len() == 64 && h.chars().all(|c| c.is_ascii_hexdigit()))
                        .map(|h| h.to_ascii_uppercase())
                        .or_else(|| sha_map.get(&a.name.to_ascii_lowercase()).cloned());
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

/// Fetches official releases (GitHub, Codeberg fallback) and LARP Plus releases.
pub async fn fetch_releases() -> Result<Vec<ReleaseInfo>> {
    let client = reqwest::Client::builder()
        .user_agent("LARP-Launcher/1.0")
        .timeout(std::time::Duration::from_secs(20))
        .build()?;
    let mut out = fetch_official(&client).await?;
    // Plus is optional: if it cannot be reached the official list still works.
    if let Ok(resp) = client.get(PLUS_RELEASES_URL).send().await {
        if resp.status().is_success() {
            if let Ok(raw) = resp.json::<Vec<ApiRelease>>().await {
                out.extend(convert_releases(raw, "plus"));
            }
        }
    }
    Ok(out)
}

async fn fetch_official(client: &reqwest::Client) -> Result<Vec<ReleaseInfo>> {
    for url in [GITHUB_RELEASES_URL, GITHUB_LEGACY_RELEASES_URL] {
        if let Ok(resp) = client.get(url).send().await {
            if resp.status().is_success() {
                if let Ok(raw) = resp.json::<Vec<ApiRelease>>().await {
                    return Ok(convert_releases(raw, "github"));
                }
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
/// With `target`, installs a new port in that folder (FULL packages only);
/// otherwise updates the active one.
pub async fn download_and_apply_release(
    app: &AppHandle,
    cfg: &LauncherConfig,
    asset: ReleaseAssetInfo,
    target: Option<PathBuf>,
) -> Result<BuildInfo> {
    let new_port = target.is_some();
    let larp_dir = target.unwrap_or_else(|| PathBuf::from(cfg.larp_dir.trim()));
    if larp_dir.as_os_str().is_empty() {
        anyhow::bail!("Nenhum port instalado: use \"Instalar como novo port\" no pacote FULL.");
    }
    if new_port && asset.kind != "full" {
        anyhow::bail!("Um port novo precisa do pacote FULL ({} é só atualização).", asset.name);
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

    // Never download-and-run anything that is not an official larp release
    // with a published SHA-256.
    if !is_allowed_download(&asset.download_url) {
        anyhow::bail!("Download recusado: origem fora das releases oficiais do larp ({}).", asset.download_url);
    }
    // A Plus UPDATE only replaces larp.exe: it needs the official build it is
    // based on (or an earlier Plus of the same base) already installed.
    if asset.download_url.starts_with(PLUS_DOWNLOAD_PREFIX) {
        let base = plus_base_of(&asset.name)
            .ok_or_else(|| anyhow::anyhow!("nome de asset Plus inesperado: {}", asset.name))?;
        let installed = crate::config::read_build_info(&larp_dir).version;
        if !plus_fits(&installed, &base) {
            anyhow::bail!(
                "Esta build Plus vai por cima do larp oficial {base}. Instale primeiro o {base} (FULL) do canal oficial; instalado agora: {}.",
                if installed.is_empty() { "nenhum" } else { &installed }
            );
        }
    }
    let Some(expected_sha) = asset.sha256.clone() else {
        anyhow::bail!("Esta release não publica SHA-256 para {}; instalação recusada por segurança.", asset.name);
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
    if !actual_sha.eq_ignore_ascii_case(expected_sha.trim()) {
        let _ = fs::remove_file(&tmp_path);
        anyhow::bail!(
            "SHA-256 incompatível! Esperado: {expected_sha}, Obtido: {actual_sha}. Arquivo descartado por segurança."
        );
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

/// Installs a larp zip the player chose on disk (a build from somewhere else)
/// as a new port in `target`. No hash to check: the player vouches for it.
pub fn install_local_zip(app: &AppHandle, zip_path: &Path, target: &Path) -> Result<BuildInfo> {
    if !zip_path.is_file() {
        anyhow::bail!("Arquivo não encontrado: {}", zip_path.display());
    }
    let _ = app.emit(
        "larp-update-progress",
        UpdateProgressEvent {
            stage: "extracting".into(),
            percent: 50.0,
            downloaded_bytes: 0,
            total_bytes: 0,
            message: format!("Extraindo {}...", zip_path.display()),
        },
    );
    fs::create_dir_all(target)?;
    extract_release_zip_safely(zip_path, target)?;
    let build = read_build_info(target);
    if !build.larp_exe_exists {
        anyhow::bail!(
            "O zip não tem um larp (bin\\larp.exe) dentro. Use o pacote FULL do port, não o código-fonte."
        );
    }
    let _ = app.emit(
        "larp-update-progress",
        UpdateProgressEvent {
            stage: "done".into(),
            percent: 100.0,
            downloaded_bytes: 0,
            total_bytes: 0,
            message: format!("Port instalado: {}", target.display()),
        },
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

    // 1. Anchor detection: find `<prefix>bin/larp.exe` inside the archive.
    //    This cleanly handles UPDATE zips that have `INSTALL-UPDATE.txt` at the root
    //    alongside `Larp/bin/larp.exe` (only entries under `Larp/` are extracted,
    //    with `Larp/` stripped so `bin/larp.exe` always updates in place!).
    let mut anchor_prefix: Option<String> = None;
    for i in 0..archive.len() {
        let e = archive.by_index(i)?;
        let name = e.name().replace('\\', "/");
        let name_lc = name.to_ascii_lowercase();
        if name_lc == "bin/larp.exe" {
            anchor_prefix = Some(String::new());
            break;
        }
        if name_lc.ends_with("/bin/larp.exe") {
            let prefix_len = name.len() - "bin/larp.exe".len();
            anchor_prefix = Some(name[..prefix_len].to_owned());
            break;
        }
    }

    // 2. Fallback if zip has no `bin/larp.exe`: strip a single shared top-level wrapper folder.
    let fallback_prefix: Option<String> = if anchor_prefix.is_none() {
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
    } else {
        None
    };

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        // `enclosed_name` rejects absolute paths, drive letters and `..`.
        let Some(safe) = entry.enclosed_name() else {
            continue;
        };
        let raw_name = safe.to_string_lossy().replace('\\', "/");
        if raw_name.contains("..") || raw_name.starts_with('/') || raw_name.contains(':') {
            continue;
        }

        let rel: &str = if let Some(ref prefix) = anchor_prefix {
            if prefix.is_empty() {
                &raw_name
            } else if raw_name.len() >= prefix.len()
                && raw_name[..prefix.len()].eq_ignore_ascii_case(prefix)
            {
                &raw_name[prefix.len()..]
            } else {
                // Skip root-level instructional files outside the `Larp/` root (e.g. `INSTALL-UPDATE.txt`)
                continue;
            }
        } else if let Some(ref prefix) = fallback_prefix {
            raw_name.strip_prefix(prefix.as_str()).unwrap_or(&raw_name)
        } else {
            &raw_name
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

/// `larp-v1.2.3-amd.2-plus.1-windows-amd-UPDATE.zip` -> `v1.2.3-amd.2`.
fn plus_base_of(asset_name: &str) -> Option<String> {
    let tag = asset_name.strip_prefix("larp-")?.split("-windows").next()?;
    let (base, n) = tag.rsplit_once("-plus.")?;
    (!base.is_empty() && !n.is_empty()).then(|| base.to_owned())
}

/// The installed build is the Plus base itself or a Plus build of that base.
fn plus_fits(installed: &str, base: &str) -> bool {
    installed.eq_ignore_ascii_case(base)
        || installed
            .to_ascii_lowercase()
            .starts_with(&format!("{}-plus.", base.to_ascii_lowercase()))
}

#[cfg(test)]
mod tests {
    #[test]
    fn plus_assets_need_their_official_base() {
        use super::*;
        assert!(is_allowed_download(
            "https://github.com/LightzzN0C0DE/larp-1/releases/download/v1.2.3-amd.2-plus.1/x.zip"
        ));
        assert_eq!(plus_base_of("larp-v1.2.3-amd.2-plus.1-windows-amd-UPDATE.zip").as_deref(), Some("v1.2.3-amd.2"));
        assert_eq!(plus_base_of("larp-v1.2.3-plus.4-windows-UPDATE.zip").as_deref(), Some("v1.2.3"));
        assert_eq!(plus_base_of("larp-v1.2.3-windows-UPDATE.zip"), None);
        assert!(plus_fits("v1.2.3-amd.2", "v1.2.3-amd.2"));
        assert!(plus_fits("v1.2.3-amd.2-plus.1", "v1.2.3-amd.2"));
        assert!(!plus_fits("v1.2.3-amd.1", "v1.2.3-amd.2"));
        assert!(!plus_fits("v1.2.3-amd.2", "v1.2.3"));
        assert!(!plus_fits("local", "v1.2.3"));
        assert_eq!(classify_asset("larp-v1.2.3-amd.2-plus.1-windows-amd-UPDATE.zip"), ("update".into(), "amd".into()));
        assert_eq!(classify_asset("larp-v1.2.3-plus.1-windows-UPDATE.zip"), ("update".into(), "nvidia".into()));
    }

    use super::*;

    #[test]
    fn only_official_hosts_and_github_digest() {
        assert!(is_allowed_download("https://github.com/larpcity/larp/releases/download/v1.2.3/larp-v1.2.3-windows-FULL.zip"));
        assert!(!is_allowed_download("https://github.com/evil/larp/releases/download/v1/x.zip"));
        assert!(!is_allowed_download("https://github.com/larpcity/larp/releases/download/../../evil/x.zip"));
        assert!(!is_allowed_download("http://github.com/larpcity/larp/releases/download/v1/x.zip"));
        let raw = vec![ApiRelease {
            tag_name: "v1.2.3-amd.1".into(),
            name: String::new(),
            published_at: String::new(),
            prerelease: true,
            draft: false,
            body: None,
            html_url: String::new(),
            assets: vec![ApiAsset {
                name: "larp-v1.2.3-amd.1-windows-amd-FULL.zip".into(),
                browser_download_url: "https://github.com/larpcity/larp/releases/download/v1.2.3-amd.1/larp-v1.2.3-amd.1-windows-amd-FULL.zip".into(),
                size: 1,
                digest: Some(format!("sha256:{}", "ab".repeat(32))),
            }],
        }];
        let rel = convert_releases(raw, "github");
        assert_eq!(rel[0].assets[0].channel, "amd");
        assert_eq!(rel[0].assets[0].kind, "full");
        assert_eq!(rel[0].assets[0].sha256.as_deref(), Some("AB".repeat(32).as_str()));
    }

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

        // v1.2.2 prose-style partial pipeline rebuild note
        let v122_body = "### ⚠️ Your first start after updating rebuilds some pipelines (one time)\nYour shader translations are kept, and so are all other pipelines.";
        assert_eq!(parse_cache_impact(v122_body), "PARTIAL");

        // v1.2.3 no-rebuild note when updating from v1.2.2
        let v123_body = "> **NVIDIA on Windows.** Updating from `v1.2.2` keeps your shader cache and pipelines: **no rebuild, no long first start.**";
        assert_eq!(parse_cache_impact(v123_body), "NONE");
    }

    #[test]
    fn update_zip_with_root_txt_and_larp_folder_extracts_in_place() {
        use zip::write::SimpleFileOptions;
        use zip::{CompressionMethod, ZipWriter};

        let root = std::env::temp_dir().join(format!("larp-upd-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let larp_dir = root.join("install");
        fs::create_dir_all(larp_dir.join("bin")).unwrap();
        fs::write(larp_dir.join("bin").join("larp.exe"), b"old-exe").unwrap();
        fs::write(larp_dir.join("options.ini"), b"frame_rate = 40\n").unwrap();

        let zip_path = root.join("v1.2.2-UPDATE.zip");
        {
            let file = File::create(&zip_path).unwrap();
            let mut z = ZipWriter::new(file);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            z.start_file("INSTALL-UPDATE.txt", opts).unwrap();
            z.write_all(b"manual instructions").unwrap();
            z.start_file("Larp/bin/larp.exe", opts).unwrap();
            z.write_all(b"new-exe-v122").unwrap();
            z.start_file("Larp/BUILD.txt", opts).unwrap();
            z.write_all(b"LARP v1.2.2").unwrap();
            z.start_file("Larp/options.ini", opts).unwrap();
            z.write_all(b"frame_rate = 60\n").unwrap();
            z.finish().unwrap();
        }

        extract_release_zip_safely(&zip_path, &larp_dir).unwrap();

        // Must NOT create nested Larp/ or drop INSTALL-UPDATE.txt
        assert!(!larp_dir.join("Larp").exists());
        assert!(!larp_dir.join("INSTALL-UPDATE.txt").exists());
        // Must update bin/larp.exe and BUILD.txt in place
        assert_eq!(fs::read(larp_dir.join("bin").join("larp.exe")).unwrap(), b"new-exe-v122");
        assert_eq!(fs::read(larp_dir.join("BUILD.txt")).unwrap(), b"LARP v1.2.2");
        // Must preserve existing user options.ini
        assert_eq!(fs::read(larp_dir.join("options.ini")).unwrap(), b"frame_rate = 40\n");

        let _ = fs::remove_dir_all(&root);
    }
}

