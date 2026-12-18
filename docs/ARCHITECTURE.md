# SyncroNow AI — Architecture

> Last updated: 2026-08-17 (post seventh-wave fixes; `@syncrona/redaction`
> extracted). Companion document:
> [PRODUCT_STATE.md](PRODUCT_STATE.md) for what is done and what remains.

SyncroNow AI is a monorepo that ships a ServiceNow development toolchain:
a **CLI** that syncs scoped-application files between a local workspace and a
ServiceNow instance, and an **MCP server** that exposes the same instance to
AI agents through 63 governed tools.

## 1. Workspace layout

```
packages/
  core/                 syncrona                   — the CLI (bin: syncrona)
  mcp-server/           @syncrona/mcp-server       — MCP runtime (stdio JSON-RPC)
  types/                @syncrona/types            — shared .d.ts type surface
  credential-store/     @syncrona/credential-store — at-rest credential crypto
  sn-transport/         @syncrona/sn-transport     — shared HTTP transport + record policy
  jira/                 @syncrona/jira             — read-only Jira issue client
  redaction/            @syncrona/redaction        — secret detection + redaction
  mirror/               @syncrona/mirror           — full-instance git mirror engine (GET-only)
  fluent/               @syncrona/fluent           — optional Fluent tier: drives @servicenow/sdk
  babel-plugin/  babel-plugin-remove-modules/  babel-preset-servicenow/
  typescript-plugin/  webpack-plugin/  sass-plugin/  prettier-plugin/  eslint-plugin/
                        — build-pipeline plugins loaded via sync.config.js rules
```

### Package dependency graph

```mermaid
graph TD
    subgraph shared["Shared foundation (pure, no IO)"]
        types["@syncrona/types<br/>.d.ts only"]
        redaction["@syncrona/redaction<br/>secret detection + redaction"]
        transport["@syncrona/sn-transport<br/>prefix + retry + endpoint +<br/>error taxonomy + path safety"]
        credstore["@syncrona/credential-store<br/>AES-256-GCM at-rest store"]
        jira["@syncrona/jira<br/>read-only Jira client"]
    end

    core["syncrona<br/>CLI (yargs, axios)"]
    mcp["@syncrona/mcp-server<br/>MCP runtime (fetch, node:test)"]
    plugins["build plugins<br/>(babel/ts/webpack/sass/prettier)"]
    mirror["@syncrona/mirror<br/>instance git mirror engine"]
    fluent["@syncrona/fluent<br/>optional Fluent tier"]
    sdk["@servicenow/sdk<br/>(MIT, optional peer)"]

    core --> types
    core --> transport
    core --> credstore
    core --> jira
    mcp --> transport
    mcp --> credstore
    mcp --> jira
    mcp --> redaction
    jira --> credstore
    core --> mirror
    mirror --> transport
    mirror --> credstore
    mirror --> redaction
    fluent --> types
    core -. "lazy import on<br/>first fluent action" .-> fluent
    fluent -. "lazy import" .-> sdk
    mcp -. "spawns as child process" .-> core
    core -. "dynamic import via<br/>sync.config.js rules" .-> plugins
```

Build order is enforced by the root `build:deps` script: `credential-store`,
`jira`, `redaction` and `sn-transport` compile before their consumers.

`@syncrona/fluent` is **not** a core dependency. `syncrona fluent <action>`
resolves it lazily, first from the project and then from core's own location,
on the first non-dry-run action. It loads `@servicenow/sdk` (an optional peer,
pinned `~4.13`) the same way, so `syncrona --help` and every other command
never pay the SDK's start-up cost. When either package is missing, the command
prints one install hint and exits 1. The adapter's only workspace dependency is
`@syncrona/types`, and the `fluent-no-core` dependency-cruiser rule keeps it from
importing core.

`types` and `redaction` are the two leaves. `types` may import no other
`@syncrona` package; `redaction` is stricter still — it may import **nothing**,
`types` included. It is the single implementation of "is this key or value a
credential", shared by the MCP audit trail and the instance mirror, and a
security primitive at the bottom of the graph has to be auditable on its own.
Both rules are machine-enforced (`types-is-leaf`, `redaction-is-leaf` in
`.dependency-cruiser.cjs`).

**HTTP boundaries.** The CLI uses axios, MCP uses fetch and undici,
and the mirror, Fluent and Jira adapters have separate request paths.
Check retry, proxy and authentication behavior in each adapter.
The CLI and MCP share policy helpers from `@syncrona/sn-transport`:

- retryable HTTP statuses (408/425/429/5xx),
- endpoint-not-found statuses (400/403/404 — "table or record not available to this user, skip it"),
- the **error taxonomy** (`mirrorPolicy.ts`): every instance failure classifies as
  `transient` / `auth` / `acl` / `not-found` / `fatal`, and reachability is
  tri-state (reachable / unreachable / unknown) rather than a boolean, so a
  caller can tell "the instance said no" apart from "we never got an answer",
