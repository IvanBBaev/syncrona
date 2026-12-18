// SPDX-License-Identifier: GPL-3.0-or-later
const { pathToFileURL } = require('node:url');
//
// ER-33 / D8 — the Pages artifact is an allowlist: business and planning
// documents stay in the repository but are never published, and a new
// document is private until someone lists it as public.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const scriptPath = path.resolve(__dirname, '..', '..', '..', 'scripts', 'pages-artifact.mjs');

let mod;
before(async () => {
  mod = await import(pathToFileURL(scriptPath).href);
});

test('the D8 business and planning documents are internal, never public', () => {
  for (const doc of ['BUSINESS_ANALYSIS.md', 'GO_TO_MARKET.md', 'PRODUCT_STATE.md', 'VALIDATION_INTERVIEWS.md']) {
    assert.ok(mod.INTERNAL.includes(doc), `${doc} must be internal`);
    assert.ok(!mod.PUBLIC.includes(doc), `${doc} must not be public`);
  }
  assert.ok(mod.INTERNAL.includes('ai/'));
  assert.ok(mod.INTERNAL.includes('design/'));
});

test('the site itself is public', () => {
  for (const entry of ['index.html', 'assets/', 'robots.txt', 'sitemap.xml', '.nojekyll']) {
    assert.ok(mod.PUBLIC.includes(entry), `${entry} must be public`);
  }
});

test('the real lists do not overlap', () => {
  assert.deepEqual(mod.classify([...mod.PUBLIC]).conflicts, []);
});

test('a new document is left out of the artifact until it is classified', () => {
  const result = mod.classify(['index.html', 'NEW_PLAN.md'], ['index.html'], []);
  assert.deepEqual(result.published, ['index.html']);
  assert.deepEqual(result.unclassified, ['NEW_PLAN.md']);
});

test('an internal file under a public directory is withheld', () => {
  const result = mod.classify(['site/page.html', 'site/notes/plan.md'], ['site/'], ['site/notes/']);
  assert.deepEqual(result.published, ['site/page.html']);
  assert.deepEqual(result.withheld, ['site/notes/plan.md']);
  assert.deepEqual(result.conflicts, []);
});

test('an entry listed on both sides is reported', () => {
  const result = mod.classify(['a.md'], ['a.md'], ['a.md']);
  assert.deepEqual(result.conflicts, ['a.md']);
  assert.deepEqual(result.published, []);
});

test('a public entry that matches no file is reported, so a rename cannot silently unpublish a page', () => {
  const result = mod.classify(['index.html'], ['index.html', 'GONE.md', 'assets/'], []);
  assert.deepEqual(result.missing, ['GONE.md', 'assets/']);
});
