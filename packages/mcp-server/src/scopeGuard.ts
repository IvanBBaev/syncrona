// SPDX-License-Identifier: GPL-3.0-or-later
// ER-55 (MCP-01, QA2 R-01): binds every instance write to the guardrail
// allowedScopes. The offline check in policyConfig.ts covers the tools that name
// their scope in an argument; this module covers the rest, which name a record
// (`sys_id`) or write into the session's current application, by reading the
// target's scope from the instance before the write. Every mutating tool has an
// entry in SCOPE_BINDING, and a test keeps the table complete.
import { getMetadataConfig, type MetadataType } from "./analysis";
import type { GuardrailConfig } from "./policyConfig";
import { isScopeAllowed } from "./policyConfig";
import { escapeQueryValue } from "./runtimeUtils";
import { isEffectiveDryRun, isReadOnlyMutatingCall } from "./safetyPolicy";
import { getCurrentScope, tableGet } from "./sessionContext";

/**
 * How a mutating tool's target application scope is found.
 * - `argument`      the tool names it in an argument; checked offline in policyConfig.ts.
 * - `record`        the tool names a record by sys_id; its sys_scope is read first.
 * - `session`       the tool writes into the session's current application.
 * - `global-script` the tool runs script in the global scope (gated offline).
 * - `local`         the tool writes only workspace files, never the instance.
 * - `host`          the call runs on the MCP host; the CLI it starts applies its
 *                   own scope checks, and the exec opt-in gates arbitrary code.
 */
export type ScopeBinding = "argument" | "record" | "session" | "global-script" | "local" | "host";

export const SCOPE_BINDING: Readonly<Record<string, ScopeBinding>> = Object.freeze({
  sync_set_scope: "argument",
  sync_run_atf_tests: "argument",
  sync_cicd_run: "argument",
  sn_execute_background_script: "argument",
  // `expectedScope` when given; the session scope otherwise.
  sync_prepare_session: "argument",
  sn_update_metadata_record: "record",
  // `record.sys_scope` when given; the session scope otherwise.
  sn_create_record: "record",
  sync_set_update_set: "session",
  sync_push: "session",
  sync_create_script_include: "session",
  sync_create_script_include_and_sync: "session",
  sn_autonomous_remediation_workflow: "global-script",
  sync_unified_change_workflow: "global-script",
  sync_fluent_build: "local",
  sync_refresh: "local",
  run_workspace_command: "host",
  run_node_code: "host",
});

/** The slice of the instance the online check reads; index.ts binds it to the Table API. */
export type ScopeReader = {
  /** Scope name of the record, or "" when the record does not exist. */
  recordScope(table: string, sysId: string, timeoutMs: number): Promise<string>;
  /** Scope name of a sys_scope record given by sys_id, or "" when unknown. */
  scopeName(scopeSysId: string, timeoutMs: number): Promise<string>;
  /** Scope name of the session's current application. */
  sessionScope(timeoutMs: number): Promise<string>;
};

type Target =
  | { kind: "record"; table: string; sysId: string }
  | { kind: "scope-ref"; ref: string }
  | { kind: "session" };

