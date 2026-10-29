# SyncroNow AI — current-state baseline (2026-10-29)

Baseline for the 2026-10-29 role reviews. The scope is the repository at `main` = `cce52b6`, with a clean working tree. Package version is 1.2.0. It was published to npm on 2026-10-19T21:38Z (2026-10-20 local time).

How this was gathered:
- Read-only. No test suite was executed.
- Test counts are file counts plus a `grep` of `it(`/`test(` calls, so they are approximate.
- LOC is `wc -l` over tracked `.ts`/`.js`/`.mjs`/`.cjs` source, excluding tests.
- Inferences are marked **[inference]**.
- "Internal notes" means the local-only `docs/ai/` and `WORKLOG.md`.

---

## 1. Product

### 1.1 What it is
SyncroNow AI is a CLI called `syncrona`. It is GPL-3.0, Node >= 22, and published as the npm package `syncrona` plus `@syncrona/*`.

It syncs **existing ServiceNow scoped applications as plain files** with a local editor and git, and adds:
- a local build pipeline (Babel/TS/Webpack/Sass plugins)
- an MCP server for AI agents
- an optional Fluent (`.now.ts`) tier
- a full-instance git mirror

Since 1.2.0 it is "Table API only" for normal sync (the IND-1..IND-9 independence work, ROADMAP v1.2.0 section ~`ROADMAP.md:526`). It no longer needs a companion scoped app on the instance.

### 1.2 CLI command surface
`packages/core/src/cliCommands.ts` (1014 lines) registers **27 commands**:

| Group | Commands |
|---|---|
| Sync | `dev` (`d`), `refresh` (`r`), `push [target]`, `download <scope>`, `init` (incl. `--new`), `repair`, `status` |
| Build | `build`, `deploy`, `docs` |
| Query and diagnostics | `query <table>`, `check-env`, `doctor`, `plugins`, `config <action>`, `completion` |
| Auth and instances | `login`, `logout`, `instances`, `use` |
| Jira | `jira`, `jira-login`, `jira-logout` |
| Platform drivers | `mirror <action>`, `cicd <action>`, `fluent <action> [topic]` |
| MCP | `mcp` |

- 14 registry entries declare `supportsDryRun`. The shared `--dry-run` contract is described in `CLAUDE.md` ("Shared option contracts") and is enforced by a registry test.
- Exit-code convention for `mirror`, `cicd` and `fluent`: 0 ok, 1 could-not-finish, 2 drift/findings/failures (`CLAUDE.md` command reference).

### 1.3 MCP server (`@syncrona/mcp-server`, bin `syncrona-mcp-server`)
- **63 tools**: grep of `packages/mcp-server/src/toolSchemas.ts` (2152 lines), matching the generated `docs/MCP_TOOLS.md` (1033 lines).
- Breakdown by prefix: `sync_*` 43, `sn_*` 17, `run_*` 2, `jira_*` 1.
- `TOOL_CONTRACT_VERSION` is 1.1.0. Tools declare `outputSchema` and return `structuredContent`. The contract is checked by `scripts/check-tool-contract`.
- High-blast-radius tools exist:
  - `run_workspace_command`
  - `run_node_code`
  - `sn_execute_background_script`
  - `sn_create_record`
  - `sn_autonomous_remediation_workflow`
- These are guarded by `safetyPolicy.ts` (993 lines), `endpointPolicy`, `createTablePolicy`, `inputValidation` and `audit.ts` (1018 lines). How robust that guarding is was not tested here. See §8.
- Stack: `@modelcontextprotocol/sdk` ^1.32.1, `zod` ^4.4.3, `undici` ^6.29.0.

