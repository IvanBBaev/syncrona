---
"syncrona": minor
"@syncrona/mcp-server": minor
---

Node.js 24 is supported and verified in CI next to Node 22. The MCP server sends every request that carries an undici dispatcher (mutual TLS, custom CA, `HTTP(S)_PROXY`) through the `fetch` of the undici package that built the dispatcher instead of Node's bundled `fetch`, whose dispatcher API differs between Node majors (Node 26 already rejects the undici 6 Agent). **Engines change:** every package now declares one floor, `node >= 22.18.0` (it was 22.0, and 22.12 for the CLI); the `@babel/*` 8.x packages under the babel plugins already required it. `syncrona check-env` checks the same floor (ER-20).
