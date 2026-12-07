import { useEffect, useState } from "react";
import {
  Flame,
  Trash2,
  Shield,
  FolderOpen,
  RefreshCw,
  HardDrive,
  Save,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api, formatBytes } from "../lib/tauri";
import type { CacheOverview, LauncherConfig, ProcessStatus } from "../lib/types";
import { PathField, SectionCard, StatusPill } from "../components/Field";

export function CachePage({
  config,
  processStatus,
  onUpdateConfig,
  onPreloadShaders,
  onNotify,
}: {
  config: LauncherConfig;
  processStatus: ProcessStatus;
  onUpdateConfig: (next: LauncherConfig) => Promise<void>;
  onPreloadShaders: () => void;
  onNotify: (tone: "ok" | "error" | "info", text: string) => void;
}) {
  const { t } = useI18n();
  const [data, setData] = useState<CacheOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [defenderCmd, setDefenderCmd] = useState("");
  useEffect(() => {
    api.getDefenderCommand(true).then(setDefenderCmd).catch(() => setDefenderCmd(""));
  }, [config.pipelineCacheDir, config.larpDir, config.customCacheDir]);
  const [customPipelinesDir, setCustomPipelinesDir] = useState(config.pipelineCacheDir);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getCacheInfo());
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [config.larpDir, config.pipelineCacheDir, config.customCacheDir, config.customDataDir]);

  const pickDir = async (key: "customCacheDir" | "customDataDir") => {
    const dir = await api.pickFolder(t(key === "customCacheDir" ? "cache.otherCache" : "cache.otherData"));
    if (dir) await onUpdateConfig({ ...config, [key]: dir });
  };

  const handleDeleteBlob = async (folderName: string) => {
    try {
      await api.removeBlobFolder(folderName);
      await load();
      onNotify("ok", `Pasta ${folderName} removida (saves preservados).`);
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const handleClear = async (includeShaders: boolean) => {
    if (processStatus.running) {
      onNotify("error", "Feche o jogo antes de limpar o cache.");
      return;
    }
    try {
      await api.clearCacheData(includeShaders);
      await load();
      onNotify(
        "ok",
        includeShaders
          ? "Pipelines e shaders traduzidos limpos (próxima inicialização recompilará)."
          : "Cache de pipelines limpo (saves em data\\ permanecem intactos)."
      );
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const handleDefender = async (add: boolean) => {
    try {
      await api.setDefenderExclusion(add);
      await load();
      onNotify(
        "ok",
        add
          ? "Exclusão do Windows Defender adicionada para cache\\pipelines."
          : "Exclusão do Windows Defender removida."
      );
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const saveCustomPipelinesDir = async () => {
    try {
      await onUpdateConfig({ ...config, pipelineCacheDir: customPipelinesDir.trim() });
      onNotify("ok", "Pasta de Pipeline Cache atualizada (copie os arquivos existentes se quiser evitar recompilação).");
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="page-title">{t("cache.title")}</h2>
          <p className="mt-1 text-[13px] text-[#84848E]">{t("cache.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={processStatus.running}
            onClick={onPreloadShaders}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-3.5 py-2 text-xs font-semibold text-[#1A0D07] hover:bg-[#FF7A52] disabled:opacity-40"
          >
            <Flame className="h-3.5 w-3.5" />
            {t("cache.preloadBtn")}
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-3 py-2 text-xs text-[#C4C4CC] hover:bg-[#26262A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ["Total em Cache", formatBytes(data?.totalSizeBytes ?? 0), "#FF6436"],
          ["Pipelines (Blobs)", formatBytes(data?.pipelinesSizeBytes ?? 0), "#46C28E"],
          ["Shaders DXIL", formatBytes(data?.shadersSizeBytes ?? 0), "#E5A93D"],
          ["Images / DStorage", formatBytes((data?.imagesSizeBytes ?? 0) + (data?.dstorageSizeBytes ?? 0)), "#9A9AA4"],
          [
            "Hot Drawn PSOs",
            data?.hasDrawnPipelines ? `${data.drawnPipelinesCount.toLocaleString()} PSOs` : "Ainda não gerado",
            "#46C28E",
          ],
        ].map(([label, val, color]) => (
          <div key={label} className="panel-card p-3.5">
            <div className="text-[11px] text-[#84848E]">{label}</div>
            <div className="mt-1 font-mono text-sm font-bold" style={{ color }}>
              {val}
            </div>
          </div>
        ))}
      </div>

      {/* Reuse cache/data from another folder (e.g. a self-built larp next to an
          older install that already compiled everything). */}
      <SectionCard title={t("cache.reuseTitle")} subtitle={t("cache.reuseHint")}>
        <div className="space-y-3">
          {(["customCacheDir", "customDataDir"] as const).map((key) => (
            <div key={key} className="flex items-end gap-2">
              <div className="flex-1">
                <PathField
                  label={t(key === "customCacheDir" ? "cache.otherCache" : "cache.otherData")}
                  value={config[key]}
                  placeholder={t("cache.defaultInLarp")}
                  browseLabel={t("common.browse")}
                  onChange={(val) => onUpdateConfig({ ...config, [key]: val })}
                  onPick={() => pickDir(key)}
                  onOpen={() => api.openPath(config[key], false)}
                />
              </div>
              {config[key].trim() && (
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, [key]: "" })}
                  className="h-9 rounded-lg bg-white/[0.06] px-3 text-[12.5px] font-medium text-[#C4C4CC] hover:bg-white/[0.1]"
                >
                  {t("cache.useDefault")}
                </button>
              )}
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Custom pipeline cache dir + Defender exclusion */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <SectionCard
          title={t("cache.customDir")}
          subtitle="Grava LARP_PIPELINE_CACHE_DIR / pipeline_cache_dir — ideal para mover ~6 GB para um NVMe secundário."
          className="lg:col-span-7"
        >
          <div className="space-y-3">
            <PathField
              label="Caminho do Pipeline Cache (vazio = padrão Larp\\cache\\pipelines)"
              value={customPipelinesDir}
              placeholder="vazio = padrão"
              onChange={setCustomPipelinesDir}
              onPick={async () => {
                const dir = await api.pickFolder("Escolher pasta para Pipeline Cache");
                if (dir) setCustomPipelinesDir(dir);
              }}
              onOpen={() => api.openPath(data?.pipelinesDir || customPipelinesDir, false)}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveCustomPipelinesDir}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1C1F] border border-white/[0.12] px-3.5 py-1.5 text-xs font-semibold text-white hover:border-[#FF6436]/50"
              >
                <Save className="h-3.5 w-3.5 text-[#FF6436]" />
                Aplicar pasta
              </button>
              {data && (
                <button
                  type="button"
                  onClick={() => api.openPath(data.cacheDir, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#161618] px-3 py-1.5 text-xs text-[#9A9AA4] hover:text-white"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Abrir cache\
                </button>
              )}
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Exclusão no Windows Defender"
          subtitle="Evita escaneamento em tempo real dos ~75.000 arquivos .blob durante a 1ª compilação."
          className="lg:col-span-5"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#161618] p-3">
              <span className="flex items-center gap-2 text-xs text-[#C4C4CC]">
                <Shield className="h-4 w-4 text-[#46C28E]" />
                Status Defender
              </span>
              {data?.defenderExcluded === true ? (
                <StatusPill tone="ok">Excluído</StatusPill>
              ) : data?.defenderExcluded === false ? (
                <StatusPill tone="warn">Não excluído</StatusPill>
              ) : (
                <StatusPill tone="neutral">Indeterminado</StatusPill>
              )}
            </div>
            {defenderCmd && (
              <div className="rounded-lg border border-white/[0.06] bg-[#0E0E10] p-2 text-[11px] text-[#9A9AA4]">
                <p className="mb-1">
                  O botão abre o aviso do Windows (UAC) e roda, numa janela visível, só este comando:
                </p>
                <code className="block select-all break-all font-mono text-[#C4C4CC]">{defenderCmd}</code>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDefender(true)}
                className="rounded-lg border border-[#46C28E]/40 bg-[#46C28E]/10 py-2 text-xs font-semibold text-[#46C28E] hover:bg-[#46C28E]/20"
              >
                Adicionar (Admin)
              </button>
              <button
                type="button"
                onClick={() => handleDefender(false)}
                className="rounded-lg border border-white/[0.1] bg-[#1C1C1F] py-2 text-xs font-medium text-[#C4C4CC] hover:bg-[#26262A]"
              >
                Remover (Admin)
              </button>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* Per-driver blob folders */}
      <SectionCard
        title={t("cache.driverBlobs")}
        subtitle="Desde a v1.1.7 cada driver cria sua própria pasta blobs-windows-v1-*. Apague pastas de drivers antigos para recuperar vários GB."
        action={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleClear(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93D]/35 bg-[#E5A93D]/10 px-3 py-1.5 text-xs font-semibold text-[#E5A93D] hover:bg-[#E5A93D]/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("cache.clearPipelines")}
            </button>
            <button
              type="button"
              onClick={() => handleClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5484D]/35 bg-[#E5484D]/10 px-3 py-1.5 text-xs font-semibold text-[#F07A7D] hover:bg-[#E5484D]/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("cache.clearAll")}
            </button>
          </div>
        }
      >
        {!data || data.blobFolders.length === 0 ? (
          <div className="flex flex-col items-center py-6 text-center text-xs text-[#84848E]">
            <HardDrive className="mb-2 h-6 w-6 text-[#62626C]" />
            Nenhuma pasta de blobs compilados encontrada ainda.
          </div>
        ) : (
          <div className="space-y-2">
            {data.blobFolders.map((bf) => (
              <div
                key={bf.name}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#161618]/85 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-mono text-xs font-semibold text-[#EDEDEF]">
                      {bf.name}
                    </span>
                    {bf.isLegacy && <StatusPill tone="warn">Legado (&lt; v1.1.7)</StatusPill>}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#84848E]">
                    {formatBytes(bf.sizeBytes)} · {bf.fileCount.toLocaleString()} arquivos · {bf.modifiedAt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteBlob(bf.name)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-2.5 py-1.5 text-xs text-[#C4C4CC] hover:border-[#E5484D]/45 hover:text-[#F07A7D]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Apagar
                </button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
