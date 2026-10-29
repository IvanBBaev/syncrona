---
"@syncrona/mcp-server": minor
---

Every MCP tool now declares `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), so clients can prompt before tools that write, delete or execute and run read-only tools without friction. A contract test ties the hints to the safety policy: no tool that can change anything is marked read-only, and every tool gated by `confirmDestructive` is marked destructive.
