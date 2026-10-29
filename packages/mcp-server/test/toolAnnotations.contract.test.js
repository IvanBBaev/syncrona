// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');

const { MCP_TOOLS } = require('../dist/toolSchemas.js');
const { isMutatingTool, toolImplementsDryRun } = require('../dist/safetyPolicy.js');

// ER-04: clients may run a `readOnlyHint: true` tool without asking the user, so the
// hints are a safety contract. These checks tie them to the facts the server already
// knows about each tool: its policy classification and the inputs it declares.
const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];
const WRITE_INPUTS = ['confirmDestructive', 'dryRun', 'writeFiles', 'apply'];

function inputs(tool) {
  return Object.keys(tool.inputSchema?.properties ?? {});
}

test('every tool carries all four boolean annotation hints', () => {
  for (const tool of MCP_TOOLS) {
    assert.ok(tool.annotations, `${tool.name} has no annotations`);
    for (const hint of HINTS) {
      assert.equal(typeof tool.annotations[hint], 'boolean', `${tool.name}.${hint}`);
    }
  }
});

test('no tool that can change anything is marked read-only', () => {
  for (const tool of MCP_TOOLS) {
    const writes =
      isMutatingTool(tool.name) ||
      toolImplementsDryRun(tool.name) ||
      inputs(tool).some((key) => WRITE_INPUTS.includes(key));
    if (writes) {
      assert.equal(tool.annotations.readOnlyHint, false, `${tool.name} can write but is marked read-only`);
    }
  }
});

test('every tool gated by confirmDestructive is marked destructive', () => {
  for (const tool of MCP_TOOLS) {
    if (inputs(tool).includes('confirmDestructive')) {
      assert.equal(tool.annotations.destructiveHint, true, `${tool.name} confirms but is not destructive`);
    }
  }
});

test('read-only tools are neither destructive nor non-idempotent', () => {
  for (const tool of MCP_TOOLS.filter((t) => t.annotations.readOnlyHint)) {
    assert.equal(tool.annotations.destructiveHint, false, tool.name);
    assert.equal(tool.annotations.idempotentHint, true, tool.name);
  }
});

test('exec-class tools are destructive, non-idempotent and open-world', () => {
  const byName = new Map(MCP_TOOLS.map((t) => [t.name, t]));
  for (const name of ['sn_execute_background_script', 'run_node_code', 'run_workspace_command', 'sync_push']) {
    assert.deepEqual(byName.get(name).annotations, {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    }, name);
  }
});
