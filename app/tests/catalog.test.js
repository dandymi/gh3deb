'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Store, originRecord } = require('../main/core/store');
const { Catalog } = require('../main/core/catalog');
const { parseRepoInput } = require('../main/core/sources');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'gh3deb-test-')); }

test('store round-trip with origin tracking', () => {
  const dir = tmpDir();
  const store = new Store(dir);
  assert.strictEqual(store.list().length, 0);

  const rec = originRecord({
    entry: { id: 'bat', name: 'bat', source: 'github', project: 'sharkdp/bat' },
    release: { tag: 'v0.27.0', version: '0.27.0', url: 'https://github.com/sharkdp/bat/releases/tag/v0.27.0', date: '2026-01-01' },
    asset: { name: 'bat_0.27.0_amd64.deb', url: 'https://github.com/x/bat.deb', size: 1234, format: 'deb' },
    extra: { pkgName: 'bat', version: '0.27.0' },
  });
  store.put(rec);
  assert.strictEqual(store.list().length, 1);
  const got = store.get('bat');
  assert.strictEqual(got.project, 'sharkdp/bat');
  assert.strictEqual(got.releaseTag, 'v0.27.0');
  assert.strictEqual(got.assetUrl, 'https://github.com/x/bat.deb');
  assert.strictEqual(got.pkgName, 'bat');
  assert.ok(got.installedAt);

  store.put({ id: 'bat', version: '0.28.0', updatedAt: '2026-02-02T00:00:00Z' });
  const upd = store.get('bat');
  assert.strictEqual(upd.version, '0.28.0');
  assert.strictEqual(upd.installedAt, rec.installedAt); // first-install date preserved

  store.remove('bat');
  assert.strictEqual(store.list().length, 0);

  // persistence across instances
  store.put(rec);
  const store2 = new Store(dir);
  assert.strictEqual(store2.get('bat').project, 'sharkdp/bat');
});

test('catalog loads bundled json, searches, adds/removes custom (offline)', () => {
  const dir = tmpDir();
  const cat = new Catalog(dir);
  assert.ok(cat.all().length > 50, `bundled catalog should carry the migrated apps (got ${cat.all().length})`);

  const hits = cat.search('bat');
  assert.ok(hits.some((a) => a.id === 'bat'));
  const gui = cat.search('', 'gui');
  assert.ok(gui.every((a) => (a.categories || []).includes('gui')));
  assert.ok(cat.get('glab') && cat.get('glab').source === 'gitlab');

  const added = cat.addCustom('https://gitlab.com/some/group/project', { fetchLatest: false });
  // addCustom is async — test via the promise
});

test('catalog.addCustom async + persistence', async () => {
  const dir = tmpDir();
  const cat = new Catalog(dir);
  const entry = await cat.addCustom('owner/some-repo', { fetchLatest: false });
  assert.strictEqual(entry.source, 'github');
  assert.strictEqual(entry.project, 'owner/some-repo');
  assert.ok(entry.custom !== false); // custom flag is applied by all()
  const cat2 = new Catalog(dir);
  assert.ok(cat2.get('some-repo'));
  assert.ok(cat2.get('some-repo').custom);
  cat2.removeCustom('some-repo');
  assert.ok(!cat2.get('some-repo'));
});

test('parseRepoInput accepts the common shapes', () => {
  assert.deepStrictEqual(parseRepoInput('sharkdp/bat'), { source: 'github', project: 'sharkdp/bat' });
  assert.deepStrictEqual(parseRepoInput('https://github.com/sharkdp/bat'), { source: 'github', project: 'sharkdp/bat' });
  assert.deepStrictEqual(parseRepoInput('https://github.com/sharkdp/bat/releases'), { source: 'github', project: 'sharkdp/bat' });
  assert.deepStrictEqual(parseRepoInput('gitlab:gitlab-org/cli'), { source: 'gitlab', project: 'gitlab-org/cli' });
  assert.deepStrictEqual(parseRepoInput('https://gitlab.com/group/subgroup/project'), { source: 'gitlab', project: 'group/subgroup/project' });
  assert.deepStrictEqual(parseRepoInput('https://gitlab.com/group/project/-/releases'), { source: 'gitlab', project: 'group/project' });
  assert.strictEqual(parseRepoInput('not a repo'), null);
});
