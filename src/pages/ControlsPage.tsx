import { useEffect, useState } from "react";
import { Save, Gamepad2, Keyboard, Sparkles, X } from "lucide-react";
import { useI18n } from "../i18n";
import { api } from "../lib/tauri";
import type { ControlsConfig, LauncherConfig, NativeLarpSettings } from "../lib/types";
import { SectionCard, SelectField, TextField, ToggleRow } from "../components/Field";

const BINDING_GROUPS: { title: string; keys: [string, string][] }[] = [
  {
    title: "Movimento & Ações Principais",
    keys: [
      ["move_up", "Frente (W)"],
      ["move_down", "Trás (S)"],
      ["move_left", "Esquerda (A)"],
      ["move_right", "Direita (D)"],
      ["sprint", "Correr / Sprint"],
      ["jump", "Pular / Freio de Mão"],
      ["crouch", "Agachar / Stealth"],
      ["walk", "Andar devagar (segurar)"],
      ["enter_vehicle", "Entrar / Sair de Veículo"],
      ["interact", "Interagir / Contexto"],
      ["cover", "Cobertura (Cover)"],
      ["look_behind", "Olhar para Trás"],
      ["focus", "Foco / Especial (LS+RS)"],
      ["view", "Câmera / View"],
    ],
  },
  {
    title: "Combate, Menu & D-Pad",
    keys: [
      ["shoot_key", "Atirar / Acelerar (RT)"],
      ["aim_key", "Mirar / Frear (LT)"],
      ["reload", "Recarregar"],
      ["melee", "Corpo-a-corpo (Melee)"],
      ["weapon_wheel", "Roda de Armas"],
      ["confirm", "Confirmar"],
      ["cancel", "Cancelar / Voltar"],
      ["menu", "Menu"],
      ["pause", "Pausa"],
      ["map", "Mapa"],
      ["dpad_up", "D-Pad Cima"],
      ["dpad_down", "D-Pad Baixo"],
      ["dpad_left", "D-Pad Esquerda"],
      ["dpad_right", "D-Pad Direita"],
    ],
  },
  {
    title: "Veículos, Puzzle Drag & Voo (Build 1.0.2.1)",
    keys: [
      ["horn", "Buzina (ao volante)"],
      ["radio_wheel", "Rádio / Menu Veículo"],
      ["headlights", "Faróis"],
      ["left_stick_drag", "Puzzle Drag (Analógico Esq.)"],
      ["right_stick_drag", "Puzzle Drag (Analógico Dir.)"],
      ["flight_throttle_up", "Voo: Acelerar / Subir"],
      ["flight_throttle_down", "Voo: Desacelerar / Descer"],
      ["flight_pitch_down", "Voo: Nariz p/ Baixo"],
      ["flight_pitch_up", "Voo: Nariz p/ Cima"],
      ["flight_roll_left", "Voo: Inclinar Esquerda"],
      ["flight_roll_right", "Voo: Inclinar Direita"],
      ["flight_yaw_left", "Voo: Leme Esquerda"],
      ["flight_yaw_right", "Voo: Leme Direita"],
      ["flight_fire", "Voo: Armas"],
      ["flight_gear", "Voo: Trem de Pouso"],
    ],
  },
];

function keyEventToLarpName(e: KeyboardEvent): string | null {
  if (e.code === "Escape") return null;
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") return "SHIFT";
  if (e.code === "ControlLeft" || e.code === "ControlRight") return "CTRL";
  if (e.code === "AltLeft" || e.code === "AltRight") return "ALT";
  if (e.code === "Space") return "SPACE";
  if (e.code === "Enter") return "ENTER";
  if (e.code === "Backspace") return "BACKSPACE";
  if (e.code === "Tab") return "TAB";
  if (e.code === "CapsLock") return "CAPSLOCK";
  if (e.code === "ArrowUp") return "UP";
  if (e.code === "ArrowDown") return "DOWN";
  if (e.code === "ArrowLeft") return "LEFT";
  if (e.code === "ArrowRight") return "RIGHT";
  if (e.code === "NumpadAdd") return "NUMADD";
  if (e.code === "NumpadSubtract") return "NUMSUBTRACT";
  if (e.code.startsWith("Numpad") && e.code.length === 7) return "NUM" + e.code.slice(6);
  if (e.code.startsWith("Key")) return e.code.slice(3).toUpperCase();
  if (e.code.startsWith("Digit")) return e.code.slice(5);
  if (e.code.startsWith("F") && /^F\d{1,2}$/.test(e.code)) return e.code;
  return e.key.length === 1 ? e.key.toUpperCase() : e.code.toUpperCase();
}

