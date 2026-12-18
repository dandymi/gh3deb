'use strict';
/* gh3deb desktop — renderer logic (vanilla JS, no framework).
 * Talks to the main process exclusively through window.gh3deb (preload).
 * When the API is missing (plain browser preview) it falls back to demo data. */

const api = window.gh3deb || mockApi();

const state = {
  view: 'discover',
  q: '',
  category: 'all',
  catalog: [],
  categories: ['all'],
  installed: [],
  updates: [],
  settings: {},
  jobs: new Map(),      // jobId → DOM row
  releaseCache: new Map(), // id → releases payload
};

/* ---------- tiny helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c]));
}
function fmtBytes(n) {
  if (!n) return '—';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}
function timeAgo(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString();
}
function hueColor(id) {
  let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 55% 42%)`;
}
function avatar(id, name, cls = 'avatar') {
  const letter = String(name || id).charAt(0).toUpperCase();
  return `<div class="${cls}" style="background:${hueColor(id)}">${esc(letter)}</div>`;
}
function toast(msg, kind = 'info') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), kind === 'error' ? 7000 : 4000);
}
function sourceBadge(source) { return `<span class="badge ${source}">${source === 'github' ? 'GitHub' : 'GitLab'}</span>`; }
function fmtBadge(f) { return `<span class="badge fmt">${esc(f)}</span>`; }

async function call(promise) {
  const res = await promise;
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

/* ---------- mock backend (browser preview only) ---------- */
function mockApi() {
  console.warn('[gh3deb] Electron API not found — running with DEMO data.');
  const mk = (id, name, project, source, summary, cats) => ({ id, name, project, source, summary, categories: cats, repoUrl: `https://${source}.com/${project}`, formats: [], custom: false });
  const CATALOG = [
    mk('bat', 'bat', 'sharkdp/bat', 'github', 'A cat(1) clone with syntax highlighting and Git integration', ['cli']),
    mk('localsend', 'LocalSend', 'localsend/localsend', 'github', 'An open source cross-platform alternative to AirDrop', ['gui', 'network']),
    mk('keepassxc', 'KeePassXC', 'keepassxreboot/keepassxc', 'github', 'Cross Platform Password Manager', ['gui', 'security']),
    mk('btop', 'btop++', 'aristocratos/btop', 'github', 'A resource monitor with style and features', ['cli', 'system']),
    mk('glab', 'Glab CLI', 'gitlab-org/cli', 'gitlab', 'The GitLab CLI — merge requests, issues and pipelines from the terminal', ['cli', 'dev']),
    mk('obsidian', 'Obsidian', 'obsidianmd/obsidian-releases', 'github', 'The free and open source knowledge base that works on local Markdown files', ['gui', 'office']),
    mk('joplin', 'Joplin', 'laurent22/joplin', 'github', 'Privacy-first note taking and to-do application', ['gui', 'office']),
    mk('rustdesk', 'RustDesk', 'rustdesk/rustdesk', 'github', 'Open source virtual / remote desktop infrastructure', ['gui', 'network']),
  ];
  const REL = (tag, assets) => ({ tag, name: tag, date: new Date().toISOString(), prerelease: false, url: '#', available: assets });
  const releasesFor = (id) => {
    const v = { bat: '0.27.0', localsend: '1.17.0', keepassxc: '2.7.9', btop: '1.4.0', glab: '1.140.0', obsidian: '1.8.7', joplin: '3.3.3', rustdesk: '1.4.0' }[id] || '1.0.0';
    return [
      REL(`v${v}`, {
        appimage: { name: `${id}-v${v}-x86_64.AppImage`, size: 98 * 1024 * 1024, url: '#' },
        deb: { name: `${id}_${v}_amd64.deb`, size: 24 * 1024 * 1024, url: '#' },
        rpm: { name: `${id}-${v}.x86_64.rpm`, size: 25 * 1024 * 1024, url: '#' },
      }),
      REL(`v${v}`.replace(/(\d+)$/, (m) => String(+m - 1)), {}),
    ];
  };
  const installed = [];
  let jobSeq = 0;
  const emit = (job) => window.setTimeout(() => window.__mockJob && window.__mockJob(job), 0);
  return {
    catalogList: async ({ q, category }) => {
      let apps = CATALOG;
      if (category && category !== 'all') apps = apps.filter((a) => a.categories.includes(category));
      if (q) apps = apps.filter((a) => (a.id + a.name + a.summary).toLowerCase().includes(q.toLowerCase()));
      return { ok: true, data: apps };
    },
    catalogCategories: async () => ({ ok: true, data: ['all', 'cli', 'gui', 'dev', 'network', 'system', 'media', 'office'] }),
    releasesList: async ({ id }) => ({ ok: true, data: { platform: { os: 'linux', arch: 'x64', family: 'amd64' }, releases: releasesFor(id) } }),
    installedList: async () => ({ ok: true, data: installed }),
    updatesCheck: async () => ({ ok: true, data: [] }),
    settingsGet: async () => ({ ok: true, data: { appsDir: '/home/demo/Applications', checkIntervalHours: 24, createDesktopShortcut: true, _hasGithubToken: false } }),
    settingsSet: async () => ({ ok: true, data: {} }),
    systemInfo: async () => ({ ok: true, data: { os: 'linux', arch: 'x64', family: 'amd64', gh3deb: '2.0.0-demo', electron: '33' } }),
    shellOpen: async (url) => ({ ok: true, data: url }),
    installStart: async ({ id, format }) => {
      const jobId = `mock-${++jobSeq}`;
      const app = CATALOG.find((a) => a.id === id);
      installed.unshift({ id, name: app.name, format: format || 'appimage', source: app.source, project: app.project, version: releasesFor(id)[0].tag.slice(1), installPath: `/home/demo/Applications/${id}.AppImage`, installedAt: new Date().toISOString(), present: true, pkgName: null });
      (async () => {
        for (let p = 0; p <= 100; p += 10) {
          emit({ id: jobId, type: 'install', label: `Installing ${app.name}`, status: p === 100 ? 'done' : 'running', progress: p, detail: p === 100 ? 'Done' : `${id}-v1.x-x86_64.AppImage` });
          await new Promise((r) => setTimeout(r, 120));
        }
      })();
      return { ok: true, data: {} };
    },
    appUninstall: async ({ }) => ({ ok: true, data: {} }),
    appUpdate: async () => ({ ok: true, data: {} }),
    appLaunch: async () => ({ ok: true, data: true }),
    catalogAdd: async (url) => ({ ok: true, data: mk(url.split('/').pop(), url.split('/').pop(), url.replace(/^https?:\/\/(www\.)?(github|gitlab)\.com\//, '').replace(/\/+$/, ''), url.includes('gitlab') ? 'gitlab' : 'github', 'Added by you', []) }),
    catalogRemove: async () => ({ ok: true, data: true }),
    installCancel: async () => ({ ok: true, data: true }),
    jobsList: async () => ({ ok: true, data: [] }),
    shellShowItem: async () => ({ ok: true }),
    appVerify: async () => ({ ok: true, data: { present: true } }),
    updatesStatus: async () => ({ ok: true, data: { status: 'up-to-date' } }),
    onJob: (cb) => { window.__mockJob = cb; return () => {}; },
  };
}

/* ---------- navigation ---------- */
function switchView(view) {
  state.view = view;
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${view}`; });
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'installed') loadInstalled();
  if (view === 'updates') loadSettingsBadgeNothing();
  if (view === 'settings') loadSettings();
}

function loadSettingsBadgeNothing() { /* placeholder: updates view renders on check */ }

/* ---------- discover ---------- */
async function loadCatalog() {
  try {
    const [cats, apps] = await Promise.all([call(api.catalogCategories()), call(api.catalogList({ q: state.q, category: state.category }))]);
    state.categories = cats;
    state.catalog = apps;
    renderChips();
    renderCatalog();
  } catch (e) { toast(e.message, 'error'); }
}

function renderChips() {
  $('#chips').innerHTML = state.categories.map((c) =>
    `<button class="chip ${c === state.category ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $$('#chips .chip').forEach((b) => b.onclick = () => { state.category = b.dataset.cat; loadCatalog(); });
}

function renderCatalog() {
  const grid = $('#catalog-grid');
  if (!state.catalog.length) {
    grid.innerHTML = `<div class="empty">No apps match “${esc(state.q)}”.</div>`;
    return;
  }
  grid.innerHTML = state.catalog.map((a) => `
    <div class="card" data-id="${esc(a.id)}">
      <div class="card-top">
        ${avatar(a.id, a.name)}
        <div>
          <div class="card-title">${esc(a.name || a.id)}</div>
          <div class="card-project">${esc(a.project || '')}</div>
        </div>
      </div>
      <div class="card-summary">${esc(a.summary || '')}</div>
      <div class="card-badges">
        ${sourceBadge(a.source)}
        ${(a.formats || []).slice(0, 3).map(fmtBadge).join('')}
        ${a.custom ? '<span class="badge custom">mine</span>' : ''}
      </div>
      <div class="card-foot">
        <span class="card-project">${a.addedAt ? 'added ' + timeAgo(a.addedAt) : ''}</span>
        <button class="btn primary small" data-install="${esc(a.id)}">Install</button>
      </div>
    </div>`).join('');
  $$('#catalog-grid .card').forEach((c) => c.onclick = (ev) => {
    if (ev.target.closest('[data-install]')) return quickInstall(ev.target.dataset.install);
    openDetail(c.dataset.id);
  });
  $$('#catalog-grid [data-install]').forEach((b) => b.onclick = (ev) => { ev.stopPropagation(); quickInstall(b.dataset.install); });
}

async function quickInstall(id) {
  try {
    await call(api.installStart({ id })); // format auto-chosen by the backend
    toast(`Installing ${id}…`, 'success');
    if (state.view === 'installed') loadInstalled();
  } catch (e) { toast(`Install failed: ${e.message}`, 'error'); }
}

/* ---------- app detail drawer ---------- */
async function openDetail(id) {
  const app = state.catalog.find((a) => a.id === id);
  if (!app) return;
  const drawer = $('#drawer');
  drawer.hidden = false;
  $('#drawer-backdrop').hidden = false;
  drawer.innerHTML = `
    <div class="drawer-head">
      ${avatar(id, app.name)}
      <div>
        <div class="drawer-title">${esc(app.name || id)}</div>
        <div class="drawer-sub">${sourceBadge(app.source)} <a href="${esc(app.repoUrl || '#')}" data-open>${esc(app.project || '')}</a></div>
      </div>
      <button class="drawer-close" title="Close">×</button>
    </div>
    <div class="drawer-desc">${esc(app.summary || 'No description available.')}</div>
    <div id="drawer-releases"><div class="empty">Loading releases…</div></div>
    ${app.custom ? '<button class="btn danger small" id="btn-remove-custom">Remove from my list</button>' : ''}`;
  $('.drawer-close', drawer).onclick = closeDrawer;
  $('#drawer-backdrop').onclick = closeDrawer;
  const openLink = $('[data-open]', drawer);
  if (openLink) openLink.onclick = (e) => { e.preventDefault(); api.shellOpen(app.repoUrl); };
  const rm = $('#btn-remove-custom', drawer);
  if (rm) rm.onclick = async () => {
    await call(api.catalogRemove(id));
    toast(`${id} removed`, 'success');
    closeDrawer();
    loadCatalog();
  };

  try {
    const data = await call(api.releasesList({ id, limit: 10 }));
    state.releaseCache.set(id, data);
    renderReleases(id, app, data);
  } catch (e) {
    $('#drawer-releases').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

function renderReleases(id, app, { platform, releases }) {
  const box = $('#drawer-releases');
  if (!releases.length) { box.innerHTML = '<div class="empty">No releases published.</div>'; return; }
  box.innerHTML = `
    <div class="rec-hint">Packages for <b>${esc(platform.os)}/${esc(platform.arch)}</b> — the recommended one is highlighted.</div>
    ${releases.map((r, idx) => `
      <div class="rel-block">
        <div class="rel-head">
          <span class="rel-tag">${esc(r.tag)}</span>
          ${r.prerelease ? '<span class="badge warn">pre-release</span>' : ''}
          <span class="rel-date">${timeAgo(r.date)}</span>
        </div>
        ${Object.keys(r.available).length === 0
          ? '<div class="row-sub">No installable assets for this platform in this release.</div>'
          : Object.entries(r.available).map(([fmt, a]) => `
            <div class="asset-row">
              ${fmtBadge(fmt)}
              <span class="asset-name">${esc(a.name)}</span>
              <span class="rel-date">${fmtBytes(a.size)}</span>
              <button class="btn ${idx === 0 ? 'primary' : ''} small" data-install-fmt="${esc(fmt)}" data-tag="${esc(r.tag)}">Install</button>
            </div>`).join('')}
      </div>`).join('')}`;
  $$('[data-install-fmt]', box).forEach((b) => b.onclick = () => installSpecific(id, b.dataset.fmt, b.dataset.tag));
}

async function installSpecific(id, format, tag) {
  try {
    await call(api.installStart({ id, format, tag }));
    toast(`Installing ${id} ${format} ${tag}…`, 'success');
  } catch (e) { toast(`Install failed: ${e.message}`, 'error'); }
}

function closeDrawer() {
  $('#drawer').hidden = true;
  $('#drawer-backdrop').hidden = true;
}

/* ---------- installed ---------- */
async function loadInstalled() {
  try {
    state.installed = await call(api.installedList());
    $('#installed-count').textContent = state.installed.length || '';
    renderInstalled();
  } catch (e) { toast(e.message, 'error'); }
}

function renderInstalled() {
  const box = $('#installed-list');
  if (!state.installed.length) {
    box.innerHTML = '<div class="empty">Nothing installed yet — pick an app in Discover.</div>';
    return;
  }
  box.innerHTML = state.installed.map((e) => `
    <div class="row" data-id="${esc(e.id)}">
      ${avatar(e.id, e.name)}
      <div class="row-main">
        <div class="row-title">${esc(e.name)} <span class="rel-date">v${esc(e.version || '?')}</span></div>
        <div class="row-sub">${fmtBadge(e.format)} ${sourceBadge(e.source)} <a href="#" data-open>${esc(e.project || '')}</a> · installed ${timeAgo(e.installedAt)}${e.present === false ? ' · <span style="color:var(--warn)">file missing</span>' : ''}</div>
      </div>
      <div class="row-actions">
        ${e.installPath && e.format !== 'deb' && e.format !== 'rpm' ? '<button class="btn small" data-launch>Launch</button>' : ''}
        <button class="btn small" data-check>Check</button>
        <button class="btn primary small" data-update hidden>Update</button>
        <button class="btn danger small" data-uninstall>Uninstall</button>
      </div>
    </div>`).join('');
  $$('#installed-list .row').forEach((row) => {
    const id = row.dataset.id;
    const entry = state.installed.find((x) => x.id === id);
    $('[data-open]', row).onclick = (e) => { e.preventDefault(); api.shellOpen(`https://${entry.source}.com/${entry.project}`); };
    const lb = $('[data-launch]', row);
    if (lb) lb.onclick = () => api.appLaunch(id);
    $('[data-uninstall]', row).onclick = async () => {
      if (!confirm(`Uninstall ${entry.name}?`)) return;
      try { await call(api.appUninstall(id)); toast(`${entry.name} uninstalled`, 'success'); loadInstalled(); }
      catch (e) { toast(e.message, 'error'); }
    };
    $('[data-check]', row).onclick = async () => {
      try {
        const r = await call(api.updatesStatus(id));
        const ub = $('[data-update]', row);
        if (r.status === 'update-available') { ub.hidden = false; toast(`${entry.name}: ${r.latestVersion} available`, 'success'); }
        else toast(`${entry.name}: up to date`, 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
    const ub = $('[data-update]', row);
    ub.onclick = () => doUpdate(id);
  });
}

async function doUpdate(id) {
  try {
    await call(api.appUpdate(id));
    toast(`Updating ${id}…`, 'success');
  } catch (e) { toast(`Update failed: ${e.message}`, 'error'); }
}

/* ---------- updates view ---------- */
async function checkUpdates() {
  const box = $('#updates-list');
  box.innerHTML = '<div class="empty">Checking…</div>';
  try {
    state.updates = await call(api.updatesCheck());
    renderUpdates();
  } catch (e) {
    box.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

function renderUpdates() {
  const box = $('#updates-list');
  const available = state.updates.filter((u) => u.status === 'update-available');
  $('#updates-count').hidden = !available.length;
  $('#updates-count').textContent = available.length || '';
  $('#btn-update-all').hidden = !available.length;
  if (!state.updates.length) { box.innerHTML = '<div class="empty">Everything up to date (or nothing installed).</div>'; return; }
  const chip = (s) => s === 'update-available' ? '<span class="badge warn">update available</span>'
    : s === 'up-to-date' ? '<span class="badge ok">up to date</span>' : `<span class="badge err">error</span>`;
  box.innerHTML = state.updates.map((u) => `
    <div class="row" data-id="${esc(u.id)}">
      ${avatar(u.id, u.name)}
      <div class="row-main">
        <div class="row-title">${esc(u.name)} ${chip(u.status)}</div>
        <div class="row-sub">${fmtBadge(u.format)} installed v${esc(u.installedVersion || '?')} ${u.latestVersion ? `→ latest <b>v${esc(u.latestVersion)}</b>` : ''}${u.error ? ` — ${esc(u.error)}` : ''}</div>
      </div>
      <div class="row-actions">
        ${u.status === 'update-available' ? `<button class="btn primary small" data-update-id="${esc(u.id)}">Update</button>` : ''}
      </div>
    </div>`).join('');
  $$('[data-update-id]', box).forEach((b) => b.onclick = () => doUpdate(b.dataset.updateId));
}

/* ---------- settings ---------- */
async function loadSettings() {
  try {
    state.settings = await call(api.settingsGet());
    const info = await call(api.systemInfo());
    $('#sys-info').textContent = `${info.os} · ${info.arch} · gh3deb ${info.gh3deb}`;
    $('#settings-form').innerHTML = `
      <div class="field">
        <label>Apps folder (AppImage & portable installs)</label>
        <input type="text" name="appsDir" value="${esc(state.settings.appsDir || '')}" />
        <span class="hint">AppImages are installed here and integrated into the launcher.</span>
      </div>
      <div class="field">
        <label>GitHub token (optional)</label>
        <input type="password" name="githubToken" placeholder="${state.settings._hasGithubToken ? 'saved — leave empty to keep' : 'ghp_…'}" autocomplete="off" />
        <span class="hint">Raises the API rate limit from 60 to 5000 requests/hour. Stored locally only.</span>
      </div>
      <div class="field">
        <label>GitLab token (optional)</label>
        <input type="password" name="gitlabToken" placeholder="${state.settings._hasGitlabToken ? 'saved — leave empty to keep' : 'glpat-…'}" autocomplete="off" />
      </div>
      <div class="field">
        <label>Automatic update check</label>
        <select name="checkIntervalHours">
          <option value="0" ${+state.settings.checkIntervalHours === 0 ? 'selected' : ''}>Off</option>
          <option value="12" ${+state.settings.checkIntervalHours === 12 ? 'selected' : ''}>Every 12 hours</option>
          <option value="24" ${+state.settings.checkIntervalHours === 24 ? 'selected' : ''}>Daily</option>
          <option value="168" ${+state.settings.checkIntervalHours === 168 ? 'selected' : ''}>Weekly</option>
        </select>
      </div>
      <label class="checkbox"><input type="checkbox" name="createDesktopShortcut" ${state.settings.createDesktopShortcut ? 'checked' : ''}/> Also place a launcher copy on the Desktop</label>
      <div class="field-row"><button class="btn primary" type="submit">Save settings</button></div>
      <div class="sysinfo">
        <b>Platform</b><span>${esc(info.os)} / ${esc(info.arch)} (${esc(info.family)})</span>
        <b>gh3deb</b><span>${esc(info.gh3deb)}</span>
        <b>Electron</b><span>${esc(info.electron || '')}</span>
      </div>`;
    $('#settings-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const patch = {
        appsDir: f.get('appsDir'),
        checkIntervalHours: +f.get('checkIntervalHours'),
        createDesktopShortcut: !!f.get('createDesktopShortcut'),
      };
      if (f.get('githubToken')) patch.githubToken = f.get('githubToken');
      if (f.get('gitlabToken')) patch.gitlabToken = f.get('gitlabToken');
      try {
        state.settings = await call(api.settingsSet(patch));
        toast('Settings saved', 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
  } catch (e) { toast(e.message, 'error'); }
}

/* ---------- add-repo modal ---------- */
function openAddRepo() {
  $('#modal-backdrop').hidden = false;
  const m = $('#modal');
  m.hidden = false;
  m.innerHTML = `
    <h2>Add a repository</h2>
    <div class="hint">Paste a GitHub or GitLab project URL — e.g. https://github.com/owner/repo or https://gitlab.com/group/project</div>
    <input id="repo-url" type="text" placeholder="https://github.com/owner/repo" autocomplete="off" />
    <div class="actions">
      <button class="btn" id="modal-cancel">Cancel</button>
      <button class="btn primary" id="modal-add">Add</button>
    </div>`;
  $('#modal-cancel').onclick = closeAddRepo;
  $('#modal-backdrop').onclick = closeAddRepo;
  $('#modal-add').onclick = async () => {
    const url = $('#repo-url').value.trim();
    if (!url) return;
    try {
      await call(api.catalogAdd(url));
      toast('Repository added to your list', 'success');
      closeAddRepo();
      state.q = '';
      state.category = 'all';
      $('#search').value = '';
      loadCatalog();
    } catch (e) { toast(e.message, 'error'); }
  };
  $('#repo-url').focus();
}
function closeAddRepo() {
  $('#modal').hidden = true;
  $('#modal-backdrop').hidden = true;
}

/* ---------- jobs ---------- */
function onJob(job) {
  let row = state.jobs.get(job.id);
  if (!row) {
    row = document.createElement('div');
    row.className = 'job';
    row.innerHTML = `
      <div class="job-top"><span class="job-label"></span><span class="job-status"></span></div>
      <div class="job-bar"><div class="job-fill"></div></div>
      <div class="job-detail"></div>`;
    row.querySelector('.job-label').textContent = job.label || job.type;
    $('#jobs').appendChild(row);
    state.jobs.set(job.id, row);
    row._cancel = async () => { await api.installCancel(job.id); };
    row.querySelector('.job-status').textContent = '';
    row.onclick = () => { /* cancel on click while running */ if (row._running) row._cancel(); };
  }
  row.classList.toggle('done', job.status === 'done');
  row.classList.toggle('error', job.status === 'error');
  row._running = job.status === 'running' || job.status === 'cancelling';
  row.querySelector('.job-fill').style.width = `${job.progress || (job.status === 'done' ? 100 : 5)}%`;
  row.querySelector('.job-status').textContent = job.status === 'done' ? 'done' : job.status === 'error' ? 'failed' : `${job.progress || 0}%`;
  if (job.detail) row.querySelector('.job-detail').textContent = job.detail;
  if (job.status === 'error') toast(job.error || 'Job failed', 'error');
  if (job.status === 'done') {
    if (job.type === 'install' || job.type === 'update') {
      toast(`${job.label} — completed`, 'success');
      if (state.view === 'installed') loadInstalled();
    }
    setTimeout(() => { row.remove(); state.jobs.delete(job.id); }, 4000);
  }
}

/* ---------- boot ---------- */
function boot() {
  $$('.nav-item').forEach((b) => b.onclick = () => switchView(b.dataset.view));
  $('#search').oninput = debounce(() => { state.q = $('#search').value; loadCatalog(); }, 250);
  $('#btn-add-repo').onclick = openAddRepo;
  $('#btn-check-updates').onclick = checkUpdates;
  $('#btn-update-all').onclick = async () => {
    for (const u of state.updates.filter((x) => x.status === 'update-available')) doUpdate(u.id);
  };
  $('#btn-refresh-installed').onclick = loadInstalled;
  api.onJob(onJob);
  switchView('discover');
  loadCatalog();
  api.systemInfo().then((r) => {
    if (r.ok) {
      const i = r.data;
      $('#sys-info').textContent = `${i.os} · ${i.arch} · gh3deb ${i.gh3deb}`;
      if (String(i.gh3deb).includes('demo')) $('#demo-banner').hidden = false;
    }
  }).catch(() => {});
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

document.addEventListener('DOMContentLoaded', boot);
