---
"@syncrona/mcp-server": patch
---

The MCP server now requires `undici` 6.29.1 or later, which fixes five advisories in 6.29.0 (TLS certificate validation bypass through dropped `tls` options in `Agent`, and four denial-of-service issues) on the dispatcher path used for mutual TLS, custom CA and proxy connections (ER-52).
