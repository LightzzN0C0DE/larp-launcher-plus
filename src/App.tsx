import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { I18nProvider, type UiLang } from "./i18n";
import { api } from "./lib/tauri";
import type {
  BuildInfo,
  ControlsConfig,
  CrashDiagnosis,
  HardwareInfo,
  HealthReport,
  LauncherConfig,
  LogLineEvent,
  NativeLarpSettings,
  PageId,
  ProcessStatus,
  LauncherUpdate,
  ReleaseAssetInfo,
  ReleaseInfo,
  UpdateProgressEvent,
} from "./lib/types";
import { Sidebar } from "./components/Sidebar";
import { ToastStack, type ToastMessage } from "./components/Toast";
import { DashboardPage } from "./pages/DashboardPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ControlsPage } from "./pages/ControlsPage";
import { ModsPage } from "./pages/ModsPage";
import { SavesPage } from "./pages/SavesPage";
import { CachePage } from "./pages/CachePage";
import { UpdaterPage } from "./pages/UpdaterPage";
import { DiagnosticsPage } from "./pages/DiagnosticsPage";
import { KnownCrashModal } from "./components/KnownCrashModal";

const INITIAL_STATUS: ProcessStatus = {
  running: false,
  pid: null,
  mode: "idle",
  startedAt: null,
  shaderPercent: null,
  shaderDone: false,
  statusLine: "",
  lastExitCode: null,
  logPath: "",
};

const INITIAL_BUILD: BuildInfo = {
  rawHeader: "",
  version: "",
  channel: "",
  branch: "",
  commit: "",
  sha256: "",
  builtUtc: "",
  shaderCacheImpact: "",
  larpExeExists: false,
  shaderReplaceCount: 0,
};