### 1.4 Fluent tier (`@syncrona/fluent`, 1.2.0 published)
- Actions: `init`, `build`, `transform`, `pack`, `install`, `types` (`--native` from `sys_dictionary`), `dependencies`, `run`, `status`, `explain`, `move-to-app`.
- `@servicenow/sdk ~4.13` and `typescript >=5` are **optional peers**.
- There is a native engine (`--engine sdk|native`) for `build`, `pack`, `install` and `status`. The default is the SDK when installed, otherwise native.
- The largest file in the repo, `fluent/src/compiler/artefacts/atf/stepConfigs.ts` (2562 lines), belongs to the native compiler.
- Parts are mocked-only, never run against a live instance:
  - `fluent move-to-app` and the composite data-model layout (`ROADMAP.md` 🚧 marks; `ROADMAP.md:323` defines 🚧 as mocked).
  - API-key profiles are not supported in Fluent (`TODO.md:80`, SDK-F4 open; `docs/COMPARISON.md` "API key not in the fluent tier").

### 1.5 Mirror (`@syncrona/mirror`)
- `mirror init|sync|status|verify|report` sweeps a whole instance into a git tree.
- Supports sharding, `--reconcile` and `--verify-quiescent`.
- 15.6k src LOC.
- Design docs: `docs/design/mirror-architecture.md` (948), `full-instance-git-mirror.md` (669), `mirror-analyses.md` (453).

### 1.6 Positioning
Source: `docs/COMPARISON.md`, `docs/MIGRATING_FROM_NOW_SDK.md`.

| Alternative | Comparison |
|---|---|
| now-sdk / Fluent | syncrona works on existing non-Fluent apps without conversion (`COMPARISON.md` row 3). It supports multi-scope from one repo, a real local build pipeline and AI/MCP analysis. It also *drives* the SDK through `syncrona fluent`. |
| Studio + native Git | syncrona's claimed advantages are its own editor, CI/ATF driving, and MCP. |
| Self-admitted gaps | No first-party support or SLA. OAuth/SSO in MCP is "⏳" (`COMPARISON.md` table). |

- The project's stated strategic goal is to replace now-sdk for its users (internal notes). `MIGRATING_FROM_NOW_SDK.md` (251 lines) maps commands.
- Funding links: GitHub Sponsors, Ko-fi and Donatree badges in `README.md`, plus `.github/FUNDING.yml`.

---

## 2. Architecture

### 2.1 Packages
There are 17 workspace packages, versioned in lockstep through a changesets fixed group `[["syncrona","@syncrona/*"]]`.

| Package | src LOC | test files | test LOC | ~test cases | Internal deps |
|---|---:|---:|---:|---:|---|
| core (`syncrona`, bin `syncrona`) | 29,378 | 194 | 59,490 | ~2,620 | credential-store, jira, mirror, sn-transport, types |
| mcp-server | 22,196 | 172 | 40,985 | ~1,916 | credential-store, jira, redaction, sn-transport |
| fluent | 21,706 | 99 | 11,411 | ~663 | types (+ optional peers SDK, typescript) |
| mirror | 15,647 | 46 | 25,487 | ~953 | credential-store, redaction, sn-transport |
| sn-transport | 1,881 | 6 | 1,941 | ~154 | — (leaf) |
| jira | 1,619 | 9 | 2,379 | ~139 | credential-store |
| credential-store | 981 | 7 | 1,198 | ~78 | optional `@napi-rs/keyring` |
| redaction | 342 | 4 | 327 | ~24 | — (leaf) |
| types | `index.d.ts` 646 | 0 | — | — | — |
| 8 build plugins (babel-plugin 27, babel-plugin-remove-modules 187, babel-preset-servicenow 117, eslint-plugin 35, prettier-plugin 27, sass-plugin 28, typescript-plugin 237, webpack-plugin 244) | ~902 | 9 | small | — | — |

**Totals:** about 94.6k production LOC and about 144k test LOC, a test:prod ratio of about 1.5. There are about 5.5k test cases and 1,986 tracked files (`git ls-files | wc -l`).

Test density is uneven [inference from the table]:
- fluent has a test:src ratio of 0.53.
- core has 2.0 and mirror 1.6.

