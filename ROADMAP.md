# SyncroNow AI Roadmap

SyncroNow AI is a local-first CLI + AI (MCP) toolchain for ServiceNow scoped-app
development — *"treat ServiceNow code like real application code: versioned,
testable, automatable, and AI-analyzable, from your own editor."*

This roadmap captures where the project is, what is committed next, and which
items are blocked on owner decisions rather than engineering. It is derived from
the internal tracking docs ([`TODO`](TODO), [`DONE`](DONE),
[`docs/ENTERPRISE_READINESS.md`](docs/ENTERPRISE_READINESS.md),
[`docs/PRODUCT_STATE.md`](docs/PRODUCT_STATE.md),
[`docs/BUSINESS_ANALYSIS.md`](docs/BUSINESS_ANALYSIS.md)) and is the
human-facing summary of them.

> **Expert review 2026-10-29.** An eight-role senior review of 1.2.0 produced a
> consolidated, prioritized plan (`ER-01`…`ER-51`, about 428 h). See
> [Expert review 2026-10-29 — consolidated plan](#expert-review-2026-10-29--consolidated-plan)
> and the full reports in [`reviews/2026-10-29/`](reviews/2026-10-29/README.md).
>
> **Holistic analysis 2026-11-01.** A read-only re-read after the P0 work landed found the
> guards' unguarded doors and the CI/docs gaps that still block the v1.3.0 exit criteria; it adds
> `ER-52`…`ER-59` (35.5 h, of which 23.5 h in v1.3.0). See
> [Holistic analysis 2026-11-01 — follow-up plan](#holistic-analysis-2026-11-01--follow-up-plan)
> and the reports in [`reviews/2026-11-01/`](reviews/2026-11-01/README.md).
>
> **Holistic analysis 2026-11-07.** Six new lenses (security threat model, QA architecture,
> architecture metrics, ServiceNow platform, dependencies and supply chain, product/DX funnel)
> over the same `main` found no HIGH security issue, but a boundary gate blind to cross-package
> edges, brownfield workspaces that never gain baselines, an unguarded `deploy`, an unreadable
> KPI and a lockfile that pins versions without content hashes; it adds `ER-60`…`ER-74` (33 h,
> of which 10 h in v1.3.0) and a three-lane plan. See
> [Holistic analysis 2026-11-07 — delivery plan](#holistic-analysis-2026-11-07--delivery-plan)
> and the reports in [`reviews/2026-11-07/`](reviews/2026-11-07/README.md).

<!-- release-progress:begin -->
## Release progress (Opus 5.5 hours)

> Maintained by the `%-relase-opus-5-5-persentage` skill. Unit: wall-clock hours
> of one autonomous Opus 5.5 session at this project's gate standard.
> Numbers are computed by the skill's script from the table below.

| | |
|---|---|
| Release target | `v1.3.0` — "Brownfield & safe-by-default" (current version `1.2.0`, published 2026-10-20) |
| Progress | **92.0 %** — 173 h of 188 h earned |
| Remaining | **15 h** Opus 5.5 (1.5 h deferred on ER-21, 13.5 h blocked, 0 h authorized now) |
| Blocked by | owner: personal PDIs on two release families (ER-28), 5 interviews and 1 pilot (ER-35), deferred repository protection changes (ER-53), the go to tag and publish (REL) |
| Calibration | ER estimates from the 2026-10-29 expert review; ER-01…ER-08 and ER-12…ER-16 landed 2026-10-29…10-30 roughly on estimate (one item per session, 1–10 h each) |
| Updated | 2026-12-19 at `6307236a` |

| ID | Item | Source | Status | Est h |
|---|---|---|---|---|
| ER-01 | Out-of-band human approval for destructive and exec MCP tools | ROADMAP ER table, P0 | `done` | 8 |
| ER-02 | Interpreter gating, path containment and secret-file deny list in `run_workspace_command` | ROADMAP ER table, P0 | `done` | 7 |
| ER-03 | Close the `sync_refresh` gate bypass | ROADMAP ER table, P0 | `done` | 1 |
| ER-04 | MCP tool annotations for all tools | ROADMAP ER table, P0 | `done` | 2 |
| ER-05 | Tool-output protection: denylist, redaction, untrusted-content fencing | ROADMAP ER table, P0 | `done` | 7 |
| ER-06 | Safe-by-default MCP surface (auto-pull off, scope allowlist, production refusal, `core` toolset) | ROADMAP ER table, P0 | `done` | 10 |
| ER-07 | Optimistic concurrency and scope re-verification on push | ROADMAP ER table, P0 | `done` | 10 |
| ER-08 | Update-set guard and the preference-race fix | ROADMAP ER table, P0 | `done` | 9 |
| ER-09 | Release guards: tag/version/branch checks before publish | ROADMAP ER table, P0 | `done` | 2 |
| ER-10 | Status truth across the status docs plus a drift gate | ROADMAP ER table, P0 | `done` | 5 |
| ER-11 | IP/provenance dossier and trademark check (engineering part; owner files the evidence bundle) | ROADMAP ER table, P0 | `done` | 4 |
| ER-12 | Side-effect-free `--help` | ROADMAP ER table, P0 | `done` | 3 |
| ER-13 | `init` for every auth method, no secrets in `.env` | ROADMAP ER table, P0 | `done` | 4 |
| ER-14 | Incremental mutation testing in CI; pinned mass-delete boundary | ROADMAP ER table, P0 | `done` | 5 |
| ER-15 | CLI end-to-end tests for destructive paths | ROADMAP ER table, P0 | `done` | 6 |
| ER-16 | MCP retry honours `Retry-After`; pinned CLI version for the MCP server | ROADMAP ER table, P0 | `done` | 6 |
| ER-17 | Define v1.3.0 and the scope tiers (Core / Supported / Experimental) | ROADMAP ER table, P1 | `done` | 4 |
| ER-18 | One positioning message; README first screen | ROADMAP ER table, P1 | `done` | 5 |
| ER-19 | Split release jobs, npm OIDC trusted publishing, runbook, rulesets (owner applies the npm/GitHub settings) | ROADMAP ER table, P1 | `done` | 7.5 |
| ER-20 | Node 24 support and CI legs | ROADMAP ER table, P1 | `done` | 4 |
| ER-21 | Dependabot cooldown pinned. Group PRs and automatic merging deferred by owner | ROADMAP ER table, P1 | `partial:25` | 2 |
| ER-24 | Consent before `init` edits MCP client configs; MCP quickstart | ROADMAP ER table, P1 | `done` | 7 |
| ER-25 | Credential hardening | ROADMAP ER table, P1 | `done` | 6.5 |
| ER-28 | Live re-verification on personal PDIs across two release families | ROADMAP ER table, P1; D6 | `blocked-owner` | 10 |
| ER-31 | Error UX: shared missing-credentials error; error-first usage | ROADMAP ER table, P1 | `done` | 5 |
| ER-32 | Changelog repair | ROADMAP ER table, P1 | `done` | 2.5 |
| ER-33 | Curate the GitHub Pages artifact | ROADMAP ER table, P1; D8 | `done` | 3 |
| ER-35 | Demand validation: 5 interviews and 1 pilot (the kit is engineering work; the interviews are the owner's) | ROADMAP ER table, P1; D11 | `blocked-owner` | 2 |
| ER-37 | CAB pack: write footprint, endpoints, role matrix, readiness docs | ROADMAP ER table, P1 | `done` | 6 |
| ER-52 | Break the CI audit deadlock: lockfile refresh for the 8 in-range advisories; `npm audit` after build and tests in `ci.yml` and `release.yml` | Holistic analysis 2026-11-01, OPS-01 | `done` | 2 |
| ER-53 | Apply repository protection (`scripts/apply-repo-protection.sh`: rulesets, strict checks, admins, no force-push, `v*` tags, `dco`) (deferred to preserve direct pushes). Questions go to Issues | Holistic analysis 2026-11-01, OPS-03/04; D13 | `blocked-owner` | 0.5 |
| ER-54 | Push-safety follow-ups: conflict-aware prune after the guard, per-tier baselines, `dev` preflight, lock before planning, unified exit 130, no hard `process.exit` | Holistic analysis 2026-11-01, CORE-01…06 | `done` | 9 |
| ER-55 | MCP scope binding and fail-closed approval: `allowedScopes` on every write, background-script scope, production implies required approval, classify `query`/`logout`/`use`/`config`/`mirror` | Holistic analysis 2026-11-01, MCP-01…04 | `done` | 8 |
| ER-56 | Docs truth: drift gate for unsourced test/coverage/advisory numbers; fix the thirteen stale passages; push diagram; `release.yml` header; mcp README | Holistic analysis 2026-11-01, OPS-10 | `done` | 4 |
| ER-64 | Refuse `global` as a project scope with an explicit message in `init`, `refresh` and `push` | Holistic analysis 2026-11-07, SNP-02 | `done` | 1 |
| ER-67 | Stryker mutate lists cover `humanApproval.ts`, `policyConfig.ts`, `Watcher.ts`, `pushCommand.ts` and the full prune range. All six score floors enforced | Holistic analysis 2026-11-07, QA2-03 | `done` | 1 |
| ER-69 | Funnel instrumentation: last-month downloads for all four packages, referrers and paths, manual KPI fields, one KPI sheet, validation-kit fixes | Holistic analysis 2026-11-07, PDX-01/02/06 | `done` | 4 |
| ER-70 | `deploy` goes through the push guard (scope, update set, lock, read-before-write); explicit WARN or `--ci` refusal when conflict detection is inactive | Holistic analysis 2026-11-07, SEC2-05/06 | `done` | 2.5 |
| ER-71 | Lockfile gate in `npm run check`: fails when a non-link `package-lock.json` entry lacks `integrity` or an optional platform-binding set is incomplete | Holistic analysis 2026-11-07, DEP-03/04 | `done` | 1.5 |
| REL | Tag `v1.3.0` and publish through the guarded release workflow | ROADMAP "v1.3.0" section | `blocked-owner` | 1 |

### History
- 2026-10-13 `5b7fe49` — 87.4 %, 14.5 h left (first run; target `v1.1.0`; SDK-F4 API-key in the Fluent tier left out of the target per plan Q8 — 1.1.0 refuses session-only actions)
- 2026-10-13 `484f74f` — 98.3 %, 2 h left (+10.9 pp; SDK-F1, CAVEAT, REL-PREP, REL done — `v1.1.0` published to npm after two coverage-annotation fixes for ubuntu V8 readings; only the instance cleanup remains, owner-blocked)
- 2026-10-14 `58e3438` — 98.3 %, 2 h left (±0 pp; `484f74f` no longer on main after a peer history rewrite. Work since then is post-release and outside the `v1.1.0` target: MCP/core review rounds 17–23, the Fluent build diagnostics fix, the non-required Windows CI job and coverage-annotation re-recordings, now nine pending changesets. The roadmap names no next release yet, so the target stays `v1.1.0`. CLEAN is still owner-blocked)
- 2026-10-16 `8e460d2` — 98.3 %, 2 h left (±0 pp; 51 commits since `58e3438`, all post-release and outside the `v1.1.0` target: the SDK-native parity plan (flow/action/playbook/legacy-workflow documents WP2, native Fluent compiler key conflicts WP4, native `fluent build`) and core review round 27, now 34 pending changesets (18 minor). That plan lives in local-only `docs/ai/` and the roadmap names no next release yet, so the target stays `v1.1.0`. CLEAN is still owner-blocked)
- 2026-10-30 `5b9a8b1` — 56.3 %, 67.5 h left (target re-set by owner decision D4 and ER-17: `v1.1.0` → `v1.3.0` "Brownfield & safe-by-default", so the percentage restarts on the new scope. `v1.1.0` shipped and `v1.2.0` followed on 2026-10-20; the `v1.1.0` rows are dropped with the old target, CLEAN among them, because D6 moves live evidence to a personal PDI and leaves the shared vendor instance. New rows: the 29 ER items of the synthesis scope with their review estimates (153.5 h) plus REL (1 h). ER-01…ER-08, ER-10, ER-12…ER-17 done)
- 2026-10-30 `6ee45d7` — 59.5 %, 62.5 h left (+3.2 pp since last; ER-18 done: one positioning message in the README first screen, site hero and npm descriptions, plus a five-command quick start)
- 2026-10-31 `7915e13` — 64.1 %, 55.5 h left (+4.6 pp since last; ER-24 done: `init` asks before it edits MCP client configs, global configs only with `--mcp-clients`, `.bak` backups, a Claude Code `.mcp.json` target and an npm-based MCP quickstart)
- 2026-10-31 `4b83032` — 66.0 %, 52.5 h left (+1.9 pp since last; ER-33 done: the Pages artifact is built from an explicit allowlist — the site and user docs only — so business and planning docs stay in the repo but off the site, and `lint:pages` fails on any unclassified file under `docs/`)
- 2026-10-31 `6a69ece` — 67.3 %, 50.5 h left (+1.3 pp since last; ER-45 planning hygiene landed outside the target; ER-09 done: `release.yml` runs `scripts/release-guard.mjs` before install — dispatch only from main, a `v*` tag must match the lockstep version and sit on main — and queues releases with `concurrency` and job timeouts)
- 2026-10-31 `d5e7136` — 72.2 %, 43 h left (+4.9 pp since last; ER-19 done: `release.yml` splits into a read-only build job that packs checksummed tarballs, a publish job that publishes them leaves first and skips versions already on npm, and a tag job; release runbook with partial-publish recovery, dist-tags and deprecation; `scripts/apply-repo-protection.sh` for the owner. OIDC trusted publishing stays an owner step)
- 2026-10-31 `876b62b` — 74.8 %, 39 h left (+2.6 pp since last; ER-11 engineering part done per D3: a README FAQ says using the CLI or MCP server does not put the user's ServiceNow code under the GPL, contributions take a DCO sign-off (CONTRIBUTING, GOVERNANCE) checked on pull requests by `scripts/check-dco.mjs`, and the private provenance dossier carries a dated trademark-availability check. Counsel review and the evidence bundle stay owner steps)
- 2026-11-06 `781fd19` — 74.8 %, 39 h left (±0 pp; ER-35 kit ready: refreshed interview script with a brownfield pilot protocol, a success-story issue template, KPI baselines and targets, and `scripts/funnel-snapshot.mjs`. The row stays `blocked-owner` until the 5 interviews and the pilot have run)
- 2026-11-06 `3462922` — 64.9 %, 62.5 h left (−9.9 pp; **scope growth, not lost work**: the holistic analysis of 2026-11-01 (`reviews/2026-11-01/`) adds five rows to the v1.3.0 scope — ER-52 (2 h), ER-53 (0.5 h, owner), ER-54 (9 h), ER-55 (8 h), ER-56 (4 h), +23.5 h — because the exit criteria depend on them: the CI audit step fails every run before the tests, so `REL` has no green `main` to publish from; `--prune` and `dev` bypass the ER-07/ER-08 guards; `allowedScopes` and human approval apply only to calls that carry a `scope` or to clients with elicitation; the status docs carry August numbers the drift gate does not see. ER-57…ER-59 (12 h) go to v1.3.1 and v1.4 and are not in this block. Earned work unchanged at 115.5 h)
- 2026-11-07 `3086f15` — 61.4 %, 72.5 h left (−3.5 pp; **scope growth, not lost work**: the holistic analysis of 2026-11-07 (`reviews/2026-11-07/`, six lenses) adds five rows to the v1.3.0 scope — ER-64 (1 h), ER-67 (1 h), ER-69 (4 h), ER-70 (2.5 h), ER-71 (1.5 h), +10 h — because `deploy` writes through `AppUtils.pushFiles` with none of the ER-07/ER-08 guards, `global` is accepted as a project scope that `sys_scope` discovery cannot isolate, the Stryker lists skip the modules behind the ER-54/ER-55 findings, the KPI of the 2026-12-15 checkpoint cannot be read from `scripts/funnel-snapshot.mjs` as written, and two thirds of the lockfile entries carry no `integrity` hash while ER-52 regenerates that file anyway. ER-60…ER-63, ER-65, ER-66, ER-68 and ER-72…ER-74 (23 h) go to v1.3.1 and v1.4 and are not in this block. Earned work unchanged at 115.5 h)
- 2026-11-08 `0639fcf` — 62.5 %, 70.5 h left (+1.1 pp since last; ER-52 done: the lockfile is regenerated from the registry — every entry carries `integrity` again and all 12 `@napi-rs/keyring` bindings are listed — with `undici` 6.29.1, a `@hono/node-server ^2.1.3` override and raised override floors, so the production audit and the full-tree `high` audit both pass; in `ci.yml` the two blocking audits run after build and tests with `if: !cancelled()`, `release.yml` already audited after the full gate, and `workflowAuditOrder.test.js` pins both orders; the eviction-claim tests in `collaborationLock.test.ts` read the clock per test instead of at collection time, which failed under load)
- 2026-11-08 `9a45dab` — 66.8 %, 62.5 h left (+4.3 pp since last; ER-55 done: `allowedScopes` binds every mutating tool — a completeness test maps each one to how its scope is found; record and session targets are read from the instance before the write and fail closed; global-scope script needs `"global"` or `allowGlobalScripts`; `sync_set_scope` and `sync_run_atf_tests` must name a scope; `requireHumanApproval` guardrail key, on by default for production; tool-keyed approval for the scope/update-set/session/refresh tools and `sync_fluent_build` as exec; payload sha256 in the approval prompt and the audit; push-flag warnings; fenced error results; `logout`/`use`/`config`/writing `mirror` need confirmation and credential-table `query` is refused; `.syncrona-mcp/`, `secrets.json` and `SYNCRONA_SECRETS_FILE` on the path denylist)
- 2026-11-08 `0d9a9f1` — 71.5 %, 53.5 h left (+4.7 pp since last; ER-54 done: `push --prune` runs after the conflict guard and a refused record holds back every deletion of the run, the collaboration lock is taken before planning, record baselines are saved per tier and on the failure path, `dev` checks the connection first and gates each batch of saves with the lock and the update-set check, every declined prompt exits 130, and the auth and MCP commands set the exit code instead of calling `process.exit`)
- 2026-11-08 `2530052` — 73.7 %, 49.5 h left (+2.2 pp since last; ER-20 done: requests that carry an undici dispatcher — mutual TLS, custom CA, `HTTP(S)_PROXY` — go through the fetch of the undici package that built it instead of Node's bundled fetch, so the MCP transport works on Node 22, 24 and 26; a `node-24` CI job runs build, lint and every suite including the mTLS and proxy round trips, and `apply-repo-protection.sh` lists it as required; one Node floor, `>= 22.18.0`, in `.nvmrc`, `.node-version`, every `engines`, VERSIONING, COMPATIBILITY and `check-env`)
- 2026-12-18 `69443178` — 75.0 %, 47 h left (+1.3 pp, −2.5 h since last). ER-70 completed in `01a86cb1`. Deploy checks the lock, update set and remote records, prints its CI target and warns on incomparable baselines. See [write safety and migration](docs/WRITE_SAFETY.md).
- 2026-12-18 `9b9647fe` — 87.7 %, 23.2 h left (+12.7 pp. ER-25, ER-37, ER-56, ER-64, ER-69 and ER-71 done. ER-67 awaits the weekly mutation baseline. ER-28 remains simulator-only and ER-53 retains direct pushes.)
- 2026-12-19 `3658b9cb` — 91.9 %, 15.2 h left (+4.2 pp. ER-31 and ER-32 done. ER-21 includes the cooldown. Group PRs and automatic merging remain outstanding.)
- 2026-12-19 `6307236a` — 92.0 %, 15 h left (+0.1 pp, −0.2 h). ER-67 completed with a [full measurement on main](https://github.com/IvanBBaev/syncrona/actions/runs/50486943118) manually triggered using the weekly `--force` settings. The remaining ER-21 work requires a change in scope.
<!-- release-progress:end -->

- **Current version:** `1.2.0` — tagged `v1.2.0` on 2026-10-20 and published on npm
  by the `Release` workflow with build provenance
  (`predicateType: https://slsa.dev/provenance/v1`). `1.2.0` made the Table API the
  only path ([v1.2.0](#v120--table-api-only--own-codebase)), `1.1.0` (2026-10-13)
  closed the everyday gap to the ServiceNow SDK ([v1.1.0](#v110--now-sdk-parity)),
  and `1.0.0` (2026-08-25) was the first stable release. The bullets below are the
  1.0.0 status record and keep their dates; the current open work is the
  [expert-review plan](#expert-review-2026-10-29--consolidated-plan).
- **1.0.0 status record:** the full 1.0-era status narrative, the v0.5 and v1.0
  milestone sections and the post-1.0 backlog moved to
  [`docs/history/ROADMAP-1.0.md`](docs/history/ROADMAP-1.0.md) (ER-45).
- **Last updated:** 2026-11-07

## Status legend

| Marker | Meaning |
|---|---|
| ✅ | Shipped |
| 🚧 | In progress |
| 📋 | Planned (engineering-completable) |
| 🔒 | Blocked on an owner decision (legal / brand / account / business) |

---

## What 1.0.0 shipped (2026-08-25)

This is the 1.0.0 baseline; [v1.1.0](#v110--now-sdk-parity) and
[v1.2.0](#v120--table-api-only--own-codebase) below list what came after it.
The engineering foundation is in place and validated end-to-end against scoped
applications. The following are **shipped**:

### CLI core & workflow ✅
- Registry-driven CLI (`commander` interpreter, open/closed command registry),
  24 commands in 1.0.0: `init`, `refresh`, `dev`, `push`, `download`, `build`,
  `deploy`, `docs`, `status`, `check-env`, `doctor`, `plugins`, `config`,
  `repair`, `completion`, `mcp`, `login`, `logout`, `instances`, `use`, `jira`,
  `jira-login`, `jira-logout`, `mirror`. The v1.1.0 epic below adds `query`,
  `cicd` and `fluent` (27).
- Typed CLI args (`typedHandler<TArgs>`), `--dry-run` across mutating commands,
  `--log-level` profiling, column-aligned dry-run tables.
- Push safety: connection preflight, partial-push checkpoint/resume,
  collaboration lock (atomic acquire/release, 30-min stale recovery),
  configurable concurrency (`push --concurrency N`).
- Config: `sync.config.js` shape validation (hard errors + typo warnings),
  rule-order validation (`build --check-config`), `config show-defaults`.

### Auth & security ✅
- **OAuth 2.0** on both the CLI and the MCP server (password grant, Bearer +
  refresh on 401/expiry, shared token manager in `@syncrona/sn-transport`).
  Basic auth stays the default; OAuth is opt-in via `SN_OAUTH_CLIENT_ID` /
  `SN_OAUTH_CLIENT_SECRET`.
- Multi-instance credentials (env / encrypted store / interactive, profile
  aware), credential-source visibility in `status`, decrypt-failure warnings.
- Encrypted credential store (`@syncrona/credential-store`, AES-256-GCM),
  policy-as-code + secrets-provider chain, Zod input validation, audited tool
  calls, child-process script execution (the in-process VM sandbox was removed
  2026-07-17 after a reproduced escape; string code generation disabled,
  credential-scrubbed environment).

### MCP & AI ✅
- 63 MCP tools across the handler modules: metadata/impact/dependency analysis,
  scope knowledge graphs, scope docs + Mermaid diagrams, minimal-footprint
  planning, unified change workflow (with gates and optional remote apply),
  health/metrics, AI next-action suggestions, and read-only Jira issue context
  (`jira_get_issue`).
- Tool contract + lifecycle metadata, rate limiting, graceful shutdown,
  correlation IDs, structured logging, audit log rotation + integrity checks.
- Declared **output contract**: the stable-shape tools advertise an
  `outputSchema` and return matching `structuredContent` on every success
  result. The schemas are rendered into the tool reference and the whole
  surface (names, schemas, docs) is drift-checked in CI.

### Quality & CI ✅
- Full gate suite green: core + MCP unit/integration tests, coverage ratchet
  (core lines ~95%, MCP lines ~94% — gate raised to 90/80), tool-contract,
  docs-drift, tool-reference, CLAUDE-docs-drift, claims-drift, and
  release-checklist gates.
- GitHub Actions CI matrix (Ubuntu + macOS), least-privilege token, all actions
  SHA-pinned.
- **Security automation:** `npm audit` gate (0 high/critical in prod deps),
  gitleaks secret scanning, CodeQL SAST (active — the repo is public),
  Dependabot.

### Docs & governance ✅
- README, ARCHITECTURE, PLUGIN_DEVELOPMENT, MONOREPO_GUIDE, MULTI_INSTANCE,
  COMPARISON, BUSINESS_ANALYSIS, ENTERPRISE_READINESS, SECURITY, SUPPORT,
  CODE_OF_CONDUCT, issue/feature templates.

---

## v1.1.0 — now-sdk parity

Goal: close the everyday gap to the ServiceNow SDK (`now-sdk` / Fluent) without
giving up the file-based workflow, and let teams drive Fluent projects through
the same CLI, credential store and exit-code conventions. User-facing guide:
[docs/MIGRATING_FROM_NOW_SDK.md](docs/MIGRATING_FROM_NOW_SDK.md); comparison:
[docs/COMPARISON.md](docs/COMPARISON.md).

Every requirement below is implemented and covered by mocked tests. The
instance-side write paths were verified against a live instance on 2026-10-13;
the parts still marked 🚧 are covered by mocked tests only.

| Req | Capability | Status |
|---|---|---|
| R1 | `push --create` / `--no-create` (+ `createRecords`, `createTables`, `SYNCRONA_CREATE_TABLE_ALLOWLIST`): create or adopt records for unmapped files, with a hard deny list | ✅ implemented; verified live 2026-10-13 |
| R2 | `push --prune`: delete in-scope records whose local files were all removed (scope-checked, confirmed unless `--ci`, exit 130 on decline) | ✅ implemented; verified live 2026-10-13 |
| R3 | `init --new --name [--scope] [--vendor-prefix]`: create a scoped application (`sys_app`) and bind the directory | ✅ implemented; verified live 2026-10-13 |
| R4 | Data model as editable local records (opt-in `dataModelTables`, sidecar-only records, stable naming) — [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | 🚧 implemented, including composite documents (opt-in `dataModelLayout: "composite"`); sidecar layout verified live 2026-10-13, composite layout mocked only |
| R5 | Type definitions (`fluent types`, via the SDK; `--native` from `sys_dictionary`) | ✅ implemented (SDK adapter, plus native generation without the SDK, which is also the fallback when it is absent) |
| R6 | `cicd <action>`: `run-suite`, `run-test`, `install`, `publish`, `rollback` over `api/sn_cicd`, exit codes 0/1/2 | 🚧 implemented; `run-suite`/`run-test` and resume verified live 2026-10-13, `install`/`publish`/`rollback` mocked only |
| R7 | `fluent <action>` through the optional `@syncrona/fluent` package (`@servicenow/sdk` optional peer `~4.13`): `init`, `build`, `transform`, `pack`, `install`, `types`, `dependencies`, `run`, `status`; Basic and OAuth profiles | ✅ implemented; `init`/`build`/`install`/`status`/`types` verified live 2026-10-13 |
| R8 | `query <table>` with the `now-sdk query` flag set and its JSON envelope | ✅ implemented (read-only) |
| WP-8 | MCP exposure: `sync_cicd_run` wraps the R6 `sn_cicd` actions (`confirmDestructive`, `dryRun`, audit; outcome + exit code 0/1/2; `progressId` resumes an `incomplete` run). `sync_fluent_build` (SDK-F6) runs the R7 `fluent build` through the optional `@syncrona/fluent` package (local-only, `dryRun`, audit; exit code 0/2/1) | ✅ implemented; `sync_cicd_run` verified live 2026-10-13, `sync_fluent_build` verified on a local SDK 4.13.6 project 2026-10-14 |

Follow-ups (tracked in [`TODO`](TODO), "now-sdk parity follow-ups"):

- ✅ **Live PDI verification** of `push --create` / `--prune`, `init --new`,
  `cicd run-suite` / `run-test`, `fluent install` and the data-model sidecars
  (2026-10-13). Still open: `cicd install` / `publish` / `rollback` (they act on
  a shared app repository), `fluent move-to-app` and mutual TLS.
- ✅ **Composite data-model documents** (a table with its columns and choices
  as one document, opt-in `dataModelLayout: "composite"`). Live round-trip
  still pending.
- ✅ **Native type generation** from `sys_dictionary`, without the SDK (`fluent types --native`, SDK-F3).
- ✅ **Mutual-TLS and API-key profiles in the Fluent tier** — a client
  certificate (with any CA bundle or verification opt-out) rides along with
  Basic and OAuth profiles on every request of an action, the UI-session login
  and the OAuth token POST included; `fluent types --native` uses syncrona's
  own client and takes any profile, API key included. An API-key profile stays
  refused, by design, for the actions that need the SDK's session-only
  endpoints (`sn_appclient_upload_processor.do`, `xmlhttp.do`,
  `fluent_update_set_export.do`): they accept a UI session or a bearer token,
  never a key. Live mutual-TLS verification is still open (see above).
- ✅ **Injected UI session in the Fluent tier** — `SN_SESSION_COOKIE` /
  `SN_SESSION_TOKEN`, the counterparts of the SDK's `SN_SDK_SESSION_COOKIE` /
  `SN_SDK_SESSION_TOKEN`: a session obtained elsewhere reaches the SDK as is,
  ahead of the profile's method and without a login. Environment-only, never
  stored or renewed. Verified by mocked tests only.
- ✅ **`explain` and `move-to-app`** counterparts: `fluent explain` reads the
  SDK's bundled documentation offline, and `fluent move-to-app` wraps the SDK's
  `moveToApp` behind a confirmation (SDK-F5).
- ✅ **`sync_fluent_build` MCP tool** (SDK-F6): runs `fluent build` through the
  optional `@syncrona/fluent` package, confined to the workspace, with
  `dryRun`, audit and the CLI's exit codes. Verified 2026-10-14 on a local SDK
  4.13.6 project (success, compile errors, dry run, timeout budget, adapter
  missing or outside the workspace); the run found that SDK compile errors only
  reached the console, now fixed in `@syncrona/fluent`.

---

## v1.2.0 — Table API only / own codebase

Goal: no inherited code, runtime dependency, domain or namespace of the legacy
upstream remains. Today the CLI tries the legacy scoped app (its scoped API
namespaces and legacy routes) first and falls back to the Table API on a
404; the owner does not use that app, so the Table API becomes the only path.
A line-level comparison against the upstream baseline (`c5c3642`) on
2026-10-17 found ~1,200 significant upstream lines left in ~33 files (≈1.9 % of
production source), concentrated in `core` (`snClient`, `pushPipeline`,
`FileUtils`, `downloadPipeline`, `logMessages`, `scopeManagement`, `commands`,
`config`, `PluginManager`, `Logger`, `defaultOptions`), `types/index.d.ts` and
the build plugin packages.

| ID | Item | Status | Est h |
|---|---|---|---|
| IND-1 | Drop the scoped-app path: remove `getAppList` / `getCurrentScope` / `getManifest` / `bulkDownload` scoped routes, `DEFAULT_SCOPED_API_PREFIXES`, `SYNCRONA_SCOPED_API_PREFIXES`, the "scoped answer" enrichment and the dual-path branches; Table API only — done 2026-10-18: core reads manifests, contents and scope through the Table API only; scoped routes, prefix order/env handling, scoped-answer enrichment and the dual paths removed; `DEFAULT_SCOPED_API_PREFIXES` stays exported from `sn-transport` for the MCP server until IND-4; core upstream line-match 6 → 0 | ✅ | 5 |
| IND-2 | Push ATF step scripts through the Table API (replaces `pushATFfile`) — done 2026-10-18: the step's `script` input is PATCHed in `sys_variable_value`; a 401/403 (stock ACLs can refuse it) fails the file without retry | ✅ | 3 |
| IND-3 | Verify and swap the session scope without the scoped app (`sys_user_preference` `apps.current_app`) — done 2026-10-18: `getSessionScope` reads the preference and resolves it in `sys_scope` (global when unset); check/swap scope and update-set assignment use it | ✅ | 1.5 |
| IND-4 | MCP background script without the legacy `runBackgroundScript` route (own mechanism or retire the tool) — done 2026-10-18: scripts run through the platform Scripts - Background page (`login.do` UI session → CSRF token → `sys.scripts.do`), synchronous with output and audited in `sys_script_execution_history`; current scope from the `apps.current_app` preference; capability check reworked (Table API, current scope, scope record, background-script page); every scoped route and legacy scope name removed from `mcp-server`, and the `sn-transport` prefix helpers reduced to a deprecated stub (defaults no longer exported) until IND-1 lands; verified live | ✅ | 2 |
| IND-5 | Rewrite the upstream-derived build plugin packages (`babel-*`, `eslint`, `prettier`, `sass`, `typescript`, `webpack`) — done 2026-10-17: re-authored with own structure and tests; upstream line-match 166 → 0 (remove-modules 46, typescript 32, sanitizerHelper 31, sanitizer 26, webpack 20, prettier 8, preset index 3) | ✅ | 3 |
| IND-6 | Rewrite `types/index.d.ts` (own plugin/config contract, see the decisions below) — done 2026-10-17: re-authored with own grouping and docs, generic `PluginFunc<TOptions>`, 11 unused declarations removed; upstream line-match 141 → 0 | ✅ | 2 |
| IND-7 | Rewrite the remaining upstream-derived code in `core` — done 2026-10-17 in four slices (below): core upstream line-match 651 → 6, the 6 left are the scoped routes IND-1 deletes | ✅ | 10 |
| IND-8 | Purge legacy scope examples, legacy config/manifest handling and legacy naming from code, schemas, tests and docs; retire the legacy migration guide — done 2026-10-18 (f88a98e, a16611a, 3f54d54): legacy names, scopes, routes, notices and the migration/provenance docs removed; a repo-wide case-insensitive grep for the legacy names returns nothing | ✅ | 2 |
| IND-9 | Verification: upstream line-match at 0, full gate, live run on the test instance — done 2026-10-18: no inherited code left (the only remaining line matches are generic one-liners such as `sysId: string;` in `mirror` and JSON-schema keys in `mcp-server`), full gate green, live `download`, `push --dry-run`, `status`, `doctor` and `query` on the test instance through the Table API only | ✅ | 2 |

IND-7 progress (2026-10-17):

- 7a `snClient.ts` — re-authored: loop-based `retryOnErr`, OAuth wiring moved
  into `attachOAuth`, one `tablePath` / `selectSysIds` / `sessionPreference`
  layer behind the Table API and user-preference calls, a single cached-client
  record, and rewritten unwrap helpers; requests, retries and error mapping are
  unchanged and newly pinned by tests. Upstream line-match 99 → 6, all 6 in the
  scoped-route code IND-1 removes.
- 7b `FileUtils.ts` and `downloadPipeline.ts` — re-authored from their tests and
  call sites; the exported API, on-disk layout and manifest handling are
  unchanged, and the missing-file scan is now a single ledger. New
  `missingFileScan.test.ts` pins the scan's answer shape and the small FileUtils
  helpers. Upstream line-match 82 → 0 and 75 → 0.
- 7c `pushPipeline.ts` and `pushCommand.ts` — re-authored; push semantics,
  guards, prompts and exit codes unchanged, prompt wording/defaults newly pinned.
  Upstream line-match 77 → 0 and 22 → 0.
- 7d misc core — `logMessages`, `scopeManagement`, `defaultOptions`,
  `constants`, `Logger`, `PluginManager`, `commands`, `wizard`, `cliCommands`,
  `genericUtils`, `config`, `gitUtils`, `repairCommand` and `authCommands`
  re-authored; upstream line-match 0 for all of them (was 296 lines).

Owner decisions (2026-10-17):

- ✅ **No split.** The work stays in this repository and keeps the `syncrona`
  name and the `@syncrona/*` npm scope; upstream-derived code is rewritten in
  place (IND-1 … IND-9) rather than extracted into a new project.
- ✅ **License.** The project stays GPL-3.0-or-later. `NOTICE` carries only the
  project's own copyright and the trademark notice; the provenance notes were
  removed (owner decision, 2026-10-18).
- ✅ **Plugin contract compatibility.** Legacy compatibility is optional: the
  project defines its own plugin/config contract (IND-6 is unblocked), and a
  legacy compatibility layer is added only on demand.

---

## Expert review 2026-10-29 — consolidated plan

A multi-role senior review of 1.2.0 (`main` at `cce52b6`). It was static and read-only, with
`path:line` evidence for every finding. Eight roles each reviewed the project independently, all
starting from the same [current-state baseline](reviews/2026-10-29/00-current-state.md). Their
recommendations are merged and deduplicated below. The synthesis, cross-cutting themes and owner
decisions are in [`reviews/2026-10-29/README.md`](reviews/2026-10-29/README.md).

| Role | Report | Score | Raw effort |
|---|---|---|---|
| Software Architect | [01](reviews/2026-10-29/01-software-architect.md) | 6.5/10 | 139 h |
| ServiceNow Platform Architect | [02](reviews/2026-10-29/02-servicenow-platform-architect.md) | 6/10 | 85 h |
| Security / AppSec | [03](reviews/2026-10-29/03-security.md) | 6.5/10 | 37.5 h |
| QA / Test Architect | [04](reviews/2026-10-29/04-qa-test-architect.md) | 7/10 | 53.5 h |
| DevOps / Release & Supply chain | [05](reviews/2026-10-29/05-devops-release.md) | 6.5/10 | 43.5 h |
| AI / MCP Integration | [06](reviews/2026-10-29/06-ai-mcp-integration.md) | 6/10 | 72 h |
| Developer Experience & Docs | [07](reviews/2026-10-29/07-dx-docs.md) | 5/10 | 58 h |
| Product & OSS strategy | [08](reviews/2026-10-29/08-product-oss-strategy.md) | 4.5/10 | ~42 h + owner |

The mean score is **6.0/10**. After overlaps are merged the plan totals **about 428 h**:
230 h is engineering-completable (📋) and 198 h is blocked on an owner decision, an account
setting or instance access (🔒). The Sources column cites recommendation IDs inside each role
report. Role prefixes: ARCH = 01, SNA = 02, SEC = 03, QA = 04, OPS = 05, MCP = 06, DX = 07, PM = 08.

The owner decisions D1–D11 were resolved on 2026-10-30
([09-owner-decisions.md](reviews/2026-10-29/09-owner-decisions.md)). After them, about 363 h is
📋 and 60 h stays 🔒 (ER-30 and ER-47 deferred to 2.0, ER-46 awaiting counsel, ER-48 awaiting
demand). "📋 + owner step" marks an item whose engineering part is open while one bounded step
needs the owner's account or relationship (npm/GitHub settings, PDIs and CI secrets, counsel,
interviews); the decision record lists each step.

ER-10 brought the status prose of this document up to 1.2.0. ER-17 defined the next release
(v1.3.0, below) and re-targeted the release-progress block to it.

### P0 — safety, truth and trust (89 h)

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-01 | Out-of-band human approval for destructive and exec MCP tools (elicitation / confirm token), replacing the model-set `confirmDestructive` | SEC R-01, MCP R-05 | ✅ | 8 |
| ER-02 | Gate interpreters in `run_workspace_command`, enforce path containment and a secret-file deny list | SEC R-02, R-03 | ✅ | 7 |
| ER-03 | Close the `sync_refresh` gate bypass | MCP R-04 | ✅ | 1 |
| ER-04 | MCP tool annotations (read-only / destructive / idempotent / open-world) for all tools | MCP R-01 | ✅ | 2 |
| ER-05 | Tool-output protection: field denylist, secret redaction, central untrusted-content fencing | MCP R-02, SEC R-04 | ✅ | 7 |
| ER-06 | Safe-by-default MCP surface: auto-pull off, scope allowlist, production refusal, background-script tools opt-in, a safe `core` toolset (follow-ups: credential-profile forwarding to the startup pull, ATF through `sn_cicd`) | SNA R06, R05, R07; MCP R-12; PM R-08 | ✅ | 10 |
| ER-07 | Optimistic concurrency on push (detect edits made on the instance after the pull) and re-verify scope before write | SNA R01, R04 | ✅ | 10 |
| ER-08 | Update-set guard (refuse Default and foreign-app sets) and fix the update-set preference race | SNA R03, R02 | ✅ | 9 |
| ER-09 | Release guards: tag/version/branch checks before publish | OPS R-01 | ✅ (owner: `release` environment later, D5) | 2 |
| ER-10 | Status truth across SECURITY / ROADMAP / PRODUCT_STATE / root `package.json`, plus a drift gate | PM R-04, OPS R-18, QA R15 | ✅ | 5 |
| ER-11 | IP/provenance dossier, private evidence bundle of pre-squash refs, trademark check | PM R-01…R-03, R-11 | ✅ (owner: counsel review and the private evidence bundle, D3) | 4 + owner |
| ER-12 | Side-effect-free `--help` (no credential-store access) | DX R-01 | ✅ | 3 |
| ER-13 | `init` for every auth method, with no secrets written to `.env` | DX R-03 | ✅ | 4 |
| ER-14 | Incremental mutation testing in CI; pin the 20% mass-delete boundary | QA R01, R02 | ✅ | 5 |
| ER-15 | CLI end-to-end tests for destructive paths (push `--prune`, repair `--apply --prune`, mass-delete limits) | QA R03 | ✅ | 6 |
| ER-16 | MCP retry honours `Retry-After`; pin the CLI version that the MCP server launches | ARCH REC-01, REC-02; SEC R-11 | ✅ | 6 |

### P1 — next release enablers (169 h)

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-17 | Define v1.3.0 "Brownfield & safe-by-default" and the scope tiers | PM R-06, R-07 | ✅ | 4 |
| ER-18 | One positioning message; README first screen | PM R-05, DX R-02 | ✅ | 5 |
| ER-19 | Split release jobs, npm OIDC trusted publishing, release runbook, rulesets | OPS R-02…R-04, R-14; SEC R-05 | ✅ (owner: npm trusted publisher + `npm-publish` environment for OIDC, run `scripts/apply-repo-protection.sh`) | 7.5 |
| ER-20 | Node 24 support (undici-based fetch for mTLS/proxy) and matching CI legs; 2026-11-01 note: the Node 24 leg must run the mTLS/proxy tests (undici dispatcher on Node's bundled fetch); 2026-11-07 note: one Node floor in `.nvmrc`, `.node-version`, every `engines`, `docs/VERSIONING.md:119` and `docs/COMPATIBILITY.md:14` (today 22.23.2 / 22 / 22.12 and 22.0 / "22"); the `@babel/*` 8.x closure already requires `^22.18.0`, so 22.18 is the floor to write (DEP-07; D23) | OPS R-05 | ✅ | 4 |
| ER-21 | Dependabot: land the group PRs, add a cooldown and auto-merge for minor/patch; 2026-11-01 note: add the cooldown and auto-merge once ER-52 lets the checks pass | OPS R-06 | 📋 | 2 |
| ER-22 | Single-source, strict (Zod) MCP tool definitions with `outputSchema`; 2026-11-01 note: `additionalProperties: false` on every generated schema, enforced by the contract test (MCP-05); 2026-11-07 note: every tool also carries an `outputSchema`; the contract test keeps an explicit, shrinking allowlist of exceptions (QA2 R-06) | ARCH REC-05; MCP R-03, R-08 | 📋 | 16 |
| ER-23 | Consolidate the 63 tools to about 25 plus toolsets; rewrite tool descriptions | MCP R-06, R-07 | 📋 | 14 |
| ER-24 | Consent before `init` edits MCP client configs; MCP quickstart around npm | DX R-04, R-05; MCP R-13 | ✅ | 7 |
| ER-25 | Credential hardening: refuse the machine-key fallback when a strong key is active, a rewrap command, https-only MCP base URL, redacted 0600 diagnostic log; 2026-11-01 note: `status`/`doctor` should print the credential-store key source — env, keychain or machine key (CORE-07); 2026-11-07 note: keyed audit high-water marker, start-up notice for an unkeyed chain, `SECURITY.md` states the audit's threat model (SEC2-08) | SEC R-06, R-08, R-10 | 📋 | 6.5 |
| ER-26 | MCP stdio end-to-end tests and shared test infrastructure; 2026-11-07 note: seed `@syncrona/test-support` with `fakeTableApi`, `gitFixture` and `withTempDir`; the fluent fake is the second consumer (QA2 R-09) | QA R06, R08, R09 | 📋 | 6.5 |
| ER-27 | Record/replay contract layer, nightly live job, release-family matrix; 2026-11-07 note: ER-68 adds the offline loopback mTLS handshake test as the precursor of the live matrix (QA2 §3 mocked-only paths, R-08) | QA R04, R13; SNA R08 | 📋 + owner step | 20 |
| ER-28 | Live re-verification of the rewritten write paths and the mocked-only areas; Xanadu/Zurich runs | QA R05; SNA R10; PM R-17 | 📋 + owner step | 10 |
| ER-29 | Split oversized modules (manifest builder, push pipeline); keyset paging; ARCHITECTURE.md; 2026-11-01 note: `fluentNativeTypes.ts` leaves core under ER-58 (CORE-08); 2026-11-07 note: the files grew since the review (manifestBuilder 2,549, pushPipeline 2,375 LOC; 24 files over 800); `snClient.ts`, `pushCommand.ts` and `safetyPolicy.ts` join the split list, plus a `core-layers` depcruise rule, hoisted `mapWithConcurrency`/`sleep`/`chunk*`, one dotenv parser and type-only modules for `CliCommandModule`/`UnifiedTaskType` (ARCH2-02, ARCH2-06…08) | ARCH REC-04, REC-07, REC-13 | 📋 | 17 |
| ER-30 | `@syncrona/workspace` package and a shared CI/CD domain module; 2026-11-07 note: split proposed — the 16-symbol CI/CD domain (8 h) moves into `sn-transport` in v1.4, `@syncrona/workspace` stays 2.0 (ARCH2-04; D18) | ARCH REC-03, REC-15 | 🔒 2.0 | 20 |
| ER-31 | Error UX: a shared "missing credentials" error naming `syncrona login`; error-first usage output; 2026-11-07 note: `login` distinguishes 401, 403, DNS, timeout and TLS through the taxonomy; `check-env` enforces `engines`; one Node floor in the README (PDX-05) | DX R-06, R-08 | 📋 | 5 |
| ER-32 | Changelog repair (compare links, legacy tail) | OPS R-08 | 📋 | 2.5 |
| ER-33 | Curate the GitHub Pages artifact (publish only site content) | DX R-07, OPS R-17 | ✅ | 3 |
| ER-34 | Claude Code plugin with skills for the core workflows | MCP R-10 | 📋 | 8 |
| ER-35 | Demand validation (5 interviews, 1 brownfield pilot) and an adoption funnel; 2026-11-07 note: the engineering half (funnel script, KPI sheet, kit fixes) moved to ER-69; the owner steps stay here — interviews, pilot, the `success-story` label, Discussions, the first outreach (PDX-01/02/06) | PM R-09, R-10 | 🔧 kit ready, owner runs 5 interviews and 1 pilot (D11) | 2 + owner |
| ER-36 | Community and npm hygiene: CODEOWNERS, PR template, starter issues, package metadata, changeset status check; 2026-11-01 note: `CODEOWNERS` and a pull-request template are still absent (OPS-09) | PM R-13, OPS R-13 | 📋 | 3 |
| ER-37 | CAB pack: instance write footprint, endpoint list, role matrix, refreshed compatibility and readiness docs; 2026-11-07 note: start from `reviews/2026-11-07/04-servicenow-platform.md` §3–§5 (write footprint, table-rule coverage, limits vs Studio/app-repo/now-sdk); tracked-vs-data classification in the push summary; role matrix per command; `push --report <file>` JSON (SNP-03, SNP-07, SNP-08) | SNA R09, PM R-16 | 📋 | 6 |

### P2 — structure and scale (114.5 h)

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-38 | `CoreContext` dependency injection | ARCH REC-08 | 📋 | 16 |
| ER-39 | Unify the two HTTP stacks; shared `SnErrorClass`; 2026-11-07 note: five HTTP stacks, not two; `fluent` and `jira` go on the `sn-transport` retry/auth helpers first (ARCH2-03) | ARCH REC-06, REC-09 | 📋 | 28 |
| ER-40 | Windows as a required CI job, plus a WSL guide; 2026-11-07 note: the `windows` job has failed in all of its last 40 runs on the per-file coverage of `repairCommand.ts` (90.77/94.79 against 91/95) under `continue-on-error` (`ci.yml:100`, `:360`), so it has never been evidence; ER-57 scopes the floors first, D22 decides required or removed (DEP-06) | QA R11, OPS R-11, DX R-10 | 📋 + owner step | 12 |
| ER-41 | Supply chain: SBOM, weekly CodeQL, actionlint, gitleaks; 2026-11-01 note: CodeQL still has no `schedule:` trigger (OPS-07); 2026-11-07 note: dependency graph, Dependabot alerts and security updates, secret scanning and push protection are all off on the public repository (owner, D21); SBOM step and `actions/attest-build-provenance` for the tarballs in `release.yml`; `npm ci --ignore-scripts` in `ci.yml`; CodeQL `languages: actions` (DEP-05, DEP-09) | OPS R-09, R-12, R-15; SEC R-14 | 📋 | 6 |
| ER-42 | Throughput: adaptive concurrency on 429/503, bounded mirror table concurrency, sizing docs; 2026-11-01 note: name `PAGE_SIZE_DEFAULT` (1000) and `RPS_DEFAULT` (4) and the cost per 100k records in the sizing docs (FM-04) | SNA R13, ARCH REC-12 | 📋 | 14 |
| ER-43 | Docs depth: unified JSON contract, tutorial and recipes, per-command reference, grouped help, kebab-case flags, stdin secrets for `login` | DX R-09, R-11…R-15 | 📋 | 23 |
| ER-44 | MCP resources/prompts and an agent eval suite | MCP R-11, R-09 | 📋 | 12 |
| ER-45 | Planning hygiene and plan cuts (Homebrew tap, Windows installer, SSO auth-code, SDK-F4) | PM R-15, R-19 | ✅ | 3.5 |

### P3 — later (52.5 h)

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-46 | Licence strategy review | PM R-12 | 🔒 counsel | owner |
| ER-47 | Consolidate the 8 plugin packages; ESM and a single test runner; 2026-11-07 note: the plugins are 902 LOC yet 47 % of the publish surface; deprecate the two orphan babel packages on npm (ARCH2-09) | ARCH REC-11, REC-14 | 🔒 2.0 | 28 |
| ER-48 | Streamable HTTP transport with MCP OAuth | MCP R-15 | 🔒 demand | 12 |
| ER-49 | Brownfield demo (existing scoped app into Git); 2026-11-07 note: the demo and the README quick start run the same cold-PDI flow through the first push (PDX-03) | PM R-18 | 📋 | 3 |
| ER-50 | Hygiene: behaviour-named tests, Stryker alignment, Windows reserved names in `pathSafety`, portable record file names; 2026-11-07 note: replace the absolute timing assertions (`fakeInstanceFaults.test.ts:382`, `processRunnerStdio.test.js:19`) with relative bounds or a fake clock; the local gate run of 2026-11-07 (load average above 50) timed out 13 mirror tests on jest's 5 s default — `catalogService.test.ts:140` (`beforeAll` builds the whole fixture catalog) and `fakeInstance.test.ts:195` (24 paged requests) — and the isolated re-run passed 1369/1369; both sites get explicit timeouts (QA2-05) | QA R16, R17; SEC R-13; SNA R15 | 📋 | 8.5 |
| ER-51 | `login` keeps secrets out of `.env` too: write only `SN_INSTANCE`, and resolve mTLS cert/key paths from the stored profile (today `resolveTlsMaterial` reads them only from env); 2026-11-07 note: `init` and `mcp` gitignore `.syncrona-mcp/` and `*.bak`; retire `SN_PASSWORD` in `secrets.json` (SEC2-01, SEC2-09) | DX R-03 (found in ER-13) | 📋 | 3 |

### Next release — v1.3.0 "Brownfield & safe-by-default"

Decided 2026-10-30 (owner decisions D2, D4, D6, D7, D10; ER-17).

**Positioning.** Fluent is for the apps you'll write next. SyncroNow AI is for the ones you
already have: existing scoped apps into Git as plain files — no rewrite, nothing installed on the
instance — and the same CLI drives your now-sdk/Fluent projects when you get there.

**Scope** (about 177 h plus REL; the release-progress block above tracks it):

- all P0 items, ER-01…ER-16;
- ER-17…ER-21, ER-24, ER-25, ER-28, ER-31…ER-33, ER-35 and ER-37;
- ER-52…ER-56 from the [holistic analysis of 2026-11-01](#holistic-analysis-2026-11-01--follow-up-plan)
  (added 2026-11-06, +23.5 h: they close gaps in the exit criteria below).

**Out of scope for v1.3.0:** new commands, new MCP tools, work on the native Fluent engine, the
Homebrew tap, a native Windows installer, the SSO auth-code grant and SDK-F4 (D10).

**Scope tiers** ([VERSIONING.md](docs/VERSIONING.md#scope-tiers)):

- **Core** is the brownfield loop and what it needs.
- **Supported** covers `build`, `deploy`, `docs`, `plugins`, `cicd`, `fluent` on the SDK and the
  `jira` commands.
- **Experimental** covers `mirror`, the native Fluent engine and native Windows. It is
  feature-frozen for v1.3 and v1.4, and every run prints a one-line notice.

**Exit criteria:**

- no MCP destructive or exec tool runs without out-of-band approval;
- the `core` MCP toolset is available and documented. It stays opt-in until 2.0 (D2), so the
  default exposure does not change in 1.x;
- `push` detects concurrent edits and refuses Default or foreign update sets;
- the status docs pass a drift gate;
- the release runs through guarded OIDC publishing;
- Node 24 is green in CI;
- the core write loop is live-verified on at least two release families, on personal PDIs (D6).

### Release KPIs

Checkpoint 2026-12-15. Keep measurements in the local snapshot file.
Omitted manual figures are unknown. Use zero only for an observed zero.

| Metric | Target | Source |
| --- | ---: | --- |
| CLI downloads in the last month | 300 | npm point API for syncrona |
| Reported brownfield activations | 5 | --activations |
| Completed interviews | 5 | --interviews |
| Design-partner pilots | 1 | --pilots |
| Cold PDI minutes to first successful push | ≤ 10 | --minutes |

Run `node scripts/funnel-snapshot.mjs` weekly, adding the verified counts
as integer flags. Use `--no-write` to preview. The snapshot also records
monthly MCP, mirror and Fluent downloads and GitHub traffic when available.
The smaller optional package count is an automation proxy. It cannot
establish human usage. Do not compare legacy weekly totals with monthly figures.

## Holistic analysis 2026-11-01 — follow-up plan

A single-maintainer, read-only re-read of 1.2.0 at `781fd19` (re-checked 2026-11-06 at `3462922`),
one month after the expert review and after ER-01…ER-19, ER-24, ER-33 and ER-45 landed. Reports and
the implementation plan are in [`reviews/2026-11-01/`](reviews/2026-11-01/README.md); the items
below use its finding IDs (CORE-, MCP-, FM-, OPS-). Estimates are Opus 5.5 hours. Owner decisions
D12…D15 are listed in the plan.

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-52 | Break the CI audit deadlock: refresh the lockfile for the 8 in-range advisories; move both `npm audit` steps after build and tests in `ci.yml` and mirror the order in `release.yml`; keep them required; 2026-11-07 note: regenerate the lockfile from the registry (`npm install --package-lock-only` on a clean checkout) so that `resolved`/`integrity` return on the 607 entries that lack them and all 12 `@napi-rs/keyring` bindings are listed; raise the stale override floors (`fast-uri ^3.1.9`, `ip-address ^10.7.4`, `qs ^6.16.1`); ER-71 then gates the result (DEP-01, DEP-03, DEP-04) | OPS-01, OPS-02 | ✅ | 2 |
| ER-53 | Apply repository protection: run `scripts/apply-repo-protection.sh` (rulesets, strict checks, admins included, no force-push, `v*` tag protection, `dco` required) and decide Discussions (enable, or re-route `GOVERNANCE.md` to Issues) | OPS-03, OPS-04; D13 | 🔒 | 0.5 |
| ER-54 | Push-safety follow-ups to ER-07/ER-08: conflict-aware prune that runs after the guard preflight; per-tier baseline persistence with a failure-path save; `dev` preflight (update-set guard, collaboration lock, connection check); lock before planning; unified exit 130 for every declined prompt; replace the six hard `process.exit()` calls; 2026-11-07 note: `refresh` seeds baselines for pre-ER-07 workspaces, which today never gain one, and `push` reports "N records without baseline" (SNP-01); acceptance tests first — prune-conflict case via `fake.save`, `devCommands` preflight assertion (QA2-01/02); the `dev` gap is PDX-10 too | CORE-01…CORE-06; D15 | ✅ | 9 |
| ER-55 | MCP scope binding and fail-closed approval: `allowedScopes` applied to every write (read-before-write for record tools, required `scope` for scope-level tools); background-script scope from argument or guardrail with `global` gated; `instanceRole: production` implies required human approval and refuses without elicitation; `requireHumanApproval` guardrail key; classify `query` (with a credential-table denylist), `logout`, `use`, `config` and `mirror` in the trusted-CLI path; 2026-11-07 note: digest and length of the full payload in the elicitation and the audit (SEC2-03); tool-keyed approval class for the five mutating tools without `confirmDestructive`, `sync_fluent_build` as exec class (SEC2-04); fenced error results (SEC2-07); `.syncrona-mcp/`, `secrets.json`, `SYNCRONA_SECRETS_FILE` in the path denylist (SEC2-01); `allowedScopes` completeness test over every mutating tool with `{ sys_id }` arguments (QA2 R-01) | MCP-01…MCP-04; D14 | ✅ | 8 |
| ER-56 | Docs truth: extend `check-status-drift.js` to forbid unsourced literal test, coverage and advisory numbers in the status documents; fix the thirteen stale passages (`04-devops-docs.md` §4); redraw the push diagram in `docs/ARCHITECTURE.md`; rewrite the `release.yml` header and the mcp-server README safety sections; align `SECURITY.md` with ER-55; 2026-11-07 note: `TROUBLESHOOTING.md:64` contradicts `push --prune` (SNP-09); `ARCHITECTURE.md:89`, `:327` say two HTTP stacks, there are five (ARCH2-03); the lock is single-checkout and CAB wording is "cross-developer safety = git + ER-07" (SNP-06); a "Not covered" section in COMPATIBILITY.md (SNP-05); positioning sweep to D4 across the Pages title/eyebrow/h1/meta, GTM, BA, COMPARISON and the mcp README, and a truth pass on GTM, BA, PRODUCT_STATE with a now-sdk row in BA §4 (PDX-04, PDX-08); `SECURITY.md:262-264` literal advisory counts go under the same drift gate (DEP-11) | OPS-10, CORE-09, MCP-06 | 📋 | 4 |
| ER-57 | Staged CI: `timeout-minutes` on every `ci.yml` job; build → typecheck/lint/audit → tests so cheap failures fail fast with evidence; upload mcp-server coverage to Codecov under its own flag; 2026-11-07 note: `test:coverage:mcp` is the only mcp run in `check`; the macOS leg is build + tests; `bench:guard`, `verify:pack`, the pack smoke and Codecov run on ubuntu and `main` only (QA2-04, QA2-07); Windows: scope the per-file coverage floors away from the `windows` job, drop `continue-on-error` (`ci.yml:100`, `:360`), state the real status in `docs/COMPATIBILITY.md:19` (DEP-06, DEP-09) | OPS-05, OPS-06, MCP-07 | 📋 | 3 |
| ER-58 | Native Fluent engine maintenance (v1.4, D10): `packages/fluent/scripts/regen-goldens.mjs` with version stamps; weekly informational SDK-drift canary workflow; move `packages/core/src/fluentNativeTypes.ts` into `@syncrona/fluent`; 2026-11-07 note: `fixtures/PROVENANCE.md` and per-fixture `sdk-version.json`; the regen script refuses to run without a bumped stamp (QA2-08) | FM-01…FM-03, CORE-08 | 📋 | 6 |
| ER-59 | README diet: keep install, first push and the command table in `README.md`; move reference material to `docs/` and link it; docs-drift checker stays green; 2026-11-07 note: the quick start runs through the first push on a cold PDI (`--new`, update set, scope) with "Getting unstuck" rows for the three first-hour refusals; the Pages quick start is the same flow (PDX-03, PDX-09) | DX (2026-10-29), OPS R-09 | 📋 | 3 |

**Release assignment.** ER-52…ER-56 join v1.3.0 (23.5 h; the release-progress block tracks them).
ER-57 and ER-59 go to v1.3.1 (6 h). ER-58 waits for v1.4 because D10 keeps native-engine work out
of v1.3 (6 h). Notes without new hours were added to ER-20, ER-21, ER-22, ER-25, ER-29, ER-36,
ER-41 and ER-42 in the consolidated plan above.

**Sequencing.** Wave 1: ER-52, then the owner pushes `main` and runs ER-53. Wave 2: ER-55, then
ER-54. Wave 3: ER-56 (depends on ER-55 for the security wording). Wave 4: ER-57 and ER-59 in
parallel; ER-58 after v1.3.0.

## Holistic analysis 2026-11-07 — delivery plan

Six new lenses over 1.2.0 at `3086f15`, one week after the 2026-11-01 analysis: security threat
model, QA and test architecture, architecture metrics, ServiceNow platform semantics, dependencies
and supply chain, product/DX and funnel. Reports and the delivery plan are in
[`reviews/2026-11-07/`](reviews/2026-11-07/README.md); the items below use its finding IDs
(SEC2-, QA2-, ARCH2-, SNP-, DEP-, PDX-). Estimates are Opus 5.5 hours. Owner decisions D16…D23 are
listed in the plan.

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-60 | Start-up SHA-256 digest pin of `sync.mcp.guardrails.json` and `sync.config.js`; mutating and exec tools refuse when either file changed since start; optional out-of-workspace guardrails path | SEC2-02 | 📋 | 2 |
| ER-61 | Boundary gate sees cross-package edges: one `includeOnly` shared by `lint:boundaries` and `scripts/depcruise-selftest.mjs`, widened to the sibling `dist/index.*` entry points; the self-test asserts identical options | ARCH2-01 | Implemented (unreleased) | 2 |
| ER-62 | `exports` (and `types` for mcp-server) in all 17 manifests matching today's entry points; list the 2.0 narrowing of the `mirror` and `sn-transport` indexes | ARCH2-05 | 📋 | 3 |
| ER-63 | Compile-check `types/index.d.ts` against the runtime: a type-level test that assigns `createFluentEngine` to `SN.FluentModule` and the manifest builder's output to `SN.AppManifest` | ARCH2-10 | Implemented (unreleased) | 2 |
| ER-64 | Refuse `global` as a project scope with an explicit message in `init`, `refresh` and `push` | SNP-02; D19 | 📋 | 1 |
| ER-65 | `sys_package`-bound mode for global applications (discovery by `sys_package`, not `sys_scope`) | SNP-02; D19 | 📋 | 8 |
| ER-66 | `--allow-schema-change` guard: `sys_dictionary` type, length and reference changes are refused unless the flag is set | SNP-04 | 📋 | 2 |
| ER-67 | Stryker mutate lists cover `humanApproval.ts`, `policyConfig.ts`, `Watcher.ts`, `pushCommand.ts` and the full prune range of `pushPipeline.ts`; one measured weekly run before `--fail-under` | QA2-03 | 📋 | 1 |
| ER-68 | One real loopback mTLS handshake test: openssl CA and client certificate, `https.createServer({ requestCert: true, rejectUnauthorized: true })`, `sn-transport` driven with the cert/key/passphrase options | QA2 §3 mocked-only paths, R-08 | Implemented (unreleased) | 1.5 |
| ER-69 | Funnel instrumentation: `scripts/funnel-snapshot.mjs` reads `last-month` for all four packages, referrers and paths, manual KPI fields and a bot-floor line; one KPI sheet in `ROADMAP.md` with GTM pointing at it; validation-kit fixes (de-led questions, consent paragraph, interview-log template, pilot step 1 = `init`) | PDX-01, PDX-02, PDX-06 | 📋 | 4 |
| ER-70 | `deploy` goes through the push guard: scope check, update-set guard, collaboration lock, read-before-write, `--ci` target line; explicit WARN, or `--ci` refusal, when conflict detection is inactive | SEC2-05, SEC2-06 | 📋 | 2.5 |
| ER-71 | Lockfile gate: a script wired into `npm run check` fails when any non-link `package-lock.json` entry lacks `integrity` or when an optional platform-binding set (`@napi-rs/keyring`, 12 targets) is incomplete; runs against the lockfile ER-52 regenerates | DEP-03, DEP-04 | 📋 | 1.5 |
| ER-72 | The informational audit checks expiry dates and exact dev-only advisory IDs. The list is empty after dependency updates. See `SECURITY.md` | DEP-02 | Implemented (unreleased) | 1 |
| ER-73 | `@syncrona/mcp-server` tarball: no `.map` files (`sourceMap: false` or `inlineSources: true`), `types` and `exports` fields; `publishConfig.access: public` in `@syncrona/types`; ER-62 covers the other manifests | DEP-08 | Implemented (unreleased) | 1 |
| ER-74 | A local trailing timer replaces `lodash` in `Watcher.ts` (one package and 4.9 MB less in the install closure) | DEP-10 | Implemented (unreleased) | 0.5 |

**Release assignment.** ER-64, ER-67, ER-69, ER-70 and ER-71 join v1.3.0 (10 h; the
release-progress block tracks them). ER-60, ER-61, ER-63, ER-66, ER-68 and ER-72…ER-74 go to
v1.3.1 (12 h). ER-62 and ER-65 wait for v1.4 (11 h): `exports` can break deep imports, and the
`sys_package` mode is a new discovery path. Notes without new hours were added to ER-20, ER-22,
ER-25, ER-26, ER-27, ER-29, ER-30, ER-31, ER-35, ER-37, ER-39, ER-40, ER-41, ER-47, ER-49, ER-50,
ER-51, ER-52 and ER-54…ER-59 above.

**Sequencing.** Three lanes (plan §3 and §5.3). A, safety: ER-55 → ER-54 → ER-70 → ER-64 → ER-31 →
ER-37. B, evidence and runtime: ER-52 → ER-71 → ER-20 → ER-21 → ER-69 → ER-25 → ER-32. C, truth:
ER-67 in any free slot, ER-56 after ER-55. Critical path ER-55 → ER-54 → ER-70 → ER-37 → ER-28 → REL, 36.5 h, of
which 10 h waits on the owner's PDIs.

---

## Not planned (D10)

Cut from active plans by owner decision D10 (2026-10-30). Each is reopened only on a
concrete demand signal — an issue, a pilot requirement or repeated interview
evidence — and none is part of v1.3.0.

- **Homebrew tap** — the formula template in
  [`packaging/homebrew/`](packaging/homebrew/syncrona.rb) and the dormant
  `update-homebrew` release job stay in the repo; the tap repository is not created.
- **Native Windows installer** — [`packaging/windows/install.ps1`](packaging/windows/install.ps1)
  stays as an unverified script; Windows users run the CLI inside WSL2, and native
  Windows remains an Experimental tier.
- **SSO / authorization-code grant** — Basic, OAuth password, client-credentials
  and JWT-bearer, an inbound REST API key and mutual TLS cover non-interactive
  use; the interactive browser flow needs a registered OAuth app per instance.
- **SDK-F4 — API-key profiles in the Fluent tier** — the SDK's install,
  reinstall and update-set export endpoints accept only a UI session; revisit when
  the SDK gains a token-based credential type.

---

## Discovery & validation (continuous)

- 🔒 **Target persona / user-research loop** (BA1) — 5–8 interviews with the
  SI/consultancy beachhead to tie the roadmap to real demand.
- 🔒 **Quantify the value proposition** (BA2) — pilot with 1–2 teams to measure
  edit-loop cycle time, change safety, onboarding time, and impact-analysis time.

---

> **Note:** SyncroNow AI is now a **public** repository (2026-06-21) with CodeQL
> active, and the `@syncrona/*` packages are **live on npm** with provenance
> (0.9.1, 2026-08-17). Internal item IDs (G*, AR*, CR*, DX*, BA*)
> reference [`TODO`](TODO) and [`DONE`](DONE).
