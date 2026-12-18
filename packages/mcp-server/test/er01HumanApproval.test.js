// SPDX-License-Identifier: GPL-3.0-or-later
// ER-01 (SEC R-01, MCP R-05): confirmDestructive is model-set and therefore advisory.
// Exec-class tools need an operator opt-in, and every call that is about to run past
// the confirmDestructive gate asks the human through elicitation when the client
// supports it; a declined, cancelled or failed elicitation refuses the call.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  APPROVAL_REQUEST_SCHEMA,
  APPROVAL_TIMEOUT_MS,
  EXEC_OPT_IN_ENV,
  classifyApproval,
  evaluateHumanApproval,
  isExecOptInEnabled,
  summarizeCall,
} = require('../dist/humanApproval.js');
const {
  cloneDefaultGuardrailConfig,
  createInvalidGuardrailConfig,
  getEffectiveAllowExecTools,
  parseGuardrailConfig,
} = require('../dist/policyConfig.js');

function port({ supports = true, outcome = { action: 'accept', content: { approve: true } }, error } = {}) {
  const calls = [];
  return {
    calls,
    supportsElicitation: () => supports,
    elicit: async (message, timeoutMs) => {
      calls.push({ message, timeoutMs });
      if (error) {
        throw error;
      }
      return outcome;
    },
  };
}

const execEnv = { [EXEC_OPT_IN_ENV]: '1' };
const bgScript = { script: 'gs.info("hi")', confirmDestructive: true };

test('classifyApproval: no confirmDestructive, dry runs and read-only calls need no approval', () => {
  assert.equal(classifyApproval('sn_execute_background_script', { script: 'x' }), null);
  assert.equal(
    classifyApproval('sn_execute_background_script', { ...bgScript, dryRun: true }),
    null
  );
  assert.equal(
    classifyApproval('sync_unified_change_workflow', { task: 't', confirmDestructive: true }),
    null
  );
  assert.equal(
    classifyApproval('sync_cicd_run', { progressId: 'p', confirmDestructive: true }),
    null
  );
  assert.equal(classifyApproval('sn_query_table', { confirmDestructive: true }), null);
  assert.equal(
    classifyApproval('run_node_code', { code: '1', confirmDestructive: true, dryRun: true }),
    null
  );
});

test('classifyApproval: instance exec, host exec and destructive classes', () => {
  assert.equal(classifyApproval('sn_execute_background_script', bgScript), 'exec');
  assert.equal(
    classifyApproval('sn_autonomous_remediation_workflow', {
      script: 'x',
      apply: true,
      confirmDestructive: true,
    }),
    'exec'
  );
  assert.equal(
    classifyApproval('sync_unified_change_workflow', {
      task: 't',
      apply: true,
      confirmDestructive: true,
    }),
    'exec'
  );
  assert.equal(
    classifyApproval('sn_autonomous_remediation_workflow', { script: 'x', confirmDestructive: true }),
    'destructive'
  );
  assert.equal(classifyApproval('run_node_code', { code: '1', confirmDestructive: true }), 'host-exec');
  assert.equal(
    classifyApproval('run_workspace_command', {
      command: 'node',
      args: ['-e', '1'],
      confirmDestructive: true,
    }),
    'host-exec'
  );
  assert.equal(
    classifyApproval('run_workspace_command', {
      command: 'npx',
      args: ['syncrona', 'push'],
      confirmDestructive: true,
    }),
    'destructive'
  );
  assert.equal(
    classifyApproval('run_workspace_command', { command: 'ls', args: [], confirmDestructive: true }),
    null
  );
  assert.equal(
    classifyApproval('run_workspace_command', { args: ['x'], confirmDestructive: true }),
    null
  );
  assert.equal(classifyApproval('sync_push', { confirmDestructive: true }), 'destructive');
  assert.equal(
    classifyApproval('sn_create_record', { table: 'incident', confirmDestructive: true }),
    'destructive'
  );
});

