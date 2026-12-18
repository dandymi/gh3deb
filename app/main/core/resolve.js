'use strict';
/**
 * resolve.js — release-asset matching, ported from internal/github/match.go
 * and internal/deb/arch.go, generalized from ".deb only" to
 * appimage / deb / rpm / portable across GitHub and GitLab releases.
 */

const { versionFromAssetName } = require('./version');

// --- formats -------------------------------------------------------------

const FORMATS = ['appimage', 'deb', 'rpm', 'portable'];

/** Detect the package format from an asset filename. */
function detectFormat(name) {
  const n = String(name || '').toLowerCase();
  if (n.endsWith('.appimage')) return 'appimage';
  if (n.endsWith('.deb')) return 'deb';
  if (n.endsWith('.rpm')) return 'rpm';
  if (n.endsWith('.exe') || n.endsWith('.msi') || n.endsWith('.appinstaller')) return 'portable';
  if (n.endsWith('.dmg')) return 'portable';
  if (n.endsWith('.app.zip') || n.endsWith('.app.tar.gz')) return 'portable';
  if (n.endsWith('.zip') || n.endsWith('.tar.gz') || n.endsWith('.tgz') || n.endsWith('.tbz') || n.endsWith('.tar.xz') || n.endsWith('.tar.bz2')) return 'archive';
  return 'unknown';
}

// --- architectures -------------------------------------------------------

// arch families: canonical dpkg name -> filename aliases (from arch.go)
const ARCH_FAMILIES = {
  amd64:   ['amd64', 'x86_64', 'x86-64', 'x64'],
  arm64:   ['arm64', 'aarch64'],
  armhf:   ['armhf', 'armv7l', 'armv7', 'arm'],
  i386:    ['i386', 'x86', 'i686', '386'],
  loong64: ['loong64', 'loongarch64', 'loongarch'],
  riscv64: ['riscv64', 'riscv'],
  ppc64le: ['ppc64le'],
  s390x:   ['s390x'],
};

const ARCH_ALIASES_TO_FAMILY = {};
for (const [fam, aliases] of Object.entries(ARCH_FAMILIES)) {
  for (const a of aliases) ARCH_ALIASES_TO_FAMILY[a] = fam;
}

const OS_TOKENS = {
  linux: ['linux', 'gnu', 'musl', 'debian', 'ubuntu', 'fedora'],
  win:   ['win', 'windows'],
  mac:   ['darwin', 'macos', 'mac', 'osx', 'apple'],
};

/** Map process.arch (Electron/Node) to a dpkg-style arch family. */
function familyFromProcessArch(parch) {
  switch (parch) {
    case 'x64': return 'amd64';
    case 'arm64': return 'arm64';
    case 'arm': return 'armhf';
    case 'ia32': return 'i386';
    default: return parch || 'amd64';
  }
}

function currentPlatform(parch) {
  const family = familyFromProcessArch(parch || process.arch);
  return {
    os: process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux',
    arch: parch || process.arch,
    family,                                    // amd64 | arm64 | ...
    aliases: ARCH_FAMILIES[family] || [family],
  };
}

/** Does the filename contain an architecture token? Returns the family or null. */
function archFamilyOf(name) {
  const n = String(name || '').toLowerCase();
  const found = [];
  for (const [alias, fam] of Object.entries(ARCH_ALIASES_TO_FAMILY)) {
    // token-ish match: separated by - _ . or at string edges (as in arch.go)
    if (n.includes(alias)) found.push({ alias, fam, at: n.indexOf(alias) });
  }
  if (found.length === 0) return null;
  // longest alias wins ("x86_64" over "x64" inside "x86_64")
  found.sort((a, b) => b.alias.length - a.alias.length);
  return found[0].fam;
}

/** does the name mention another OS? (used to keep linux-only formats clean) */
function mentionsOs(name, os) {
  const n = String(name || '').toLowerCase();
  for (const [other, tokens] of Object.entries(OS_TOKENS)) {
    if (other === os) continue;
    for (const t of tokens) if (n.includes(t)) return other;
  }
  return null;
}

const VARIANT_KEYWORDS = ['musl', 'static', 'portable', 'legacy', 'debug', 'symbols'];

function variantPenalty(name) {
  const n = String(name || '').toLowerCase();
  let p = 0;
  for (const kw of VARIANT_KEYWORDS) if (n.includes(kw)) p -= 25;
  return p;
}

// --- x86-64 microarchitecture levels (from arch.go) ----------------------

function assetMicroArch(name) {
  const n = String(name || '').toLowerCase();
  for (let lvl = 4; lvl >= 2; lvl--) {
    if (n.includes(`_v${lvl}_`) || n.includes(`-v${lvl}_`) || n.includes(`v${lvl}_`) || n.includes(`x86_64v${lvl}`)) return lvl;
  }
  return 0;
}

function cpuinfoFlags() {
  const flags = new Set();
  try {
    const data = require('fs').readFileSync('/proc/cpuinfo', 'utf8');
    for (const line of data.split('\n')) {
      if (!line.startsWith('flags') && !line.startsWith('Features')) continue;
      for (const f of line.split(/\s+/)) if (f && f !== ':' && f !== 'flags' && f !== 'Features') flags.add(f);
    }
  } catch { /* non-linux or unreadable */ }
  return flags;
}

