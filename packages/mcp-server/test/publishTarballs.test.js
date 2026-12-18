// SPDX-License-Identifier: GPL-3.0-or-later
const { pathToFileURL } = require('node:url');
//
// ER-19 / OPS R-02 — the release publishes packed tarballs leaves first, skips
// versions npm already has, and checks every tarball against SHA256SUMS.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.resolve(__dirname, '..', '..', '..', 'scripts', 'publish-tarballs.mjs');

let mod;
before(async () => {
  mod = await import(pathToFileURL(scriptPath).href);
});

const names = (list) => list.map((pkg) => pkg.name);

test('dependencies publish before the packages that need them', () => {
  const order = mod.publishOrder([
    { name: 'syncrona', dependsOn: ['@syncrona/jira', '@syncrona/types'] },
    { name: '@syncrona/jira', dependsOn: ['@syncrona/credential-store'] },
    { name: '@syncrona/types', dependsOn: [] },
    { name: '@syncrona/credential-store', dependsOn: [] },
  ]);
  assert.deepEqual(names(order), ['@syncrona/credential-store', '@syncrona/jira', '@syncrona/types', 'syncrona']);
});

test('a dependency cycle is refused', () => {
  assert.throws(
    () => mod.publishOrder([
      { name: '@syncrona/a', dependsOn: ['@syncrona/b'] },
      { name: '@syncrona/b', dependsOn: ['@syncrona/a'] },
    ]),
    /dependency cycle: @syncrona\/a -> @syncrona\/b -> @syncrona\/a/,
  );
});

test('a dependency outside the release is refused', () => {
  assert.throws(
    () => mod.publishOrder([{ name: 'syncrona', dependsOn: ['@syncrona/gone'] }]),
    /syncrona depends on @syncrona\/gone, which is not in the release/,
  );
});

test('a prerelease goes to next, a release to latest', () => {
  assert.equal(mod.distTag('1.3.0'), 'latest');
  assert.equal(mod.distTag('1.3.0-rc.1'), 'next');
});

test('the real workspaces publish leaves first', () => {
  const workspaces = mod.readWorkspaces();
  assert.ok(workspaces.length > 10);
  const order = names(mod.publishOrder(workspaces));
  const before = (a, b) => assert.ok(order.indexOf(a) < order.indexOf(b), `${a} must publish before ${b}`);
  before('@syncrona/types', 'syncrona');
  before('@syncrona/credential-store', '@syncrona/jira');
  before('@syncrona/jira', 'syncrona');
  before('@syncrona/sn-transport', '@syncrona/mirror');
  before('@syncrona/redaction', '@syncrona/mcp-server');
  before('@syncrona/mirror', 'syncrona');
});

test('SHA256SUMS catches a changed and a missing tarball', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-tarballs-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.tgz'), 'one');
    fs.writeFileSync(path.join(dir, 'b.tgz'), 'two');
    const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');
    fs.writeFileSync(
      path.join(dir, 'SHA256SUMS'),
      mod.renderSums([
        { hash: hash('one'), file: 'a.tgz' },
        { hash: hash('two'), file: 'b.tgz' },
        { hash: hash('three'), file: 'c.tgz' },
      ]),
    );
    assert.deepEqual(mod.verifySums(dir), ['c.tgz is missing']);
    fs.writeFileSync(path.join(dir, 'a.tgz'), 'tampered');
    assert.deepEqual(mod.verifySums(dir), ['a.tgz does not match its checksum', 'c.tgz is missing']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a real publish is refused outside GitHub Actions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-tarballs-'));
  try {
    const env = { ...process.env };
    delete env.GITHUB_ACTIONS;
    const run = spawnSync(process.execPath, [scriptPath, '--publish', dir], { env, encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /a real publish runs only in \.github\/workflows\/release\.yml/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an unknown mode prints the usage', () => {
  const run = spawnSync(process.execPath, [scriptPath, '--ship', 'x'], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /usage: publish-tarballs\.mjs/);
});
