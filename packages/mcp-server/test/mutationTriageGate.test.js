// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-14: the Mutation workflow gates on `scripts/mutation-triage.mjs --fail-under`,
// which scores the band's floor — every timeout counted as a survivor — because
// Stryker counts a timeout as a kill and so reports a higher score for a slower run.
const test = require('node:test');
const assert = require('node:assert/strict');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', '..', '..', 'scripts', 'mutation-triage.mjs');

function triage(statuses, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mutation-triage-'));
  try {
    const report = path.join(dir, 'report.json');
    const inputs = Array.isArray(statuses) ? { 'src/a.ts': statuses } : statuses;
    const files = {};
    let id = 0;
    for (const [file, entries] of Object.entries(inputs)) {
      files[file] = { mutants: entries.map((status) => ({
        id: String(id++), status, mutatorName: 'StringLiteral', replacement: 'excluded-from-summary',
      })) };
    }
    fs.writeFileSync(report, JSON.stringify({ files }));
    const summary = path.join(dir, 'summary.md');
    fs.writeFileSync(summary, 'Previous step\n');
    const result = spawnSync(process.execPath, [SCRIPT, report, ...args], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
    });
    return { ...result, summary: fs.readFileSync(summary, 'utf8') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// 8 killed, 1 timeout, 1 survived: Stryker says 90%, the floor is 80%.
const STATUSES = [...Array(8).fill('Killed'), 'Timeout', 'Survived', 'Ignored'];

test('prints the band with timeouts at the bottom as survivors', () => {
  const result = triage(STATUSES);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Mutation score: 90\.00%/);
  assert.match(result.stdout, /Band: \[80\.00%, 90\.00%\]/);
});

test('passes when the floor meets --fail-under exactly', () => {
  const result = triage(STATUSES, '--fail-under', '80');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS: band floor 80\.00% meets --fail-under 80%/);
});

test('fails on the floor even when the timeout-inflated score clears the bar', () => {
  const result = triage(STATUSES, '--fail-under', '85');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /FAIL: band floor 80\.00% is below --fail-under 85% \(1 timeouts counted as survivors\)/);
});

test('fails a report with no scored mutant', () => {
  const result = triage(['Ignored'], '--fail-under', '50');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /holds no scored mutant/);
});

test('rejects a --fail-under that is not a percentage', () => {
  for (const value of ['abc', '101', '-1']) {
    const result = triage(STATUSES, '--fail-under', value);
    assert.equal(result.status, 2, value);
    assert.match(result.stderr, /--fail-under needs a percentage/);
  }
  const missing = triage(STATUSES, '--fail-under');
  assert.equal(missing.status, 2);
});

test('expects the exact file set, normalizes separators and scores NoCoverage as a survivor', () => {
  const files = { 'src\\a.ts': ['Killed'], './src/b.ts': ['NoCoverage'] };
  const result = triage(files, '--expect-files', 'src/b.ts,src/a.ts', '--fail-under', '50');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Band: \[50\.00%, 50\.00%\]/);
  assert.match(result.stdout, /b\.ts:0:0 .*\[no coverage\]/);
  assert.equal(triage(files, '--expect-files', 'src\\a.ts,src/b.ts').status, 0);
});

test('missing, extra and unscored targets cannot pass even with a zero floor', () => {
  for (const entries of [[], ['Ignored', 'CompileError'], undefined]) {
    const files = { 'src/a.ts': ['Killed'] };
    if (entries) files['src/b.ts'] = entries;
    const result = triage(files, '--expect-files', 'src/a.ts,src/b.ts', '--fail-under', '0');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing or unscored files: src\/b\.ts/);
  }
  const extra = triage({ 'src/a.ts': ['Killed'], 'src/b.ts': ['Killed'] }, '--expect-files', 'src/a.ts');
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /unexpected files: src\/b\.ts/);
});

test('rejects malformed or duplicate expected file lists', () => {
  for (const args of [[], [''], ['a.ts,'], ['a.ts,./a.ts'], ['--fail-under', '1'], ['a.ts', '--expect-files', 'b.ts']]) {
    const result = triage(STATUSES, '--expect-files', ...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /--expect-files/);
  }
});

test('mixed reports with runtime errors or unknown statuses fail gates and remain inspectable', () => {
  for (const status of ['RuntimeError', 'Unexpected']) {
    const statuses = ['Killed', status];
    assert.equal(triage(statuses).status, 0);
    for (const options of [['--fail-under', '0'], ['--expect-files', 'src/a.ts']]) {
      const result = triage(statuses, ...options);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /invalid mutation results/);
      assert.match(result.summary, status === 'RuntimeError' ? /1 runtime errors/ : /1 unknown/);
    }
  }
});

test('appends numeric evidence to the job summary even on failure, with separate exclusions', () => {
  const result = triage([...STATUSES, 'CompileError'], '--fail-under', '81');
  assert.equal(result.status, 1);
  assert.match(result.summary, /^Previous step\n### Mutation results/);
  assert.match(result.summary, /12 total — 8 killed, 1 timeout, 1 survived, 0 no-coverage, 1 ignored, 1 compile errors/);
  assert.match(result.summary, /Mutation score: 90\.00%/);
  assert.match(result.summary, /Band: \[80\.00%, 90\.00%\]/);
  assert.doesNotMatch(result.summary, /excluded-from-summary/);
});
