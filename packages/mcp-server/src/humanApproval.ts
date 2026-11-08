// SPDX-License-Identifier: GPL-3.0-or-later
// ER-01 (SEC R-01, MCP R-05): out-of-band human approval for destructive and exec
// tools. `confirmDestructive` is an argument the model fills in itself, so on its
// own it is advisory — it proves the model meant to mutate, not that a person
// agreed. This module adds the two gates the model cannot satisfy:
//   * exec-class tools (arbitrary code on the instance) need an operator opt-in
//     (`SYNCRONA_MCP_ENABLE_EXEC=1` or the guardrail `allowExecTools`);
//   * every call that is about to run past the confirmDestructive gate asks the
//     human through MCP elicitation when the client supports it, and a declined,
//     cancelled or failed elicitation refuses the call.
// It is pure apart from the injected elicitation port, so the decision table is
// unit-testable without a live MCP session.
import { createHash } from "node:crypto";
import type { GuardrailConfig } from "./policyConfig";
import { getEffectiveAllowExecTools, getEffectiveRequireHumanApproval } from "./policyConfig";
import {
  isEffectiveDryRun,
  isMutatingTool,
  isReadOnlyMutatingCall,
  requiresExecOptIn,
} from "./safetyPolicy";

/**
 * - `exec`        runs arbitrary code on the instance; needs the exec opt-in.
 * - `host-exec`   runs arbitrary code on the MCP host; its opt-in is
 *                 `allowFullNodeAccess`, which the handler enforces.
 * - `destructive` any other mutation past the confirmDestructive gate.
 */
export type ApprovalClass = "exec" | "host-exec" | "destructive";

export const EXEC_OPT_IN_ENV = "SYNCRONA_MCP_ENABLE_EXEC";
export const REQUIRE_HUMAN_APPROVAL_ENV = "SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL";
export const APPROVAL_TIMEOUT_MS = 5 * 60 * 1000;

// Tools that execute caller-supplied script on the instance whenever they apply.
// ER-55 (SEC2-04): sync_fluent_build runs the project's adapter and build-time code
// in-process with the server's environment, so it takes the exec opt-in as well.
const INSTANCE_EXEC_TOOLS = new Set(["sn_execute_background_script", "sync_fluent_build"]);
// Tools that execute on the instance only in apply mode.
const INSTANCE_EXEC_APPLY_TOOLS = new Set([
  "sn_autonomous_remediation_workflow",
  "sync_unified_change_workflow",
]);

// ER-55 (SEC2-04): tools that change the session or the workspace without a
// confirmDestructive argument. They are classified by name, so the approval prompt
// does not depend on an argument the model may simply leave out.
const TOOL_KEYED_DESTRUCTIVE_TOOLS = new Set([
  "sync_set_scope",
  "sync_set_update_set",
  "sync_prepare_session",
  "sync_refresh",
]);
// Tools classified by name whatever confirmDestructive says.
const TOOL_KEYED_EXEC_TOOLS = new Set(["sync_fluent_build"]);

// ER-55 (SEC2-03): the push flags that widen what a push may do; the approval
// prompt names each one that is set.
const PUSH_RISK_FLAGS = ["--prune", "--force", "--allow-mass-delete", "--allow-default-update-set"];
const PAYLOAD_KEYS = ["script", "code", "remoteScript"];

const SUMMARY_KEYS = [
  "table",
  "sysId",
  "sys_id",
  "name",
  "scope",
  "command",
  "args",
  "action",
  "task",
  "files",
];
const SUMMARY_MAX_CHARS = 400;
const SCRIPT_PREVIEW_CHARS = 200;

function readCommand(args: Record<string, unknown>): { command: string; commandArgs: string[] } {
  const command = typeof args.command === "string" ? args.command.trim() : "";
  const commandArgs = Array.isArray(args.args)
    ? args.args.filter((item): item is string => typeof item === "string")
    : [];
  return { command, commandArgs };
}

/**
 * The approval class of a call that is about to run, or null when the call needs
 * no out-of-band approval: a dry run the tool honours, a read-only call of a
 * mutating tool, a call without confirmDestructive=true (the handler refuses it
 * anyway) or a non-mutating tool.
 */
