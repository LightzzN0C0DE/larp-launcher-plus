use regex::Regex;
use std::fs;
use std::path::Path;

use crate::ini::decode_text;
use crate::models::CrashDiagnosis;

/// Diagnoses a non-zero exit code by inspecting both the Windows exit code
/// and the latest entry in `data\<title_id>\crashes.log` and `logs\play.log`.
pub fn diagnose_exit(
    exit_code: i32,
    title_data_dir: &Path,
    log_path: &Path,
    total_ram_mb: u64,
) -> Option<CrashDiagnosis> {
    if exit_code == 0 {
        return None;
    }

    let hex_code = format!("0x{:08X}", exit_code as u32);
    let crashes_path = title_data_dir.join("crashes.log");
    let (offset, crash_excerpt) = extract_latest_crash_offset(&crashes_path);
    let play_tail = read_log_tail(log_path, 80);

    // 0. Crashes we already know the cause of, whatever the exit code: shown
    //    to the player as a big notice with what to do.
    let frame_gen_on = !matches!(
        crate::ini::read_native_settings(title_data_dir).frame_generation.as_str(),
        "default" | "off" | ""
    );
    if let Some(known) = known_crash(&KnownCrashInput {
        latest_entry: crash_excerpt.as_deref().map(latest_entry).unwrap_or(""),
        play_tail: play_tail.as_deref().unwrap_or(""),
        offset: offset.as_deref(),
        total_ram_mb,
        frame_gen_on,
    }) {
        return Some(CrashDiagnosis {
            exit_code,
            hex_code,
            offset,
            severity: "error".into(),
            title_key: known.title_key.into(),
            cause: known.cause,
            fixes: known.fixes,
            suggested_action: known.action.map(Into::into),
            crash_excerpt: crash_excerpt.or(play_tail),
            known: true,
        });
    }

    // 1. Check `0x80000003` (-2147483645) breakpoint offsets from crashes.log first
    if exit_code == -2147483645 {
        if let Some(ref off) = offset {
            let off_lc = off.to_ascii_lowercase();
            if off_lc == "+0x3e42541" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "error".into(),
                    title_key: "crash.missing_ttdb".into(),
                    cause: "Arquivo data\\ttdb\\graphics\\ttdb_graphics.ttpf ausente ou incompleto (tamanho esperado: 34.411.776 bytes).".into(),
                    fixes: vec![
                        "Verifique se <pasta_do_jogo>\\data\\ttdb\\graphics\\ttdb_graphics.ttpf existe com exatos 34.411.776 bytes.".into(),
                        "Restaure a subpasta graphics\\ a partir do pacote completo do jogo.".into(),
                    ],
                    suggested_action: Some("select_game".into()),
                    crash_excerpt,
                    known: false,
                });
            }
            if off_lc == "+0x247af2d" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "error".into(),
                    title_key: "crash.custom_resolution".into(),
                    cause: "Assert do pool de UI por resolução customizada não suportada pela build atual.".into(),
                    fixes: vec![
                        "Defina a resolução como 'default' ou um preset suportado (4K, 1440p, 1080p, 936p, 720p, 3440x1440, 5120x1440).".into(),
                        "Atualize o larp.exe para a release mais recente.".into(),
                    ],
                    suggested_action: Some("open_settings".into()),
                    crash_excerpt,
                    known: false,
                });
            }
            if off_lc == "+0x2219650" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "error".into(),
                    title_key: "crash.series_s_native_dlaa".into(),
                    cause: "Modo Series S não suporta escala nativa 1.0 (DLAA) em 1920x1080 durante o boot.".into(),
                    fixes: vec![
                        "Mude Upscaler Mode para Quality ou Performance em Configurações -> Vídeo.".into(),
                        "Ou alterne o perfil de console para Xbox Series X.".into(),
                    ],
                    suggested_action: Some("open_settings".into()),
                    crash_excerpt,
                    known: false,
                });
            }
            if off_lc == "+0x2237178" || off_lc == "+0x2237320" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "error".into(),
                    title_key: "crash.rpf_mount".into(),
                    cause: "Falha ao montar pacotes .rpf (appdata0.rpf ausente, renomeado ou game_scarlett_master.exe fora da pasta correta).".into(),
                    fixes: vec![
                        "Garanta que game_scarlett_master.exe esteja na mesma pasta que appdata0.rpf e os demais .rpf.".into(),
                        "Re-selecione a pasta do jogo no launcher.".into(),
                    ],
                    suggested_action: Some("select_game".into()),
                    crash_excerpt,
                    known: false,
                });
            }
            if off_lc == "+0x1ce6e13" || off_lc == "+0x29defb1" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "error".into(),
                    title_key: "crash.corrupt_rpf".into(),
                    cause: "Arquivo .rpf truncado ou zerado (comum em story000_restofworld.rpf ou levels.rpf após cópia interrompida).".into(),
                    fixes: vec![
                        "Verifique a integridade dos arquivos .rpf e copie novamente os arquivos corrompidos.".into(),
                    ],
                    suggested_action: None,
                    crash_excerpt,
                    known: false,
                });
            }
            if off_lc == "+0x4dcbc9d" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "error".into(),
                    title_key: "crash.spatial_audio".into(),
                    cause: "Falha ao inicializar áudio espacial (ISpatialAudioClient) no dispositivo de reprodução padrão.".into(),
                    fixes: vec![
                        "Em Configurações do Windows -> Som -> seu dispositivo -> Áudio Espacial, ative 'Windows Sonic' uma vez e depois pode voltar para Desativado.".into(),
                        "Atualize o larp.exe para a versão mais recente.".into(),
                    ],
                    suggested_action: None,
                    crash_excerpt,
                    known: false,
                });
            }
            if off_lc == "+0x2215c35" || off_lc == "+0x23cf683" {
                return Some(CrashDiagnosis {
                    exit_code,
                    hex_code,
                    offset,
                    severity: "warn".into(),
                    title_key: "crash.watchdog_timeout".into(),
                    cause: "O watchdog de 30 segundos do jogo encerrou o processo durante compilação pesada de shaders ou I/O de disco.".into(),
                    fixes: vec![
                        "Apenas abra novamente: os shaders já compilados em cache\\ são mantidos e o carregamento continuará de onde parou.".into(),
                        "Se persistir, use o modo 'Pré-compilar Shaders' ou desative o watchdog na aba Diagnóstico (Bisect).".into(),
                    ],
                    suggested_action: Some("preload_shaders".into()),
                    crash_excerpt,
                    known: false,
                });
            }
        }
    }

    // 2. Match known Windows/DXGI exit codes
    match exit_code {
        -2005270523 => Some(CrashDiagnosis {
            exit_code,
            hex_code,
            offset,
            severity: "error".into(),
            title_key: "crash.device_removed".into(),
            cause: "DXGI_ERROR_DEVICE_REMOVED (GPU reset / shader heap ou VRAM esgotados).".into(),
            fixes: vec![
                "NVIDIA: aplique o NVIDIA Shader Heap (1024 MiB para 8–10 GB VRAM ou 2048 MiB para 12 GB+) no botão de correção rápida.".into(),
                "GPUs 8–12 GB: use o perfil Series S e defina stream_budget = 2500 MB (ou 2000 MB em 8 GB).".into(),
                "AMD: use o canal AMD (amd-test) na aba Atualizações e limpe o cache se atualizou o driver.".into(),
                "Na próxima vez que você jogar, o launcher liga sozinho o diagnóstico de GPU (DRED). Se o crash repetir, envie o relatório de log: ele vai mostrar o comando exato que travou a placa.".into(),
            ],
            suggested_action: Some("fix_nv_profile".into()),
            crash_excerpt: crash_excerpt.or(play_tail),
            known: false,
        }),
        -2005270522 => Some(CrashDiagnosis {
            exit_code,
            hex_code,
            offset,
            severity: "error".into(),
            title_key: "crash.device_hung".into(),
            cause: "DXGI_ERROR_DEVICE_HUNG (driver de vídeo travou em um comando da GPU).".into(),
            fixes: vec![
                "Na próxima vez que você jogar, o launcher liga sozinho o diagnóstico de GPU (DRED). Se o crash repetir, envie o relatório de log: ele vai mostrar o comando exato que travou a placa.".into(),
                "Em AMD, confirme que está usando o canal AMD com LARP_NO_LIVE_QUADS e LARP_HEAP_FIRST_LANE ativos.".into(),
                "Gere um pacote de logs via 'Gerar ZIP de Logs' para reportar o erro.".into(),
            ],
            suggested_action: Some("enable_dred".into()),
            crash_excerpt: crash_excerpt.or(play_tail),
            known: false,
        }),
        -1073741819 => Some(CrashDiagnosis {
            exit_code,
            hex_code,
            offset,
            severity: "error".into(),
            title_key: "crash.access_violation".into(),
            cause: "Access Violation (0xC0000005) — comum em falhas do compilador de shaders (ex.: amdxc64.dll) ou cache incompatível.".into(),
            fixes: vec![
                "Em GPUs AMD, use a build mais recente do canal AMD e limpe o cache de pipelines.".into(),
                "Verifique se algum mod em mods\\ ou proxy winmm.dll está causando conflito (teste com LARP_NO_MODS=1).".into(),
            ],
            suggested_action: Some("open_cache".into()),
            crash_excerpt: crash_excerpt.or(play_tail),
            known: false,
        }),
        -1073740791 => Some(CrashDiagnosis {
            exit_code,
            hex_code,
            offset,
            severity: "error".into(),
            title_key: "crash.water_target".into(),
            cause: "Aborto intencional (WaterTarget: sem cópia no host / VRAM ou Pagefile insuficientes / iGPU selecionada).".into(),
            fixes: vec![
                "Notebooks / CPUs com vídeo integrado: em Configurações do Windows -> Tela -> Gráficos, adicione Larp\\bin\\larp.exe como Alto Desempenho.".into(),
                "GPUs de 6–8 GB: use Series S e stream_budget = 2000 MB.".into(),
                "Verifique se o Arquivo de Paginação (Pagefile) do Windows está ativo em SSD (gerenciado pelo sistema ou >= 2x RAM).".into(),
            ],
            suggested_action: Some("apply_vram_preset".into()),
            crash_excerpt: crash_excerpt.or(play_tail),
            known: false,
        }),
        _ => {
            // Check log text for replacement shader missing or unsupported GPU mesh shaders
            let missing_shaders = play_tail
                .as_deref()
                .is_some_and(|t| t.contains("no replacement shaders"));
            let no_mesh_shaders = play_tail
                .as_deref()
                .is_some_and(|t| t.contains("host GPU has no mesh shaders"));
            let (title_key, cause, fixes) = if missing_shaders {
                (
                    "crash.no_replacement_shaders".into(),
                    "Pasta bin\\shader-replace não encontrada ao lado de larp.exe.".into(),
                    vec![
                        "Use o pacote FULL.zip da release (não 'Source code zip') para ter bin\\shader-replace\\, dlss\\ e fsr\\.".into(),
                    ],
                )
            } else if no_mesh_shaders {
                (
                    "crash.no_mesh_shaders".into(),
                    "GPU sem suporte a Mesh Shaders / Shader Model 6.6 (DirectX 12 Ultimate).".into(),
                    vec![
                        "Placas sem DXR / Mesh Shaders (como GTX 10/16) não conseguem criar pipelines de mesh shader; isso é uma limitação de hardware, não arquivos corrompidos.".into(),
                        "Em notebooks ou PCs com vídeo integrado, confirme que larp.exe está usando sua GPU dedicada RTX/Radeon em Alto Desempenho.".into(),
                    ],
                )
            } else {
                (
                    "crash.unknown".into(),
                    format!("O processo encerrou com código {exit_code} ({hex_code})."),
                    vec![
                        "Verifique as últimas linhas do play.log na aba Diagnóstico.".into(),
                        "Use 'Gerar ZIP de Logs' para empacotar logs sanitizados.".into(),
                    ],
                )
            };
            Some(CrashDiagnosis {
                exit_code,
                hex_code,
                offset,
                severity: "error".into(),
                title_key,
                cause,
                fixes,
                suggested_action: Some("zip_logs".into()),
                crash_excerpt: crash_excerpt.or(play_tail),
                known: false,
            })
        }
    }
}

