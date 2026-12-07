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
        <div className="flex min-h-[300px] flex-col justify-between p-8">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="font-semibold tracking-[0.02em] text-[#EDEDEF]">LARP</span>
            <span className="text-[#62626C]">/</span>
            <span className={build.larpExeExists ? "text-[#C4C4CC]" : "text-[#F07A7D]"}>
              {build.version || t("dash.noBuild")}
              {build.branch || build.channel ? ` · ${build.branch || build.channel}` : ""}
            </span>
            {build.shaderReplaceCount > 0 && (
              <span className="tabular text-[#84848E]">· {build.shaderReplaceCount} shaders</span>
            )}
            {hardware?.nvShaderHeapMb != null && primaryGpu?.vendor === "nvidia" && (
              <span className={`tabular ${hardware.nvShaderHeapMb >= 1024 ? "text-[#84848E]" : "text-[#E5A93D]"}`}>
                · heap {hardware.nvShaderHeapMb} MiB
              </span>
            )}
          </div>

          <div className="max-w-xl">
            <h1 className="text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] text-[#EDEDEF]">
              {processStatus.running
                ? processStatus.shaderDone
                  ? t("dash.shadersReady")
                  : t("dash.shadersCompiling")
                : health?.readyToLaunch
                ? t("dash.idleReady")
                : t("dash.idleBlocked")}
            </h1>
            <p className="tabular mt-2 text-[13px] text-[#9A9AA4]">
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
                  className="btn-play flex h-12 min-w-[176px] items-center justify-center gap-2.5 rounded-lg px-8 text-[15px]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {t("dash.launch")}
                </button>
                <button
                  type="button"
                  disabled={!health?.readyToLaunch}
                  onClick={() => onLaunch(true)}
                  title={t("dash.preloadHint")}
                  className="flex h-12 items-center gap-2 rounded-lg bg-white/[0.07] px-4 text-[13px] font-medium text-[#EDEDEF] transition-colors hover:bg-white/[0.11] disabled:opacity-40"
                >
                  <Flame className="h-4 w-4 text-[#9A9AA4]" />
                  {t("dash.preload")}
                </button>
              </div>
            ) : (
              <div className="w-full max-w-md">
                <div className="tabular mb-1.5 flex items-center justify-between text-[12px] text-[#C4C4CC]">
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
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      processStatus.shaderDone ? "bg-[#46C28E]" : "bg-[#FF6436]"
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, processStatus.shaderPercent ?? 8))}%` }}
                  />
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate("diagnostics")}
                    className="h-9 rounded-lg bg-white/[0.07] px-3.5 text-[13px] font-medium text-[#EDEDEF] transition-colors hover:bg-white/[0.11]"
                  >
                    {t("dash.liveLog")}
                  </button>
                  <button
                    type="button"
                    onClick={onStop}
                    className="flex h-9 items-center gap-2 rounded-lg bg-[#E5484D]/15 px-3.5 text-[13px] font-medium text-[#F07A7D] transition-colors hover:bg-[#E5484D]/25"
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
          <span className="text-[12px] font-medium text-[#9A9AA4]">{t("dash.consoleProfile")}</span>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0E0E10] p-1 ring-1 ring-white/[0.05]">
            {(["series-x", "series-s"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateConfig({ ...config, consoleProfile: mode })}
                className={`h-8 rounded-md text-[12.5px] font-medium transition-colors ${
                  config.consoleProfile === mode
                    ? "bg-[#26262A] text-[#EDEDEF] shadow-sm"
                    : "text-[#84848E] hover:text-[#EDEDEF]"
                }`}
              >
                {mode === "series-x" ? "Series X · 4K" : "Series S · 1080p"}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-[12px] font-medium text-[#9A9AA4]">{t("dash.inputPreset")}</span>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0E0E10] p-1 ring-1 ring-white/[0.05]">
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
                    ? "bg-[#26262A] text-[#EDEDEF] shadow-sm"
                    : "text-[#84848E] hover:text-[#EDEDEF]"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#1C1C1F] px-2.5 py-1.5 text-xs font-medium text-[#C4C4CC] transition hover:bg-[#26262A]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingHealth ? "animate-spin" : ""}`} />
                {t("common.refresh")}
              </button>
            }
          >
            <div className="space-y-2">
              {!health ? (
                <div className="py-4 text-center text-xs text-[#84848E]">{t("common.loading")}</div>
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
                      ? "text-[#46C28E]"
                      : item.status === "error"
                      ? "text-[#E5484D]"
                      : item.status === "warn"
                      ? "text-[#E5A93D]"
                      : "text-slate-400";
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.05] bg-[#161618]/80 px-3.5 py-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#EDEDEF]">
                            {t(item.titleKey)}
                          </div>
                          <div className="mt-0.5 break-words text-[11.5px] text-[#9A9AA4]">
                            {item.detail}
                          </div>
                        </div>
                      </div>
                      {item.action && (
                        <button
                          type="button"
                          onClick={() => onHealthAction(item.action!)}
                          className="shrink-0 rounded-md border border-white/[0.12] bg-[#1C1C1F] px-2.5 py-1 text-[11px] font-semibold text-[#EDEDEF] transition hover:border-[#FF6436]/50 hover:bg-[#26262A]"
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#46C28E]/35 bg-[#46C28E]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#46C28E] transition hover:bg-[#46C28E]/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("dash.applyRecommended")}
                </button>
              )
            }
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 rounded-lg border border-white/[0.05] bg-[#161618]/80 p-3">
                <Monitor className="h-4 w-4 shrink-0 text-[#FF6436]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-[#84848E]">GPU Principal</div>
                  <div className="truncate font-mono text-xs font-semibold text-[#EDEDEF]">
                    {primaryGpu ? primaryGpu.name : "Detectando..."}
                  </div>
                  {primaryGpu && (
                    <div className="mt-0.5 font-mono text-[11px] text-[#9A9AA4]">
                      {vramGb} GB VRAM · Driver {primaryGpu.driverVersion || "—"}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-[#161618]/80 p-3">
                  <Cpu className="h-4 w-4 shrink-0 text-[#46C28E]" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#84848E]">CPU</div>
                    <div className="truncate font-mono text-xs font-semibold text-[#EDEDEF]">
                      {hardware ? `${hardware.logicalCores} threads` : "—"}
                    </div>
                    <div className="truncate text-[10.5px] text-[#84848E]">
                      {hardware?.cpuName ?? ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-[#161618]/80 p-3">
                  <MemoryStick className="h-4 w-4 shrink-0 text-[#E5A93D]" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#84848E]">RAM / Pagefile</div>
                    <div className="font-mono text-xs font-semibold text-[#EDEDEF]">
                      {ramGb} GB RAM
                    </div>
                    <div className="font-mono text-[10.5px] text-[#84848E]">
                      Swap: {hardware ? `${(hardware.pagefileTotalMb / 1024).toFixed(0)} GB` : "—"}
                    </div>
                  </div>
                </div>
              </div>

              {health && (
                <div className="rounded-lg border border-white/[0.06] bg-[#161618] px-3 py-2 font-mono text-[11px] text-[#9A9AA4]">
                  Recomendação detectada:{" "}
                  <span className="text-[#EDEDEF]">{health.recommendedConsole}</span>
                  {" · "}stream_budget:{" "}
                  <span className="text-[#46C28E]">
                    {health.recommendedStreamBudget ? `${health.recommendedStreamBudget} MB` : "default"}
                  </span>
                  {primaryGpu?.vendor === "nvidia" && (
                    <>
                      {" · "}heap: <span className="text-[#E5A93D]">{health.recommendedNvHeap} MiB</span>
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
                  className="flex flex-col gap-0.5 rounded-lg border border-white/[0.05] bg-[#161618]/80 px-3 py-2"
                >
                  <span className="font-semibold text-[#FF6436]">{key}</span>
                  <span className="font-sans text-[11px] text-[#9A9AA4]">{desc}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => onNavigate("controls")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1C1C1F] py-2 text-xs font-medium text-[#C4C4CC] transition hover:bg-[#26262A]"
              >
                <Keyboard className="h-3.5 w-3.5 text-[#46C28E]" />
                Editar controls.ini
              </button>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1C1C1F] py-2 text-xs font-medium text-[#C4C4CC] transition hover:bg-[#26262A]"
              >
                <Gamepad2 className="h-3.5 w-3.5 text-[#E5A93D]" />
                Ajustes de Vídeo
              </button>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
