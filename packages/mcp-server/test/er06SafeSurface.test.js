// SPDX-License-Identifier: GPL-3.0-or-later
// ER-06: the safe default surface — the toolset/mode/allowlist exposure switches,
// the production-instance refusal and the guardrail allowedScopes allowlist. The
// stdio cases drive the built server; every call there is refused before it could
// reach an instance, so no instance or credential is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

const {
  CORE_TOOLSET,
  resolveToolExposure,
  hiddenToolReason,
  isToolExposed,
  filterExposedTools,
  describeToolExposure,
} = require('../dist/toolsetPolicy.js');
const {
  parseGuardrailConfig,
  evaluateToolPolicy,
  isInstanceMutatingCall,
  isScopeAllowed,
  isProductionInstance,
  getEffectiveInstanceRole,
  getEffectiveAllowProductionWrites,
} = require('../dist/policyConfig.js');
const { MCP_TOOLS } = require('../dist/toolSchemas.js');
const { getToolAnnotations } = require('../dist/toolAnnotations.js');

const TOOL_NAMES = MCP_TOOLS.map((tool) => tool.name);
const SERVER_ENTRY = path.join(__dirname, '..', 'dist', 'index.js');

// ---------------------------------------------------------------------------
// Exposure switches
// ---------------------------------------------------------------------------

test('ER-06 core toolset: every entry exists and is annotated read-only', () => {
  for (const name of CORE_TOOLSET) {
    assert.ok(TOOL_NAMES.includes(name), `${name} is not a registered tool`);
    assert.equal(getToolAnnotations(name)?.readOnlyHint, true, `${name} is not read-only`);
  }
  assert.ok(Object.isFrozen(CORE_TOOLSET));
});

test('ER-06 exposure: the 1.x default is the full toolset in read-write mode', () => {
  const exposure = resolveToolExposure({});
  assert.deepEqual(exposure, { toolset: 'full', readonly: false, allowlist: null, warnings: [] });
  assert.equal(filterExposedTools(MCP_TOOLS, exposure).length, MCP_TOOLS.length);
});

test('ER-06 exposure: core exposes exactly the core toolset', () => {
  const exposure = resolveToolExposure({ SYNCRONA_MCP_TOOLSET: ' CORE ' });
  const exposed = filterExposedTools(MCP_TOOLS, exposure).map((tool) => tool.name);
  assert.deepEqual([...exposed].sort(), [...CORE_TOOLSET].sort());
  assert.match(hiddenToolReason('sync_push', exposure), /not in the core toolset/);
});

test('ER-06 exposure: an unknown toolset fails closed to core with a warning', () => {
  const exposure = resolveToolExposure({ SYNCRONA_MCP_TOOLSET: 'everything' });
  assert.equal(exposure.toolset, 'core');
  assert.match(exposure.warnings[0], /"everything" is not core or full; using core/);
});

test('ER-06 exposure: readonly mode hides every tool that is not annotated read-only', () => {
  for (const mode of ['readonly', 'read-only', 'READONLY']) {
    const exposure = resolveToolExposure({ SYNCRONA_MCP_MODE: mode });
    assert.equal(exposure.readonly, true);
    for (const tool of filterExposedTools(MCP_TOOLS, exposure)) {
      assert.equal(getToolAnnotations(tool.name)?.readOnlyHint, true, tool.name);
    }
    assert.equal(isToolExposed('sync_push', exposure), false);
    assert.match(hiddenToolReason('sync_push', exposure), /SYNCRONA_MCP_MODE=readonly/);
  }
  for (const mode of ['readwrite', 'read-write', '']) {
    assert.equal(resolveToolExposure({ SYNCRONA_MCP_MODE: mode }).readonly, false);
  }
});

test('ER-06 exposure: an unknown mode fails closed to readonly with a warning', () => {
  const exposure = resolveToolExposure({ SYNCRONA_MCP_MODE: 'yolo' });
  assert.equal(exposure.readonly, true);
  assert.match(exposure.warnings[0], /"yolo" is not readonly or readwrite; using readonly/);
});

