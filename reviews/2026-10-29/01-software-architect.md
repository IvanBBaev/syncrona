# 01 — Software Architect Review

| Field | Value |
|---|---|
| Role | Senior Software Architect |
| Date | 2026-10-29 |
| Scope | Monorepo `syncrona` at 1.2.0: 17 lockstep `@syncrona/*` packages (core CLI, mcp-server, mirror, fluent, sn-transport, credential-store, redaction, jira, types, 8 build/lint plugins) |
| Baseline | `reviews/2026-10-29/00-current-state.md`. This review builds on it and does not repeat its inventory. |
| Method | Static reading of the code and docs, dependency-cruiser runs, and grep and `wc` measurements. Read-only, with no network and no instance calls. |
| Read | `CLAUDE.md`, `README.md`, `ROADMAP.md` (skimmed), `docs/ARCHITECTURE.md`, `.dependency-cruiser.cjs`, every `packages/*/package.json`, root `package.json`, and the sources of core (`manifestBuilder`, `pushPipeline`, `downloadPipeline`, `snClient`, `config`, `commands`, `mcpCommand`, `fluentCommand`, `mirrorCommand`, `cicdCommand`, `Watcher`, `errorTaxonomy`), mcp-server (`servicenowCore`, `toolSchemas`, `inputValidation`, `safetyPolicy`, `toolModules`, `processRunner`, `workspaceLayout`, `runtimeConfig`, `errors`, `handlers/insightCicdRun`), sn-transport (all), mirror (`http/client`, `sync/fetcher`, `constants`, `config/loadConfig`, `serialize/redactor`, `catalog/fieldPolicy`) and the plugin entry points |
| Ran | `npx depcruise` on the core and the full graph (0 violations); fan-in/fan-out counts; `wc -l` on the large files; grep counts for `jest.unstable_mockModule`, `mapWithConcurrency`, `sleep`, `fetch(` and `axios` call sites |

Statements that are reasoned rather than measured are marked **[inference]**.

---

## 1. Executive summary

- **Boundaries are machine-enforced and clean.** dependency-cruiser enforces 8 boundary rules (it also has a selftest) and reports 0 violations. The foundation split (types, redaction, sn-transport, credential-store) is sound. This is rare and valuable.
- **There are three ServiceNow HTTP clients, not the two the architecture doc describes.** Core uses axios, mcp-server uses fetch with undici, and mirror uses fetch. They share *policy* through sn-transport but duplicate the *mechanism*: retry, rate limiting, the OAuth token round-trip and TLS. The MCP copy has already drifted: it ignores `Retry-After` and caps backoff at 800 ms.
- **The MCP server is coupled to the CLI through a subprocess.** It runs `npx syncrona` with no version pin, its contract is stdout text, and both directions probe file paths. Version skew between an installed MCP server and the CLI it launches is unguarded.
- **There is no shared "workspace model" package.** The `consumers-are-siblings` rule is correct, but nothing sits beneath it. As a result, `sync.config.js` loading, the flat-layout separator, `.env` parsing, the CLI name and the whole CI/CD domain (about 2,100 LOC) are hand-copied between core and mcp-server, with "keep in lockstep" comments.
- **Core is a large flat directory with god files.** `manifestBuilder.ts` has 2,518 lines and `pushPipeline.ts` has 2,298, each holding 8 or more concerns. Module-level singletons force 501 `jest.unstable_mockModule` calls in the core tests.
- **MCP tool definitions live in 4–5 places.** These are the JSON schema, the zod schema, the mutating-tool lists, the registry and the handler. The governance scripts parse `toolSchemas.ts` *textually*, which freezes its code shape.
- **The mirror is the best-designed subsystem.** It is layered by concern, streams with back-pressure, uses keyset paging and injects its dependencies. Its throughput is capped by fetching one table at a time with one request in flight **[inference]**.
- **Most debt is mechanical and can be retired in order.** Steps: fix the retry drift, pin the CLI, extract a workspace/domain package, split the god files, single-source the tools, then converge the transport.

**Verdict: 6.5 / 10.** Boundaries, gates and the mirror design are strong. The score is held back by an oversized flat core, mechanisms duplicated across the three runtimes, and an MCP-to-CLI coupling that goes through subprocess text.

---

## 2. Strengths (with evidence)

