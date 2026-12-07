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
import { PathField, SectionCard, StatusPill, ToggleRow } from "../components/Field";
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
      {/* SIGNATURE ELEMENT: Telemetry Launch Cockpit Dock */}
      <div className="cockpit-hero relative overflow-hidden rounded-2xl border border-white/[0.09] p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={build.larpExeExists ? "ok" : "error"}>
                {build.version || "NO BUILD"} · {build.branch || build.channel || "—"}
              </StatusPill>
              {build.shaderReplaceCount > 0 && (
                <StatusPill tone="neutral">{build.shaderReplaceCount} .dxil</StatusPill>
              )}
              {hardware?.nvShaderHeapMb != null && primaryGpu?.vendor === "nvidia" && (
                <StatusPill tone={hardware.nvShaderHeapMb >= 1024 ? "ok" : "warn"}>
                  Heap {hardware.nvShaderHeapMb} MiB
                </StatusPill>
              )}
            </div>

            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F0F8]">
                {processStatus.running
                  ? processStatus.shaderDone
                    ? t("dash.shadersReady")
                    : t("dash.shadersCompiling")
                  : health?.readyToLaunch
                  ? t("dash.idleReady")
                  : t("dash.idleBlocked")}
              </h1>
              <p className="mt-1 text-xs text-[#A893BF]">
                {processStatus.running
                  ? processStatus.statusLine
                  : `${t("dash.totalLaunches")}: ${config.totalLaunches}${
                      config.lastPlayedAt ? ` · ${t("dash.lastPlayed")}: ${config.lastPlayedAt}` : ""
                    }`}
              </p>
            </div>

            {/* Live shader progress bar when running */}
            {processStatus.running && (
              <div className="max-w-lg pt-1">
                <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-[#D1C0E4]">
                  <span>
                    {processStatus.mode === "preloading"
                      ? "LARP_PRELOAD=1"
                      : `PID ${processStatus.pid}`}
                  </span>
                  <span>
                    {processStatus.shaderDone
                      ? "100%"
                      : processStatus.shaderPercent !== null
                      ? `${processStatus.shaderPercent.toFixed(0)}%`
                      : "..."}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      processStatus.shaderDone ? "bg-[#29E0D2]" : "bg-[#FF4F8B]"
                    }`}
                    style={{
                      width: `${Math.max(4, Math.min(100, processStatus.shaderPercent ?? 8))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Launch & Preload CTA cluster */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!processStatus.running ? (
              <>
                <button
                  type="button"
                  disabled={!health?.readyToLaunch}
                  onClick={() => onLaunch(false)}
                  className="launch-cta flex h-12 items-center gap-2.5 rounded-xl px-7 font-display text-[15px] font-bold tracking-wide text-white transition"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {t("dash.launch")}
                </button>
                <button
                  type="button"
                  disabled={!health?.readyToLaunch}
                  onClick={() => onLaunch(true)}
                  title="Executa com LARP_PRELOAD=1: compila pipelines pendentes e fecha automaticamente."
                  className="flex h-12 items-center gap-2 rounded-xl border border-white/[0.12] bg-[#201230]/90 px-4 text-xs font-semibold text-[#E5D9F3] transition hover:border-white/[0.22] hover:bg-[#2B193F] disabled:opacity-40"
                >
                  <Flame className="h-4 w-4 text-[#FFB347]" />
                  {t("dash.preload")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate("diagnostics")}
                  className="flex h-12 items-center gap-2 rounded-xl border border-white/[0.12] bg-[#201230] px-4 text-xs font-semibold text-[#F4F0F8] transition hover:bg-[#2B193F]"
                >
                  Ver Log ao Vivo
                </button>
                <button
                  type="button"
                  onClick={onStop}
                  className="flex h-12 items-center gap-2 rounded-xl border border-[#FF4D5E]/45 bg-[#FF4D5E]/20 px-5 text-xs font-semibold text-[#FF8FA8] transition hover:bg-[#FF4D5E]/30"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  {t("dash.stop")}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Quick profile selectors strip inside cockpit */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/[0.07] pt-4 md:grid-cols-3">
          {/* Console profile */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium tracking-wide text-[#9883B0] uppercase">
              {t("dash.consoleProfile")}
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0F0916]/70 p-1">
              {(["series-x", "series-s"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, consoleProfile: mode })}
                  className={`rounded-md py-1.5 font-mono text-xs font-semibold transition ${
                    config.consoleProfile === mode
                      ? "bg-[#2A1B3C] text-[#F4F0F8] shadow ring-1 ring-[#FF4F8B]/40"
                      : "text-[#8872A2] hover:text-[#D5C7E5]"
                  }`}
                >
                  {mode === "series-x" ? "Series X (4K)" : "Series S (1080p)"}
                </button>
              ))}
            </div>
          </div>

          {/* Input preset */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium tracking-wide text-[#9883B0] uppercase">
              {t("dash.inputPreset")}
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0F0916]/70 p-1">
              {(
                [
                  ["auto", "Auto"],
                  ["kbm", "KB+M"],
                  ["xbox", "Xbox"],
                  ["playstation", "PS5"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, inputPreset: id })}
                  className={`rounded-md py-1.5 font-mono text-[11px] font-semibold transition ${
                    config.inputPreset === id
                      ? "bg-[#2A1B3C] text-[#F4F0F8] shadow ring-1 ring-[#29E0D2]/40"
                      : "text-[#8872A2] hover:text-[#D5C7E5]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Skip Intro quick toggle */}
          <div className="flex items-end">
            <div className="w-full">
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
          </div>
        </div>
      </div>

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
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#241634] px-2.5 py-1.5 text-xs font-medium text-[#D8CBE7] transition hover:bg-[#301E44]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingHealth ? "animate-spin" : ""}`} />
                {t("common.refresh")}
              </button>
            }
          >
            <div className="space-y-2">
              {!health ? (
                <div className="py-4 text-center text-xs text-[#8A74A4]">{t("common.loading")}</div>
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
                      ? "text-[#29E0D2]"
                      : item.status === "error"
                      ? "text-[#FF4D5E]"
                      : item.status === "warn"
                      ? "text-[#FFB347]"
                      : "text-sky-400";
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.05] bg-[#160D20]/80 px-3.5 py-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#E8EDF7]">
                            {t(item.titleKey)}
                          </div>
                          <div className="mt-0.5 break-words text-[11.5px] text-[#9883B0]">
                            {item.detail}
                          </div>
                        </div>
                      </div>
                      {item.action && (
                        <button
                          type="button"
                          onClick={() => onHealthAction(item.action!)}
                          className="shrink-0 rounded-md border border-white/[0.12] bg-[#251637] px-2.5 py-1 text-[11px] font-semibold text-[#F4F0F8] transition hover:border-[#FF4F8B]/50 hover:bg-[#311E47]"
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#29E0D2]/35 bg-[#29E0D2]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#29E0D2] transition hover:bg-[#29E0D2]/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("dash.applyRecommended")}
                </button>
              )
            }
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 rounded-lg border border-white/[0.05] bg-[#160D20]/80 p-3">
                <Monitor className="h-4 w-4 shrink-0 text-[#FF4F8B]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-[#8D76A7]">GPU Principal</div>
                  <div className="truncate font-mono text-xs font-semibold text-[#F4F0F8]">
                    {primaryGpu ? primaryGpu.name : "Detectando..."}
                  </div>
                  {primaryGpu && (
                    <div className="mt-0.5 font-mono text-[11px] text-[#9883B0]">
                      {vramGb} GB VRAM · Driver {primaryGpu.driverVersion || "—"}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-[#160D20]/80 p-3">
                  <Cpu className="h-4 w-4 shrink-0 text-[#29E0D2]" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#8D76A7]">CPU</div>
                    <div className="truncate font-mono text-xs font-semibold text-[#F4F0F8]">
                      {hardware ? `${hardware.logicalCores} threads` : "—"}
                    </div>
                    <div className="truncate text-[10.5px] text-[#8A74A4]">
                      {hardware?.cpuName ?? ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-[#160D20]/80 p-3">
                  <MemoryStick className="h-4 w-4 shrink-0 text-[#FFB347]" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#8D76A7]">RAM / Pagefile</div>
                    <div className="font-mono text-xs font-semibold text-[#F4F0F8]">
                      {ramGb} GB RAM
                    </div>
                    <div className="font-mono text-[10.5px] text-[#8A74A4]">
                      Swap: {hardware ? `${(hardware.pagefileTotalMb / 1024).toFixed(0)} GB` : "—"}
                    </div>
                  </div>
                </div>
              </div>

              {health && (
                <div className="rounded-lg border border-white/[0.06] bg-[#180D25] px-3 py-2 font-mono text-[11px] text-[#A894BF]">
                  Recomendação detectada:{" "}
                  <span className="text-[#F4F0F8]">{health.recommendedConsole}</span>
                  {" · "}stream_budget:{" "}
                  <span className="text-[#29E0D2]">
                    {health.recommendedStreamBudget ? `${health.recommendedStreamBudget} MB` : "default"}
                  </span>
                  {primaryGpu?.vendor === "nvidia" && (
                    <>
                      {" · "}heap: <span className="text-[#FFB347]">{health.recommendedNvHeap} MiB</span>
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
                  className="flex flex-col gap-0.5 rounded-lg border border-white/[0.05] bg-[#160D20]/80 px-3 py-2"
                >
                  <span className="font-semibold text-[#FF4F8B]">{key}</span>
                  <span className="font-sans text-[11px] text-[#9883B0]">{desc}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => onNavigate("controls")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#211330] py-2 text-xs font-medium text-[#D8CBE7] transition hover:bg-[#2C1B40]"
              >
                <Keyboard className="h-3.5 w-3.5 text-[#29E0D2]" />
                Editar controls.ini
              </button>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#211330] py-2 text-xs font-medium text-[#D8CBE7] transition hover:bg-[#2C1B40]"
              >
                <Gamepad2 className="h-3.5 w-3.5 text-[#FFB347]" />
                Ajustes de Vídeo
              </button>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
