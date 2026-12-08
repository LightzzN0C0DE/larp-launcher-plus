import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export interface ToastMessage {
  id: number;
  tone: "ok" | "error" | "info";
  text: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex max-w-md flex-col gap-2">
      {toasts.map((item) => {
        const Icon =
          item.tone === "ok" ? CheckCircle2 : item.tone === "error" ? AlertCircle : Info;
        const color =
          item.tone === "ok"
            ? "border-ok/40 text-ok"
            : item.tone === "error"
            ? "border-danger/45 text-danger"
            : "border-slate-400/35 text-slate-300";
        return (
          <div
            key={item.id}
            className={`anim-slide-in pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-surface/90 px-3.5 py-2.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md ${color}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 text-xs leading-relaxed text-ink">{item.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              className="rounded p-0.5 text-muted hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
