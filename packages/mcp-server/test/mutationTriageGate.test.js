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
    const mutants = statuses.map((status, index) => ({
      id: String(index),
      status,
      mutatorName: 'StringLiteral',
      replacement: '""',
      location: { start: { line: index + 1, column: 1 }, end: { line: index + 1, column: 2 } },
    }));
    fs.writeFileSync(report, JSON.stringify({ files: { 'src/a.ts': { mutants } } }));
    return spawnSync(process.execPath, [SCRIPT, report, ...args], { encoding: 'utf8' });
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
