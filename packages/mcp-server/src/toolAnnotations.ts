// SPDX-License-Identifier: GPL-3.0-or-later
// ER-04: MCP tool annotations. Clients use these hints to decide when to ask the user
// before a call (a client that sees `readOnlyHint: true` may run the tool without a
// prompt), so a read-only hint on a tool that writes anything is a safety defect, not a
// cosmetic one. The hints are advisory for the client; the server-side gates
// (confirmDestructive, preflight, guardrails) still apply.
//
// Kept out of toolSchemas.ts on purpose: BASE_MCP_TOOLS is read textually by the
// governance scripts and must stay a flat array of inline object literals.
export type ToolAnnotations = {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
};

// Reads the instance (or Jira); changes nothing.
const READ_REMOTE = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
// Works on local files or in memory only; changes nothing.
const READ_LOCAL = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// Changes the user's session on the instance (current scope / update set); repeatable.
const SESSION_SETTER = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true };
// Writes workspace files from instance data and can overwrite local edits.
const OVERWRITE_LOCAL_FROM_REMOTE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true };
// Builds local artifacts only.
const LOCAL_BUILD = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// Writes, deletes or executes on the instance or the host.
const INSTANCE_WRITE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };
// Reads the instance; can write report/knowledge files when asked (`writeFiles`).
const OPTIONAL_FILE_WRITER = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true };

const GROUPS: Array<[ToolAnnotations, string[]]> = [
  [
    READ_REMOTE,
    [
      "sync_status",
      "sync_get_session_context",
      "sync_list_scopes",
      "sync_list_update_sets",
      "sync_preflight_check",
      "sync_check_instance_capabilities",
      "sn_query_records",
      "sn_list_metadata_records",
      "sn_get_metadata_record",
      "sync_health_check",
      "sync_analyze_scope_relations",
      "sync_list_recent_changes",
      "sn_search_scripts",
      "sn_get_record_history",
      "sync_generate_release_notes",
      "sync_validate_before_push",
      "sync_compare_instances",
      "sync_suggest_tests",
      "sync_diff_instance_vs_local",
      "jira_get_issue",
    ],
  ],
  [
    READ_LOCAL,
    [
      "sn_build_dependency_graph",
      "sn_analyze_impact",
      "sn_diff_dependency_graphs",
      "sync_detect_drift",
      "sync_validate_change_package",
      "sync_build_semantic_index",
      "sync_search_semantic_index",
      "sync_symbol_cross_reference",
      "sn_analyze_script_architecture",
      "sn_analyze_script_security",
      "sn_analyze_script_performance",
      "sn_analyze_script_full",
      "sync_metrics_trend",
      "sync_tool_contract_info",
      "sync_table_api_coverage_matrix",
      "sync_plan_minimal_footprint",
      "sync_ai_next_actions",
      "sync_validate_scope_knowledge",
      "sync_onboarding_bootstrap",
      "sn_render_analysis_markdown",
    ],
  ],
  [SESSION_SETTER, ["sync_set_scope", "sync_set_update_set", "sync_prepare_session"]],
  [OVERWRITE_LOCAL_FROM_REMOTE, ["sync_refresh"]],
  [LOCAL_BUILD, ["sync_build", "sync_fluent_build"]],
  [
    INSTANCE_WRITE,
    [
      "sync_push",
      "run_workspace_command",
      "run_node_code",
      "sn_create_record",
      "sn_execute_background_script",
      "sync_create_script_include",
      "sync_create_script_include_and_sync",
      "sn_update_metadata_record",
      "sn_autonomous_remediation_workflow",
      "sync_unified_change_workflow",
      "sync_run_atf_tests",
      "sync_cicd_run",
    ],
  ],
  [
    OPTIONAL_FILE_WRITER,
    [
      "sync_generate_scope_knowledge",
      "sync_generate_scope_docs",
      "sync_scope_knowledge_auto_update",
      "sync_generate_table_dependency_report",
      "sync_export_update_set",
    ],
  ],
];

const ANNOTATIONS_BY_NAME: Map<string, ToolAnnotations> = new Map(
  GROUPS.flatMap(([hints, names]) => names.map((name) => [name, { ...hints }] as const))
);

export function getToolAnnotations(toolName: string): ToolAnnotations | undefined {
  const hints = ANNOTATIONS_BY_NAME.get(toolName);
  return hints ? { ...hints } : undefined;
}