### 2.2 Layering
- `.dependency-cruiser.cjs` enforces these rules: `no-circular`, `foundation-no-consumers`, `types-is-leaf`, `redaction-is-leaf`, `mirror-no-core`, `fluent-no-core`, `consumers-are-siblings`, `plugins-are-leaves`. `scripts/depcruise-selftest.mjs` proves the rules actually fire.
- core does **not** depend on `mcp-server` or `fluent` at the package level:
  - `mcpCommand.ts:87-105` resolves the MCP entrypoint by path probing.
  - fluent is loaded optionally.
- Two HTTP stacks coexist:
  - core uses `axios` + `axios-rate-limit` (`snClient.ts`, 1420 lines).
  - mcp-server and the transport use `undici`/fetch.
  - `sn-transport` exists but core still carries its own client [inference: partial consolidation].
- Core dependencies: yargs 18, winston, inquirer, chokidar 5, dotenv 17.
- Credentials are stored with AES-256-GCM, plus the OS keychain via optional `@napi-rs/keyring` (`credential-store/src/index.ts`, 981 lines in a single file).

### 2.3 Module shape
- `packages/core/src` is **flat**: about 60 top-level files plus `flow/` and `tests/`.
- mcp-server has `handlers/` (23 files) and `analysis/` (8 files), plus large policy and schema modules, and its own `ARCHITECTURE.md`.
- mirror is organised by concern: catalog, config, derived, http, report, serialize, shards, status, sync, write.
- fluent: compiler, engine, build, install, pack, auth, uiSession, zip, recordXml.

### 2.4 Largest source files
Of 303 non-test source files, 23 exceed 800 lines.

| Lines | File |
|---:|---|
| 2,562 | `packages/fluent/src/compiler/artefacts/atf/stepConfigs.ts` |
| 2,518 | `packages/core/src/manifestBuilder.ts` |
| 2,298 | `packages/core/src/pushPipeline.ts` |
| 2,152 | `packages/mcp-server/src/toolSchemas.ts` |
| 1,510 | `packages/mcp-server/src/servicenowCore.ts` |
| 1,420 | `packages/core/src/snClient.ts` |
| 1,336 | `packages/core/src/fluentCommand.ts` |
| 1,300 | `packages/core/src/pushCommand.ts` |
| 1,150 | `packages/core/src/cicdCommand.ts` |
| 1,085 | `packages/core/src/repairCommand.ts` |
| 1,055 | `packages/core/src/downloadPipeline.ts` |
| 1,045 | `packages/mcp-server/src/analysis/scopeKnowledge.ts` |
| 1,035 | `packages/mirror/src/runMirrorCommand.ts` |
| 1,018 | `packages/mcp-server/src/audit.ts` |
| 1,014 | `packages/core/src/cliCommands.ts` |
| 993 | `packages/mcp-server/src/safetyPolicy.ts` |
| 981 | `packages/credential-store/src/index.ts` |
| 953 | `packages/mcp-server/src/handlers/insightCicdRun.ts` |
| 927 | `packages/mirror/src/write/writer.ts` |
| 882 | `packages/mcp-server/src/toolService.ts` |

---

## 3. Quality

### 3.1 Root gate
`npm run check` (root `package.json`) runs, in order:
1. `build`
2. `lint` (ESLint 10, `--max-warnings=0`, plus dependency-cruiser)
3. `test`
4. `coverage:gates`
5. `coverage:annotations`
6. `quality:all` (`SKIP_TESTS=1`)
7. `verify:pack`
8. `bench:guard` (25 ms budget)
9. `scan:secrets`

TypeScript is ~6.0.3.

### 3.2 Test runners
- Jest is used in most packages.
- **mcp-server runs `node:test` against compiled `dist/`**, so tests require a build first. The ts-jest migration (AR9) is deferred (`TODO.md:2217`).

### 3.3 Coverage floors (jest configs)

