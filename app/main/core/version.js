'use strict';
/**
 * version.js — version comparison, ported from internal/deb/version.go.
 *
 * Implements the Debian version comparison algorithm (the one used by
 * `dpkg --compare-versions`) so tag versions ("v1.2.3~rc1"), dpkg versions
 * ("1.2.3-1") and rpm versions compare consistently.
 */

function isDigit(c) { return c >= 48 && c <= 57; }
function isAlpha(c) { return (c >= 65 && c <= 90) || (c >= 97 && c <= 122); }

/** dpkg ordering: '~' < end-of-part < alpha < specials (+256) */
function order(c) {
  if (c === undefined) return 0;          // end of string
  if (isDigit(c)) return 0;
  if (c === 126 /* ~ */) return -1;
  if (isAlpha(c)) return c;
  return c + 256;
}

function verrevcmp(a, b) {
  const ca = Buffer.from(a || '', 'latin1');
  const cb = Buffer.from(b || '', 'latin1');
  let ia = 0, ib = 0;
  const la = ca.length, lb = cb.length;
  while (ia < la || ib < lb) {
    // compare the non-digit prefix runs
    while ((ia < la && !isDigit(ca[ia])) || (ib < lb && !isDigit(cb[ib]))) {
      const ac = order(ia < la ? ca[ia] : undefined);
      const bc = order(ib < lb ? cb[ib] : undefined);
      if (ac !== bc) return ac < bc ? -1 : 1;
      ia++; ib++;
    }
    while (ia < la && ca[ia] === 48) ia++;  // leading zeros
    while (ib < lb && cb[ib] === 48) ib++;
    let firstDiff = 0;
    while (ia < la && isDigit(ca[ia]) && ib < lb && isDigit(cb[ib])) {
      if (firstDiff === 0) firstDiff = ca[ia] - cb[ib];
      ia++; ib++;
    }
    if (ia < la && isDigit(ca[ia])) return 1;
    if (ib < lb && isDigit(cb[ib])) return -1;
    if (firstDiff !== 0) return firstDiff < 0 ? -1 : 1;
  }
  return 0;
}

function parseVersion(v) {
  v = String(v == null ? '' : v);
  // tolerate GitHub tag prefixes like "v1.17.0" / "V1.17.0"
  if (v.length > 1 && (v[0] === 'v' || v[0] === 'V') && isDigit(v.charCodeAt(1))) v = v.slice(1);
  let epoch = 0;
  const ci = v.indexOf(':');
  if (ci > 0 && /^\d+$/.test(v.slice(0, ci))) {
    epoch = parseInt(v.slice(0, ci), 10);
    v = v.slice(ci + 1);
  }
  const di = v.lastIndexOf('-');
  if (di >= 0) return { epoch, upstream: v.slice(0, di), revision: v.slice(di + 1) };
  return { epoch, upstream: v, revision: '' };
}

/**
 * Compare two version strings, dpkg-style. Returns -1 | 0 | 1.
 * Leading "v"/"V" tag prefixes are stripped on both sides.
 */
function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (pa.epoch !== pb.epoch) return pa.epoch < pb.epoch ? -1 : 1;
  let c = verrevcmp(pa.upstream, pb.upstream);
  if (c !== 0) return c;
  return verrevcmp(pa.revision, pb.revision);
}

/**
 * Extract a version-looking token from an asset filename
 * e.g. "bat-v0.27.0-x86_64.AppImage" -> "0.27.0", "glab_1.140.0_linux_amd64.deb" -> "1.140.0".
 * Returns '' when nothing version-like is found.
 */
function versionFromAssetName(name) {
  const m = String(name || '').match(/(?:^|[_\-. vV])(\d+\.\d+(?:\.\d+)*(?:[~+][\w.]+)?)(?=[_\-.]|$)/);
  return m ? m[1] : '';
}

/** Normalize a git tag into a plain version: "v1.2.3" -> "1.2.3". */
function tagToVersion(tag) {
  const t = String(tag || '').trim();
  if (/^v/i.test(t) && /\d/.test(t)) return t.slice(1);
  return t;
}

/** true when the latest tag is newer than the installed version. */
function updateAvailable(installedVersion, latestTag) {
  if (!latestTag) return false;
  const latest = tagToVersion(latestTag);
  if (!installedVersion) return true;
  return compareVersions(latest, installedVersion) > 0;
}

module.exports = { compareVersions, versionFromAssetName, tagToVersion, updateAvailable };