function mouseButtonToLarpName(btn: number): string | null {
  switch (btn) {
    case 0:
      return "MOUSE1";
    case 2:
      return "MOUSE2";
    case 1:
      return "MOUSE3";
    case 3:
      return "MOUSE4";
    case 4:
      return "MOUSE5";
    default:
      return null;
  }
}

export function ControlsPage({
  config,
  native,
  controls,
  onSaveControlsAll,
  onNotify,
}: {
  config: LauncherConfig;
  native: NativeLarpSettings;
  controls: ControlsConfig;
  onSaveControlsAll: (
    nextCfg: LauncherConfig,
    nextNative: NativeLarpSettings,
    nextControls: ControlsConfig
  ) => Promise<void>;
  onNotify: (tone: "ok" | "error" | "info", text: string) => void;
}) {
  const { t } = useI18n();
  const [draftCfg, setDraftCfg] = useState(config);
  const [draftNative, setDraftNative] = useState(native);
  const [draftCtrl, setDraftCtrl] = useState(controls);
  const [capturingKey, setCapturingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!capturingKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const mapped = keyEventToLarpName(e);
      if (mapped) {
        setDraftCtrl((p) => ({
          ...p,
          profile: "custom",
          bindings: { ...p.bindings, [capturingKey]: mapped },
        }));
      }
      setCapturingKey(null);
    };
    const onMouse = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const mapped = mouseButtonToLarpName(e.button);
      if (mapped) {
        setDraftCtrl((p) => ({
          ...p,
          profile: "custom",
          bindings: { ...p.bindings, [capturingKey]: mapped },
        }));
      }
      setCapturingKey(null);
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse, true);
    window.addEventListener("contextmenu", onContext, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse, true);
      window.removeEventListener("contextmenu", onContext, true);
    };
  }, [capturingKey]);

  const loadPreset = async (preset: "modern" | "classic") => {
    const p = await api.getControlsPreset(preset);
    setDraftCtrl((cur) => ({
      ...cur,
      profile: p.profile,
      bindings: p.bindings,
    }));
    onNotify("info", `Perfil ${preset === "classic" ? "Classic PC" : "Modern PC"} aplicado — salve para gravar controls.ini.`);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveControlsAll(draftCfg, draftNative, draftCtrl);
      onNotify("ok", "Controles salvos em controls.ini e menu_style.ini.");
    } catch (e) {
      onNotify("error", String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F1F3F7]">{t("controls.title")}</h2>
          <p className="text-xs text-[#8B95A8]">{t("controls.subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#F06449] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#FF765B]"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "..." : t("common.save")}
        </button>
      </div>

      {/* Mode & Prompts + DualSense */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title={t("controls.mouseSection")}
          subtitle="Câmera direta 1:1, prompts e comportamento em veículos."
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              label="Modo de Entrada"
              badge="menu_style.ini"
              value={draftNative.menuControls}
              onChange={(v) => setDraftNative((p) => ({ ...p, menuControls: v }))}
              options={[
                { value: "auto", label: "Automático (KB+M e Controle juntos)" },
                { value: "mnk", label: "Somente Teclado + Mouse" },
                { value: "pad", label: "Somente Gamepad (cursor livre)" },
              ]}
            />
            <SelectField
              label="Ícones / Prompts na Tela"
              badge="menu_style.ini"
              value={draftNative.menuPrompts}
              onChange={(v) => setDraftNative((p) => ({ ...p, menuPrompts: v }))}
              options={[
                { value: "auto", label: "Automático" },
                { value: "keys", label: "Teclado PC (Keycaps)" },
                { value: "xbox", label: "Xbox (A/B/X/Y)" },
                { value: "playstation", label: "PlayStation (× ○ □ △)" },
              ]}
            />
            <SelectField
              label="Câmera do Mouse"
              badge="LARP_MOUSE_CAMERA"
              value={draftCfg.envOptions.mouseCamera}
              onChange={(v) =>
                setDraftCfg((p) => ({ ...p, envOptions: { ...p.envOptions, mouseCamera: v } }))
              }
              options={[
                { value: "direct", label: "Direta 1:1 (sem smoothing)" },
                { value: "stick", label: "Emulação Analógico Direito" },
              ]}
            />
            <SelectField
              label="Auto-Centralizar Câmera em Veículo"
              badge="controls.ini"
              value={draftCtrl.vehicleAutoCenter}
              onChange={(v) => setDraftCtrl((p) => ({ ...p, vehicleAutoCenter: v }))}
              options={[
                { value: "1", label: "Ativado (padrão do jogo)" },
                { value: "auto", label: "Livre por 1.5s após mover o mouse" },
                { value: "0", label: "Desligado (câmera livre)" },
              ]}
            />
            <SelectField
              label="Mouse no Mapa Mundial (v1.2.3)"
              badge="LARP_MAP_MOUSE"
              value={draftCfg.envOptions.mapMouse}
              onChange={(v) =>
                setDraftCfg((p) => ({ ...p, envOptions: { ...p.envOptions, mapMouse: v } }))
              }
              options={[
                { value: "on", label: "Completo (cursor + clique + arrastar + zoom)" },
                { value: "wheel", label: "Somente Scroll (sem cursor, zoom na roda)" },
                { value: "0", label: "Desligado (0)" },
              ]}
            />
            <TextField
              label="Sensibilidade do Mouse"
              badge="controls.ini"
              value={draftCtrl.sensitivity}
              placeholder="1.0"
              onChange={(v) => setDraftCtrl((p) => ({ ...p, sensitivity: v }))}
            />
            <TextField
              label="Sensibilidade Mirando (ADS)"
              badge="controls.ini"
              value={draftCtrl.adsSensitivity}
              placeholder="1.0 (0.1–2.0)"
              onChange={(v) => setDraftCtrl((p) => ({ ...p, adsSensitivity: v }))}
            />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ToggleRow
              label="Dirigir com Teclado (W/S)"
              badge="keyboard_driving"
              checked={draftCtrl.keyboardDriving}
              onChange={(v) => setDraftCtrl((p) => ({ ...p, keyboardDriving: v }))}
            />
            <ToggleRow
              label="Inverter Zoom da Roda no Mapa"
              badge="LARP_MAP_WHEEL_INVERT"
              checked={draftCfg.envOptions.mapWheelInvert}
              onChange={(v) =>
                setDraftCfg((p) => ({
                  ...p,
                  envOptions: { ...p.envOptions, mapWheelInvert: v },
                }))
              }
            />
            <ToggleRow
              label="Inverter Eixo Y"
              checked={draftCtrl.invertY}
              onChange={(v) => setDraftCtrl((p) => ({ ...p, invertY: v }))}
            />
            <ToggleRow
              label="Inverter Roda do Mouse"
              checked={draftCtrl.wheelInvert}
              onChange={(v) => setDraftCtrl((p) => ({ ...p, wheelInvert: v }))}
            />
            <ToggleRow
              label="LMB soco quando desarmado"
              badge="lmb_melee"
              checked={draftCtrl.lmbMelee}
              onChange={(v) => setDraftCtrl((p) => ({ ...p, lmbMelee: v }))}
            />
            <ToggleRow
              label="Pilotar Aeronave com Mouse"
              badge="flight_mouse"
              checked={draftCtrl.flightMouse}
              onChange={(v) => setDraftCtrl((p) => ({ ...p, flightMouse: v }))}
            />
          </div>
        </SectionCard>

        <div className="space-y-5">
          <SectionCard
            title={t("controls.dualsenseSection")}
            subtitle="Feche Steam e DS4Windows (e não deixe bin\\SDL3.dll presente) para usar gatilhos adaptativos e lightbar nativos no DualSense e DualShock 4 (USB/BT)."
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                label="Gatilhos Adaptativos (L2/R2)"
                badge="menu_style.ini"
                value={draftNative.menuDsTriggers}
                onChange={(v) => setDraftNative((p) => ({ ...p, menuDsTriggers: v }))}
                options={[
                  { value: "auto", label: "Automático ao conectar PS5" },
                  { value: "1", label: "Forçar Ativado (1)" },
                  { value: "0", label: "Desativado (0)" },
                ]}
              />
              <SelectField
                label="Hápticos USB (PadHaptics)"
                badge="LARP_DS_HAPTICS"
                value={draftCfg.envOptions.dsHaptics}
                onChange={(v) =>
                  setDraftCfg((p) => ({ ...p, envOptions: { ...p.envOptions, dsHaptics: v } }))
                }
                options={[
                  { value: "auto", label: "Automático (USB)" },
                  { value: "1", label: "Ativado (1)" },
                  { value: "0", label: "Desativado (0)" },
                ]}
              />
              <TextField
                label="Ganho dos Hápticos (dB)"
                badge="LARP_HAPTICS_GAIN_DB"
                value={draftCfg.envOptions.hapticsGainDb}
                placeholder="8.0"
                onChange={(v) =>
                  setDraftCfg((p) => ({
                    ...p,
                    envOptions: { ...p.envOptions, hapticsGainDb: v },
                  }))
                }
              />
              <SelectField
                label="Fallback de Gatilho"
                badge="LARP_DS_TRIGGER_RUMBLE"
                value={draftCfg.envOptions.dsTriggerRumble}
                onChange={(v) =>
                  setDraftCfg((p) => ({
                    ...p,
                    envOptions: { ...p.envOptions, dsTriggerRumble: v },
                  }))
                }
                options={[
                  { value: "dynamic", label: "Vibração Dinâmica (28–80 Hz)" },
                  { value: "wall", label: "Parede Rígida (wall)" },
                ]}
              />
              <TextField
                label="Cor da Barra de Luz (Lightbar)"
                badge="LARP_DS_LIGHTBAR"
                placeholder="vazio = dinâmico | off | red | #FF0080"
                value={draftCfg.envOptions.dsLightbar}
                onChange={(v) =>
                  setDraftCfg((p) => ({ ...p, envOptions: { ...p.envOptions, dsLightbar: v } }))
                }
              />
              <div className="flex items-end gap-1.5 pb-0.5">
                {["", "off", "red", "amber", "magenta", "white"].map((preset) => (
                  <button
                    key={preset || "dyn"}
                    type="button"
                    onClick={() =>
                      setDraftCfg((p) => ({
                        ...p,
                        envOptions: { ...p.envOptions, dsLightbar: preset },
                      }))
                    }
                    className={`rounded-md border px-2 py-1.5 font-mono text-[10.5px] ${
                      draftCfg.envOptions.dsLightbar === preset
                        ? "border-[#F06449] bg-[#F06449]/20 text-white"
                        : "border-white/10 bg-[#0F141E] text-[#8B95A8] hover:text-white"
                    }`}
                  >
                    {preset || "dyn"}
                  </button>
                ))}
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title={t("controls.switchProSection")}
            subtitle="Requer bin\\SDL3.dll. Atenção: com SDL3.dll ativo, controles DualSense/DS4 perdem gatilhos adaptativos e lightbar nativos (HID)."
          >
            <ToggleRow
              label="Switch Pro: Layout Nintendo (A↔B / X↔Y impressos)"
              badge="SDL_GAMECONTROLLERCONFIG"
              hint="Injeta mapeamento SDL para coincidir com as letras impressas no Switch Pro Controller."
              checked={draftCfg.envOptions.sdlSwitchProNintendoLayout}
              onChange={(v) =>
                setDraftCfg((p) => ({
                  ...p,
                  envOptions: { ...p.envOptions, sdlSwitchProNintendoLayout: v },
                }))
              }
            />
          </SectionCard>
        </div>
      </div>

      {/* Visual controls.ini keybind editor */}
      <SectionCard
        title={t("controls.bindingsSection")}
        subtitle={`Arquivo: ${draftCtrl.path || "Larp\\controls.ini"} · Perfil atual: ${draftCtrl.profile.toUpperCase()}`}
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => loadPreset("modern")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#171E2C] px-3 py-1.5 text-xs font-medium text-[#E5EBF5] hover:bg-[#212B3F]"
            >
              <Keyboard className="h-3.5 w-3.5 text-[#2EC4B6]" />
              {t("controls.presetModern")}
            </button>
            <button
              type="button"
              onClick={() => loadPreset("classic")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#171E2C] px-3 py-1.5 text-xs font-medium text-[#E5EBF5] hover:bg-[#212B3F]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F4B942]" />
              {t("controls.presetClassic")}
            </button>
          </div>
        }
      >
        {capturingKey && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-[#F06449]/50 bg-[#F06449]/15 px-4 py-3 text-xs font-semibold text-white">
            <span className="flex items-center gap-2">
              <Gamepad2 className="h-4 w-4 animate-pulse text-[#F06449]" />
              {t("controls.capturePrompt")} ({capturingKey})
            </span>
            <button
              type="button"
              onClick={() => setCapturingKey(null)}
              className="rounded px-2 py-0.5 text-[#FFD3CA] hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="space-y-5">
          {BINDING_GROUPS.map((group) => (
            <div key={group.title}>
              <h4 className="mb-2.5 text-xs font-semibold tracking-wide text-[#8B95A8] uppercase">
                {group.title}
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {group.keys.map(([key, label]) => {
                  const val = draftCtrl.bindings[key] ?? "";
                  const active = capturingKey === key;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0F141E]/85 px-3 py-2"
                    >
                      <span className="truncate text-xs text-[#CFD6E3]" title={key}>
                        {label}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCapturingKey(key)}
                          className={`min-w-[82px] rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                            active
                              ? "border-[#F06449] bg-[#F06449]/25 text-white"
                              : val
                              ? "border-white/12 bg-[#1A2233] text-[#F1F3F7] hover:border-[#F06449]/50"
                              : "border-dashed border-white/10 bg-transparent text-[#606B7F] hover:text-[#9BA5B8]"
                          }`}
                        >
                          {active ? "..." : val || "Livre"}
                        </button>
                        {val && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftCtrl((p) => ({
                                ...p,
                                profile: "custom",
                                bindings: { ...p.bindings, [key]: "" },
                              }))
                            }
                            title="Limpar tecla"
                            className="rounded p-1 text-[#636E82] hover:text-[#E84855]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
