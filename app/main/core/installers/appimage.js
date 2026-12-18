'use strict';
/**
 * installers/appimage.js — download → chmod → integrate (icon + .desktop),
 * Gear-Lever-style in-place updates that keep the same filename so the
 * launcher entry stays valid. Linux only.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { chmod } = require('fs').promises;

const { download } = require('../downloads');
const { generateFallbackIcon, extractAppImageMeta } = require('../icons');
const desktop = require('../desktop');

const available = () => process.platform === 'linux';

function appsDir(settings) {
  return settings.get('appsDir') || path.join(os.homedir(), 'Applications');
}

/** The file an AppImage update must land on (same name ⇒ same .desktop). */
function targetPath(entry, settings) {
  return entry.installPath || path.join(appsDir(settings), entry.assetName);
}

async function install(ctx, { entry, release, asset, job }) {
  if (!available()) throw new Error('AppImage installation is only available on Linux.');
  const dir = appsDir(ctx.settings);
  fs.mkdirSync(dir, { recursive: true });
  const dest = targetPath(entry, ctx.settings);

  const dl = download(asset.url, path.dirname(dest), { filename: path.basename(dest), onProgress: (p) => ctx.jobs.progress(job.id, p.received, p.total, asset.name) });
  job.onCancel = dl.cancel;
  await dl.promise;
  await chmod(dest, 0o755);

  ctx.jobs.update(job.id, { detail: 'Integrating with the desktop…' });
  const integration = await integrate(ctx, dest, entry, release, asset);

  return {
    installPath: dest,
    desktopPath: integration.desktopPath,
    iconPath: integration.iconPath,
  };
}

/** Write the .desktop entry + icon for an AppImage. */
async function integrate(ctx, appImagePath, entry, release, asset) {
  const meta = await extractAppImageMeta(appImagePath, { id: entry.id, name: entry.name });
  const iconPath = meta.iconPath || generateFallbackIcon(entry.id, entry.name || entry.id, path.join(desktop.GH3DEB_DIR(), 'icons'));
  const desktopPath = desktop.writeDesktopFile({
    id: entry.id,
    name: meta.name || entry.name || entry.id,
    exec: `"${appImagePath}"`,
    icon: iconPath,
    description: entry.summary || '',
    categories: entry.categories || ['Utility'],
    origin: { source: entry.source, project: entry.project, tag: release.tag, asset: asset.name },
  });
  if (ctx.settings.get('createDesktopShortcut')) {
    copyToDesktop(entry.id, meta.name || entry.name, desktopPath);
  }
  return { desktopPath, iconPath, appIconName: meta.Icon || null };
}

/** Optionally also drop a launcher copy on the user's Desktop folder. */
function copyToDesktop(id, name, desktopPath) {
  const desktopDir = path.join(os.homedir(), 'Desktop');
  try {
    if (!fs.existsSync(desktopDir)) return;
    const dest = path.join(desktopDir, `gh3deb-${id}.desktop`);
    fs.copyFileSync(desktopPath, dest);
    fs.chmodSync(dest, 0o755); // some desktop environments require the exec bit
  } catch { /* cosmetic only */ }
}

/**
 * Update in place: download to `<name>.new` next to the current file and
 * atomically replace it. The .desktop entry keeps pointing at the same path.
 */
async function update(ctx, entry, { release, asset, job }) {
  if (!available()) throw new Error('AppImage updates are only available on Linux.');
  const dest = targetPath(entry, ctx.settings);
  if (!fs.existsSync(dest)) throw new Error(`Installed AppImage not found: ${dest}`);

  const tmp = `${dest}.new`;
  const dl = download(asset.url, path.dirname(tmp), { filename: path.basename(tmp), onProgress: (p) => ctx.jobs.progress(job.id, p.received, p.total, asset.name) });
  job.onCancel = dl.cancel;
  await dl.promise;
  await chmod(tmp, 0o755);
  fs.renameSync(tmp, dest);

  // refresh icon + origin keys in the .desktop entry
  const integration = await integrate(ctx, dest, entry, release, asset);
  return { installPath: dest, desktopPath: integration.desktopPath, iconPath: integration.iconPath, replaced: true };
}

async function uninstall(ctx, entry) {
  const removed = [];
  if (entry.installPath && fs.existsSync(entry.installPath)) { fs.unlinkSync(entry.installPath); removed.push(entry.installPath); }
  if (entry.desktopPath && fs.existsSync(entry.desktopPath)) { fs.unlinkSync(entry.desktopPath); removed.push(entry.desktopPath); }
  desktop.removeDesktopEntry(entry.id);
  const desktopDir = path.join(os.homedir(), 'Desktop');
  const shortcut = path.join(desktopDir, `gh3deb-${entry.id}.desktop`);
  if (fs.existsSync(shortcut)) fs.unlinkSync(shortcut);
  return removed;
}

/** Installed version still on disk? (file present + desktop entry) */
function verifyInstalled(ctx, entry) {
  return !!(entry.installPath && fs.existsSync(entry.installPath));
}

module.exports = { available, install, update, uninstall, integrate, verifyInstalled, appsDir, targetPath };