- **path safety** (`pathSafety.ts`): turning an arbitrary ServiceNow record name
  into a filename that is legal on every supported filesystem — separator folding,
  a 200-byte name cap applied to bytes rather than code points, and deterministic
  disambiguation when two records fold to the same name.

The last two exist because the instance mirror and the CLI must agree on how a
record is named on disk and on which failures are worth retrying; putting them
in the transport package keeps that agreement in one place rather than in two
clients that drift.

## 2. Core CLI

Entry: `packages/core/src/index.ts` → `bootstrap.init()` → config load →
dotenv → credential preload → update notifier → `commander.initCommands()`
(yargs, strict mode, every handler wrapped so async failures log + set
`process.exitCode`).

### Module map (packages/core/src)

| Area | Modules |
|---|---|
| Command layer | `cliCommands` (declarative command registry), `commander` (registry interpreter), `commands` (init/download/build/deploy/docs), `pushCommand`, `devCommands`, `authCommands`, `diagnosticsCommands` (status/doctor/plugins), `mcpCommand`, `mirrorCommand`, `fluentCommand`, `commandHelpers` |
| Sync engine | `appUtils` (manifest processing, push/build), `manifestBuilder` (Table-API fallback builder, paginated), `FileUtils`, `Watcher` (chokidar, serialized queue), `PluginManager` |
| Instance access | `snClient` (axios client factory + credential resolution), `auth` (re-export of credential-store) |
| Infrastructure | `config` (ConfigStore singleton + factory), `Logger` (winston), `gitUtils` (execFile-based diff), `updateNotifier`, `wizard`, `scopeDocs`, `envFile`, `genericUtils` |

### The push flow (most safety-critical path)

```mermaid
sequenceDiagram
    actor Dev
    participant CLI as pushCommand
    participant Lock as collaboration lock<br/>(project root, atomic wx)
    participant CP as push checkpoint
    participant Build as PluginManager
    participant SN as ServiceNow

    Dev->>CLI: syncrona push [--diff main] [--ci]
    CLI->>SN: checkConnection (5s preflight)
    CLI->>CLI: resolve file list (target | git diff | full src)
    CLI->>Lock: acquire before planning
    CLI->>CP: check instance, attempted records and fingerprints
    CLI->>SN: plan prune and check scope and counters
    CLI->>Dev: confirm selected actions unless running in CI
    CLI->>SN: select and verify the application update set
    CLI->>CP: record attempted writes
    CLI->>SN: create or adopt records if requested
    CLI->>SN: preflight PATCHes and recheck approved deletions
    opt No blocking refusal
        CLI->>SN: DELETE eligible records
    end
    loop per record (pushConcurrency, default 10)
        CLI->>Build: build fields via plugin rules
        CLI->>SN: PATCH table/sys_id (retry: network+5xx only, CR15)
    end
    CLI->>CP: write {succeeded, failed} — cleared when all succeeded
    CLI->>Lock: release (always, via finally — CR6)
```

The collaboration lock coordinates processes in one checkout only. Across
checkouts, use Git review and remote counter checks.

Recovery semantics: an interrupted push leaves `sync.push.checkpoint.json`;
the next push offers to resume only the failed records. A stale lock
(>30 min) is replaced automatically.

### Manifest and download

`syncrona download <scope>` / `refresh` build the manifest purely from the
standard Table API — nothing has to be installed on the instance. A table the
user cannot query (any 400/403/404) is skipped; any other failure aborts the
build:

```mermaid
flowchart TD
    B[buildManifestFromTableAPI] --> C["scope sys_id (sys_app)"]
    C --> D["tables in scope<br/>sys_metadata → sys_db_object → sys_dictionary fallbacks"]
    D --> E["file fields per table<br/>(dictionary internal_type map, hierarchy-aware)"]
    E --> F["records per table<br/>paginated, sys_idIN chunks of 200"]
    F -->|any table hard-fails| X["abort build<br/>(no partial manifest overwrite)"]
    F --> M
```

Guarantees added in the CR series: full pagination (no silent >500 truncation),
error ≠ empty (network failure aborts instead of producing a sparse manifest),
and a zero-tables result refuses to overwrite a previously good manifest.

### Credential resolution (CLI)

```mermaid
flowchart LR
    ENV["process env / .env<br/>(dotenv at bootstrap)<br/>+ SN_*_&lt;PROFILE&gt; vars"] -->|has SN_USER| USE[use env credentials]
    ENV -->|no user creds| STORE["global credential store<br/>~/.syncrona/credentials/*.enc"]
    STORE --> USE
```

