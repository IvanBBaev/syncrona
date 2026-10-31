# MCP Quickstart

Connect an AI assistant (Claude Code, VS Code, Cursor, Claude Desktop) to the
scoped app project you manage with SyncroNow AI. The assistant talks to the
bundled MCP server, which runs the project's `syncrona` CLI and the ServiceNow
REST APIs on your behalf.

## 1. Install

Node.js 22 or newer. Install the CLI and the MCP server next to each other in
the scoped app project (the directory with `sync.config.js`):

```bash
cd my-app
npm i -D syncrona @syncrona/mcp-server
npx syncrona login        # once per instance; credentials go to the encrypted store
```

A global install works the same way: `npm i -g syncrona @syncrona/mcp-server`.
The server requires a `syncrona` CLI with the same major.minor version.

## 2. Configure the clients

`syncrona init` offers this step at the end: on a terminal it lists the files it
would change and asks first (default yes). `--no-mcp` skips the step, and
without a terminal (or with `--ci`) it changes nothing unless you name the
clients with `--mcp-clients`.

For a project that already exists, write the configs directly:

```bash
npx syncrona mcp --no-start                                  # VS Code + Claude Code (project files)
npx syncrona mcp --no-start --mcp-clients cursor             # one named client
npx syncrona mcp --no-start --mcp-clients claude-desktop,cursor
```

| Client | `--mcp-clients` id | File | Scope |
|---|---|---|---|
| VS Code | `vscode` | `.vscode/mcp.json` | this project (default) |
| Claude Code | `claude-code` | `.mcp.json` | this project (default) |
| Claude Desktop | `claude-desktop` | `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), `%APPDATA%\Claude\claude_desktop_config.json` (Windows) | every project; only when named |
| Cursor | `cursor` | `~/.cursor/mcp.json` | every project; only when named |

The global files are written only when you name the client: they are shared by
all your projects, and the entry points at this one. Before a file is replaced,
its previous contents are kept in `<file>.bak`; a file that is already up to
date is left alone. The command also writes `.syncrona-mcp/secrets.json` with
the instance name only. Credentials stay in the credential store.

Then restart the client: reload the VS Code or Cursor window, quit and reopen
Claude Desktop, or start Claude Code in the project folder and approve the
project server.

## 3. Or write the entry by hand

Each entry starts the installed server with the running Node and the project as
its working directory. Use absolute paths. `which node` (or `where node` on
Windows) prints the Node path. GUI clients do not see the PATH your shell gets
from nvm, so a bare `node` may not start.

Claude Code (`.mcp.json`), Cursor and Claude Desktop use `mcpServers`:

```json
{
  "mcpServers": {
    "syncrona": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/my-app/node_modules/@syncrona/mcp-server/dist/index.js"],
      "cwd": "/absolute/path/to/my-app"
    }
  }
}
```

VS Code (`.vscode/mcp.json`) uses `servers` and a `type`:

```json
{
  "servers": {
    "syncrona": {
      "type": "stdio",
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/my-app/node_modules/@syncrona/mcp-server/dist/index.js"],
      "cwd": "/absolute/path/to/my-app"
    }
  }
}
```

To run the server in a terminal instead, use `npx syncrona mcp` (configures, then
starts) or `npx syncrona-mcp-server` (starts only). Prefer the credential store
over env vars. If you must use env vars (`SN_INSTANCE`, `SN_USER`,
`SN_PASSWORD`), set your own values and never commit them. Env auth material,
when present, always wins over the store.

## Tool surface

In 1.x the server exposes every tool by default. Set `SYNCRONA_MCP_TOOLSET=core`
for the read and analysis tools only, and `SYNCRONA_MCP_MODE=readonly` to refuse
writes. See the [MCP server README](../packages/mcp-server/README.md) for the
full list, the guardrails and the approval flow for destructive calls.

## Auto-pull on startup

The MCP server can pull scope metadata for the instance's `x_*` scopes in the
**background, after it has connected** (so it never blocks the MCP handshake),
which primes the AI tools with scope knowledge. It is **off by default**; turn it
on, ideally limited to the scopes you work on:

```bash
export SYNCRONA_MCP_AUTO_PULL_ALL_SCOPES=1   # also accepts true / yes / on
export SYNCRONA_MCP_AUTO_PULL_SCOPES=x_acme_app,x_acme_other   # optional
```

The pull is also limited by the guardrail `allowedScopes` and never runs against
an instance whose guardrail `instanceRole` is `production`. With auto-pull off,
generate scope knowledge on demand with the tool calls below.

## Troubleshooting

- **`Unable to find MCP server entrypoint`**: install `@syncrona/mcp-server`
  next to `syncrona` (step 1), or pass `--mcp-server-path`.
- **No tools appear**: restart the client (step 2), and check that the entry's
  `args` path exists and that `command` is an absolute Node 22+ path.
- **Client times out connecting**: usually a slow or unreachable instance.
  Verify the instance and credentials with `npx syncrona doctor`, or leave
  auto-pull off.
- **`syncrona X.Y.Z … does not match @syncrona/mcp-server`**: the server runs
  the project's installed `syncrona` CLI and requires the same major.minor
  version, so install the matching version. With no CLI installed it runs
  `npx --no-install syncrona`, which fails instead of downloading one.
- **Nothing on stdout**: by design. The MCP server speaks JSON-RPC on stdout,
  and all human-readable logs go to stderr.
- **A config looks wrong after an update**: the previous version is in
  `<file>.bak` next to it.

## Generate Scope Knowledge

Ask the assistant to run this tool call (replace `x_your_scope` with your scope
prefix):

```json
{
  "tool": "sync_generate_scope_knowledge",
  "arguments": {
    "scope": "x_your_scope",
    "task": "table dependencies report",
    "writeFiles": true,
    "trigger": "manual"
  }
}
```

## One-command Table Dependency Report

```json
{
  "tool": "sync_generate_table_dependency_report",
  "arguments": {
    "scope": "x_your_scope",
    "task": "table dependencies report",
    "writeFiles": true
  }
}
```

Expected artifact paths:

- `.syncrona-mcp/reports/x_your_scope-table-dependencies.md`
- `.syncrona-mcp/reports/x_your_scope-table-dependencies.json`

## Verify Outputs

```bash
ls -la .syncrona-mcp/scopes
head -n 120 .syncrona-mcp/scopes/x_your_scope.md
```
