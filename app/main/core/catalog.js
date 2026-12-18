'use strict';
/**
 * catalog.js — the bundled catalog (app/catalog/catalog.json) plus the user's
 * custom entries (userData/custom-catalog.json). Custom entries are what makes
 * this a Gear-Lever-style manager: any GitHub/GitLab project can be added,
 * installed, tracked and updated, even outside the curated catalog.
 */

const path = require('path');
const fs = require('fs');
const { parseRepoInput } = require('./sources');
const { userDataDir } = require('./config');

const CATEGORIES = ['all', 'cli', 'gui', 'dev', 'network', 'system', 'media', 'office'];

class Catalog {
  constructor(dir = userDataDir()) {
    this.customFile = path.join(dir, 'custom-catalog.json');
    this.bundled = this.loadBundled();
    this.custom = this.loadCustom();
  }

  loadBundled() {
    try {
      // works both from source (app/../catalog) and inside the asar package
      const p = path.join(__dirname, '..', '..', 'catalog', 'catalog.json');
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      return { schema: 2, apps: [] };
    }
  }

  loadCustom() {
    try { return JSON.parse(fs.readFileSync(this.customFile, 'utf8')); }
    catch { return { schema: 2, apps: [] }; }
  }

  saveCustom() {
    fs.mkdirSync(path.dirname(this.customFile), { recursive: true });
    const tmp = `${this.customFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.custom, null, 2));
    fs.renameSync(tmp, this.customFile);
  }

  all() {
    const customIds = new Set(this.custom.apps.map((a) => a.id));
    return [...this.custom.apps.map((a) => ({ ...a, custom: true })), ...this.bundled.apps.map((a) => ({ ...a, custom: customIds.has(a.id) }))];
  }

  search(q, category = 'all') {
    const needle = String(q || '').trim().toLowerCase();
    let apps = this.all();
    if (category && category !== 'all') apps = apps.filter((a) => (a.categories || []).includes(category));
    if (!needle) return apps;
    return apps.filter((a) =>
      a.id.toLowerCase().includes(needle) ||
      String(a.name || '').toLowerCase().includes(needle) ||
      String(a.summary || '').toLowerCase().includes(needle) ||
      String(a.project || '').toLowerCase().includes(needle));
  }

  get(id) { return this.all().find((a) => a.id === id) || null; }

  /** Add a custom app from a repo URL or "owner/repo" reference. */
  async addCustom(input, { fetchLatest } = {}) {
    const parsed = parseRepoInput(input);
    if (!parsed) throw new Error('Unrecognized repository URL. Use https://github.com/owner/repo or owner/repo.');
    const id = parsed.project.split('/').pop().toLowerCase().replace(/[^a-z0-9._-]/g, '-');
    if (this.get(id) && !this.get(id).custom) throw new Error(`"${id}" already exists in the bundled catalog.`);
    const entry = {
      id,
      name: id,
      source: parsed.source,
      project: parsed.project,
      repoUrl: parsed.source === 'github'
        ? `https://github.com/${parsed.project}`
        : `https://gitlab.com/${parsed.project}`,
      summary: '',
      categories: [],
      formats: [],
      addedAt: new Date().toISOString(),
    };
    if (fetchLatest !== false) {
      // enrich name/summary from the latest release, but never fail the add
      try {
        const { latestRelease } = require('./sources');
        const rel = await latestRelease({ source: parsed.source, project: parsed.project });
        entry.latestTag = rel.tag;
        if (!entry.summary && rel.name && rel.name !== rel.tag) entry.summary = rel.name;
      } catch { /* offline / private repo: add anyway */ }
    }
    this.custom.apps = this.custom.apps.filter((a) => a.id !== id);
    this.custom.apps.push(entry);
    this.saveCustom();
    return entry;
  }

  removeCustom(id) {
    const before = this.custom.apps.length;
    this.custom.apps = this.custom.apps.filter((a) => a.id !== id);
    if (this.custom.apps.length !== before) this.saveCustom();
    return before !== this.custom.apps.length;
  }
}

module.exports = { Catalog, CATEGORIES };
