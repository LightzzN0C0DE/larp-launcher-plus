use std::fs;
use std::path::{Path, PathBuf};

use crate::config::{resolve_cache_dir, resolve_data_dir};
use crate::models::{HardwareInfo, HealthCheckItem, HealthReport, LauncherConfig};

/// larp's own marker file at the root of its source tree. larp refuses to
/// write game-derived data (caches, data) anywhere below a folder holding it
/// (larp-core `policy.rs`, `ensure_outside_repo`) and exits at startup.
const LARP_ROOT_MARKER: &str = ".larp-root";

/// The first cache/data folder larp would refuse, with the folder holding the
/// marker. Same rule as larp: the path's own ancestors, and those of its
/// longest existing prefix once resolved (so junctions count too).
pub fn source_tree_conflict(cfg: &LauncherConfig) -> Option<(PathBuf, PathBuf)> {
    let mut outputs = vec![resolve_cache_dir(cfg), resolve_data_dir(cfg)];
    if !cfg.pipeline_cache_dir.trim().is_empty() {
        outputs.push(PathBuf::from(cfg.pipeline_cache_dir.trim()));
    }
    outputs
        .into_iter()
        .find_map(|out| marker_above(&out).map(|root| (out, root)))
}

fn marker_above(path: &Path) -> Option<PathBuf> {
    let mut candidates = vec![path.to_path_buf()];
    let mut prefix = path;
    loop {
        if let Ok(resolved) = fs::canonicalize(prefix) {
            candidates.push(resolved);
            break;
        }
        match prefix.parent() {
            Some(parent) => prefix = parent,
            None => break,
        }
    }
    candidates.iter().find_map(|c| {
        c.ancestors()
            .find(|a| a.join(LARP_ROOT_MARKER).is_file())
            .map(|a| PathBuf::from(a.display().to_string().trim_start_matches(r"\\?\")))
    })
}

/// User-facing explanation (pt-BR, like the other health details).
pub fn source_tree_message(out: &Path, root: &Path) -> String {
    format!(
        "O larp recusa gravar cache e dados em {}: a pasta {} tem o arquivo .larp-root (marca a raiz do código-fonte do larp) e o jogo fecha logo ao abrir. \
         Mova a pasta Larp para fora de {}, apague {}\\.larp-root se você não usa o código-fonte, ou escolha outra pasta de cache e dados na aba Cache.",
        out.display(),
        root.display(),
        root.display(),
        root.display()
    )
}

const EXPECTED_TTDB_GRAPHICS_SIZE: u64 = 34_411_776;

pub fn evaluate_health(cfg: &LauncherConfig, hw: &HardwareInfo) -> HealthReport {
    let mut items: Vec<HealthCheckItem> = Vec::new();
    let mut ready = true;

    let larp_dir = Path::new(cfg.larp_dir.trim());
    let larp_exe = crate::config::larp_exe(larp_dir);
    let shader_replace = larp_dir.join("bin").join("shader-replace");

    // 1. Larp runtime check
    if !cfg.larp_dir.trim().is_empty() && larp_exe.is_file() && shader_replace.is_dir() {
        items.push(HealthCheckItem {
            id: "larp_runtime".into(),
            status: "ok".into(),
            title_key: "health.larp_runtime".into(),
            detail: larp_dir.display().to_string(),
            action: None,
        });
    } else {
        ready = false;
        items.push(HealthCheckItem {
            id: "larp_runtime".into(),
            status: "error".into(),
            title_key: "health.larp_runtime".into(),
            detail: "Pasta Larp inválida: bin\\larp.exe ou bin\\shader-replace não encontrados. Baixe um pacote FULL.zip.".into(),
            action: Some("select_larp".into()),
        });
    }

    // 2. Game folder & critical files check
    let game_dir = Path::new(cfg.game_dir.trim());
    let game_exe = game_dir.join("game_scarlett_master.exe");
    let appdata_rpf = game_dir.join("appdata0.rpf");
    let ttdb_graphics = game_dir
        .join("data")
        .join("ttdb")
        .join("graphics")
        .join("ttdb_graphics.ttpf");

    if cfg.game_dir.trim().is_empty() || !game_exe.is_file() {
        ready = false;
        items.push(HealthCheckItem {
            id: "game_dir".into(),
            status: "error".into(),
            title_key: "health.game_dir".into(),
            detail: "Pasta do jogo não configurada ou sem game_scarlett_master.exe.".into(),
            action: Some("select_game".into()),
        });
    } else if !appdata_rpf.is_file() {
        ready = false;
        items.push(HealthCheckItem {
            id: "game_dir".into(),
            status: "error".into(),
            title_key: "health.game_dir".into(),
            detail: "game_scarlett_master.exe encontrado, mas appdata0.rpf não está na mesma pasta (causa crash +0x2237178).".into(),
            action: Some("select_game".into()),
        });
    } else {
        items.push(HealthCheckItem {
            id: "game_dir".into(),
            status: "ok".into(),
            title_key: "health.game_dir".into(),
            detail: game_dir.display().to_string(),
            action: None,
        });

        // Critical ttdb_graphics.ttpf integrity check (avoids +0x3e42541 crash!)
        match fs::metadata(&ttdb_graphics) {
            Ok(meta) if meta.len() == EXPECTED_TTDB_GRAPHICS_SIZE => {
                items.push(HealthCheckItem {
                    id: "ttdb_graphics".into(),
                    status: "ok".into(),
                    title_key: "health.ttdb_graphics".into(),
                    detail: format!("ttdb_graphics.ttpf íntegro ({} bytes)", meta.len()),
                    action: None,
                });
            }
            Ok(meta) => {
                items.push(HealthCheckItem {
                    id: "ttdb_graphics".into(),
                    status: "warn".into(),
                    title_key: "health.ttdb_graphics".into(),
                    detail: format!(
                        "ttdb_graphics.ttpf tem {} bytes (esperado: {EXPECTED_TTDB_GRAPHICS_SIZE}). Pode causar crash +0x3e42541.",
                        meta.len()
                    ),
                    action: None,
                });
            }
            Err(_) => {
                items.push(HealthCheckItem {
                    id: "ttdb_graphics".into(),
                    status: "error".into(),
                    title_key: "health.ttdb_graphics".into(),
                    detail: "Arquivo crítico ausente: data\\ttdb\\graphics\\ttdb_graphics.ttpf (causa crash +0x3e42541 logo após a tela inicial).".into(),
                    action: None,
                });
            }
        }
    }

    // 3. GPU VRAM & Console / Shader Heap recommendations
    let vram_mb = hw.primary_gpu.as_ref().map_or(0, |g| g.vram_mb);
    let is_nvidia = hw
        .primary_gpu
        .as_ref()
        .is_some_and(|g| g.vendor == "nvidia");
    let is_amd = hw.primary_gpu.as_ref().is_some_and(|g| g.vendor == "amd");

    // No fixed stream budget: larp sizes it itself on cards under 10 GiB (a
    // third of the card, pager.rs auto_stream_budget) and leaves the title's
    // on larger ones. The old fixed 1500/2500/3000 MB starved texture
    // streaming (budget full, refusals) and left characters blurry/broken.
    let recommended_stream_budget: Option<u64> = None;
    let (recommended_console, recommended_nv_heap) = if vram_mb >= 14000 {
        ("series-x".to_owned(), 2048u32)
    } else if vram_mb >= 11000 {
        ("series-s".to_owned(), 2048u32)
    } else {
        ("series-s".to_owned(), 1024u32)
    };

    if is_nvidia {
        match hw.nv_shader_heap_mb {
            Some(mb) if mb >= 1024 => {
                items.push(HealthCheckItem {
                    id: "nv_shader_heap".into(),
                    status: "ok".into(),
                    title_key: "health.nv_heap".into(),
                    detail: format!("NVIDIA Shader Heap configurado em {mb} MiB (0x001ABC0F)."),
                    action: None,
                });
            }
            Some(mb) => {
                items.push(HealthCheckItem {
                    id: "nv_shader_heap".into(),
                    status: "warn".into(),
                    title_key: "health.nv_heap".into(),
                    detail: format!(
                        "NVIDIA Shader Heap em {mb} MiB (padrão causa crash 0x887A0005). Recomendado: {recommended_nv_heap} MiB."
                    ),
                    action: Some(format!("fix_nv_profile_{recommended_nv_heap}")),
                });
            }
            None => {
                items.push(HealthCheckItem {
                    id: "nv_shader_heap".into(),
                    status: "warn".into(),
                    title_key: "health.nv_heap".into(),
                    detail: format!(
                        "Perfil NVIDIA 'Larp (shader heap)' não detectado. Aplique {recommended_nv_heap} MiB para evitar 0x887A0005."
                    ),
                    action: Some(format!("fix_nv_profile_{recommended_nv_heap}")),
                });
            }
        }
    }

    if is_amd {
        let build = crate::config::read_build_info(larp_dir);
        let has_amd_exe = larp_dir.join("bin").join(crate::config::LARP_AMD_EXE).is_file();
        if build.channel != "amd" && !has_amd_exe {
            items.push(HealthCheckItem {
                id: "amd_channel".into(),
                status: "warn".into(),
                title_key: "health.amd_channel".into(),
                detail: "GPU AMD detectada, mas o build atual é do canal NVIDIA. Troque para o canal AMD na aba Atualizações.".into(),
                action: Some("open_updater".into()),
            });
        }
    }

    // 4. VRAM vs current profile mismatch hint
    if vram_mb > 0 && vram_mb < 11000 && cfg.console_profile == "series-x" {
        items.push(HealthCheckItem {
            id: "vram_preset".into(),
            status: "warn".into(),
            title_key: "health.vram_preset".into(),
            detail: format!(
                "GPU com ~{} GB VRAM usando Series X. Recomendado: Series S (o larp ajusta o stream budget sozinho).",
                (vram_mb as f64 / 1024.0).round() as u64
            ),
            action: Some("apply_vram_preset".into()),
        });
    }

    // 5. Multi-GPU / Laptop check
    if hw.has_multiple_gpus {
        items.push(HealthCheckItem {
            id: "multi_gpu".into(),
            status: "info".into(),
            title_key: "health.multi_gpu".into(),
            detail: "Múltiplas GPUs detectadas. Se ocorrer erro WaterTarget, defina Larp\\bin\\larp.exe como Alto Desempenho nas Configurações de Gráficos do Windows.".into(),
            action: Some("open_graphics_settings".into()),
        });
    }

    // 6. Conflicting controller tools
    if !hw.conflicting_processes.is_empty() {
        items.push(HealthCheckItem {
            id: "controller_conflict".into(),
            status: "warn".into(),
            title_key: "health.controller_conflict".into(),
            detail: format!(
                "Processos ativos que podem conflitar com DualSense/Gamepads: {}.",
                hw.conflicting_processes.join(", ")
            ),
            action: None,
        });
    }

    // 6b. SDL3.dll + PlayStation HID conflict (#1704)
    if larp_dir.join("bin").join("SDL3.dll").is_file() && cfg.input_preset == "playstation" {
        items.push(HealthCheckItem {
            id: "sdl3_dualsense".into(),
            status: "warn".into(),
            title_key: "health.sdl3_dualsense".into(),
            detail: "bin\\SDL3.dll detectado com perfil PlayStation: o SDL assume o DualSense e desativa os gatilhos adaptativos e a barra de luz (HID nativo). Remova ou renomeie bin\\SDL3.dll se jogar apenas com controle PlayStation.".into(),
            action: None,
        });
    }

    // 7. Pagefile / RAM warning on <= 24 GB systems with tiny swap
    if hw.total_ram_mb > 0 && hw.total_ram_mb <= 24576 && hw.pagefile_total_mb < 8192 {
        items.push(HealthCheckItem {
            id: "pagefile".into(),
            status: "warn".into(),
            title_key: "health.pagefile".into(),
            detail: format!(
                "RAM: {:.1} GB, Pagefile: {:.1} GB. Recomendado Pagefile gerenciado pelo sistema (>= 16 GB em SSD) para evitar WaterTarget.",
                hw.total_ram_mb as f64 / 1024.0,
                hw.pagefile_total_mb as f64 / 1024.0
            ),
            action: None,
        });
    }

    // 7a. Under 16 GB of RAM (Windows reports ~15.x GB for 16 GB, so the
    // line is 14 GB): the game's working set gets paged out and open areas
    // hitch for seconds (report LR-DL4RQ5B7: 7 GB, 8-18 fps, 2.1 s stalls).
    if hw.total_ram_mb > 0 && hw.total_ram_mb < 14 * 1024 {
        items.push(HealthCheckItem {
            id: "low_ram".into(),
            status: "warn".into(),
            title_key: "health.low_ram".into(),
            detail: format!(
                "Este PC tem {:.1} GB de RAM. O jogo precisa de 16 GB: com menos, o Windows tira memória do jogo e joga para o disco, e áreas abertas ficam com poucos fps e travadas de segundos. Feche navegador, Discord e overlays antes de jogar e deixe o arquivo de paginação no SSD, gerenciado pelo sistema.",
                hw.total_ram_mb as f64 / 1024.0
            ),
            action: None,
        });
    }

    // 7b. Cache/data inside a larp source tree: larp exits at startup
    if let Some((out, root)) = source_tree_conflict(cfg) {
        ready = false;
        items.push(HealthCheckItem {
            id: "source_tree".into(),
            status: "error".into(),
            title_key: "health.source_tree".into(),
            detail: source_tree_message(&out, &root),
            action: None,
        });
    }

    // 8. Windows Defender cache exclusion info
    if hw.defender_excluded == Some(false) {
        items.push(HealthCheckItem {
            id: "defender".into(),
            status: "info".into(),
            title_key: "health.defender".into(),
            detail: "Opcional: excluir cache\\pipelines do Windows Defender agiliza a primeira compilação (~75.000 arquivos).".into(),
            action: Some("add_defender".into()),
        });
    }

    HealthReport {
        ready_to_launch: ready,
        items,
        recommended_console,
        recommended_stream_budget,
        recommended_nv_heap,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_larp_root_marker_above_outputs() {
        let base = std::env::temp_dir().join(format!("llp-root-{}", std::process::id()));
        let larp = base.join("src").join("Larp");
        fs::create_dir_all(&larp).unwrap();
        let mut cfg = LauncherConfig::default();
        cfg.larp_dir = larp.display().to_string();
        assert!(source_tree_conflict(&cfg).is_none());

        fs::write(base.join("src").join(LARP_ROOT_MARKER), "").unwrap();
        let (out, root) = source_tree_conflict(&cfg).expect("marker above cache must be found");
        assert!(out.ends_with("cache"));
        assert!(root.ends_with("src"));

        // A custom cache/data folder outside the tree clears it.
        let elsewhere = base.join("elsewhere");
        cfg.custom_cache_dir = elsewhere.join("cache").display().to_string();
        cfg.custom_data_dir = elsewhere.join("data").display().to_string();
        assert!(source_tree_conflict(&cfg).is_none());
        let _ = fs::remove_dir_all(&base);
    }
}
