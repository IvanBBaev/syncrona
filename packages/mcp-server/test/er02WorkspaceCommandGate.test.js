// SPDX-License-Identifier: GPL-3.0-or-later
// ER-02 (SEC-03): run_workspace_command is host code execution unless the invocation is
// read-only inside the workspace or a trusted syncrona CLI call. Interpreters, package
// runners and host paths need the operator opt-in (allowFullNodeAccess) on top of
// confirmDestructive; `cat`/`ls`/`git` operands must not reach secret files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { handleWorkspaceTool } = require('../dist/handlers/workspaceHandlers.js');
const { requiresConfirmation, requiresExecOptIn } = require('../dist/safetyPolicy.js');
const { isSecretPath, findWorkspacePathViolation } = require('../dist/workspacePathPolicy.js');

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'er02-ws-'));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'er02-out-'));
fs.writeFileSync(path.join(workspace, 'README.md'), 'readme');
fs.writeFileSync(path.join(workspace, '.env'), 'SECRET=1');
fs.writeFileSync(path.join(workspace, '.env.example'), 'SECRET=');
fs.mkdirSync(path.join(workspace, 'src'));
fs.writeFileSync(path.join(outside, 'host.txt'), 'host');
fs.symlinkSync(path.join(workspace, '.env'), path.join(workspace, 'env-link'));
fs.symlinkSync(path.join(outside, 'host.txt'), path.join(workspace, 'host-link'));
fs.symlinkSync(outside, path.join(workspace, 'outside-dir'));

