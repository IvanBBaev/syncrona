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
  const modules = [...workflow.matchAll(/--mutate "([^"]+)"/g)].flatMap(match => match[1].split(','));
  for (const name of ['src/Watcher.ts', 'src/pushCommand.ts', 'packages/mcp-server/src/humanApproval.ts', 'packages/mcp-server/src/policyConfig.ts']) {
    assert.ok(modules.includes(name), name);
    assert.ok(workflow.includes('      - ' + (name.startsWith('src/') ? 'packages/core/' : '') + name));
  }
});