test('exec opt-in: env switch or guardrail allowExecTools, never under an untrusted config', () => {
  const config = cloneDefaultGuardrailConfig();
  assert.equal(isExecOptInEnabled(config, {}), false);
  assert.equal(isExecOptInEnabled(config, { [EXEC_OPT_IN_ENV]: 'true' }), true);
  assert.equal(isExecOptInEnabled(config, { [EXEC_OPT_IN_ENV]: 'yes' }), true);
  assert.equal(isExecOptInEnabled(config, { [EXEC_OPT_IN_ENV]: '0' }), false);
  assert.equal(isExecOptInEnabled(parseGuardrailConfig({ allowExecTools: true }), {}), true);
  assert.equal(isExecOptInEnabled(createInvalidGuardrailConfig('bad'), execEnv), false);
});

test('getEffectiveAllowExecTools: an environment that states it wins, a silent one inherits', () => {
  const inherit = parseGuardrailConfig({
    allowExecTools: true,
    policy: { activeEnvironment: 'dev', environments: { dev: {} } },
  });
  assert.equal(getEffectiveAllowExecTools(inherit), true);
  const override = parseGuardrailConfig({
    allowExecTools: true,
    policy: { activeEnvironment: 'prod', environments: { prod: { allowExecTools: false } } },
  });
  assert.equal(getEffectiveAllowExecTools(override), false);
  const envOnly = parseGuardrailConfig({
    policy: { activeEnvironment: 'dev', environments: { dev: { allowExecTools: true } } },
  });
  assert.equal(getEffectiveAllowExecTools(envOnly), true);
  const unknownEnv = parseGuardrailConfig({
    allowExecTools: true,
    policy: { activeEnvironment: 'ghost', environments: { dev: {} } },
  });
  assert.equal(getEffectiveAllowExecTools(unknownEnv), false);
  assert.equal(getEffectiveAllowExecTools(createInvalidGuardrailConfig('bad')), false);
  assert.equal(parseGuardrailConfig({}).allowExecTools, false);
});

test('evaluateHumanApproval: a call that needs no approval never elicits', async () => {
  const p = port();
  const decision = await evaluateHumanApproval({
    toolName: 'sn_query_table',
    args: {},
    config: cloneDefaultGuardrailConfig(),
    port: p,
    env: {},
  });
  assert.deepEqual(decision, { allowed: true, approval: 'not-required', approvalClass: null });
  assert.equal(p.calls.length, 0);
});

test('evaluateHumanApproval: exec without the opt-in refuses and names the switch', async () => {
  const p = port();
  const decision = await evaluateHumanApproval({
    toolName: 'sn_execute_background_script',
    args: bgScript,
    config: cloneDefaultGuardrailConfig(),
    port: p,
    env: {},
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.code, 'EXEC_NOT_ENABLED');
  assert.match(decision.reason, /SYNCRONA_MCP_ENABLE_EXEC=1/);
  assert.match(decision.reason, /allowExecTools/);
  assert.equal(p.calls.length, 0, 'a forbidden call is not put to the human');
});

test('evaluateHumanApproval: an accepted approval lets the call run', async () => {
  const p = port();
  const decision = await evaluateHumanApproval({
    toolName: 'sn_execute_background_script',
    args: bgScript,
    config: cloneDefaultGuardrailConfig(),
    port: p,
    env: execEnv,
  });
  assert.deepEqual(decision, { allowed: true, approval: 'human-approved', approvalClass: 'exec' });
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].timeoutMs, APPROVAL_TIMEOUT_MS);
  assert.match(p.calls[0].message, /^Approve code execution\? sn_execute_background_script/);
  assert.match(p.calls[0].message, /gs\.info/);
});

