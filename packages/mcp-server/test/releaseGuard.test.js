// SPDX-License-Identifier: GPL-3.0-or-later
const { pathToFileURL } = require('node:url');
//
// ER-09 / D5 — release guards: a tag must match the lockstep version and sit
// on main, and a manual release runs only from main.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const scriptPath = path.resolve(__dirname, '..', '..', '..', 'scripts', 'release-guard.mjs');

let mod;
before(async () => {
  mod = await import(pathToFileURL(scriptPath).href);
});

const lockstep = { syncrona: '1.3.0', '@syncrona/types': '1.3.0', '@syncrona/mcp-server': '1.3.0' };

test('a v* tag on main that matches the version may release', () => {
  assert.deepEqual(mod.checkRelease({ event: 'push', ref: 'refs/tags/v1.3.0', versions: lockstep, onMain: true }), []);
});

test('a tag that does not match the package version is refused', () => {
  const problems = mod.checkRelease({ event: 'push', ref: 'refs/tags/v1.3.1', versions: lockstep, onMain: true });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /does not match the package version 1\.3\.0/);
});

test('a tag on a commit that is not on main is refused', () => {
  const problems = mod.checkRelease({ event: 'push', ref: 'refs/tags/v1.3.0', versions: lockstep, onMain: false });
  assert.deepEqual(problems, ['the commit tagged v1.3.0 is not on main']);
});

test('a tag that is not a release tag is refused', () => {
  const problems = mod.checkRelease({ event: 'push', ref: 'refs/tags/vnext', versions: lockstep, onMain: true });
  assert.match(problems[0], /not a release tag/);
});

test('a prerelease tag matches a prerelease version', () => {
  const versions = { syncrona: '1.3.0-rc.1', '@syncrona/types': '1.3.0-rc.1' };
  assert.deepEqual(mod.checkRelease({ event: 'push', ref: 'refs/tags/v1.3.0-rc.1', versions, onMain: true }), []);
});

test('packages off the lockstep version are refused', () => {
  const versions = { syncrona: '1.3.0', '@syncrona/types': '1.2.0' };
  const problems = mod.checkRelease({ event: 'push', ref: 'refs/tags/v1.3.0', versions, onMain: true });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /not on one version: syncrona@1\.3\.0, @syncrona\/types@1\.2\.0/);
});

test('a dispatch runs only from main', () => {
  assert.deepEqual(mod.checkRelease({ event: 'workflow_dispatch', ref: 'refs/heads/main', versions: lockstep }), []);
  const problems = mod.checkRelease({ event: 'workflow_dispatch', ref: 'refs/heads/feat/x', versions: lockstep });
  assert.deepEqual(problems, ['a manual release runs only from main, not refs/heads/feat/x']);
});

test('a branch push is not a release trigger', () => {
  const problems = mod.checkRelease({ event: 'push', ref: 'refs/heads/main', versions: lockstep, onMain: true });
  assert.match(problems[0], /only from a v\* tag push or a dispatch from main/);
});

test('the real repository is on one version', () => {
  const versions = mod.readVersions();
  assert.ok(Object.keys(versions).length > 10);
  assert.ok(versions.syncrona, 'the CLI package is read');
  assert.equal(versions['syncrona-monorepo'], undefined, 'the private root is not in the lockstep');
  assert.equal(new Set(Object.values(versions)).size, 1, JSON.stringify(versions));
});