fn extract_latest_crash_offset(crashes_path: &Path) -> (Option<String>, Option<String>) {
    let Ok(bytes) = fs::read(crashes_path) else {
        return (None, None);
    };
    let text = decode_text(&bytes);
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return (None, None);
    }
    let start = lines.len().saturating_sub(25);
    let tail = lines[start..].join("\n");
    // The faulting address is on the latest "exception ... at <module>+0x..."
    // line; the last "dll+0x" anywhere would be the bottom stack frame (ntdll).
    let at = Regex::new(r"exception 0x[0-9a-fA-F]+ at [^\s+]+(\+0x[0-9a-fA-F]+)").ok();
    let offset = at
        .and_then(|r| {
            r.captures_iter(latest_entry(&tail))
                .last()
                .and_then(|c| c.get(1).map(|m| m.as_str().to_owned()))
        })
        .or_else(|| {
            Regex::new(r"dll(\+0x[0-9a-fA-F]+)").ok().and_then(|r| {
                r.captures_iter(&tail)
                    .last()
                    .and_then(|c| c.get(1).map(|m| m.as_str().to_owned()))
            })
        });
    (offset, Some(tail))
}

/// The newest entry of crashes.log: entries start with a "unix time" line.
fn latest_entry(text: &str) -> &str {
    match text.rfind("unix time") {
        Some(i) => &text[i..],
        None => text,
    }
}