test.after(() => {
  fs.rmSync(workspace, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

function makeContext(overrides = {}) {
  return {
    timeoutMs: 1000,
    dryRun: false,
    startedAt: Date.now(),
    allowFullNodeAccess: false,
    workspaceDir: workspace,
    runSyncroCliCommand: async () => ({ exitCode: 0, stdout: 'ok', stderr: '', timedOut: false }),
    runCommand: async () => ({ exitCode: 0, stdout: 'ran', stderr: '', timedOut: false }),
    isUnsafeWorkspaceCommand: () => false,
    makeDryRunAuditResponse: () => ({ isError: false, content: [{ type: 'text', text: 'DRY' }] }),
    auditMutatingTool: () => {},
    ...overrides,
  };
}

async function run(command, args, { optIn = false, confirm = false } = {}) {
  let ran = false;
  const ctx = makeContext({
    allowFullNodeAccess: optIn,
    runCommand: async () => {
      ran = true;
      return { exitCode: 0, stdout: 'ran', stderr: '', timedOut: false };
    },
  });
  const res = await handleWorkspaceTool(
    'run_workspace_command',
    { command, args, ...(confirm ? { confirmDestructive: true } : {}) },
    ctx
  );
  return { res, ran };
}

const EXEC_CLASS = [
  ['node', ['-e', 'process.exit(0)']],
  ['python3', ['-c', 'print(1)']],
  ['perl', ['-e', '1']],
  ['ruby', ['-e', '1']],
  ['bash', ['script.sh']],
  ['npx', ['some-other-cli', 'push']],
  ['npx', ['-p', 'evil', 'syncrona', 'status']],
  ['npx', ['--package', 'syncrona', 'syncrona', 'deploy']],
  ['npm', ['exec', '--', 'evil']],
  ['npm', ['run', 'syncrona']],
  ['pnpm', ['dlx', 'evil']],
  ['/usr/local/bin/syncrona', ['download']],
  ['./node_modules/.bin/syncrona', ['status']],
  ['syncrona', ['fluent', 'run', 'script.ts']],
  ['npx', ['syncrona', 'fluent', 'run', 'script.ts']],
];

for (const [command, args] of EXEC_CLASS) {
  const label = `${command} ${args.join(' ')}`;
  test(`ER-02: "${label}" is refused without allowFullNodeAccess, even when confirmed`, async () => {
    assert.equal(requiresExecOptIn(command, args), true);
    const { res, ran } = await run(command, args, { confirm: true });
    assert.equal(res.isError, true);
    assert.equal(ran, false);
    assert.match(res.content[0].text, /^Blocked: .*allowFullNodeAccess/s);
  });

  test(`ER-02: "${label}" still needs confirmDestructive with the opt-in`, async () => {
    const { res, ran } = await run(command, args, { optIn: true });
    assert.equal(res.isError, true);
    assert.equal(ran, false);
    assert.match(res.content[0].text, /confirmDestructive/);
  });

  test(`ER-02: "${label}" runs with the opt-in and confirmDestructive`, async () => {
    const { res, ran } = await run(command, args, { optIn: true, confirm: true });
    assert.equal(res.isError, false);
    assert.equal(ran, true);
  });
}

const TRUSTED_CLI = [
  ['syncrona', ['push']],
  ['syncrona.cmd', ['deploy']],
  ['npx', ['syncrona', 'push']],
  ['npx', ['-y', 'syncrona', 'push']],
  ['npx', ['--yes', '--', 'syncrona', 'deploy']],
  ['npm', ['exec', 'syncrona', 'push']],
  ['npm', ['exec', '--', 'syncrona', 'push']],
  ['pnpm', ['dlx', 'syncrona', 'download']],
  ['yarn', ['dlx', 'syncrona', 'push']],
  ['bunx', ['syncrona', 'push']],
];

for (const [command, args] of TRUSTED_CLI) {
  const label = `${command} ${args.join(' ')}`;
  test(`ER-02: "${label}" is a trusted syncrona CLI call (confirm only, no opt-in)`, async () => {
    assert.equal(requiresExecOptIn(command, args), false);
    assert.equal(requiresConfirmation(command, args), true);
    const blocked = await run(command, args);
    assert.equal(blocked.ran, false);
    assert.match(blocked.res.content[0].text, /may modify instance state/);
    const confirmed = await run(command, args, { confirm: true });
    assert.equal(confirmed.res.isError, false);
    assert.equal(confirmed.ran, true);
  });
}

const READ_ONLY_INSIDE = [
  ['git', ['status']],
  ['git', ['log', '--oneline', '-5']],
  ['git', ['show', 'HEAD:README.md']],
  ['cat', ['README.md']],
  ['cat', ['.env.example']],
  ['cat', ['src/../README.md']],
  ['cat', ['-']],
  ['ls', ['-la']],
  ['ls', ['src', 'missing-dir']],
  ['echo', ['hi']],
  ['pwd', []],
];

for (const [command, args] of READ_ONLY_INSIDE) {
  test(`ER-02: read-only "${command} ${args.join(' ')}" runs without opt-in or confirmation`, async () => {
    assert.equal(findWorkspacePathViolation(command, args, workspace), null);
    const { res, ran } = await run(command, args);
    assert.equal(res.isError, false);
    assert.equal(ran, true);
  });
}

const PATH_VIOLATIONS = [
  ['cat', ['/etc/hosts'], /outside the workspace/],
  ['cat', ['../x'], /outside the workspace/],
  ['cat', ['.env'], /secret file/],
  ['cat', ['config/.env.production'], /secret file/],
  ['cat', ['~/.ssh/id_rsa'], /secret file/],
  ['cat', ['certs/server.pem'], /secret file/],
  ['cat', ['.npmrc'], /secret file/],
  ['cat', ['env-link'], /resolves to a secret file/],
  ['cat', ['host-link'], /outside the workspace/],
  ['cat', ['outside-dir/host.txt'], /outside the workspace/],
  ['cat', ['--', '/etc/passwd'], /outside the workspace/],
  ['ls', ['/'], /outside the workspace/],
  ['ls', ['-la', '..'], /outside the workspace/],
  ['git', ['show', 'HEAD:.env'], /secret file/],
  ['git', ['diff', '--', '.env'], /secret file/],
  ['git', ['log', '-p', '--', 'secrets/.aws/credentials'], /secret file/],
];

for (const [command, args, reason] of PATH_VIOLATIONS) {
  const label = `${command} ${args.join(' ')}`;
  test(`ER-02: "${label}" is host file access and needs the opt-in`, async () => {
    assert.match(findWorkspacePathViolation(command, args, workspace) ?? '', reason);
    const blocked = await run(command, args, { confirm: true });
    assert.equal(blocked.ran, false);
    assert.match(blocked.res.content[0].text, /^Blocked: path .*allowFullNodeAccess/s);
    const unconfirmed = await run(command, args, { optIn: true });
    assert.equal(unconfirmed.ran, false);
    assert.match(unconfirmed.res.content[0].text, /confirmDestructive/);
    const allowed = await run(command, args, { optIn: true, confirm: true });
    assert.equal(allowed.ran, true);
  });
}

test('ER-02: commands without path semantics are not path-checked', () => {
  assert.equal(findWorkspacePathViolation('echo', ['/etc/passwd'], workspace), null);
  assert.equal(findWorkspacePathViolation('/bin/cat', ['/etc/passwd'], workspace), null);
  assert.equal(findWorkspacePathViolation('git', ['--version'], workspace), null);
  // The path-qualified binary is exec-class regardless of its operands.
  assert.equal(requiresExecOptIn('/bin/cat', ['README.md']), true);
});

test('ER-02: git ls-remote is no longer read-only (agent-chosen network target)', () => {
  assert.equal(requiresConfirmation('git', ['ls-remote', '--heads', '.']), true);
  assert.equal(requiresConfirmation('git', ['ls-remote', 'https://example.invalid/r']), true);
});

test('ER-02: isSecretPath classifies credential paths', () => {
  for (const secret of [
    '.env', '.env.local', 'a/b/.ENV', '.ssh/config', 'home\\u\\.aws\\config', '.syncrona/creds',
    'id_ed25519', '.git-credentials', 'cert.P12', 'key.key', '.docker/config.json', '.netrc',
  ]) {
    assert.equal(isSecretPath(secret), true, secret);
  }
  for (const plain of [
    '.env.example', '.env.sample', '.env.template', 'README.md', 'src/env.ts', '', '/',
    'environment/notes.md', 'keys.md',
  ]) {
    assert.equal(isSecretPath(plain), false, plain);
  }
});
