import {
  Play,
  Sliders,
  Gamepad2,
  Puzzle,
  HardDrive,
  Flame,
  DownloadCloud,
  Terminal,
  ExternalLink,
  Globe,
} from "lucide-react";
import { useI18n } from "../i18n";
import type { BuildInfo, PageId, ProcessStatus } from "../lib/types";
import { api } from "../lib/tauri";

const NAV_ITEMS: { id: PageId; labelKey: string; icon: typeof Play }[] = [
  { id: "dashboard", labelKey: "nav.dashboard", icon: Play },
  { id: "settings", labelKey: "nav.settings", icon: Sliders },
  { id: "controls", labelKey: "nav.controls", icon: Gamepad2 },
  { id: "mods", labelKey: "nav.mods", icon: Puzzle },
  { id: "saves", labelKey: "nav.saves", icon: HardDrive },
  { id: "cache", labelKey: "nav.cache", icon: Flame },
  { id: "updater", labelKey: "nav.updater", icon: DownloadCloud },
  { id: "diagnostics", labelKey: "nav.diagnostics", icon: Terminal },
];

export function Sidebar({
  active,
  onSelect,
  build,
  processStatus,
  hasUpdate,
  healthErrors,
}: {
  active: PageId;
  onSelect: (p: PageId) => void;
  build: BuildInfo;
  processStatus: ProcessStatus;
  hasUpdate: boolean;
  healthErrors: number;
}) {
  const { t, lang, setLang } = useI18n();

  return (
    <aside className="flex h-full w-[228px] shrink-0 flex-col border-r border-white/[0.07] bg-[#090C11] select-none">
      {/* Brand header */}
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-4">
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F06449]/35 bg-gradient-to-br from-[#1C2433] to-[#0E131D]">
          <span className="font-display text-base font-bold text-[#F1F3F7]">L</span>
          <span className="absolute right-1.5 bottom-1.5 h-1.5 w-1.5 rounded-full bg-[#F06449]" />
        </div>
        <div className="min-w-0">
          <div className="font-display text-sm font-bold tracking-tight text-[#F1F3F7]">
            {t("app.name")}
          </div>
          <div className="truncate font-mono text-[10.5px] text-[#7D879B]">
            {build.version ? `${build.version} · ${build.channel}` : t("app.subtitle")}
          </div>
        </div>
      </div>

      {/* Navigation rail */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`group relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition ${
                isActive
                  ? "bg-[#161D2B] text-[#F1F3F7]"
                  : "text-[#8B95A8] hover:bg-white/[0.03] hover:text-[#D5DCE8]"
              }`}
            >
              {isActive && (
                <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-[#F06449]" />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? "text-[#F06449]" : "text-[#6B758A] group-hover:text-[#A5AFC2]"
                }`}
              />
              <span className="flex-1 truncate">{t(item.labelKey)}</span>

              {item.id === "dashboard" && healthErrors > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E84855]/20 px-1 font-mono text-[10px] text-[#E84855]">
                  {healthErrors}
                </span>
              )}
              {item.id === "updater" && hasUpdate && (
                <span className="h-2 w-2 rounded-full bg-[#2EC4B6]" />
              )}
              {item.id === "diagnostics" && processStatus.running && (
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#F06449]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer status & language switch */}
      <div className="space-y-2 border-t border-white/[0.06] p-3">
        {processStatus.running && (
          <div className="rounded-lg border border-[#F06449]/30 bg-[#F06449]/10 px-2.5 py-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-[#F06449]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F06449]" />
              {processStatus.mode === "preloading" ? "Preload ativo" : "LARP rodando"}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-[#C8D0DF]">
              PID {processStatus.pid}
              {processStatus.shaderPercent !== null && !processStatus.shaderDone
                ? ` · ${Math.round(processStatus.shaderPercent)}%`
                : ""}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setLang(lang === "pt-BR" ? "en" : "pt-BR")}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#121722] px-2.5 py-1.5 font-mono text-[11px] text-[#9BA5B8] transition hover:border-white/[0.15] hover:text-white"
            title="Switch language / Trocar idioma"
          >
            <Globe className="h-3.5 w-3.5 text-[#2EC4B6]" />
            {lang === "pt-BR" ? "PT-BR" : "EN-US"}
          </button>
          <button
            type="button"
            onClick={() => api.openExternalUrl("https://github.com/gamingwithhomie/larp")}
            className="flex items-center justify-center gap-1 rounded-lg border border-white/[0.07] bg-[#121722] px-2.5 py-1.5 font-mono text-[11px] text-[#9BA5B8] transition hover:border-white/[0.15] hover:text-white"
            title="GitHub: gamingwithhomie/larp"
          >
            GitHub
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </aside>
  );
}
