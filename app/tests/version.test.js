'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { compareVersions, versionFromAssetName, tagToVersion, updateAvailable } = require('../main/core/version');

test('dpkg-style comparison basics', () => {
  assert.strictEqual(compareVersions('1.2.3', '1.2.3'), 0);
  assert.strictEqual(compareVersions('1.2.4', '1.2.3'), 1);
  assert.strictEqual(compareVersions('1.10.0', '1.9.9'), 1);      // numeric, not lexicographic
  assert.strictEqual(compareVersions('1.02.0', '1.2.0'), 0);      // leading zeros
  assert.strictEqual(compareVersions('1.2.3~rc1', '1.2.3'), -1);  // tilde sorts before release
  assert.strictEqual(compareVersions('1.2.3-1', '1.2.3'), 1);     // revision
  assert.strictEqual(compareVersions('1.0', '1.0.0'), -1);        // dpkg: 1.0 < 1.0.0 (verified with dpkg --compare-versions)
  assert.strictEqual(compareVersions('2:1.0', '1.99'), 1);        // epoch wins
});

test('tag prefixes tolerated', () => {
  assert.strictEqual(compareVersions('v1.17.0', '1.17.0'), 0);
  assert.strictEqual(compareVersions('V1.2', 'v1.3'), -1);
  assert.strictEqual(tagToVersion('v0.27.0'), '0.27.0');
  assert.strictEqual(tagToVersion('2024.01.15'), '2024.01.15');
});

test('version from asset filename', () => {
  assert.strictEqual(versionFromAssetName('bat-v0.27.0-x86_64.AppImage'), '0.27.0');
  assert.strictEqual(versionFromAssetName('glab_1.140.0_linux_amd64.deb'), '1.140.0');
  assert.strictEqual(versionFromAssetName('ripgrep-14.1.1-1.fc41.x86_64.rpm'), '14.1.1');
  assert.strictEqual(versionFromAssetName('checksums.txt'), '');
});

test('updateAvailable', () => {
  assert.strictEqual(updateAvailable('0.26.0', 'v0.27.0'), true);
  assert.strictEqual(updateAvailable('0.27.0', 'v0.27.0'), false);
  assert.strictEqual(updateAvailable('0.28.0', 'v0.27.0'), false);
  assert.strictEqual(updateAvailable('0.27.0-1', 'v0.27.0'), false);
});
