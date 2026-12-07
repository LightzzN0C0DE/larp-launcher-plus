import { useEffect, useState } from "react";
import {
  Archive,
  RotateCcw,
  FolderOpen,
  RefreshCw,
  ArrowRightLeft,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api, formatBytes } from "../lib/tauri";
import type { SavesOverview } from "../lib/types";
import { SectionCard, StatusPill } from "../components/Field";

export function SavesPage({
  onNotify,
}: {
  onNotify: (tone: "ok" | "error" | "info", text: string) => void;
}) {
  const { t } = useI18n();
  const [data, setData] = useState<SavesOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getSavesInfo());
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleBackup = async () => {
    setBusy(true);
    try {
      const item = await api.backupSaves(label.trim() || undefined);
      setLabel("");
      await load();
      onNotify("ok", `Backup criado: ${item.fileName}`);
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (zipPath: string, name: string) => {
    setBusy(true);
    try {
      await api.restoreSaves(zipPath);
      await load();
      onNotify("ok", `Backup restaurado: ${name} (cópia de segurança pré-restauração criada).`);
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleMigrate = async (srcDir: string, name: string) => {
    setBusy(true);
    try {
      await api.migrateSaves(srcDir);
      await load();
      onNotify("ok", `Saves migrados com segurança de ${name} (saves\\ + storage\\).`);
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleManualMigrate = async () => {
    const folder = await api.pickFolder("Selecione a pasta contendo saves\\ e storage\\ (ex: 7952987A)");
    if (!folder) return;
    await handleMigrate(folder, folder);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F1F3F7]">{t("saves.title")}</h2>
          <p className="text-xs text-[#8B95A8]">{t("saves.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          {data && (
            <button
              type="button"
              onClick={() => api.openPath(data.dataDir, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#182030] px-3 py-2 text-xs text-[#CFD6E3] hover:bg-[#222D42]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {data.titleId}\
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#182030] px-3 py-2 text-xs text-[#CFD6E3] hover:bg-[#222D42]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Safety notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#2EC4B6]/25 bg-[#2EC4B6]/[0.07] px-4 py-3 text-xs text-[#CBE9E6]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2EC4B6]" />
        <span>{t("saves.warningPair")}</span>
      </div>

      {/* Current save state + create backup */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <SectionCard
          title={`Perfil Atual (${data?.titleId ?? "7952987A"})`}
          subtitle={data?.dataDir}
          className="lg:col-span-7"
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-white/[0.06] bg-[#0F141E] p-3">
              <div className="text-[11px] text-[#7F8A9E]">Pasta saves\</div>
              <div className="mt-1 flex items-center gap-2">
                <StatusPill tone={data?.hasSaves ? "ok" : "warn"}>
                  {data?.hasSaves ? `${data.savesFileCount} arquivos` : "Vazia"}
                </StatusPill>
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#0F141E] p-3">
              <div className="text-[11px] text-[#7F8A9E]">Pasta storage\</div>
              <div className="mt-1 flex items-center gap-2">
                <StatusPill tone={data?.hasStorage ? "ok" : "warn"}>
                  {data?.hasStorage ? `${data.storageFileCount} arquivos` : "Vazia"}
                </StatusPill>
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#0F141E] p-3">
              <div className="text-[11px] text-[#7F8A9E]">Tamanho / Atualizado</div>
              <div className="mt-1 font-mono text-xs font-semibold text-[#F1F3F7]">
                {formatBytes(data?.totalSizeBytes ?? 0)}
              </div>
              <div className="font-mono text-[10px] text-[#7D879B]">
                {data?.lastModified ?? "—"}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Rótulo opcional (ex: antes-missao-5)"
              className="field-control h-9 flex-1 px-3 text-xs"
            />
            <button
              type="button"
              disabled={busy || (!data?.hasSaves && !data?.hasStorage)}
              onClick={handleBackup}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F06449] px-4 text-xs font-semibold text-white hover:bg-[#FF765B] disabled:opacity-40"
            >
              <Archive className="h-3.5 w-3.5" />
              {t("saves.createBackup")}
            </button>
          </div>
        </SectionCard>

        {/* Migration from Darner / VIctory / FoxHound */}
        <SectionCard
          title="Migrar de Darner / VIctory / FoxHound"
          subtitle="Auto-detecta perfis em %LOCALAPPDATA% ou permite escolher manualmente."
          className="lg:col-span-5"
        >
          <div className="space-y-2.5">
            {data && data.migrationSources.length > 0 ? (
              data.migrationSources.map((src) => (
                <div
                  key={src.path}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0F141E] p-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F1F3F7]">{src.name}</div>
                    <div className="truncate font-mono text-[10.5px] text-[#7D879B]">{src.path}</div>
                    <div className="mt-1 flex gap-1.5">
                      <StatusPill tone={src.hasSaves && src.hasStorage ? "ok" : "warn"}>
                        {src.hasSaves && src.hasStorage ? "saves + storage OK" : "Incompleto"}
                      </StatusPill>
                      <StatusPill tone="neutral">{formatBytes(src.sizeBytes)}</StatusPill>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !(src.hasSaves && src.hasStorage)}
                    onClick={() => handleMigrate(src.path, src.name)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2EC4B6]/40 bg-[#2EC4B6]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#2EC4B6] hover:bg-[#2EC4B6]/20 disabled:opacity-40"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    Migrar
                  </button>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-white/[0.08] p-4 text-center text-xs text-[#7D879B]">
                Nenhum perfil Darner / VIctory detectado automaticamente em %LOCALAPPDATA%.
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleManualMigrate}
              className="w-full rounded-lg border border-white/[0.1] bg-[#171E2C] py-2 text-xs font-medium text-[#E5EBF5] hover:bg-[#212B3F]"
            >
              {t("saves.migrateManual")}
            </button>
          </div>
        </SectionCard>
      </div>

      {/* Backups history */}
      <SectionCard title="Histórico de Backups ZIP">
        {!data || data.backups.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#7D879B]">
            Nenhum backup criado ainda.
          </div>
        ) : (
          <div className="space-y-2">
            {data.backups.map((b) => (
              <div
                key={b.path}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#0F141E]/85 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold text-[#F1F3F7]">
                    {b.fileName}
                  </div>
                  <div className="font-mono text-[11px] text-[#7D879B]">
                    {b.createdAt} · {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRestore(b.path, b.fileName)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F4B942]/35 bg-[#F4B942]/10 px-3 py-1.5 text-xs font-semibold text-[#F4B942] hover:bg-[#F4B942]/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("saves.restoreBackup")}
                  </button>
                  <button
                    type="button"
                    onClick={() => api.openPath(b.path, true)}
                    className="rounded-lg border border-white/[0.08] p-1.5 text-[#8B95A8] hover:text-white"
                    title="Mostrar no Explorer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#788398]">
          <AlertTriangle className="h-3.5 w-3.5 text-[#F4B942]" />
          Sempre feche o jogo completamente antes de restaurar ou migrar saves.
        </p>
      </SectionCard>
    </div>
  );
}
