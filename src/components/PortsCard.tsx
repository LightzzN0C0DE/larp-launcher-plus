import { useEffect, useState } from "react";
import { FolderPlus, FileArchive, RefreshCw, CheckCircle2, FolderOpen, X } from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type { PortInfo } from "../lib/types";
import { SectionCard, StatusPill } from "./Field";

/** The larp builds ("ports") on this PC: switch, add a folder, or install one
 *  from a zip downloaded elsewhere. Installing from a release is on each
 *  release below ("Instalar como novo port"). */
export function PortsCard({
  running,
  refreshKey,
  onChanged,
  onError,
  onInfo,
}: {
  running: boolean;
  /** Bumped by the parent after an install, to look again. */
  refreshKey: number;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onInfo: (msg: string) => void;
}) {
  const { t } = useI18n();
  const [ports, setPorts] = useState<PortInfo[] | null>(null);
  const [busy, setBusy] = useState(false);

  const scan = async () => {
    setBusy(true);
    try {
      setPorts(await api.listPorts());
    } catch (e) {
      onError(String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const run = async (f: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await f();
      await onChanged();
      if (ok) onInfo(ok);
      setPorts(await api.listPorts());
    } catch (e) {
      onError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const addFolder = async () => {
    const dir = await api.pickFolder(t("ports.pickFolder"));
    if (dir) await run(() => api.usePort(dir), t("ports.added"));
  };

  const fromZip = async () => {
    const zip = await api.pickFile(t("ports.pickZip"), [{ name: "Zip", extensions: ["zip"] }]);
    if (!zip) return;
    const ok = await api.askYesNo(t("ports.zipWarn"), t("ports.fromZip"));
    if (!ok) return;
    const root = await api.defaultPortsRoot();
    const name = (zip.split(/[\\/]/).pop() ?? "port").replace(/\.zip$/i, "").replace(/[^\w.-]+/g, "-");
    const useDefault = await api.askYesNo(
      `${t("ports.whereDefault")}\n${root}\\${name}\n\n${t("ports.whereOther")}`,
      t("ports.whereTitle")
    );
    const parent = useDefault ? root : await api.pickFolder(t("ports.pickParent"));
    if (!parent) return;
    await run(() => api.installLocalPort(zip, `${parent}\\${name}`), t("ports.installed"));
  };

  return (
    <SectionCard title={t("ports.title")} subtitle={t("ports.subtitle")}>
      <div className="space-y-2">
        {ports !== null && ports.length === 0 && (
          <p className="rounded-lg border border-[#E5A93D]/30 bg-[#E5A93D]/10 px-3 py-2 text-[12.5px] text-[#E5A93D]">
            {t("ports.none")}
          </p>
        )}
        {ports?.map((p) => (
          <div
            key={p.dir}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
              p.active ? "border-[#46C28E]/45 bg-[#46C28E]/[0.06]" : "border-white/[0.07] bg-[#161618]"
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12.5px] font-semibold text-[#EDEDEF]">{p.version}</span>
                {p.channel && <StatusPill tone="neutral">{p.channel}</StatusPill>}
                {p.active && (
                  <StatusPill tone="ok">
                    <CheckCircle2 className="h-3 w-3" />
                    {t("ports.active")}
                  </StatusPill>
                )}
                {!p.saved && !p.active && <StatusPill tone="info">{t("ports.found")}</StatusPill>}
              </div>
              <div className="truncate font-mono text-[11px] text-[#84848E]" title={p.dir}>
                {p.dir}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => api.openPath(p.dir, false)}
                className="rounded-lg border border-white/[0.08] p-1.5 text-[#9A9AA4] hover:text-white"
                title={t("ports.openFolder")}
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
              {!p.active && (
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => run(() => api.usePort(p.dir), `${t("ports.nowUsing")} ${p.version}`)}
                  className="rounded-lg bg-[#FF6436] px-3 py-1.5 text-xs font-semibold text-[#1A0D07] hover:bg-[#FF7A52] disabled:opacity-40"
                >
                  {t("ports.use")}
                </button>
              )}
              {p.saved && !p.active && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api.forgetPort(p.dir))}
                  className="rounded-lg border border-white/[0.08] p-1.5 text-[#9A9AA4] hover:text-white"
                  title={t("ports.forget")}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy || running}
            onClick={addFolder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1F] px-3 py-1.5 text-xs font-medium text-[#EDEDEF] hover:bg-[#26262A] disabled:opacity-40"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#46C28E]" />
            {t("ports.addFolder")}
          </button>
          <button
            type="button"
            disabled={busy || running}
            onClick={fromZip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1C1F] px-3 py-1.5 text-xs font-medium text-[#EDEDEF] hover:bg-[#26262A] disabled:opacity-40"
          >
            <FileArchive className="h-3.5 w-3.5 text-[#46C28E]" />
            {t("ports.fromZip")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={scan}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#9A9AA4] hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
            {t("ports.rescan")}
          </button>
        </div>
      </div>
    </SectionCard>
  );
}