| Package | Floor (stmts/branches/funcs/lines) | Notes |
|---|---|---|
| core | 95/88/95/95 (`packages/core/jest.config.cjs:101-105`) | Measured 97.88/91.47/98.47/98.47 (internal notes). 39 per-file "measured" annotations, checked by `scripts/check-coverage-annotations.mjs`. |
| mirror | 100/100/100/100 | 20 `istanbul ignore` pragmas. Config comment says "25 suites (875 tests)" — stale (46 files / ~953 cases). |
| fluent | 100/100/100/100 | 7 pragmas. Comment says "12 suites (215 tests)" — stale (99 files / ~663 cases). |
| sn-transport | 98/95/100/98 | — |
| credential-store | 94/83/100/94 | — |
| jira | 95/80/95/95 | — |
| redaction | 100 | — |
| mcp-server | 90 lines / 80 branches | Gate in `scripts/check-coverage-gate`. |

### 3.4 Governance scripts
- **`packages/mcp-server/scripts/`:**
  - `quality-gates.sh`
  - `check-claims-drift`
  - `check-claude-docs-drift` (README/CLAUDE.md command alignment)
  - `check-docs-drift`
  - `check-tool-contract`
  - `check-coverage-gate`
  - `generate-tool-reference --check`
  - `stdio-fuzz.js`
  - `validate-release-checklist`
- **Root `scripts/`:**
  - `bench.mjs`
  - `check-coverage-annotations.mjs`
  - `check-source-text.mjs`
  - `depcruise-selftest.mjs`
  - `lock-race*.mjs`
  - `mutation-triage.mjs`
  - `scan-secrets.mjs`
  - `verify-pack-contents.mjs`

### 3.5 Mutation testing
- Stryker configs exist in core, mcp-server, credential-store and sn-transport. **All have `break: null`, and no workflow runs Stryker** (`docs/PRODUCT_STATE.md:224`). It is local-only and non-blocking.
- Last local core report, `packages/core/reports/mutation/core.json`, dated 2026-08-17, covers 5 files:
  - Killed 555, Timeout 85, Survived 110, NoCoverage 13 → **83.9 %**.
- The mcp-server policy modules are recorded in `TODO.md:1253`:
  - endpointPolicy 100 %
  - inputValidation 86.99 %
  - createTablePolicy 83.33 %
  - safetyPolicy 63.14 % → 94.90 % after the fix
- credential-store: 81.6 % (`ROADMAP.md:462`).
- An untracked 358 MB `reports/mutation/safetyPolicy-postfix.json` sits in the repo root.

---

## 4. CI/CD and release

### 4.1 `.github/workflows/ci.yml` (413 lines)
- **`check` job:**
  - Matrix: `ubuntu-latest` and `macos-latest`. Node comes from `.nvmrc` = **22 only**, with no Node 24 leg.
  - Steps:
    - `npm ci`
    - prod `npm audit` (moderate)
    - full audit (high)
    - low-severity report (non-blocking)
    - build, lint
    - 4 test steps
    - coverage gates and annotations
    - `quality:all`, `verify:pack`, `bench:guard`
    - `scan:secrets`
    - pack-install smoke
    - 7 Codecov uploads (`fail_ci_if_error: false`)
  - The `scan:secrets` step **skips on runners because gitleaks is not installed there**. It is compensated by the separate job below.
- **`windows` job:** `continue-on-error: true`, build and tests only. It is non-required.
- **`secret-scan` job:** `gitleaks-action` v3 with `fetch-depth: 0`.
- Hygiene: actions are SHA-pinned, `permissions: contents: read`, and concurrency cancel is enabled.
- **Drift:** the core coverage step name says 92/79/89/92, but the real floor is 95/88/95/95. Root `package.json:15` (`test:coverage:core` echo) has the same drift.

### 4.2 Other workflows
- **`codeql.yml`:** javascript-typescript on push/PR to `main`. It runs **only when the repo is public**.
- **`pages.yml`:** deploys the whole `docs/` directory on docs changes [the review reports therefore live in `reviews/` at the repo root, outside the Pages artifact].
- **`release.yml`** (174 lines):
  - Triggers: tag `v*` or `workflow_dispatch` (with `dry_run` defaulting to true).
  - Permissions: `contents: write`, `id-token: write`.
  - Runs `npm run check`, then a prod audit, then `npx changeset publish`.
  - Publishing uses a **long-lived `NPM_TOKEN`** with `NPM_CONFIG_PROVENANCE=true`. This gives provenance but is not npm OIDC trusted publishing.
  - After publishing it runs `git push origin --tags`.
  - **There is no concurrency guard.**
  - The `update-homebrew` job is gated on `vars.HOMEBREW_TAP_READY`. That variable is unset, and the tap repo does not exist (ROADMAP owner items).
