import { AlertTriangle, FileArchive, Wrench, X } from "lucide-react";
import type { CrashDiagnosis } from "../lib/types";
import { useI18n } from "../i18n";

export function CrashBanner({
  crash,
  onAction,
  onZipLogs,
  onDismiss,
}: {
  crash: CrashDiagnosis;
  onAction: (action: string) => void;
  onZipLogs: () => void;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-[#E84855]/35 bg-[#E84855]/[0.08] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#E84855]" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-sm font-semibold text-[#F1F3F7]">
                {t("diag.crashDetected")}
              </h4>
              <span className="rounded bg-[#E84855]/20 px-2 py-0.5 font-mono text-[11px] text-[#FF8B94]">
                exit {crash.exitCode} ({crash.hexCode})
              </span>
              {crash.offset && (
                <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-[#F4B942]">
                  {crash.offset}
                </span>
              )}
            </div>
            <p className="text-[13px] text-[#E6EBF5]">{crash.cause}</p>
            <ul className="list-disc space-y-1 pl-4 text-xs text-[#C6CFDF]">
              {crash.fixes.map((fix, i) => (
                <li key={i}>{fix}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1.5">
              {crash.suggestedAction && crash.suggestedAction !== "zip_logs" && (
                <button
                  type="button"
                  onClick={() => onAction(crash.suggestedAction!)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F06449] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#FF765B]"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Aplicar correção sugerida
                </button>
              )}
              <button
                type="button"
                onClick={onZipLogs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#161D2B] px-3 py-1.5 text-xs font-medium text-[#F1F3F7] transition hover:bg-[#1E2738]"
              >
                <FileArchive className="h-3.5 w-3.5 text-[#2EC4B6]" />
                {t("diag.zipLogs")}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-1 text-[#8B95A8] transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
