# Architecture and modularity metrics — holistic analysis 2026-11-07

| | |
|---|---|
| Subject | `main` at `3086f15`, version 1.2.0, 17 npm workspaces under `packages/` |
| Date | 2026-11-07 |
| Lens | Size distribution, dependency graph and boundary enforcement, public API surface, duplication, core cohesion, plugin consolidation, `@syncrona/types` |
| Method | Offline measurements only: `wc -l`, `grep`, `node` scripts over the tree and over the `depcruise` JSON (`npx depcruise packages --include-only "^packages/([^/]+/src|types/)" --config .dependency-cruiser.cjs --no-progress --output-type json`), plus a re-run of the self-test fire-check. No instance calls, no `npm install`, no file in the repo modified. Intermediate JSON in the session scratchpad (`arch/sizes.json`, `arch/depcruise.json`, `arch/api-surface.json`). |
| Baseline | [`../2026-10-29/01-software-architect.md`](../2026-10-29/01-software-architect.md) (ARCH-01…14) and [`../2026-10-29/00-current-state.md`](../2026-10-29/00-current-state.md) §size tables; [`../2026-11-01/01-core-cli.md`](../2026-11-01/01-core-cli.md) CORE-08. |
| Not verified | External (npm) consumers of the `mirror`, `fluent` and `mcp-server` public APIs — "unused" below means unused inside this monorepo; runtime behaviour of any module; the 2026-10-29 test-LOC figures were produced with a different split rule and are not compared. |

## 1. Score: 6 / 10

The package graph is the right shape — foundations below, two consumers that never touch each other,
`redaction` a true leaf, no runtime cycle in 1,159 edges — and the code respects it today. What has
slipped is enforcement and follow-through: the dependency-cruiser gate both earlier reviews cite as a
strength sees no cross-package edge in the configuration CI runs (ARCH2-01), no ER-29 split has
started and every god file grew (ARCH2-02), there are five HTTP stacks rather than the documented two
(ARCH2-03), and the CI/CD domain is maintained twice, symbol for symbol (ARCH2-04).

## 2. Metrics

### 2.1 Size (production vs test)

Split rule: **test** = path contains `/test/`, `/tests/`, `/__tests__/` or `/fixtures/`, or name matches
`\.(test|spec)\.(ts|js|mjs|cjs)$`, or a jest config; `mcp-server/scripts/` counted separately; every
other `.ts/.js/.cjs/.mjs` under `packages/*` outside `node_modules`, `dist`, `coverage` = **production**
(`find … | xargs wc -l`, classified by a node script).

| Package | Prod files | Prod LOC | Test files | Test LOC | Test:prod | Prod LOC 2026-10-29 | Δ |
|---|---|---|---|---|---|---|---|
| core (`syncrona`) | 79 | 30,024 | 204 | 61,823 | 2.06 | 29,378 | +646 |
| mcp-server | 66 | 23,745 (+4,103 in `scripts/`) | 189 | 43,532 | 1.83 | 22,196 | +1,549 |
| fluent | 84 | 21,708 | 201 | 21,933 | 1.01 | 21,706 | +2 |
| mirror | 45 | 15,647 | 58 | 29,203 | 1.87 | 15,647 | 0 |
| sn-transport | 7 | 1,893 | 7 | 1,983 | 1.05 | 1,881 | +12 |
| jira | 10 | 1,619 | 10 | 2,409 | 1.49 | 1,619 | 0 |
| credential-store | 1 | 981 | 8 | 1,231 | 1.25 | 981 | 0 |
| types | 1 | 670 | 0 | 0 | — | 646 | +24 |
| redaction | 5 | 342 | 6 | 661 | 1.93 | 342 | 0 |
| 8 plugins together | 10 | 902 | 9 | 1,693 | 1.88 | ~902 | 0 |
| **Total** | **308** | **97,531** | **692** | **164,468** | **1.69** | ~94.6k | +2.9k |