- **`.github` contents:** `dependabot.yml`, `FUNDING.yml` and issue templates (bug, feature, config). No PR template and no CODEOWNERS file were found.

### 4.3 Release and history state
- **`main` has only 4 commits:**
  - `efe8b4f` 2026-10-19 "Initial commit: SyncroNow AI 1.2.0-beta.0" (history squashed)
  - `3319fe4` release
  - `14f8fdb` fix(ci)
  - `cce52b6` docs
- `git rev-list --count --all` = 135, because the old objects are reachable only through other refs.
- Commit hashes cited in ROADMAP, DONE and TODO (e.g. `8e460d2`) are **not ancestors of HEAD**.
- Tags: `v1.2.0` plus 17 per-package `@1.2.0` tags. **There are no `v1.0.0` or `v1.1.0` tags**, yet CHANGELOG compare links reference them.
- npm publish history (`npm view syncrona time`): 1.0.0 on 2026-08-25, 1.1.0 on 2026-10-13, 1.2.0 on 2026-10-19T21:38Z.
- Root `package.json` still says `"version": "0.9.0"`. It is private, but misleading.
- **8 open Dependabot branches (2026-10-20..27), all unmerged.** They include majors:
  - typescript 7.0.2
  - chalk 6.0.1
  - dotenv 18.0.8
  - `@napi-rs/keyring` 2.1.1
  - fast-check 4.10.2
  - dev minor-patch group
  - prod minor-patch group
  - github-actions

---

## 5. Docs and governance drift

**Docs inventory:**
- `docs/` holds 21 tracked files, plus `docs/assets` (4) and `docs/design` (4).
- Root docs: `README.md` 1,316 lines, `ROADMAP.md` 635, `TODO.md` 3,083 (224 KB), `DONE.md` 2,281, `CHANGELOG.md` 1,641, plus CONTRIBUTING, GOVERNANCE, SECURITY, SUPPORT, CODE_OF_CONDUCT and NOTICE.
- The docs drift gates check only the command tables and the claims they know about. They do not check version or status prose, as the table shows.

