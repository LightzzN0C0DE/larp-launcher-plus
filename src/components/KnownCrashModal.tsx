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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border-2 border-[#E5484D]/70 bg-[#18181B] p-6 shadow-2xl shadow-[#E5484D]/20">
        <div className="flex items-center gap-3">
          <AlertOctagon className="h-9 w-9 shrink-0 text-[#E5484D]" />
          <h2 className="font-display text-xl font-bold text-[#EDEDEF]">{t(crash.titleKey)}</h2>
        </div>
        <p className="mt-4 text-[15px] font-medium leading-relaxed text-[#F4C9CA]">{crash.cause}</p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-[#9A9AA4]">
          {t("crash.whatToDo")}
        </p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-[#DADAE0]">
          {crash.fixes.map((fix, i) => (
            <li key={i}>{fix}</li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-[#1C1C1F] px-4 py-2 text-sm font-medium text-[#EDEDEF] transition hover:bg-[#26262A]"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-4 py-2 text-sm font-semibold text-[#1A0D07] transition hover:bg-[#FF7A52]"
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