// sn_update_metadata_record recordType → table, from the same map the handler uses.
export function metadataTableFor(recordType: unknown): string {
  if (typeof recordType !== "string") {
    return "";
  }
  return getMetadataConfig(recordType.trim() as MetadataType)?.table ?? "";
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function resolveTarget(toolName: string, args: Record<string, unknown>): Target | null {
  const binding = SCOPE_BINDING[toolName];
  if (binding === "session") {
    return { kind: "session" };
  }
  if (toolName === "sync_prepare_session") {
    return readString(args.expectedScope) ? null : { kind: "session" };
  }
  if (toolName === "sn_update_metadata_record") {
    return {
      kind: "record",
      table: metadataTableFor(args.recordType),
      sysId: readString(args.sysId),
    };
  }
  if (toolName === "sn_create_record") {
    const record =
      args.record && typeof args.record === "object" && !Array.isArray(args.record)
        ? (args.record as Record<string, unknown>)
        : {};
    const ref = readString(record.sys_scope);
    return ref ? { kind: "scope-ref", ref } : { kind: "session" };
  }
  return null;
}

/** Whether `toolName` needs the online scope read for this call. */
export function needsRecordScopeCheck(
  config: GuardrailConfig,
  toolName: string,
  args: Record<string, unknown>
): boolean {
  if (config.allowedScopes.length === 0) {
    return false;
  }
  if (isEffectiveDryRun(toolName, args) || isReadOnlyMutatingCall(toolName, args)) {
    return false;
  }
  return resolveTarget(toolName, args) !== null;
}

const SYS_ID_PATTERN = /^[0-9a-f]{32}$/i;

/**
 * ER-55 (MCP-01): reads the target's application scope from the instance and
 * refuses the write when it is not on allowedScopes. Fails closed: a record that
 * cannot be found or a read that errors refuses the call.
 */
export async function evaluateRecordScopePolicy(input: {
  config: GuardrailConfig;
  toolName: string;
  args: Record<string, unknown>;
  reader: ScopeReader;
  timeoutMs: number;
}): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  const { config, toolName, args, reader, timeoutMs } = input;
  if (!needsRecordScopeCheck(config, toolName, args)) {
    return { allowed: true };
  }
  const target = resolveTarget(toolName, args) as Target;
  const allowed = config.allowedScopes.join(", ");
  let scope: string;
  let what: string;
  try {
    if (target.kind === "record") {
      if (!target.table || !target.sysId) {
        return {
          allowed: false,
          reason: `Tool ${toolName} does not name a record whose scope can be checked against the guardrail allowedScopes (${allowed}) — refusing.`,
        };
      }
      what = `${target.table}/${target.sysId}`;
      scope = await reader.recordScope(target.table, target.sysId, timeoutMs);
      if (!scope) {
        return {
          allowed: false,
          reason: `Tool ${toolName}: record ${what} was not found, so its scope cannot be checked against the guardrail allowedScopes (${allowed}) — refusing.`,
        };
      }
    } else if (target.kind === "scope-ref") {
      what = `record.sys_scope ${target.ref}`;
      // sys_scope may hold the sys_id or (as a display value) the scope name.
      scope = SYS_ID_PATTERN.test(target.ref)
        ? await reader.scopeName(target.ref, timeoutMs)
        : target.ref;
      if (!scope) {
        return {
          allowed: false,
          reason: `Tool ${toolName}: ${what} names no known application, so it cannot be checked against the guardrail allowedScopes (${allowed}) — refusing.`,
        };
      }
    } else {
      what = "the session's current application";
      scope = await reader.sessionScope(timeoutMs);
    }
  } catch (error) {
    return {
      allowed: false,
      reason: `Tool ${toolName} was not run: reading the target scope for the guardrail allowedScopes check failed (${
        error instanceof Error ? error.message : String(error)
      }).`,
    };
  }
  if (!isScopeAllowed(config, scope)) {
    return {
      allowed: false,
      reason: `Tool ${toolName} would write into scope ${scope || "(unknown)"} (${what}), which is not in the guardrail allowedScopes (${allowed}) — refusing.`,
    };
  }
  return { allowed: true };
}

/** The ScopeReader the server uses: the Table API through the configured instance. */
export const tableApiScopeReader: ScopeReader = {
  async recordScope(table, sysId, timeoutMs) {
    const rows = await tableGet(
      table,
      { query: `sys_id=${escapeQueryValue(sysId)}`, fields: ["sys_id", "sys_scope.scope"], limit: 1 },
      timeoutMs
    );
    if (rows.length === 0) {
      return "";
    }
    const scope = rows[0]["sys_scope.scope"];
    // A record without sys_scope lives in global.
    return typeof scope === "string" && scope.trim() ? scope.trim() : "global";
  },
  async scopeName(scopeSysId, timeoutMs) {
    if (scopeSysId === "global") {
      return "global";
    }
    const rows = await tableGet(
      "sys_scope",
      { query: `sys_id=${escapeQueryValue(scopeSysId)}`, fields: ["scope"], limit: 1 },
      timeoutMs
    );
    const scope = rows[0]?.scope;
    return typeof scope === "string" ? scope.trim() : "";
  },
  async sessionScope(timeoutMs) {
    return (await getCurrentScope(timeoutMs)).scope;
  },
};