/// Title-image offsets where the title ends itself after a long wait (its
/// watchdog): with little RAM, that wait is the PC paging.
const WATCHDOG_OFFSETS: [&str; 2] = ["+0x23cf683", "+0x2215c35"];
/// Below this the PC has less than 16 GB installed (same bar as the pre-flight).
const LOW_RAM_MB: u64 = 14 * 1024;

struct KnownCrashInput<'a> {
    latest_entry: &'a str,
    play_tail: &'a str,
    offset: Option<&'a str>,
    total_ram_mb: u64,
    frame_gen_on: bool,
}

struct KnownCrash {
    title_key: &'static str,
    cause: String,
    fixes: Vec<String>,
    action: Option<&'static str>,
}

/// Recognizes crashes whose cause we already know (from player reports) and
/// says, in plain words, why the game closed and what to do.
fn known_crash(i: &KnownCrashInput) -> Option<KnownCrash> {
    let entry = i.latest_entry.to_ascii_lowercase();
    let low_ram = i.total_ram_mb > 0 && i.total_ram_mb < LOW_RAM_MB;
    let ram_gb = (i.total_ram_mb as f64 / 1024.0).round();

    let ram_fixes = |fixes: &mut Vec<String>| {
        fixes.push("Antes de jogar, feche o navegador, o Discord e overlays (gravação, FPS, RGB).".into());
        fixes.push("Deixe o arquivo de paginação do Windows no SSD, gerenciado pelo sistema.".into());
        fixes.push("Use o perfil Series S e texturas mais baixas em Configurações.".into());
    };

    // Frame generation (FSR or DLSS) crashed inside its own DLL.
    let in_frame_gen = ["fidelityfx_framegeneration", "nvngx_dlssg", "sl.dlss_g"]
        .iter()
        .any(|m| entry.contains(m));
    if in_frame_gen {
        let mut fixes = vec![
            "Desligue a geração de quadros (Frame Generation): o botão abaixo faz isso por você.".into(),
        ];
        if low_ram {
            fixes.push(format!(
                "Seu PC tem {ram_gb} GB de RAM e o jogo precisa de 16 GB: a geração de quadros gasta memória que falta."
            ));
            ram_fixes(&mut fixes);
        }
        return Some(KnownCrash {
            title_key: "crash.frame_generation",
            cause: "Seu jogo fechou por um erro na geração de quadros (Frame Generation).".into(),
            fixes,
            action: Some("disable_frame_gen"),
        });
    }

    // Out of memory: E_OUTOFMEMORY in the crash, or the title's watchdog after
    // a long stall on a PC with little RAM.
    let oom_code = entry.contains("0x8007000e");
    let watchdog = i.offset.is_some_and(|o| {
        WATCHDOG_OFFSETS.contains(&o.to_ascii_lowercase().as_str())
    });
    let stalled = i.play_tail.contains("stall: no frame begun");
    if oom_code || (low_ram && (watchdog || stalled)) {
        let cause = if low_ram {
            format!(
                "Seu jogo fechou por falta de memória: o PC tem {ram_gb} GB de RAM e o jogo precisa de 16 GB."
            )
        } else {
            "Seu jogo fechou por falta de memória (o Windows ou a placa de vídeo não conseguiram reservar mais).".into()
        };
        let mut fixes = Vec::new();
        if i.frame_gen_on {
            fixes.push("Desligue a geração de quadros (Frame Generation): ela gasta bastante memória. O botão abaixo faz isso.".into());
        }
        ram_fixes(&mut fixes);
        return Some(KnownCrash {
            title_key: "crash.out_of_memory",
            cause,
            fixes,
            action: Some(if i.frame_gen_on { "disable_frame_gen" } else { "apply_vram_preset" }),
        });
    }
    None
}

