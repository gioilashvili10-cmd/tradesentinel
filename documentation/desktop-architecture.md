# Essence Desktop: architecture and status

Essence Desktop is the Windows companion app for the Essence trading journal. It lives in `desktop/` (Tauri 2: Rust core + React/TypeScript UI).
It does not replace or change the website: the web app, its backend and its database are untouched by this phase.

## What exists today (phase 1: foundation)

| Area | State |
| --- | --- |
| Tauri 2 project, React UI, 7 pages (Overview, Connections, Accounts, Sync Activity, Notifications, Settings, Diagnostics) | Written |
| Windows tray icon and menu (Open, Pause/Resume synchronization, Open Essence Web, Exit) | Written |
| Close to tray, start minimised, single instance | Written |
| Launch when Windows starts (registers a normal startup entry via the autostart plugin; removable from Windows Settings) | Written |
| Persisted settings (`settings.json` in the app config folder, written atomically) | Written |
| Pause/resume flag for the future sync engine | Written (nothing to pause yet) |
| CI that builds an **unsigned test** installer on a Windows runner (`.github/workflows/desktop-build.yml`) | Written |

**Not verified:** the Rust core and the installer have not been compiled or run yet. The environment this was written in has no network and no Windows, so
the first real build happens in the GitHub Action. Treat everything above as "written, awaiting first build", not "working". The UI was rendered in a browser
against a stub of the native commands only.

## What does not exist yet

Every one of these shows as "Not connected" / "Unavailable" in the app, never as a made-up value:

- Sign-in to an Essence account (needs a device-authorization flow and a device table in the backend: a schema change that needs a backup and approval).
- Local SQLite queue, retries, offline recovery.
- Uploading events and backend acknowledgement (idempotent ingestion route).
- Broker connectors (Tradovate, Rithmic, NinjaTrader AddOn, TradeSea via Rithmic). Each needs official access that is not in hand: Rithmic developer agreement and
  conformance, a Tradovate approved route for prop accounts, a NinjaTrader 8 AddOn project.
- Auto-update (needs the updater plugin, a signing key pair and a release host).
- Windows code signing (needs a real certificate and a real publisher identity).
- Native notifications, diagnostic export.

## Existing Electron wrapper

`electron/` (a 63-line window that loads tradesentinel.co) is left in place. Tauri is the chosen stack for the real companion; remove the Electron wrapper
when Essence Desktop replaces it.

## Security choices already in this phase

- The webview gets only `core:default` (talk to the app's own commands, listen to events). No filesystem, shell, http or opener permission is granted to the page.
- A restrictive CSP (`default-src 'self'`, no remote content). External links open in the system browser from the Rust side only.
- No secrets are stored anywhere in this phase. Tokens will go to Windows Credential Manager (never SQLite or JSON) when sign-in exists.

## Build

```
cd desktop
npm install
npm run tauri dev      # development window (needs Rust and the WebView2 runtime)
npm run tauri build    # unsigned local installer in src-tauri/target/release/bundle/nsis/
```

Or run the "Build Essence Desktop (Windows)" workflow from the Actions tab and download the artifact.

An unsigned installer triggers the Windows SmartScreen warning. That is expected for a test build and must not be worked around; a signed production installer
needs a code-signing certificate.

## Next phases

2. Device-authorization sign-in and device registration (backend routes + migration).
3. Local SQLite queue and the background engine.
4. Ingestion route with idempotency, then upload with acknowledgement.
5. Updater, signing, release pipeline.
6. Connectors, one at a time, starting with the provider whose official access is actually available.
