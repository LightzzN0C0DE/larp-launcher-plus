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
          <h3 className="font-display text-[15px] font-semibold text-[#F4F0F8]">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-[#9883B0]">{subtitle}</p>}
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
      className={`flex items-center justify-between gap-4 rounded-lg border border-white/[0.05] bg-[#160D20]/70 px-3.5 py-2.5 transition hover:border-white/[0.11] ${
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-[#F4F0F8]">{label}</span>
          {badge && (
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9883B0]">
              {badge}
            </span>
          )}
        </div>
        {hint && <p className="mt-0.5 text-[11.5px] text-[#9883B0]">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-[#FF4F8B]" : "bg-[#332147]"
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
        <span className="text-xs font-medium text-[#D8CBE7]">{label}</span>
        {badge && (
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9883B0]">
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
          <option key={opt.value} value={opt.value} className="bg-[#1A1025] text-[#F4F0F8]">
            {opt.label}
          </option>
        ))}
      </select>
      {hint && <p className="text-[11px] text-[#866EA2]">{hint}</p>}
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
        <span className="text-xs font-medium text-[#D8CBE7]">{label}</span>
        {badge && (
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#9883B0]">
            {badge}
          </span>
        )}
      </div>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`field-control h-9 px-3 text-[13px] placeholder:text-[#5F4A76] ${
          mono ? "font-mono text-xs" : ""
        }`}
      />
      {hint && <p className="text-[11px] text-[#866EA2]">{hint}</p>}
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
      <span className="text-xs font-medium text-[#D8CBE7]">{label}</span>
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="field-control h-9 flex-1 px-3 font-mono text-xs placeholder:text-[#5F4A76]"
        />
        <button
          type="button"
          onClick={onPick}
          className="h-9 shrink-0 rounded-lg border border-white/[0.1] bg-[#241634] px-3 text-xs font-medium text-[#F4F0F8] transition hover:bg-[#301E44]"
        >
          {browseLabel}
        </button>
        {onOpen && value.trim() && (
          <button
            type="button"
            onClick={onOpen}
            title="Abrir no Explorer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#241634] text-[#9883B0] transition hover:bg-[#301E44] hover:text-white"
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
    ok: "border-[#29E0D2]/30 bg-[#29E0D2]/10 text-[#29E0D2]",
    warn: "border-[#FFB347]/30 bg-[#FFB347]/10 text-[#FFB347]",
    error: "border-[#FF4D5E]/30 bg-[#FF4D5E]/10 text-[#FF4D5E]",
    info: "border-sky-400/30 bg-sky-400/10 text-sky-300",
    neutral: "border-white/10 bg-white/[0.05] text-[#9883B0]",
  }[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${cls}`}
    >
      {children}
    </span>
  );
}
