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
} from "lucide-react";
import { useI18n } from "../i18n";
import type { BuildInfo, PageId, ProcessStatus } from "../lib/types";
import { api } from "../lib/tauri";

type NavItem = { id: PageId; labelKey: string; icon: typeof Play };

const NAV_MAIN: NavItem[] = [
  { id: "dashboard", labelKey: "nav.dashboard", icon: Play },
  { id: "settings", labelKey: "nav.settings", icon: Sliders },
  { id: "controls", labelKey: "nav.controls", icon: Gamepad2 },
  { id: "mods", labelKey: "nav.mods", icon: Puzzle },
  { id: "saves", labelKey: "nav.saves", icon: HardDrive },
];
const NAV_TOOLS: NavItem[] = [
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

  const item = (it: NavItem) => {
    const Icon = it.icon;
    const isActive = active === it.id;
    return (
      <button
        key={it.id}
        type="button"
        onClick={() => onSelect(it.id)}
        aria-current={isActive ? "page" : undefined}
        className={`group flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] font-medium transition-colors ${
          isActive ? "nav-item-active" : "text-[#9A9AA4] hover:bg-white/[0.035] hover:text-[#EDEDEF]"
        }`}
      >
        <Icon
          strokeWidth={1.75}
          className={`h-[17px] w-[17px] shrink-0 ${isActive ? "" : "text-[#62626C] group-hover:text-[#9A9AA4]"}`}
        />
        <span className="flex-1 truncate">{t(it.labelKey)}</span>
        {it.id === "dashboard" && healthErrors > 0 && (
          <span className="tabular rounded-md bg-[#E5484D]/15 px-1.5 text-[11px] font-semibold text-[#F07A7D]">
            {healthErrors}
          </span>
        )}
        {it.id === "updater" && hasUpdate && <span className="h-1.5 w-1.5 rounded-full bg-[#FF6436]" />}
        {it.id === "diagnostics" && processStatus.running && (
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-[#FF6436]" />
        )}
      </button>
    );
  };

  return (
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-white/[0.06] bg-[#0E0E10] select-none">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <div className="brand-mark flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[15px] font-bold">
          L
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-[14px] font-semibold tracking-[-0.01em] text-[#EDEDEF]">
            {t("app.name")} <span className="text-[#9A9AA4]">Plus</span>
          </div>
          <div className="truncate text-[11.5px] text-[#62626C]">
            {build.version ? `${build.version} · ${build.channel}` : t("app.subtitle")}
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3">
        <div className="space-y-0.5">{NAV_MAIN.map(item)}</div>
        <div className="mb-1.5 mt-5 px-3 text-[11px] font-medium text-[#62626C]">
          {lang === "pt-BR" ? "Ferramentas" : "Tools"}
        </div>
        <div className="space-y-0.5">{NAV_TOOLS.map(item)}</div>
      </nav>

      <div className="space-y-3 px-3 pb-4 pt-3">
        {processStatus.running && (
          <div className="rounded-lg bg-[#161618] px-3 py-2.5 ring-1 ring-white/[0.06]">
            <div className="flex items-center gap-2 text-[12px] font-medium text-[#EDEDEF]">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-[#FF6436]" />
              {processStatus.mode === "preloading" ? "Preload" : t("app.running")}
            </div>
            <div className="tabular mt-0.5 truncate text-[11.5px] text-[#84848E]">
              PID {processStatus.pid}
              {processStatus.shaderPercent !== null && !processStatus.shaderDone
                ? ` · ${Math.round(processStatus.shaderPercent)}%`
                : ""}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 border-t border-white/[0.06] pt-3 text-[12px] text-[#84848E]">
          <button
            type="button"
            onClick={() => setLang(lang === "pt-BR" ? "en" : "pt-BR")}
            className="rounded-md px-2 py-1 font-medium transition-colors hover:bg-white/[0.04] hover:text-[#EDEDEF]"
            title="Switch language / Trocar idioma"
          >
            {lang === "pt-BR" ? "PT-BR" : "EN"}
          </button>
          <span className="text-[#3A3A40]">·</span>
          <button
            type="button"
            onClick={() => api.openExternalUrl("https://github.com/larpcity/larp")}
            className="flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors hover:bg-white/[0.04] hover:text-[#EDEDEF]"
            title="github.com/larpcity/larp"
          >
            larp
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </aside>
  );
}
