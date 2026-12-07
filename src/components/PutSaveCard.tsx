import { useState } from "react";
import { Download, FileArchive, FolderInput } from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import { SectionCard } from "./Field";

/** "Put this save in my game": pick a save zip or folder; the launcher finds
 *  where the active port keeps saves, backs up, and replaces only the slots
 *  the save brings. */
export function PutSaveCard({
  onDone,
  onNotify,
}: {
  onDone: () => Promise<void>;
  onNotify: (tone: "ok" | "error" | "info", text: string) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  const put = async (path: string | null) => {
    if (!path) return;
    setBusy(true);
    try {
      const plan = await api.inspectSaveImport(path);
      const slots = plan.containers.join(", ");
      const replaced = plan.replaces.length
        ? `${t("putSave.replaces")} ${plan.replaces.join(", ")}\n`
        : "";
      const ok = await api.askYesNo(
        `${t("putSave.found")} ${slots}\n${replaced}` +
          (plan.hasStorage ? `${t("putSave.storage")}\n` : "") +
          `\n${t("putSave.where")}\n${plan.target}\n\n${t("putSave.backupFirst")}`,
        t("putSave.confirmTitle")
      );
      if (!ok) return;
      const backup = await api.applySaveImport(path);
      await onDone();
      onNotify("ok", backup ? `${t("putSave.done")} ${t("putSave.backupMade")} ${backup}` : t("putSave.done"));
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title={t("putSave.title")} subtitle={t("putSave.subtitle")}>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () =>
            put(await api.pickFile(t("putSave.pickZip"), [{ name: "Zip", extensions: ["zip"] }]))
          }
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-4 py-2 text-xs font-semibold text-[#1A0D07] hover:bg-[#FF7A52] disabled:opacity-40"
        >
          <FileArchive className="h-3.5 w-3.5" />
          {t("putSave.fromZip")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => put(await api.pickFolder(t("putSave.pickFolder")))}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1F] px-4 py-2 text-xs font-medium text-[#EDEDEF] hover:bg-[#26262A] disabled:opacity-40"
        >
          <FolderInput className="h-3.5 w-3.5 text-[#46C28E]" />
          {t("putSave.fromFolder")}
        </button>
        {busy && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#84848E]">
            <Download className="h-3.5 w-3.5 animate-pulse" />
            {t("putSave.working")}
          </span>
        )}
      </div>
    </SectionCard>
  );
}
