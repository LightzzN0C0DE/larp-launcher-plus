import { useState } from "react";
import {
  Save,
  Download,
  Upload,
  Sparkles,
  Plus,
  Trash2,
  Info,
  Sun,
} from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type { LauncherConfig, NativeLarpSettings } from "../lib/types";
import { SectionCard, SelectField, TextField, ToggleRow } from "../components/Field";

type SubTab = "video" | "perf" | "overlay" | "amd" | "share";

export function SettingsPage({
  config,
  native,
  onSaveAll,
  onImportComplete,
  onNotify,
}: {
  config: LauncherConfig;
  native: NativeLarpSettings;
  onSaveAll: (nextCfg: LauncherConfig, nextNative: NativeLarpSettings) => Promise<void>;
  onImportComplete: () => Promise<void>;
  onNotify: (tone: "ok" | "error" | "info", text: string) => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<SubTab>("video");
  const [draftCfg, setDraftCfg] = useState<LauncherConfig>(config);
  const [draftNative, setDraftNative] = useState<NativeLarpSettings>(native);
  const [saving, setSaving] = useState(false);
  const [newEnvKey, setNewEnvKey] = useState("");
  const [newEnvVal, setNewEnvVal] = useState("");

  const setN = <K extends keyof NativeLarpSettings>(key: K, val: NativeLarpSettings[K]) =>
    setDraftNative((prev) => ({ ...prev, [key]: val }));

  const setE = <K extends keyof LauncherConfig["envOptions"]>(
    key: K,
    val: LauncherConfig["envOptions"][K]
  ) =>
    setDraftCfg((prev) => ({
      ...prev,
      envOptions: { ...prev.envOptions, [key]: val },
    }));

  const setAmd = <K extends keyof LauncherConfig["amdOptions"]>(
    key: K,
    val: LauncherConfig["amdOptions"][K]
  ) =>
    setDraftCfg((prev) => ({
      ...prev,
      amdOptions: { ...prev.amdOptions, [key]: val },
    }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveAll(draftCfg, draftNative);
      onNotify("ok", "Configurações salvas em settings.ini, menu_style.ini e launcher.");
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setSaving(false);
    }
  };

  const applyVramPreset = (tier: "6gb" | "8gb" | "12gb" | "16gb") => {
    if (tier === "6gb") {
      setDraftCfg((p) => ({
        ...p,
        consoleProfile: "series-s",
        envOptions: { ...p.envOptions, streamBudgetMb: 1500, keptMipsMb: 256 },
      }));
      setDraftNative((p) => ({
        ...p,
        upscalerMode: "performance",
        textureDetail: "2 levels down",
      }));
    } else if (tier === "8gb") {
      setDraftCfg((p) => ({
        ...p,
        consoleProfile: "series-s",
        envOptions: { ...p.envOptions, streamBudgetMb: 2500, keptMipsMb: 512 },
      }));
      setDraftNative((p) => ({
        ...p,
        upscalerMode: "quality",
        textureDetail: "default",
      }));
    } else if (tier === "12gb") {
      setDraftCfg((p) => ({
        ...p,
        consoleProfile: "series-s",
        envOptions: { ...p.envOptions, streamBudgetMb: 3000, keptMipsMb: 512 },
      }));
      setDraftNative((p) => ({
        ...p,
        upscalerMode: "quality",
        textureDetail: "full",
      }));
    } else {
      setDraftCfg((p) => ({
        ...p,
        consoleProfile: "series-x",
        envOptions: { ...p.envOptions, streamBudgetMb: null, keptMipsMb: null },
      }));
      setDraftNative((p) => ({
        ...p,
        upscalerMode: "quality",
        textureDetail: "full",
      }));
    }
    onNotify("info", `Preset ${tier.toUpperCase()} preenchido — clique em Salvar alterações.`);
  };

  const applyNvidiaShadowFix = () => {
    setDraftNative((p) => ({
      ...p,
      directionalScreenSpaceShadowQuality: "0",
      rtDirectionalShadows: "low",
      rtLocalShadows: "low",
      shadowSoftShadows: "low",
    }));
    onNotify("info", "Fix de sombras pixeladas NVIDIA preenchido — clique em Salvar alterações.");
  };

  const handleExport = async () => {
    const dest = await api.saveFile("Exportar F10 Settings", "larp-settings-export.ini", [
      { name: "INI", extensions: ["ini"] },
    ]);
    if (!dest) return;
    try {
      await onSaveAll(draftCfg, draftNative);
      await api.exportSettingsFile(dest);
      onNotify("ok", `Configurações exportadas para ${dest}`);
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const handleImport = async () => {
    const src = await api.pickFile("Importar larp-settings-export.ini", [
      { name: "INI", extensions: ["ini"] },
    ]);
    if (!src) return;
    try {
      const [newNative, , count] = await api.importSettingsFile(src);
      setDraftNative(newNative);
      await onImportComplete();
      onNotify("ok", `Importadas ${count} configurações do arquivo F10.`);
    } catch (e) {
      onNotify("error", String(e));
    }
  };

  const addCustomEnv = () => {
    const k = newEnvKey.trim();
    if (!k) return;
    setDraftCfg((p) => ({
      ...p,
      customEnv: { ...p.customEnv, [k]: newEnvVal.trim() },
    }));
    setNewEnvKey("");
    setNewEnvVal("");
  };

  const removeCustomEnv = (k: string) => {
    setDraftCfg((p) => {
      const next = { ...p.customEnv };
      delete next[k];
      return { ...p, customEnv: next };
    });
  };

  return (
    <div className="space-y-5">
      {/* Header + Save button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="title-sunset font-display text-2xl font-bold">{t("settings.title")}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#9883B0]">
            <Info className="h-3.5 w-3.5 shrink-0 text-[#29E0D2]" />
            {t("settings.hybridNote")}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#FF4F8B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#FF6FA3] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "..." : t("common.save")}
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-white/[0.07] pb-2">
        {(
          [
            ["video", "settings.tab.video"],
            ["perf", "settings.tab.perf"],
            ["overlay", "settings.tab.overlay"],
            ["amd", "settings.tab.amd"],
            ["share", "settings.tab.share"],
          ] as [SubTab, string][]
        ).map(([id, key]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === id
                ? "bg-[#261737] text-[#F4F0F8] ring-1 ring-[#FF4F8B]/45"
                : "text-[#9883B0] hover:bg-white/[0.04] hover:text-[#E5D9F3]"
            }`}
          >
            {t(key)}
          </button>
        ))}
      </div>

      {/* TAB: VIDEO & UPSCALING */}
      {tab === "video" && (
        <div className="space-y-5">
          <SectionCard
            title="Saída, Upscaling & Frame Generation"
            subtitle="Gravado em data\\7952987A\\settings.ini e menu_style.ini — continua editável no F10 em tempo real."
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SelectField
                label="Resolução de Saída"
                badge="settings.ini"
                value={draftNative.resolution}
                onChange={(v) => setN("resolution", v)}
                options={[
                  { value: "default", label: "Padrão do Console (4K X / 1080p S)" },
                  { value: "3840x2160", label: "3840x2160 (4K)" },
                  { value: "2560x1440", label: "2560x1440 (1440p)" },
                  { value: "1920x1080", label: "1920x1080 (1080p)" },
                  { value: "1664x936", label: "1664x936 (936p)" },
                  { value: "1280x720", label: "1280x720 (720p)" },
                  { value: "3440x1440", label: "3440x1440 (21:9 Ultrawide)" },
                  { value: "5120x1440", label: "5120x1440 (32:9 Super Ultrawide)" },
                ]}
              />
              <SelectField
                label="Modo de Janela"
                badge="menu_style.ini"
                value={draftNative.menuDisplayMode}
                onChange={(v) => setN("menuDisplayMode", v)}
                options={[
                  { value: "windowed", label: "Padrão: Modo Janela (Windowed)" },
                  { value: "borderless", label: "Tela Cheia sem Bordas (Borderless)" },
                ]}
              />
              <SelectField
                label="Limite de FPS"
                badge="settings.ini"
                value={draftNative.frameRate}
                onChange={(v) => setN("frameRate", v)}
                options={[
                  { value: "default", label: "Padrão do jogo (30)" },
                  { value: "30", label: "30 FPS" },
                  { value: "40", label: "40 FPS" },
                  { value: "60", label: "60 FPS" },
                ]}
              />
              <SelectField
                label="Upscaler"
                badge="settings.ini"
                value={draftNative.upscaler}
                onChange={(v) => setN("upscaler", v)}
                options={[
                  { value: "default", label: "Automático (DLSS ou FSR)" },
                  { value: "dlss", label: "NVIDIA DLSS" },
                  { value: "fsr", label: "AMD FSR (3.1 / 4)" },
                  { value: "dittosr", label: "DittoSR" },
                  { value: "off", label: "Desligado (nativo do jogo)" },
                ]}
              />
              <SelectField
                label="Modo / Escala do Upscaler"
                badge="settings.ini"
                value={draftNative.upscalerMode}
                onChange={(v) => setN("upscalerMode", v)}
                options={[
                  { value: "default", label: "Padrão (Performance)" },
                  { value: "native", label: "Native / DLAA (1.0x — evitar no Series S)" },
                  { value: "ultra quality", label: "Ultra Quality (0.77x)" },
                  { value: "quality", label: "Quality (0.67x)" },
                  { value: "balanced", label: "Balanced (0.58x)" },
                  { value: "performance", label: "Performance (0.50x)" },
                  { value: "ultra performance", label: "Ultra Performance (0.33x)" },
                ]}
              />
              <SelectField
                label="Nitidez (Sharpening)"
                badge="settings.ini"
                value={draftNative.upscalerSharpening}
                onChange={(v) => setN("upscalerSharpening", v)}
                options={[
                  { value: "default", label: "Padrão (off)" },
                  { value: "off", label: "Desligado" },
                  ...["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9", "1"].map(
                    (v) => ({ value: v, label: v })
                  ),
                ]}
              />
              <SelectField
                label="Frame Generation"
                badge="settings.ini"
                value={draftNative.frameGeneration}
                onChange={(v) => setN("frameGeneration", v)}
                options={[
                  { value: "default", label: "Padrão (off)" },
                  { value: "off", label: "Desligado" },
                  { value: "2x", label: "2x" },
                  { value: "3x", label: "3x (MFG / MVFG)" },
                  { value: "4x", label: "4x (MFG / MVFG)" },
                  { value: "5x", label: "5x (MFG / MVFG)" },
                  { value: "6x", label: "6x (MFG / MVFG)" },
                ]}
              />
              <SelectField
                label="Gerador de Quadros"
                badge="settings.ini"
                value={draftNative.frameGenerator}
                onChange={(v) => setN("frameGenerator", v)}
                options={[
                  { value: "default", label: "Automático (DLSS ou FSR)" },
                  { value: "dlss", label: "NVIDIA DLSS-G" },
                  { value: "fsr", label: "AMD FSR FG" },
                  { value: "mvfg", label: "MVFG (Motion-Vector — qualquer GPU)" },
                  { value: "ditto", label: "DittoSR FG" },
                ]}
              />
              <SelectField
                label="Backend DLSS FG"
                badge="menu_style.ini"
                value={draftNative.menuFgBackend}
                onChange={(v) => setN("menuFgBackend", v)}
                options={[
                  { value: "ngx", label: "NGX (nativo do LARP)" },
                  { value: "streamline", label: "NVIDIA Streamline (requer bin\\streamline)" },
                ]}
              />
              <SelectField
                label="NVIDIA Reflex"
                badge="settings.ini"
                value={draftNative.reflex}
                onChange={(v) => setN("reflex", v)}
                options={[
                  { value: "default", label: "Padrão (on)" },
                  { value: "off", label: "Desligado" },
                  { value: "on", label: "Ativado" },
                  { value: "boost", label: "Ativado + Boost" },
                ]}
              />
              <SelectField
                label="Detalhe de Texturas"
                badge="settings.ini"
                value={draftNative.textureDetail}
                onChange={(v) => setN("textureDetail", v)}
                options={[
                  { value: "default", label: "Padrão (full)" },
                  { value: "full", label: "Completo (full)" },
                  { value: "1 level down", label: "-1 nível (economiza ~75% VRAM mip)" },
                  { value: "2 levels down", label: "-2 níveis (GPUs 6–8 GB)" },
                ]}
              />
              <SelectField
                label="Exposição (EV)"
                badge="settings.ini"
                value={draftNative.exposure}
                onChange={(v) => setN("exposure", v)}
                options={[
                  { value: "default", label: "Padrão (0.0 EV)" },
                  ...[
                    "-2.0",
                    "-1.5",
                    "-1.0",
                    "-0.75",
                    "-0.5",
                    "-0.25",
                    "0.0",
                    "+0.25",
                    "+0.5",
                    "+0.75",
                    "+1.0",
                    "+1.5",
                    "+2.0",
                  ].map((v) => ({ value: v, label: `${v} EV` })),
                ]}
              />
              <SelectField
                label="Motion Blur"
                badge="settings.ini"
                value={draftNative.motionBlur}
                onChange={(v) => setN("motionBlur", v)}
                options={[
                  { value: "default", label: "Padrão do jogo" },
                  { value: "off", label: "Desligado" },
                  { value: "on", label: "Ativado" },
                ]}
              />
              <SelectField
                label="HUD Ultrawide (Posição)"
                badge="settings.ini"
                value={draftNative.hudPlacement}
                onChange={(v) => setN("hudPlacement", v)}
                options={[
                  { value: "default", label: "Padrão (centered)" },
                  { value: "centered", label: "Centralizado (16:9)" },
                  { value: "screen edges", label: "Bordas da tela" },
                ]}
              />
              <SelectField
                label="Escala do Radar/HUD"
                badge="settings.ini"
                value={draftNative.hudScale}
                onChange={(v) => setN("hudScale", v)}
                options={[
                  { value: "default", label: "Padrão (100%)" },
                  { value: "50%", label: "50%" },
                  { value: "75%", label: "75%" },
                  { value: "100%", label: "100%" },
                  { value: "125%", label: "125%" },
                  { value: "150%", label: "150%" },
                ]}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ToggleRow
                label="MFG Unlocker (2x–6x)"
                badge="menu_style.ini"
                hint="Ativa unlocker nativo em RTX 40/50 ou winmm.dll externo + Streamline em RTX 20/30."
                checked={draftNative.menuMfgUnlocker === "1"}
                onChange={(v) => setN("menuMfgUnlocker", v ? "1" : "0")}
              />
              <ToggleRow
                label="Excluir HUD do Frame Generation"
                badge="LARP_FG_HUDLESS"
                hint="Evita distorção na interface/minimapa durante DLSS-G e FSR FG."
                checked={draftCfg.envOptions.fgHudless}
                onChange={(v) => setE("fgHudless", v)}
              />
              <ToggleRow
                label="Pacing Suavizado de Frame Gen"
                badge="LARP_FG_PACE_MADE"
                hint="Evita micro-judder alternado entre quadros reais e gerados."
                checked={draftCfg.envOptions.fgPaceMade}
                onChange={(v) => setE("fgPaceMade", v)}
              />
              <ToggleRow
                label="Iniciar em Primeira Pessoa (F7)"
                badge="settings.ini"
                checked={draftNative.firstPerson === "on"}
                onChange={(v) => setN("firstPerson", v ? "on" : "off")}
              />
              <ToggleRow
                label="Esticar imagem na janela (Stretch)"
                badge="menu_style.ini"
                hint="Remove barras pretas em monitores não-16:9."
                checked={draftNative.menuStretch === "1"}
                onChange={(v) => setN("menuStretch", v ? "1" : "0")}
              />
              <ToggleRow
                label="Desativar Tearing (Borderless)"
                badge="LARP_NO_TEARING=1"
                hint="Remove faixa de tearing no modo borderless/direct-flip (deixe desligado com VRR/G-Sync)."
                checked={draftCfg.envOptions.noTearing}
                onChange={(v) => setE("noTearing", v)}
              />
            </div>
          </SectionCard>

          {/* HDR10 + Intro/Bink + NVIDIA Shadow Fix */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SectionCard title="HDR10 & Vídeos de Abertura">
              <div className="space-y-3">
                <ToggleRow
                  label="HDR10 Nativo"
                  badge="LARP_HDR=1"
                  hint="Requer HDR ativado no Windows."
                  checked={draftCfg.envOptions.hdr}
                  onChange={(v) => setE("hdr", v)}
                />
                {draftCfg.envOptions.hdr && (
                  <div className="grid grid-cols-2 gap-3">
                    <TextField
                      label="Pico de Brilho (Nits)"
                      badge="LARP_HDR_MAX_NITS"
                      type="number"
                      placeholder="EDID (200-10000)"
                      value={draftCfg.envOptions.hdrMaxNits?.toString() ?? ""}
                      onChange={(v) => setE("hdrMaxNits", v ? Number(v) : null)}
                    />
                    <TextField
                      label="Brilho do HUD (Paper White)"
                      badge="LARP_HDR_PAPER_WHITE"
                      type="number"
                      placeholder="150 (80-500)"
                      value={draftCfg.envOptions.hdrPaperWhite?.toString() ?? ""}
                      onChange={(v) => setE("hdrPaperWhite", v ? Number(v) : null)}
                    />
                  </div>
                )}
                <ToggleRow
                  label="Pular filme inicial (450 frames)"
                  badge="LARP_SKIP_INTRO=1"
                  checked={draftCfg.envOptions.skipIntroBink}
                  onChange={(v) => setE("skipIntroBink", v)}
                />
                <SelectField
                  label="Pular vídeos Bink"
                  badge="LARP_SKIP_BINK"
                  value={draftCfg.envOptions.skipBink}
                  onChange={(v) => setE("skipBink", v)}
                  options={[
                    { value: "0", label: "Não pular (0)" },
                    { value: "1", label: "Pular logos e intros (1)" },
                    { value: "all", label: "Pular todos inclusive fundos de menu (all)" },
                  ]}
                />
              </div>
            </SectionCard>

            <SectionCard
              title="Correções de Sombra (settings.ini [untested])"
              subtitle="Workaround oficial para sombras solares quadradas/pixeladas em GPUs NVIDIA acima de 1080p."
              action={
                <button
                  type="button"
                  onClick={applyNvidiaShadowFix}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFB347]/40 bg-[#FFB347]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#FFB347] hover:bg-[#FFB347]/20"
                >
                  <Sun className="h-3.5 w-3.5" />
                  {t("settings.nvidiaShadowFix")}
                </button>
              }
            >
              <div className="grid grid-cols-2 gap-3">
                <SelectField
                  label="Sun Screen-Space Shadows"
                  value={draftNative.directionalScreenSpaceShadowQuality}
                  onChange={(v) => setN("directionalScreenSpaceShadowQuality", v)}
                  options={[
                    { value: "default", label: "default" },
                    { value: "0", label: "0 (off)" },
                    { value: "1", label: "1" },
                    { value: "2", label: "2" },
                    { value: "3", label: "3" },
                  ]}
                />
                <SelectField
                  label="RT Directional Shadows"
                  value={draftNative.rtDirectionalShadows}
                  onChange={(v) => setN("rtDirectionalShadows", v)}
                  options={[
                    { value: "default", label: "default" },
                    { value: "low", label: "low" },
                    { value: "medium", label: "medium" },
                    { value: "high", label: "high" },
                    { value: "ultra", label: "ultra" },
                  ]}
                />
                <SelectField
                  label="RT Local Shadows"
                  value={draftNative.rtLocalShadows}
                  onChange={(v) => setN("rtLocalShadows", v)}
                  options={[
                    { value: "default", label: "default" },
                    { value: "low", label: "low" },
                    { value: "medium", label: "medium" },
                    { value: "high", label: "high" },
                    { value: "ultra", label: "ultra" },
                  ]}
                />
                <SelectField
                  label="Soft Shadows"
                  value={draftNative.shadowSoftShadows}
                  onChange={(v) => setN("shadowSoftShadows", v)}
                  options={[
                    { value: "default", label: "default" },
                    { value: "low", label: "low" },
                    { value: "medium", label: "medium" },
                    { value: "high", label: "high" },
                    { value: "ultra", label: "ultra" },
                  ]}
                />
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* TAB: PERFORMANCE & MEMORY */}
      {tab === "perf" && (
        <div className="space-y-5">
          <SectionCard
            title={t("settings.vramPresetHint")}
            subtitle="Preenche rapidamente perfil de console, stream_budget, mip cache e textura conforme a VRAM da sua GPU."
          >
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(
                [
                  ["6gb", "6 GB VRAM", "Series S · 1500 MB"],
                  ["8gb", "8–10 GB VRAM", "Series S · 2500 MB"],
                  ["12gb", "12 GB VRAM", "Series S · 3000 MB"],
                  ["16gb", "16–32 GB VRAM", "Series X · Default"],
                ] as const
              ).map(([tier, title, sub]) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => applyVramPreset(tier)}
                  className="flex flex-col items-start rounded-xl border border-white/[0.08] bg-[#160D20] p-3 text-left transition hover:border-[#29E0D2]/50 hover:bg-[#1F112F]"
                >
                  <span className="flex items-center gap-1.5 font-display text-xs font-bold text-[#F4F0F8]">
                    <Sparkles className="h-3.5 w-3.5 text-[#29E0D2]" />
                    {title}
                  </span>
                  <span className="mt-0.5 font-mono text-[11px] text-[#9883B0]">{sub}</span>
                </button>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Orçamentos de Memória & Compilação de Shaders">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <TextField
                label="Stream Budget (MB)"
                badge="--stream-budget"
                type="number"
                placeholder="default (ex: 2500)"
                hint="Limite de texturas/geometria em MB (abaixo do console)."
                value={draftCfg.envOptions.streamBudgetMb?.toString() ?? ""}
                onChange={(v) => setE("streamBudgetMb", v ? Number(v) : null)}
              />
              <TextField
                label="Card Memory Budget (MB)"
                badge="--card-budget"
                type="number"
                placeholder="default (ex: 8192)"
                hint="Teto de VRAM reportado à camada."
                value={draftCfg.envOptions.cardBudgetMb?.toString() ?? ""}
                onChange={(v) => setE("cardBudgetMb", v ? Number(v) : null)}
              />
              <SelectField
                label="Threads de Compilação"
                badge="LARP_PRELOAD_THREADS"
                value={draftCfg.envOptions.preloadThreads}
                onChange={(v) => setE("preloadThreads", v)}
                options={[
                  { value: "auto", label: "Automático (por CPU e RAM)" },
                  { value: "low", label: "Low (25% cores)" },
                  { value: "medium", label: "Medium (50% cores)" },
                  { value: "high", label: "High (75% cores)" },
                  { value: "max", label: "Max (100% cores)" },
                  { value: "4", label: "4 workers" },
                  { value: "8", label: "8 workers" },
                  { value: "12", label: "12 workers" },
                  { value: "16", label: "16 workers" },
                ]}
              />
              <TextField
                label="Espera de Pipeline por Frame (ms)"
                badge="LARP_PIPELINE_WAIT_MS"
                type="number"
                placeholder="0 (sugerido: 8)"
                hint="Reduz engasgos ao dirigir aguardando PSOs até N ms."
                value={draftCfg.envOptions.pipelineWaitMs?.toString() ?? ""}
                onChange={(v) => setE("pipelineWaitMs", v ? Number(v) : null)}
              />
              <TextField
                label="Cache de Mips Não Usados (MB)"
                badge="LARP_KEPT_MIPS_MB"
                type="number"
                placeholder="auto (sugerido: 512)"
                hint="Alívio de VRAM para placas de 8–12 GB."
                value={draftCfg.envOptions.keptMipsMb?.toString() ?? ""}
                onChange={(v) => setE("keptMipsMb", v ? Number(v) : null)}
              />
              <SelectField
                label="Prioridade na Compilação Inicial"
                badge="LARP_PIPELINE_HOLD_PRIORITY"
                value={draftCfg.envOptions.pipelineHoldPriority}
                onChange={(v) => setE("pipelineHoldPriority", v)}
                options={[
                  { value: "below", label: "Abaixo do normal (recomendado)" },
                  { value: "normal", label: "Normal (~3% mais rápido)" },
                ]}
              />
              <TextField
                label="DirectStorage Workers"
                badge="LARP_DSTORAGE_WORKERS"
                type="number"
                placeholder="auto"
                value={draftCfg.envOptions.dstorageWorkers?.toString() ?? ""}
                onChange={(v) => setE("dstorageWorkers", v ? Number(v) : null)}
              />
              <TextField
                label="DirectStorage Staging (MiB)"
                badge="LARP_DSTORAGE_STAGING_MB"
                type="number"
                placeholder="32 (16–512)"
                value={draftCfg.envOptions.dstorageStagingMb?.toString() ?? ""}
                onChange={(v) => setE("dstorageStagingMb", v ? Number(v) : null)}
              />
              <TextField
                label="Piso de RAM Livre (MiB)"
                badge="LARP_HOST_RAM_FLOOR_MB"
                type="number"
                placeholder="768"
                value={draftCfg.envOptions.hostRamFloorMb?.toString() ?? ""}
                onChange={(v) => setE("hostRamFloorMb", v ? Number(v) : null)}
              />
              <SelectField
                label="Stripes de Lock de Descritores (v1.2.3)"
                badge="LARP_DESCRIPTOR_STRIPES"
                hint="Opt-in para testar redução de stutter em cenas muito carregadas (requer reinício)."
                value={draftCfg.envOptions.descriptorStripes}
                onChange={(v) => setE("descriptorStripes", v)}
                options={[
                  { value: "0", label: "Padrão (0 — 64 locks)" },
                  { value: "1", label: "Modo 1 (até 1.024 locks / 64 KiB)" },
                  { value: "2", label: "Modo 2 (até 16.384 locks / 1 MiB)" },
                ]}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ToggleRow
                label="Manter Pipelines Desenhados Residentes"
                badge="LARP_KEEP_DRAWN_PIPELINES"
                hint="Usa drawn-pipelines.txt para eliminar travadinhas a partir da 2ª execução."
                checked={draftCfg.envOptions.keepDrawnPipelines}
                onChange={(v) => setE("keepDrawnPipelines", v)}
              />
              <ToggleRow
                label="Manter TODOS os PSOs Gráficos na RAM"
                badge="64 GB+ RAM"
                hint="Grava keep_graphics_pipelines = on em settings.ini [layer]. Use apenas com 64 GB+ RAM!"
                checked={draftNative.keepGraphicsPipelines === "on"}
                onChange={(v) => setN("keepGraphicsPipelines", v ? "on" : "off")}
              />
              <ToggleRow
                label="NVAPI CPU-Visible VRAM (CVV)"
                badge="settings.ini"
                hint="Opt-in para RTX 20 Turing ou Windows 10 com ReBAR."
                checked={draftNative.nvapiCvv === "on"}
                onChange={(v) => setN("nvapiCvv", v ? "on" : "off")}
              />
              <ToggleRow
                label="Travar Páginas de Áudio na RAM"
                badge="LARP_AUDIO_LOCK=1"
                hint="Previne estalos/cortes de áudio em sessões longas."
                checked={draftCfg.envOptions.audioLock}
                onChange={(v) => setE("audioLock", v)}
              />
              <ToggleRow
                label="Texture-At Cache por Thread (v1.2.0)"
                badge="LARP_TEXTURE_AT_CACHE"
                hint="Opt-in experimental: reduz contenção de mutex em draws repetidos."
                checked={draftCfg.envOptions.textureAtCache}
                onChange={(v) => setE("textureAtCache", v)}
              />
              <ToggleRow
                label="Shadow Copy Memo por Lista (v1.2.0)"
                badge="LARP_COPY_MEMO"
                hint="Opt-in experimental: cache de 64 slots para lookups de shadow::find."
                checked={draftCfg.envOptions.copyMemo}
                onChange={(v) => setE("copyMemo", v)}
              />
              <ToggleRow
                label="Reflex Pre-Tick CPU Sleep"
                badge="LARP_REFLEX_SLEEP"
                hint="Padrão ativado; desligar pode aumentar throughput com +1 frame em fila."
                checked={draftCfg.envOptions.reflexSleep}
                onChange={(v) => setE("reflexSleep", v)}
              />
              <ToggleRow
                label="Forçar --console na linha de comando"
                badge="--console"
                hint="Desmarque se quiser trocar Series X/S exclusivamente dentro do menu F10."
                checked={draftCfg.envOptions.lockConsoleCli}
                onChange={(v) => setE("lockConsoleCli", v)}
              />
            </div>
          </SectionCard>

          {/* Custom Env Vars */}
          <SectionCard
            title="Variáveis de Ambiente Extras (Avançado)"
            subtitle="Passadas diretamente ao processo larp.exe no lançamento."
          >
            <div className="space-y-2">
              {Object.entries(draftCfg.customEnv).map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#160D20] px-3 py-2 font-mono text-xs"
                >
                  <span>
                    <span className="text-[#29E0D2]">{k}</span>
                    <span className="text-[#7A6296]"> = </span>
                    <span className="text-[#F4F0F8]">{v}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeCustomEnv(k)}
                    className="text-[#9883B0] hover:text-[#FF4D5E]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                <input
                  type="text"
                  placeholder="LARP_EXEMPLO"
                  value={newEnvKey}
                  onChange={(e) => setNewEnvKey(e.target.value)}
                  className="field-control h-9 flex-1 px-3 font-mono text-xs"
                />
                <input
                  type="text"
                  placeholder="valor"
                  value={newEnvVal}
                  onChange={(e) => setNewEnvVal(e.target.value)}
                  className="field-control h-9 flex-1 px-3 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={addCustomEnv}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/[0.12] bg-[#251637] px-3 text-xs font-semibold text-white hover:bg-[#311E47]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </button>
              </div>
            </div>
          </SectionCard>
        </div>
      )}

      {/* TAB: OVERLAY F9 & LANGUAGE */}
      {tab === "overlay" && (
        <SectionCard
          title="Painel de Performance (F9), Idioma & Aparência"
          subtitle="Gravado em settings.ini e menu_style.ini — sincronizado com o menu F10."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField
              label="Idioma do Menu F10 / Overlay / CLI"
              badge="settings.ini"
              value={draftNative.language}
              onChange={(v) => setN("language", v)}
              options={[
                { value: "default", label: "Automático (idioma do Windows)" },
                { value: "pt-BR", label: "Português (Brasil)" },
                { value: "en", label: "English" },
                { value: "es", label: "Español" },
                { value: "de", label: "Deutsch" },
                { value: "fr", label: "Français" },
                { value: "pl", label: "Polski" },
                { value: "ru", label: "Русский (Russo)" },
                { value: "tr", label: "Türkçe" },
                { value: "zh-CN", label: "简体中文" },
                { value: "zh-TW", label: "繁體中文" },
              ]}
            />
            <SelectField
              label="Painel F9 ao Iniciar"
              badge="menu_style.ini"
              value={draftNative.menuPerfOverlay}
              onChange={(v) => setN("menuPerfOverlay", v)}
              options={[
                { value: "0", label: "Oculto (use F9 no jogo)" },
                { value: "mini", label: "Pequeno (compacto)" },
                { value: "1", label: "Médio (completo)" },
              ]}
            />
            <SelectField
              label="Canto do Painel F9"
              badge="menu_style.ini"
              value={draftNative.menuPanelCorner}
              onChange={(v) => setN("menuPanelCorner", v)}
              options={[
                { value: "top-left", label: "Superior Esquerdo" },
                { value: "top-right", label: "Superior Direito" },
                { value: "bottom-left", label: "Inferior Esquerdo" },
                { value: "bottom-right", label: "Inferior Direito" },
              ]}
            />
            <SelectField
              label="Escala do Painel"
              badge="menu_style.ini"
              value={draftNative.menuPanelScale}
              onChange={(v) => setN("menuPanelScale", v)}
              options={["50", "60", "70", "80", "90", "100", "110", "120", "130", "140", "150"].map(
                (v) => ({ value: v, label: `${v}%` })
              )}
            />
            <SelectField
              label="Opacidade do Fundo"
              badge="menu_style.ini"
              value={draftNative.menuPanelOpacity}
              onChange={(v) => setN("menuPanelOpacity", v)}
              options={["0", "25", "50", "75", "100"].map((v) => ({ value: v, label: `${v}%` }))}
            />
            <SelectField
              label="Cor do Painel"
              badge="menu_style.ini"
              value={draftNative.menuPanelColor}
              onChange={(v) => setN("menuPanelColor", v)}
              options={[
                "black",
                "graphite",
                "midnight",
                "navy",
                "petrol",
                "forest",
                "plum",
                "wine",
                "violet",
                "brown",
              ].map((v) => ({ value: v, label: v }))}
            />
            <SelectField
              label="Barra de Título Escura (Windows)"
              badge="LARP_DARK_TITLE"
              value={draftCfg.envOptions.darkTitle}
              onChange={(v) => setE("darkTitle", v)}
              options={[
                { value: "auto", label: "Automático" },
                { value: "1", label: "Sempre escura (1)" },
                { value: "0", label: "Padrão clara (0)" },
              ]}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ToggleRow
              label="Detalhes extras no painel pequeno"
              badge="menu_style.ini"
              checked={draftNative.menuPanelSmallDetail === "1"}
              onChange={(v) => setN("menuPanelSmallDetail", v ? "1" : "0")}
            />
            <ToggleRow
              label="Advisor de Hardware no Startup"
              badge="LARP_NO_ADVISOR"
              hint="Verifica shader heap e velocidade XMP/EXPO da RAM."
              checked={!draftCfg.envOptions.noAdvisor}
              onChange={(v) => {
                setE("noAdvisor", !v);
                setN("menuAdvisor", v ? "1" : "0");
              }}
            />
          </div>
        </SectionCard>
      )}

      {/* TAB: AMD RADEON */}
      {tab === "amd" && (
        <SectionCard
          title="Switches Específicos AMD Radeon (canal amd-test)"
          subtitle="Usados pelas builds Windows AMD (RX 6000 / 7000 / 9000). Em GPUs NVIDIA, deixe nos padrões."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField
              label="No Live Quads"
              badge="LARP_NO_LIVE_QUADS"
              hint="Evita 0x887A0006 em RDNA 2/3/4."
              value={draftCfg.amdOptions.noLiveQuads}
              onChange={(v) => setAmd("noLiveQuads", v)}
              options={[
                { value: "auto", label: "Automático (all em AMD)" },
                { value: "all", label: "Forçar em todos (all)" },
                { value: "0", label: "Desligado (0)" },
              ]}
            />
            <SelectField
              label="Heap First Lane Scalarization"
              badge="LARP_HEAP_FIRST_LANE"
              hint="Corrige page faults em pixel shaders no amdxc64."
              value={draftCfg.amdOptions.heapFirstLane}
              onChange={(v) => setAmd("heapFirstLane", v)}
              options={[
                { value: "auto", label: "Automático (1 em AMD Win)" },
                { value: "1", label: "Ativado (1)" },
                { value: "0", label: "Desligado (0)" },
              ]}
            />
            <SelectField
              label="Loop Exit & Join Edges"
              badge="LARP_LOOP_EXIT"
              hint="Reduz pressão de VGPRs no compilador AMD."
              value={draftCfg.amdOptions.loopExit}
              onChange={(v) => {
                setAmd("loopExit", v);
                setAmd("joinEdges", v);
              }}
              options={[
                { value: "auto", label: "Automático (1 no Windows)" },
                { value: "1", label: "Ativado (1)" },
                { value: "0", label: "Desligado (0)" },
              ]}
            />
            <SelectField
              label="FSR Auto Exposure Override"
              badge="LARP_FSR_AUTO_EXPOSURE"
              value={draftCfg.amdOptions.fsrAutoExposure}
              onChange={(v) => setAmd("fsrAutoExposure", v)}
              options={[
                { value: "default", label: "Padrão do jogo" },
                { value: "0", label: "Desligar Auto Exposure (0)" },
              ]}
            />
            <TextField
              label="FSR Pre-Exposure"
              badge="LARP_FSR_PRE_EXPOSURE"
              placeholder="default (ex: 0.25)"
              value={draftCfg.amdOptions.fsrPreExposure}
              onChange={(v) => setAmd("fsrPreExposure", v)}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ToggleRow
              label="AMD Radeon Anti-Lag 2"
              badge="LARP_ANTILAG2=1"
              checked={draftCfg.amdOptions.antilag2}
              onChange={(v) => setAmd("antilag2", v)}
            />
            <ToggleRow
              label="Compiler Guard (amdxc64 crash recovery)"
              badge="LARP_COMPILER_GUARD"
              hint="Captura crashes de compilação e grava warm-bad.txt."
              checked={draftCfg.amdOptions.compilerGuard}
              onChange={(v) => setAmd("compilerGuard", v)}
            />
            <ToggleRow
              label="Ler warm-bad.txt"
              badge="LARP_WARM_BAD"
              checked={draftCfg.amdOptions.warmBad}
              onChange={(v) => setAmd("warmBad", v)}
            />
            <ToggleRow
              label="Coherent Views (fix bocas NPCs RDNA)"
              badge="LARP_COHERENT_VIEWS"
              checked={draftCfg.amdOptions.coherentViews}
              onChange={(v) => setAmd("coherentViews", v)}
            />
            <ToggleRow
              label="Even Frame Pacing"
              badge="LARP_EVEN_PACING=1"
              checked={draftCfg.amdOptions.evenPacing}
              onChange={(v) => setAmd("evenPacing", v)}
            />
            <ToggleRow
              label="Defer Discards (RDNA 2 experimental)"
              badge="LARP_DEFER_DISCARDS=1"
              checked={draftCfg.amdOptions.deferDiscards}
              onChange={(v) => setAmd("deferDiscards", v)}
            />
            <ToggleRow
              label="Manter shader de vidro quebrável AMD"
              badge="LARP_AMD_GLASS_PREPASS=1"
              checked={draftCfg.amdOptions.amdGlassPrepass}
              onChange={(v) => setAmd("amdGlassPrepass", v)}
            />
          </div>
        </SectionCard>
      )}

      {/* TAB: IMPORT / EXPORT F10 */}
      {tab === "share" && (
        <SectionCard
          title="Compartilhar Configurações (Compatível com F10 v1.2.0)"
          subtitle="Formato oficial [larp-settings] version = 1: exporta vídeo, menu e controles, omitindo caminhos e limites de memória específicos do seu PC."
        >
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF4F8B] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#FF6FA3]"
            >
              <Download className="h-4 w-4" />
              {t("settings.exportF10")}
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#231434] px-5 py-2.5 text-xs font-semibold text-[#F4F0F8] transition hover:bg-[#311D47]"
            >
              <Upload className="h-4 w-4 text-[#29E0D2]" />
              {t("settings.importF10")}
            </button>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
