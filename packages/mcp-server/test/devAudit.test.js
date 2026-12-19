// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const name = 'example';
const id = 'GHSA-abcd-1234-wxyz';
const entry = { name, id, reason: 'Awaiting upstream fix', expires: '2999-01-01' };
const advisory = { name, dependency: name, severity: 'moderate', url: 'https://github.com/advisories/' + id };
const finding = { name, via: [advisory], severity: 'moderate', nodes: ['node_modules/example'] };

function run(entries, vulnerabilities = { example: finding }, expected = 1) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncrona-dev-audit-'));
  try {
    const scripts = path.join(dir, 'scripts');
    fs.mkdirSync(scripts);
    const script = path.join(scripts, 'dev-audit.mjs');
    fs.copyFileSync(path.join(root, 'scripts/dev-audit.mjs'), script);
    fs.writeFileSync(path.join(scripts, 'dev-audit-allowlist.json'), JSON.stringify(entries));
    const packages = { 'node_modules/example': { dev: true }, 'node_modules/prod': {} };
    fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({ packages }));
    const input = JSON.stringify({ auditReportVersion: 2, vulnerabilities });
    const result = spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
    assert.equal(result.status, expected, result.stdout + result.stderr);
    assert.ok(result.stdout.includes(input), 'all original findings must stay visible');
    return result.stdout;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('the informational dev audit accepts clean reports and annotates only exact active matches', () => {
  run([], {}, 0);
  assert.match(run([entry], { example: finding }, 0), /ACKNOWLEDGED/);
  assert.match(run([]), /UNEXPECTED/);
  assert.match(run([{ ...entry, name: 'other' }]), /UNEXPECTED.*\nSTALE/);
  assert.match(run([{ ...entry, id: 'GHSA-abcd-1234-zzzz' }]), /UNEXPECTED/);
  assert.match(run([entry], { parent: { via: ['example'] } }), /INDIRECT.*\nSTALE/);
});

test('production, unresolved, severe and mismatched advisories cannot be acknowledged', () => {
  for (const change of [
    { nodes: [...finding.nodes, 'node_modules/prod'] }, { nodes: ['unknown'] }, { nodes: [] },
    { severity: 'high' }, { via: [{ ...advisory, severity: 'critical' }] },
    { via: [{ ...advisory, dependency: 'other' }] },
    { via: [{ ...advisory, url: 'https://example.invalid/' + id }] },
  ]) assert.match(run([entry], { example: { ...finding, ...change } }), /UNEXPECTED/);
});

test('expiry is exclusive in UTC and stale entries remain actionable', () => {
  assert.match(run([{ ...entry, expires: new Date().toISOString().slice(0, 10) }]), /EXPIRED/);
  assert.match(run([entry], {}), /STALE/);
  run([entry, entry], {}, 2);
  run([{ ...entry, expires: '2999-02-29' }], {}, 2);
  run([{ ...entry, reason: ' ' }], {}, 2);
  run([], null, 2);
});

test('only the informational audit uses the classifier', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(workflow, /if: always\(\) && matrix\.os == 'ubuntu-latest'\s+continue-on-error: true\s+run: npm audit --audit-level=low --json \| node scripts\/dev-audit\.mjs/);
  assert.match(workflow, /run: npm audit --omit=dev --audit-level=moderate$/m);
  assert.match(workflow, /run: npm audit --audit-level=high$/m);
});
