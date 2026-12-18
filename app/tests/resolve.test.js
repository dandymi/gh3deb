'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { detectFormat, matchAssets, archFamilyOf, detectX86MicroArch, currentPlatform } = require('../main/core/resolve');

const A = (name, size = 1000) => ({ name, size, url: `https://example/${name}` });

test('format detection', () => {
  assert.strictEqual(detectFormat('app-1.2-x86_64.AppImage'), 'appimage');
  assert.strictEqual(detectFormat('pkg_1.0_amd64.deb'), 'deb');
  assert.strictEqual(detectFormat('pkg-1.0-1.x86_64.rpm'), 'rpm');
  assert.strictEqual(detectFormat('setup-1.0-win-x64.exe'), 'portable');
  assert.strictEqual(detectFormat('app-1.0-mac.dmg'), 'portable');
  assert.strictEqual(detectFormat('app-1.0-linux-amd64.tar.gz'), 'archive');
  assert.strictEqual(detectFormat('checksums.txt'), 'unknown');
});

test('arch family detection', () => {
  assert.strictEqual(archFamilyOf('bat-v1.0-x86_64.AppImage'), 'amd64');
  assert.strictEqual(archFamilyOf('bat_1.0_amd64.deb'), 'amd64');
  assert.strictEqual(archFamilyOf('pkg-1.0-aarch64.rpm'), 'arm64');
  assert.strictEqual(archFamilyOf('pkg-1.0-armv7l.deb'), 'armhf');
  assert.strictEqual(archFamilyOf('universal-installer.exe'), null);
});

test('appimage match prefers right arch, skips wrong arch', () => {
  const assets = [
    A('bat-v1.0.0-x86_64.AppImage'),
    A('bat-v1.0.0-aarch64.AppImage'),
    A('bat_1.0.0_amd64.deb'),
    A('checksums.txt'),
  ];
  const m = matchAssets(assets, { format: 'appimage', os: 'linux', family: 'amd64' });
  assert.strictEqual(m.best.name, 'bat-v1.0.0-x86_64.AppImage');
  assert.deepStrictEqual(m.alternatives.map((x) => x.format), ['deb']);
});

test('deb match with archless fallback ranked below arch-exact', () => {
  const assets = [
    A('tool_1.0_all.deb'),                 // arch-independent deb
    A('tool_1.0_amd64.deb'),
    A('tool-1.0-musl-amd64.tar.gz'),       // variant: not a deb at all
  ];
  const m = matchAssets(assets, { format: 'deb', os: 'linux', family: 'amd64' });
  assert.strictEqual(m.best.name, 'tool_1.0_amd64.deb');
  assert.strictEqual(m.ranked.length, 2); // both debs, archless ranked second
  assert.strictEqual(m.ranked[1].asset.name, 'tool_1.0_all.deb');
});

test('rpm match', () => {
  const assets = [
    A('ripgrep-14.1.1-1.x86_64.rpm'),
    A('ripgrep-14.1.1-1.aarch64.rpm'),
    A('ripgrep-14.1.1.tar.gz'),
  ];
  const m = matchAssets(assets, { format: 'rpm', os: 'linux', family: 'amd64' });
  assert.strictEqual(m.best.name, 'ripgrep-14.1.1-1.x86_64.rpm');
});

test('microarch variants: v3 preferred on v3-capable CPU, rejected on v2', () => {
  const assets = [
    A('tool-1.0-x86_64_v3_avx2.AppImage'),
    A('tool-1.0-x86_64_v2_sse.AppImage'),
    A('tool-1.0-x86_64.AppImage'),
  ];
  const m3 = matchAssets(assets, { format: 'appimage', os: 'linux', family: 'amd64', cpuLevel: 3 });
  assert.strictEqual(m3.best.name, 'tool-1.0-x86_64_v3_avx2.AppImage');
  const m2 = matchAssets(assets, { format: 'appimage', os: 'linux', family: 'amd64', cpuLevel: 2 });
  assert.strictEqual(m2.best.name, 'tool-1.0-x86_64_v2_sse.AppImage');
  const m1 = matchAssets(assets, { format: 'appimage', os: 'linux', family: 'amd64', cpuLevel: 0 });
  assert.strictEqual(m1.best.name, 'tool-1.0-x86_64.AppImage');
});

test('portable on windows picks the exe, rejects mac assets', () => {
  const assets = [
    A('tool-1.0-win-x64.exe'),
    A('tool-1.0-darwin-arm64.dmg'),
    A('tool-1.0-linux-amd64.tar.gz'),
  ];
  const m = matchAssets(assets, { format: 'portable', os: 'win', family: 'amd64' });
  assert.strictEqual(m.best.name, 'tool-1.0-win-x64.exe');
});

test('portable on mac prefers dmg', () => {
  const assets = [
    A('tool-1.0-mac.dmg'),
    A('tool-1.0-win-x64.exe'),
  ];
  const m = matchAssets(assets, { format: 'portable', os: 'mac', family: 'amd64' });
  assert.strictEqual(m.best.name, 'tool-1.0-mac.dmg');
});

test('no match returns null best with alternatives', () => {
  const assets = [A('tool-1.0.zip'), A('checksums.txt')];
  const m = matchAssets(assets, { format: 'appimage', os: 'linux', family: 'amd64' });
  assert.strictEqual(m.best, null);
});

test('currentPlatform maps process arch', () => {
  const p = currentPlatform('x64');
  assert.strictEqual(p.family, 'amd64');
  const p2 = currentPlatform('arm64');
  assert.strictEqual(p2.family, 'arm64');
});

test('microarch detect requires linux+amd64 (safe on any host)', () => {
  const lvl = detectX86MicroArch(new Set(['avx2', 'bmi1', 'bmi2', 'f16c', 'fma', 'movbe', 'sse4_2', 'popcnt', 'cx16', 'lahf_lm']));
  if (process.platform === 'linux' && process.arch === 'x64') assert.ok(lvl >= 3);
  else assert.strictEqual(lvl, 0);
});