function hasAllFlags(flags, need) { return need.every((f) => flags.has(f)); }

/** x86-64 microarchitecture level 1..4 of the running CPU; 0 when not amd64/linux. */
function detectX86MicroArch(cpuFlags) {
  const flags = cpuFlags || cpuinfoFlags();
  if (process.platform !== 'linux') return 0;
  if (familyFromProcessArch(process.arch) !== 'amd64') return 0;
  if (!hasAllFlags(flags, ['sse4_2', 'popcnt', 'cx16', 'lahf_lm'])) return 1;
  if (hasAllFlags(flags, ['avx2', 'bmi1', 'bmi2', 'f16c', 'fma', 'movbe'])) {
    if (hasAllFlags(flags, ['avx512f', 'avx512bw', 'avx512cd', 'avx512dq', 'avx512vl'])) return 4;
    return 3;
  }
  return 2;
}

// --- scoring -------------------------------------------------------------

const FORMAT_EXT_BONUS = { appimage: 10, deb: 10, rpm: 10 };

/**
 * Score one asset for a target (format, os, arch family, cpuLevel).
 * Returns null when the asset cannot serve the target at all.
 */
function scoreAsset(asset, { format, os, family, cpuLevel }) {
  const name = asset.name || '';
  const lower = name.toLowerCase();
  const fmt = detectFormat(name);
  if (fmt !== format) return null;

  let score = 0;

  // OS compatibility
  if (format === 'appimage' || format === 'deb' || format === 'rpm') {
    // these extensions are linux-only by definition; reject if name claims another OS
    if (mentionsOs(name, 'linux')) return null;
    score += 5;
  } else if (format === 'portable') {
    const other = mentionsOs(name, os);
    const osToken = OS_TOKENS[os].some((t) => lower.includes(t));
    if (other && other !== os) return null;          // explicitly for another OS
    if (!other && !osToken && !/\.(exe|msi|dmg)$/.test(lower) && !lower.includes('.app')) return null; // no OS hint at all
    score += osToken ? 8 : 0;
  }

  // architecture
  const fam = archFamilyOf(name);
  if (fam && fam !== family) return null;            // wrong arch
  if (fam === family) score += 40;
  else score += 12;                                  // archless asset (universal)
  if (!fam && /(\b|_)(all|noarch|universal)(\b|_)/.test(lower)) score += 6;

  // variants (musl/static/portable/legacy) are deprioritized, as in match.go
  score += variantPenalty(name);

  // x86-64 microarch variants: prefer the best the CPU can run
  if (family === 'amd64' && cpuLevel >= 2) {
    const lvl = assetMicroArch(name);
    if (lvl > 0 && lvl <= cpuLevel) score += lvl * 6;
    else if (lvl > cpuLevel) return null;            // needs a newer CPU
  }

  // small nudge for preferred portable file kinds
  if (format === 'portable') {
    if (os === 'win' && lower.endsWith('.exe')) score += 8;
    if (os === 'mac' && lower.endsWith('.dmg')) score += 8;
    if (os === 'mac' && lower.endsWith('.app.zip')) score += 6;
  }
  if (FORMAT_EXT_BONUS[fmt]) score += FORMAT_EXT_BONUS[fmt];

  // deterministic tie-break
  return { asset, score, version: versionFromAssetName(name) };
}

/**
 * Rank all assets of a release for the current platform and a target format.
 * Returns { best, ranked, alternatives } where `alternatives` lists the other
 * formats actually offered by the release (for the UI).
 */
function matchAssets(assets, opts) {
  const os = opts.os || (process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux');
  const family = opts.family || familyFromProcessArch(process.arch);
  const cpuLevel = opts.cpuLevel != null ? opts.cpuLevel : (os === 'linux' ? detectX86MicroArch() : 0);

  const ranked = [];
  for (const asset of assets || []) {
    const s = scoreAsset(asset, { format: opts.format, os, family, cpuLevel });
    if (s) ranked.push(s);
  }
  ranked.sort((a, b) => b.score - a.score || (a.asset.name < b.asset.name ? -1 : 1));

  // which other formats does this release offer (any arch)?
  const byFormat = new Map();
  for (const asset of assets || []) {
    const fmt = detectFormat(asset.name);
    if (fmt === 'unknown' || fmt === 'archive') continue;
    if (!byFormat.has(fmt)) byFormat.set(fmt, 0);
    byFormat.set(fmt, byFormat.get(fmt) + 1);
  }
  const alternatives = [...byFormat.entries()]
    .filter(([fmt]) => fmt !== opts.format)
    .map(([fmt, count]) => ({ format: fmt, count }))
    .sort((a, b) => b.count - a.count);

  return { best: ranked.length ? ranked[0].asset : null, ranked, alternatives };
}

/** Best asset of a release for the current platform, or null. */
function bestAsset(release, format, platform) {
  const m = matchAssets(release.assets, { format, ...(platform || {}) });
  return m.best;
}

module.exports = {
  FORMATS, ARCH_FAMILIES,
  detectFormat, currentPlatform, archFamilyOf, mentionsOs,
  assetMicroArch, detectX86MicroArch,
  matchAssets, bestAsset,
};
