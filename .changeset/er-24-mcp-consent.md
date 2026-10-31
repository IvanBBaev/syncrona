---
"syncrona": minor
---

`init` now asks before it edits MCP client configs (default yes) and lists the files first; without a terminal or with `--ci` it changes nothing unless `--mcp-clients` names the clients, and `--no-mcp` skips the step. `init` and `mcp` write only the project configs (`.vscode/mcp.json` and the new Claude Code `.mcp.json`) by default; the global Claude Desktop and Cursor configs need `--mcp-clients`. A replaced config is backed up to `<file>.bak`, an up-to-date one is left alone, and entries start the server with the running Node's absolute path instead of `node`. The MCP quickstart now starts from the npm packages (ER-24).
