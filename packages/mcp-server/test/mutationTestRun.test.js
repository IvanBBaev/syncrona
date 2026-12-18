// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-14: the mutation run executes only the test files that import a mutated
// module. The selection must follow the Stryker `mutate` list and must not
// silently drop a file, or the CI mutation score would fall for no visible reason.
const test = require('node:test');
const assert = require('node:assert/strict');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  selectTestFiles,
  MUTATED_MODULES,
  SLOW_UNRELATED,
} = require('../scripts/mutation-test-run.js');

test('the mutated modules match the Stryker mutate list', () => {
  const config = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'stryker.conf.json'), 'utf8'),
  );
  const fromConfig = config.mutate.map((file) => path.basename(file, '.ts')).sort();
  assert.deepEqual([...MUTATED_MODULES].sort(), fromConfig);
});

test('the Stryker command runs the selection script', () => {
  const config = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'stryker.conf.json'), 'utf8'),
  );
  assert.match(config.commandRunner.command, /scripts\/mutation-test-run\.js/);
});

test('selects the test files that import a mutated module from dist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mutation-select-'));
  try {
    const write = (name, body) => fs.writeFileSync(path.join(dir, name), body);
    write('a.test.js', "const p = require('../dist/safetyPolicy');\n");
    write('b.test.js', "const v = require('../dist/inputValidation.js');\n");
    write('c.test.js', "import { x } from '../dist/endpointPolicy.js';\n");
    write('unrelated.test.js', "const s = require('../dist/servicenowCore');\n");
    write('prefix.test.js', "const s = require('../dist/safetyPolicyExtra');\n");
    write('helper.js', "require('../dist/safetyPolicy');\n");
    write(SLOW_UNRELATED[0], "require('../dist/safetyPolicy');\n");

    assert.deepEqual(selectTestFiles(dir), [
      path.join('test', 'a.test.js'),
      path.join('test', 'b.test.js'),
      path.join('test', 'c.test.js'),
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the real selection covers the dedicated policy suites', () => {
  const selected = selectTestFiles();
  for (const name of [
    'safetyPolicy.property.test.js',
    'inputValidation.property.test.js',
    'createTablePolicy.test.js',
  ]) {
    assert.ok(selected.includes(path.join('test', name)), `${name} is selected`);
  }
  for (const name of SLOW_UNRELATED) {
    assert.ok(!selected.includes(path.join('test', name)), `${name} is excluded`);
  }
});

test('the mutation workflow runs on a pull request that changes any mutated file', () => {
  const repoRoot = path.join(__dirname, '..', '..', '..');
  const workflow = fs.readFileSync(
    path.join(repoRoot, '.github', 'workflows', 'mutation.yml'),
    'utf8',
  );
  const paths = new Set(
    [...workflow.matchAll(/^ {6}- (packages\/\S+)$/gm)].map((match) => match[1]),
  );
  // core runs a narrowed `--mutate` in CI; mcp-server runs its whole config.
  const coreMutate = workflow.match(/--mutate "([^"]+)"/);
  assert.ok(coreMutate, 'the core job narrows --mutate');
  const coreConfig = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'packages/core/stryker.conf.json'), 'utf8'),
  ).mutate;
  const mutated = [];
  for (const entry of coreMutate[1].split(',')) {
    assert.ok(coreConfig.includes(entry), `${entry} is in the core Stryker config`);
    mutated.push(`packages/core/${entry.replace(/:\d+-\d+$/, '')}`);
  }
  mutated.push(
    ...JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'stryker.conf.json'), 'utf8')).mutate,
  );
  assert.ok(mutated.length > 4, 'both mutate lists were read');
  for (const file of mutated) {
    assert.ok(paths.has(file), `${file} triggers the mutation workflow`);
  }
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
