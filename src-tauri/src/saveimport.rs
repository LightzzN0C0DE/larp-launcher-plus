//! "Put this save in my game": the player picks a save (zip or folder, in any
//! of the shapes people share them) and the launcher puts it where the active
//! port reads saves, replacing only the slots it brings, after a backup.
//!
//! On-disk layout the larp uses (seen in real saves):
//! `data\<title id>\saves\<user>\<title guid>\<Name>~<hash>\v<N>\{0,1,manifest}`
//! where `<hash>` is FNV-1a 64 of `<Name>` (checked against real folders, see
//! the test), so a slot shared without its suffix (`SARC0015\v48\...`) can
//! still be placed.

use anyhow::{Context, Result};
use serde::Serialize;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;
use zip::ZipArchive;

use crate::config::{resolve_title_data_dir, resolve_title_id};
use crate::models::LauncherConfig;

const DEFAULT_USER: &str = "0009000000000001";

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SaveImportPlan {
    /// Slots the save brings, e.g. "SARC0015", "Player".
    pub containers: Vec<String>,
    /// Of those, the ones that already exist and will be replaced.
    pub replaces: Vec<String>,
    /// The save also brings `storage\` (replaced whole).
    pub has_storage: bool,
    /// Where it goes (the active port's saves folder).
    pub target: String,
}

fn fnv1a64(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

fn container_dir_name(name: &str) -> String {
    format!("{name}~{:016x}", fnv1a64(name))
}

fn base_name(dir_name: &str) -> &str {
    dir_name.split('~').next().unwrap_or(dir_name)
}

fn valid_name(n: &str) -> bool {
    !n.is_empty() && n.len() <= 64 && n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn is_version_dir(p: &Path) -> bool {
    let n = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
    n.len() > 1 && n.starts_with('v') && n[1..].chars().all(|c| c.is_ascii_digit()) && p.join("manifest").is_file()
}

struct Found {
    containers: Vec<(String, PathBuf)>,
    storage: Option<PathBuf>,
    user: Option<String>,
}

/// Looks through an unpacked save for slot folders (`<Name>[~hash]\v<N>\manifest`).
fn scan(root: &Path) -> Found {
    let mut containers: Vec<(String, PathBuf)> = Vec::new();
    let mut storage = None;
    let mut user = None;
    for e in WalkDir::new(root).max_depth(9).into_iter().flatten() {
        let p = e.path();
        if !e.file_type().is_dir() {
            continue;
        }
        if storage.is_none()
            && p.file_name().is_some_and(|n| n.eq_ignore_ascii_case("storage"))
            && p.parent().is_some_and(|q| q.join("saves").is_dir())
        {
            storage = Some(p.to_path_buf());
        }
        if is_version_dir(p) {
            let Some(cont) = p.parent() else { continue };
            let raw = cont.file_name().and_then(|n| n.to_str()).unwrap_or("");
            let name = base_name(raw).to_owned();
            if valid_name(&name) && !containers.iter().any(|(n, _)| n.eq_ignore_ascii_case(&name)) {
                // The user folder is two levels up when the save is a whole profile.
                if user.is_none() {
                    user = cont
                        .parent()
                        .and_then(|g| g.parent())
                        .and_then(|u| u.file_name())
                        .and_then(|n| n.to_str())
                        .filter(|n| n.len() == 16 && n.chars().all(|c| c.is_ascii_hexdigit()))
                        .map(str::to_owned);
                }
                containers.push((name, cont.to_path_buf()));
            }
        }
    }
    Found { containers, storage, user }
}

/// A zip is unpacked into a fresh temp folder (safe names only); a folder is used as is.
fn stage(src: &Path) -> Result<(PathBuf, Option<PathBuf>)> {
    if src.is_dir() {
        return Ok((src.to_path_buf(), None));
    }
    if !src.is_file() {
        anyhow::bail!("Não encontrei {}", src.display());
    }
    let is_zip = src.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip"));
    if !is_zip {
        anyhow::bail!(
            "Esse arquivo não é um save do larp. Escolha o .zip do save ou a pasta dele (a que tem as pastas SARC0000, Player...)."
        );
    }
    let tmp = std::env::temp_dir().join(format!(
        "larp-save-import-{}-{}",
        std::process::id(),
        chrono::Local::now().format("%H%M%S%3f")
    ));
    fs::create_dir_all(&tmp)?;
    let mut zip = ZipArchive::new(File::open(src)?).context("o arquivo não é um zip válido")?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        let Some(safe) = entry.enclosed_name() else { continue };
        let out = tmp.join(safe);
        if entry.is_dir() {
            fs::create_dir_all(&out)?;
        } else {
            if let Some(p) = out.parent() {
                fs::create_dir_all(p)?;
            }
            std::io::copy(&mut entry, &mut File::create(&out)?)?;
        }
    }
    Ok((tmp.clone(), Some(tmp)))
}

fn saves_parent(cfg: &LauncherConfig, found_user: Option<&str>) -> PathBuf {
    let title_dir = resolve_title_data_dir(cfg);
    let saves = title_dir.join("saves");
    // Keep the user folder the game already uses; else the save's; else the default.
    let existing = fs::read_dir(&saves).ok().and_then(|rd| {
        rd.flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .filter_map(|e| e.file_name().to_str().map(str::to_owned))
            .find(|n| n.len() == 16 && n.chars().all(|c| c.is_ascii_hexdigit()))
    });
    let user = existing.or(found_user.map(str::to_owned)).unwrap_or_else(|| DEFAULT_USER.into());
    let guid = format!("00000000-0000-0000-0000-0000{}", resolve_title_id(cfg).to_ascii_lowercase());
    saves.join(user).join(guid)
}

fn existing_names(parent: &Path) -> Vec<String> {
    fs::read_dir(parent)
        .map(|rd| {
            rd.flatten()
                .filter_map(|e| e.file_name().to_str().map(|n| base_name(n).to_owned()))
                .collect()
        })
        .unwrap_or_default()
}

fn no_save_error(root: &Path) -> anyhow::Error {
    let other = WalkDir::new(root)
        .max_depth(4)
        .into_iter()
        .flatten()
        .any(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("savegame")));
    if other {
        anyhow::anyhow!(
            "Esse save (.savegame) é de outro formato, não do larp. O launcher só consegue colocar saves do larp (pastas SARC0000, Player... com v<número> dentro)."
        )
    } else {
        anyhow::anyhow!(
            "Não achei um save do larp aí dentro. Um save do larp tem pastas como SARC0000 ou Player, cada uma com uma pasta v<número> e um arquivo manifest."
        )
    }
}

