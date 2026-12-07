import { useEffect, useMemo, useState } from "react";
import {
  DownloadCloud,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Package,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api, formatBytes } from "../lib/tauri";
import type {
  BuildInfo,
  HardwareInfo,
  LauncherConfig,
  ProcessStatus,
  ReleaseAssetInfo,
  ReleaseInfo,
  UpdateProgressEvent,
} from "../lib/types";
import { SectionCard, StatusPill } from "../components/Field";

export function UpdaterPage({
  config,
  build,
  hardware,
  processStatus,
  releases,
  updateProgress,
  checking,
  onCheckReleases,
  onUpdateConfig,
  onInstallAsset,
}: {
  config: LauncherConfig;
  build: BuildInfo;
  hardware: HardwareInfo | null;
  processStatus: ProcessStatus;
  releases: ReleaseInfo[];
  updateProgress: UpdateProgressEvent | null;
  checking: boolean;
  onCheckReleases: () => void;
  onUpdateConfig: (next: LauncherConfig) => void;
  onInstallAsset: (asset: ReleaseAssetInfo) => void;
}) {
  const { t } = useI18n();
  const [expandedTag, setExpandedTag] = useState<string | null>(null);

  useEffect(() => {
    if (releases.length === 0) {
      onCheckReleases();
    }
  }, []);

  const effectiveChannel: "nvidia" | "amd" = useMemo(() => {
    if (config.updateChannel === "amd") return "amd";
    if (config.updateChannel === "nvidia") return "nvidia";
    return hardware?.primaryGpu?.vendor === "amd" ? "amd" : "nvidia";
  }, [config.updateChannel, hardware]);

  const matchingReleases = useMemo(() => {
    return releases.filter((r) =>
      r.assets.some((a) => a.channel === effectiveChannel)
    );
  }, [releases, effectiveChannel]);

  const isInstalling =
    updateProgress !== null &&
    (updateProgress.stage === "downloading" ||
      updateProgress.stage === "verifying" ||
      updateProgress.stage === "extracting");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="title-sunset font-display text-2xl font-bold">{t("updater.title")}</h2>
          <p className="text-xs text-[#9883B0]">{t("updater.subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={onCheckReleases}
          disabled={checking}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4F8B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF6FA3] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
          {t("updater.checkNow")}
        </button>
      </div>

      {/* Current build + Channel picker */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <SectionCard title={t("updater.current")} className="lg:col-span-7">
          <div className="space-y-2 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={build.larpExeExists ? "ok" : "error"}>
                {build.version || "Não instalado"}
              </StatusPill>
              <StatusPill tone="neutral">branch: {build.branch || build.channel || "—"}</StatusPill>
              {build.builtUtc && <StatusPill tone="neutral">{build.builtUtc}</StatusPill>}
            </div>
            {build.commit && (
              <div className="text-[11px] text-[#9883B0]">
                Commit: <span className="text-[#D8CBE7]">{build.commit.slice(0, 12)}</span>
              </div>
            )}
            {build.sha256 && (
              <div className="truncate text-[11px] text-[#9883B0]" title={build.sha256}>
                larp.exe SHA-256: <span className="text-[#D8CBE7]">{build.sha256}</span>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title={t("updater.channel")} className="lg:col-span-5">
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#0F0916] p-1">
            {(
              [
                ["auto", "Auto"],
                ["nvidia", "NVIDIA (main)"],
                ["amd", "AMD (amd-test)"],
              ] as const
            ).map(([ch, label]) => (
              <button
                key={ch}
                type="button"
                onClick={() => onUpdateConfig({ ...config, updateChannel: ch })}
                className={`rounded-md py-1.5 font-mono text-[11px] font-semibold transition ${
                  config.updateChannel === ch
                    ? "bg-[#28183A] text-white ring-1 ring-[#29E0D2]/45"
                    : "text-[#8A74A4] hover:text-[#D8CBE7]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-[#9883B0]">
            Canal ativo agora:{" "}
            <span className="font-mono font-semibold text-[#29E0D2]">
              {effectiveChannel === "amd" ? "Windows AMD Radeon" : "Windows NVIDIA"}
            </span>
          </p>
        </SectionCard>
      </div>

      {/* Live download / verify / extract progress */}
      {updateProgress && (
        <SectionCard
          title="Progresso da Atualização"
          subtitle={updateProgress.message}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between font-mono text-xs text-[#D8CBE7]">
              <span className="uppercase">{updateProgress.stage}</span>
              <span>
                {updateProgress.totalBytes > 0
                  ? `${formatBytes(updateProgress.downloadedBytes)} / ${formatBytes(updateProgress.totalBytes)} · `
                  : ""}
                {Math.round(updateProgress.percent)}%
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  updateProgress.stage === "done"
                    ? "bg-[#29E0D2]"
                    : updateProgress.stage === "error"
                    ? "bg-[#FF4D5E]"
                    : "bg-[#FF4F8B]"
                }`}
                style={{ width: `${Math.min(100, Math.max(3, updateProgress.percent))}%` }}
              />
            </div>
          </div>
        </SectionCard>
      )}

      {/* Releases list */}
      <div className="space-y-3">
        {matchingReleases.length === 0 && !checking && (
          <SectionCard title="Nenhuma release listada">
            <p className="text-xs text-[#9883B0]">
              Clique em "Verificar Releases" para consultar o GitHub (com fallback automático no Codeberg).
            </p>
          </SectionCard>
        )}

        {matchingReleases.map((rel, idx) => {
          const updateAsset = rel.assets.find(
            (a) => a.channel === effectiveChannel && a.kind === "update"
          );
          const fullAsset = rel.assets.find(
            (a) => a.channel === effectiveChannel && a.kind === "full"
          );
          const isCurrent =
            build.version &&
            rel.tagName.toLowerCase().includes(build.version.toLowerCase()) &&
            build.channel === effectiveChannel;
          const impactTone =
            rel.shaderCacheImpact === "NONE"
              ? "ok"
              : rel.shaderCacheImpact === "PARTIAL"
              ? "info"
              : rel.shaderCacheImpact === "FULL"
              ? "warn"
              : "neutral";
          const expanded = expandedTag === rel.tagName || idx === 0;

          return (
            <div key={rel.tagName} className="panel-card p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-bold text-[#F4F0F8]">
                      {rel.name || rel.tagName}
                    </h3>
                    <StatusPill tone={idx === 0 ? "ok" : "neutral"}>{rel.tagName}</StatusPill>
                    {isCurrent && (
                      <StatusPill tone="ok">
                        <CheckCircle2 className="h-3 w-3" />
                        Instalada
                      </StatusPill>
                    )}
                    <StatusPill tone={impactTone}>
                      Cache: {rel.shaderCacheImpact}
                    </StatusPill>
                    <StatusPill tone="neutral">{rel.source}</StatusPill>
                  </div>
                  <div className="font-mono text-[11px] text-[#8A74A4]">
                    Publicado em {rel.publishedAt.replace("T", " ").replace("Z", " UTC")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {updateAsset && (
                    <button
                      type="button"
                      disabled={isInstalling || processStatus.running}
                      onClick={() => onInstallAsset(updateAsset)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4F8B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF6FA3] disabled:opacity-40"
                    >
                      <DownloadCloud className="h-3.5 w-3.5" />
                      {t("updater.installUpdate")} ({formatBytes(updateAsset.sizeBytes)})
                    </button>
                  )}
                  {fullAsset && (
                    <button
                      type="button"
                      disabled={isInstalling || processStatus.running}
                      onClick={() => onInstallAsset(fullAsset)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#231434] px-3 py-2 text-xs font-medium text-[#ECE3F7] hover:bg-[#311D47] disabled:opacity-40"
                    >
                      <Package className="h-3.5 w-3.5 text-[#29E0D2]" />
                      FULL ({formatBytes(fullAsset.sizeBytes)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => api.openExternalUrl(rel.htmlUrl)}
                    className="rounded-lg border border-white/[0.08] p-2 text-[#9883B0] hover:text-white"
                    title="Abrir release no navegador"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {rel.shaderCacheImpact === "FULL" && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#FFB347]/30 bg-[#FFB347]/10 px-3 py-2 text-xs text-[#FFB347]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Shader Cache Impact: FULL — a primeira execução após atualizar recompilará os shaders (os saves permanecem seguros).
                </div>
              )}

              {(updateAsset?.sha256 || fullAsset?.sha256) && (
                <div className="mt-2.5 flex items-center gap-1.5 font-mono text-[10.5px] text-[#8D76A7]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#29E0D2]" />
                  Verificação automática de SHA-256 disponível para este pacote.
                </div>
              )}

              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setExpandedTag(expanded ? null : rel.tagName)}
                  className="text-xs font-medium text-[#29E0D2] hover:underline"
                >
                  {expanded ? "Ocultar notas da versão" : "Ver notas da versão"}
                </button>
                {expanded && (
                  <pre className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-[#0E0815] p-3 font-sans text-xs leading-relaxed text-[#C7B5DB]">
                    {rel.body}
                  </pre>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