**Production files over 800 lines — 24 (2026-10-29: 23), sorted:**

| Lines | File | Δ vs 2026-10-29 | Note |
|---|---|---|---|
| **2,562** | `fluent/src/compiler/artefacts/atf/stepConfigs.ts` | n/a | > 2,000; vendored MIT data table from SDK 4.13.6 (`:1-7`) |
| **2,549** | `core/src/manifestBuilder.ts` | +31 | > 2,000; ER-29 target |
| **2,375** | `core/src/pushPipeline.ts` | +77 | > 2,000; ER-29 target |
| **2,163** | `mcp-server/src/toolSchemas.ts` | +11 | > 2,000; declarative tool table (`MCP_TOOLS` `:2152`) |
| **1,534** | `mcp-server/src/servicenowCore.ts` | +24 | > 1,500 |
| 1,450 | `core/src/snClient.ts` | +30 | |
| 1,362 | `core/src/pushCommand.ts` | +62 | |
| 1,339 | `core/src/fluentCommand.ts` | 0 | |
| 1,150 | `core/src/cicdCommand.ts` | 0 | duplicate domain, ARCH2-04 |
| 1,087 | `mcp-server/src/safetyPolicy.ts` | +94 | fastest-growing |
| 1,085 | `core/src/repairCommand.ts` | 0 | |
| 1,060 | `core/src/downloadPipeline.ts` | 0 | |
| 1,046 | `core/src/cliCommands.ts` | +32 | |
| 1,045 | `mcp-server/src/analysis/scopeKnowledge.ts` | 0 | |
| 1,035 | `mirror/src/runMirrorCommand.ts` | 0 | |
| 1,018 | `mcp-server/src/audit.ts` | 0 | |
| 981 | `credential-store/src/index.ts` | 0 | whole package in one file |
| 953 | `mcp-server/src/handlers/insightCicdRun.ts` | 0 | duplicate domain, ARCH2-04 |
| 927 | `mirror/src/write/writer.ts` | 0 | |
| 887 | `mcp-server/src/toolService.ts` | 0 | |
| 864 | `fluent/src/compiler/artefacts/uiPageHtml.ts` | new | |
| 847 | `mcp-server/src/analysis/scopeDiscovery.ts` | new | |
| 811 | `mirror/src/http/client.ts` | 0 | |
| 802 | `core/src/config.ts` | new | crossed 800 |

**Verdict on ER-29 (CONFIRMED):** not landed — both targets grew (+31, +77), three files newly crossed
800, none left the list. Two of the four files over 2,000 are data tables and should be exempted, not split.

### 2.2 Dependency graph

`depcruise` on `main`: **308 modules, 1,159 edges, 0 violations** across 8 forbidden rules
(`no-circular`, `foundation-no-consumers`, `types-is-leaf`, `redaction-is-leaf`, `mirror-no-core`,
`fluent-no-core`, `consumers-are-siblings`, `plugins-are-leaves`; `.dependency-cruiser.cjs:36-121`).

| Package | Modules | Edges | Edges/module | Package | Modules | Edges |
|---|---|---|---|---|---|---|
| fluent | 84 | 294 | 3.5 | jira | 10 | 19 |
| core | 79 | 349 (38 to `types`) | 4.4 | sn-transport | 7 | 6 |
| mcp-server | 66 | 242 | 3.7 | redaction | 5 | 6 |
| mirror | 45 | 235 | 5.2 | babel-preset-servicenow | 3 | 2 |
| | | | | 9 single-file packages | 1 each | ≤ 1 |