/// The game's own settings travel inside shared saves; the player keeps theirs.
const KEEP_IF_PRESENT: &str = "SettingsProfileSettings";

/// Slots to bring in: all, except the settings profile when the player has one.
fn wanted<'a>(found: &'a Found, have: &[String]) -> Vec<&'a (String, PathBuf)> {
    found
        .containers
        .iter()
        .filter(|(n, _)| {
            !(n.eq_ignore_ascii_case(KEEP_IF_PRESENT) && have.iter().any(|h| h.eq_ignore_ascii_case(n)))
        })
        .collect()
}

fn plan_from(cfg: &LauncherConfig, found: &Found) -> SaveImportPlan {
    let parent = saves_parent(cfg, found.user.as_deref());
    let have = existing_names(&parent);
    let containers: Vec<String> = wanted(found, &have).into_iter().map(|(n, _)| n.clone()).collect();
    let replaces = containers
        .iter()
        .filter(|n| have.iter().any(|h| h.eq_ignore_ascii_case(n)))
        .cloned()
        .collect();
    SaveImportPlan {
        containers,
        replaces,
        has_storage: found.storage.is_some(),
        target: parent.display().to_string(),
    }
}

/// What importing `src` would do, without changing anything.
pub fn inspect(cfg: &LauncherConfig, src: &Path) -> Result<SaveImportPlan> {
    let (root, tmp) = stage(src)?;
    let found = scan(&root);
    let result = if found.containers.is_empty() {
        Err(no_save_error(&root))
    } else {
        Ok(plan_from(cfg, &found))
    };
    if let Some(t) = tmp {
        let _ = fs::remove_dir_all(t);
    }
    result
}

fn copy_tree(from: &Path, to: &Path) -> Result<()> {
    for e in WalkDir::new(from).into_iter().flatten() {
        let rel = e.path().strip_prefix(from)?;
        let dest = to.join(rel);
        if e.file_type().is_dir() {
            fs::create_dir_all(&dest)?;
        } else if e.file_type().is_file() {
            if let Some(p) = dest.parent() {
                fs::create_dir_all(p)?;
            }
            fs::copy(e.path(), &dest)?;
        }
    }
    Ok(())
}

