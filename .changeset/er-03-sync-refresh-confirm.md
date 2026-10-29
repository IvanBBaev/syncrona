---
"@syncrona/mcp-server": patch
---

`sync_refresh` now requires `confirmDestructive=true`, like `syncrona refresh` reached through `run_workspace_command`. Refresh can overwrite local files, so the dedicated tool is no longer an unconfirmed path; it is also treated as a mutating tool for policy and audit, exempt from instance preflight because it writes only workspace files.