| # | Strength | Evidence |
|---|---|---|
| S1 | Package boundaries are enforced in CI, not just documented. The rules are `no-circular`, `foundation-no-consumers`, `types-is-leaf`, `redaction-is-leaf`, `mirror-no-core`, `fluent-no-core`, `consumers-are-siblings` and `plugins-are-leaves`, and the config has a selftest. | `.dependency-cruiser.cjs`; `npx depcruise packages/core/src` reports 75 modules and 0 violations |
| S2 | sn-transport is a pure policy package with no runtime dependencies. It holds auth header and OAuth grant construction, JWT, create policy, the error taxonomy, retry, keyset paging and path safety. | `packages/sn-transport/package.json` (no `dependencies`); `src/oauth.ts`, `src/auth.ts`, `src/mirrorPolicy.ts`, `src/pathSafety.ts` |
| S3 | redaction is a leaf, and both consumers share it. | `packages/redaction/package.json`; rule `redaction-is-leaf` |
| S4 | The mirror is layered by concern, with a single page in memory and an awaited sink (back-pressure). Git is injected. | `packages/mirror/src/{catalog,config,derived,http,report,serialize,shards,status,sync,write}`; `mirror/src/sync/fetcher.ts:20-44`; `core/src/mirrorCommand.ts:161,283` (`runGit` deps) |
| S5 | The CLI and MCP surfaces are registry-driven, so adding a command or tool appends to a registry (open/closed principle). | `core/src/cliCommands.ts`; `mcp-server/src/toolModules.ts` (321 lines), `toolDispatch.ts` (38 lines) |
| S6 | The previous god module is already split, and a barrel keeps the import paths stable. | `core/src/appUtils.ts` (12 lines, comment "#44 god module") |
| S7 | Heavy optional tiers are lazy-loaded, so the core start-up does not pay for Fluent or the SDK. | `core/src/fluentCommand.ts:223-228,359` |
| S8 | Explicit dependency injection already exists where it matters: MCP handlers take dependencies, fluent install injects `deps.sleep`, and the fluent UI session takes an injectable `FetchLike`. | `packages/fluent/src/install.ts`; `packages/fluent/src/uiSession.ts` |
| S9 | Dangerous operations are bounded by policy constants, not by convention. | `core/src/pushPipeline.ts:2010` (`PRUNE_MASS_DELETE_COUNT = 25`), `:2015` (share 0.2) |

---