test('ER-06 exposure: the allowlist is de-duplicated, narrows the surface and reports unknown names', () => {
  const exposure = resolveToolExposure(
    { SYNCRONA_MCP_TOOLS: ' sync_status, sn_query_records ,,sync_status,no_such_tool' },
    TOOL_NAMES
  );
  assert.deepEqual(exposure.allowlist, ['sync_status', 'sn_query_records', 'no_such_tool']);
  assert.match(exposure.warnings[0], /unknown tools: no_such_tool/);
  const exposed = filterExposedTools(MCP_TOOLS, exposure).map((tool) => tool.name);
  assert.deepEqual(exposed.sort(), ['sn_query_records', 'sync_status']);
  assert.match(hiddenToolReason('sync_push', exposure), /SYNCRONA_MCP_TOOLS allowlist/);
});

test('ER-06 exposure: the switches combine — every one must pass', () => {
  const exposure = resolveToolExposure({
    SYNCRONA_MCP_TOOLSET: 'core',
    SYNCRONA_MCP_TOOLS: 'sync_status,sync_push',
  });
  const exposed = filterExposedTools(MCP_TOOLS, exposure).map((tool) => tool.name);
  assert.deepEqual(exposed, ['sync_status']);
  assert.equal(
    describeToolExposure(exposure, exposed.length, MCP_TOOLS.length),
    `Exposing 1 of ${MCP_TOOLS.length} tools (toolset=core, mode=readwrite, allowlist=2).`
  );
});

// ---------------------------------------------------------------------------
// Guardrail parsing: instanceRole, allowProductionWrites, allowedScopes
// ---------------------------------------------------------------------------

test('ER-06 guardrail: defaults leave the role empty, production writes off and every scope allowed', () => {
  const cfg = parseGuardrailConfig({});
  assert.equal(cfg.instanceRole, '');
  assert.equal(cfg.allowProductionWrites, false);
  assert.deepEqual(cfg.allowedScopes, []);
  assert.equal(isScopeAllowed(cfg, 'x_any'), true);
  assert.equal(isProductionInstance(cfg), false);
});

test('ER-06 guardrail: "prod" normalises to production and an environment role wins', () => {
  assert.equal(getEffectiveInstanceRole(parseGuardrailConfig({ instanceRole: ' PROD ' })), 'production');
  const cfg = parseGuardrailConfig({
    instanceRole: 'dev',
    policy: {
      activeEnvironment: 'live',
      environments: { live: { instanceRole: 'Production', allowProductionWrites: true } },
    },
  });
  assert.equal(isProductionInstance(cfg), true);
  assert.equal(getEffectiveAllowProductionWrites(cfg), true);
});

for (const [label, value] of [
  ['a non-array allowedScopes', { allowedScopes: 'x_acme_app' }],
  ['a non-string instanceRole', { instanceRole: 7 }],
  [
    'a non-string environment instanceRole',
    { policy: { activeEnvironment: 'a', environments: { a: { instanceRole: true } } } },
  ],
]) {
  test(`ER-06 guardrail: ${label} makes the config invalid (fail closed)`, () => {
    const cfg = parseGuardrailConfig(value);
    assert.equal(cfg.invalid, true);
    assert.equal(getEffectiveAllowProductionWrites({ ...cfg, allowProductionWrites: true }), false);
  });
}

// ---------------------------------------------------------------------------
// Production refusal and the scope allowlist at call time
// ---------------------------------------------------------------------------

test('ER-06 isInstanceMutatingCall: reads, honoured dry runs and local writes do not count', () => {
  assert.equal(isInstanceMutatingCall('sn_query_records', { table: 'incident' }), false);
  assert.equal(isInstanceMutatingCall('sync_push', { dryRun: true }), false);
  assert.equal(isInstanceMutatingCall('sync_refresh', {}), false);
  assert.equal(isInstanceMutatingCall('sync_cicd_run', { progressId: 'p1' }), false);
  assert.equal(isInstanceMutatingCall('sync_push', {}), true);
  assert.equal(isInstanceMutatingCall('run_node_code', { code: '1' }), true);
  assert.equal(isInstanceMutatingCall('run_workspace_command', { command: 'git', args: ['status'] }), false);
  assert.equal(
    isInstanceMutatingCall('run_workspace_command', { command: 'npx', args: ['syncrona', 'push'] }),
    true
  );
});

