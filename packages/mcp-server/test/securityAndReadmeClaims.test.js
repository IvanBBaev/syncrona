// SPDX-License-Identifier: GPL-3.0-or-later
//
// REV-135 / REV-136 / REV-137 — three security- and behaviour-relevant docs
// claims were false, and nothing checked them against the code:
//
//   * SECURITY.md promised that "Mutating tools require confirmDestructive=true".
//     `sync_set_scope`, `sync_set_update_set` and `sync_prepare_session` are in
//     MUTATING_TOOLS and change the integration user's session on the instance
//     with no confirmation flag at all, so a reader hardening an MCP deployment
//     was told a control existed that does not.
//   * Diagnostic logging uses the shared detector and owner-only permissions.
//   * README documented a `pull` command that does not exist and claimed that
//     switching `flat` on re-lays an existing workspace on the next `refresh`;
//     nothing converts an existing tree.
//
// These tests re-derive each claim from the code so the docs cannot drift again.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const security = fs.readFileSync(path.join(repoRoot, 'SECURITY.md'), 'utf8');
const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

const reference = fs.readFileSync(path.join(repoRoot, 'docs/CLI_REFERENCE.md'), 'utf8');

const { MCP_TOOLS } = require('../dist/toolSchemas.js');
const { isMutatingTool } = require('../dist/publicApi.js');

test('SECURITY.md names every mutating tool that does NOT require confirmDestructive', () => {
  const unconfirmed = MCP_TOOLS.filter(
    (tool) =>
      isMutatingTool(tool.name) &&
      !((tool.inputSchema && tool.inputSchema.required) || []).includes('confirmDestructive'),
  ).map((tool) => tool.name);

  assert.ok(
    unconfirmed.length > 0,
    'this gate assumes at least one mutating tool is unconfirmed; if that changed, update SECURITY.md and this test together',
  );
  const undocumented = unconfirmed.filter((name) => !security.includes(name));
  assert.deepEqual(
    undocumented,
    [],
    `SECURITY.md must name the mutating tools that take effect without confirmDestructive: ${undocumented.join(', ')}`,
  );
});

test('SECURITY.md does not claim a blanket confirmDestructive gate', () => {
  assert.equal(
    /Mutating tools require `confirmDestructive=true`/.test(security),
    false,
    'the blanket claim is false — session-context tools mutate without any confirmation flag',
  );
});

test('SECURITY.md describes diagnostic log filtering and permissions', () => {
  const logger = fs.readFileSync(
    path.join(repoRoot, 'packages', 'core', 'src', 'Logger.ts'),
    'utf8',
  );
  const transport = logger.slice(logger.indexOf('diagnosticFileTransport'), logger.indexOf('class SyncLogger'));
  assert.ok(transport.includes('transports.File'), 'expected the diagnostic file transport');
  assert.match(transport, /looksLikeSecretValue\(message\) \? "\[REDACTED\]"/);
  assert.match(transport, /mode: 0o600/);
  assert.match(security, /redacts entire messages flagged by the shared secret detector/);
  assert.match(security, /use mode 0600/);
});

test('README does not document a `pull` command — no such CLI command exists', () => {
  const commands = fs.readFileSync(
    path.join(repoRoot, 'packages', 'core', 'src', 'commander.ts'),
    'utf8',
  );
  assert.equal(/command\(\s*["']pull["']/.test(commands), false, 'no `pull` command is registered');
  assert.equal(
    /`pull`/.test(readme + reference),
    false,
    'README must not reference a `pull` command that the CLI does not register',
  );
});

test('CLI reference states that switching `flat` does not convert an existing workspace', () => {
  const flatSection = reference.slice(
    reference.indexOf('#### Flat layout (experimental)'),
    reference.indexOf('### There are WAY too many files in here!'),
  );
  assert.ok(flatSection.length > 0, 'expected the flat-layout section in CLI reference');
  assert.equal(
    /re-lays files\s+on the next `refresh`/.test(flatSection),
    false,
    'nothing re-lays an existing tree; refresh only fetches files the manifest lacks',
  );
  assert.ok(
    /does not convert what is already on disk/.test(flatSection),
    'CLI reference must warn that an existing workspace keeps its old layout',
  );
});

test('README and Pages share the first push steps and preview before writing', () => {
  const page = fs.readFileSync(path.join(repoRoot, 'docs/index.html'), 'utf8');
  const start = page.indexOf('id="steps-npm"');
  const section = page.slice(start, page.indexOf('</section>', start));
  const snippets = [...section.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)]
    .map(match => match[1].replaceAll('&amp;', '&').replaceAll('&gt;', '>'))
    .filter(code => !code.startsWith('git clone '));
  const markdown = [...readme.matchAll(/```bash\n([\s\S]*?)\n```/g)].map(match => match[1]);
  assert.deepEqual(snippets, markdown);
  for (const command of ['syncrona init --new --name "Asset Tracker"', 'syncrona push --create --update-set "First change"']) {
    const index = markdown.indexOf(command);
    assert.ok(index > 0 && markdown[index - 1].endsWith(command + ' --dry-run'), command);
  }
  for (const text of [readme, section]) {
    assert.match(text, /scope mismatch/i);
    assert.match(text, /Default or missing update set/i);
    assert.match(text, /no scoped apps/i);
    assert.match(text, /docs\/CLI_REFERENCE\.md/);
  }
});