**Cross-package edges (from `package.json` + `grep "from '@syncrona/…'"`, 20 package-level edges):**
core → types (38 files), sn-transport (10), credential-store (3), jira (1), mirror (1, lazy
`import("@syncrona/mirror")` at `mirrorCommand.ts:279`); mcp-server → credential-store (3),
sn-transport (3), redaction (2), jira (1); mirror → sn-transport (11), redaction (2),
credential-store (1); fluent → types (4); jira → credential-store (1); six plugins → types (1 each);
`babel-plugin-remove-modules` and `babel-preset-servicenow` import no `@syncrona` package. Core
reaches `@syncrona/fluent` only through the lazy loader (`fluentCommand.ts:220`) typed by
`SN.FluentModule`. **Caveat (CONFIRMED):** these edges are *absent* from the depcruise JSON — see
ARCH2-01.

**Fan-out top 10 (intra-package).** core: `pushPipeline` 22 (was 20), `commands` 22, `downloadPipeline`
20 (was 19), `cliCommands` 15, `manifestBuilder` 12, `pushCommand` 12, `wizard` 10, `repairCommand`
10, `flow/flowFiles` 9, `FileUtils` 7. mcp-server: `toolModules` 28, `index` 22, `publicApi` 22,
`toolService` 20, `handlers/insightToolHandlers` 12, `handlers/workflowHandlers` 9, `analysis` 7,
`handlers/serviceNowCrudHandlers` 7, `handlers/metadataAnalysisHandlers` 6, `scopeBootstrap` 6.

**Fan-in top 10.** core: `Logger` 37 (was 36), `snClient` 22 (was 21), `config` 19, `genericUtils` 13,
`commandHelpers` 13, `metaFields` 11, `flow/flowDocument` 11, `flatLayout` 8, `appUtils` 7,
`flow/flowReader` 7. mcp-server: `runtimeUtils` 26, `toolResponse` 26, `servicenowCore` 18,
`handlers/insightShared` 16, `analysis` 12, `safetyPolicy` 10, `sessionContext` 7, `runtimeConfig` 7,
`logger` 7, `policyConfig` 7.

**Cycles:** 0 runtime; 2 type-erased two-node cycles that `no-circular` deliberately ignores
(`viaOnly: { dependencyTypesNot: ["type-only"] }`): `core/src/cliCommands.ts:21` ↔
`completionCommand.ts:2` (type-only back edge) and `mcp-server/src/toolService.ts:65` ↔
`handlers/workflowHandlers.ts:2` (type-only back edge).

**Intra-core layering (CONFIRMED from the graph):** no foundation module (`snClient`, `config`,
`Logger`, `FileUtils`, `genericUtils`, `metaFields`, `flatLayout`, `auth`, `oauth`) and no pipeline
module (`pushPipeline`, `downloadPipeline`, `manifestBuilder`, `pushGuard`, `recordBaselines`) imports
a command module; `pushPipeline → downloadPipeline → manifestBuilder` is acyclic. The layers hold, but
no intra-package rule enforces them and the directory is flat (61 top-level files + `flow/`).

### 2.3 Public API surface

No package declares an `exports` field; all ship `main: ./dist/index.js` + `types: ./dist/index.d.ts`
except `types` (`main: index.d.ts`) and `mcp-server` (no `types` field). Symbols counted by walking
each `src/index.ts` (`export *` followed); "used" = imported by name from `@syncrona/<pkg>` in another
package's non-test source.

| Package | Index | Exported symbols | Used by other workspaces | Unused inside the monorepo |
|---|---|---|---|---|
| mirror | 28 × `export *` | 231 | 6 by name + 11 members via the lazy `engine.*` object (`mirrorCommand.ts`) | ≥ 214 (93 %) |
| sn-transport | 6 × `export *` + 12 direct | 97 | 58 (core, mcp-server, mirror) | 39 (40 %) |
| fluent | 8 × `export *` | 90 | 0 static; 16 through the `SN.FluentModule` port (`createFluentEngine`, `createFluentAuthResolver`, 14 `engine.*` methods) | n/a (port-mediated) |
| mcp-server (`publicApi.ts`) | 1 × `export *` from `index.ts:67` | 88 | 0 in the monorepo (external programmatic API) | n/a |
| credential-store | 34 direct (single file) | 34 | 12 (core, mcp-server, jira, mirror) | 22 (65 %) |
| jira | `export *` + 10 named | 26 | 13 (core, mcp-server) | 13 (50 %) |
| redaction | 3 named | 6 | 4 (mcp-server, mirror) | 2 |
| core | bin only (`index.ts` = 8 lines, `init()`) | 0 | — | — |
| types | 2 namespaces (`Sync` `:17`, `SN` `:372`), 64 declarations | 64 | 11 symbols carry the load: `SN.AppManifest` 166 refs, `SN.File` 94, `SN.MissingFileTableMap` 72, `SN.TableMap` 42, `SN.MetaRecord` 21, `SN.FileType` 20 … | — |

