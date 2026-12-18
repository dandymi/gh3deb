'use strict';
/**
 * store.js — registry of installed applications with their full origin
 * references (source, project, tag, asset URL), as required by gh3deb's
 * "track where every app came from" behaviour.
 */

const path = require('path');
const fs = require('fs');
const { userDataDir } = require('./config');

const SCHEMA = 1;

const EMPTY = () => ({ schema: SCHEMA, apps: {} });

class Store {
  constructor(dir = userDataDir()) {
    this.file = path.join(dir, 'installed.json');
    this.data = this.load();
  }

  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (d && d.schema === SCHEMA && d.apps) return d;
    } catch { /* first run */ }
    return EMPTY();
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  list() { return Object.values(this.data.apps).sort((a, b) => a.name.localeCompare(b.name)); }
  get(id) { return this.data.apps[id] || null; }
  has(id) { return !!this.data.apps[id]; }

  /** Create or update an installed-app record. */
  put(entry) {
    const prev = this.data.apps[entry.id];
    this.data.apps[entry.id] = { ...(prev || {}), ...entry };
    this.save();
    return this.data.apps[entry.id];
  }

  remove(id) {
    if (!this.data.apps[id]) return false;
    delete this.data.apps[id];
    this.save();
    return true;
  }

  /** Entries of a given format ('appimage' | 'deb' | 'rpm' | 'portable'). */
  byFormat(format) { return this.list().filter((e) => e.format === format); }
}

/** Build the origin-tracking record written at install time. */
function originRecord({ entry, release, asset, extra = {} }) {
  return {
    id: entry.id,
    name: entry.name || entry.id,
    format: asset.format,
    // --- origin references ---
    source: entry.source,                    // github | gitlab
    project: entry.project,                  // owner/repo (gitlab: full path)
    repoUrl: entry.repoUrl || null,
    releaseTag: release.tag,
    releaseUrl: release.url || null,
    releaseDate: release.date || null,
    assetName: asset.name,
    assetUrl: asset.url,
    assetSize: asset.size || 0,
    version: release.version || null,
    // --- local state ---
    installPath: null,
    desktopPath: null,
    iconPath: null,
    pkgName: null,                           // deb/rpm package name once known
    installedAt: new Date().toISOString(),
    updatedAt: null,
    ...extra,
  };
}

module.exports = { Store, originRecord, SCHEMA };