`--instance-profile dev` maps to `SN_INSTANCE_DEV`/`SN_USER_DEV`/`SN_PASSWORD_DEV`.
The store is AES-256-GCM with a machine-derived key — **obfuscation-grade**
(documented in the core README); Keychain integration is the planned fix (D5).

## 3. MCP server

Entry: `packages/mcp-server/src/index.ts`. Speaks MCP JSON-RPC over **stdout**;
all logging is **stderr-only** (`logger.ts`, text or JSON via
`SYNCRONA_LOG_FORMAT`/`--log-format`). Startup order: metrics restore → audit
integrity check (quarantine on corruption) → stdio connect → **then**
background auto-pull of scopes when `SYNCRONA_MCP_AUTO_PULL_ALL_SCOPES=1`
(opt-in since ER-06; CR23 — the handshake is never blocked by network work).

### CallTool request pipeline

```mermaid
flowchart TD
    REQ[CallTool request] --> CID[correlation id]
    CID --> DEP{deprecated tool?} -->|yes| WARN[logger.warn] --> EXP
    DEP -->|no| EXP{"exposed by toolset / mode / allowlist?"}
    EXP -->|hidden| ERR0[structured POLICY_VIOLATION]
    EXP --> VAL[zod validation<br/>all mutating tools covered]
    VAL -->|invalid| ERR1[structured INVALID_ARGUMENTS]
    VAL --> POL["guardrail policy<br/>sync.mcp.guardrails.json"]
    POL -->|blocked| ERR2[structured POLICY_VIOLATION]
    POL --> APR{"exec opt-in + human approval<br/>(elicitation, past confirmDestructive)"}
    APR -->|refused| ERR4[EXEC_NOT_ENABLED / APPROVAL_*]
    APR --> SHUT{shutting down?} -->|yes| ERR3[SHUTTING_DOWN]
    SHUT --> PRE["preflight enforcement<br/>(mutating + !dryRun only)"]
    PRE --> PIPE["ordered handler pipeline (11 groups)<br/>session → workspace → SN CRUD → insight →<br/>metadata → script analysis → health →<br/>scope knowledge → onboarding → workflow → developer"]
    PIPE -->|first non-null wins| RESP[response + correlationId]
    PIPE -->|none matched| UNK[Unknown tool]
    RESP --> AUD["audit log (redacted) + metrics + semantic-index invalidation"]
```

The pipeline dispatch itself is a pure, unit-tested function
(`toolDispatch.ts`); handlers receive explicit dependency objects.

### Safety model (honest version)

| Layer | What it is | What it is NOT |
|---|---|---|
| `safetyPolicy` deny-list | UX guardrail against obvious foot-guns (`rm`, `sudo`, `bash -c`, shell tokens) | a security boundary — bypassable via `node -e`, `npx`, etc. |
| Guardrail config + preflight | scope/update-set expectations enforced before mutations; `instanceRole: "production"` refuses instance writes, `allowedScopes` bounds the scope of every write (argument checked offline; record and session targets read from the instance first, fail-closed) | instance-side ACL |
| Tool exposure (`SYNCRONA_MCP_TOOLSET` / `_MODE` / `_TOOLS`) | narrows `tools/list` and refuses hidden tools by name | a per-user permission model |
| `dryRun` + audit log | planned-action preview; append-only redacted JSONL with rotation + integrity quarantine | tamper-proof audit |
| Approval metadata | recorded for traceability | verified approvals |
| `confirmDestructive` | the model's declared intent to mutate | a human decision — the model sets it |
| Exec opt-in + elicitation approval | operator switch (`SYNCRONA_MCP_ENABLE_EXEC` / `allowExecTools`) for instance-exec tools; per-call approval through MCP form elicitation, refusal on unsupported clients | independent verification of the identity behind a client response |

Secrets resolution (MCP): `process env > .syncrona-mcp/secrets.json > .env >
credential store`, cached 30 s per project dir (the store's scrypt derivation
is too expensive for per-request resolution — CR21).

## 4. Quality gates

```mermaid
flowchart LR
    subgraph CI[".github/workflows/ci.yml (Node 22, ubuntu + macOS)"]
        B[build all workspaces] --> T1[core jest<br/>coverage ratchet st85/br71/fn80/ln85]
        T1 --> T2[mcp node:test 172 tests vs dist<br/>line gate 70%]
        T2 --> L[eslint core + mcp<br/>--max-warnings=0]
        L --> Q[quality-gates.sh:<br/>tool contract · docs drift ·<br/>CLAUDE drift · release checklist]
    end
```

