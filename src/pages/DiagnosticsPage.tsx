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
  crashed,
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
  crashed: boolean;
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
      // Scroll only the log box: scrollIntoView would also scroll the page.
      const box = bottomRef.current?.parentElement;
      if (box) box.scrollTop = box.scrollHeight;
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
          <h2 className="page-title">{t("diag.title")}</h2>
          <p className="mt-1 text-[13px] text-[#84848E]">{t("diag.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onZipLogs}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-3.5 py-2 text-xs font-semibold text-[#1A0D07] transition hover:bg-[#FF7A52]"
          >
            <FileArchive className="h-3.5 w-3.5" />
            {t("diag.zipLogs")}
          </button>
          {config.larpDir && (
            <button
              type="button"
              onClick={() => api.openPath(`${config.larpDir}\\logs`, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-3 py-2 text-xs font-medium text-[#C4C4CC] hover:bg-[#26262A]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              logs\
            </button>
          )}
        </div>
      </div>

      {/* After a crash the report comes first: it is what we ask the player to do. */}
      {crashed && <ReportCard crashed />}

      {lastCrash && (
        <CrashBanner
          crash={lastCrash}
          onAction={onHealthAction}
          onZipLogs={onZipLogs}
          onDismiss={onDismissCrash}
        />
      )}

      {!crashed && <ReportCard />}

      {/* Live play.log console */}
      <SectionCard
        title={`play.log ${processStatus.running ? "(Ao vivo)" : ""}`}
        subtitle={processStatus.logPath || `${config.larpDir}\\logs\\play.log`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#62626C]" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filtrar log..."
                className="field-control h-8 w-44 pr-2.5 pl-8 text-xs"
              />
            </div>
            <div className="flex rounded-lg bg-[#0E0E10] p-0.5 text-[11px]">
              {(["all", "warn", "error"] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevelFilter(lv)}
                  className={`rounded-md px-2 py-1 font-mono uppercase ${
                    levelFilter === lv
                      ? "bg-[#26262A] text-white"
                      : "text-[#84848E] hover:text-[#C4C4CC]"
                  }`}
                >
                  {lv}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onReloadDiskLog}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-2.5 text-xs text-[#C4C4CC] hover:bg-[#26262A]"
              title={t("diag.loadDiskLog")}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-2.5 text-xs text-[#C4C4CC] hover:bg-[#26262A]"
              title={t("diag.clearView")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        }
      >
        <div className="h-72 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#0E0E10] p-3 font-mono text-[11.5px] leading-relaxed">
          {filtered.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[#62626C]">
              Sem linhas de log. Inicie o jogo ou clique em recarregar play.log do disco.
            </div>
          ) : (
            filtered.map((item, i) => {
              const cls =
                item.level === "error"
                  ? "text-[#F07A7D]"
                  : item.level === "warn"
                  ? "text-[#E5A93D]"
                  : "text-[#C4C4CC]";
              return (
                <div key={i} className={`whitespace-pre-wrap break-all ${cls}`}>
                  {item.timestamp && (
                    <span className="mr-2 text-[#62626C]">[{item.timestamp}]</span>
                  )}
                  {item.line}
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#84848E]">
          <span>{filtered.length} linhas exibidas</span>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-[#FF6436]"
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
            <div className="rounded-lg border border-white/[0.06] bg-[#161618] p-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#9A9AA4]">Status atual:</span>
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
                <p className="mt-2 break-words text-[11px] text-[#84848E]">
                  {hardware.nvProfileRaw}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onApplyNvProfile(1024, false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1C1F] py-2 text-xs font-semibold text-[#EDEDEF] transition hover:border-[#46C28E]/50 hover:bg-[#26262A]"
              >
                <Wrench className="h-3.5 w-3.5 text-[#46C28E]" />
                1024 MiB (8–10 GB)
              </button>
              <button
                type="button"
                onClick={() => onApplyNvProfile(2048, false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1C1F] py-2 text-xs font-semibold text-[#EDEDEF] transition hover:border-[#FF6436]/50 hover:bg-[#26262A]"
              >
                <Wrench className="h-3.5 w-3.5 text-[#FF6436]" />
                2048 MiB (12 GB+)
              </button>
            </div>
            <button
              type="button"
              onClick={() => onApplyNvProfile(null, true)}
              className="w-full rounded-lg border border-white/[0.08] bg-transparent py-1.5 text-xs text-[#9A9AA4] transition hover:border-[#E5484D]/40 hover:text-[#F07A7D]"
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
              className="rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-2.5 py-1 text-xs text-[#9A9AA4] hover:text-white"
            >
              {t("common.reset")}
            </button>
          }
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ToggleRow
              label={t("diag.autoGpuDiag")}
              hint={t("diag.autoGpuDiagHint")}
              checked={config.autoGpuDiag}
              onChange={(v) => onUpdateConfig({ ...config, autoGpuDiag: v })}
            />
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
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5A93D]/30 bg-[#E5A93D]/10 px-3 py-2 text-xs text-[#E5A93D]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Modo bisect ativo — lembre de restaurar após concluir o diagnóstico.
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
