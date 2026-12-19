// SPDX-License-Identifier: GPL-3.0-or-later
// Check configured line numbers against the checkout. The Stryker sandbox
// inserts type-check suppression lines, so its line numbers cannot be used.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { selectTestFiles } = require('../scripts/mutation-test-run.js');

test('source range checks run in the full suite outside the instrumented sandbox', () => {
  assert.ok(!selectTestFiles().includes(path.join('test', path.basename(__filename))));
});

test('the prune mutation range covers the whole section and every new module runs in CI', () => {
  const root = path.resolve(__dirname, '../../..');
  const source = fs.readFileSync(path.join(root, 'packages/core/src/pushPipeline.ts'), 'utf8').split('\n');
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/mutation.yml'), 'utf8');
  const [, start, end] = workflow.match(/pushPipeline\.ts:(\d+)-(\d+)/);
  const first = source.findIndex(line => line.includes('export interface PruneCandidate'));
  const last = source.findIndex(line => line.startsWith('// Where one field'));
  assert.ok(first > 0 && last > first && Number(start) <= first + 1 && Number(end) >= last - 1);
  const modules = [...workflow.matchAll(/^ +targets: (\S+)/gm)].flatMap(match => match[1].split(','));
  for (const name of ['src/Watcher.ts', 'src/pushCommand.ts', 'packages/mcp-server/src/humanApproval.ts', 'packages/mcp-server/src/policyConfig.ts']) {
    assert.ok(modules.includes(name), name);
    assert.ok(workflow.includes('      - ' + (name.startsWith('src/') ? 'packages/core/' : '') + name));
  }
});

test('manual and weekly runs force all targets and only pull requests cancel stale jobs', () => {
  const workflow = fs.readFileSync(path.resolve(__dirname, '../../../.github/workflows/mutation.yml'), 'utf8');
  assert.ok(workflow.includes('      - scripts/mutation-triage.mjs'));
  assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"));
  assert.ok(workflow.includes('if [[ "$GITHUB_EVENT_NAME" != pull_request ]]; then flags+=(--force); fi'));
  assert.ok(workflow.includes('--mutate "$TARGETS" --concurrency "$WORKERS" "${flags[@]}"'));
  assert.ok(workflow.includes('--expect-files "$files"'));
  assert.ok(workflow.includes('path: ${{ matrix.report }}'));
  assert.ok(workflow.includes('if-no-files-found: error'));
  assert.ok(workflow.includes("'packages/mcp-server/test/**'"));
  assert.ok(workflow.includes('restore-keys: ${{ steps.baseline.outputs.prefix }}'));
});

test('all six mutation jobs keep at least their measured minimums', () => {
  const workflow = fs.readFileSync(path.resolve(__dirname, '../../../.github/workflows/mutation.yml'), 'utf8');
  const minimums = { core: 60, 'mcp-server': 90, watcher: 70, push: 65, approval: 80, policy: 85 };
  const jobs = workflow.split(/^ +- package: /m).slice(1);
  const floors = new Map(jobs.map(job => [job.split('\n')[0], Number(job.match(/^ +fail-under: (\d+)$/m)?.[1])]));
  for (const [name, minimum] of Object.entries(minimums)) {
    assert.ok(floors.get(name) >= minimum, name + ' needs a minimum of ' + minimum);
  }
});
