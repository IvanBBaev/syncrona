---
"@syncrona/mcp-server": minor
---

Out-of-band human approval for destructive and exec tools. `confirmDestructive` is set by the model and is now treated as advisory: when the MCP client supports elicitation, every destructive or code-execution call that is about to run asks the user to approve it, and a decline, cancel, error or timeout refuses the call (`APPROVAL_DECLINED` / `APPROVAL_UNAVAILABLE`). `SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL=1` refuses those calls on clients without elicitation (`APPROVAL_REQUIRED`). **Behaviour change:** `sn_execute_background_script` and the `apply: true` mode of `sn_autonomous_remediation_workflow` and `sync_unified_change_workflow` are disabled by default and need `SYNCRONA_MCP_ENABLE_EXEC=1` or the new guardrail `allowExecTools` (top level or per environment) (`EXEC_NOT_ENABLED`) (ER-01).
