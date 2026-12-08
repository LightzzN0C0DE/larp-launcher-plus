export type PageId =
  | "dashboard"
  | "settings"
  | "controls"
  | "mods"
  | "saves"
  | "cache"
  | "updater"
  | "diagnostics";

export interface EnvOptions {
  streamBudgetMb: number | null;
  cardBudgetMb: number | null;
  lockConsoleCli: boolean;
  skipIntroBink: boolean;
  skipBink: string;
  darkTitle: string;
  noTearing: boolean;
  hdr: boolean;
  hdrMaxNits: number | null;
  hdrPaperWhite: number | null;
  fgHudless: boolean;
  fgPaceMade: boolean;
  reflexSleep: boolean;
  mfgUnlockerDll: string;
  streamlineDir: string;
  dittosrDir: string;
  dlssLog: boolean;
  mouseCamera: string;
  mouseCameraSens: string;
  mapMouse: string;
  mapWheelInvert: boolean;
  dsHaptics: string;
  hapticsGainDb: string;
  dsLightbar: string;
  dsTriggerRumble: string;
  sdlSwitchProNintendoLayout: boolean;
  preloadThreads: string;
  pipelineHoldPriority: string;
  keepDrawnPipelines: boolean;
  pipelineWaitMs: number | null;
  keptMipsMb: number | null;
  descriptorStripes: string;
  audioLock: boolean;
  textureAtCache: boolean;
  copyMemo: boolean;
  dstorageWorkers: number | null;
  dstorageStagingMb: number | null;
  hostRamFloorMb: number | null;
  ownerlessViews: number | null;
  quadVariantWait: boolean;
  trainer: boolean;
  noMods: boolean;
  hostName: string;
  logFilter: string;
  noAdvisor: boolean;
}

export interface AmdOptions {
  antilag2: boolean;
  noLiveQuads: string;
  heapFirstLane: string;
  compilerGuard: boolean;
  warmBad: boolean;
  coherentViews: boolean;
  loopExit: string;
  joinEdges: string;
  evenPacing: boolean;
  deferDiscards: boolean;
  amdGlassPrepass: boolean;
  fsrAutoExposure: string;
  fsrPreExposure: string;
}

export interface BisectOptions {
  d3d12Dred: boolean;
  d3d12Debug: boolean;
  disableAgility: boolean;
  disableByteViews: boolean;
  disableShaderReplace: boolean;
  disablePipelineBlobs: boolean;
  stacksAtKill: boolean;
  disableWatchdog: boolean;
  leaveOutHashes: string;
  unimplementedZero: boolean;
}

export interface LauncherConfig {
  uiLanguage: "pt-BR" | "en";
  larpDir: string;
  gameDir: string;
  customCacheDir: string;
  customDataDir: string;
  pipelineCacheDir: string;
  updateChannel: "auto" | "nvidia" | "amd";
  larpSource: "official" | "plus";
  /** Larp builds ("ports") the player added or installed. */
  ports: string[];
  launcherAutoUpdate: boolean;
  autoGpuDiag: boolean;
  presetsV2?: boolean;
  consoleProfile: "series-x" | "series-s";
  inputPreset: "auto" | "kbm" | "xbox" | "playstation";
  skipIntroArg: boolean;
  lightModeWhilePlaying: boolean;
  closeToTrayUnused: boolean;
  envOptions: EnvOptions;
  bisectOptions: BisectOptions;
  amdOptions: AmdOptions;
  customEnv: Record<string, string>;
  lastExitCode: number | null;
  lastPlayedAt: string | null;
  totalLaunches: number;
}

export interface NativeLarpSettings {
  language: string;
  resolution: string;
  frameRate: string;
  upscaler: string;
  upscalerMode: string;
  upscalerSharpening: string;
  hudPlacement: string;
  hudScale: string;
  exposure: string;
  frameGeneration: string;
  frameGenerator: string;
  reflex: string;
  textureDetail: string;
  nvapiCvv: string;
  firstPerson: string;
  scalingMode: string;
  taa: string;
  motionBlur: string;
  gamma: string;
  syncInterval: string;
  directionalScreenSpaceShadowQuality: string;
  rtDirectionalShadows: string;
  rtLocalShadows: string;
  shadowSoftShadows: string;
  pipelineCacheDir: string;
  keepGraphicsPipelines: string;
  menuControls: string;
  menuPrompts: string;
  menuDsTriggers: string;
  menuMfgUnlocker: string;
  menuFgBackend: string;
  menuDisplayMode: string;
  menuStretch: string;
  menuPerfOverlay: string;
  menuPanelCorner: string;
  menuPanelScale: string;
  menuPanelOpacity: string;
  menuPanelColor: string;
  menuPanelSmallDetail: string;
  menuAdvisor: string;
}

export interface ControlsConfig {
  exists: boolean;
  path: string;
  profile: string;
  sensitivity: string;
  adsSensitivity: string;
  invertY: boolean;
  wheelInvert: boolean;
  vehicleAutoCenter: string;
  keyboardDriving: boolean;
  lmbMelee: boolean;
  walkScale: string;
  stickDragRange: string;
  flightMouse: boolean;
  bindings: Record<string, string>;
}