## 3. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| ARCH-01 | High | Three ServiceNow HTTP clients duplicate the transport mechanism. The MCP retry has drifted from the shared policy. | `core/src/snClient.ts:223-239,415`; `mcp-server/src/servicenowCore.ts:585-586,1005,1154,1178`; `mirror/src/http/client.ts:687` | 429 storms in MCP; triple maintenance of retry, rate, token and TLS |
| ARCH-02 | High | MCP reaches the CLI through an unpinned `npx syncrona` subprocess with a stdout-text contract and path probing in both directions. | `mcp-server/src/processRunner.ts:179-192`; `core/src/mcpCommand.ts:82-105`; `mcp-server/src/runtimeConfig.ts:42` | Version skew, a registry fetch at runtime, fragile parsing |
| ARCH-03 | Medium-High | There is no shared workspace or domain package below core and mcp-server, so config, layout, env and CI/CD logic are hand-copied. | `mcp-server/src/workspaceLayout.ts:12-21`; `servicenowCore.ts:701,755`; `core/src/cicdCommand.ts` (1,150 lines) vs `mcp-server/src/handlers/insightCicdRun.ts` (953 lines) | Silent divergence; every fix is made twice |
| ARCH-04 | Medium | God files and a flat core `src/` (about 60 files) have low cohesion. | `manifestBuilder.ts` 2,518 lines; `pushPipeline.ts` 2,298; `mcp-server/src/toolSchemas.ts` 2,152 | Review and change cost; merge conflicts; hard to test in isolation |
| ARCH-05 | Medium | An MCP tool is defined in 4–5 places, and the governance tooling parses the source textually. | `toolSchemas.ts:75-78`; `inputValidation.ts` (361 lines, `toolArgSchemas`); `safetyPolicy.ts:89-113` | JSON-schema/zod drift; tooling dictates code shape |
| ARCH-06 | Medium | Testability relies on module mocking instead of seams. | 501 `jest.unstable_mockModule` calls in core tests; singletons at `snClient.ts:762-768`, `Watcher.ts:30-56`, `pushCommand.ts:373`; `config.ts:684-795` | Brittle tests, ESM mock ordering, slow refactors |
| ARCH-07 | Medium-Low | There are three error taxonomies, and the shared one sits in a misnamed module. | `core/src/errorTaxonomy.ts:19`; `sn-transport/src/mirrorPolicy.ts:27`; `mcp-server/src/errors.ts` | Inconsistent classification, retries and exit codes |
| ARCH-08 | Medium | Core manifest building uses offset paging while the mirror uses keyset paging. | `manifestBuilder.ts:150,164`; `sn-transport` `buildKeysetQuery` | Slow and possibly inconsistent on large tables under concurrent change [inference] |
| ARCH-09 | Low | Small async utilities are duplicated. | `mapWithConcurrency` ×4; `sleep` ×5; ad-hoc chunking ×4 | Minor drift, noise |
| ARCH-10 | Medium | The repo mixes ESM (core) with CJS (everything else) and runs three test styles. | core `tsconfig` NodeNext/ESM; jest-vm-modules vs ts-jest vs `node:test` | Tooling friction; blocks shared test utilities |
| ARCH-11 | Low-Medium | Eight micro plugin packages (about 900 LOC in total) carry the full lockstep release cost. | babel-plugin `src/index.ts` 27 lines; prettier 27; sass 28; eslint 35 | Release and CI overhead for little isolation benefit |
| ARCH-12 | Medium | Mirror throughput is latency-bound because it fetches one table at a time with one request in flight. | `mirror/src/sync/fetcher.ts:20-44`; `constants.ts:121`; MAX_REQUESTS_PER_SECOND=20 | Full sweeps of large instances take hours [inference] |
| ARCH-13 | Low | `ARCHITECTURE.md` is stale. | "Last updated 2026-08-17"; §4 gate numbers; "two HTTP clients" | Misleading onboarding and wrong mental model |
| ARCH-14 | Low | The build and test order is hand-maintained. | root `package.json` `build:deps` chain; 4 test script groups | Breaks when a dependency is added |

---

## 4. Detailed findings

### ARCH-01 — Three HTTP clients; the mechanism is duplicated and the MCP retry has drifted

**Context.** `docs/ARCHITECTURE.md` describes "Two HTTP clients by design": axios for the CLI and fetch for MCP, with the policy shared through sn-transport. The mirror added a third client (`mirror/src/http/client.ts`, 811 lines). The jira and fluent UI-session code also call `fetch` directly.

**Evidence.**
- Core: axios with `axios-rate-limit` (`core/src/snClient.ts:415`, maxRPS). Its retry honours `Retry-After` through `computeRetryDelay` (`snClient.ts:223-239`).
- Mirror: fetch, with `computeRetryDelay(…, retryAfter)` at `mirror/src/http/client.ts:687`. It uses `classifyError` and `buildKeysetQuery` from sn-transport.
- MCP: fetch with an undici dispatcher (`servicenowCore.ts:47,303-472`) and its own rate spacing (`:1005`).
  - `MAX_REQUEST_ATTEMPTS = 3` and `BASE_RETRY_DELAY_MS = 120` (`:585-586`).
  - The delay is `Math.min(BASE_RETRY_DELAY_MS * 2 ** (attempt - 1), 800)` (`:1154`, `:1178`). It does not read `Retry-After`, adds no jitter and does not call `computeRetryDelay`.
- The OAuth token POST round-trip is implemented separately in `core/src/fluentCommand.ts:307`, `core/src/mirrorCommand.ts:244`, `mcp-server/src/servicenowCore.ts:547` and `core/src/snClient.ts`. The comment at `fluentCommand.ts:240` says "Mirrors mirrorCommand's OAuth wiring". Only the grant *bodies* are central (`sn-transport/src/oauth.ts`).

**Risk.**
- Under a 429 with `Retry-After: 30`, MCP makes 3 attempts within about 360 ms and fails. A rate-limited instance therefore looks broken to the agent, and the retries increase the pressure on the instance.
- Every transport fix (TLS, proxy, mTLS, token refresh) has to land in three places.

