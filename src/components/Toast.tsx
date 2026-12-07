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
            ? "border-[#2EC4B6]/40 text-[#2EC4B6]"
            : item.tone === "error"
            ? "border-[#E84855]/45 text-[#E84855]"
            : "border-sky-400/35 text-sky-300";
        return (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[#111722]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur ${color}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 text-xs leading-relaxed text-[#F1F3F7]">{item.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              className="rounded p-0.5 text-[#8B95A8] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
