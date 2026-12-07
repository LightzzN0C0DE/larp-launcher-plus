import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type { LauncherRelease } from "../lib/types";
import { StatusPill } from "./Field";

/** The launcher's own releases (LARP Launcher Plus), newest first, with notes. */
export function LauncherReleases() {
  const { t } = useI18n();
  const [list, setList] = useState<LauncherRelease[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    api
      .listLauncherReleases()
      .then(setList)
      .catch((e) => setError(String(e)));
  }, []);

  if (error) return <p className="text-xs text-[#E5A93D]">{t("launcher.listError")} {error}</p>;
  if (!list) return <p className="text-xs text-[#84848E]">{t("launcher.loading")}</p>;

  return (
    <div className="space-y-1.5">
      {list.map((r, i) => {
        const expanded = open === r.version || (open === null && i === 0);
        return (
          <div key={r.version} className="rounded-lg border border-white/[0.07] bg-[#161618] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12.5px] font-semibold text-[#EDEDEF]">{r.version}</span>
                {i === 0 && <StatusPill tone="ok">{t("launcher.latest")}</StatusPill>}
                {r.current && <StatusPill tone="info">{t("launcher.thisOne")}</StatusPill>}
                <span className="font-mono text-[11px] text-[#84848E]">{r.publishedAt.slice(0, 10)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? "" : r.version)}
                  className="text-xs font-medium text-[#46C28E] hover:underline"
                >
                  {expanded ? t("launcher.hideNotes") : t("launcher.showNotes")}
                </button>
                <button
                  type="button"
                  onClick={() => api.openExternalUrl(r.url)}
                  className="rounded p-1 text-[#9A9AA4] hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {expanded && (
              <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#C4C4CC]">
                {r.notes || r.name}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}