fn read_log_tail(log_path: &Path, max_lines: usize) -> Option<String> {
    let bytes = fs::read(log_path).ok()?;
    let text = decode_text(&bytes);
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return None;
    }
    let start = lines.len().saturating_sub(max_lines);
    Some(lines[start..].join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diagnoses_known_exit_codes_and_offsets() {
        let dir = std::env::temp_dir().join(format!("larp-crash-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let crashes = dir.join("crashes.log");
        let play_log = dir.join("play.log");
        fs::write(
            &crashes,
            "larp: unhandled exception 0x80000003 at larp-image-b99f876b74d4a77f.dll+0x3e42541\n",
        )
        .unwrap();

        let diag = diagnose_exit(-2147483645, &dir, &play_log, 32768).unwrap();
        assert_eq!(diag.title_key, "crash.missing_ttdb");
        assert_eq!(diag.offset.as_deref(), Some("+0x3e42541"));

        let dev_rem = diagnose_exit(-2005270523, &dir, &play_log, 32768).unwrap();
        assert_eq!(dev_rem.title_key, "crash.device_removed");
        assert_eq!(dev_rem.hex_code, "0x887A0005");

        assert!(diagnose_exit(0, &dir, &play_log, 32768).is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    /// The cases from player reports LR-ARWKFJN5 / LR-DL4RQ5B7 (RX 7600, 7 GB of RAM).
    #[test]
    fn recognizes_out_of_memory_and_frame_generation_crashes() {
        let dir = std::env::temp_dir().join(format!("larp-crash-known-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let crashes = dir.join("crashes.log");
        let play_log = dir.join("play.log");
        let watchdog = "unix time 1, process 2
larp: unhandled exception 0xc0000005 at larp-image-b99f876b74d4a77f.dll+0x23cf683 (write 0x0)
  #0  larp-image-b99f876b74d4a77f.dll+0x23cf683
  #3  KERNEL32.DLL+0x2dda7
  #4  ntdll.dll+0xc9c5c
";
        let fg = "unix time 1, process 2
larp: unhandled exception 0xc0000005 at amd_fidelityfx_framegeneration_dx12.dll+0x29ae (read 0x0)
  #0  amd_fidelityfx_framegeneration_dx12.dll+0x29ae
  #4  larp.exe+0x443005
";

        // Older entry is the frame-gen one; only the newest counts.
        fs::write(&crashes, format!("{fg}
{watchdog}")).unwrap();
        let low = diagnose_exit(-1073741819, &dir, &play_log, 7 * 1024).unwrap();
        assert_eq!(low.offset.as_deref(), Some("+0x23cf683"));
        assert_eq!(low.title_key, "crash.out_of_memory");
        assert!(low.known);
        // Same crash with plenty of RAM: not called memory.
        let big = diagnose_exit(-1073741819, &dir, &play_log, 32 * 1024).unwrap();
        assert!(!big.known);

        fs::write(&crashes, format!("{watchdog}
{fg}")).unwrap();
        let fgd = diagnose_exit(-1073741819, &dir, &play_log, 32 * 1024).unwrap();
        assert_eq!(fgd.title_key, "crash.frame_generation");
        assert_eq!(fgd.suggested_action.as_deref(), Some("disable_frame_gen"));

        fs::write(&crashes, "unix time 1, process 2
larp: host GPU failure: a host command list did not close (out of memory (0x8007000E))
").unwrap();
        let oom = diagnose_exit(1, &dir, &play_log, 32 * 1024).unwrap();
        assert_eq!(oom.title_key, "crash.out_of_memory");
        let _ = fs::remove_dir_all(&dir);
    }
}