### 2.4 Duplication candidates (CONFIRMED by `grep -n`)

| Theme | Copies | Locations |
|---|---|---|
| HTTP stack | **5** (docs say 2: `docs/ARCHITECTURE.md:89`, `:327`) | axios `core/src/snClient.ts` (1,450); undici fetch `mcp-server/src/servicenowCore.ts` (1,534); fetch `mirror/src/http/client.ts` (811); fetch `fluent/src/auth.ts`, `uiSession.ts`, `install.ts` (7 call sites, own cookie jar `uiSession.ts:46-57`, own `Bearer` header `install.ts:195`); fetch `jira/src/client.ts` (own `sleep` `:82`, `retryAfterMs` `:91`). Only the first three call `sn-transport`'s `computeRetryDelay` (`snClient.ts:239`, `servicenowCore.ts:1085`, `client.ts:687`); fluent and jira depend on no transport package at all. |
| CI/CD domain | 2 files, **16 same-named symbols** | `core/src/cicdCommand.ts` vs `mcp-server/src/handlers/insightCicdRun.ts`: `extractCicdErrorMessage` 32/22, `ATF_PASSING_STATUSES` 51/49, `setParam` 227/133, `appIdentity` 236/162, `statusLabel` 439/242, `CICD_MAX_POLL_FAILURES` 449/488, `isNetworkError` 464/497, `isTransientPollError` 485/518, `pollProgress` 606/533, `ATF_FAILING_STATUSES` 696/274, `strictAtfCount` 717/247, `atfSuiteVerdict` 736/314, `atfTestVerdict` 752/330, `trackerLinksAtfResult` 780/343, `atfKindMismatchHint` 788/603, `fetchAtfOutcome` 808/619 |
| `mapWithConcurrency` | 4 | `core/src/manifestBuilder.ts:80`, `downloadPipeline.ts:53`, `pushPipeline.ts:681`, `mcp-server/src/analysis/scopeDiscovery.ts:492` |
| `sleep` | 5 (+ `wait` in `core/src/genericUtils`) | `core/src/pushCommand.ts:376`, `jira/src/client.ts:82`, `mcp-server/src/gracefulShutdown.ts:64`, `handlers/insightCicdRun.ts:353`, `servicenowCore.ts:1009` |
| chunking | 7 | `core/src/genericUtils.ts:90` (`chunkArr`), `manifestBuilder.ts:1546` (`chunkArray`), `fluentNativeTypes.ts:110`, `fluent/src/compiler/attachment.ts:48`, inline slices `flow/playbookReader.ts:58`, `flow/workflowReader.ts:92`, `pushGuard.ts:86` |
| `sync.config.js` discovery | 8 `path.join` sites | core `appCreator.ts:293`, `commands.ts:52`, `wizard.ts:304`, `commandHelpers.ts:165`, `config.ts:115`, `config.ts:580`; mcp-server `workspaceLayout.ts:60`, `scopeBootstrap.ts:73` |
| `.env` reading | 5 | core `envFile.ts:30` and `wizard.ts:286` (`dotenv.parse`), `bootstrap.ts:160` (`dotenv.config`), `config.ts:623`; mcp-server `servicenowCore.ts:706` re-implements dotenv quoting by hand (`:674-675`) |
| File-layout knowledge (`FLAT_FIELD_SEPARATOR`, folder names) | 16 files, 3 packages (PLAUSIBLE — files located, logic not diffed) | 14 in core, `mcp-server/src/workspaceLayout.ts`, `fluent/src/compiler/artefacts/uiPageHtml.ts` |

