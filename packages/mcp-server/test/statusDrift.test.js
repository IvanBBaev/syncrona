// SPDX-License-Identifier: GPL-3.0-or-later
//
// Tests for `scripts/check-status-drift.js` (ER-10), the gate that pins the
// maturity and version statements in the status documents to the released core
// version. Each case builds a small fixture tree, so the gate is exercised on
// the drift it exists to catch and not only on today's clean repository.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  validateStatusDrift,
  runCli,
  STATUS_DOCS,
  CURRENT_VERSION_DOCS,
  ROOT_DIR,
} = require('../scripts/check-status-drift.js');

const CLEAN_SECURITY = [
  '# Security Policy',
  '',
  '## Supported versions',
  '',
  '| Version | Supported |',
  '|---|---|',
  '| Latest `1.x` minor (currently `1.2`) | ✅ bug and security fixes |',
  '| Older `1.x` minors, and every `0.x` pre-release | ❌ upgrade |',
  '',
].join('\n');

function makeTree(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'status-drift-'));
  const files = {
    'packages/core/package.json': JSON.stringify({ name: 'syncrona', version: '1.2.0' }),
    'package.json': JSON.stringify({ name: 'syncrona-monorepo', version: '1.2.0' }),
    'package-lock.json': JSON.stringify({
      name: 'syncrona-monorepo',
      version: '1.2.0',
      packages: { '': { version: '1.2.0' } },
    }),
    'SECURITY.md': CLEAN_SECURITY,
    'CONTRIBUTING.md': '# Contributing',
    'SUPPORT.md': '# Support\n\nA stable (`1.x`) project.\n',
    'GOVERNANCE.md': '# Governance\n\nStable (`1.x`), single-maintainer.\n',
    'ROADMAP.md': '# Roadmap\n\n- **Current version:** `1.2.0` — tagged.\n',
    'docs/PRODUCT_STATE.md': '# State\n\n> **Current version:** `1.2.0` (tagged).\n',
    'docs/COMPATIBILITY.md': '# Compatibility\n',
    'docs/ENTERPRISE_READINESS.md': '# Readiness',
    ...overrides,
  };
  for (const [relativePath, content] of Object.entries(files)) {
    if (content === null) continue;
    const full = path.join(dir, relativePath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

test('ER-10: the repository itself passes the status-drift gate', () => {
  assert.deepEqual(validateStatusDrift(ROOT_DIR), []);
});

test('ER-10: the gate is wired into the governance quality gates', () => {
  const script = fs.readFileSync(path.join(ROOT_DIR, 'packages/mcp-server/scripts/quality-gates.sh'), 'utf8');
  assert.match(script, /^node packages\/mcp-server\/scripts\/check-status-drift\.js$/m);
});

test('ER-10: every current-version document is also a scanned status document', () => {
  for (const doc of CURRENT_VERSION_DOCS) {
    assert.ok(STATUS_DOCS.includes(doc), `${doc} must be in STATUS_DOCS`);
  }
});

test('ER-10: a clean fixture passes', () => {
  assert.deepEqual(validateStatusDrift(makeTree()), []);
});

test('ER-10: pre-1.0, a (0.x) status and alpha are refused, with file and line', () => {
  const errors = validateStatusDrift(
    makeTree({
      'SUPPORT.md': '# Support\n\nThis is an actively developed but **pre-1.0** project.\n',
      'GOVERNANCE.md': '# Governance\n\nPre-1.0 (`0.x`), single-maintainer.\n',
      'docs/COMPATIBILITY.md': '# Compatibility\n\nStill alpha.\n',
    }),
  );
  assert.ok(errors.some((e) => e.startsWith('SUPPORT.md:3') && e.includes('"pre-1.0"')), errors.join('\n'));
  assert.ok(errors.some((e) => e.startsWith('GOVERNANCE.md:3') && e.includes('"(0.x)" status')), errors.join('\n'));
  assert.ok(errors.some((e) => e.startsWith('docs/COMPATIBILITY.md:3') && e.includes('"alpha"')), errors.join('\n'));
});

test('ER-10: naming 0.x as an unsupported line is not a status claim', () => {
  assert.deepEqual(validateStatusDrift(makeTree({ 'SECURITY.md': CLEAN_SECURITY })), []);
});

test('ER-10: a stale Current version marker is refused', () => {
  const errors = validateStatusDrift(
    makeTree({ 'ROADMAP.md': '# Roadmap\n\n- **Current version:** `1.0.0` — first stable.\n' }),
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^ROADMAP\.md:3 says the current version is 1\.0\.0; packages\/core\/package\.json is 1\.2\.0\.$/);
});

test('ER-10: a missing Current version marker is refused where one is required', () => {
  const errors = validateStatusDrift(makeTree({ 'docs/PRODUCT_STATE.md': '# State\n\nLast updated: 2026-08-25.\n' }));
  assert.deepEqual(errors, [
    'docs/PRODUCT_STATE.md has no **Current version:** marker; it must name 1.2.0.',
  ]);
});

test('ER-10: a release bump makes every stale statement fail at once', () => {
  const errors = validateStatusDrift(
    makeTree({ 'packages/core/package.json': JSON.stringify({ name: 'syncrona', version: '1.3.0' }) }),
  );
  const text = errors.join('\n');
  assert.match(text, /ROADMAP\.md:3 says the current version is 1\.2\.0/);
  assert.match(text, /docs\/PRODUCT_STATE\.md:3 says the current version is 1\.2\.0/);
  assert.match(text, /SECURITY\.md supports "latest 1\.x minor \(currently 1\.2\)"; the current release is 1\.3\./);
  assert.match(text, /package\.json \(workspace root\) is 1\.2\.0/);
  assert.match(text, /package-lock\.json root is 1\.2\.0 \/ 1\.2\.0/);
});

test('ER-10: SECURITY without the supported-versions row is refused', () => {
  const errors = validateStatusDrift(
    makeTree({ 'SECURITY.md': '# Security\n\nOnly the latest published version receives fixes.\n' }),
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0], /SECURITY\.md has no "Latest `N\.x` minor/);
});

test('ER-10: a lockfile root that lags the package is refused', () => {
  const errors = validateStatusDrift(
    makeTree({
      'package-lock.json': JSON.stringify({ version: '1.2.0', packages: { '': { version: '0.9.0' } } }),
    }),
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^package-lock\.json root is 1\.2\.0 \/ 0\.9\.0;/);
});

test('ER-10: runCli exits 1 with the errors listed, and 0 on a clean tree', () => {
  const logs = [];
  const errorsLogged = [];
  const dirty = makeTree({ 'package.json': JSON.stringify({ version: '0.9.0' }) });
  assert.equal(runCli(dirty, (m) => logs.push(m), (m) => errorsLogged.push(m)), 1);
  assert.equal(errorsLogged[0], 'Status drift detected:');
  assert.match(errorsLogged[1], /^- package\.json \(workspace root\) is 0\.9\.0/);
  assert.equal(runCli(makeTree(), (m) => logs.push(m), (m) => errorsLogged.push(m)), 0);
  assert.equal(logs.at(-1), 'Status drift check passed.');
});

test('ER-10: sync-root-version copies the core version into the root and the lockfile', () => {
  const dir = makeTree({
    'packages/core/package.json': JSON.stringify({ name: 'syncrona', version: '1.3.0' }),
  });
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(path.join(ROOT_DIR, 'scripts/sync-root-version.mjs'), path.join(dir, 'scripts/sync-root-version.mjs'));
  const { execFileSync } = require('node:child_process');
  const out = execFileSync(process.execPath, [path.join(dir, 'scripts/sync-root-version.mjs')], { encoding: 'utf8' });
  assert.match(out, /root workspace version set to 1\.3\.0/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version, '1.3.0');
  const lock = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '1.3.0');
  assert.equal(lock.packages[''].version, '1.3.0');
  const again = execFileSync(process.execPath, [path.join(dir, 'scripts/sync-root-version.mjs')], { encoding: 'utf8' });
  assert.match(again, /already 1\.3\.0/);
});

test('ER-10: version-packages runs the root sync after changeset version', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['version-packages'], 'changeset version && node scripts/sync-root-version.mjs');
});

test('current measured test, coverage and audit claims require evidence', () => {
  const { findForbiddenStatus } = require('../scripts/check-status-drift.js');
  for (const claim of ['**900 tests**', 'Branch coverage: 98.2%', '0 vulnerabilities', '12 advisories']) {
    assert.equal(findForbiddenStatus('SECURITY.md', claim).length, 1);
    assert.deepEqual(findForbiddenStatus('SECURITY.md', claim + ' https://github.com/a/b/actions/runs/123'), []);
  }
});
