import { useState } from "react";
import { AlertTriangle, Check, ClipboardCopy, Eye, Send, ShieldCheck } from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type { ReportPreview } from "../lib/types";
import { SectionCard } from "./Field";

/**
 * Opt-in log report. Nothing leaves the PC until the player:
 *  1. clicks "Prepare" (builds the scrubbed JSON locally),
 *  2. reads the exact JSON shown below,
 *  3. ticks the consent box, and
 *  4. clicks "Send".
 */
export function ReportCard({ crashed = false }: { crashed?: boolean }) {
  const { t } = useI18n();
  const [note, setNote] = useState("");
  // Remembered on this PC only, so the player types it once.
  const [contact, setContact] = useState(() => localStorage.getItem("reportContact") ?? "");
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentId, setSentId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const prepare = async () => {
    setBusy(true);
    setError(null);
    setSentId(null);
    setConsent(false);
    try {
      localStorage.setItem("reportContact", contact.trim());
      setPreview(await api.prepareLogReport(note, contact));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!preview || !consent) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.sendLogReport(preview.json, consent);
      setSentId(res.id);
      setPreview(null);
      setConsent(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const copyId = async () => {
    if (!sentId) return;
    try {
      await navigator.clipboard.writeText(sentId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be unavailable; the id is selectable text anyway */
    }
  };

  return (
    <SectionCard title={t("report.title")} subtitle={t("report.subtitle")}>
      <div className="space-y-3 text-xs text-[#C4C4CC]">
        {crashed && !sentId && (
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[#FF6436]/35 bg-[#FF6436]/[0.08] p-4">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#FF6436]" />
            <div className="min-w-[220px] flex-1">
              <p className="text-[13.5px] font-semibold text-[#EDEDEF]">{t("report.crashTitle")}</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-[#C4C4CC]">{t("report.crashBody")}</p>
            </div>
            {!preview && (
              <button
                type="button"
                onClick={prepare}
                disabled={busy}
                className="btn-play h-9 rounded-lg px-4 text-[13px]"
              >
                {t("report.prepare")}
              </button>
            )}
          </div>
        )}
        <div className="rounded-lg border border-[#46C28E]/30 bg-[#46C28E]/[0.06] p-3 leading-relaxed">
          <p className="mb-1 flex items-center gap-1.5 font-semibold text-[#46C28E]">
            <ShieldCheck className="h-4 w-4" /> {t("report.privacyTitle")}
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>{t("report.privacy1")}</li>
            <li>{t("report.privacy2")}</li>
            <li>{t("report.privacy3")}</li>
            <li>{t("report.privacy4")}</li>
          </ul>
        </div>

        <label className="block">
          <span className="mb-1 block text-[#9A9AA4]">{t("report.contactLabel")}</span>
          <input
            value={contact}
            maxLength={64}
            onChange={(e) => setContact(e.target.value)}
            placeholder={t("report.contactPlaceholder")}
            className="w-full rounded-lg border border-white/[0.1] bg-[#161618] p-2 text-xs text-[#EDEDEF] outline-none focus:border-[#46C28E]/60"
          />
          {!contact.trim() && (
            <span className="mt-1 block text-[11px] text-[#E0A44A]">{t("report.contactHint")}</span>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-[#9A9AA4]">{t("report.noteLabel")}</span>
          <textarea
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder={t("report.notePlaceholder")}
            className="w-full rounded-lg border border-white/[0.1] bg-[#161618] p-2 text-xs text-[#EDEDEF] outline-none focus:border-[#46C28E]/60"
          />
        </label>

        <button
          type="button"
          disabled={busy}
          onClick={prepare}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-3 py-2 font-medium hover:bg-[#26262A] disabled:opacity-50"
        >
          <Eye className="h-3.5 w-3.5" />
          {t("report.prepare")}
        </button>

        {preview && (
          <div className="space-y-2">
            <p className="text-[#9A9AA4]">
              {t("report.previewIntro")}{" "}
              <span className="font-mono text-[#EDEDEF]">
                {preview.endpoint ? `${preview.endpoint}/v1/report` : t("report.noEndpoint")}
              </span>{" "}
              ({(preview.bytes / 1024).toFixed(1)} KB)
            </p>
            {!preview.logFound && <p className="text-[#E5A93D]">{t("report.noLog")}</p>}
            <textarea
              readOnly
              value={preview.json}
              rows={14}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0E0E10] p-2 font-mono text-[11px] text-[#C4C4CC]"
            />
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>{t("report.consent")}</span>
            </label>
            <button
              type="button"
              disabled={!consent || busy || !preview.endpoint}
              onClick={send}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6436] px-3.5 py-2 font-semibold text-[#1A0D07] hover:bg-[#FF7A52] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {t("report.send")}
            </button>
          </div>
        )}

        {sentId && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#46C28E]/40 bg-[#46C28E]/10 p-3">
            <span>{t("report.sent")}</span>
            <span className="select-all font-mono text-sm font-bold text-[#EDEDEF]">{sentId}</span>
            <button
              type="button"
              onClick={copyId}
              className="inline-flex items-center gap-1 rounded border border-white/[0.15] px-2 py-1 hover:bg-white/[0.06]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
              {t("report.copy")}
            </button>
          </div>
        )}

        {error && <p className="text-[#FF6436]">{error}</p>}

        <p className="text-[#9A9AA4]">{t("report.readOwn")}</p>
      </div>
    </SectionCard>
  );
}
