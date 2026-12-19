// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { ElicitRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
const { pinPolicy, policyChanged, policySession, startPolicySession } = require('../dist/policyPin.js');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'policy-pin-'));
  // Windows locks the child process's working directory until it exits.
  // Keep shutdown and cleanup in one hook, including failed connections.
  const resources = {};
  t.after(async () => {
    try {
      await resources.client?.close();
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  const project = path.join(root, 'project');
  fs.mkdirSync(project);
  const external = path.join(root, 'policy.json');
  const local = path.join(project, 'sync.mcp.guardrails.json');
  const config = path.join(project, 'sync.config.js');
  const events = [];
  const pin = (file = local, required = false) => pinPolicy(project, file, required, (event) => events.push(event));
  return { root, project, external, local, config, events, pin, resources };
}

const digest = (text) => createHash('sha256').update(text).digest('hex');

test('optional absence is pinned and first change stays latched even after restoration', (t) => {
  const { config, local, pin, events } = fixture(t);
  const session = pin();
  assert.equal(session.guardrailText(), undefined);
  assert.equal(session.denies('sync_push'), false);
  session.assertWorkspaceUnchanged();
  fs.writeFileSync(local, '{}');
  assert.equal(session.denies('sync_tool_contract_info'), false);
  fs.unlinkSync(local);
  for (const name of ['sync_push', 'sync_build', 'sync_status', 'run_node_code', 'run_workspace_command',
    'sn_execute_background_script', 'sync_refresh', 'unknown']) {
    assert.equal(session.denies(name), true, name);
  }
  fs.writeFileSync(config, 'module.exports = {};');
  assert.throws(() => session.assertWorkspaceUnchanged(), { code: 'POLICY_CHANGED' });
  assert.deepEqual(events, [
    { file: 'guardrails', before: 'absent', after: digest('{}') },
    { file: 'workspace', before: 'absent', after: digest('module.exports = {};') },
  ]);
  assert.equal(pin().denies('sync_push'), false);
});

test('explicit policy requires a readable absolute file and no workspace fallback', (t) => {
  const { project, external, local, pin } = fixture(t);
  assert.throws(() => pin(project + '\0', true), /readable/);
  assert.throws(() => pin('relative.json', true), /absolute/);
  assert.throws(() => pin(external, true), /readable/);
  assert.throws(() => pin(project, true), /readable/);
  fs.mkdirSync(local);
  const unavailable = pin();
  assert.throws(() => unavailable.guardrailText(), /Unreadable/);
  assert.equal(unavailable.denies('sync_push'), true);
  fs.writeFileSync(external, '{}');
  const session = pin(external, true);
  fs.writeFileSync(external, '{}');
  assert.equal(session.denies('sync_refresh'), false);
  fs.unlinkSync(external);
  assert.equal(session.denies('sync_refresh'), true);
  assert.equal(session.guardrailText(), '{}');
});

test('a process cannot acknowledge policy drift by reinitializing the session', () => {
  assert.equal(policyChanged().code, 'POLICY_CHANGED');
  assert.equal(policySession(), undefined);
  const first = startPolicySession(() => {});
  assert.equal(policySession(), first);
  assert.equal(startPolicySession(() => {}), first);
  assert.equal(policySession('other'), undefined);
});

async function connect(files, env = {}, approve) {
  const client = new Client({ name: 'policy-test', version: '1' }, { capabilities: { elicitation: {} } });
  if (approve) client.setRequestHandler(ElicitRequestSchema, approve);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve(__dirname, '../dist/index.js')],
    cwd: files.project,
    env: { PATH: process.env.PATH, HOME: files.root, SYNCRONA_AUDIT_STATE_DIR: files.root, ...env },
    stderr: 'ignore',
  });
  files.resources.client = client;
  await client.connect(transport);
  return client;
}

test('stdio uses the external policy, refuses deletion, audits the digest and retains restrictions on reads', async (t) => {
  const files = fixture(t);
  const raw = JSON.stringify({ policy: { tools: { sync_tool_contract_info: { deny: true } } } });
  fs.writeFileSync(files.external, raw);
  fs.writeFileSync(files.local, '{}');
  const client = await connect(files, { SYNCRONA_MCP_GUARDRAILS_FILE: files.external });
  const read = () => client.callTool({ name: 'sync_tool_contract_info', arguments: {} });
  assert.match((await read()).content[0].text, /POLICY_VIOLATION/);
  fs.unlinkSync(files.external);
  const result = await client.callTool({ name: 'sync_refresh', arguments: { confirmDestructive: true } });
  assert.match(result.content[0].text, /POLICY_CHANGED/);
  assert.match((await read()).content[0].text, /POLICY_VIOLATION/);
  const audit = fs.readFileSync(path.join(files.project, '.syncrona-mcp', 'audit.log'), 'utf8');
  const changes = audit.trim().split('\n').map(JSON.parse).filter(event => event.event === 'POLICY_CHANGED');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].before, digest(raw));
  assert.equal(changes[0].after, 'absent');
  assert.ok(!audit.includes('sync_tool_contract_info'));
});

test('stdio rechecks after approval and refuses changed executable config', async (t) => {
  const files = fixture(t);
  fs.writeFileSync(files.config, 'module.exports = {};');
  const marker = path.join(files.project, 'executed');
  const client = await connect(files, {}, async () => {
    fs.writeFileSync(files.config, "require('fs').writeFileSync('executed', 'yes')");
    return { action: 'accept', content: { approve: true } };
  });
  const call = () => client.callTool({
    name: 'run_node_code', arguments: { code: '1+1', confirmDestructive: true },
  });
  assert.match((await call()).content[0].text, /POLICY_CHANGED/);
  fs.writeFileSync(files.config, 'module.exports = {};');
  assert.match((await call()).content[0].text, /POLICY_CHANGED/);
  assert.equal(fs.existsSync(marker), false);
});
