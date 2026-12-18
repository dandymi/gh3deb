'use strict';
/**
 * installers/portable.js — portable binaries for Windows/macOS (and Linux
 * archives): download into the apps folder, then create launcher shortcuts.
 *   win : .exe/.msi files → .lnk on Desktop + Start Menu
 *   mac : .dmg mounted with hdiutil, .app copied to ~/Applications;
 *         .app.zip extracted similarly
 *   linux: archives extracted into apps/<id>/ (binary paths shown in the UI)
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const { download } = require('../downloads');
const desktop = require('../desktop');

const available = () => true;

function execP(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 5 * 60000, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function appsDir(settings) {
  return path.join(settings.get('appsDir') || path.join(os.homedir(), 'Applications'), 'gh3deb');
}

function platformOf() {
  return process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux';
}

async function install(ctx, { entry, release, asset, job }) {
  const osName = platformOf();
  const dir = path.join(appsDir(ctx.settings), entry.id);
  fs.mkdirSync(dir, { recursive: true });

  const dl = download(asset.url, dir, { filename: asset.name, onProgress: (p) => ctx.jobs.progress(job.id, p.received, p.total, asset.name) });
  job.onCancel = dl.cancel;
  const file = await dl.promise;

  ctx.jobs.update(job.id, { detail: 'Creating launcher…' });
  const lower = asset.name.toLowerCase();
  let installPath = file;

  if (osName === 'win' && lower.endsWith('.exe')) {
    const links = desktop.windowsShortcuts({ id: entry.id, name: entry.name || entry.id, targetPath: file, description: entry.summary || '' });
    return { installPath: file, shortcuts: links };
  }

  if (osName === 'mac' && lower.endsWith('.dmg')) {
    installPath = await installDmg(file, dir, entry);
    return { installPath };
  }

  if (osName === 'mac' && lower.endsWith('.app.zip')) {
    installPath = await installAppZip(file, dir, entry);
    return { installPath };
  }

  if (osName === 'linux' && (lower.endsWith('.tar.gz') || lower.endsWith('.tgz') || lower.endsWith('.zip'))) {
    await execP('tar', ['-xf', file, '-C', dir]).then(async (r) => {
      if (!r.ok && lower.endsWith('.zip')) await execP('unzip', ['-o', file, '-d', dir]);
    });
    const bin = findExecutable(dir);
    if (bin) {
      await fs.promises.chmod(bin, 0o755).catch(() => {});
      const desktopPath = desktop.writeDesktopFile({
        id: entry.id, name: entry.name || entry.id, exec: `"${bin}"`,
        icon: '', description: entry.summary || '', categories: entry.categories || ['Utility'],
        origin: { source: entry.source, project: entry.project, tag: release.tag, asset: asset.name },
      });
      return { installPath: bin, desktopPath };
    }
    return { installPath: dir };
  }

  // downloaded, tracked, but no launcher we can create for this kind
  return { installPath: file, note: 'Downloaded and tracked. No automatic launcher for this file type on this platform.' };
}

async function installDmg(dmgPath, dir, entry) {
  if (process.platform !== 'darwin') throw new Error('.dmg installation is only supported on macOS.');
  const mount = await execP('hdiutil', ['attach', '-nobrowse', '-plist', dmgPath]);
  if (!mount.ok) throw new Error('hdiutil attach failed: ' + mount.stderr.slice(-200));
  // crude but effective: find the mounted volume name from the plist output
  const m = mount.stdout.match(/<string>(\/Volumes\/[^<]+)<\/string>/);
  if (!m) throw new Error('Could not locate the mounted volume.');
  const volume = m[1];
  try {
    const apps = fs.readdirSync(volume).filter((f) => f.endsWith('.app'));
    if (!apps.length) throw new Error('No .app bundle inside the disk image.');
    const dest = desktop.macInstallAppBundle(path.join(volume, apps[0]));
    return dest;
  } finally {
    execP('hdiutil', ['detach', volume]); // fire and forget
  }
}

async function installAppZip(zipPath, dir, entry) {
  await execP('unzip', ['-o', zipPath, '-d', dir]);
  const apps = [];
  const walk = (d, depth) => {
    if (depth > 4) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name.endsWith('.app')) apps.push(p); else walk(p, depth + 1); }
    }
  };
  walk(dir, 0);
  if (!apps.length) throw new Error('No .app bundle found in the archive.');
  return desktop.macInstallAppBundle(apps[0]);
}

function findExecutable(dir, depth = 0) {
  if (depth > 3) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findExecutable(p, depth + 1); if (r) return r; }
    else if (e.isFile() && (e.mode & 0o111) && !/\.(txt|md|so|json)$/.test(e.name)) return p;
  }
  return null;
}

async function uninstall(ctx, entry) {
  const removed = [];
  if (entry.installPath) {
    try {
      fs.rmSync(entry.installPath, { recursive: true, force: true });
      removed.push(entry.installPath);
    } catch { /* ignore */ }
  }
  if (desktop.desktopEntryPath(entry.id) && fs.existsSync(desktop.desktopEntryPath(entry.id))) {
    fs.unlinkSync(desktop.desktopEntryPath(entry.id));
  }
  if (process.platform === 'win32') {
    try { removed.push(...desktop.removeWindowsShortcuts({ name: entry.name })); } catch { /* ignore */ }
  }
  return removed;
}

function verifyInstalled(ctx, entry) {
  return !!(entry.installPath && fs.existsSync(entry.installPath));
}

module.exports = { available, install, uninstall, verifyInstalled, appsDir };
