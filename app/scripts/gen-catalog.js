'use strict';
/**
 * gen-catalog.js — migrate the legacy CLI catalog (catalog/catalog.toml)
 * into the desktop catalog v2 (app/catalog/catalog.json), then append the
 * curated GUI/AppImage + GitLab entries that the CLI catalog never had.
 *
 * Usage: node scripts/gen-catalog.js [path-to-catalog.toml]
 */

const fs = require('fs');
const path = require('path');

const tomlPath = process.argv[2] || path.join(__dirname, '..', '..', 'catalog', 'catalog.toml');
const outPath = path.join(__dirname, '..', 'catalog', 'catalog.json');

// entries the CLI catalog never carried: GUI apps distributed as AppImage,
// and the GitLab showcase entry. formats left empty = auto-detected from the
// actual release assets at runtime.
const EXTRA = [
  { id: 'glab', name: 'Glab CLI', source: 'gitlab', project: 'gitlab-org/cli', website: 'https://gitlab.com/gitlab-org/cli', summary: 'The GitLab CLI — merge requests, issues and pipelines from the terminal', categories: ['cli', 'dev'], formats: ['deb', 'rpm', 'portable'] },
  { id: 'obsidian', name: 'Obsidian', source: 'github', project: 'obsidianmd/obsidian-releases', website: 'https://obsidian.md', summary: 'The free and open knowledge base that works on local Markdown files', categories: ['gui', 'office'], formats: ['appimage', 'portable'] },
  { id: 'joplin', name: 'Joplin', source: 'github', project: 'laurent22/joplin', website: 'https://joplinapp.org', summary: 'Privacy-first note taking and to-do application', categories: ['gui', 'office'], formats: ['appimage'] },
  { id: 'jitsi-meet', name: 'Jitsi Meet', source: 'github', project: 'jitsi/jitsi-meet-electron', website: 'https://jitsi.org', summary: 'Video conferencing desktop client', categories: ['gui', 'network'], formats: ['appimage'] },
  { id: 'gearlever', name: 'Gear Lever', source: 'github', project: 'mijorus/gearlever', website: 'https://github.com/mijorus/gearlever', summary: 'AppImage manager — integrate, update and organize AppImages', categories: ['gui', 'system'], formats: ['appimage'] },
  { id: 'appimagepool', name: 'AppImage Pool', source: 'github', project: 'prateekmedia/appimagepool', website: 'https://www.pling.com/p/1547076/', summary: 'Simple AppImageHub client ( inspiration for this catalog )', categories: ['gui'], formats: ['appimage'] },
];

// keywords → category for the migrated CLI entries
function guessCategories(id, summary) {
  const s = `${id} ${summary}`.toLowerCase();
  const cats = new Set();
  if (/(monitor|clean|disk|backup|mount|system)/.test(s)) cats.add('system');
  if (/(network|transfer|remote|download|vpn|proxy|ssh|mail)/.test(s)) cats.add('network');
  if (/(dev|sdk|runtime|compiler|linter|formatter|runner|kubernetes|docker|container|git|api|build)/.test(s)) cats.add('dev');
  if (/(password|vpn|remote desktop|file manager|editor|notes|knowledge|diagram|flash|transfer)/.test(s)) cats.add('gui');
  if (cats.size === 0) cats.add('cli');
  return [...cats];
}

function parseToml(text) {
  const entries = [];
  let cur = null;
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    const sec = line.match(/^\[([^\]]+)\]$/);
    if (sec) {
      if (cur) entries.push(cur);
      cur = { id: sec[1].trim(), kv: {} };
      continue;
    }
    if (!cur || !line || line.startsWith('#')) continue;
    const kv = line.match(/^(\w[\w-]*)\s*=\s*"(.*)"\s*$/);
    if (kv) cur.kv[kv[1]] = kv[2];
  }
  if (cur) entries.push(cur);
  return entries;
}

function main() {
  const toml = fs.readFileSync(tomlPath, 'utf8');
  const raw = parseToml(toml);
  const apps = [];
  const seen = new Set();

  for (const { id, kv } of raw) {
    if (!kv.repo) continue; // entries without a repo can't be tracked
    const m = kv.repo.match(/^(?:https?:\/\/github\.com\/)?([^/]+)\/([^/]+)$/);
    if (!m) { console.warn(`skip non-github entry: ${id} -> ${kv.repo}`); continue; }
    const source = 'github';
    const project = `${m[1]}/${m[2]}`;
    const appId = id.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
    if (seen.has(appId)) { console.warn(`duplicate id skipped: ${appId}`); continue; }
    seen.add(appId);
    apps.push({
      id: appId,
      name: kv.pretty_name || appId,
      source,
      project,
      repoUrl: `https://github.com/${project}`,
      website: kv.website || '',
      summary: kv.summary || '',
      categories: guessCategories(appId, kv.summary || ''),
      formats: [], // auto-detected from actual release assets
    });
  }

  for (const e of EXTRA) {
    if (seen.has(e.id)) { console.warn(`extra duplicate skipped: ${e.id}`); continue; }
    seen.add(e.id);
    apps.push({ ...e, repoUrl: e.source === 'github' ? `https://github.com/${e.project}` : `https://gitlab.com/${e.project}`, addedAt: undefined });
  }

  const out = {
    schema: 2,
    generator: 'app/scripts/gen-catalog.js — migrated from catalog/catalog.toml (LeisureLinux/ghdeb) + curated GUI/GitLab entries',
    apps,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
  console.log(`wrote ${outPath}: ${apps.length} apps (${apps.filter((a) => a.source === 'gitlab').length} gitlab)`);
}

main();
