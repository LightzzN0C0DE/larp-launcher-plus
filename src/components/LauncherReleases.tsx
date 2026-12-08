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

  if (error) return <p className="text-xs text-warn">{t("launcher.listError")} {error}</p>;
  if (!list) return <p className="text-xs text-muted-2">{t("launcher.loading")}</p>;

  return (
    <div className="space-y-1.5">
      {list.map((r, i) => {
        const expanded = open === r.version || (open === null && i === 0);
        return (
          <div key={r.version} className="rounded-lg border border-white/[0.07] bg-surface px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12.5px] font-semibold text-ink">{r.version}</span>
                {i === 0 && <StatusPill tone="ok">{t("launcher.latest")}</StatusPill>}
                {r.current && <StatusPill tone="info">{t("launcher.thisOne")}</StatusPill>}
                <span className="font-mono text-[11px] text-muted-2">{r.publishedAt.slice(0, 10)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? "" : r.version)}
                  className="text-xs font-medium text-ok hover:underline"
                >
                  {expanded ? t("launcher.hideNotes") : t("launcher.showNotes")}
                </button>
                <button
                  type="button"
                  onClick={() => api.openExternalUrl(r.url)}
                  className="rounded p-1 text-muted hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {expanded && (
              <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink-2">
                {r.notes || r.name}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}
