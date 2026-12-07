import React from "react";
import { FolderOpen } from "lucide-react";

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel-card p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#EDEDEF]">{title}</h3>
          {subtitle && <p className="mt-1 text-[12.5px] leading-snug text-[#84848E]">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function ToggleRow({
  label,
  hint,
  badge,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  badge?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-4 rounded-lg px-3 py-2.5 transition-colors hover:bg-white/[0.03] ${
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-[#EDEDEF]">{label}</span>
          {badge && (
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9A9AA4]">
              {badge}
            </span>
          )}
        </div>
        {hint && <p className="mt-0.5 text-[11.5px] text-[#9A9AA4]">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-[#FF6436]" : "bg-[#3A3A40]"
        }`}
      >
        <span
          className={`block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-[19px]" : "translate-x-[3px]"
          }`}
        />
      </button>
    </label>
  );
}

export function SelectField({
  label,
  hint,
  badge,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  badge?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (val: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#C4C4CC]">{label}</span>
        {badge && (
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9A9AA4]">
            {badge}
          </span>
        )}
      </div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field-control h-9 px-2.5 text-[13px]"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[#161618] text-[#EDEDEF]">
            {opt.label}
          </option>
        ))}
      </select>
      {hint && <p className="text-[11px] text-[#84848E]">{hint}</p>}
    </div>
  );
}

export function TextField({
  label,
  hint,
  badge,
  value,
  placeholder,
  type = "text",
  mono = false,
  onChange,
}: {
  label: string;
  hint?: string;
  badge?: string;
  value: string;
  placeholder?: string;
  type?: "text" | "number";
  mono?: boolean;
  onChange: (val: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#C4C4CC]">{label}</span>
        {badge && (
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9A9AA4]">
            {badge}
          </span>
        )}
      </div>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`field-control h-9 px-3 text-[13px] placeholder:text-[#62626C] ${
          mono ? "font-mono text-xs" : ""
        }`}
      />
      {hint && <p className="text-[11px] text-[#84848E]">{hint}</p>}
    </div>
  );
}

export function PathField({
  label,
  value,
  placeholder,
  onChange,
  onPick,
  onOpen,
  browseLabel = "Selecionar...",
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (val: string) => void;
  onPick: () => void;
  onOpen?: () => void;
  browseLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-[#C4C4CC]">{label}</span>
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="field-control h-9 flex-1 px-3 font-mono text-xs placeholder:text-[#62626C]"
        />
        <button
          type="button"
          onClick={onPick}
          className="h-9 shrink-0 rounded-lg border border-white/[0.1] bg-[#1C1C1F] px-3 text-xs font-medium text-[#EDEDEF] transition hover:bg-[#26262A]"
        >
          {browseLabel}
        </button>
        {onOpen && value.trim() && (
          <button
            type="button"
            onClick={onOpen}
            title="Abrir no Explorer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#1C1C1F] text-[#9A9AA4] transition hover:bg-[#26262A] hover:text-white"
          >
            <FolderOpen className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function StatusPill({
  tone,
  children,
}: {
  tone: "ok" | "warn" | "error" | "info" | "neutral";
  children: React.ReactNode;
}) {
  const cls = {
    ok: "border-[#46C28E]/30 bg-[#46C28E]/10 text-[#46C28E]",
    warn: "border-[#E5A93D]/30 bg-[#E5A93D]/10 text-[#E5A93D]",
    error: "border-[#E5484D]/30 bg-[#E5484D]/10 text-[#E5484D]",
    info: "border-slate-400/30 bg-slate-400/10 text-slate-300",
    neutral: "border-white/10 bg-white/[0.05] text-[#9A9AA4]",
  }[tone];
  return (
    <span
      className={`tabular inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11.5px] font-medium ${cls}`}
    >
      {children}
    </span>
  );
}