## 3. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| ARCH2-01 | HIGH | CONFIRMED | The boundary gate cannot see cross-package edges: `lint:boundaries` passes `--include-only "^packages/([^/]+/src\|types/)"`, every `@syncrona/<pkg>` import resolves to `packages/<pkg>/dist/index.js`, and the glob drops those edges before the rules run | Same three files cruised with and without the glob: without it `mirrorCommand.ts → @syncrona/mirror => packages/mirror/dist/index.js` is recorded, with it the edge is gone. Re-running the self-test's `findUnfiredRules` with the glob added to the options leaves **7 of 8 rules unfired** (all but `no-circular`); the shipped self-test passes because `loadCruiseOptions()` (`scripts/depcruise-selftest.mjs:61-64`) returns `config.options`, which has no `includeOnly` — the exact gap its own comment warns about (`:23-25`). Only `redaction` has a manifest-level test (`redaction/test/packageContract.test.ts:18-30`); `eslint.config.mjs` has 0 `no-restricted-imports` | A `mirror → syncrona`, `fluent → syncrona`, `core ↔ mcp-server` or `credential-store → syncrona` import passes CI today. The "dependency-cruiser boundaries with 0 violations" strength in the 2026-10-29 and 2026-11-01 reviews is unproven for every cross-package rule; the ports-and-adapters story is documented and currently true, but not enforced |
| ARCH2-02 | HIGH | CONFIRMED | ER-29 has not started; all god files grew | §2.1: `manifestBuilder` 2,549 (+31), `pushPipeline` 2,375 (+77), `pushCommand` 1,362 (+62), `safetyPolicy` 1,087 (+94), `cliCommands` 1,046 (+32), `snClient` 1,450 (+30); 24 files > 800 (was 23) | Every push/manifest fix lands in a 2,400–2,500-line file with fan-out 12–22; `jest.unstable_mockModule` calls in core tests rose 501 → 532, 25 of them mocking `manifestBuilder.js` |
| ARCH2-03 | MEDIUM | CONFIRMED | Five HTTP stacks, not the documented two; `fluent` and `jira` bypass `sn-transport` | §2.4 row 1; `docs/ARCHITECTURE.md:89` "Two HTTP clients by design", `:327` "Both HTTP clients consume sn-transport"; `fluent/package.json` and `jira/package.json` depend on no transport package | Retry, `Retry-After` and error-class semantics differ per stack; ER-39 (28 h) is scoped to two stacks and will miss two |
| ARCH2-04 | MEDIUM | CONFIRMED | CI/CD domain maintained twice, symbol for symbol | §2.4 row 2: 16 identically named functions/constants with line pairs | A status-mapping or verdict fix must be applied twice; the pair is 2,103 lines for one domain. ER-30 holds the fix behind 2.0 |
| ARCH2-05 | MEDIUM | CONFIRMED | API surfaces far wider than consumption; no `exports` field anywhere | §2.3: `mirror` 231 exported / ≤ 17 used, `sn-transport` 97 / 58, `credential-store` 34 / 12, `jira` 26 / 13; 0 of 17 `package.json` files declare `exports`; `mcp-server` lacks `types` | Every internal helper is public API under the lockstep version; deep imports of `dist/*` are reachable; narrowing later is a breaking change, so the surface only grows |
| ARCH2-06 | LOW | CONFIRMED | Two type-erased cycles tolerated by `no-circular` | `cliCommands.ts:21` ↔ `completionCommand.ts:2`; `toolService.ts:65` ↔ `handlers/workflowHandlers.ts:2` | Harmless at runtime; both are the registry importing a member that imports the registry's type — a shared types module removes them |
| ARCH2-07 | MEDIUM | CONFIRMED | Utility and discovery duplication across and inside packages | §2.4 rows 3–7: `mapWithConcurrency` × 4, `sleep` × 5, chunking × 7, `sync.config.js` join × 8, `.env` parsing × 5 (one hand-rolled) | Behavioural drift (e.g. the mcp-server dotenv re-implementation at `servicenowCore.ts:674-706`); each copy is tested separately |
| ARCH2-08 | LOW | CONFIRMED | Core's layers exist in the doc, not in the tree | 61 flat files + `flow/`; 13 `*Command*` modules = 10,007 LOC beside pipelines and foundations; `docs/ARCHITECTURE.md:117-124` names the layers; graph check §2.2 shows they are respected; no intra-package depcruise rule | A new contributor cannot tell command from pipeline from foundation by path; the discipline survives by habit |
| ARCH2-09 | LOW | CONFIRMED | 8 plugin packages = 0.9 % of production code, 47 % of the publish surface | §2.1: 902 LOC in 10 files; 17 `CHANGELOG.md`, 17 × `"version": "1.2.0"` (`.changeset/config.json` `fixed: [["syncrona","@syncrona/*"]]`), 8 workspaces in `test:plugins`, `scripts/verify-pack-contents.mjs` (380 lines); core knows 6 of them only as catalog strings (`pluginCatalog.ts:23-54`); `babel-plugin-remove-modules` and `babel-preset-servicenow` are referenced by no source file | Every release packs and publishes 8 tarballs whose content rarely changes; ER-47 (consolidate) is justified on cost alone |
| ARCH2-10 | LOW | CONFIRMED | `@syncrona/types` is a 670-line hand-written `.d.ts` with no compile check against the runtime | `types/index.d.ts` 64 declarations; `tsconfig.json` `files: ["index.d.ts"]` emits only build info; 0 tests; it also defines the runtime ports `SN.FluentModule`/`SN.FluentEngine` (10–12 refs each) | Still necessary (it is the only coupling between core and the lazily loaded `fluent`), but a drift between the port and `createFluentEngine` is caught only when core happens to call the changed member |