**Recommendation.**
- **Now:** replace the MCP backoff with sn-transport's `computeRetryDelay` and honour `Retry-After` (REC-01).
- **Later:** move the *mechanism* into sn-transport as a fetch-based `SnHttpClient`. It would provide request execution, retry, rate gate, token cache with refresh, and dispatcher/TLS injection, with fetch injected. Adopt it in this order: mirror (closest already), then MCP, then core, retiring axios and `axios-rate-limit` (REC-06).
- sn-transport would stay free of runtime dependencies, because fetch and undici are passed in.

### ARCH-02 — MCP-to-CLI subprocess coupling

**Context.** The `sync_*` tools (and `insightAtfTests` and `scopeBootstrap`) execute the CLI as a child process.

**Evidence.**
- `mcp-server/src/processRunner.ts:179-192`:
  - It first tries `path.resolve(__dirname, "../../core/dist/index.js")`, which resolves only inside the monorepo [inference: in a published `node_modules` layout that path is absent].
  - Otherwise it runs `npx syncrona <subcommand>`. Grep finds no `--no-install`, `@<version>` or version handshake.
- The tool `outputSchema` is only `exitCode`, `timedOut`, `stdout` and `stderr` ("Captured result of the underlying CLI run").
- In the reverse direction, `core/src/mcpCommand.ts:82-105` probes 5 candidate paths to find the MCP entry point.
- `mcp-server/src/runtimeConfig.ts:42` hard-codes `PRIMARY_SYNCRO_CLI = "syncrona"` with "Must stay in sync with … packages/core/package.json".

**Risk.**
- A user who runs `npx @syncrona/mcp-server` without a matching local CLI gets whatever `npx` resolves. That may be a different major version, or a download at tool-call time in an agent session.
- The agent receives unstructured text, so any wording change to the CLI breaks the MCP contract silently.

**Recommendation (REC-02).**
- Resolve the CLI through `require.resolve("syncrona/package.json")`. Declare `syncrona` as a peer or optional dependency of mcp-server, with the same fixed version.
- Run `node <bin>` and pass `--no-install` when falling back to npx.
- Fail with a clear error on a version mismatch.
- Medium term: have the CLI emit `--json` envelopes for the commands MCP invokes, and give the `sync_*` tools a structured `outputSchema`.

### ARCH-03 — Missing shared workspace/domain package; logic copied across the sibling rule

**Context.** The rule `consumers-are-siblings` correctly forbids core and mcp-server from importing each other. Logic both need has no home, so it is copied by hand.

**Evidence.**
- `mcp-server/src/workspaceLayout.ts:12-21`: "SOURCE OF TRUTH: packages/core/src/flatLayout.ts … deliberately does NOT import them: the consumers-are-siblings rule forbids … must be kept in lockstep". It re-implements reading `sync.config.js` (a `require` with cache busting) and `FLAT_FIELD_SEPARATOR = "~"`.
- `.env` parsing is implemented again at `servicenowCore.ts:701,755`, in addition to `core/src/bootstrap.ts:121`, and mirror has its own `config/loadConfig.ts`.
- Within core, the `sync.config.js` path is joined in 6 places: `commands.ts:52`, `commandHelpers.ts:165`, `wizard.ts:243`, `appCreator.ts:289` and `config.ts:115,576`.
- **CI/CD domain duplicated wholesale.** `core/src/cicdCommand.ts` (1,150 lines) and `mcp-server/src/handlers/insightCicdRun.ts` (953 lines) both define the following, as separate copies with no lockstep comment in either file:
  - `extractCicdErrorMessage`, `appIdentity`, `setParam`, `statusLabel`
  - `ATF_PASSING_STATUSES` / `ATF_FAILING_STATUSES`, `strictAtfCount`, `atfSuiteVerdict`, `atfTestVerdict`
  - `trackerLinksAtfResult`, `atfKindMismatchHint`
  - `CICD_MAX_POLL_FAILURES`, `isNetworkError`, `isTransientPollError`, `pollProgress`, `fetchAtfOutcome`

**Risk.** An ATF verdict or tracker-state fix applied to one surface leaves the CLI and the MCP tool disagreeing on whether a test run passed, which is a correctness problem for CI gating.

