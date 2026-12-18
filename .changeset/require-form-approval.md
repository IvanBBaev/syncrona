---
"@syncrona/mcp-server": minor
---

Destructive and execution calls now require explicit approval through MCP form elicitation in all environments. Clients without that capability receive APPROVAL_REQUIRED. Legacy approval settings cannot opt out. Read-only calls and effective dry runs remain available.