## 4. Detailed findings

### ARCH2-01 — the boundary gate is blind to cross-package edges

`package.json:29` runs `depcruise packages --include-only "^packages/([^/]+/src|types/)"`. The REV-139
comments (`.dependency-cruiser.cjs:122-131`) correctly say a sibling import resolves to
`packages/<pkg>/dist/index.js` and that the rules match that resolved path — but `--include-only`
filters by resolved path *before* the rules run, and `dist/` does not match `src`. Measured: cruising
`core/src/mirrorCommand.ts`, `mirror/src/http/client.ts`, `core/src/snClient.ts` without the glob
yields 76 modules with edges `@syncrona/mirror => packages/mirror/dist/index.js`,
`@syncrona/sn-transport => …/dist/index.js`, `@syncrona/credential-store => …/dist/index.js`; with
the glob, 57 modules and none of them. The full-tree JSON holds only `@syncrona/types =>
packages/types/index.d.ts` edges (41 + 7 type-only). The self-test's fire-check (`findUnfiredRules`,
`scripts/depcruise-selftest.mjs:20-55`) uses `loadCruiseOptions()` = `config.options`, which has no
`includeOnly`; adding the glob to those options leaves the seven cross-package rules unfired. Fix:
move the glob into `options.includeOnly` so the CLI and the self-test share one filter, widen it to
keep sibling entry points (e.g. `^packages/([^/]+/(src|dist/index\.(js|d\.ts))|types/)`), and assert
in the self-test that `cruiseWorkspaceSources` and `findUnfiredRules` run with identical options.

