// SPDX-License-Identifier: GPL-3.0-or-later
// ER-01: the human-approval gate through the real server over stdio, with an SDK
// client with or without form elicitation. Every call here is refused before it could
// reach an instance, so no instance or credential is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { ElicitRequestSchema } = require('@modelcontextprotocol/sdk/types.js');

const SERVER_ENTRY = path.join(__dirname, '..', 'dist', 'index.js');

async function withClient(env, elicitAnswer, run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'er01-stdio-'));
  const elicitations = [];
  const client = new Client(
    { name: 'er01-test-client', version: '1.0.0' },
    { capabilities: elicitAnswer ? { elicitation: {} } : {} }
  );
  if (elicitAnswer) client.setRequestHandler(ElicitRequestSchema, async (request) => {
    elicitations.push(request.params);
    return elicitAnswer;
  });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY],
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: root,
      SYNCRONA_WORKSPACE_DIR: root,
      SYNCRONA_AUDIT_STATE_DIR: path.join(root, 'audit-state'),
      SYNCRONA_STORE_KEY: 'er01-stdio-test-key', // gitleaks:allow — throwaway test key
      ...env,
    },
    stderr: 'ignore',
  });
  try {
    await client.connect(transport);
    await run(client, elicitations);
  } finally {
    await client.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function errorText(result) {
  assert.equal(result.isError, true, JSON.stringify(result));
  return result.content.map((item) => item.text).join('\n');
}

const bgScriptCall = {
  name: 'sn_execute_background_script',
  arguments: { script: 'gs.info("er01")', confirmDestructive: true },
};

test('ER-01 stdio: a background script without the exec opt-in is refused and never elicited', async () => {
  await withClient({}, { action: 'accept', content: { approve: true } }, async (client, elicitations) => {
    const text = errorText(await client.callTool(bgScriptCall));
    assert.match(text, /EXEC_NOT_ENABLED/);
    assert.match(text, /SYNCRONA_MCP_ENABLE_EXEC=1/);
    assert.equal(elicitations.length, 0);
  });
});

test('ER-01 stdio: with the opt-in, a declined elicitation refuses the call', async () => {
  await withClient(
    { SYNCRONA_MCP_ENABLE_EXEC: '1' },
    { action: 'decline' },
    async (client, elicitations) => {
      const text = errorText(await client.callTool(bgScriptCall));
      assert.match(text, /APPROVAL_DECLINED/);
      assert.equal(elicitations.length, 1);
      assert.equal(elicitations[0].mode, 'form');
      assert.match(elicitations[0].message, /sn_execute_background_script/);
      assert.deepEqual(elicitations[0].requestedSchema.required, ['approve']);
    }
  );
});

test('ER-01 stdio: a destructive call the human cancels is refused', async () => {
  await withClient({}, { action: 'cancel' }, async (client, elicitations) => {
    const text = errorText(
      await client.callTool({
        name: 'sn_create_record',
        arguments: { table: 'sys_script_include', record: { name: 'er01' }, confirmDestructive: true },
      })
    );
    assert.match(text, /APPROVAL_DECLINED/);
    assert.match(text, /cancelled/);
    assert.equal(elicitations.length, 1);
    assert.match(elicitations[0].message, /^Approve a destructive change\? sn_create_record/);
  });
});

test('ER-01 stdio: a client without elicitation cannot execute even with exec enabled', async () => {
  await withClient({ SYNCRONA_MCP_ENABLE_EXEC: '1' }, null, async (client, elicitations) => {
    assert.match(errorText(await client.callTool(bgScriptCall)), /APPROVAL_REQUIRED/);
    assert.equal(elicitations.length, 0);
  });
});