**Recommendation (REC-03, REC-15).**
- Add a foundation-tier package, for example `@syncrona/workspace`, that both consumers may import. It would own the config schema and loader, the flat layout, the manifest read/write, env loading and the CLI identity. Extend `foundation-no-consumers` to cover it.
- Move the pure CI/CD domain (request building, verdicts, the poll state machine with injected `send`/`sleep`) into a shared package as well, either the same one or `@syncrona/sn-domain`.
- Each consumer keeps only its I/O adapter.

### ARCH-04 — God files and a flat core

**Evidence.**
- `core/src/manifestBuilder.ts` has 2,518 lines and at least 9 concerns:
  - paging (`:150`, `:164`)
  - scope/table discovery (`:230-356`)
  - field discovery (`:643-929`)
  - table hierarchy, with a module-level cache (`:1070-1073`)
  - naming (`:1220`)
  - records (`:1311`)
  - choices/scoping (`:1623-1750`)
  - enumeration (`:1821-1916`)
  - bulk download and app listing (`:2078-2487`)
- `core/src/pushPipeline.ts` has 2,298 lines and covers:
  - grouping (`:67-444`)
  - build (`:471`)
  - meta sidecar (`:523-631`)
  - push concurrency (`:663-905`)
  - create policy (`:947-1087`)
  - manifest IO (`:1087-1171`)
  - create planning and execution (`:1185-1880`)
  - prune (`:1879-2240`)

  It also imports `findMissingFiles` from `downloadPipeline` (cross-pipeline coupling).
- Fan-out (depcruise): `commands.ts` 22, `pushPipeline` 20, `downloadPipeline` 19. Fan-in: `Logger` 36, `snClient` 21, `config` 19.
- The baseline lists 23 files over 800 lines.

**Risk.** High change cost and review burden; merge conflicts in parallel work; tests have to mock the world to exercise one concern.

**Recommendation (REC-04).**
- Split along the seams that are already visible. The paths below are illustrative.
  - `manifest/{paging,discovery,fields,hierarchy,naming,records,choices,bulk}.ts`
  - `push/{grouping,metaSidecar,executor,createPolicy,createPlan,prune}.ts`
  - Move `findMissingFiles` into a shared `manifest/` module.
- Keep the current files as re-export barrels for one release (the `appUtils` precedent, S6).
- Then group core `src/` into folders (`commands/`, `manifest/`, `push/`, `download/`, `transport/`, `config/`) and add a depcruise rule for each folder.

### ARCH-05 — MCP tool definition spread over 4–5 sources; text-parsed governance

**Evidence.**
- `toolSchemas.ts` (2,152 lines) holds 63 inline JSON-schema literals plus `TOOL_METADATA_OVERRIDES`.
- Its comment at about `:75-78` says the governance scripts `generate-tool-reference.js` and `check-docs-drift.js` "read this file textually … spread elements, computed keys and referenced constants … will fail the docs gates".
- Input validation is a second, independent zod source (`inputValidation.ts`, `toolArgSchemas`).
- The mutating classification is a third (`safetyPolicy.ts:89-113`, `MUTATING_TOOLS` and `ARGS_DEPENDENT_MUTATING_TOOLS`).
- The registry and handlers are the fourth and fifth (`toolModules.ts`). `ARCHITECTURE.md` §5 documents this multi-file checklist.

**Risk.** The JSON schema the agent sees and the zod schema that validates can drift, and a tool can be left out of the mutating list. The governance tooling also prevents ordinary refactoring of a 2,152-line file.

**Recommendation (REC-05).**
- Colocate one `defineTool({ name, description, input: zodSchema, output, mutating: boolean | (args) => boolean, handler })` per tool module.
- Derive the JSON schema with zod 4's built-in JSON-schema conversion.
- Derive `MUTATING_TOOLS` from the definitions.
- Point the governance scripts at the built registry (`dist`) instead of the source text.
- Keep a snapshot test of the generated tool list so docs drift is still caught.

### ARCH-06 — Testability seams

**Evidence.**
- Core tests contain 501 `jest.unstable_mockModule` calls. The most-mocked modules are Logger 76, config 75, snClient 49, appUtils 31, FileUtils 27, manifestBuilder 25, inquirer 21, auth 20 and fs 18.
- Module-level mutable state:
  - `snClient.ts:762-768`: the shared client fingerprint cache, the active profile and the credential cache
  - `Watcher.ts:30-56`: queue, watcher, flags, timers and session
  - `pushCommand.ts:373`: `heldLockOwner`