### ARCH2-02 — ER-29 split plan, measured against the current seams

`manifestBuilder.ts` (2,549; 9 exports, 8 used elsewhere; 44 test files reference it, 25 mock it) — keep the file as a facade and extract, in dependency order:

1. `manifest/tableApi.ts` (~150): `:50-190` — `TableAPIRecord`, `mapWithConcurrency` (→ `genericUtils`), `tableAPIGetAllRows`, `withStableOrder`, `isTableSkippableError`, `extractResult`.
2. `manifest/scopeTables.ts` (~230): `:231-410` — `getScopeId`, `filterUniqueTableNames`, `getTableNamesInScope/FromDbObject/FromDictionary`.
3. `manifest/columnTypes.ts` (~450): `:412-856` — dictionary column typing, include/meta-field warnings, `getFileFieldsForTable`, `getTextFieldsForTable`.
4. `manifest/tableMetaFields.ts` (~210): `:857-1065` — `getMetaFieldsForTable` and its unsafe/unreadable filters.
5. `manifest/tableHierarchy.ts` (~130): `:1066-1191` — parent cache, `readTableHierarchy`, `resetTableHierarchyCache`.
6. `manifest/recordEnumeration.ts` (~820): `:1192-2015` — `buildRecordName`, `getRecordsForTable`, scoping (`:1570-1798`), `enumerateTable(s)`.
7. `manifestBuilder.ts` (~540): `:2017-2549` — `buildManifestFromTableAPI`, `discoverTableMetaFields`, `buildBulkDownloadFromTableAPI`, `listAppsFromTableAPI`.

Direction: 7 → 6 → {2, 3, 4, 5} → 1 → `snClient`/`config`. Approx. 5 h.

`pushPipeline.ts` (2,375; 39 exports, 22 used elsewhere; 10 test files, 0 mocks) — the file already carries section banners at `:933` (create) and `:1951` (prune):

1. `push/appFiles.ts` (~360): `:69-430` — `groupAppFiles`, `getAppFileListWithCandidates`, `expandCompositeDocuments`, `getAppFileList`.
2. `push/recordBuild.ts` (~240): `:431-669` — `buildRec`, `expandMetaSidecar`, `withoutUnchangedMetaColumns`, `sendRecordUpdate`.
3. `push/pushFiles.ts` (~260): `:670-932` — concurrency, `pushRecordStages`, `pushFiles`, `guardBeforePush`, `saveBaselines`, `mapInCompositeTiers`.
4. `push/createRecords.ts` (~1,020): `:933-1950`.
5. `push/pruneRecords.ts` (~370): `:1951-2320`.
6. `push/buildFiles.ts` (~55): `:2321-2375`.

Direction: `pushCommand` → facade → {4, 5} → 3 → 2 → 1 → `downloadPipeline`/`manifestBuilder`.
Approx. 4 h. Both facades keep the import paths the 54 referencing test files use.

### ARCH2-04 / ARCH2-05 — CI/CD domain and API surface

The 16 shared CI/CD symbols depend only on a "GET/POST JSON with auth" port and on `sn-transport`
helpers both files already import; they fit `sn-transport` today, without the `@syncrona/workspace`
half of ER-30, leaving ~400- and ~350-line CLI / tool adapters behind. On surface:
`mirror/src/index.ts:4-31` re-exports 28 modules wholesale while core uses 17 members; `sn-transport`
exports 39 symbols nobody imports (`RETRY_BASE_DELAY_MS`, `TABLE_API_BASE`, every `CreateTable*`
option type). Adding `exports` that mirrors today's `main` is non-breaking; narrowing is a 2.0 change.

## 5. Recommendations

