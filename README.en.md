# LARP Launcher Plus

English · [Português](README.md)

Open-source launcher for **[larp](https://github.com/larpcity/larp)** (the Xbox Series → Windows D3D12 compatibility layer). It supports both the **NVIDIA** and **AMD** builds and adds an **opt-in log report**, so the maintainers can see what breaks on other people's PCs.

It is a fork of [launcher-larp](https://github.com/silviohmartins/launcher-larp) by **silviohmartins** (GPL-3.0), who deserves the credit for the base features. This fork adds the log report, security hardening and the transparency described below.

> This launcher does **not** contain or download any game files. You need your own copy of the game and of larp.

## Features

- **Hybrid mode**: writes larp's native options to `settings.ini` / `menu_style.ini`, so the F10 menu stays live. Only options with no native setting go through environment variables.
- **Series X / Series S console profile**, input profiles (keyboard and mouse, Xbox, PlayStation), a `controls.ini` editor, and DualSense support (haptics, lightbar, triggers).
- **Shader precompile** (`LARP_PRELOAD=1`).
- **One-click pre-flight**: VRAM, game files present, NVIDIA shader heap, and conflicts with Steam Input, DS4Windows and reWASD.
- **Updater** for the official larp builds (NVIDIA and AMD), with **mandatory SHA-256** (see below).
- **Live `play.log`** view, crash exit-code reading, a bisect mode and a zip-logs button (`larp zip-logs`).
- Save backup and restore, mods and cache pages.
- **Opt-in log report** that shows you exactly what will leave your PC.
- **Light mode while playing** (on by default): when the game starts, the UI closes and only a small process (~10 MB) keeps writing the log. When the game exits, the window comes back with the session result. While idle, the launcher uses 0% CPU, because it is event-driven and does no polling.
- **New-version notice** for your larp build (NVIDIA or AMD), from one GitHub call when the launcher starts.

## Download and verify

1. Download the ZIP from [Releases](../../releases). GitHub Actions builds it from the tagged source.
2. Check the hash and compare it with the release table or `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\larp-launcher-plus.exe
   ```
3. Optional build provenance check: `gh attestation verify .\larp-launcher-plus.exe --repo LightzzN0C0DE/larp-launcher-plus`
4. Unzip it anywhere and run `larp-launcher-plus.exe`. No installer and no admin rights are needed.

### Requirements

- Windows 10 or 11, 64-bit (the same as larp).
- No vcruntime or other package to install: the Visual C++ runtime is built into the `.exe`, the UCRT ships with Windows, and larp carries its own DLLs in `bin`.
- The UI uses the **Microsoft Edge WebView2 Runtime**, which ships with Windows 11 and with Windows 10 when Edge is up to date. If the launcher does not open (for example on a "debloated" Windows without Edge), install Microsoft's [WebView2 Runtime (Evergreen Bootstrapper)](https://developer.microsoft.com/microsoft-edge/webview2/).

## NVIDIA and AMD builds

Both builds are published by the official [`larpcity/larp`](https://github.com/larpcity/larp/releases) repository:

| Build | Release | Assets |
| --- | --- | --- |
| NVIDIA | `vX.Y.Z` | `larp-vX.Y.Z-windows-FULL.zip` / `-UPDATE.zip` |
| AMD | `vX.Y.Z-amd.N` (pre-release) | `larp-vX.Y.Z-amd.N-windows-amd-FULL.zip` / `-UPDATE.zip` |

The **Updater** tab's `auto` channel picks the build that matches your GPU, or you can pin `nvidia` or `amd`. Updates keep your `data\`, `cache\`, `logs\`, `mods\`, `controls.ini`, `options.ini` and `game-dir.txt`.

### Plus builds (with fixes)

In **Updater → Build source**, pick **Plus** to get our fixes that are not in the official larp yet. They come from the public fork [`LightzzN0C0DE/larp-1`](https://github.com/LightzzN0C0DE/larp-1) (see `PLUS.md` there):

- branch `plus` (NVIDIA base `vX.Y.Z`) and `plus-amd` (AMD base `vX.Y.Z-amd.N`), each carrying only the extra commits on top of the official release;
- tags `vX.Y.Z-plus.N` and `vX.Y.Z-amd.N-plus.N`, built by GitHub Actions from that source, with SHA-256 and attestation;
- it is an **UPDATE** only (`larp.exe` and `BUILD.txt`) applied over the official build of the same version. The launcher refuses to install it if that official build is not installed. Nothing else from the official package is redistributed.

## Launcher self-update

On start the launcher checks this repository's releases. If there is a newer version it downloads `larp-launcher-plus.exe`, checks the SHA-256 GitHub publishes, swaps the `.exe` (the old one becomes `.old` and is deleted on the next start) and reopens. Never while the game runs. It can be turned off in **Updater → Launcher**, leaving a one-click update.

## Log report (opt-in)

The **Diagnostics & Logs** tab has a **Send a log report** card. Nothing is sent until you:

1. click **Prepare and view the report**, which builds the report on your PC and removes personal data;
2. read the exact JSON that will be sent, shown in full;
3. tick the consent box;
4. click **Send**.

After a GPU crash (device removed/hung), the launcher turns on larp's GPU diagnostics (`LARP_D3D12_DRED`) for the next sessions, until one ends without a crash, so the next report names the command that hung the card. In normal play it stays off and costs no FPS. It can be turned off in **Diagnostics**.

You then get a short ID, such as `LR-7K3Q9XPA`, to paste on Discord.

**What is sent:** the end of larp's `play.log` and `crashes.log`, the larp and launcher versions, GPU, VRAM, driver, RAM, Windows version, the launcher options that were on (profile, diagnostic flags; no paths and no custom variable values), any note you write and, if you fill it in, your Discord name (so we know whose log it is and can reply).

**What is never sent:** game files, dumps, minidumps, saves, screenshots, your user name, PC name or IP, and environment variable values. For example, a path like `C:\Users\Name\...` becomes `C:\Users\<user>\...`, and the game and larp folders become `<game-dir>` and `<larp-dir>`. The game has its own minidump upload to a third-party service. This launcher does not touch it.

**Where it goes and who reads it:** reports go to one address, a Cloudflare Worker whose code is in [`worker/`](worker/). Cloudflare runs the infrastructure. Only the launcher maintainers read the reports, in a private R2 bucket (deleted after 30 days) and/or a private Discord channel. Your IP is used only to rate-limit sends to 3 per minute and is never stored. No secret, such as a webhook URL, is in the launcher.

**Read your own log:** open the `Larp\logs\` folder (there is a button in the Diagnostics tab) and open `play.log` in Notepad. Crashes are logged in `Larp\data\<TitleId>\crashes.log`. These files stay on your PC.

## Transparency (antivirus and reviewers)

- The code is open source and not obfuscated. GitHub Actions builds every release and publishes its hash and a build attestation.
- **Network** — the launcher contacts only these addresses:
  - `api.github.com/repos/larpcity/larp/releases`, `api.github.com/repos/gamingwithhomie/larp/releases` and `codeberg.org/api/v1/repos/larpcity/larp/releases`, to list larp releases;
  - `api.github.com/repos/LightzzN0C0DE/larp-1/releases` (Plus builds) and `api.github.com/repos/LightzzN0C0DE/larp-launcher-plus/releases/latest` (launcher self-update);
  - downloads only from `github.com/larpcity/larp/releases/download/`, `github.com/gamingwithhomie/larp/releases/download/`, `codeberg.org/larpcity/larp/releases/download/`, `github.com/LightzzN0C0DE/larp-1/releases/download/` and, for the launcher itself, `github.com/LightzzN0C0DE/larp-launcher-plus/releases/download/`, and **only when the release publishes a SHA-256** (GitHub's asset digest or the table in the release notes). Without a hash, the install is refused;
  - the report endpoint, only when you click Send.
- **No hidden PowerShell** and no `-ExecutionPolicy Bypass`. GPU and VRAM are read through WMI and a read-only registry query.
- **Admin rights only on click**, always through the Windows UAC prompt:
  - a Windows Defender exclusion, only for larp's `cache\pipelines` folder. The exact command is shown first and runs in a visible window;
  - larp's own `larp.exe nv-profile`, for the NVIDIA shader heap.
- No automatic telemetry.

## Deploy the Worker (maintainers)

You need a Cloudflare account (the free plan is enough) and Node.js.

```powershell
cd worker
npm install
npx wrangler login
npx wrangler r2 bucket create larp-reports
npx wrangler secret put DISCORD_WEBHOOK_URL   # optional: paste a PRIVATE channel's webhook
npx wrangler deploy
```

1. In the Cloudflare dashboard, go to **R2 › larp-reports › Settings › Object lifecycle rules** and add a rule that deletes objects after 30 days.
2. Optional: add a global daily cap. Run `npx wrangler kv namespace create DAILY`, paste the id into `wrangler.toml`, and deploy again.
3. Copy the URL that the deploy prints, such as `https://larp-report.<account>.workers.dev`. Set it in **GitHub › Settings › Secrets and variables › Actions › Variables** as `LARP_REPORT_ENDPOINT`. It is not a secret.
4. Push a new tag. That release has report sending enabled and shows the endpoint in its notes.

To read a report, open `reports/<ID>.json` in R2, or find its message in the Discord channel.

## Build from source

You need Node.js 22+ and stable Rust (MSVC).

```powershell
npm ci
npx tauri dev
$env:LARP_REPORT_ENDPOINT = "https://larp-report.<account>.workers.dev"   # optional
npx tauri build --no-bundle      # src-tauri\target\release\larp-launcher-plus.exe
cargo test --manifest-path src-tauri/Cargo.toml
node --test worker/test/worker.test.js
```

## License and credits

GPL-3.0-or-later (see [LICENSE](LICENSE)).

- Original launcher: [silviohmartins/launcher-larp](https://github.com/silviohmartins/launcher-larp) (GPL-3.0). Its commit history is kept in this repository.
- larp: [larpcity/larp](https://github.com/larpcity/larp).