/// Puts the save in the active port: backup first, then each slot it brings
/// replaces the slot of the same name; other slots stay.
/// Returns the plan carried out and the backup file name (if one was made).
pub fn apply(cfg: &LauncherConfig, src: &Path) -> Result<(SaveImportPlan, Option<String>)> {
    let (root, tmp) = stage(src)?;
    let res = (|| {
        let found = scan(&root);
        if found.containers.is_empty() {
            return Err(no_save_error(&root));
        }
        let plan = plan_from(cfg, &found);
        let title_dir = resolve_title_data_dir(cfg);
        let backup = if title_dir.join("saves").is_dir() || title_dir.join("storage").is_dir() {
            Some(crate::saves::create_save_backup(cfg, Some("antes-de-importar"))?.file_name)
        } else {
            None
        };
        let parent = PathBuf::from(&plan.target);
        let have = existing_names(&parent);
        fs::create_dir_all(&parent)?;
        for (name, from) in wanted(&found, &have) {
            if let Ok(rd) = fs::read_dir(&parent) {
                for e in rd.flatten() {
                    if e.file_name().to_str().is_some_and(|n| base_name(n).eq_ignore_ascii_case(name)) {
                        fs::remove_dir_all(e.path())?;
                    }
                }
            }
            let to = parent.join(container_dir_name(name));
            // Only the version folders: nothing else the archive may carry.
            for v in fs::read_dir(from)?.flatten() {
                if is_version_dir(&v.path()) {
                    copy_tree(&v.path(), &to.join(v.file_name()))?;
                }
            }
        }
        if let Some(st) = &found.storage {
            let dest = title_dir.join("storage");
            if dest.is_dir() {
                fs::remove_dir_all(&dest)?;
            }
            copy_tree(st, &dest)?;
        }
        Ok((plan, backup))
    })();
    if let Some(t) = tmp {
        let _ = fs::remove_dir_all(t);
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn slot_suffix_is_fnv1a_of_the_name() {
        // Real folder names from a larp save.
        assert_eq!(container_dir_name("SARC0000"), "SARC0000~f3a9b4e1a0576c96");
        assert_eq!(container_dir_name("SARC0015"), "SARC0015~f3ad35e1a05a7da0");
        assert_eq!(container_dir_name("Player"), "Player~333dc56ddffd8ea0");
    }

    #[test]
    fn a_shared_slot_zip_replaces_only_that_slot() {
        let root = std::env::temp_dir().join(format!("larp-saveimport-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let mut cfg = LauncherConfig::default();
        cfg.custom_data_dir = root.join("data").to_string_lossy().into();
        let parent = saves_parent(&cfg, None);
        // The player already has slot 15 (old version) and slot 0.
        for (dir, v) in [("SARC0015~f3ad35e1a05a7da0", "v179"), ("SARC0000~f3a9b4e1a0576c96", "v1")] {
            fs::create_dir_all(parent.join(dir).join(v)).unwrap();
            fs::write(parent.join(dir).join(v).join("manifest"), b"old").unwrap();
        }
        // A zip as people share it: just the slot, no suffix.
        let zip_path = root.join("save-backup.zip");
        {
            let mut z = zip::ZipWriter::new(File::create(&zip_path).unwrap());
            let o = zip::write::SimpleFileOptions::default();
            for f in ["0", "1", "manifest"] {
                z.start_file(format!("save-backup/SARC0015/v48/{f}"), o).unwrap();
                z.write_all(b"new").unwrap();
            }
            z.finish().unwrap();
        }
        let plan = inspect(&cfg, &zip_path).unwrap();
        assert_eq!(plan.containers, vec!["SARC0015"]);
        assert_eq!(plan.replaces, vec!["SARC0015"]);

        apply(&cfg, &zip_path).unwrap();
        let slot = parent.join("SARC0015~f3ad35e1a05a7da0");
        assert_eq!(fs::read(slot.join("v48").join("manifest")).unwrap(), b"new");
        assert!(!slot.join("v179").exists(), "old version of the slot is gone");
        assert!(parent.join("SARC0000~f3a9b4e1a0576c96").join("v1").is_dir(), "other slots stay");

        let other = root.join("x.savegame");
        fs::write(&other, b"?").unwrap();
        assert!(inspect(&cfg, &other).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
