import {
  Play,
  Square,
  Flame,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  Cpu,
  Monitor,
  MemoryStick,
  Sparkles,
  Keyboard,
  Gamepad2,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type {
  BuildInfo,
  CrashDiagnosis,
  HardwareInfo,
  HealthReport,
  LauncherConfig,
  PageId,
  ProcessStatus,
} from "../lib/types";
import { PathField, SectionCard, ToggleRow } from "../components/Field";
import { CrashBanner } from "../components/CrashBanner";

export function DashboardPage({
  config,
  build,
  hardware,
  health,
  processStatus,
  lastCrash,
  loadingHealth,
  onUpdateConfig,
  onLaunch,
  onStop,
  onRefreshHealth,
  onHealthAction,
  onApplyRecommended,
  onZipLogs,
  onDismissCrash,
  onNavigate,
}: {
  config: LauncherConfig;
  build: BuildInfo;
  hardware: HardwareInfo | null;
  health: HealthReport | null;
  processStatus: ProcessStatus;
  lastCrash: CrashDiagnosis | null;
  loadingHealth: boolean;
  onUpdateConfig: (next: LauncherConfig) => void;
  onLaunch: (preload: boolean) => void;
  onStop: () => void;
  onRefreshHealth: () => void;
  onHealthAction: (action: string) => void;
  onApplyRecommended: () => void;
  onZipLogs: () => void;
  onDismissCrash: () => void;
  onNavigate: (page: PageId) => void;
}) {
  const { t } = useI18n();

  const pickLarpDir = async () => {
    const dir = await api.pickFolder(t("dash.larpFolder"));
    if (dir) onUpdateConfig({ ...config, larpDir: dir });
  };

  const pickGameDir = async () => {
    const dir = await api.pickFolder(t("dash.gameFolder"));
    if (dir) onUpdateConfig({ ...config, gameDir: dir });
  };

  const primaryGpu = hardware?.primaryGpu;
  const vramGb = primaryGpu && primaryGpu.vramMb > 0 ? (primaryGpu.vramMb / 1024).toFixed(1) : "?";
  const ramGb = hardware ? (hardware.totalRamMb / 1024).toFixed(0) : "?";

  return (
    <div className="space-y-5">
      {/* Hero banner with the primary action dock (Battle.net-style layout). */}
      <div className="hero">
        <div className="flex min-h-[320px] flex-col justify-between p-9">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 font-semibold tracking-[0.08em] text-ink ring-1 ring-white/10 backdrop-blur-sm">LARP</span>
            <span className="text-dim">/</span>
            <span className={build.larpExeExists ? "text-ink-2" : "text-danger-ink"}>
              {build.version || t("dash.noBuild")}
              {build.branch || build.channel ? ` · ${build.branch || build.channel}` : ""}
            </span>
            {build.shaderReplaceCount > 0 && (
              <span className="tabular text-muted-2">· {build.shaderReplaceCount} shaders</span>
            )}
            {hardware?.nvShaderHeapMb != null && primaryGpu?.vendor === "nvidia" && (
              <span className={`tabular ${hardware.nvShaderHeapMb >= 1024 ? "text-muted-2" : "text-warn"}`}>
                · heap {hardware.nvShaderHeapMb} MiB
              </span>
            )}
          </div>

          <div className="max-w-xl">
            <h1 key={`${processStatus.running}-${processStatus.shaderDone}-${health?.readyToLaunch}`} className="anim-fade text-[40px] font-medium leading-[1.05] tracking-[-0.04em] text-ink">
              {processStatus.running
                ? processStatus.shaderDone
                  ? t("dash.shadersReady")
                  : t("dash.shadersCompiling")
                : health?.readyToLaunch
                ? t("dash.idleReady")
                : t("dash.idleBlocked")}
            </h1>
            <p className="tabular mt-3 text-[13px] text-muted">
              {processStatus.running
                ? processStatus.statusLine
                : `${t("dash.totalLaunches")}: ${config.totalLaunches}${
                    config.lastPlayedAt ? ` · ${t("dash.lastPlayed")}: ${config.lastPlayedAt}` : ""
                  }`}
            </p>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            {!processStatus.running ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!health?.readyToLaunch}
                  onClick={() => onLaunch(false)}
                  className="btn-play is-ready flex h-13 min-w-[190px] items-center justify-center gap-2.5 rounded-xl px-9 text-[16px]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {t("dash.launch")}
                </button>
                <button
                  type="button"
                  disabled={!health?.readyToLaunch}
                  onClick={() => onLaunch(true)}
                  title={t("dash.preloadHint")}
                  className="flex h-13 items-center gap-2 rounded-xl bg-white/[0.07] px-5 text-[13px] font-medium text-ink ring-1 ring-white/10 backdrop-blur-sm hover:bg-white/[0.12] disabled:opacity-40"
                >
                  <Flame className="h-4 w-4 text-muted" />
                  {t("dash.preload")}
                </button>
              </div>
            ) : (
              <div className="w-full max-w-md">
                <div className="tabular mb-1.5 flex items-center justify-between text-[12px] text-ink-2">
                  <span>{processStatus.mode === "preloading" ? "Preload" : `PID ${processStatus.pid}`}</span>
                  <span>
                    {processStatus.shaderDone
                      ? "100%"
                      : processStatus.shaderPercent !== null
                      ? `${processStatus.shaderPercent.toFixed(0)}%`
                      : "…"}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                      processStatus.shaderDone ? "bg-ok" : "bar-live bg-accent shadow-[0_0_12px_rgba(255,100,54,0.6)]"
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, processStatus.shaderPercent ?? 8))}%` }}
                  />
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate("diagnostics")}
                    className="h-9 rounded-lg bg-white/[0.07] px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-white/[0.11]"
                  >
                    {t("dash.liveLog")}
                  </button>
                  <button
                    type="button"
                    onClick={onStop}
                    className="flex h-9 items-center gap-2 rounded-lg bg-danger/15 px-3.5 text-[13px] font-medium text-danger-ink transition-colors hover:bg-danger/25"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    {t("dash.stop")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick settings */}
      <section className="panel-card grid grid-cols-1 gap-5 p-5 md:grid-cols-2 xl:grid-cols-[1fr_1.2fr_1.4fr]">
        <div className="space-y-2">
          <span className="text-[12px] font-medium text-muted">{t("dash.consoleProfile")}</span>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-bg p-1 ring-1 ring-white/[0.05]">
            {(["series-x", "series-s"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateConfig({ ...config, consoleProfile: mode })}
                className={`h-8 rounded-md text-[12.5px] font-medium transition-colors ${
                  config.consoleProfile === mode
                    ? "bg-raised-2 text-ink shadow-sm"
                    : "text-muted-2 hover:text-ink"
                }`}
              >
                {mode === "series-x" ? "Series X · 4K" : "Series S · 1080p"}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-[12px] font-medium text-muted">{t("dash.inputPreset")}</span>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-bg p-1 ring-1 ring-white/[0.05]">
            {(
              [
                ["auto", "Auto"],
                ["kbm", "Teclado"],
                ["xbox", "Xbox"],
                ["playstation", "PS5"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateConfig({ ...config, inputPreset: id })}
                className={`h-8 rounded-md text-[12.5px] font-medium transition-colors ${
                  config.inputPreset === id
                    ? "bg-raised-2 text-ink shadow-sm"
                    : "text-muted-2 hover:text-ink"
                }`}
              >
                {id === "kbm" ? t("dash.kbm") : label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 md:col-span-2 xl:col-span-1">
          <ToggleRow
            label={t("dash.skipIntro")}
            checked={config.skipIntroArg}
            onChange={(v) => onUpdateConfig({ ...config, skipIntroArg: v })}
          />
          <ToggleRow
            label={t("dash.lightMode")}
            hint={t("dash.lightModeHint")}
            checked={config.lightModeWhilePlaying}
            onChange={(v) => onUpdateConfig({ ...config, lightModeWhilePlaying: v })}
          />
        </div>
      </section>

      {/* Post-crash diagnosis banner if last run crashed */}
      {lastCrash && (
        <CrashBanner
          crash={lastCrash}
          onAction={onHealthAction}
          onZipLogs={onZipLogs}
          onDismiss={onDismissCrash}
        />
      )}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Health Check + Paths */}
        <div className="space-y-5 xl:col-span-7">
          <SectionCard
            title={t("dash.paths")}
            subtitle="Sincronizado automaticamente com game-dir.txt e options.ini"
          >
            <div className="space-y-3">
              <PathField
                label={t("dash.larpFolder")}
                value={config.larpDir}
                placeholder="D:\...\Larp"
                browseLabel={t("common.browse")}
                onChange={(val) => onUpdateConfig({ ...config, larpDir: val })}
                onPick={pickLarpDir}
                onOpen={() => api.openPath(config.larpDir, false)}
              />
              <PathField
                label={t("dash.gameFolder")}
                value={config.gameDir}
                placeholder="Selecione a pasta contendo game_scarlett_master.exe"
                browseLabel={t("common.browse")}
                onChange={(val) => onUpdateConfig({ ...config, gameDir: val })}
                onPick={pickGameDir}
                onOpen={() => api.openPath(config.gameDir, false)}
              />
            </div>
          </SectionCard>

          <SectionCard
            title={t("dash.healthTitle")}
            action={
              <button
                type="button"
                onClick={onRefreshHealth}
                disabled={loadingHealth}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-raised px-2.5 py-1.5 text-xs font-medium text-ink-2 transition hover:bg-raised-2"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingHealth ? "animate-spin" : ""}`} />
                {t("common.refresh")}
              </button>
            }
          >
            <div className="space-y-2">
              {!health ? (
                <div className="py-4 text-center text-xs text-muted-2">{t("common.loading")}</div>
              ) : (
                health.items.map((item) => {
                  const Icon =
                    item.status === "ok"
                      ? CheckCircle2
                      : item.status === "error"
                      ? XCircle
                      : item.status === "warn"
                      ? AlertTriangle
                      : Info;
                  const iconColor =
                    item.status === "ok"
                      ? "text-ok"
                      : item.status === "error"
                      ? "text-danger"
                      : item.status === "warn"
                      ? "text-warn"
                      : "text-slate-400";
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.05] bg-surface/80 px-3.5 py-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink">
                            {t(item.titleKey)}
                          </div>
                          <div className="mt-0.5 break-words text-[11.5px] text-muted">
                            {item.detail}
                          </div>
                        </div>
                      </div>
                      {item.action && (
                        <button
                          type="button"
                          onClick={() => onHealthAction(item.action!)}
                          className="shrink-0 rounded-md border border-white/[0.12] bg-raised px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-accent/50 hover:bg-raised-2"
                        >
                          {t("common.apply")}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </SectionCard>
        </div>

        {/* Right: Hardware Telemetry + Quick GPU Preset + In-Game Hotkeys */}
        <div className="space-y-5 xl:col-span-5">
          <SectionCard
            title={t("dash.hardwareTitle")}
            action={
              health && (
                <button
                  type="button"
                  onClick={onApplyRecommended}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ok/35 bg-ok/10 px-2.5 py-1.5 text-[11px] font-semibold text-ok transition hover:bg-ok/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("dash.applyRecommended")}
                </button>
              )
            }
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 rounded-lg border border-white/[0.05] bg-surface/80 p-3">
                <Monitor className="h-4 w-4 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-muted-2">GPU Principal</div>
                  <div className="truncate font-mono text-xs font-semibold text-ink">
                    {primaryGpu ? primaryGpu.name : "Detectando..."}
                  </div>
                  {primaryGpu && (
                    <div className="mt-0.5 font-mono text-[11px] text-muted">
                      {vramGb} GB VRAM · Driver {primaryGpu.driverVersion || "—"}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-surface/80 p-3">
                  <Cpu className="h-4 w-4 shrink-0 text-ok" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted-2">CPU</div>
                    <div className="truncate font-mono text-xs font-semibold text-ink">
                      {hardware ? `${hardware.logicalCores} threads` : "—"}
                    </div>
                    <div className="truncate text-[10.5px] text-muted-2">
                      {hardware?.cpuName ?? ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-surface/80 p-3">
                  <MemoryStick className="h-4 w-4 shrink-0 text-warn" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted-2">RAM / Pagefile</div>
                    <div className="font-mono text-xs font-semibold text-ink">
                      {ramGb} GB RAM
                    </div>
                    <div className="font-mono text-[10.5px] text-muted-2">
                      Swap: {hardware ? `${(hardware.pagefileTotalMb / 1024).toFixed(0)} GB` : "—"}
                    </div>
                  </div>
                </div>
              </div>

              {health && (
                <div className="rounded-lg border border-white/[0.06] bg-surface px-3 py-2 font-mono text-[11px] text-muted">
                  Recomendação detectada:{" "}
                  <span className="text-ink">{health.recommendedConsole}</span>
                  {" · "}stream_budget:{" "}
                  <span className="text-ok">
                    {health.recommendedStreamBudget ? `${health.recommendedStreamBudget} MB` : "default"}
                  </span>
                  {primaryGpu?.vendor === "nvidia" && (
                    <>
                      {" · "}heap: <span className="text-warn">{health.recommendedNvHeap} MiB</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard title={t("dash.quickShortcuts")}>
            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              {[
                ["F10", "Menu Settings LARP"],
                ["F9", "Painel Performance"],
                ["F7", "Primeira Pessoa"],
                ["Alt + Enter", "Tela Cheia Borderless"],
                ["Clique Esq.", "Capturar Mouse"],
                ["Enter / Start", "Sair da tela cinza IIS"],
              ].map(([key, desc]) => (
                <div
                  key={key}
                  className="flex flex-col gap-0.5 rounded-lg border border-white/[0.05] bg-surface/80 px-3 py-2"
                >
                  <span className="font-semibold text-accent">{key}</span>
                  <span className="font-sans text-[11px] text-muted">{desc}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => onNavigate("controls")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-raised py-2 text-xs font-medium text-ink-2 transition hover:bg-raised-2"
              >
                <Keyboard className="h-3.5 w-3.5 text-ok" />
                Editar controls.ini
              </button>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-raised py-2 text-xs font-medium text-ink-2 transition hover:bg-raised-2"
              >
                <Gamepad2 className="h-3.5 w-3.5 text-warn" />
                Ajustes de Vídeo
              </button>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
