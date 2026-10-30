---
"@syncrona/mcp-server": patch
"@syncrona/sn-transport": minor
"syncrona": patch
---

MCP requests now honour a `Retry-After` header on retryable responses (bounded to 10 s, and not taken at all when it would outlive the call's timeout) and back off with full jitter through the shared `computeRetryDelay`, which gains `baseMs`, `maxMs` and `retryAfterMaxMs` options. The MCP server now runs the installed `syncrona` CLI with `node <bin>` after checking that its major.minor matches the server, and its fallback is `npx --no-install syncrona`, so it never downloads an unpinned CLI. `syncrona mcp` prefers an installed `@syncrona/mcp-server` over a workspace build, takes the workspace build only when its package is `@syncrona/mcp-server`, and prints the resolved entry point before writing client configs (ER-16).
