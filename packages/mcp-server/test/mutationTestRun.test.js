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
    'er01HumanApproval.test.js',
    'er55ScopeBinding.test.js',
    'er06SafeSurface.test.js',
    'policy.cov.test.js',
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
  const config = workspace => JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'packages', workspace, 'stryker.conf.json'), 'utf8'),
  ).mutate;
  const mutated = [];
  const mcp = [];
  for (const [, workspace, targets] of workflow.matchAll(/^ +workspace: (core|mcp-server)\r?\n +targets: (\S+)/gm)) {
    for (const entry of targets.split(',')) {
      assert.ok(config(workspace).includes(entry), entry);
      if (workspace === 'mcp-server') mcp.push(entry);
      mutated.push(workspace === 'core' ? 'packages/core/' + entry.replace(/:\d+-\d+$/, '') : entry);
    }
  }
  assert.deepEqual(mcp.sort(), config('mcp-server').sort());
  assert.equal(new Set(mutated).size, mutated.length);
  for (const file of mutated) {
    assert.ok(paths.has(file), `${file} triggers the mutation workflow`);
  }
});
