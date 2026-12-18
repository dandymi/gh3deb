'use strict';
/**
 * sources.js — GitHub and GitLab release APIs, normalized to a common shape:
 *   release: { tag, name, date, prerelease, url, note, assets: [{name, size, url, format}] }
 * Uses only Node stdlib (no deps), follows redirects, supports optional tokens.
 */

const https = require('https');
const { detectFormat } = require('./resolve');

const UA = 'gh3deb-desktop/2.0 (+https://github.com/dandymi/gh3deb)';

function requestJson(url, { headers = {}, timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
      timeout: timeoutMs,
    }, (res) => {
      // follow redirects (GitHub/GitLab rarely redirect the API, but be safe)
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        requestJson(new URL(res.headers.location, url).toString(), { headers, timeoutMs }).then(resolve, reject);
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const status = res.statusCode;
        if (status === 403 && /rate limit/i.test(res.headers['x-ratelimit-message'] || body)) {
          return reject(new Error('GitHub API rate limit reached. Set a token in Settings to raise it.'));
        }
        if (status === 401) return reject(new Error('Unauthorized: check the API token in Settings.'));
        if (status === 404) return reject(new Error('Repository or release not found.'));
        if (status !== 200) return reject(new Error(`HTTP ${status} from ${new URL(url).host}`));
        try { resolve(JSON.parse(body)); } catch (e) { reject(new Error(`Invalid JSON from ${new URL(url).host}: ${e.message}`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
    req.end();
  });
}

function normalizeGitHubAsset(a) {
  return { name: a.name, size: a.size || 0, url: a.browser_download_url, format: detectFormat(a.name), digest: a.digest || null };
}

function normalizeGitLabAsset(l) {
  const url = l.direct_asset_url || l.url;
  return { name: l.name, size: 0, url, format: detectFormat(l.name), digest: null };
}

function normalizeGitHubRelease(r) {
  return {
    tag: r.tag_name,
    name: r.name || r.tag_name,
    date: r.published_at || null,
    prerelease: !!r.prerelease,
    draft: !!r.draft,
    url: r.html_url,
    note: (r.body || '').slice(0, 4000),
    assets: (r.assets || []).map(normalizeGitHubAsset),
  };
}

function normalizeGitLabRelease(r) {
  return {
    tag: r.tag_name,
    name: r.name || r.tag_name,
    date: r.released_at || r.created_at || null,
    prerelease: false,
    draft: false,
    url: r._links ? r._links.self : (r.web_url || ''),
    note: (r.description || '').slice(0, 4000),
    assets: (((r.assets || {}).links) || []).map(normalizeGitLabAsset),
  };
}

/** Parse a repo reference into { source, project }.
 *  Accepts "owner/repo", "https://github.com/owner/repo", full GitLab URLs with subgroups. */
function parseRepoInput(input) {
  let s = String(input || '').trim().replace(/\.git$/, '');
  if (!s) return null;
  s = s.replace(/^git[+@]/, '').replace(/^ssh:\/\/git@/, 'https://');
  let m = s.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)(?:\/tree\/[^/#?]+)?/i);
  if (m) return { source: 'github', project: `${m[1]}/${m[2]}` };
  m = s.match(/^https?:\/\/(?:www\.)?gitlab\.com\/((?:[^/]+\/)+?[^/#?]+?)(?:\/-\/.*)?$/i);
  if (m) return { source: 'gitlab', project: m[1].replace(/\/+$/, '') };
  m = s.match(/^(github|gitlab)[:/]\s*(.+)$/i);
  if (m) {
    const src = m[1].toLowerCase();
    const proj = m[2].replace(/^https?:\/\/[^/]+\//i, '').replace(/\/+$/, '');
    return { source: src, project: proj };
  }
  m = s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (m) return { source: 'github', project: `${m[1]}/${m[2]}` };
  return null;
}

/**
 * List releases for a project.
 * @param {{source:'github'|'gitlab', project:string, limit?:number, tokens?:{github?,gitlab?}}} p
 */
async function listReleases(p) {
  const limit = Math.min(Math.max(p.limit || 10, 1), 100);
  if (p.source === 'github') {
    const headers = { Accept: 'application/vnd.github+json' };
    const tok = p.tokens && p.tokens.github;
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const url = `https://api.github.com/repos/${p.project}/releases?per_page=${limit}`;
    const data = await requestJson(url, { headers });
    return data.filter((r) => !r.draft).map(normalizeGitHubRelease);
  }
  if (p.source === 'gitlab') {
    const headers = {};
    const tok = p.tokens && p.tokens.gitlab;
    if (tok) headers['PRIVATE-TOKEN'] = tok;
    const enc = encodeURIComponent(p.project);
    const url = `https://gitlab.com/api/v4/projects/${enc}/releases?per_page=${limit}`;
    const data = await requestJson(url, { headers });
    return data.map(normalizeGitLabRelease);
  }
  throw new Error(`Unknown source: ${p.source}`);
}

/** Latest non-prerelease release (falls back to the newest prerelease). */
async function latestRelease(p) {
  const list = await listReleases({ ...p, limit: 10 });
  if (!list.length) throw new Error('No releases found for this project.');
  const stable = list.find((r) => !r.prerelease);
  return stable || list[0];
}

module.exports = { listReleases, latestRelease, parseRepoInput, requestJson };