export function classifyApproval(
  toolName: string,
  args: Record<string, unknown>
): ApprovalClass | null {
  if (isEffectiveDryRun(toolName, args)) {
    return null;
  }
  if (TOOL_KEYED_EXEC_TOOLS.has(toolName)) {
    return "exec";
  }
  if (TOOL_KEYED_DESTRUCTIVE_TOOLS.has(toolName)) {
    return "destructive";
  }
  if (args.confirmDestructive !== true) {
    return null;
  }
  if (toolName === "run_node_code") {
    return "host-exec";
  }
  if (toolName === "run_workspace_command") {
    const { command, commandArgs } = readCommand(args);
    if (command && requiresExecOptIn(command, commandArgs)) {
      return "host-exec";
    }
  }
  if (!isMutatingTool(toolName, args) || isReadOnlyMutatingCall(toolName, args)) {
    return null;
  }
  if (INSTANCE_EXEC_TOOLS.has(toolName)) {
    return "exec";
  }
  if (INSTANCE_EXEC_APPLY_TOOLS.has(toolName) && args.apply === true) {
    return "exec";
  }
  return "destructive";
}

function isTruthyEnv(value: string | undefined): boolean {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

/** Whether the operator enabled instance-exec tools (env switch or guardrail policy). */
export function isExecOptInEnabled(
  config: GuardrailConfig,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  // An untrusted config never grants exec, even with the env switch set — the
  // policy check refuses every tool in that state already; this keeps the two aligned.
  if (config.invalid === true) {
    return false;
  }
  return isTruthyEnv(env[EXEC_OPT_IN_ENV]) || getEffectiveAllowExecTools(config);
}

/**
 * ER-55 (SEC2-03): sha256 digest and UTF-8 byte length of a payload. The prompt
 * shows only a preview of a long script, so the digest lets the user (and the
 * audit trail) tie the approval to the exact bytes that ran.
 */
export function describePayload(value: string): { sha256: string; bytes: number } {
  return {
    sha256: createHash("sha256").update(value, "utf8").digest("hex"),
    bytes: Buffer.byteLength(value, "utf8"),
  };
}

/** ER-55 (SEC2-03): the widening push flags a run_workspace_command push carries. */
function pushRiskFlags(args: Record<string, unknown>): string[] {
  const { commandArgs } = readCommand(args);
  const lowered = commandArgs.map((token) => token.trim().toLowerCase());
  if (!lowered.includes("push")) {
    return [];
  }
  return PUSH_RISK_FLAGS.filter((flag) =>
    lowered.some((token) => token === flag || token.startsWith(`${flag}=`))
  );
}

/**
 * ER-55 (MCP-03): whether a call that needs approval must be refused when the
 * client cannot ask the user. The env switch forces it on; otherwise the guardrail
 * requireHumanApproval decides, and it defaults to on for a production instance.
 */
export function isHumanApprovalRequired(
  config: GuardrailConfig,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (isTruthyEnv(env[REQUIRE_HUMAN_APPROVAL_ENV])) {
    return true;
  }
  return getEffectiveRequireHumanApproval(config);
}

/** Short, human-readable summary of what the call will do, for the approval prompt. */
export function summarizeCall(toolName: string, args: Record<string, unknown>): string {
  const parts: string[] = [];
  // Flags first, so clipping the summary can never hide them.
  const flags = pushRiskFlags(args);
  if (flags.length > 0) {
    parts.push(`WARNING push flags: ${flags.join(" ")}`);
  }
  for (const key of SUMMARY_KEYS) {
    const value = args[key];
    if (value === undefined || value === null || value === "") {
      continue;
    }
    parts.push(`${key}=${typeof value === "string" ? value : JSON.stringify(value)}`);
  }
  const payloads: string[] = [];
  for (const key of PAYLOAD_KEYS) {
    const value = args[key];
    if (typeof value === "string" && value.trim()) {
      const { sha256, bytes } = describePayload(value);
      const preview = value.trim().slice(0, SCRIPT_PREVIEW_CHARS);
      const suffix = value.trim().length > SCRIPT_PREVIEW_CHARS ? "…" : "";
      // The digest stays outside the clipped summary: it is the part that proves
      // which payload was approved.
      payloads.push(`${key} sha256=${sha256} (${bytes} bytes)`);
      parts.push(`${key}: ${preview}${suffix}`);
    }
  }
  const summary = parts.join("; ");
  const clipped =
    summary.length > SUMMARY_MAX_CHARS ? `${summary.slice(0, SUMMARY_MAX_CHARS)}…` : summary;
  const head = clipped ? `${toolName} — ${clipped}` : toolName;
  return payloads.length > 0 ? `${head} [${payloads.join("; ")}]` : head;
}

export type ElicitationOutcome = {
  action: "accept" | "decline" | "cancel";
  content?: Record<string, unknown>;
};

/** The slice of the MCP server the gate needs; index.ts binds it to the live session. */
export type ApprovalPort = {
  supportsElicitation(): boolean;
  elicit(message: string, timeoutMs: number): Promise<ElicitationOutcome>;
};

export type ApprovalDecision =
  | {
      allowed: true;
      approval: "not-required" | "human-approved" | "client-unsupported";
      approvalClass: ApprovalClass | null;
    }
  | {
      allowed: false;
      code: "EXEC_NOT_ENABLED" | "APPROVAL_DECLINED" | "APPROVAL_UNAVAILABLE" | "APPROVAL_REQUIRED";
      reason: string;
      approvalClass: ApprovalClass;
    };

/** The requested schema of the approval prompt: a single required boolean. */
export const APPROVAL_REQUEST_SCHEMA = {
  type: "object" as const,
  properties: {
    approve: {
      type: "boolean" as const,
      title: "Approve",
      description: "Allow this call to run.",
    },
  },
  required: ["approve"],
};

export async function evaluateHumanApproval(input: {
  toolName: string;
  args: Record<string, unknown>;
  config: GuardrailConfig;
  port: ApprovalPort;
  env?: NodeJS.ProcessEnv;
}): Promise<ApprovalDecision> {
  const { toolName, args, config, port } = input;
  const env = input.env ?? process.env;
  const approvalClass = classifyApproval(toolName, args);
  if (approvalClass === null) {
    return { allowed: true, approval: "not-required", approvalClass };
  }

  if (approvalClass === "exec" && !isExecOptInEnabled(config, env)) {
    return {
      allowed: false,
      code: "EXEC_NOT_ENABLED",
      approvalClass,
      reason:
        `${toolName} executes script on the ServiceNow instance and is disabled by default. ` +
        `The operator enables it with ${EXEC_OPT_IN_ENV}=1 in the MCP server environment or ` +
        `allowExecTools: true in the guardrail configuration; confirmDestructive alone cannot.`,
    };
  }

  if (!port.supportsElicitation()) {
    if (isHumanApprovalRequired(config, env)) {
      return {
        allowed: false,
        code: "APPROVAL_REQUIRED",
        approvalClass,
        reason:
          `${toolName} needs human approval, which is required here (${REQUIRE_HUMAN_APPROVAL_ENV}, ` +
          'the guardrail requireHumanApproval, or instanceRole "production"), but this MCP client ' +
          "does not support elicitation. Use a client that supports elicitation, or set " +
          "requireHumanApproval: false in the guardrail configuration.",
      };
    }
    return { allowed: true, approval: "client-unsupported", approvalClass };
  }

  const label = approvalClass === "destructive" ? "a destructive change" : "code execution";
  const message = `Approve ${label}? ${summarizeCall(toolName, args)}`;
  let outcome: ElicitationOutcome;
  try {
    outcome = await port.elicit(message, APPROVAL_TIMEOUT_MS);
  } catch (error) {
    // Fail closed: an elicitation that errored or timed out is not an approval.
    return {
      allowed: false,
      code: "APPROVAL_UNAVAILABLE",
      approvalClass,
      reason: `${toolName} was not run: the approval request failed (${
        error instanceof Error ? error.message : String(error)
      }).`,
    };
  }

  if (outcome.action === "accept" && outcome.content?.approve === true) {
    return { allowed: true, approval: "human-approved", approvalClass };
  }
  const how =
    outcome.action === "accept" ? "not approved" : outcome.action === "decline" ? "declined" : "cancelled";
  return {
    allowed: false,
    code: "APPROVAL_DECLINED",
    approvalClass,
    reason: `${toolName} was not run: the approval request was ${how} by the user.`,
  };
}
