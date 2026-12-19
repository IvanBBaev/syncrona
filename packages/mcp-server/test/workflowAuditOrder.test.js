// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-52 — the dependency audits run after build and tests, never right after
// `npm ci`: an audit placed first turns every run red before any test runs,
// and the Dependabot PR that would fix the advisory fails on the same step.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflows = path.resolve(__dirname, '..', '..', '..', '.github', 'workflows');

/** Step `run:` lines of one job, in order (single-line `run:` values only). */
function jobRuns(file, job) {
  const lines = fs.readFileSync(path.join(workflows, file), 'utf8').split('\n');
  const start = lines.findIndex((l) => l === `  ${job}:`);
  assert.notEqual(start, -1, `${file} has no job "${job}"`);
  const runs = [];
  for (const line of lines.slice(start + 1)) {
    if (/^ {2}\S/.test(line)) break;
    const m = /^\s+run: (.+)$/.exec(line);
    if (m) runs.push(m[1].trim());
  }
  return runs;
}

const index = (runs, predicate, label) => {
  const i = runs.findIndex(predicate);
  assert.notEqual(i, -1, `step not found: ${label}`);
  return i;
};

test('ci.yml check job: every blocking audit runs after build and every test step', () => {
  const runs = jobRuns('ci.yml', 'check');
  const audits = runs
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.startsWith('npm audit') && !r.includes('--audit-level=low'));
  assert.equal(audits.length, 2, 'expected the production and the full-tree audit');
  const lastTest = Math.max(...runs.map((r, i) => (/^npm run (build|lint|test:(core|coverage:mcp|shared|plugins))$/.test(r) ? i : -1)));
  for (const { r, i } of audits) {
    assert.ok(i > lastTest, `"${r}" runs before build/lint/tests`);
  }
});

test('ci.yml blocking audits still report when an earlier step failed', () => {
  const text = fs.readFileSync(path.join(workflows, 'ci.yml'), 'utf8');
  for (const name of ['Security audit (production dependencies)', 'Security audit (dev + production dependencies)']) {
    const at = text.indexOf(`- name: ${name}`);
    assert.notEqual(at, -1, name);
    const step = text.slice(at, text.indexOf('run:', at));
    assert.match(step, /if: \$\{\{ !cancelled\(\) && matrix\.os == 'ubuntu-latest' \}\}/, `${name} lacks if: !cancelled()`);
    assert.doesNotMatch(step, /continue-on-error/, `${name} must stay blocking`);
  }
});

test('release.yml build job: the production audit runs after the full gate', () => {
  const runs = jobRuns('release.yml', 'build');
  const gate = index(runs, (r) => r === 'npm run check', 'npm run check');
  const audit = index(runs, (r) => r.startsWith('npm audit --omit=dev'), 'production audit');
  assert.ok(audit > gate);
});
