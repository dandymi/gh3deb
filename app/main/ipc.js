'use strict';
/**
 * ipc.js — the bridge between the renderer UI and the core modules.
 * Every handler returns {ok, data} or {ok:false, error} — the renderer never
 * touches Node APIs directly (contextIsolation on, nodeIntegration off).
 */

const { shell, ipcMain } = require('electron');

const sources = require('./core/sources');
const { matchAssets, currentPlatform, FORMATS } = require('./core/resolve');
const { tagToVersion, updateAvailable } = require('./core/version');
const { originRecord } = require('./core/store');
const updater = require('./core/updater');
const { getInstaller } = require('./core/installers');

function ok(data) { return { ok: true, data }; }
function fail(e) { return { ok: false, error: String((e && e.message) || e) }; }

/** Order in which formats are preferred when the user hasn't chosen one. */
const FORMAT_PREFERENCE = ['appimage', 'deb', 'rpm', 'portable'];

/** Pick the most convenient format actually offered by a release. */
function chooseFormat(assets, platform) {
  for (const fmt of FORMAT_PREFERENCE) {
    const m = matchAssets(assets, { format: fmt, os: platform.os, family: platform.family });
    if (m.best) return { format: fmt, asset: m.best };
  }
  return null;
}

function register(ctx) {
  const { settings, store, catalog, jobs } = ctx;

  // --- catalog ------------------------------------------------------------
  ipcMain.handle('catalog:list', (_e, { q, category } = {}) => ok(catalog.search(q, category)));

  ipcMain.handle('catalog:categories', () => ok(require('./core/catalog').CATEGORIES));

  ipcMain.handle('catalog:add', async (_e, url) => {
    try { return ok(await catalog.addCustom(url)); } catch (e) { return fail(e); }
  });

  ipcMain.handle('catalog:remove', (_e, id) => {
    try { return ok(catalog.removeCustom(id)); } catch (e) { return fail(e); }
  });

  // --- releases -----------------------------------------------------------
  ipcMain.handle('releases:list', async (_e, { id, source, project, limit } = {}) => {
    try {
      let src = source, proj = project;
      if (id) {
        const entry = catalog.get(id);
        if (!entry) throw new Error(`Unknown app: ${id}`);
        src = entry.source; proj = entry.project;
      }
      const releases = await sources.listReleases({ source: src, project: proj, limit: limit || 10, tokens: ctx.tokens() });
      const platform = currentPlatform();
      const data = releases.map((r) => {
        const avail = {};
        for (const fmt of FORMATS) {
          const m = matchAssets(r.assets, { format: fmt, os: platform.os, family: platform.family });
          if (m.best) avail[fmt] = { name: m.best.name, size: m.best.size, url: m.best.url };
        }
        return { tag: r.tag, name: r.name, date: r.date, prerelease: r.prerelease, url: r.url, available: avail };
      });
      return ok({ platform, releases: data });
    } catch (e) { return fail(e); }
  });

  // --- install / update / uninstall ----------------------------------------
  ipcMain.handle('install:start', async (_e, { id, format, tag } = {}) => {
    const entry = catalog.get(id);
    if (!entry) return fail(new Error(`Unknown app: ${id}`));
    const job = jobs.create('install', `Installing ${entry.name || entry.id}`);
    try {
      const release = tag
        ? (await sources.listReleases({ source: entry.source, project: entry.project, limit: 30, tokens: ctx.tokens() })).find((r) => r.tag === tag)
        : await sources.latestRelease({ source: entry.source, project: entry.project, tokens: ctx.tokens() });
      if (!release) return fail(new Error(`Release ${tag} not found.`));

      const platform = currentPlatform();
      let chosen = format
        ? { format, asset: matchAssets(release.assets, { format, os: platform.os, family: platform.family }).best }
        : chooseFormat(release.assets, platform);
      if (!chosen || !chosen.asset) {
        jobs.fail(job.id, new Error(`No ${format || 'installable'} package for ${platform.os}/${platform.family} in ${release.tag}`));
        return fail(new Error(`No ${format || 'installable'} package for ${platform.os}/${platform.family} in ${release.tag}`));
      }

      const record = originRecord({
        entry, release: { ...release, version: tagToVersion(release.tag) }, asset: chosen.asset,
      });
      if (store.has(entry.id)) {
        const prev = store.get(entry.id);
        record.installedAt = prev.installedAt; // keep first-install date
      }

      const installer = getInstaller(chosen.format);
      const result = await installer.install(ctx, { entry, release, asset: chosen.asset, job });
      const saved = store.put({ ...record, ...result });
      jobs.done(job.id, { app: saved });
      return ok(saved);
    } catch (e) {
      jobs.fail(job.id, e);
      return fail(e);
    }
  });

  ipcMain.handle('app:update', async (_e, id) => {
    const entry = store.get(id);
    if (!entry) return fail(new Error(`Not installed: ${id}`));
    const job = jobs.create('update', `Updating ${entry.name}`);
    try {
      const releases = await sources.listReleases({ source: entry.source, project: entry.project, limit: 10, tokens: ctx.tokens() });
      const release = releases.find((r) => !r.prerelease) || releases[0];
      const platform = currentPlatform();
      const m = matchAssets(release.assets, { format: entry.format, os: platform.os, family: platform.family });
      if (!m.best) throw new Error(`No ${entry.format} asset in ${release.tag}`);
      const installer = getInstaller(entry.format);
      let result;
      if (entry.format === 'appimage' && installer.update) {
        result = await installer.update(ctx, entry, { release, asset: m.best, job });
      } else {
        result = await installer.install(ctx, { entry, release, asset: m.best, job });
      }
      const saved = store.put({
        ...entry,
        ...result,
        releaseTag: release.tag,
        releaseUrl: release.url || entry.releaseUrl,
        releaseDate: release.date || null,
        assetName: m.best.name,
        assetUrl: m.best.url,
        assetSize: m.best.size || 0,
        version: entry.pkgName ? (result.version || entry.version) : tagToVersion(release.tag),
        updatedAt: new Date().toISOString(),
      });
      jobs.done(job.id, { app: saved });
      return ok(saved);
    } catch (e) {
      jobs.fail(job.id, e);
      return fail(e);
    }
  });

  ipcMain.handle('app:uninstall', async (_e, id) => {
    const entry = store.get(id);
    if (!entry) return fail(new Error(`Not installed: ${id}`));
    try {
      const installer = getInstaller(entry.format);
      const removed = await installer.uninstall(ctx, entry);
      store.remove(id);
      return ok({ id, removed });
    } catch (e) { return fail(e); }
  });

  // --- installed apps -------------------------------------------------------
  ipcMain.handle('installed:list', () => {
    const list = store.list().map((e) => {
      let present = null;
      if (e.format === 'appimage' || e.format === 'portable') present = !!(e.installPath && require('fs').existsSync(e.installPath));
      return { ...e, present };
    });
    return ok(list);
  });

  ipcMain.handle('app:verify', async (_e, id) => {
    const entry = store.get(id);
    if (!entry) return fail(new Error(`Not installed: ${id}`));
    try {
      const installer = getInstaller(entry.format);
      const present = await installer.verifyInstalled(ctx, entry);
      const sysVersion = (installer.installedVersion && entry.pkgName) ? await installer.installedVersion(entry.pkgName) : null;
      return ok({ id, present, systemVersion: sysVersion });
    } catch (e) { return fail(e); }
  });

  ipcMain.handle('app:launch', async (_e, id) => {
    const entry = store.get(id);
    if (!entry || !entry.installPath) return fail(new Error('Nothing to launch'));
    if (entry.format === 'appimage') {
      const { spawn } = require('child_process');
      const child = spawn(entry.installPath, [], { detached: true, stdio: 'ignore' });
      child.unref();
      return ok(true);
    }
    await shell.openPath(entry.installPath);
    return ok(true);
  });

  // --- updates ---------------------------------------------------------------
  ipcMain.handle('updates:check', async () => {
    const job = jobs.create('check', 'Checking for updates');
    try {
      const results = [];
      const out = await updater.checkAll(ctx, { onResult: (r) => { results.push(r); jobs.update(job.id, { detail: `${results.length} checked…` }); } });
      jobs.done(job.id, { count: out.length });
      return ok(out);
    } catch (e) {
      jobs.fail(job.id, e);
      return fail(e);
    }
  });

  ipcMain.handle('updates:status', (_e, id) => {
    const entry = store.get(id);
    if (!entry) return fail(new Error(`Not installed: ${id}`));
    return updater.checkEntry(ctx, entry).then(ok, fail);
  });

  // --- settings & misc --------------------------------------------------------
  ipcMain.handle('settings:get', () => ok(settings.all()));
  ipcMain.handle('settings:set', (_e, patch) => {
    try { settings.set(patch || {}); return ok(settings.all()); } catch (e) { return fail(e); }
  });

  ipcMain.handle('system:info', () => {
    const p = currentPlatform();
    return ok({ ...p, electron: process.versions.electron, node: process.versions.node, gh3deb: require('../../package.json').version });
  });

  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (/^https:\/\//i.test(url)) { shell.openExternal(url); return ok(true); }
    return fail(new Error('Only https URLs are allowed'));
  });

  ipcMain.handle('shell:showItem', (_e, p) => { shell.showItemInFolder(p); return ok(true); });

  ipcMain.handle('jobs:list', () => ok(jobs.snapshot()));

  ipcMain.handle('install:cancel', (_e, jobId) => { jobs.cancel(jobId); return ok(true); });
}

module.exports = { register, chooseFormat };
