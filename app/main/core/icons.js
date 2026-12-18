'use strict';
/**
 * icons.js — icon handling for installed apps.
 * For AppImages: extract the real icon from the image via the embedded
 * runtime (`--appimage-extract`), as Gear Lever does. Fallback: generate a
 * clean lettered SVG tile so the launcher never shows a blank icon.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { GH3DEB_DIR } = require('./desktop');

function execFileP(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 60000, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || ''), err });
    });
  });
}

const PALETTE = [
  ['#4f7cff', '#7c3aed'], ['#0ea5e9', '#22d3ee'], ['#f59e0b', '#ef4444'],
  ['#10b981', '#14b8a6'], ['#ec4899', '#8b5cf6'], ['#6366f1', '#06b6d4'],
];

/** Generate a simple SVG tile with the app initial. Returns the icon path. */
function generateFallbackIcon(id, name, iconsDir) {
  fs.mkdirSync(iconsDir, { recursive: true });
  const file = path.join(iconsDir, `${id}.svg`);
  const letter = String(name || id || '?').trim().charAt(0).toUpperCase() || '?';
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [c1, c2] = PALETTE[h % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect x="8" y="8" width="112" height="112" rx="28" fill="url(#g)"/>
<text x="64" y="86" font-family="system-ui,Segoe UI,Roboto,sans-serif" font-size="64" font-weight="700" fill="#ffffff" text-anchor="middle">${letter}</text>
</svg>`;
  fs.writeFileSync(file, svg);
  return file;
}

function findIconInTree(root, iconName) {
  const exts = ['.svg', '.png', '.xpm'];
  const wanted = iconName ? exts.map((e) => iconName + e) : [];
  const hits = [];
  const walk = (dir, depth) => {
    if (depth > 6) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else {
        const lower = e.name.toLowerCase();
        if (wanted.some((w) => e.name.toLowerCase() === w.toLowerCase())) hits.unshift(p); // exact name first
        else if (/\.svg$/.test(lower) || /\.png$/.test(lower)) hits.push(p);
      }
    }
  };
  walk(root, 0);
  return hits[0] || null;
}

/**
 * Extract icon + desktop-entry metadata from an AppImage.
 * Returns { name, exec, iconPath } — iconPath may be null when nothing found.
 */
async function extractAppImageMeta(appImagePath, { id, name }) {
  const iconsDir = path.join(GH3DEB_DIR(), 'icons');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh3deb-icon-'));
  const sq = path.join(tmp, 'squashfs-root');
  try {
    // 1) the embedded .desktop entry tells us Name / Icon / Exec
    await execFileP(appImagePath, ['--appimage-extract', '*.desktop'], { cwd: tmp });
    let meta = {};
    const desktopFile = findDesktopIn(sq);
    if (desktopFile) meta = parseDesktopSafe(desktopFile);

    // 2) pull the icon: hicolor tree first, then root-level pngs/svgs
    let iconSrc = null;
    const iconName = meta.Icon || '';
    if (iconName) {
      await execFileP(appImagePath, ['--appimage-extract', 'usr/share/icons'], { cwd: tmp });
      iconSrc = findIconInTree(sq, iconName);
    }
    if (!iconSrc) {
      for (const pattern of ['*.svg', '*.png']) {
        await execFileP(appImagePath, ['--appimage-extract', pattern], { cwd: tmp });
        iconSrc = findIconInTree(sq, iconName);
        if (iconSrc) break;
      }
    }
    let iconPath = null;
    if (iconSrc) {
      fs.mkdirSync(iconsDir, { recursive: true });
      iconPath = path.join(iconsDir, `${id}${path.extname(iconSrc).toLowerCase() || '.png'}`);
      fs.copyFileSync(iconSrc, iconPath);
    }
    return { name: meta.Name || name, exec: meta.Exec || null, iconPath };
  } catch {
    return { name, exec: null, iconPath: null };
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

function findDesktopIn(sqRoot) {
  try {
    const root = path.join(sqRoot);
    for (const f of fs.readdirSync(root)) if (f.endsWith('.desktop')) return path.join(root, f);
    const usr = path.join(root, 'usr', 'share', 'applications');
    for (const f of fs.readdirSync(usr)) if (f.endsWith('.desktop')) return path.join(usr, f);
  } catch { /* none */ }
  return null;
}

function parseDesktopSafe(file) {
  try {
    const { parseDesktopFile } = require('./desktop');
    return parseDesktopFile(fs.readFileSync(file, 'utf8'));
  } catch { return {}; }
}

module.exports = { generateFallbackIcon, extractAppImageMeta };
