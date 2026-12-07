import { invoke } from "@tauri-apps/api/core";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import type {
  BuildInfo,
  CacheOverview,
  ControlsConfig,
  CrashDiagnosis,
  HardwareInfo,
  HealthReport,
  LauncherConfig,
  LogLineEvent,
  ModsOverview,
  NativeLarpSettings,
  ProcessStatus,
  ReleaseAssetInfo,
  ReleaseInfo,
  ReportPreview,
  ReportSent,
  SaveBackupItem,
  SavesOverview,
  LauncherUpdate,
  LauncherRelease,
  PortInfo,
  SaveImportPlan,
} from "./types";

export const api = {
  getConfig: () => invoke<LauncherConfig>("get_config"),
  updateConfig: (config: LauncherConfig) => invoke<LauncherConfig>("update_config", { config }),
  getBuildInfo: () => invoke<BuildInfo>("get_build_info"),
  getHardwareAndHealth: () => invoke<[HardwareInfo, HealthReport]>("get_hardware_and_health"),

  getNativeSettings: () => invoke<NativeLarpSettings>("get_native_settings"),
  saveNativeSettings: (settings: NativeLarpSettings) =>
    invoke<void>("save_native_settings", { settings }),

  getControls: () => invoke<ControlsConfig>("get_controls"),
  saveControls: (controls: ControlsConfig) => invoke<ControlsConfig>("save_controls", { controls }),
  getControlsPreset: (preset: "modern" | "classic") =>
    invoke<ControlsConfig>("get_controls_preset", { preset }),

  exportSettingsFile: (destPath: string) => invoke<void>("export_settings_file", { destPath }),
  importSettingsFile: (srcPath: string) =>
    invoke<[NativeLarpSettings, ControlsConfig, number]>("import_settings_file", { srcPath }),

  startGame: (preloadOnly = false) => invoke<ProcessStatus>("start_game", { preloadOnly }),
  stopGame: () => invoke<void>("stop_game"),
  getProcessStatus: () => invoke<ProcessStatus>("get_process_status"),
  getLogBuffer: () => invoke<LogLineEvent[]>("get_log_buffer"),
  readDiskPlayLog: (maxLines = 500) => invoke<string[]>("read_disk_play_log", { maxLines }),
  getLastCrash: () => invoke<CrashDiagnosis | null>("get_last_crash"),
  createZipLogs: () => invoke<string>("create_zip_logs"),
  applyNvProfile: (mb: number | null, remove = false) =>
    invoke<void>("apply_nv_profile", { mb, remove }),

  getModsOverview: () => invoke<ModsOverview>("get_mods_overview"),
  toggleModEnabled: (path: string, enabled: boolean) =>
    invoke<void>("toggle_mod_enabled", { path, enabled }),
  installModFile: (sourceFile: string) => invoke<void>("install_mod_file", { sourceFile }),
  removeModFile: (path: string) => invoke<void>("remove_mod_file", { path }),

  getSavesInfo: () => invoke<SavesOverview>("get_saves_info"),
  backupSaves: (label?: string) => invoke<SaveBackupItem>("backup_saves", { label: label ?? null }),
  restoreSaves: (zipPath: string) => invoke<void>("restore_saves", { zipPath }),
  migrateSaves: (sourceFolder: string) => invoke<void>("migrate_saves", { sourceFolder }),

  getCacheInfo: () => invoke<CacheOverview>("get_cache_info"),
  removeBlobFolder: (folderName: string) => invoke<void>("remove_blob_folder", { folderName }),
  clearCacheData: (includeShaders: boolean) =>
    invoke<void>("clear_cache_data", { includeShaders }),
  setDefenderExclusion: (add: boolean) => invoke<void>("set_defender_exclusion", { add }),
  getDefenderCommand: (add: boolean) => invoke<string>("get_defender_command", { add }),

  prepareLogReport: (note: string, contact: string) =>
    invoke<ReportPreview>("prepare_log_report", { note, contact }),
  /** Native yes/no dialog. */
  askYesNo: (message: string, title: string) =>
    ask(message, { title, kind: "warning", okLabel: "Sim", cancelLabel: "Não" }),
  checkLauncherUpdate: () => invoke<LauncherUpdate | null>("check_launcher_update"),
  applyLauncherUpdate: () => invoke<void>("apply_launcher_update"),
  sendLogReport: (reviewedJson: string, consent: boolean) =>
    invoke<ReportSent>("send_log_report", { reviewedJson, consent }),

  checkReleases: () => invoke<ReleaseInfo[]>("check_releases"),
  installRelease: (asset: ReleaseAssetInfo, targetDir?: string) =>
    invoke<BuildInfo>("install_release", { asset, targetDir: targetDir ?? null }),
  installLocalPort: (zipPath: string, targetDir: string) =>
    invoke<BuildInfo>("install_local_port", { zipPath, targetDir }),
  listPorts: () => invoke<PortInfo[]>("list_ports"),
  inspectSaveImport: (path: string) => invoke<SaveImportPlan>("inspect_save_import", { path }),
  applySaveImport: (path: string) => invoke<string | null>("apply_save_import", { path }),
  usePort: (dir: string) => invoke<LauncherConfig>("use_port", { dir }),
  forgetPort: (dir: string) => invoke<LauncherConfig>("forget_port", { dir }),
  defaultPortsRoot: () => invoke<string>("default_ports_root"),
  listLauncherReleases: () => invoke<LauncherRelease[]>("list_launcher_releases"),

  openPath: (path: string, selectFile = false) => invoke<void>("open_path", { path, selectFile }),
  openGraphicsSettings: () => invoke<void>("open_graphics_settings"),
  openExternalUrl: (url: string) => invoke<void>("open_external_url", { url }),

  pickFolder: async (title: string): Promise<string | null> => {
    const selected = await open({ directory: true, multiple: false, title });
    return typeof selected === "string" ? selected : null;
  },
  pickFile: async (
    title: string,
    filters?: { name: string; extensions: string[] }[]
  ): Promise<string | null> => {
    const selected = await open({ directory: false, multiple: false, title, filters });
    return typeof selected === "string" ? selected : null;
  },
  saveFile: async (
    title: string,
    defaultPath: string,
    filters?: { name: string; extensions: string[] }[]
  ): Promise<string | null> => {
    const selected = await save({ title, defaultPath, filters });
    return typeof selected === "string" ? selected : null;
  },
};

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}
