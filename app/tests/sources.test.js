'use strict';
/**
 * Live smoke test for the GitHub/GitLab clients — SKIPPED unless
 * GH3DEB_LIVE=1 is set (network + rate limits).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { listReleases, latestRelease, parseRepoInput } = require('../main/core/sources');

test('live: github latest release of sharkdp/bat', { skip: !process.env.GH3DEB_LIVE }, async () => {
  const rel = await latestRelease({ source: 'github', project: 'sharkdp/bat' });
  assert.ok(rel.tag.startsWith('v'));
  assert.ok(rel.assets.some((a) => a.name.endsWith('.deb')));
  assert.ok(rel.assets.some((a) => a.format === 'deb'));
});

test('live: gitlab releases of gitlab-org/cli carry deb+rpm', { skip: !process.env.GH3DEB_LIVE }, async () => {
  const rels = await listReleases({ source: 'gitlab', project: 'gitlab-org/cli', limit: 3 });
  assert.ok(rels.length > 0);
  assert.ok(rels[0].assets.some((a) => a.name.endsWith('.deb')));
  assert.ok(rels[0].assets.some((a) => a.name.endsWith('.rpm')));
  assert.ok(rels[0].assets[0].url.startsWith('https://gitlab.com/'));
});
