# gh3deb Desktop

Cross-platform **Electron** desktop manager for applications published on **GitHub** and
**GitLab** releases — the "best of both worlds" between
[Gear Lever](https://github.com/mijorus/gearlever) (local AppImage management, desktop
integration, in-place updates) and [AppImage Pool](https://github.com/prateekmedia/appimagepool)
(catalog-driven discovery with direct downloads), extended to **.deb** and **.rpm** packages.

## What it does

- **Discover** — a curated catalog (51+ apps migrated from the CLI catalog + GUI/AppImage
  entries) searchable by name/summary/repo with categories; **any GitHub/GitLab project can be
  added** with "Add repository" and becomes a first-class tracked app.
- **Install** — per-release asset picker with automatic best-asset matching for the running
  OS/architecture (ported from the CLI's matcher, including x86-64 v2/v3/v4 microarchitecture
  selection):
  | Format | How it installs | Platform |
  |---|---|---|
  | `.AppImage` | download → `~/Applications` → `chmod +x` → icon extraction → `.desktop` entry | Linux |
  | `.deb` | download → `pkexec apt-get install ./file.deb` (fallback `dpkg -i`) | Linux |
  | `.rpm` | download → `pkexec dnf/zypper install ./file.rpm` (fallback `rpm -Uvh`) | Linux |
  | portable | `.exe` + `.lnk` shortcuts (Windows), `.dmg`/`.app.zip` → `~/Applications` (macOS), archives on Linux | Win/Mac/Linux |
- **Update** — per-app and bulk update checks against the origin release feed; AppImages are
  replaced **in place** (same filename ⇒ the launcher entry keeps working), debs/rpms are
  upgraded through the system package manager.
- **Track origins** — every installed app is recorded in `installed.json` with source
  (github/gitlab), project, release tag/URL, asset name/URL/size and dates; the generated
  `.desktop` files carry the same references in `X-GH3Deb-*` keys.
- **Desktop icons** — Linux: freedesktop `.desktop` + extracted icon (fallback: generated SVG
  tile); Windows: Desktop + Start Menu shortcuts; macOS: app bundles in `~/Applications`.

## Architecture

```
app/
├── main/               Electron main process (CommonJS, zero runtime deps)
│   ├── main.js         window bootstrap + service wiring
│   ├── preload.js      contextBridge API (window.gh3deb)
│   ├── ipc.js          IPC handlers (install/update/uninstall/updates/settings)
│   └── core/
│       ├── sources.js      GitHub + GitLab release APIs → normalized releases
│       ├── resolve.js      asset matching (format/arch/variant/microarch scoring)
│       ├── version.js      dpkg-compatible version comparison (ported from Go)
│       ├── catalog.js      bundled + custom catalog, repo-URL parsing
│       ├── store.js        installed registry with origin references
│       ├── downloads.js    resumable downloader (retries, Range, cancel)
│       ├── desktop.js      cross-platform launcher integration
│       ├── icons.js        AppImage icon extraction + SVG fallback
│       ├── updater.js      cached update checks across installed apps
│       ├── jobs.js         job/progress manager (IPC events)
│       └── installers/     appimage.js · deb.js · rpm.js · portable.js
├── renderer/           UI (vanilla HTML/CSS/JS, sandboxed, demo mode when API absent)
├── catalog/catalog.json  catalog v2 (generated — see below)
├── scripts/gen-catalog.js  migrates the legacy CLI catalog.toml → catalog.json
└── tests/              node:test suites (version, resolve, catalog, store, sources)
```

Design rules:

- **Zero-dependency core**: the main-process core uses only Node stdlib, so the whole logic is
  testable headless (`node --test`) without Electron installed.
- **Sandboxed renderer**: `contextIsolation: true`, `nodeIntegration: false`; the renderer only
  sees the whitelisted `window.gh3deb` API.
- **Single source of truth for the catalog**: `app/catalog/catalog.json` is generated from the
  CLI's `catalog/catalog.toml` (`npm run gen-catalog` / `make app-catalog`).

## Develop & test

```bash
cd app
npm install          # downloads Electron (only needed to run the GUI)
npm test             # core logic test suite (no Electron needed)
GH3DEB_LIVE=1 npm test  # + live GitHub/GitLab API smoke tests
npm start            # run the desktop app
```

Opening `renderer/index.html` in a plain browser runs the UI with demo data (mock API) —
handy for layout work.

## Package (multi-platform)

```bash
npm run dist:linux   # AppImage + .deb + .rpm
npm run dist:win     # NSIS installer
npm run dist:mac     # .dmg
```

`electron-builder` config lives in `package.json` (`build` key). Icons are picked up from
`build/` when provided (see electron-builder docs); without them the default Electron icon is
used.

## Data locations (Linux)

| What | Where |
|---|---|
| Settings | `~/.config/gh3deb/settings.json` (0600) |
| Installed registry | `~/.config/gh3deb/installed.json` |
| Custom catalog entries | `~/.config/gh3deb/custom-catalog.json` |
| AppImages / portable apps | `~/Applications` (configurable) |
| Launcher entries | `~/.local/share/applications/gh3deb-*.desktop` |
| Extracted icons | `~/.local/share/gh3deb/icons/` |

## Security notes

- Downloads happen over HTTPS only; `.deb`/`.rpm` system installs require interactive polkit
  (`pkexec`) authorization — the app never embeds credentials.
- Optional GitHub/GitLab tokens are stored locally in `settings.json` (mode 0600) and used only
  for release API calls; the UI shows masked values only.
- The renderer CSP blocks remote connections (`connect-src 'none'`); links open through
  `shell.openExternal` with an https-only guard.

## License

GPL-3.0-or-later (inherits the gh3deb fork lineage — see the root README for provenance).
