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
  LauncherUpdate,
} from "../lib/types";
import { SectionCard, StatusPill, ToggleRow } from "../components/Field";
import { PortsCard } from "../components/PortsCard";
import { LauncherReleases } from "../components/LauncherReleases";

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
  onInstallNewPort,
  portsKey,
  onPortsChanged,
  onError,
  onInfo,
  launcherUpdate,
  onApplyLauncherUpdate,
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
  onInstallNewPort: (asset: ReleaseAssetInfo, tag: string) => void;
  portsKey: number;
  onPortsChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onInfo: (msg: string) => void;
  launcherUpdate: LauncherUpdate | null;
  onApplyLauncherUpdate: () => void;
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

  const plus = config.larpSource === "plus";
  const forSource = (wantPlus: boolean) =>
    releases.filter(
      (r) => (r.source === "plus") === wantPlus && r.assets.some((a) => a.channel === effectiveChannel)
    );
  // No Plus build published yet for this channel: show the official ones
  // (with a note) instead of an empty list.
  const plusEmpty = plus && releases.length > 0 && forSource(true).length === 0;
  const matchingReleases = useMemo(
    () => (plus && !plusEmpty ? forSource(true) : forSource(false)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [releases, effectiveChannel, plus, plusEmpty]
  );

  const isInstalling =
    updateProgress !== null &&
    (updateProgress.stage === "downloading" ||
      updateProgress.stage === "verifying" ||
      updateProgress.stage === "extracting");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="page-title">{t("updater.title")}</h2>
          <p className="mt-1 text-[13px] text-[#84848E]">{t("updater.subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={onCheckReleases}
          disabled={checking}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-4 py-2 text-xs font-semibold text-[#1A0D07] hover:bg-[#FF7A52] disabled:opacity-50"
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
            {build.larpExeExists && build.version === "local" && (
              <p className="font-sans text-[12.5px] leading-snug text-[#E5A93D]">{t("updater.localBuild")}</p>
            )}
            {build.commit && (
              <div className="text-[11px] text-[#9A9AA4]">
                Commit: <span className="text-[#C4C4CC]">{build.commit.slice(0, 12)}</span>
              </div>
            )}
            {build.sha256 && (
              <div className="truncate text-[11px] text-[#9A9AA4]" title={build.sha256}>
                larp.exe SHA-256: <span className="text-[#C4C4CC]">{build.sha256}</span>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title={t("updater.channel")} className="lg:col-span-5">
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#0E0E10] p-1">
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
                    ? "bg-[#26262A] text-white ring-1 ring-[#46C28E]/45"
                    : "text-[#84848E] hover:text-[#C4C4CC]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4 mb-1.5 text-[12px] font-medium text-[#9A9AA4]">{t("updater.source")}</div>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0E0E10] p-1 ring-1 ring-white/[0.05]">
            {(["official", "plus"] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => onUpdateConfig({ ...config, larpSource: src })}
                className={`h-8 rounded-md text-[12.5px] font-medium transition-colors ${
                  config.larpSource === src
                    ? "bg-[#26262A] text-[#EDEDEF] shadow-sm"
                    : "text-[#84848E] hover:text-[#EDEDEF]"
                }`}
              >
                {src === "official" ? t("updater.sourceOfficial") : t("updater.sourcePlus")}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-snug text-[#84848E]">
            {plus ? t("updater.plusHint") : t("updater.officialHint")}
          </p>
          <p className="mt-2 text-[11px] text-[#9A9AA4]">
            Canal ativo agora:{" "}
            <span className="font-mono font-semibold text-[#46C28E]">
              {effectiveChannel === "amd" ? "Windows AMD Radeon" : "Windows NVIDIA"}
            </span>
          </p>
        </SectionCard>
      </div>

      <PortsCard
        running={processStatus.running}
        refreshKey={portsKey}
        onChanged={onPortsChanged}
        onError={onError}
        onInfo={onInfo}
      />

      {/* The launcher itself */}
      <SectionCard title={t("launcher.title")} subtitle={t("launcher.subtitle")}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-[13px] text-[#C4C4CC]">
            {launcherUpdate ? (
              <>
                {t("launcher.available")}{" "}
                <span className="font-semibold text-[#EDEDEF]">{launcherUpdate.version}</span>{" "}
                <span className="text-[#84848E]">({t("launcher.current")} v{launcherUpdate.current})</span>
              </>
            ) : (
              t("launcher.upToDate")
            )}
          </div>
          {launcherUpdate && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => api.openExternalUrl(launcherUpdate.notesUrl)}
                className="h-9 rounded-lg bg-white/[0.07] px-3.5 text-[13px] font-medium text-[#EDEDEF] hover:bg-white/[0.11]"
              >
                {t("launcher.notes")}
              </button>
              <button
                type="button"
                disabled={processStatus.running}
                onClick={onApplyLauncherUpdate}
                className="btn-play h-9 rounded-lg px-4 text-[13px]"
              >
                {t("launcher.updateNow")}
              </button>
            </div>
          )}
        </div>
        <div className="mt-3">
          <ToggleRow
            label={t("launcher.auto")}
            hint={t("launcher.autoHint")}
            checked={config.launcherAutoUpdate}
            onChange={(v) => onUpdateConfig({ ...config, launcherAutoUpdate: v })}
          />
        </div>
        <div className="mt-4 mb-2 text-[12px] font-medium text-[#9A9AA4]">{t("launcher.versions")}</div>
        <LauncherReleases />
      </SectionCard>

      {/* Live download / verify / extract progress */}
      {updateProgress && (
        <SectionCard
          title="Progresso da Atualização"
          subtitle={updateProgress.message}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between font-mono text-xs text-[#C4C4CC]">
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
                    ? "bg-[#46C28E]"
                    : updateProgress.stage === "error"
                    ? "bg-[#E5484D]"
                    : "bg-[#FF6436]"
                }`}
                style={{ width: `${Math.min(100, Math.max(3, updateProgress.percent))}%` }}
              />
            </div>
          </div>
        </SectionCard>
      )}

      {/* Releases list */}
      <div className="space-y-3">
        {plusEmpty && (
          <p className="rounded-lg border border-[#E5A93D]/30 bg-[#E5A93D]/10 px-3 py-2 text-[12.5px] text-[#E5A93D]">
            {t("updater.plusNone")}
          </p>
        )}
        {matchingReleases.length === 0 && !checking && (
          <SectionCard title="Nenhuma release listada">
            <p className="text-xs text-[#9A9AA4]">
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
                    <h3 className="font-display text-base font-bold text-[#EDEDEF]">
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
                  <div className="font-mono text-[11px] text-[#84848E]">
                    Publicado em {rel.publishedAt.replace("T", " ").replace("Z", " UTC")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {updateAsset && build.larpExeExists && (
                    <button
                      type="button"
                      disabled={isInstalling || processStatus.running}
                      onClick={() => onInstallAsset(updateAsset)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-3.5 py-2 text-xs font-semibold text-[#1A0D07] hover:bg-[#FF7A52] disabled:opacity-40"
                    >
                      <DownloadCloud className="h-3.5 w-3.5" />
                      {t("updater.installUpdate")} ({formatBytes(updateAsset.sizeBytes)})
                    </button>
                  )}
                  {fullAsset && build.larpExeExists && (
                    <button
                      type="button"
                      disabled={isInstalling || processStatus.running}
                      onClick={() => onInstallAsset(fullAsset)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1F] px-3 py-2 text-xs font-medium text-[#EDEDEF] hover:bg-[#26262A] disabled:opacity-40"
                    >
                      <Package className="h-3.5 w-3.5 text-[#46C28E]" />
                      {build.larpExeExists ? t("updater.fullOver") : "FULL"} ({formatBytes(fullAsset.sizeBytes)})
                    </button>
                  )}
                  {fullAsset && (
                    <button
                      type="button"
                      disabled={isInstalling || processStatus.running}
                      onClick={() => onInstallNewPort(fullAsset, rel.tagName)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-40 ${
                        build.larpExeExists
                          ? "border border-[#46C28E]/40 bg-[#46C28E]/10 text-[#46C28E] hover:bg-[#46C28E]/20"
                          : "bg-[#FF6436] text-[#1A0D07] hover:bg-[#FF7A52]"
                      }`}
                    >
                      <DownloadCloud className="h-3.5 w-3.5" />
                      {t("updater.newPort")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => api.openExternalUrl(rel.htmlUrl)}
                    className="rounded-lg border border-white/[0.08] p-2 text-[#9A9AA4] hover:text-white"
                    title="Abrir release no navegador"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {rel.shaderCacheImpact === "FULL" && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5A93D]/30 bg-[#E5A93D]/10 px-3 py-2 text-xs text-[#E5A93D]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Shader Cache Impact: FULL — a primeira execução após atualizar recompilará os shaders (os saves permanecem seguros).
                </div>
              )}

              {(updateAsset?.sha256 || fullAsset?.sha256) && (
                <div className="mt-2.5 flex items-center gap-1.5 font-mono text-[10.5px] text-[#84848E]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#46C28E]" />
                  Verificação automática de SHA-256 disponível para este pacote.
                </div>
              )}

              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setExpandedTag(expanded ? null : rel.tagName)}
                  className="text-xs font-medium text-[#46C28E] hover:underline"
                >
                  {expanded ? "Ocultar notas da versão" : "Ver notas da versão"}
                </button>
                {expanded && (
                  <pre className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-[#0E0E10] p-3 font-sans text-xs leading-relaxed text-[#C4C4CC]">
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
