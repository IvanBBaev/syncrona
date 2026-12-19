---
"@syncrona/mcp-server": minor
---

Pin the active guardrails and workspace configuration at server startup. After a detected change, review both files and restart the server to re-enable write and execution tools. Set `SYNCRONA_MCP_GUARDRAILS_FILE` to an absolute path for guardrails stored outside the workspace (ER-60).
