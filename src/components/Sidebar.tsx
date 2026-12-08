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
import { useLayoutEffect, useRef, useState } from "react";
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
  // One highlight that slides to the active item.
  const navRef = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<{ y: number; shown: boolean }>({ y: 0, shown: false });
  useLayoutEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>(`[data-nav="${active}"]`);
    if (!nav || !el) return setIndicator((p) => ({ ...p, shown: false }));
    setIndicator({ y: el.offsetTop, shown: true });
  }, [active, lang]);

  const item = (it: NavItem) => {
    const Icon = it.icon;
    const isActive = active === it.id;
    return (
      <button
        key={it.id}
        data-nav={it.id}
        type="button"
        onClick={() => onSelect(it.id)}
        aria-current={isActive ? "page" : undefined}
        className={`group relative z-[1] flex h-9 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[13px] font-medium ${
          isActive ? "nav-item-active" : "text-muted hover:bg-white/[0.03] hover:text-ink"
        }`}
      >
        <Icon
          strokeWidth={1.75}
          className={`h-[17px] w-[17px] shrink-0 transition-[color,transform] duration-200 group-hover:scale-110 ${
            isActive ? "" : "text-dim group-hover:text-muted"
          }`}
        />
        <span className="flex-1 truncate">{t(it.labelKey)}</span>
        {it.id === "dashboard" && healthErrors > 0 && (
          <span className="tabular rounded-md bg-danger/15 px-1.5 text-[11px] font-semibold text-danger-ink">
            {healthErrors}
          </span>
        )}
        {it.id === "updater" && hasUpdate && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
        {it.id === "diagnostics" && processStatus.running && (
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" />
        )}
      </button>
    );
  };

  return (
    <aside className="sidebar flex h-full w-[236px] shrink-0 flex-col border-r border-white/[0.06] select-none">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <div className="brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[16px] font-bold">
          L
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-[15px] font-semibold tracking-[-0.02em] text-ink">
            {t("app.name")} <span className="text-muted">Plus</span>
          </div>
          <div className="truncate text-[11.5px] text-dim">
            {build.version ? `${build.version} · ${build.channel}` : t("app.subtitle")}
          </div>
        </div>
      </div>

      <nav ref={navRef} className="relative mx-3 flex-1 overflow-y-auto">
        <div
          aria-hidden
          className="nav-indicator"
          style={{ transform: `translateY(${indicator.y}px)`, opacity: indicator.shown ? 1 : 0 }}
        />
        <div className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-dim">
          {lang === "pt-BR" ? "Jogo" : "Game"}
        </div>
        <div className="space-y-0.5">{NAV_MAIN.map(item)}</div>
        <div className="mb-1.5 mt-6 px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-dim">
          {lang === "pt-BR" ? "Ferramentas" : "Tools"}
        </div>
        <div className="space-y-0.5">{NAV_TOOLS.map(item)}</div>
      </nav>

      <div className="space-y-3 px-3 pb-4 pt-3">
        {processStatus.running && (
          <div className="anim-pop rounded-xl bg-surface px-3 py-2.5 ring-1 ring-accent/20 shadow-[0_10px_30px_-18px_rgba(255,100,54,0.6)]">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" />
              {processStatus.mode === "preloading" ? "Preload" : t("app.running")}
            </div>
            <div className="tabular mt-0.5 truncate text-[11.5px] text-muted-2">
              PID {processStatus.pid}
              {processStatus.shaderPercent !== null && !processStatus.shaderDone
                ? ` · ${Math.round(processStatus.shaderPercent)}%`
                : ""}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 border-t border-white/[0.06] pt-3 text-[12px] text-muted-2">
          <button
            type="button"
            onClick={() => setLang(lang === "pt-BR" ? "en" : "pt-BR")}
            className="rounded-md px-2 py-1 font-medium transition-colors hover:bg-white/[0.04] hover:text-ink"
            title="Switch language / Trocar idioma"
          >
            {lang === "pt-BR" ? "PT-BR" : "EN"}
          </button>
          <span className="text-edge">·</span>
          <button
            type="button"
            onClick={() => api.openExternalUrl("https://github.com/larpcity/larp")}
            className="flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors hover:bg-white/[0.04] hover:text-ink"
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