export interface BuildInfo {
  rawHeader: string;
  version: string;
  channel: string;
  branch: string;
  commit: string;
  sha256: string;
  builtUtc: string;
  shaderCacheImpact: string;
  larpExeExists: boolean;
  shaderReplaceCount: number;
}

export interface GpuInfo {
  name: string;
  vendor: "nvidia" | "amd" | "intel" | "unknown";
  vramMb: number;
  driverVersion: string;
  isIntegrated: boolean;
}

export interface HardwareInfo {
  gpus: GpuInfo[];
  primaryGpu: GpuInfo | null;
  hasMultipleGpus: boolean;
  cpuName: string;
  logicalCores: number;
  totalRamMb: number;
  availableRamMb: number;
  pagefileTotalMb: number;
  nvShaderHeapMb: number | null;
  nvProfileRaw: string;
  defenderExcluded: boolean | null;
  conflictingProcesses: string[];
}

export interface HealthCheckItem {
  id: string;
  status: "ok" | "warn" | "error" | "info";
  titleKey: string;
  detail: string;
  action: string | null;
}

export interface HealthReport {
  readyToLaunch: boolean;
  items: HealthCheckItem[];
  recommendedConsole: "series-x" | "series-s";
  recommendedStreamBudget: number | null;
  recommendedNvHeap: number;
}

export interface SaveImportPlan {
  containers: string[];
  replaces: string[];
  hasStorage: boolean;
  target: string;
}

export interface PortInfo {
  dir: string;
  version: string;
  channel: string;
  active: boolean;
  saved: boolean;
}

export interface LauncherRelease {
  version: string;
  name: string;
  publishedAt: string;
  notes: string;
  url: string;
  current: boolean;
}

export interface CrashDiagnosis {
  exitCode: number;
  hexCode: string;
  offset: string | null;
  severity: "error" | "warn" | "ok";
  titleKey: string;
  cause: string;
  fixes: string[];
  suggestedAction: string | null;
  crashExcerpt: string | null;
  /** Cause already known: shown as a big notice. */
  known?: boolean;
}

export interface ProcessStatus {
  running: boolean;
  pid: number | null;
  mode: "idle" | "playing" | "preloading";
  startedAt: string | null;
  shaderPercent: number | null;
  shaderDone: boolean;
  statusLine: string;
  lastExitCode: number | null;
  logPath: string;
}

export interface ModItem {
  name: string;
  fileName: string;
  extension: string;
  path: string;
  enabled: boolean;
  sizeBytes: number;
  sourceDir: string;
}

export interface RuntimeComponent {
  id: string;
  name: string;
  path: string;
  installed: boolean;
  required: boolean;
  details: string;
}

export interface ModsOverview {
  mods: ModItem[];
  runtimes: RuntimeComponent[];
  modsDir: string;
}

export interface SaveBackupItem {
  fileName: string;
  path: string;
  createdAt: string;
  sizeBytes: number;
}

export interface MigrationSource {
  id: string;
  name: string;
  path: string;
  hasSaves: boolean;
  hasStorage: boolean;
  sizeBytes: number;
}

export interface SavesOverview {
  titleId: string;
  dataDir: string;
  hasSaves: boolean;
  hasStorage: boolean;
  savesFileCount: number;
  storageFileCount: number;
  totalSizeBytes: number;
  lastModified: string | null;
  backups: SaveBackupItem[];
  migrationSources: MigrationSource[];
}

export interface DriverBlobFolder {
  name: string;
  path: string;
  sizeBytes: number;
  fileCount: number;
  modifiedAt: string;
  isLegacy: boolean;
}

export interface CacheOverview {
  cacheDir: string;
  pipelinesDir: string;
  totalSizeBytes: number;
  shadersSizeBytes: number;
  pipelinesSizeBytes: number;
  imagesSizeBytes: number;
  dstorageSizeBytes: number;
  hasDrawnPipelines: boolean;
  drawnPipelinesCount: number;
  blobFolders: DriverBlobFolder[];
  defenderExcluded: boolean | null;
}

export interface ReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256: string | null;
  kind: "update" | "full" | "other";
  channel: "nvidia" | "amd" | "linux" | "other";
}

export interface ReleaseInfo {
  tagName: string;
  name: string;
  publishedAt: string;
  prerelease: boolean;
  body: string;
  htmlUrl: string;
  source: "github" | "codeberg" | "plus";
  shaderCacheImpact: "NONE" | "PARTIAL" | "FULL" | "UNKNOWN";
  assets: ReleaseAssetInfo[];
}

export interface UpdateProgressEvent {
  stage: "downloading" | "verifying" | "extracting" | "done" | "error";
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
}

export interface LogLineEvent {
  line: string;
  level: "info" | "warn" | "error" | "system";
  timestamp: string;
}

export interface ReportPreview {
  endpoint: string | null;
  json: string;
  bytes: number;
  logPath: string;
  logFound: boolean;
}

export interface ReportSent {
  id: string;
}

export interface LauncherUpdate {
  current: string;
  version: string;
  notesUrl: string;
  downloadUrl: string;
  sha256: string;
  sizeBytes: number;
}
