'use strict';
/**
 * downloads.js — resumable, retrying HTTPS downloader (spirit of
 * internal/github/download.go: HTTP/1.x, retries with backoff, range resume).
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const MAX_REDIRECTS = 8;

function fetchToFile(url, destPath, { headers = {}, onProgress, isCancelled, timeoutMs = 30000, depth = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('http:') ? http : https;
    const req = mod.request(url, {
      method: 'GET',
      headers: { 'User-Agent': 'gh3deb-desktop/2.0', ...headers },
      timeout: timeoutMs,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (depth >= MAX_REDIRECTS) return reject(new Error('Too many redirects'));
        fetchToFile(new URL(res.headers.location, url).toString(), destPath, { headers, onProgress, isCancelled, timeoutMs, depth: depth + 1 }).then(resolve, reject);
        return;
      }
      // server ignored our Range request and sends the whole body: restart cleanly
      const resumed = !!headers.Range && res.statusCode === 206;
      if (headers.Range && !resumed) {
        delete headers.Range;
        res.resume();
        fetchToFile(url, destPath, { headers, onProgress, isCancelled, timeoutMs, depth }).then(resolve, reject);
        return;
      }
      if (res.statusCode === 429 || res.statusCode === 403) {
        res.resume();
        return reject(new Error(`Download refused (HTTP ${res.statusCode}). If this is a GitHub asset, retry later or set a token.`));
      }
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} downloading ${url}`));
      }
      const rangeStart = resumed ? (parseInt(String(headers.Range).split('=')[1], 10) || 0) : 0;
      const total = parseInt(res.headers['content-length'] || '0', 10) + rangeStart;
      const out = fs.createWriteStream(destPath, { flags: resumed ? 'a' : 'w' });
      let received = rangeStart;
      res.on('data', (c) => {
        received += c.length;
        if (onProgress) onProgress({ received, total: total || 0 });
        if (isCancelled && isCancelled()) {
          req.destroy(new Error('cancelled'));
          out.destroy();
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(destPath)));
      out.on('error', reject);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Download timed out')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Download `url` into `destDir` as `filename` (sanitized), with:
 *  - 3 attempts, exponential backoff
 *  - .part file + Range resume on retry
 *  - progress callback {received, total}
 *  - cancellation via the returned handle {promise, cancel()}
 */
function download(url, destDir, { filename, onProgress } = {}) {
  const safe = String(filename || path.basename(new URL(url).pathname)).replace(/[^\w.\-+() ]/g, '_');
  const dest = path.join(destDir, safe);
  const part = `${dest}.part`;
  fs.mkdirSync(destDir, { recursive: true });

  let cancelled = false;
  const cancel = () => { cancelled = true; };
  const isCancelled = () => cancelled;

  const promise = (async () => {
    let attempt = 0;
    for (;;) {
      attempt++;
      const partSize = fs.existsSync(part) ? fs.statSync(part).size : 0;
      const headers = partSize > 0 ? { Range: `bytes=${partSize}-` } : {};
      try {
        await fetchToFile(url, part, { headers, onProgress, isCancelled });
        fs.renameSync(part, dest);
        return dest;
      } catch (err) {
        if (cancelled) throw new Error('Download cancelled');
        if (err.message === 'cancelled') throw new Error('Download cancelled');
        if (attempt >= 3) throw err;
        await new Promise((r) => setTimeout(r, 2000 * attempt * attempt));
      }
    }
  })();

  return { promise, cancel };
}

module.exports = { download, fetchToFile };
