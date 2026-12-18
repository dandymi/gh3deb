'use strict';
/**
 * installers/rpm.js — .rpm installation through dnf/dnf5/zypper/yum with
 * pkexec privilege escalation; `rpm -Uvh` as last resort.
 */

const fs = require('fs');
const { execFile } = require('child_process');

const { download } = require('../downloads');

const available = () => process.platform === 'linux';

function execP(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 10 * 60000, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, stdout: String(stdout || ''), stderr: String(stderr || ''), err });
    });
  });
}

async function which(cmd) { return (await execP('which', [cmd])).ok; }

/** Detect the package manager of the running distro. */
async function detectPackageManager() {
  for (const pm of ['dnf', 'dnf5', 'zypper', 'yum']) {
    if (await which(pm)) return pm;
  }
  if (await which('rpm')) return 'rpm';
  return null;
}

async function assertRpmDistro() {
  const pm = await detectPackageManager();
  if (pm) return pm;
  throw new Error('No rpm-capable package manager found (dnf/zypper/rpm). This system cannot install .rpm packages.');
}

/** Read N/E/V/R fields from an .rpm file. */
async function inspectRpm(file) {
  const name = await execP('rpm', ['-qp', '--qf', '%{NAME}', file]);
  const ver = await execP('rpm', ['-qp', '--qf', '%{VERSION}-%{RELEASE}', file]);
  if (!name.ok || !name.stdout.trim()) throw new Error('Not a valid .rpm package (rpm -qp failed).');
  return { pkgName: name.stdout.trim(), version: ver.stdout.trim() };
}

async function install(ctx, { entry, release, asset, job }) {
  if (!available()) throw new Error('.rpm installation is only available on Linux.');
  const pm = await assertRpmDistro();
  const cacheDir = ctx.settings.cachePath();
  fs.mkdirSync(cacheDir, { recursive: true });

  const dl = download(asset.url, cacheDir, { onProgress: (p) => ctx.jobs.progress(job.id, p.received, p.total, asset.name) });
  job.onCancel = dl.cancel;
  const file = await dl.promise;

  ctx.jobs.update(job.id, { detail: 'Inspecting package…' });
  const meta = await inspectRpm(file);

  ctx.jobs.update(job.id, { detail: `Installing ${meta.pkgName} (authorizing with polkit)…` });
  let res;
  switch (pm) {
    case 'dnf':
    case 'dnf5':
    case 'yum':
      res = await execP('pkexec', [pm, '-y', 'install', file]);
      break;
    case 'zypper':
      res = await execP('pkexec', ['zypper', '--non-interactive', 'install', file]);
      break;
    default:
      res = await execP('pkexec', ['rpm', '-Uvh', file]);
  }
  if (!res.ok) throw new Error(`Installation failed: ${(res.stderr || res.stdout).trim().slice(-400)}`);

  try { fs.unlinkSync(file); } catch { /* cache cleanup best effort */ }

  const installed = await installedVersion(meta.pkgName);
  return { pkgName: meta.pkgName, version: installed || meta.version, installPath: null };
}

async function uninstall(ctx, entry) {
  const pm = await assertRpmDistro();
  const pkg = entry.pkgName;
  if (!pkg) throw new Error('Unknown package name for this entry.');
  let res;
  if (pm === 'zypper') res = await execP('pkexec', ['zypper', '--non-interactive', 'remove', pkg]);
  else if (pm === 'rpm') res = await execP('pkexec', ['rpm', '-e', pkg]);
  else res = await execP('pkexec', [pm, '-y', 'remove', pkg]);
  if (!res.ok) throw new Error(`Removal failed: ${(res.stderr || res.stdout).trim().slice(-400)}`);
  return [pkg];
}

async function installedVersion(pkgName) {
  const r = await execP('rpm', ['-q', '--qf', '%{VERSION}-%{RELEASE}', pkgName]);
  return r.ok ? r.stdout.trim() : null;
}

async function isInstalled(pkgName) {
  return (await execP('rpm', ['-q', pkgName])).ok;
}

function verifyInstalled(ctx, entry) {
  return isInstalled(entry.pkgName);
}

module.exports = { available, install, uninstall, installedVersion, isInstalled, verifyInstalled, inspectRpm, detectPackageManager };
