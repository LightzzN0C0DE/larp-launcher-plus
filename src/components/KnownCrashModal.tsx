import { AlertOctagon, Wrench } from "lucide-react";
import type { CrashDiagnosis } from "../lib/types";
import { useI18n } from "../i18n";

/** Big notice for a crash whose cause we already know (out of memory, frame
 *  generation...): says plainly why the game closed and what to do. */
export function KnownCrashModal({
  crash,
  onAction,
  onClose,
}: {
  crash: CrashDiagnosis;
  onAction: (action: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const action = crash.suggestedAction;
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
    >
      <div className="dialog w-full max-w-lg rounded-2xl border-2 border-danger/70 bg-surface p-6 shadow-2xl shadow-danger/20">
        <div className="flex items-center gap-3">
          <AlertOctagon className="h-9 w-9 shrink-0 text-danger" />
          <h2 className="font-display text-xl font-bold text-ink">{t(crash.titleKey)}</h2>
        </div>
        <p className="mt-4 text-[15px] font-medium leading-relaxed text-danger-soft">{crash.cause}</p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
          {t("crash.whatToDo")}
        </p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink-2">
          {crash.fixes.map((fix, i) => (
            <li key={i}>{fix}</li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-raised px-4 py-2 text-sm font-medium text-ink transition hover:bg-raised-2"
          >
            {t("crash.gotIt")}
          </button>
          {action && action !== "zip_logs" && (
            <button
              type="button"
              onClick={() => {
                onAction(action);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
            >
              <Wrench className="h-4 w-4" />
              {t(`crash.action.${action}`)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