- `config.ts` already has a `ConfigStore` class (`:313`) and `createConfigStore()` (`:684`), but about 20 free-function wrappers over `defaultConfigStore` (`:690-795`) remain the API everyone uses.

**Risk.** Tests couple to import topology; the ESM mock ordering is fragile; refactors such as ARCH-04 multiply mock edits.

**Recommendation (REC-08).**
- Introduce a `CoreContext` with `{ config: ConfigStore, client: SnClient, logger, fs, prompt, clock }`.
- Build it once in `bootstrap.ts` and pass it to the command handlers and pipelines.
- Migrate one pipeline at a time, starting with the files split under ARCH-04.
- Keep the free functions as context-backed shims until the last caller moves.
- Target: halve the `unstable_mockModule` count.

### ARCH-07 — Three error taxonomies

**Evidence.**
- core `ErrorCategory = "network"|"auth"|"config"|"data"|"unknown"` (`core/src/errorTaxonomy.ts:19`, used at `commandHelpers.ts:94`).
- sn-transport `SnErrorClass = "transient"|"auth"|"acl"|"not-found"|"fatal"` (`sn-transport/src/mirrorPolicy.ts:27`).
- mcp `McpErrorCode` = `INVALID_ARGUMENTS`/`POLICY_VIOLATION`/`SHUTTING_DOWN`/`TOOL_EXECUTION`/`UNKNOWN` (`mcp-server/src/errors.ts`).
- `mirrorPolicy.ts` holds general transport policy (`classifyError`, retry, keyset, `TABLE_API_BASE`), but its name scopes it to the mirror, so core does not reuse it.

**Recommendation (REC-09).**
- Make `SnErrorClass` the canonical *transport* classification.
- Map the core `ErrorCategory` and MCP codes *from* it as presentation layers.
- Rename `mirrorPolicy.ts` to `errors.ts`/`retry.ts`/`paging.ts`, re-exported from the index so the public API is unchanged.

### ARCH-08 — Offset paging in core vs keyset paging in mirror

**Evidence.**
- `manifestBuilder.ts:164` (`tableAPIGetAllRows`) pages with `sysparm_offset`.
- `withStableOrder` (`:150`) appends `ORDERBYsys_id`.
- The mirror uses `buildKeysetQuery` from sn-transport.

**Risk [inference].** Deep offsets make the server scan and skip rows, so cost grows with depth. A row deleted or inserted during the walk shifts the window, so a record can be skipped or seen twice. For manifests of normal scoped apps this is rarely visible; for large global scopes it is.

**Recommendation (REC-07).** Switch `tableAPIGetAllRows` to `buildKeysetQuery` (`sys_id>last ORDERBYsys_id`). This is localised once ARCH-04 extracts `manifest/paging.ts`.

### ARCH-09 — Duplicated small utilities

**Evidence.**
- `mapWithConcurrency` is defined in `manifestBuilder.ts:79`, `pushPipeline.ts:674`, `downloadPipeline.ts:52` and `mcp-server/src/analysis/scopeDiscovery.ts:492`.
- `sleep` is defined in `pushCommand.ts:375`, `servicenowCore.ts:994`, `gracefulShutdown.ts:64`, `insightCicdRun.ts:353` and `jira/src/client.ts:82`.
- Chunking is done ad hoc in `manifestBuilder.ts:1538`, `workflowReader.ts:92`, `playbookReader.ts:58` and `fluentNativeTypes.ts:153`.

**Recommendation (REC-10).** Put a dependency-free `async.ts` (`mapWithConcurrency`, `sleep` with an `AbortSignal`, `chunk`) in the new foundation package or in sn-transport.

### ARCH-10 — Mixed module systems and three test styles

**Evidence.**
- core is ESM (NodeNext) and is tested with jest `--experimental-vm-modules` and `unstable_mockModule`.
- The other TS packages are CJS with ts-jest.
- mcp-server and the plugins use `node:test` against compiled output.
- Root `package.json` has 4 test script groups. The baseline drift list tracks this as AR9.

**Risk.** No shared test helpers or fixtures; three coverage pipelines; the mocking technique differs by package.

