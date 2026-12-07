//! Larp builds ("ports") on this PC: the ones the player added, the active one,
//! and any found in the usual places, so switching between them is one click.

use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::config::read_build_info;
use crate::models::LauncherConfig;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PortInfo {
    pub dir: String,
    pub version: String,
    pub channel: String,
    /// The folder the launcher plays with now.
    pub active: bool,
    /// In the player's list (added or installed by the launcher).
    pub saved: bool,
}

/// Where the launcher installs a new port when the player does not pick one.
pub fn default_ports_root() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("larp")
        .join("ports")
}

/// The larp folder inside `dir`: `dir` itself or `dir\Larp`.
pub fn larp_root_in(dir: &Path) -> Option<PathBuf> {
    [dir.to_path_buf(), dir.join("Larp")]
        .into_iter()
        .find(|d| d.join("bin").join("larp.exe").is_file())
}

fn children(dir: &Path, limit: usize) -> Vec<PathBuf> {
    fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                .map(|e| e.path())
                .take(limit)
                .collect()
        })
        .unwrap_or_default()
}

/// Folders worth looking in, cheapest first: each root and two levels below
/// it (a port is usually `<root>\<folder>\Larp` or `<root>\<folder>`), capped.
fn candidates(cfg: &LauncherConfig) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for p in &cfg.ports {
        out.push(PathBuf::from(p));
    }
    if !cfg.larp_dir.trim().is_empty() {
        out.push(PathBuf::from(cfg.larp_dir.trim()));
    }
    if let Some(d) = crate::config::detect_larp_dir() {
        out.push(d);
    }
    let mut roots: Vec<PathBuf> = vec![default_ports_root()];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(d) = exe.parent() {
            roots.push(d.to_path_buf());
        }
    }
    if let Some(home) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        roots.push(home.join("Downloads"));
        roots.push(home.join("Desktop"));
        roots.push(home.join("Documents"));
    }
    if !cfg.game_dir.trim().is_empty() {
        let g = PathBuf::from(cfg.game_dir.trim());
        if let Some(parent) = g.parent() {
            roots.push(parent.to_path_buf());
        }
        roots.push(g);
    }
    for drive in ["C:\\", "D:\\", "E:\\", "F:\\"] {
        roots.push(PathBuf::from(drive).join("Games"));
    }
    const CAP: usize = 6_000;
    for root in roots {
        out.push(root.clone());
        for child in children(&root, 300) {
            if out.len() < CAP {
                out.extend(children(&child, 100));
            }
            out.push(child);
        }
    }
    out
}

/// Lists the ports on this PC: saved ones first, then the ones found.
pub fn list_ports(cfg: &LauncherConfig) -> Vec<PortInfo> {
    let active = norm(Path::new(cfg.larp_dir.trim()));
    let saved: HashSet<String> = cfg.ports.iter().map(|p| norm(Path::new(p))).collect();
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for c in candidates(cfg) {
        let Some(root) = larp_root_in(&c) else { continue };
        let key = norm(&root);
        if !seen.insert(key.clone()) {
            continue;
        }
        let b = read_build_info(&root);
        out.push(PortInfo {
            dir: root.to_string_lossy().into_owned(),
            version: if b.version.is_empty() { "local".into() } else { b.version },
            channel: b.channel,
            active: !active.is_empty() && key == active,
            saved: saved.contains(&key),
        });
    }
    out.sort_by_key(|p| (!p.active, !p.saved));
    out
}

fn norm(p: &Path) -> String {
    let s = fs::canonicalize(p)
        .map(|c| c.to_string_lossy().into_owned())
        .unwrap_or_else(|_| p.to_string_lossy().into_owned());
    s.trim_start_matches(r"\\?\")
        .trim_end_matches(['\\', '/'])
        .to_ascii_lowercase()
}

/// Makes `dir` the active port and keeps it in the player's list.
pub fn remember_and_activate(cfg: &mut LauncherConfig, dir: &Path) {
    let s = dir.to_string_lossy().into_owned();
    if !cfg.ports.iter().any(|p| norm(Path::new(p)) == norm(dir)) {
        cfg.ports.push(s.clone());
    }
    cfg.larp_dir = s;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_a_port_one_level_down_and_marks_the_active_one() {
        let root = std::env::temp_dir().join(format!("larp-ports-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let a = root.join("Larp-v1.2.4");
        fs::create_dir_all(a.join("bin")).unwrap();
        fs::write(a.join("bin").join("larp.exe"), b"x").unwrap();
        let b = root.join("other").join("Larp");
        fs::create_dir_all(b.join("bin")).unwrap();
        fs::write(b.join("bin").join("larp.exe"), b"x").unwrap();

        let mut cfg = LauncherConfig::default();
        cfg.ports = vec![a.to_string_lossy().into(), root.join("other").to_string_lossy().into()];
        remember_and_activate(&mut cfg, &a);
        assert_eq!(cfg.ports.len(), 2, "no duplicate when it is already saved");
        let ports = list_ports(&cfg);
        let pa = ports.iter().find(|p| norm(Path::new(&p.dir)) == norm(&a)).unwrap();
        assert!(pa.active && pa.saved);
        assert!(ports.iter().any(|p| norm(Path::new(&p.dir)) == norm(&b)), "found inside \\Larp");
        assert!(ports[0].active, "active first");
        let _ = fs::remove_dir_all(&root);
    }
}
