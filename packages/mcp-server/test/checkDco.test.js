// SPDX-License-Identifier: GPL-3.0-or-later
const { pathToFileURL } = require('node:url');
//
// ER-11 / D3 — pull request commits carry a DCO sign-off by their author.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const scriptPath = path.resolve(__dirname, '..', '..', '..', 'scripts', 'check-dco.mjs');

let mod;
before(async () => {
  mod = await import(pathToFileURL(scriptPath).href);
});

const commit = (overrides) => ({
  sha: 'a'.repeat(40),
  authorName: 'Ada Dev',
  authorEmail: 'ada@example.com',
  parents: ['b'.repeat(40)],
  message: 'feat: something\n\nSigned-off-by: Ada Dev <ada@example.com>\n',
  ...overrides,
});

test('a commit signed off by its author passes', () => {
  assert.deepEqual(mod.checkCommits([commit({})]), []);
});

test('the sign-off e-mail is compared without regard to case', () => {
  assert.deepEqual(mod.checkCommits([commit({ authorEmail: 'Ada@Example.com' })]), []);
});

test('a commit without a sign-off fails', () => {
  const problems = mod.checkCommits([commit({ message: 'fix: no trailer\n' })]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /"fix: no trailer" has no Signed-off-by trailer/);
});

test('a sign-off by someone other than the author fails', () => {
  const problems = mod.checkCommits([commit({ message: 'fix: x\n\nSigned-off-by: Bob <bob@example.com>\n' })]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /not by its author <ada@example.com>/);
});

test('merge commits and bot commits are exempt', () => {
  const merge = commit({ parents: ['b'.repeat(40), 'c'.repeat(40)], message: 'Merge branch x\n' });
  const bot = commit({ authorEmail: '49699333+dependabot[bot]@users.noreply.github.com', message: 'build(deps): bump\n' });
  assert.deepEqual(mod.checkCommits([merge, bot]), []);
});

test('reads a real range and exits 1 on an unsigned commit, 2 on bad usage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dco-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'Ada Dev');
    git('config', 'user.email', 'ada@example.com');
    git('config', 'commit.gpgsign', 'false');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    git('commit', '-q', '--allow-empty', '-s', '-m', 'signed');
    const signed = mod.readCommits('HEAD~1..HEAD', dir);
    assert.equal(signed.length, 1);
    assert.deepEqual(mod.checkCommits(signed), []);

    git('commit', '-q', '--allow-empty', '-m', 'unsigned');
    const problems = mod.checkCommits(mod.readCommits('HEAD~2..HEAD', dir));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /"unsigned" has no Signed-off-by trailer/);
    const run = spawnSync(process.execPath, [scriptPath, 'HEAD~2..HEAD'], { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /not signed off/);
    const pass = spawnSync(process.execPath, [scriptPath, 'HEAD~2..HEAD~1'], { cwd: dir, encoding: 'utf8' });
    assert.equal(pass.status, 0);

    const usage = spawnSync(process.execPath, [scriptPath], { encoding: 'utf8' });
    assert.equal(usage.status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
