---
"@syncrona/mcp-server": minor
---

Safe-by-default MCP surface. **Behaviour change:** the startup pull of every `x_*` scope is now off by default and needs `SYNCRONA_MCP_AUTO_PULL_ALL_SCOPES=1`; `SYNCRONA_MCP_AUTO_PULL_SCOPES` limits it to listed scopes, and it never runs against production or under an unreadable guardrail config. New guardrail fields: `instanceRole: "production"` refuses every call that would change the instance unless `allowProductionWrites: true`, and `allowedScopes` refuses writes to other scopes, fails `sync_preflight_check` for a session scope outside the list and limits the startup pull. New exposure switches: `SYNCRONA_MCP_TOOLSET=core|full` (a read-and-analysis `core` toolset; `full` stays the 1.x default), `SYNCRONA_MCP_MODE=readonly` and the `SYNCRONA_MCP_TOOLS` allowlist hide tools from `tools/list` and refuse them by name with `POLICY_VIOLATION` (ER-06).
