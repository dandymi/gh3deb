'use strict';
/**
 * installers/deb.js — .deb installation through the system package manager.
 * Privilege escalation via pkexec (polkit) — a GUI auth dialog, no terminal
 * needed. Prefers `apt-get install ./file.deb` (dependency resolution) over
 * plain `dpkg -i`.
 */

const fs = require('fs');
const path = require('path');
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

function privWrapper() {
  // pkexec shows the polkit GUI prompt; fall back to plain sudo -n (headless)
  return 'pkexec';
}

async function assertPrivTool() {
  if (await which('pkexec')) return 'pkexec';
  throw new Error('pkexec not found: install policykit-1 (or polkit) to authorize system package installs.');
}

/** Read control fields from a .deb file. */
async function inspectDeb(file) {
  const pkg = await execP('dpkg-deb', ['-f', file, 'Package']);
  const ver = await execP('dpkg-deb', ['-f', file, 'Version']);
  const arch = await execP('dpkg-deb', ['-f', file, 'Architecture']);
  if (!pkg.ok || !pkg.stdout.trim()) throw new Error('Not a valid .deb package (dpkg-deb failed).');
  return { pkgName: pkg.stdout.trim(), version: ver.stdout.trim(), arch: arch.stdout.trim() };
}

async function install(ctx, { entry, release, asset, job }) {
  if (!available()) throw new Error('.deb installation is only available on Linux.');
  await assertPrivTool();
  const cacheDir = ctx.settings.cachePath();
  fs.mkdirSync(cacheDir, { recursive: true });

  const dl = download(asset.url, cacheDir, { onProgress: (p) => ctx.jobs.progress(job.id, p.received, p.total, asset.name) });
  job.onCancel = dl.cancel;
  const file = await dl.promise;

  ctx.jobs.update(job.id, { detail: 'Inspecting package…' });
  const meta = await inspectDeb(file);

  ctx.jobs.update(job.id, { detail: `Installing ${meta.pkgName} (authorizing with polkit)…` });
  // prefer apt-get (dependency resolution); fall back to plain dpkg
  let res = (await which('apt-get'))
    ? await execP('pkexec', ['apt-get', 'install', '-y', file])
    : await execP('pkexec', ['dpkg', '-i', file]);
  if (!res.ok) throw new Error(`Installation failed: ${(res.stderr || res.stdout).trim().slice(-400)}`);

  try { fs.unlinkSync(file); } catch { /* cache cleanup best effort */ }

  const installed = await installedVersion(meta.pkgName);
  return { pkgName: meta.pkgName, version: installed || meta.version, installPath: null };
}

async function uninstall(ctx, entry) {
  await assertPrivTool();
  const pkg = entry.pkgName;
  if (!pkg) throw new Error('Unknown package name for this entry.');
  let res = await execP('pkexec', ['apt-get', 'remove', '-y', pkg]);
  if (!res.ok) res = await execP('pkexec', ['dpkg', '-r', pkg]);
  if (!res.ok) throw new Error(`Removal failed: ${(res.stderr || res.stdout).trim().slice(-400)}`);
  return [pkg];
}

async function installedVersion(pkgName) {
  const r = await execP('dpkg-query', ['-W', '-f=${Version}', pkgName]);
  return r.ok ? r.stdout.trim() : null;
}

async function isInstalled(pkgName) {
  const r = await execP('dpkg-query', ['-W', '-f=${Status}', pkgName]);
  return r.ok && r.stdout.includes('install ok installed');
}

/** System-wide install: no local file to verify; query dpkg instead. */
function verifyInstalled(ctx, entry) {
  return isInstalled(entry.pkgName);
}

module.exports = { available, install, uninstall, installedVersion, isInstalled, verifyInstalled, inspectDeb };
