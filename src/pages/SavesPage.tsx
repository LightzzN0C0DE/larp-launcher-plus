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
          <h2 className="title-sunset font-display text-2xl font-bold">{t("saves.title")}</h2>
          <p className="text-xs text-[#9883B0]">{t("saves.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          {data && (
            <button
              type="button"
              onClick={() => api.openPath(data.dataDir, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#231434] px-3 py-2 text-xs text-[#D8CBE7] hover:bg-[#311D47]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {data.titleId}\
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#231434] px-3 py-2 text-xs text-[#D8CBE7] hover:bg-[#311D47]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Safety notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#29E0D2]/25 bg-[#29E0D2]/[0.07] px-4 py-3 text-xs text-[#D9C7ED]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#29E0D2]" />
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
            <div className="rounded-lg border border-white/[0.06] bg-[#160D20] p-3">
              <div className="text-[11px] text-[#8D76A7]">Pasta saves\</div>
              <div className="mt-1 flex items-center gap-2">
                <StatusPill tone={data?.hasSaves ? "ok" : "warn"}>
                  {data?.hasSaves ? `${data.savesFileCount} arquivos` : "Vazia"}
                </StatusPill>
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#160D20] p-3">
              <div className="text-[11px] text-[#8D76A7]">Pasta storage\</div>
              <div className="mt-1 flex items-center gap-2">
                <StatusPill tone={data?.hasStorage ? "ok" : "warn"}>
                  {data?.hasStorage ? `${data.storageFileCount} arquivos` : "Vazia"}
                </StatusPill>
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#160D20] p-3">
              <div className="text-[11px] text-[#8D76A7]">Tamanho / Atualizado</div>
              <div className="mt-1 font-mono text-xs font-semibold text-[#F4F0F8]">
                {formatBytes(data?.totalSizeBytes ?? 0)}
              </div>
              <div className="font-mono text-[10px] text-[#8A74A4]">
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
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FF4F8B] px-4 text-xs font-semibold text-white hover:bg-[#FF6FA3] disabled:opacity-40"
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
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#160D20] p-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F4F0F8]">{src.name}</div>
                    <div className="truncate font-mono text-[10.5px] text-[#8A74A4]">{src.path}</div>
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
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#29E0D2]/40 bg-[#29E0D2]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#29E0D2] hover:bg-[#29E0D2]/20 disabled:opacity-40"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    Migrar
                  </button>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-white/[0.08] p-4 text-center text-xs text-[#8A74A4]">
                Nenhum perfil Darner / VIctory detectado automaticamente em %LOCALAPPDATA%.
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleManualMigrate}
              className="w-full rounded-lg border border-white/[0.1] bg-[#211330] py-2 text-xs font-medium text-[#ECE3F7] hover:bg-[#2F1C44]"
            >
              {t("saves.migrateManual")}
            </button>
          </div>
        </SectionCard>
      </div>

      {/* Backups history */}
      <SectionCard title="Histórico de Backups ZIP">
        {!data || data.backups.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#8A74A4]">
            Nenhum backup criado ainda.
          </div>
        ) : (
          <div className="space-y-2">
            {data.backups.map((b) => (
              <div
                key={b.path}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#160D20]/85 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold text-[#F4F0F8]">
                    {b.fileName}
                  </div>
                  <div className="font-mono text-[11px] text-[#8A74A4]">
                    {b.createdAt} · {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRestore(b.path, b.fileName)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFB347]/35 bg-[#FFB347]/10 px-3 py-1.5 text-xs font-semibold text-[#FFB347] hover:bg-[#FFB347]/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("saves.restoreBackup")}
                  </button>
                  <button
                    type="button"
                    onClick={() => api.openPath(b.path, true)}
                    className="rounded-lg border border-white/[0.08] p-1.5 text-[#9883B0] hover:text-white"
                    title="Mostrar no Explorer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#866EA2]">
          <AlertTriangle className="h-3.5 w-3.5 text-[#FFB347]" />
          Sempre feche o jogo completamente antes de restaurar ou migrar saves.
        </p>
      </SectionCard>
    </div>
  );
}