test('ER-06 policy: a production instance refuses instance writes unless allowProductionWrites', () => {
  const prod = parseGuardrailConfig({ instanceRole: 'production' });
  const refused = evaluateToolPolicy(prod, 'sync_push', {}, false);
  assert.equal(refused.allowed, false);
  assert.match(refused.reason, /production instance .* allowProductionWrites is not true/);
  // Reads and dry runs still pass on production.
  assert.equal(evaluateToolPolicy(prod, 'sn_query_records', { table: 'incident' }, false).allowed, true);
  assert.equal(evaluateToolPolicy(prod, 'sync_push', { dryRun: true }, true).allowed, true);

  const allowed = parseGuardrailConfig({ instanceRole: 'production', allowProductionWrites: true });
  assert.equal(evaluateToolPolicy(allowed, 'sync_push', {}, false).allowed, true);
});

test('ER-06 policy: allowedScopes refuses an instance write to a scope outside the list', () => {
  const cfg = parseGuardrailConfig({ allowedScopes: ['x_acme_app'] });
  const refused = evaluateToolPolicy(cfg, 'sync_push', { scope: 'x_other' }, false);
  assert.equal(refused.allowed, false);
  assert.match(refused.reason, /Scope x_other is not in the guardrail allowedScopes \(x_acme_app\)/);
  assert.equal(evaluateToolPolicy(cfg, 'sync_push', { scope: ' x_acme_app ' }, false).allowed, true);
  // A read naming another scope is not a write and passes.
  assert.equal(evaluateToolPolicy(cfg, 'sn_query_records', { scope: 'x_other' }, false).allowed, true);
});

test('ER-06 policy: sync_cicd_run by appSysId alone is refused while allowedScopes is set', () => {
  const cfg = parseGuardrailConfig({ allowedScopes: ['x_acme_app'] });
  const refused = evaluateToolPolicy(cfg, 'sync_cicd_run', { action: 'install', appSysId: 'abc' }, false);
  assert.equal(refused.allowed, false);
  assert.match(refused.reason, /pass scope instead/);
  const open = parseGuardrailConfig({});
  assert.equal(
    evaluateToolPolicy(open, 'sync_cicd_run', { action: 'install', appSysId: 'abc' }, false).allowed,
    true
  );
});

// ---------------------------------------------------------------------------
// Through the real server over stdio
// ---------------------------------------------------------------------------

async function withClient(env, run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'er06-stdio-'));
  const client = new Client({ name: 'er06-test-client', version: '1.0.0' }, { capabilities: {} });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY],
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: root,
      SYNCRONA_WORKSPACE_DIR: root,
      SYNCRONA_AUDIT_STATE_DIR: path.join(root, 'audit-state'),
      SYNCRONA_STORE_KEY: 'er06-stdio-test-key', // gitleaks:allow — throwaway test key
      ...env,
    },
    stderr: 'ignore',
  });
  try {
    await client.connect(transport);
    await run(client);
  } finally {
    await client.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('ER-06 stdio: SYNCRONA_MCP_TOOLSET=core lists only the core tools and refuses a hidden one', async () => {
  await withClient({ SYNCRONA_MCP_TOOLSET: 'core' }, async (client) => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [...CORE_TOOLSET].sort());
    const result = await client.callTool({ name: 'sync_push', arguments: {} });
    assert.equal(result.isError, true);
    const text = result.content.map((item) => item.text).join('\n');
    assert.match(text, /POLICY_VIOLATION/);
    assert.match(text, /not in the core toolset/);
  });
});

test('ER-06 stdio: the default lists every tool', async () => {
  await withClient({}, async (client) => {
    const { tools } = await client.listTools();
    assert.equal(tools.length, MCP_TOOLS.length);
  });
});
