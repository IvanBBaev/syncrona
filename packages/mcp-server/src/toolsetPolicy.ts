// SPDX-License-Identifier: GPL-3.0-or-later
// ER-06 (SNA R07, MCP R-12, PM R-08): which tools the server exposes. Three operator
// switches narrow the surface, and a tool must pass all of them:
//   * SYNCRONA_MCP_TOOLSET=core|full — `core` is the safe profile of read and
//     analysis tools below; `full` (the 1.x default) is every tool.
//   * SYNCRONA_MCP_MODE=readonly — drops every tool whose annotation is not
//     read-only, whichever toolset is active.
//   * SYNCRONA_MCP_TOOLS=<name,name> — an explicit allowlist on top of the two.
// A hidden tool is left out of tools/list and refused at call time, so a client that
// calls it by name anyway gets POLICY_VIOLATION instead of a run. Values that cannot
// be read fail closed: an unknown toolset means `core`, an unknown mode means
// `readonly`, and an allowlist naming no known tool exposes nothing.
import { getToolAnnotations } from "./toolAnnotations";

export const TOOLSET_ENV = "SYNCRONA_MCP_TOOLSET";
export const MODE_ENV = "SYNCRONA_MCP_MODE";
export const TOOLS_ALLOWLIST_ENV = "SYNCRONA_MCP_TOOLS";

export type Toolset = "core" | "full";

// The safe profile: session/context reads, record and metadata reads, script search
// and the read-only analysis that reviews a change before it is pushed. Every entry
// carries a read-only annotation (a contract test enforces it).
export const CORE_TOOLSET: readonly string[] = Object.freeze([
  "sync_status",
  "sync_get_session_context",
  "sync_list_scopes",
  "sync_list_update_sets",
  "sync_preflight_check",
  "sync_check_instance_capabilities",
  "sync_health_check",
  "sn_query_records",
  "sn_list_metadata_records",
  "sn_get_metadata_record",
  "sn_search_scripts",
  "sn_get_record_history",
  "sync_diff_instance_vs_local",
  "sync_validate_before_push",
  "sn_analyze_script_full",
]);

const CORE_SET = new Set(CORE_TOOLSET);

export type ToolExposure = {
  toolset: Toolset;
  readonly: boolean;
  // null when SYNCRONA_MCP_TOOLS is unset (no allowlist).
  allowlist: string[] | null;
  warnings: string[];
};

function readEnv(env: NodeJS.ProcessEnv, name: string): string {
  return (env[name] ?? "").trim();
}

/** Read the three exposure switches; malformed values fail closed and are reported in `warnings`. */
export function resolveToolExposure(
  env: NodeJS.ProcessEnv = process.env,
  knownTools?: readonly string[]
): ToolExposure {
  const warnings: string[] = [];

  const toolsetRaw = readEnv(env, TOOLSET_ENV).toLowerCase();
  let toolset: Toolset = "full";
  if (toolsetRaw === "core") {
    toolset = "core";
  } else if (toolsetRaw !== "" && toolsetRaw !== "full") {
    toolset = "core";
    warnings.push(`${TOOLSET_ENV}="${toolsetRaw}" is not core or full; using core.`);
  }

  const modeRaw = readEnv(env, MODE_ENV).toLowerCase();
  let readonly = false;
  if (modeRaw === "readonly" || modeRaw === "read-only") {
    readonly = true;
  } else if (modeRaw !== "" && modeRaw !== "readwrite" && modeRaw !== "read-write") {
    readonly = true;
    warnings.push(`${MODE_ENV}="${modeRaw}" is not readonly or readwrite; using readonly.`);
  }

  const allowRaw = readEnv(env, TOOLS_ALLOWLIST_ENV);
  let allowlist: string[] | null = null;
  if (allowRaw !== "") {
    allowlist = [
      ...new Set(
        allowRaw
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name.length > 0)
      ),
    ];
    if (knownTools) {
      const known = new Set(knownTools);
      const unknown = allowlist.filter((name) => !known.has(name));
      if (unknown.length > 0) {
        warnings.push(`${TOOLS_ALLOWLIST_ENV} names unknown tools: ${unknown.join(", ")}.`);
      }
    }
  }

  return { toolset, readonly, allowlist, warnings };
}

function isReadOnlyTool(toolName: string): boolean {
  return getToolAnnotations(toolName)?.readOnlyHint === true;
}

/** Why `toolName` is hidden under `exposure`, or null when it is exposed. */
export function hiddenToolReason(toolName: string, exposure: ToolExposure): string | null {
  if (exposure.toolset === "core" && !CORE_SET.has(toolName)) {
    return `Tool ${toolName} is not in the core toolset (${TOOLSET_ENV}=core).`;
  }
  if (exposure.readonly && !isReadOnlyTool(toolName)) {
    return `Tool ${toolName} is not read-only and the server runs with ${MODE_ENV}=readonly.`;
  }
  if (exposure.allowlist && !exposure.allowlist.includes(toolName)) {
    return `Tool ${toolName} is not in the ${TOOLS_ALLOWLIST_ENV} allowlist.`;
  }
  return null;
}

export function isToolExposed(toolName: string, exposure: ToolExposure): boolean {
  return hiddenToolReason(toolName, exposure) === null;
}

/** The tools/list payload under `exposure`, in declaration order. */
export function filterExposedTools<T extends Record<string, unknown>>(
  tools: readonly T[],
  exposure: ToolExposure
): T[] {
  return tools.filter((tool) => typeof tool.name === "string" && isToolExposed(tool.name, exposure));
}

/** One-line startup description of the exposed surface. */
export function describeToolExposure(exposure: ToolExposure, exposedCount: number, totalCount: number): string {
  const parts = [`toolset=${exposure.toolset}`, `mode=${exposure.readonly ? "readonly" : "readwrite"}`];
  if (exposure.allowlist) {
    parts.push(`allowlist=${exposure.allowlist.length}`);
  }
  return `Exposing ${exposedCount} of ${totalCount} tools (${parts.join(", ")}).`;
}
