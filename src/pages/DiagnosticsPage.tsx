import { useEffect, useMemo, useRef, useState } from "react";
import {
  FileArchive,
  RefreshCw,
  ShieldAlert,
  Trash2,
  FolderOpen,
  Search,
  Wrench,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type {
  CrashDiagnosis,
  HardwareInfo,
  LauncherConfig,
  LogLineEvent,
  ProcessStatus,
} from "../lib/types";
import { SectionCard, StatusPill, TextField, ToggleRow } from "../components/Field";
import { CrashBanner } from "../components/CrashBanner";
import { ReportCard } from "../components/ReportCard";

export function DiagnosticsPage({
  config,
  hardware,
  processStatus,
  logs,
  lastCrash,
  onUpdateConfig,
  onClearLogs,
  onReloadDiskLog,
  onZipLogs,
  onApplyNvProfile,
  onHealthAction,
  onDismissCrash,
}: {
  config: LauncherConfig;
  hardware: HardwareInfo | null;
  processStatus: ProcessStatus;
  logs: LogLineEvent[];
  lastCrash: CrashDiagnosis | null;
  onUpdateConfig: (next: LauncherConfig) => void;
  onClearLogs: () => void;
  onReloadDiskLog: () => void;
  onZipLogs: () => void;
  onApplyNvProfile: (mb: number | null, remove: boolean) => void;
  onHealthAction: (action: string) => void;
  onDismissCrash: () => void;
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | "warn" | "error">("all");
  const [autoScroll, setAutoScroll] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter === "error" && l.level !== "error") return false;
      if (levelFilter === "warn" && l.level !== "warn" && l.level !== "error") return false;
      if (q && !l.line.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, filter, levelFilter]);

  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: "instant" });
    }
  }, [filtered.length, autoScroll]);

  const setBisect = <K extends keyof LauncherConfig["bisectOptions"]>(
    key: K,
    val: LauncherConfig["bisectOptions"][K]
  ) => {
    onUpdateConfig({
      ...config,
      bisectOptions: { ...config.bisectOptions, [key]: val },
    });
  };

  const resetBisect = () => {
    onUpdateConfig({
      ...config,
      bisectOptions: {
        d3d12Dred: false,
        d3d12Debug: false,
        disableAgility: false,
        disableByteViews: false,
        disableShaderReplace: false,
        disablePipelineBlobs: false,
        stacksAtKill: false,
        disableWatchdog: false,
        leaveOutHashes: "",
        unimplementedZero: false,
      },
    });
  };

  const isNvidia = hardware?.primaryGpu?.vendor === "nvidia";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F1F3F7]">{t("diag.title")}</h2>
          <p className="text-xs text-[#8B95A8]">{t("diag.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onZipLogs}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F06449] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#FF765B]"
          >
            <FileArchive className="h-3.5 w-3.5" />
            {t("diag.zipLogs")}
          </button>
          {config.larpDir && (
            <button
              type="button"
              onClick={() => api.openPath(`${config.larpDir}\\logs`, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#171E2C] px-3 py-2 text-xs font-medium text-[#CFD6E3] hover:bg-[#202A3C]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              logs\
            </button>
          )}
        </div>
      </div>

      <ReportCard />

      {lastCrash && (
        <CrashBanner
          crash={lastCrash}
          onAction={onHealthAction}
          onZipLogs={onZipLogs}
          onDismiss={onDismissCrash}
        />
      )}

      {/* Live play.log console */}
      <SectionCard
        title={`play.log ${processStatus.running ? "(Ao vivo)" : ""}`}
        subtitle={processStatus.logPath || `${config.larpDir}\\logs\\play.log`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#6D778B]" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filtrar log..."
                className="field-control h-8 w-44 pr-2.5 pl-8 text-xs"
              />
            </div>
            <div className="flex rounded-lg bg-[#0B0E14] p-0.5 text-[11px]">
              {(["all", "warn", "error"] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevelFilter(lv)}
                  className={`rounded-md px-2 py-1 font-mono uppercase ${
                    levelFilter === lv
                      ? "bg-[#1C2434] text-white"
                      : "text-[#788398] hover:text-[#CFD6E3]"
                  }`}
                >
                  {lv}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onReloadDiskLog}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.1] bg-[#182030] px-2.5 text-xs text-[#CFD6E3] hover:bg-[#212B3F]"
              title={t("diag.loadDiskLog")}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.1] bg-[#182030] px-2.5 text-xs text-[#CFD6E3] hover:bg-[#212B3F]"
              title={t("diag.clearView")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        }
      >
        <div className="h-72 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#080B10] p-3 font-mono text-[11.5px] leading-relaxed">
          {filtered.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[#5A6478]">
              Sem linhas de log. Inicie o jogo ou clique em recarregar play.log do disco.
            </div>
          ) : (
            filtered.map((item, i) => {
              const cls =
                item.level === "error"
                  ? "text-[#FF7A85]"
                  : item.level === "warn"
                  ? "text-[#F4B942]"
                  : "text-[#B8C2D4]";
              return (
                <div key={i} className={`whitespace-pre-wrap break-all ${cls}`}>
                  {item.timestamp && (
                    <span className="mr-2 text-[#4F596C]">[{item.timestamp}]</span>
                  )}
                  {item.line}
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#7D879B]">
          <span>{filtered.length} linhas exibidas</span>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-[#F06449]"
            />
            Auto-scroll
          </label>
        </div>
      </SectionCard>

      {/* NVIDIA Shader Heap Tool + Crash Bisect Switches */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <SectionCard
          title={t("diag.nvProfileTitle")}
          subtitle="Previne crash 0x887A0005 (Device Removed) sem precisar do NVIDIA Profile Inspector."
          className="lg:col-span-5"
        >
          <div className="space-y-3">
            <div className="rounded-lg border border-white/[0.06] bg-[#0F141E] p-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#8B95A8]">Status atual:</span>
                {!isNvidia ? (
                  <StatusPill tone="neutral">GPU não-NVIDIA</StatusPill>
                ) : hardware?.nvShaderHeapMb != null ? (
                  <StatusPill tone={hardware.nvShaderHeapMb >= 1024 ? "ok" : "warn"}>
                    {hardware.nvShaderHeapMb} MiB
                  </StatusPill>
                ) : (
                  <StatusPill tone="warn">Padrão (512 MiB)</StatusPill>
                )}
              </div>
              {hardware?.nvProfileRaw && (
                <p className="mt-2 break-words text-[11px] text-[#7F8A9E]">
                  {hardware.nvProfileRaw}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onApplyNvProfile(1024, false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#182030] py-2 text-xs font-semibold text-[#F1F3F7] transition hover:border-[#2EC4B6]/50 hover:bg-[#1E293D]"
              >
                <Wrench className="h-3.5 w-3.5 text-[#2EC4B6]" />
                1024 MiB (8–10 GB)
              </button>
              <button
                type="button"
                onClick={() => onApplyNvProfile(2048, false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#182030] py-2 text-xs font-semibold text-[#F1F3F7] transition hover:border-[#F06449]/50 hover:bg-[#1E293D]"
              >
                <Wrench className="h-3.5 w-3.5 text-[#F06449]" />
                2048 MiB (12 GB+)
              </button>
            </div>
            <button
              type="button"
              onClick={() => onApplyNvProfile(null, true)}
              className="w-full rounded-lg border border-white/[0.08] bg-transparent py-1.5 text-xs text-[#8B95A8] transition hover:border-[#E84855]/40 hover:text-[#FF8B94]"
            >
              Remover perfil "Larp (shader heap)" (Admin)
            </button>
          </div>
        </SectionCard>

        <SectionCard
          title={t("diag.bisectTitle")}
          subtitle="Switches oficiais para diagnosticar Device Removed (0x887A0005), hangs e shaders problemáticos."
          className="lg:col-span-7"
          action={
            <button
              type="button"
              onClick={resetBisect}
              className="rounded-lg border border-white/[0.1] bg-[#171E2C] px-2.5 py-1 text-xs text-[#9BA5B8] hover:text-white"
            >
              {t("common.reset")}
            </button>
          }
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ToggleRow
              label="D3D12 DRED Breadcrumbs"
              badge="LARP_D3D12_DRED=1"
              hint="Registra o comando exato e endereço de falha em Device Removed."
              checked={config.bisectOptions.d3d12Dred}
              onChange={(v) => setBisect("d3d12Dred", v)}
            />
            <ToggleRow
              label="D3D12 Debug Layer"
              badge="LARP_D3D12_DEBUG=1"
              hint="Requer Graphics Tools do Windows (alto impacto de FPS)."
              checked={config.bisectOptions.d3d12Debug}
              onChange={(v) => setBisect("d3d12Debug", v)}
            />
            <ToggleRow
              label="Desativar Agility SDK"
              badge="LARP_AGILITY=0"
              hint="Usa D3D12 do Windows em vez de bin\\D3D12\\D3D12Core.dll."
              checked={config.bisectOptions.disableAgility}
              onChange={(v) => setBisect("disableAgility", v)}
            />
            <ToggleRow
              label="Desativar Byte Views"
              badge="LARP_BYTE_VIEWS=0"
              hint="Fallback para views por elemento (bisect de 0x887A0005)."
              checked={config.bisectOptions.disableByteViews}
              onChange={(v) => setBisect("disableByteViews", v)}
            />
            <ToggleRow
              label="Desativar Shader Replace"
              badge="LARP_SHADER_REPLACE=0"
              hint="Ignora bin\\shader-replace\\ e usa apenas shaders traduzidos."
              checked={config.bisectOptions.disableShaderReplace}
              onChange={(v) => setBisect("disableShaderReplace", v)}
            />
            <ToggleRow
              label="Desativar Blobs em Disco"
              badge="LARP_PIPELINE_BLOBS=0"
              hint="Recompila PSOs na memória sem ler blobs-* em disco."
              checked={config.bisectOptions.disablePipelineBlobs}
              onChange={(v) => setBisect("disablePipelineBlobs", v)}
            />
            <ToggleRow
              label="Stacks no Watchdog Kill"
              badge="LARP_STACKS_AT_KILL=1"
              hint="Imprime stack de todas as threads se travar por 30s."
              checked={config.bisectOptions.stacksAtKill}
              onChange={(v) => setBisect("stacksAtKill", v)}
            />
            <ToggleRow
              label="Desativar Watchdog 30s"
              badge="LARP_TITLE_WATCHDOG=0"
              hint="Impede encerramento após 30s de compilação pesada."
              checked={config.bisectOptions.disableWatchdog}
              onChange={(v) => setBisect("disableWatchdog", v)}
            />
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label="Ignorar hashes de shaders"
              badge="LARP_LEAVE_OUT"
              mono
              placeholder="ex: cad3ecfdcdcf2a7d,191ecaed66eea3b1"
              value={config.bisectOptions.leaveOutHashes}
              onChange={(v) => setBisect("leaveOutHashes", v)}
            />
            <div className="flex items-end">
              <div className="w-full">
                <ToggleRow
                  label="Imports não implementados = 0"
                  badge="--unimplemented zero"
                  checked={config.bisectOptions.unimplementedZero}
                  onChange={(v) => setBisect("unimplementedZero", v)}
                />
              </div>
            </div>
          </div>

          {(config.bisectOptions.disableAgility ||
            config.bisectOptions.disableShaderReplace ||
            config.bisectOptions.d3d12Debug) && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#F4B942]/30 bg-[#F4B942]/10 px-3 py-2 text-xs text-[#F4B942]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Modo bisect ativo — lembre de restaurar após concluir o diagnóstico.
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