**Recommendation (REC-14).**
- Decide on a single target. ESM everywhere matches core and the MCP SDK.
- Converge the test runner as part of the same move. The `node:test` built-in runner plus c8 would remove the vm-modules flag.
- Do this after REC-08: dependency injection removes most of the need for module mocks, and that is what makes the runner switch cheap.

### ARCH-11 — Package decomposition: micro plugin packages

**Evidence.**
- The plugin entry points are 27–35 lines each (babel-plugin, prettier, sass, eslint).
- babel-preset is 117 lines. The 8 plugins total about 902 LOC (baseline).
- All are in the changesets fixed group, so all 17 packages release in lockstep.

**Assessment.**
- The foundation split is right: types, redaction, sn-transport and credential-store each have distinct consumers and enforced rules.
- mirror and fluent are justified by size and optional heavy dependencies.
- The plugins are justified only by peer isolation (babel 8, webpack, sass, prettier). That isolation can also be achieved with a single package that uses subpath exports and `peerDependenciesMeta.optional`.

**Recommendation (REC-11, owner decision).**
- Consider one `@syncrona/build-plugins` package with `@syncrona/build-plugins/babel` and the like, and keep the old names as deprecated re-export shims for one major version.
- Do not merge the foundation packages.

### ARCH-12 — Mirror throughput

**Evidence.**
- `mirror/src/sync/fetcher.ts:20-44`: "Sequential tables. Table-level concurrency is 1 in Phase 1". Rows are streamed to an awaited sink.
- `PAGE_SIZE_DEFAULT = 1000` (`constants.ts:121`), `PAGE_SIZE_MAX = 10_000` (`config/loadConfig.ts:74`).
- RPS is capped by sn-transport `MAX_REQUESTS_PER_SECOND = 20`.

**Risk [inference].** With one request in flight and about 0.5–2 s per 1,000-row page, throughput is roughly 0.5–2k rows/s regardless of the 20 RPS budget. An instance with tens of millions of mirrored rows therefore needs hours for a full sweep. The rate cap is not the bottleneck; latency is.

**Recommendation (REC-12).**
- Add bounded table-level concurrency (default 2–4) under the existing shared rate gate.
- Give each table its own sink and shard writer. The shard layout already separates tables, so writes do not contend **[inference]**.
- Keep the write order deterministic per table, and keep the report merge order stable.
- Expose the setting in the mirror config, with a ceiling.

### ARCH-13 — Stale architecture document

**Evidence.**
- `docs/ARCHITECTURE.md` header: "Last updated 2026-08-17".
- The §4 quality-gate diagram shows "coverage ratchet st85/br71/fn80/ln85" and "mcp node:test 172 tests line gate 70%", which differ from the current gates (see the baseline drift items).
- It describes "Two HTTP clients by design" and omits the mirror client.
- Root `package.json` `test:coverage:core` still echoes 92/79/89/92.

**Recommendation (REC-13).**
- Refresh the document: three clients and the convergence plan, the current gate numbers, the mirror and fluent tiers.
- Generate the numeric parts from the gate configs so they cannot drift again.

### ARCH-14 — Hand-ordered build graph

**Evidence.** Root `package.json` `build:deps` is a manual chain of workspace builds in dependency order. The test scripts are split into 4 groups by hand.

**Recommendation (bundled into REC-14).** Use TypeScript project references (`tsc -b`) or a topological workspace runner, so a new dependency edge cannot break build order silently.

---

## 5. Recommendations