test('evaluateHumanApproval: decline, cancel and accept-without-approve refuse', async () => {
  const cases = [
    [{ action: 'decline' }, /declined/],
    [{ action: 'cancel' }, /cancelled/],
    [{ action: 'accept', content: { approve: false } }, /not approved/],
    [{ action: 'accept' }, /not approved/],
  ];
  for (const [outcome, pattern] of cases) {
    const decision = await evaluateHumanApproval({
      toolName: 'sync_push',
      args: { confirmDestructive: true },
      config: cloneDefaultGuardrailConfig(),
      port: port({ outcome }),
      env: {},
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'APPROVAL_DECLINED');
    assert.equal(decision.approvalClass, 'destructive');
    assert.match(decision.reason, pattern);
  }
});

test('evaluateHumanApproval: a failed elicitation fails closed', async () => {
  for (const error of [new Error('timed out'), 'boom']) {
    const decision = await evaluateHumanApproval({
      toolName: 'sync_push',
      args: { confirmDestructive: true },
      config: cloneDefaultGuardrailConfig(),
      port: port({ error }),
      env: {},
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'APPROVAL_UNAVAILABLE');
    assert.match(decision.reason, error instanceof Error ? /timed out/ : /boom/);
  }
});

test('evaluateHumanApproval: confirmDestructive alone never authorizes a client without elicitation', async () => {
  const p = port({ supports: false });
  const decision = await evaluateHumanApproval({
    toolName: 'sync_push',
    args: { confirmDestructive: true },
    config: cloneDefaultGuardrailConfig(),
    port: p,
    env: {},
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.code, 'APPROVAL_REQUIRED');
  assert.equal(decision.approvalClass, 'destructive');
  assert.equal(p.calls.length, 0);
});

test('evaluateHumanApproval: exec opt-in cannot replace human approval', async () => {
  const decision = await evaluateHumanApproval({
    toolName: 'sn_execute_background_script',
    args: bgScript,
    config: { ...cloneDefaultGuardrailConfig(), requireHumanApproval: false },
    port: port({ supports: false }),
    env: { [EXEC_OPT_IN_ENV]: '1', SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL: '0' },
  });
  assert.equal(decision.code, 'APPROVAL_REQUIRED');
});

test('evaluateHumanApproval: the strict switch refuses when the client cannot elicit', async () => {
  const decision = await evaluateHumanApproval({
    toolName: 'sync_push',
    args: { confirmDestructive: true },
    config: cloneDefaultGuardrailConfig(),
    port: port({ supports: false }),
    env: { SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL: '1' },
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.code, 'APPROVAL_REQUIRED');
  assert.match(decision.reason, /does not support elicitation/);
});

test('evaluateHumanApproval: defaults to process.env when no env is passed', async () => {
  const saved = process.env[EXEC_OPT_IN_ENV];
  delete process.env[EXEC_OPT_IN_ENV];
  try {
    const decision = await evaluateHumanApproval({
      toolName: 'sn_execute_background_script',
      args: bgScript,
      config: cloneDefaultGuardrailConfig(),
      port: port(),
    });
    assert.equal(decision.code, 'EXEC_NOT_ENABLED');
    assert.equal(isExecOptInEnabled(cloneDefaultGuardrailConfig()), false);
  } finally {
    if (saved !== undefined) {
      process.env[EXEC_OPT_IN_ENV] = saved;
    }
  }
});

test('summarizeCall: names the target, previews scripts and clips long summaries', () => {
  assert.equal(summarizeCall('sync_push', {}), 'sync_push');
  assert.equal(
    summarizeCall('sn_create_record', { table: 'incident', sysId: '', args: ['a'], name: null }),
    'sn_create_record — table=incident; args=["a"]'
  );
  const long = 'x'.repeat(250);
  const summary = summarizeCall('sn_execute_background_script', { script: long, code: '  ' });
  assert.match(summary, /script: x{200}… \[script sha256=[0-9a-f]{64} \(250 bytes\)\]$/);
  const short = summarizeCall('run_node_code', { code: 'console.log(1)' });
  assert.match(short, /^run_node_code — code: console\.log\(1\) \[code sha256=[0-9a-f]{64} \(14 bytes\)\]$/);
  const clipped = summarizeCall('sync_push', { task: 'y'.repeat(600) });
  assert.ok(clipped.endsWith('…'));
  assert.ok(clipped.length < 450);
});

test('APPROVAL_REQUEST_SCHEMA is a single required boolean', () => {
  assert.deepEqual(APPROVAL_REQUEST_SCHEMA.required, ['approve']);
  assert.equal(APPROVAL_REQUEST_SCHEMA.properties.approve.type, 'boolean');
});