- Core tests: ts-jest against TS source. MCP tests: `node --test` against the
  compiled `dist/` (a deliberate, documented trade-off; full ts-jest migration
  is parked as high-risk — AR9). MCP tests must stay order-independent: use
  the cache seams (`clearServiceNowSecretsCache`, `clearScopedApiPrefixCache`)
  and always restore `global.fetch`/close servers in `finally`.
- The docs-drift gates fail CI when the README/CLAUDE.md command tables
  diverge from the actual CLI surface.
- Dependency hygiene: both `npm audit --omit=dev` and the full-tree `npm audit`
  are kept at **0 vulnerabilities**, each enforced by its own CI step (G16) at
  its own threshold — `moderate` for shipped code, `high` for the dev tree. See
  [Dependency audit posture](../SECURITY.md#dependency-audit-posture).
- Contributor workflow and conventions: see [CONTRIBUTING.md](../CONTRIBUTING.md).

## 5. Module contract — plugging modules in and out

Both executables are registry-driven so a feature module can be added or
removed by touching exactly one registry entry, never the orchestrator
(open/closed principle; the orchestrators are closed for modification).

### CLI commands (`packages/core/src/cliCommands.ts`)

Every command is one `CliCommandModule` entry:

```ts
{
  command: "download <scope>",          // yargs spec (aliases as array)
  describe: "…",
  options: { ci: { type: "boolean", … } }, // merged over the shared options
  includeSharedOptions: false,           // opt out of logLevel/dryRun/profile
  positionals: { scope: { … } },         // descriptions for <positional> args
  handler: (args) => downloadCommand(args as …),
}
```

- **Add a command:** implement it in its own module (single responsibility),
  then append one registry entry. `commander.ts` (the interpreter) wraps every
  handler with error reporting + exit-code handling automatically.
- **Remove a command:** delete the registry entry (and the module if unused).
- `commander.ts` must stay generic — if a new command needs interpreter
  changes, the registry contract is the thing to extend.
- Keep README/CLAUDE.md command tables in sync — the docs-drift CI gate fails
  otherwise.

### MCP tool handler modules (`packages/mcp-server/src/toolModules.ts`)

Every tool family is one `ToolHandlerModule` in `TOOL_HANDLER_MODULES`:

```ts
{
  name: "developer",
  invoke: (ctx) => handleDeveloperTool(ctx.toolName, ctx.args, { …deps }),
}
```

- Modules are tried **in registry order**; the first non-null response wins,
  so a module simply returns `null` for tool names it does not own.
- `ctx` (`ToolModuleContext`) carries only request-scoped state (args,
  timeout, dryRun, correlation-bound audit closures); process-wide
  collaborators are imported by the registry module directly.
- **Add a tool family:** create `handlers/<name>Handlers.ts` with a
  `handle<Name>Tool(toolName, args, deps)` function, declare its tool schemas
  in `toolSchemas.ts` (+ zod schema in `inputValidation.ts` if mutating; add
  the name to `MUTATING_TOOLS` in `safetyPolicy.ts`), then append one
  registry entry. The CallTool orchestration in `index.ts` does not change.
- **Remove a tool family:** delete the registry entry + handler module +
  schema entries; the docs-drift and tool-contract gates will flag leftovers.
- The registry is exported through `publicApi.ts`
  (`TOOL_HANDLER_MODULES`/`buildToolHandlerPipeline`) so embedders can
  compose their own pipelines.

## 6. Key invariants (do not break)

1. **stdout belongs to JSON-RPC** in the MCP server; anything human-readable
   goes to stderr.
2. **CLI and MCP consume `@syncrona/sn-transport`** for prefix order,
   retry statuses, endpoint-not-found statuses, error classification and
   on-disk record naming; never re-hardcode them.
3. **Secret detection lives only in `@syncrona/redaction`.** Anything that
   decides whether a key name or a value is a credential — the MCP audit trail,
   the mirror's redactor, anything added later — imports it rather than carrying
   its own regex. The package imports nothing, so it can be reviewed in
   isolation and can never be made to import something that imports it back.
4. **Manifest builds are all-or-nothing** per refresh: a partial result must
   never overwrite a good manifest.
5. **Push state lives in the project root** (`sync.push.checkpoint.json`,
   `sync.collaboration.lock.json`); the lock is acquired atomically and always
   released in `finally`. "Atomically" means **staged under a private name and
   published with `link()`** — never `writeFile(..., {flag:"wx"})`, which is atomic
   in exclusion but not in publication (`O_CREAT|O_EXCL` publishes the name before
   the bytes, so a concurrent reader can read an empty file and treat a live lock as
   abandoned). `npm run race:lock` is the multi-process harness that proves it.
6. **Destructive operations confirm first** (`push`, `download`, `deploy`;
   `--ci` opts out) and write state only after confirmation.
7. **sync.config.js is executable code** — loaded fresh per load for reload
   support; a broken config is a hard error, never a silent default.