| ID | Recommendation | Priority | Effort (Opus-5.5 h) | Depends on | Owner-blocked? |
|---|---|---|---|---|---|
| REC-01 | MCP retry: use sn-transport `computeRetryDelay`, honour `Retry-After`, add jitter, add tests (fixes ARCH-01 drift) | P0 | 2 | none | No |
| REC-02 | Pin the CLI for MCP subprocesses: resolve the `syncrona` bin via `require.resolve`, use `--no-install` in the fallback, add a version handshake; later, `--json` envelopes and a structured `outputSchema` (ARCH-02) | P0 | 4 | none | Partly: peer vs optional dependency choice |
| REC-03 | Extract a foundation `@syncrona/workspace` package (config schema/loader, flat layout, manifest IO, env loading, CLI identity) and update the depcruise rules (ARCH-03) | P1 | 12 | none | Yes: adds an 18th package |
| REC-15 | Move the pure CI/CD domain (request build, ATF verdicts, poll state machine) into a shared package; core and MCP keep only adapters (ARCH-03) | P1 | 8 | REC-03 | No |
| REC-04 | Split `manifestBuilder` and `pushPipeline` along their existing seams and group core `src/` into folders, with barrels for one release (ARCH-04) | P1 | 10 | none | No |
| REC-07 | Keyset paging in the core manifest (ARCH-08) | P1 | 5 | REC-04 (eases it) | No |
| REC-05 | Single-source MCP tool definitions (`defineTool`, derived JSON schema and mutating list); governance reads `dist` (ARCH-05) | P1 | 12 | none | No |
| REC-13 | Refresh `ARCHITECTURE.md`; generate the gate numbers (ARCH-13) | P1 | 2 | none | No |
| REC-08 | `CoreContext` dependency injection for config, client, logger, fs and prompt; migrate pipelines; halve `unstable_mockModule` (ARCH-06) | P2 | 16 | REC-04 | No |
| REC-06 | Shared fetch-based `SnHttpClient` mechanism in sn-transport; adopt in mirror, then MCP, then core; retire axios (ARCH-01) | P2 | 24 | REC-01, REC-09 | Yes: dropping axios changes proxy/agent behaviour for users |
| REC-09 | Canonical `SnErrorClass` with core and MCP mappings; rename `mirrorPolicy.ts` (ARCH-07) | P2 | 4 | none | No |
| REC-12 | Bounded table-level concurrency in the mirror under the shared rate gate (ARCH-12) | P2 | 10 | none | No |
| REC-10 | Shared `async.ts` utilities (ARCH-09) | P3 | 2 | REC-03 | No |
| REC-11 | Consolidate the 8 plugin packages into one with subpath exports and optional peers, plus deprecated shims (ARCH-11) | P3 | 8 | none | Yes: package surface and npm names |
| REC-14 | ESM unification, a single test runner, TS project references (ARCH-10, ARCH-14) | P3 | 20 | REC-08 | Yes: AR9 decision |

**Total effort: 139 Opus-5.5 hours.**
- P0: 6 h
- P1: 49 h
- P2: 54 h
- P3: 30 h

---

## 6. Proposed sequencing

**Next release (1.2.x / 1.3.0): about 55 h.**
1. REC-01 and REC-02 (P0, 6 h). These are user-visible robustness fixes, small and isolated.
2. REC-13 (2 h). Correct the map before moving the territory.
3. REC-04 (10 h), then REC-07 (5 h). The split makes the paging change a one-file edit.
4. REC-05 (12 h). This is independent and can run in parallel with step 3.
5. REC-03, then REC-15 (20 h). Do these if the owner approves the new package. Otherwise, defer them and add a test that compares the two CI/CD verdict implementations on shared fixtures, as a stop-gap.

**Later (1.4 / 2.0): about 84 h.**
- REC-09, then REC-06 (transport convergence; the axios removal fits a minor or major version boundary).
- REC-08, then REC-14 (dependency injection first, then the module system and test runner unification).
- REC-12, scheduled when large-instance mirror users appear.
- REC-10, together with REC-03.
- REC-11, at the next major version, if approved.

---

## 7. Open questions for the owner

1. **New foundation package.** Is an 18th lockstep package (`@syncrona/workspace`) acceptable to remove the core/MCP copy-paste? The alternative is to relax `consumers-are-siblings` so mcp-server may import a narrow `syncrona/workspace` subpath export.
2. **MCP and CLI pairing.** Should `@syncrona/mcp-server` declare `syncrona` as a peer dependency (the user installs both) or as a regular dependency (bundled)? This decides how REC-02 resolves the binary.
3. **axios retirement.** Is dropping axios in the CLI acceptable, given that corporate proxy and agent settings currently flow through axios defaults? A fetch/undici `ProxyAgent` would replace them.
4. **Plugin packages.** Are the 8 separate npm names a product requirement, for discoverability or because existing configs reference them? Or may they be consolidated at 2.0?
5. **Module system (AR9).** What is the target: ESM everywhere, or CJS packages kept for the MCP and plugin consumers?
6. **Mirror scale target.** What is the largest instance (row count) the mirror must sweep, and in what time? That sets REC-12's priority and default concurrency.
