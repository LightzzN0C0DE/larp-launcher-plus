# LARP Launcher

Desktop launcher (Windows · Tauri v2 + Rust + React/TypeScript) for [`gamingwithhomie/larp`](https://github.com/gamingwithhomie/larp) — the open-source Xbox Series to Windows D3D12 compatibility layer.

> **Disclaimer:** Contains **no game files, code, assets, or proprietary SDK DLLs**. You must supply your own unpacked game copy and official LARP runtime package.

## Highlights

- **Smart Hybrid F10 Sync:** Writes native graphics & menu options to `data\<TitleId>\settings.ini` and `menu_style.ini` (plus `controls.ini`, `options.ini`, `game-dir.txt`), keeping the in-game `F10` menu live-editable while reserving `LARP_*` environment variables for paths and env-only switches.
- **Telemetry Launch Cockpit:** One-click **Launch** and **Precompile Shaders (`LARP_PRELOAD=1`)**, Series X / Series S switcher, Input Preset selector (`Auto`, `KB+M`, `Xbox`, `PS5`), live shader compilation progress bar.
- **Pre-Flight Health Check:** Detects true GPU VRAM (>4 GB via registry `qwMemorySize`), RAM/pagefile, NVIDIA Shader Heap (`larp.exe nv-profile` + UAC 1-click `1024`/`2048 MiB`), `ttdb_graphics.ttpf` (`34,411,776` bytes) & `appdata0.rpf` validation, Windows Defender exclusion, and Steam/DS4Windows conflicts.
- **Visual `controls.ini` Editor + DualSense:** Interactive keyboard/mouse button capture, Modern PC & Classic PC (GTA V) presets, DualSense adaptive triggers/USB haptics/lightbar, and Switch Pro Nintendo layout (`SDL_GAMECONTROLLERCONFIG`).
- **Mods & Runtimes Manager:** Enable/disable individual `.dll`/`.asi` mods in `Larp\mods\`, toggle `LARP_TRAINER` (Z-ROX) & `LARP_HOST_NAME`, inspect DLSS/FSR/Agility/SDL3/Streamline/DittoSR/MFG status.
- **Safe Save Manager & Migrator:** Always bundles `saves\` + `storage\` together with pre-restore safety backups; auto-detects and migrates Darner / VIctory / FoxHound profiles without copying foreign `settings.ini` or `temp\`.
- **Cache Manager:** Per-driver `blobs-windows-v1-*` cleanup, custom `pipeline_cache_dir`, `drawn-pipelines.txt` stats, and UAC Windows Defender exclusion toggle.
- **Release Updater (GitHub + Codeberg fallback):** Auto-detects NVIDIA (`main`) vs AMD (`amd-test`) channel, displays **Shader Cache Impact (`NONE` / `PARTIAL` / `FULL`)**, verifies **SHA-256**, and extracts safely preserving `data\`, `cache\`, `controls.ini`, `game-dir.txt`, and `mods\`.
- **Live Logs & Post-Crash Diagnosis:** Streams `play.log` live, diagnoses known exit codes (`0x887A0005`, `0x887A0006`, `0xC0000005`, `0xC0000409`, `0x80000003`) and `crashes.log` offsets (`+0x3e42541`, `+0x247af2d`, `+0x2219650`, `+0x2237178`, `+0x23cf683`, etc.), provides Bisect switches, and 1-click sanitized `larp.exe zip-logs`.
- **Bilingual UI:** Português (Brasil) & English (`PT-BR` / `EN-US`).

## Development & Build

Prerequisites: Windows 10/11 x64, [Rust](https://rustup.rs/), [Bun](https://bun.sh/) (or Node.js), Visual Studio 2022 C++ Build Tools, WebView2.

```powershell
# Install frontend deps
bun install

# Run in dev mode
bun run tauri dev

# Build release executable (portable, no installer)
bun run tauri build --no-bundle

# Build NSIS / MSI installers
bun run tauri build
```

### Portable Mode
Create an empty `larp-launcher.json` (containing `{}`) next to `larp-launcher.exe` to store launcher settings beside the executable instead of `%LOCALAPPDATA%\larp-launcher\config.json`. Any `Larp\` folder next to the executable is auto-detected on startup.

## License

GPL-3.0-or-later (compatible with `gamingwithhomie/larp`).
