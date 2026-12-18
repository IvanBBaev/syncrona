// SPDX-License-Identifier: GPL-3.0-or-later
//
// The test command Stryker runs for every mcp-server mutant (ER-14). The
// command runner only sees an exit code, so each mutant used to cost a full
// `tsc` build plus the whole suite (~32 s). Two things make it CI-sized:
//
// - `tsc --incremental`: Stryker instruments every mutant into the source once
//   (mutant schemata) and selects one per run through an environment variable,
//   so after the first build the sources do not change and the rebuild is a
//   no-op check (~2 s instead of ~14 s).
// - Only the test files that import a mutated module from `dist/`. A file that
//   never loads the module cannot kill its mutants. SLOW_UNRELATED lists files
//   that do import one but spend their time elsewhere (insightCicdRun waits on
//   a polling loop for ~28 s); dropping them can only lower the score, never
//   inflate it.
//
// The selection is computed from the test sources on every run, so a new test
// of a mutated module is picked up without editing a list.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PACKAGE_DIR = path.resolve(__dirname, '..');
const TEST_DIR = path.join(PACKAGE_DIR, 'test');
const BUILD_INFO = path.join(PACKAGE_DIR, '.stryker-tsbuildinfo');

// Keep in step with `mutate` in stryker.conf.json.
const MUTATED_MODULES = ['safetyPolicy', 'inputValidation', 'createTablePolicy', 'endpointPolicy', 'humanApproval', 'policyConfig'];
const SLOW_UNRELATED = ['insightCicdRun.test.js'];

const IMPORT_PATTERN = new RegExp(
  String.raw`dist/(?:${MUTATED_MODULES.join('|')})(?:\.js)?['"]`,
);

/** The test files (relative to the package) that import a mutated module. */
function selectTestFiles(testDir = TEST_DIR) {
  return fs
    .readdirSync(testDir)
    .filter((name) => name.endsWith('.test.js') && !SLOW_UNRELATED.includes(name))
    .filter((name) => IMPORT_PATTERN.test(fs.readFileSync(path.join(testDir, name), 'utf8')))
    .sort()
    .map((name) => path.join('test', name));
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: PACKAGE_DIR, stdio: 'inherit' });
  return result.status ?? 1;
}

function main() {
  const files = selectTestFiles();
  if (files.length === 0) {
    console.error('mutation-test-run: no test file imports a mutated module.');
    return 1;
  }
  const tsc = path.join(PACKAGE_DIR, 'node_modules', '.bin', 'tsc');
  const tscBin = fs.existsSync(tsc) ? tsc : path.resolve(PACKAGE_DIR, '..', '..', 'node_modules', '.bin', 'tsc');
  // tsc trusts the build-info file and does not check that dist/ still holds
  // the outputs, so a stale file next to a missing dist/ would skip the emit.
  if (!fs.existsSync(path.join(PACKAGE_DIR, 'dist'))) fs.rmSync(BUILD_INFO, { force: true });
  const built = run(tscBin, ['--incremental', '--tsBuildInfoFile', BUILD_INFO]);
  if (built !== 0) return built;
  return run(process.execPath, ['--require', './test/isolate-state.cjs', '--test', ...files]);
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { selectTestFiles, MUTATED_MODULES, SLOW_UNRELATED, IMPORT_PATTERN };
