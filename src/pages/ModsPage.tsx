import { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  FolderOpen,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Puzzle,
  Save,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api, formatBytes } from "../lib/tauri";
import type { LauncherConfig, ModsOverview } from "../lib/types";
import { SectionCard, StatusPill, TextField, ToggleRow } from "../components/Field";

export function ModsPage({
  config,
  onUpdateConfig,
  onNotify,
}: {
  config: LauncherConfig;
  onUpdateConfig: (next: LauncherConfig) => Promise<void>;
  onNotify: (tone: "ok" | "error" | "info", text: string) => void;
}) {
  const { t } = useI18n();
  const [data, setData] = useState<ModsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [draftEnv, setDraftEnv] = useState(config.envOptions);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getModsOverview());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [config.larpDir]);

  const handleToggle = async (path: string, enabled: boolean) => {
    try {
      await api.toggleModEnabled(path, enabled);
      await load();
      onNotify("ok", enabled ? "Mod ativado." : "Mod desativado (.disabled).");
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const handleAdd = async () => {
    const file = await api.pickFile("Selecionar Mod (.dll / .asi)", [
      { name: "Mods LARP", extensions: ["dll", "asi"] },
    ]);
    if (!file) return;
    try {
      await api.installModFile(file);
      await load();
      onNotify("ok", "Mod instalado em Larp\\mods\\.");
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const handleDelete = async (path: string, name: string) => {
    try {
      await api.removeModFile(path);
      await load();
      onNotify("info", `Mod removido: ${name}`);
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const saveLoaderFlags = async () => {
    try {
      await onUpdateConfig({ ...config, envOptions: draftEnv });
      onNotify("ok", "Opções do carregador de mods salvas.");
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="title-sunset font-display text-2xl font-bold">{t("mods.title")}</h2>
          <p className="text-xs text-[#9883B0]">{t("mods.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4F8B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF6FA3]"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("mods.addMod")}
          </button>
          {data?.modsDir && (
            <button
              type="button"
              onClick={() => api.openPath(data.modsDir, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#231434] px-3 py-2 text-xs text-[#D8CBE7] hover:bg-[#311D47]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              mods\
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

      {/* Installed Mods list */}
      <SectionCard title="Mods & Trainers Instalados (.dll / .asi)">
        {!data || data.mods.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] py-8 text-center">
            <Puzzle className="mb-2 h-7 w-7 text-[#675181]" />
            <p className="text-xs text-[#9883B0]">{t("mods.empty")}</p>
            <p className="mt-1 text-[11px] text-[#745D8E]">
              Exemplos suportados: WorldSmith, Z-ROX, Kerosene e trainers .asi/.dll.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {data.mods.map((mod) => (
              <div
                key={mod.path}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#160D20]/85 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-xs font-semibold ${
                        mod.enabled ? "text-[#F4F0F8]" : "text-[#7A6395] line-through"
                      }`}
                    >
                      {mod.name}.{mod.extension}
                    </span>
                    <StatusPill tone={mod.enabled ? "ok" : "neutral"}>
                      {mod.enabled ? "Ativo" : "Desativado"}
                    </StatusPill>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#8A74A4]">
                    {mod.sourceDir} · {formatBytes(mod.sizeBytes)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggle(mod.path, !mod.enabled)}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                      mod.enabled
                        ? "border-white/10 bg-[#251637] text-[#D8CBE7] hover:bg-[#311E47]"
                        : "border-[#29E0D2]/40 bg-[#29E0D2]/10 text-[#29E0D2] hover:bg-[#29E0D2]/20"
                    }`}
                  >
                    {mod.enabled ? "Desativar" : "Ativar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(mod.path, mod.fileName)}
                    className="rounded-lg border border-white/[0.08] p-1.5 text-[#8D76A7] hover:border-[#FF4D5E]/40 hover:text-[#FF4D5E]"
                    title="Remover arquivo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Loader flags */}
      <SectionCard
        title={t("mods.loaderFlags")}
        action={
          <button
            type="button"
            onClick={saveLoaderFlags}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4F8B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#FF6FA3]"
          >
            <Save className="h-3.5 w-3.5" />
            {t("common.save")}
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <ToggleRow
            label="Z-ROX Controller Hold (Página Compartilhada)"
            badge="LARP_TRAINER=1"
            hint="Pausa D-Pad / A / B / LB / RB no jogo ao navegar menus do trainer Z-ROX."
            checked={draftEnv.trainer}
            onChange={(v) => setDraftEnv((p) => ({ ...p, trainer: v }))}
          />
          <ToggleRow
            label="Boot Limpo (Ignorar todos os Mods)"
            badge="LARP_NO_MODS=1"
            hint="Desativa temporariamente o carregamento de Larp\\mods\\."
            checked={draftEnv.noMods}
            onChange={(v) => setDraftEnv((p) => ({ ...p, noMods: v }))}
          />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label="Nome de Processo Simulado para Mods"
            badge="LARP_HOST_NAME"
            mono
            placeholder="ex: host.exe (opcional)"
            hint="Para mods que verificam GetModuleFileNameW no DllMain."
            value={draftEnv.hostName}
            onChange={(v) => setDraftEnv((p) => ({ ...p, hostName: v }))}
          />
          <TextField
            label="DLL Externa do MFG Unlocker (opcional)"
            badge="LARP_MFG_UNLOCKER_DLL"
            mono
            placeholder="vazio = busca automática em mfg\\"
            value={draftEnv.mfgUnlockerDll}
            onChange={(v) => setDraftEnv((p) => ({ ...p, mfgUnlockerDll: v }))}
          />
        </div>
      </SectionCard>

      {/* Runtime components */}
      <SectionCard title={t("mods.runtimesTitle")}>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {data?.runtimes.map((rt) => (
            <div
              key={rt.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#160D20]/85 p-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {rt.installed ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#29E0D2]" />
                ) : (
                  <XCircle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      rt.required ? "text-[#FF4D5E]" : "text-[#6A5483]"
                    }`}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#E8EDF7]">{rt.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#9883B0]">{rt.details}</div>
                </div>
              </div>
              <StatusPill tone={rt.installed ? "ok" : rt.required ? "error" : "neutral"}>
                {rt.installed
                  ? t("common.installed")
                  : rt.required
                  ? t("common.required")
                  : t("common.optional")}
              </StatusPill>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