| # | Location | Claim | Reality |
|---|---|---|---|
| D1 | `SECURITY.md:13-14` | "pre-1.0 (0.x, alpha)" | 1.2.0 on npm |
| D2 | `ROADMAP.md:24` | Release-progress target `v1.1.0`, "current version 1.1.0". Last update cites unreachable `8e460d2`. | 1.2.0 shipped; no next target |
| D3 | `ROADMAP.md:59-62`, `:251`, `:258` | "Current version: 1.0.0", "today (v1.0.0)", "24 commands in 1.0.0" | 1.2.0, 27 commands |
| D4 | `ROADMAP.md:395`, `:411` | "14 packages", "all 13 have a README" | 17 packages |
| D5 | `ROADMAP.md:404-410` | release.yml "dormant until NPM_TOKEN + public repo" | Publishing is live (3 npm releases) |
| D6 | `ROADMAP.md:618-635`; "Last updated 2026-08-25" (~`:238`) | Cites 0.9.1 | Stale |
| D7 | `ROADMAP.md:526` | v1.2.0 section all ✅ | No v1.3/next milestone defined |
| D8 | `docs/COMPATIBILITY.md:30` | "Table API + scoped fallback" | Scoped path removed in 1.2.0 (IND work) |
| D9 | `docs/PRODUCT_STATE.md:3,12,13,21` | Updated 2026-08-25; "4942" tests; core floor 92/79/89/92; metrics snapshot 2026-06-12 at 70.3 % | ~5.5k cases; floor 95/88/95/95 |
| D10 | `docs/ENTERPRISE_READINESS.md:5`, `:89` | Status 2026-08-25; "with/without companion app" | Companion app gone in 1.2.0 |
| D11 | `docs/BUSINESS_ANALYSIS.md:5`, `:104`, `:157` | Updated 2026-08-17; cites 0.9.1 | Stale |
| D12 | `docs/ARCHITECTURE.md:3` | Updated 2026-08-17 | Predates IND-1..9 and mirror/fluent growth [inference] |
| D13 | `README.md:36-40` vs `ROADMAP.md:338` | README: `sync_fluent_build` mocked-only | ROADMAP: verified 2026-10-14 on a local SDK project |
| D14 | `README.md:22` | Emoji-laden legacy overview line | Off-tone with the rest of the README |
| D15 | `CHANGELOG.md:1577-1625` | Retains 2020-era entries from the legacy upstream (0.3.x–0.4.1) with third-party contributor handles | Conflicts with IND-8 "legacy names purged" |
| D16 | `CHANGELOG.md` link refs (~`:1627+`) | `[Unreleased]` compares `v1.1.0...HEAD`; no `[1.2.0]` link | Tags `v1.0.0`/`v1.1.0` absent |
| D17 | `TODO.md:1-17` | "Execution Policy: only active work"; goal "~9/10 as of 2026-07-13"; "23 CLI commands" | 258 `[x]` vs 8 `[ ]`; 27 commands |
| D18 | `TODO.md:3069` vs `ROADMAP.md:384` | BA6 brand fragmentation open | ROADMAP says it was decided |
| D19 | `ci.yml` step name, `package.json:15` | Core floor 92/79/89/92 | 95/88/95/95 |
| D20 | `packages/{fluent,mirror}/jest.config.cjs` comments | 12 suites/215 tests; 25 suites/875 tests | 99/46 test files |
| D21 | root `package.json` | `version: 0.9.0` | 1.2.0 |
| D22 | `docs/COMPATIBILITY.md:14-15,29` | Node 22 CI only; live-verified on Yokohama patch 13 only | Accurate but narrow; see §8 |

---

## 6. Roadmap state

- **Done:**
  - 1.0.0: first npm release, 2026-08-25.
  - 1.1.0: `push --create/--prune`, `cicd`, `fluent` tier, OAuth/API-key/mTLS login.
  - 1.2.0: Table-API-only independence IND-1..9, native Fluent engine, `init --new`, `query`, mirror.
  - Evidence: `CHANGELOG.md`, the `ROADMAP.md` v1.2.0 section and `DONE.md` (2,281 lines).
- **Open engineering items:**
  - SDK-F4, API-key profiles in Fluent (`TODO.md:80`).
  - AR9, mcp-server tests to ts-jest (`TODO.md:2217`, deferred).
  - Live E2E record-replay (G11).
  - Making the Windows job required, i.e. native Windows support.
  - SSO / authorization-code grant, including OAuth in MCP.
  - A ServiceNow compatibility matrix beyond Yokohama.
- **Mocked-only, never exercised live** (🚧 marks, `ROADMAP.md:323`):
  - `cicd install/publish/rollback`
  - `fluent move-to-app`
  - composite data-model layout
  - mutual TLS
- **Blocked on the owner** (🔒):
  - CLEAN live-record cleanup: `blocked-owner`, release progress 98.3 % (`ROADMAP.md:24` block).
  - IP/provenance legal sign-off, flagged "Hard gate" (`ROADMAP.md:375-378`).
  - Homebrew tap repo.
  - Support SLA.
  - KPI metrics (BA7, `TODO.md:3071`).
- **Business backlog:** all items are open and unstarted.
  - BA1 demand validation and interviews (`TODO.md:3033`, `:3049`).
  - BA2 pilots (`:3052`).
  - BA5 business model / bus factor 1 (`:3067`).
  - BA6 brand (`:3069`).
  - BA7 KPIs (`:3071`).
  - `docs/VALIDATION_INTERVIEWS.md` (81 lines) is a template [inference from its size].