| # | Recommendation | Item | Est h (Opus 5.5) |
|---|---|---|---|
| R-01 | Share one `includeOnly` between `lint:boundaries` and the self-test fire-check; widen it to the sibling `dist/index.*` entry points; assert identical options in the self-test (ARCH2-01) | **new ER-61** "boundary gate sees cross-package edges" | 2 |
| R-02 | Extract `manifestBuilder.ts` into `manifest/` per §4 plan, facade kept (ARCH2-02) | extends ER-29 | 5 of 17 |
| R-03 | Extract `pushPipeline.ts` into `push/` per §4 plan, facade kept (ARCH2-02) | extends ER-29 | 4 of 17 |
| R-04 | Group core into `commands/`, `pipeline/`, `instance/`, `workspace/`, `flow/` and add one intra-core depcruise rule `core-layers` (foundation ↛ pipeline ↛ command) (ARCH2-08) | extends ER-29 | 3 of 17 |
| R-05 | Hoist `mapWithConcurrency`, `sleep`/`wait`, `chunk*` into `genericUtils` (core) and `sn-transport` (shared); one `sync.config.js`/`.env` locator per package (ARCH2-07) | extends ER-29 (core) / ER-30 (cross-package) | 2 |
| R-06 | Move the 16-symbol CI/CD domain into `sn-transport` now; leave `@syncrona/workspace` in 2.0 (ARCH2-04) | split ER-30: domain half → v1.x | 8 of 20 |
| R-07 | Put `fluent` and `jira` on `sn-transport` retry/auth helpers; rewrite `docs/ARCHITECTURE.md:89`, `:327` to name five stacks and the target (ARCH2-03) | extends ER-39 (+ ER-56 docs) | 4 |
| R-08 | Add `exports` (and `types` for mcp-server) to all 17 manifests matching today's entry points; list the 2.0 narrowing of `mirror`/`sn-transport` indexes (ARCH2-05) | **new ER-62** "package exports" | 3 |
| R-09 | Move `CliCommandModule` and `UnifiedTaskType` into types-only modules (ARCH2-06) | extends ER-29 | 0.5 |
| R-10 | Compile-check `types/index.d.ts` against the runtime: a type-level test in core that assigns `createFluentEngine` to `SN.FluentModule` and the manifest builder's output to `SN.AppManifest` (ARCH2-10) | **new ER-63** | 2 |
| R-11 | Size-lint exemption list for vendored/declarative tables (`stepConfigs.ts`, `toolSchemas.ts`); confirm ER-47 scope and add deprecating the two orphan babel packages on npm to it (ARCH2-09) | ER-29 note / ER-47 | 0.5 |

Total 34 h, of which 12.5 h sit inside ER-29's existing 17 h, 8 h inside ER-30's 20 h, 4 h inside
ER-39's 28 h; 7.5 h is new (R-01, R-08, R-10, R-11).

## 6. Open questions for the owner

- R-01: widen `--include-only`, or drop it for `options.exclude` + `doNotFollow` (npm externals then
  appear as leaves in the JSON, harmless)? Which gate output do you want?
- Pull the CI/CD domain half of ER-30 into v1.3/v1.4 (R-06), or keep it locked behind 2.0?
- Is a 2.0 narrowing of `mirror`'s 231-symbol surface acceptable, or is the wide engine API intended?
- ER-47: deprecate the two orphan babel packages on npm before folding them, or fold silently in 2.0?

## 7. Handling notes

- Every figure comes from a command run on `main` at `3086f15` on 2026-11-07, named inline; the
  session scratchpad holds `arch/sizes.json`, `arch/depcruise.json`, `arch/one-nofilter.json` /
  `arch/one-filter.json` and `arch/firecheck.mjs` (ARCH2-01), `arch/api-surface.json`.
- `depcruise` exited 0 with 0 violations in both filtered and unfiltered runs; ARCH2-01 is about
  visibility, not a violation present today.
- Test LOC is not compared with 2026-10-29 (different split rule: fluent 99 vs 201 test files);
  production LOC is compared like for like. "Unused" in §2.3 is monorepo-internal only.
- No repository file was modified; `npm run check` was not run.