export function App() {
  const [page, setPage] = useState<PageId>("dashboard");
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [nativeSettings, setNativeSettings] = useState<NativeLarpSettings | null>(null);
  const [controls, setControls] = useState<ControlsConfig | null>(null);
  const [build, setBuild] = useState<BuildInfo>(INITIAL_BUILD);
  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [health, setHealth] = useState<HealthReport | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const [processStatus, setProcessStatus] = useState<ProcessStatus>(INITIAL_STATUS);
  const [logs, setLogs] = useState<LogLineEvent[]>([]);
  const [lastCrash, setLastCrash] = useState<CrashDiagnosis | null>(null);
  // Big notice for a crash with a known cause; closing it keeps the banner.
  const [knownCrash, setKnownCrash] = useState<CrashDiagnosis | null>(null);
  // True after a run that ended in a crash: the app opens Diagnostics and
  // suggests sending the log report.
  const [crashed, setCrashed] = useState(false);
  const [launcherUpdate, setLauncherUpdate] = useState<LauncherUpdate | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  // Every page opens at its top (a crash must show the report card first).
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [page]);

  const [releases, setReleases] = useState<ReleaseInfo[]>([]);
  const [checkingReleases, setCheckingReleases] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(1);
  const wasRunningRef = useRef(false);

  const notify = useCallback((tone: "ok" | "error" | "info", text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 5500);
  }, []);

  const refreshHealthAndBuild = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const [b, [hw, rep]] = await Promise.all([
        api.getBuildInfo(),
        api.getHardwareAndHealth(),
      ]);
      setBuild(b);
      setHardware(hw);
      setHealth(rep);
    } catch (e) {
      notify("error", String(e));
    } finally {
      setLoadingHealth(false);
    }
  }, [notify]);

  const reloadNativeAndControls = useCallback(async () => {
    const [ns, ctrl] = await Promise.all([api.getNativeSettings(), api.getControls()]);
    setNativeSettings(ns);
    setControls(ctrl);
  }, []);

  // Initial bootstrap
  useEffect(() => {
    (async () => {
      try {
        const cfg = await api.getConfig();
        setConfig(cfg);
        const [ns, ctrl, st, buf, crash] = await Promise.all([
          api.getNativeSettings(),
          api.getControls(),
          api.getProcessStatus(),
          api.getLogBuffer(),
          api.getLastCrash(),
        ]);
        setNativeSettings(ns);
        setControls(ctrl);
        setProcessStatus(st);
        if (buf.length > 0) {
          setLogs(buf);
        } else {
          const disk = await api.readDiskPlayLog(300);
          setLogs(disk.map((line) => ({ line, level: "info", timestamp: "" })));
        }
        setLastCrash(crash);
        // Light mode rebuilds this window after the game exits: a crash from
        // that run arrives here, not through the event below.
        if (crash || isCrashExit(st)) {
          setCrashed(true);
          setPage("diagnostics");
        }
        await refreshHealthAndBuild();
      } catch (e) {
        notify("error", `Falha ao inicializar launcher: ${String(e)}`);
      }
    })();
  }, [notify, refreshHealthAndBuild]);

  // Live Tauri events
  useEffect(() => {
    let active = true;
    const unlisteners: (() => void)[] = [];

    // Log lines are batched: at most one React render every 250 ms, and none at
    // all while the window is hidden/minimized (the game is usually in front).
    let pending: LogLineEvent[] = [];
    let flushTimer: number | null = null;
    const flush = () => {
      flushTimer = null;
      if (!active || pending.length === 0) return;
      const batch = pending;
      pending = [];
      setLogs((prev) => {
        const merged = prev.concat(batch);
        return merged.length > 800 ? merged.slice(merged.length - 800) : merged;
      });
    };
    const scheduleFlush = () => {
      if (flushTimer === null && document.visibilityState === "visible") {
        flushTimer = window.setTimeout(flush, 250);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    unlisteners.push(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (flushTimer !== null) window.clearTimeout(flushTimer);
    });

    (async () => {
      const u1 = await listen<LogLineEvent>("larp-log-line", (ev) => {
        if (!active) return;
        pending.push(ev.payload);
        if (pending.length > 800) pending = pending.slice(pending.length - 800);
        scheduleFlush();
      });
      const u2 = await listen<ProcessStatus>("larp-process-status", (ev) => {
        if (!active) return;
        const wasRunning = wasRunningRef.current;
        wasRunningRef.current = ev.payload.running;
        setProcessStatus(ev.payload);
        // Sync settings.ini / menu_style.ini / controls.ini edited in-game via F10 or Alt+Enter (#1422)
        if (wasRunning && !ev.payload.running) {
          void reloadNativeAndControls();
          if (isCrashExit(ev.payload)) {
            setCrashed(true);
            setPage("diagnostics");
          }
        }
      });
      const u3 = await listen<CrashDiagnosis>("larp-crash-diagnosis", (ev) => {
        if (!active) return;
        setLastCrash(ev.payload);
        if (ev.payload.known) setKnownCrash(ev.payload);
        setCrashed(true);
        setPage("diagnostics");
        notify("error", `LARP encerrou com erro (${ev.payload.hexCode}). Veja o diagnóstico.`);
      });
      const u4 = await listen<UpdateProgressEvent>("larp-update-progress", (ev) => {
        if (!active) return;
        setUpdateProgress(ev.payload);
      });
      unlisteners.push(u1, u2, u3, u4);
    })();

    return () => {
      active = false;
      unlisteners.forEach((u) => u());
    };
  }, [notify, reloadNativeAndControls]);

  const handleUpdateConfig = async (next: LauncherConfig) => {
    const saved = await api.updateConfig(next);
    setConfig(saved);
    if (saved.larpDir !== config?.larpDir || saved.gameDir !== config?.gameDir) {
      await Promise.all([refreshHealthAndBuild(), reloadNativeAndControls()]);
    } else if (
      saved.consoleProfile !== config?.consoleProfile ||
      saved.envOptions.streamBudgetMb !== config?.envOptions.streamBudgetMb
    ) {
      await refreshHealthAndBuild();
    }
  };

  const handleSetLang = async (lang: UiLang) => {
    if (!config) return;
    await handleUpdateConfig({ ...config, uiLanguage: lang });
  };

  const handleSaveSettingsAll = async (
    nextCfg: LauncherConfig,
    nextNative: NativeLarpSettings
  ) => {
    const savedCfg = await api.updateConfig(nextCfg);
    await api.saveNativeSettings(nextNative);
    setConfig(savedCfg);
    setNativeSettings(nextNative);
    await refreshHealthAndBuild();
  };

  const handleSaveControlsAll = async (
    nextCfg: LauncherConfig,
    nextNative: NativeLarpSettings,
    nextControls: ControlsConfig
  ) => {
    const savedCfg = await api.updateConfig(nextCfg);
    await api.saveNativeSettings(nextNative);
    const savedCtrl = await api.saveControls(nextControls);
    setConfig(savedCfg);
    setNativeSettings(nextNative);
    setControls(savedCtrl);
  };

  const handleLaunch = async (preloadOnly: boolean) => {
    try {
      setLastCrash(null);
      setCrashed(false);
      setLogs([]);
      const st = await api.startGame(preloadOnly);
      setProcessStatus(st);
      notify(
        "info",
        preloadOnly
          ? "Pré-compilação de shaders iniciada (LARP_PRELOAD=1)."
          : "LARP iniciado! Aguarde a compilação de pipelines chegar a 100%."
      );
    } catch (e) {
      notify("error", String(e));
    }
  };

  const handleStop = async () => {
    try {
      await api.stopGame();
      notify("info", "Sinal de encerramento enviado ao larp.exe.");
    } catch (e) {
      notify("error", String(e));
    }
  };

  const handleZipLogs = async () => {
    try {
      const zipPath = await api.createZipLogs();
      notify("ok", `Logs empacotados (username removido): ${zipPath}`);
      if (zipPath.toLowerCase().endsWith(".zip")) {
        await api.openPath(zipPath, true);
      }
    } catch (e) {
      notify("error", String(e));
    }
  };

  const handleApplyNvProfile = async (mb: number | null, remove: boolean) => {
    try {
      await api.applyNvProfile(mb, remove);
      await refreshHealthAndBuild();
      notify(
        "ok",
        remove
          ? "Perfil NVIDIA 'Larp (shader heap)' removido."
          : `NVIDIA Shader Heap aplicado em ${mb} MiB!`
      );
    } catch (e) {
      notify("error", String(e));
    }
  };

  const handleApplyRecommended = async () => {
    if (!config || !health) return;
    const next: LauncherConfig = {
      ...config,
      consoleProfile: health.recommendedConsole,
      envOptions: {
        ...config.envOptions,
        streamBudgetMb: health.recommendedStreamBudget,
      },
    };
    await handleUpdateConfig(next);
    notify(
      "ok",
      `Preset aplicado: ${health.recommendedConsole} · stream_budget ${
        health.recommendedStreamBudget ? `${health.recommendedStreamBudget} MB` : "default"
      }.`
    );
  };

  const handleHealthAction = async (action: string) => {
    if (!config) return;
    if (action === "select_game") {
      const dir = await api.pickFolder("Selecionar pasta do jogo (game_scarlett_master.exe)");
      if (dir) await handleUpdateConfig({ ...config, gameDir: dir });
    } else if (action === "select_larp") {
      const dir = await api.pickFolder("Selecionar pasta Larp (contendo bin\\larp.exe)");
      if (dir) await handleUpdateConfig({ ...config, larpDir: dir });
    } else if (action === "fix_nv_profile_1024") {
      await handleApplyNvProfile(1024, false);
    } else if (action === "fix_nv_profile_2048" || action === "fix_nv_profile") {
      await handleApplyNvProfile(health?.recommendedNvHeap ?? 2048, false);
    } else if (action === "add_defender") {
      try {
        await api.setDefenderExclusion(true);
        await refreshHealthAndBuild();
        notify("ok", "Exclusão do Windows Defender adicionada.");
      } catch (e) {
        notify("error", String(e));
      }
    } else if (action === "open_graphics_settings") {
      await api.openGraphicsSettings();
    } else if (action === "apply_vram_preset") {
      await handleApplyRecommended();
    } else if (action === "open_updater") {
      setPage("updater");
    } else if (action === "disable_frame_gen") {
      if (nativeSettings) {
        const next = { ...nativeSettings, frameGeneration: "off" };
        try {
          await api.saveNativeSettings(next);
          setNativeSettings(next);
          notify("ok", "Geração de quadros desligada. Vale na próxima vez que você abrir o jogo.");
        } catch (e) {
          notify("error", String(e));
        }
      }
    } else if (action === "open_settings") {
      setPage("settings");
    } else if (action === "open_cache") {
      setPage("cache");
    } else if (action === "preload_shaders") {
      await handleLaunch(true);
    } else if (action === "enable_dred") {
      await handleUpdateConfig({
        ...config,
        bisectOptions: { ...config.bisectOptions, d3d12Dred: true },
      });
      setPage("diagnostics");
      notify("info", "LARP_D3D12_DRED=1 ativado para a próxima execução.");
    }
  };

  const handleCheckReleases = async () => {
    setCheckingReleases(true);
    try {
      const list = await api.checkReleases();
      setReleases(list);
    } catch (e) {
      notify("error", `Erro ao buscar releases: ${String(e)}`);
    } finally {
      setCheckingReleases(false);
    }
  };

  // Bumped after a port is installed, so the ports card looks again.
  const [portsKey, setPortsKey] = useState(0);

  /** After switching or installing a port: the active folder changed. */
  const reloadAfterPortChange = async () => {
    const cfg = await api.getConfig();
    setConfig(cfg);
    setNativeSettings(await api.getNativeSettings());
    await refreshHealthAndBuild();
  };

  /** Installs a FULL package as a new port (side by side with the others) and
   *  makes it the active one. Works with no larp folder at all. */
  const handleInstallNewPort = async (asset: ReleaseAssetInfo, tag: string) => {
    try {
      const root = await api.defaultPortsRoot();
      const name = `Larp-${tag}`.replace(/[^\w.-]+/g, "-");
      const useDefault = await api.askYesNo(
        `Instalar ${asset.name} como um port novo em:\n${root}\\${name}\n\n` +
          `Sim = nessa pasta. Não = escolher outra pasta.\n` +
          `Os outros ports continuam instalados; você troca entre eles na lista de Ports.`,
        "Onde instalar o port?"
      );
      const parent = useDefault ? root : await api.pickFolder("Escolha onde criar a pasta do port");
      if (!parent) return;
      const nextBuild = await api.installRelease(asset, `${parent}\\${name}`);
      setBuild(nextBuild);
      await reloadAfterPortChange();
      setPortsKey((k) => k + 1);
      notify("ok", `Port ${nextBuild.version} instalado e ativo.`);
    } catch (e) {
      setUpdateProgress(null);
      notify("error", String(e));
    }
  };

  const handleInstallAsset = async (asset: ReleaseAssetInfo) => {
    try {
      // A self-built larp (no BUILD.txt) would be overwritten: ask first.
      if (build.larpExeExists && build.version === "local") {
        const ok = await api.askYesNo(
          `Você está usando uma build local do larp (sem BUILD.txt) em:
${config?.larpDir}

` +
            `Instalar ${asset.name} vai SUBSTITUIR o seu larp.exe. Cache, saves e configurações são mantidos.

Continuar?`,
          "Substituir a build local?"
        );
        if (!ok) return;
      }
      const nextBuild = await api.installRelease(asset);
      setBuild(nextBuild);
      await refreshHealthAndBuild();
      notify("ok", `Atualização aplicada com sucesso: ${nextBuild.version}`);
      // Shader translator changed: offer to compile now, with the game closed,
      // instead of stutter during the first session.
      const rel = releases.find((r) => r.assets.some((a) => a.downloadUrl === asset.downloadUrl));
      const impact = rel?.shaderCacheImpact ?? "UNKNOWN";
      if (impact !== "NONE") {
        const pre = await api.askYesNo(
          `Esta versão ${impact === "UNKNOWN" ? "pode recompilar" : "recompila"} os shaders ` +
            `(impacto no cache: ${impact}).

Pré-compilar agora? O larp compila os pipelines e fecha sozinho; ` +
            `depois o jogo abre sem travadas de compilação.`,
          "Pré-compilar shaders?"
        );
        if (pre) await handleLaunch(true);
      }
    } catch (e) {
      setUpdateProgress(null);
      notify("error", String(e));
    }
  };

  // One release check per launcher start (a single GitHub API call), so a new
  // larp build is announced without the player opening the Updates tab.
  const autoCheckedRef = useRef(false);
  useEffect(() => {
    if (!config || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    api.checkReleases().then(setReleases).catch(() => {
      /* offline: the Updates tab still lets the player retry */
    });
    checkLauncherRef.current();
  }, [config]);

  // Launcher self-update: verified exe from this launcher's own releases.
  // Checked at start and every 30 min while open (one GitHub call each), so a
  // launcher left open still sees a release published after it started.
  const launcherAnnouncedRef = useRef<string | null>(null);
  const checkLauncherRef = useRef<() => void>(() => {});
  checkLauncherRef.current = () => {
    if (!config) return;
    api
      .checkLauncherUpdate()
      .then((u) => {
        if (!u) return;
        setLauncherUpdate(u);
        if (config.launcherAutoUpdate && !processStatus.running) {
          notify("info", `Atualizando o launcher para ${u.version}…`);
          api.applyLauncherUpdate().catch((e) => notify("error", String(e)));
        } else if (launcherAnnouncedRef.current !== u.version) {
          launcherAnnouncedRef.current = u.version;
          notify("info", `Launcher ${u.version} disponível: Atualizador → Launcher.`);
        }
      })
      .catch(() => {
        /* offline */
      });
  };
  useEffect(() => {
    const id = window.setInterval(() => checkLauncherRef.current(), 30 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleReloadDiskLog = async () => {
    const lines = await api.readDiskPlayLog(500);
    setLogs(lines.map((line) => ({ line, level: "info", timestamp: "" })));
  };

  // Newest official release for the player's build (NVIDIA or AMD).
  const myChannel: "nvidia" | "amd" =
    config?.updateChannel === "amd" || config?.updateChannel === "nvidia"
      ? config.updateChannel
      : hardware?.primaryGpu?.vendor === "amd"
        ? "amd"
        : "nvidia";
  const wantPlus = config?.larpSource === "plus";
  const latestForMe = releases.find(
    (r) => (r.source === "plus") === wantPlus && r.assets.some((a) => a.channel === myChannel)
  );
  // A self-built larp is the player's choice: no "update available" nagging.
  const hasUpdate =
    Boolean(latestForMe) &&
    Boolean(build.version) &&
    build.version !== "local" &&
    !latestForMe!.tagName.toLowerCase().includes(build.version.toLowerCase());
  const announcedRef = useRef("");
  useEffect(() => {
    if (hasUpdate && latestForMe && announcedRef.current !== latestForMe.tagName) {
      announcedRef.current = latestForMe.tagName;
      notify("info", `Nova versão do larp disponível (${latestForMe.tagName}). Veja a aba Atualizações.`);
    }
  }, [hasUpdate, latestForMe, notify]);

  const healthErrors = health?.items.filter((i) => i.status === "error").length ?? 0;

  if (!config || !nativeSettings || !controls) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-5 bg-bg">
        <div className="brand-mark anim-pop flex h-12 w-12 items-center justify-center rounded-2xl text-[20px] font-bold">
          L
        </div>
        <div className="skeleton h-1.5 w-40" />
        <div className="anim-fade font-mono text-[11px] text-dim">LARP Launcher Plus</div>
      </div>
    );
  }

  return (
    <I18nProvider lang={config.uiLanguage} setLang={handleSetLang}>
      <div className="flex h-screen w-screen overflow-hidden bg-bg text-ink">
        <Sidebar
          active={page}
          onSelect={setPage}
          build={build}
          processStatus={processStatus}
          hasUpdate={hasUpdate}
          healthErrors={healthErrors}
        />

        <main ref={mainRef} className="stage flex-1 overflow-y-auto px-7 py-6 lg:px-10 lg:py-9">
          <div key={page} className="page mx-auto max-w-[1160px]">
            {page === "dashboard" && (
              <DashboardPage
                config={config}
                build={build}
                hardware={hardware}
                health={health}
                processStatus={processStatus}
                lastCrash={lastCrash}
                loadingHealth={loadingHealth}
                onUpdateConfig={handleUpdateConfig}
                onLaunch={handleLaunch}
                onStop={handleStop}
                onRefreshHealth={refreshHealthAndBuild}
                onHealthAction={handleHealthAction}
                onApplyRecommended={handleApplyRecommended}
                onZipLogs={handleZipLogs}
                onDismissCrash={() => setLastCrash(null)}
                onNavigate={setPage}
              />
            )}

            {page === "settings" && (
              <SettingsPage
                key={`${config.larpDir}-${nativeSettings.resolution}-${nativeSettings.frameRate}-${nativeSettings.menuDisplayMode}`}
                config={config}
                native={nativeSettings}
                onSaveAll={handleSaveSettingsAll}
                onImportComplete={reloadNativeAndControls}
                onNotify={notify}
              />
            )}

            {page === "controls" && (
              <ControlsPage
                key={`${config.larpDir}-${controls.profile}-${controls.exists}`}
                config={config}
                native={nativeSettings}
                controls={controls}
                onSaveControlsAll={handleSaveControlsAll}
                onNotify={notify}
              />
            )}

            {page === "mods" && (
              <ModsPage
                config={config}
                onUpdateConfig={handleUpdateConfig}
                onNotify={notify}
              />
            )}

            {page === "saves" && <SavesPage onNotify={notify} />}

            {page === "cache" && (
              <CachePage
                config={config}
                processStatus={processStatus}
                onUpdateConfig={handleUpdateConfig}
                onPreloadShaders={() => handleLaunch(true)}
                onNotify={notify}
              />
            )}

            {page === "updater" && (
              <UpdaterPage
                config={config}
                build={build}
                hardware={hardware}
                processStatus={processStatus}
                releases={releases}
                updateProgress={updateProgress}
                checking={checkingReleases}
                onCheckReleases={handleCheckReleases}
                onUpdateConfig={handleUpdateConfig}
                onInstallAsset={handleInstallAsset}
                onInstallNewPort={handleInstallNewPort}
                portsKey={portsKey}
                onPortsChanged={reloadAfterPortChange}
                onError={(m) => notify("error", m)}
                onInfo={(m) => notify("ok", m)}
                launcherUpdate={launcherUpdate}
                onApplyLauncherUpdate={() =>
                  api.applyLauncherUpdate().catch((e) => notify("error", String(e)))
                }
              />
            )}

            {page === "diagnostics" && (
              <DiagnosticsPage
                config={config}
                hardware={hardware}
                processStatus={processStatus}
                logs={logs}
                lastCrash={lastCrash}
                crashed={crashed}
                onUpdateConfig={handleUpdateConfig}
                onClearLogs={() => setLogs([])}
                onReloadDiskLog={handleReloadDiskLog}
                onZipLogs={handleZipLogs}
                onApplyNvProfile={handleApplyNvProfile}
                onHealthAction={handleHealthAction}
                onDismissCrash={() => setLastCrash(null)}
              />
            )}
          </div>
        </main>

        {knownCrash && (
          <KnownCrashModal
            crash={knownCrash}
            onAction={handleHealthAction}
            onClose={() => setKnownCrash(null)}
          />
        )}

        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((x) => x.id !== id))}
        />
      </div>
    </I18nProvider>
  );
}

/** Exit codes that mean a crash: NTSTATUS errors/exceptions (0x80000000 and
 *  up, negative as i32). A stop by the player (taskkill) exits with 1. */
function isCrashExit(st: ProcessStatus): boolean {
  const code = st.lastExitCode;
  return !st.running && code !== null && code !== undefined && (code < 0 || code >= 0x80000000);
}