- **Backlog themes** across TODO/ROADMAP: platform breadth (versions, Windows, SSO), live verification of mocked paths, test-infra consolidation (AR9, mutation in CI), and go-to-market (BA*, `docs/GO_TO_MARKET.md`).

---

## 7. Adoption signals (measured 2026-10-29)

- GitHub stars: **~3**.
- npm downloads: **~79 / month** for `syncrona`.

Against roughly 240k LOC (prod plus test) and 3 releases in 2 months, adoption is effectively pre-traction [inference]. No demand-validation evidence exists in the repo (BA1 unstarted).

---

## 8. Open questions and suspected weak spots

1. **Status prose is not trustworthy.** SECURITY, ROADMAP, PRODUCT_STATE, COMPATIBILITY, ENTERPRISE_READINESS and BUSINESS_ANALYSIS all describe 0.9/1.0/1.1-era states (D1–D12). The drift gates cover command tables only. Should version and status text be generated or gated?
2. **History reset.** `main` has 4 commits, every cited commit hash is unreachable, there are no v1.0.0/v1.1.0 tags, and the CHANGELOG links are broken (§4.3, D16). Audit trail and provenance claims are weakened. Interacts with the open IP/provenance legal gate (`ROADMAP.md:375-378`).
3. **Legacy-upstream residue** in `CHANGELOG.md:1577-1625`, including third-party handles, contradicts IND-8. Legal and brand risk while IP sign-off is still 🔒.
4. **No next release defined.** ROADMAP's release block still targets v1.1.0, and v1.2.0 is all ✅ (D2, D7). TODO violates its own "active work only" policy (D17). Planning artefacts total about 6k lines across TODO, DONE and ROADMAP.
5. **Market risk dominates engineering risk.** Adoption is ~3 stars and ~79 downloads/month, BA1/BA2/BA5/BA7 are unstarted, and the bus factor is 1 (`TODO.md:3033-3071`).
6. **Monolithic files and a flat core.** 23 files exceed 800 lines (`manifestBuilder.ts` 2,518, `pushPipeline.ts` 2,298, `toolSchemas.ts` 2,152), and `packages/core/src` has ~60 flat files. This affects review cost and agent context.
7. **Mutation testing is not in CI.** All configs have `break: null` and the last core run was 2026-08-17 (83.9 %, 5 files). `safetyPolicy` started at 63 %. Policy modules guarding `run_node_code`, `sn_execute_background_script` and autonomous remediation deserve a CI-enforced floor.
8. **Narrow platform matrix.** CI runs Node 22 only, with no Node 24. Windows is `continue-on-error`. Live verification covers only Yokohama p13 (`docs/COMPATIBILITY.md:29`). `cicd install/publish/rollback`, `fluent move-to-app` and mTLS are mocked-only.
9. **Supply-chain and release hardening.**
   - Publishing uses a long-lived `NPM_TOKEN`, not OIDC trusted publishing.
   - `release.yml` has no concurrency guard.
   - CodeQL runs only while the repo is public.
   - The in-gate `scan:secrets` skips on CI runners.
   - Codecov uploads are non-fatal.
   - 8 Dependabot PRs are unmerged, including TypeScript 7 and chalk 6 majors.
10. **Architecture duplication and test-infra split.** There are two HTTP stacks (axios in core vs undici in sn-transport/mcp-server). mcp-server tests need a prior build because they run against `dist` (AR9 deferred). Coverage floors are inconsistent: 100 % with ignore pragmas in mirror and fluent, 90/80 in mcp-server. Fluent's test:src ratio (0.53) is the lowest of the large packages.
11. **Smaller items:**
    - Root `package.json` version is 0.9.0 (D21).
    - The core coverage floor is mislabelled in CI and in `package.json` (D19).
    - Stale jest comments (D20).
    - A 358 MB untracked mutation report sits in the root.
    - `pages.yml` publishes all of `docs/`, which includes this review folder if it is committed.
    - README is 1,316 lines, with a mocked-only claim contradicted by ROADMAP (D13).
