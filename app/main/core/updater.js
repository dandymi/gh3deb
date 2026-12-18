'use strict';
/**
 * updater.js — compare installed apps against the latest GitHub/GitLab
 * releases and produce a per-app update report (with the exact asset that
 * would be installed). Release lookups are cached for 5 minutes.
 */

const sources = require('./sources');
const { matchAssets, currentPlatform } = require('./resolve');
const { tagToVersion, compareVersions, updateAvailable } = require('./version');

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map(); // project → { at, releases }

async function listReleasesCached(p) {
  const key = `${p.source}:${p.project}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.releases;
  const releases = await sources.listReleases({ ...p, limit: p.limit || 10 });
  cache.set(key, { at: Date.now(), releases });
  return releases;
}

function clearCache() { cache.clear(); }

/**
 * Check one installed entry against its origin.
 * Returns { id, status: 'update-available'|'up-to-date'|'unsupported'|'error', ... }
 */
async function checkEntry(ctx, entry) {
  const base = {
    id: entry.id,
    name: entry.name,
    format: entry.format,
    installedVersion: entry.version,
    source: entry.source,
    project: entry.project,
  };
  try {
    const releases = await listReleasesCached({ source: entry.source, project: entry.project, tokens: ctx.tokens() });
    if (!releases.length) return { ...base, status: 'error', error: 'No releases found.' };
    const latest = releases.find((r) => !r.prerelease) || releases[0];
    const platform = currentPlatform();
    const m = matchAssets(latest.assets, { format: entry.format, os: platform.os, family: platform.family });
    const latestVersion = tagToVersion(latest.tag);
    const up = updateAvailable(entry.version, latest.tag);
    // a same-or-older tag whose asset changed (re-uploaded) is still an upgrade candidate
    const assetChanged = !up && m.best && entry.assetName && m.best.name !== entry.assetName &&
      compareVersions(latestVersion, tagToVersion(entry.releaseTag || '')) === 0;
    return {
      ...base,
      status: (up || assetChanged) ? 'update-available' : 'up-to-date',
      latestVersion,
      latestTag: latest.tag,
      latestDate: latest.date,
      asset: m.best ? { name: m.best.name, size: m.best.size, url: m.best.url } : null,
      noAsset: !m.best,
      alternatives: m.alternatives,
    };
  } catch (e) {
    return { ...base, status: 'error', error: String(e.message || e) };
  }
}

/** Check all installed apps (small concurrency, progress callback). */
async function checkAll(ctx, { onResult } = {}) {
  const entries = ctx.store.list();
  const results = [];
  const CONC = 3;
  let i = 0;
  async function worker() {
    while (i < entries.length) {
      const idx = i++;
      const r = await checkEntry(ctx, entries[idx]);
      results[idx] = r;
      if (onResult) onResult(r);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, entries.length) }, worker));
  return results;
}

module.exports = { checkEntry, checkAll, clearCache };
