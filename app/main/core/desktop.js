'use strict';
/**
 * desktop.js — cross-platform desktop launcher integration:
 *   linux : ~/.local/share/applications/*.desktop (+ icon file, XDG refresh)
 *   win   : .lnk shortcuts on the Desktop and Start Menu (Electron shell)
 *   mac   : app bundles placed in ~/Applications (docked by Finder)
 * Every .desktop file carries X-GH3Deb-* keys with the app's origin references
 * (source, project, tag, asset) so the launcher itself documents provenance.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const GH3DEB_DIR = () => path.join(os.homedir(), '.local', 'share', 'gh3deb');

function linuxAppsDir() {
  return process.env.XDG_DATA_HOME
    ? path.join(process.env.XDG_DATA_HOME, 'applications')
    : path.join(os.homedir(), '.local', 'share', 'applications');
}

function desktopEntryPath(id) {
  return path.join(linuxAppsDir(), `gh3deb-${id}.desktop`);
}

/** Write a freedesktop .desktop entry. */
function writeDesktopFile({ id, name, exec, icon, description = '', categories = [], terminal = false, origin = {} }) {
  const file = desktopEntryPath(id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const cat = (categories.length ? categories : ['Utility']).join(';') + ';';
  const esc = (s) => String(s || '').replace(/"/g, "'");
  const lines = [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${esc(name)}`,
    description ? `Comment=${esc(description)}` : null,
    `Exec=${esc(exec)}`,
    `TryExec=${esc(exec)}`,
    `Icon=${icon ? esc(icon) : 'application-x-executable'}`,
    'Terminal=' + (terminal ? 'true' : 'false'),
    `Categories=${cat}`,
    `StartupWMClass=gh3deb-${id}`,
    'NoDisplay=false',
    origin.source ? `X-GH3Deb-Source=${origin.source}` : null,
    origin.project ? `X-GH3Deb-Project=${origin.project}` : null,
    origin.tag ? `X-GH3Deb-Tag=${origin.tag}` : null,
    origin.asset ? `X-GH3Deb-Asset=${origin.asset}` : null,
    'X-GH3Deb-Managed=true',
  ].filter(Boolean);
  fs.writeFileSync(file, lines.join('\n') + '\n', { mode: 0o644 });
  // best-effort refresh of the desktop database
  try { require('child_process').exec('update-desktop-database ' + linuxAppsDir(), () => {}); } catch { /* ignore */ }
  return file;
}

/** Parse a .desktop file's [Desktop Entry] section into a map. */
function parseDesktopFile(text) {
  const out = {};
  let inEntry = false;
  for (const line of String(text || '').split('\n')) {
    const t = line.trim();
    if (t.startsWith('[')) { inEntry = t === '[Desktop Entry]'; continue; }
    if (!inEntry) continue;
    const eq = t.indexOf('=');
    if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
  return out;
}

/** Remove the .desktop entry and any icon we installed for `id`. */
function removeDesktopEntry(id) {
  const file = desktopEntryPath(id);
  let removed = false;
  if (fs.existsSync(file)) { fs.unlinkSync(file); removed = true; }
  const iconDir = path.join(GH3DEB_DIR(), 'icons');
  try {
    for (const f of fs.readdirSync(iconDir)) {
      if (f.startsWith(`${id}.`)) { fs.unlinkSync(path.join(iconDir, f)); removed = true; }
    }
  } catch { /* no icons dir */ }
  return removed;
}

// --- Windows & macOS ------------------------------------------------------

function windowsShortcuts(app) {
  // app: {id, name, targetPath, iconPath, description}
  const shell = (() => { try { return require('electron').shell; } catch { return null; } })();
  if (!shell || typeof shell.writeShortcutLink !== 'function') {
    throw new Error('Shortcut creation requires the Electron shell (not available in tests).');
  }
  const created = [];
  const opts = {
    target: app.targetPath,
    description: app.description || app.name,
    icon: app.iconPath || app.targetPath,
    iconIndex: 0,
  };
  const desktopDir = path.join(os.homedir(), 'Desktop');
  const startMenuDir = path.join(os.homedir(), 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  for (const dir of [desktopDir, startMenuDir]) {
    if (!fs.existsSync(dir)) continue;
    const lnk = path.join(dir, `${app.name}.lnk`);
    if (shell.writeShortcutLink(lnk, 'create', opts)) created.push(lnk);
  }
  return created;
}

function removeWindowsShortcuts(app) {
  const fsOps = [];
  const desktopDir = path.join(os.homedir(), 'Desktop');
  const startMenuDir = path.join(os.homedir(), 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  for (const dir of [desktopDir, startMenuDir]) {
    const lnk = path.join(dir, `${app.name}.lnk`);
    if (fs.existsSync(lnk)) { fs.unlinkSync(lnk); fsOps.push(lnk); }
  }
  return fsOps;
}

/**
 * macOS: move/copy an extracted .app bundle into ~/Applications.
 * Returns the destination bundle path.
 */
function macInstallAppBundle(bundlePath) {
  const destDir = path.join(os.homedir(), 'Applications');
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, path.basename(bundlePath));
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(bundlePath, dest, { recursive: true });
  return dest;
}

module.exports = {
  writeDesktopFile, parseDesktopFile, removeDesktopEntry, desktopEntryPath,
  windowsShortcuts, removeWindowsShortcuts, macInstallAppBundle, GH3DEB_DIR,
};
