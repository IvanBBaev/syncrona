// SPDX-License-Identifier: GPL-3.0-or-later
const { pathToFileURL } = require('node:url');
//
// ER-35 / D11 — the weekly funnel snapshot reports each metric and its change.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.resolve(__dirname, '..', '..', '..', 'scripts', 'funnel-snapshot.mjs');

let mod;
before(async () => {
  mod = await import(pathToFileURL(scriptPath).href);
});

const snapshot = (overrides = {}) => ({
  date: '2026-10-31',
  repo: 'IvanBBaev/syncrona',
  npm: { syncrona: 36, '@syncrona/mcp-server': 20 },
  github: { stars: 3, forks: 0, openIssues: 8, openPullRequests: 0, discussions: false },
  traffic: { views: 28, viewUniques: 14, clones: 10, cloneUniques: 5 },
  ...overrides,
});

test('metric keys split on the first dot, so scoped package names work', () => {
  assert.equal(mod.metric(snapshot(), 'npm.@syncrona/mcp-server'), 20);
  assert.equal(mod.metric(snapshot(), 'github.stars'), 3);
  assert.equal(mod.metric(snapshot({ traffic: null }), 'traffic.views'), null);
  assert.equal(mod.metric(null, 'github.stars'), null);
});

test('the first report has no change column values', () => {
  const report = mod.renderReport(snapshot(), null);
  assert.match(report, /First snapshot/);
  assert.match(report, /\| GitHub stars \| 3 \| — \|/);
  assert.match(report, /Discussions are off/);
});

test('a later report shows signed changes and n/a for unreadable traffic', () => {
  const previous = snapshot({ date: '2026-10-24' });
  const current = snapshot({
    npm: { syncrona: 50, '@syncrona/mcp-server': 15 },
    github: { stars: 3, forks: 1, openIssues: 8, openPullRequests: 0, discussions: true },
    traffic: null,
  });
  const report = mod.renderReport(current, previous);
  assert.match(report, /Change since 2026-10-24/);
  assert.match(report, /syncrona \| 50 \| \+14 \|/);
  assert.match(report, /mcp-server \| 15 \| -5 \|/);
  assert.match(report, /GitHub stars \| 3 \| 0 \|/);
  assert.match(report, /Repo views, last 14 days \| n\/a \| — \|/);
  assert.doesNotMatch(report, /Discussions are off/);
});

test('the last line of the snapshot file is the previous snapshot', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'funnel-'));
  try {
    const file = path.join(dir, 'snapshots.jsonl');
    assert.equal(mod.lastSnapshot(file), null);
    fs.writeFileSync(file, `${JSON.stringify(snapshot({ date: '2026-10-24' }))}\n${JSON.stringify(snapshot())}\n\n`);
    assert.equal(mod.lastSnapshot(file).date, '2026-10-31');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('arguments are validated and bad usage exits 2', () => {
  assert.deepEqual(mod.parseArgs(['--repo', 'a/b', '--no-write']).write, false);
  assert.throws(() => mod.parseArgs(['--repo', 'not a repo']), /owner\/name/);
  assert.throws(() => mod.parseArgs(['--out']), /incomplete/);
  const run = spawnSync(process.execPath, [scriptPath, '--bogus'], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /usage:/);
});

test('monthly snapshots separate legacy weekly counts, missing metrics and reported zeros', async () => {
  const calls = [];
  const current = await mod.collect('IvanBBaev/syncrona', endpoint => {
    if (endpoint.endsWith('/referrers')) return [{ referrer: 'docs', count: 4, uniques: 2 }];
    if (endpoint.endsWith('/paths')) throw new Error('unavailable');
    return {};
  }, async name => { calls.push(name); return name.endsWith('mirror') ? 8 : 10; });
  assert.equal(calls.length, 4);
  current.manual = mod.parseArgs(['--interviews', '0', '--minutes', '12']).manual;
  const report = mod.renderReport(current, snapshot());
  assert.match(report, /syncrona \| 10 \| —/);
  assert.match(report, /minimum\): 8/);
  assert.match(report, /Completed interviews \| 0/);
  assert.match(report, /docs.*4 views/);
  assert.equal(current.paths, null);
  assert.throws(() => mod.parseArgs(['--pilots', '-1']));
});
