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
    <aside className="flex h-full w-[228px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0A0614]/90 select-none">
      {/* Brand header */}
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-4">
        <div className="brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
          <span className="font-display text-xl font-black">L</span>
        </div>
        <div className="min-w-0">
          <div className="font-display text-sm font-bold tracking-tight text-[#F4F0F8]">
            {t("app.name")} <span className="title-sunset">Plus</span>
          </div>
          <div className="truncate font-mono text-[10.5px] text-[#8A74A4]">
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
                  ? "nav-item-active"
                  : "text-[#9883B0] hover:bg-white/[0.03] hover:text-[#DED2EB]"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? "text-[#FF4F8B]" : "text-[#796194] group-hover:text-[#B29EC9]"
                }`}
              />
              <span className="flex-1 truncate">{t(item.labelKey)}</span>

              {item.id === "dashboard" && healthErrors > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF4D5E]/20 px-1 font-mono text-[10px] text-[#FF4D5E]">
                  {healthErrors}
                </span>
              )}
              {item.id === "updater" && hasUpdate && (
                <span className="h-2 w-2 rounded-full bg-[#29E0D2]" />
              )}
              {item.id === "diagnostics" && processStatus.running && (
                <span className="h-2 w-2 live-dot rounded-full bg-[#FF4F8B]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer status & language switch */}
      <div className="space-y-2 border-t border-white/[0.06] p-3">
        {processStatus.running && (
          <div className="rounded-lg border border-[#FF4F8B]/30 bg-[#FF4F8B]/10 px-2.5 py-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-[#FF4F8B]">
              <span className="h-1.5 w-1.5 live-dot rounded-full bg-[#FF4F8B]" />
              {processStatus.mode === "preloading" ? "Preload ativo" : "LARP rodando"}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-[#D2C4E3]">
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
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#190F25] px-2.5 py-1.5 font-mono text-[11px] text-[#A894BF] transition hover:border-white/[0.15] hover:text-white"
            title="Switch language / Trocar idioma"
          >
            <Globe className="h-3.5 w-3.5 text-[#29E0D2]" />
            {lang === "pt-BR" ? "PT-BR" : "EN-US"}
          </button>
          <button
            type="button"
            onClick={() => api.openExternalUrl("https://github.com/larpcity/larp")}
            className="flex items-center justify-center gap-1 rounded-lg border border-white/[0.07] bg-[#190F25] px-2.5 py-1.5 font-mono text-[11px] text-[#A894BF] transition hover:border-white/[0.15] hover:text-white"
            title="GitHub: larpcity/larp"
          >
            GitHub
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </aside>
  );
}
