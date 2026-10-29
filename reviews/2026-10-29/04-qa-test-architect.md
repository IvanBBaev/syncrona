# 04 — QA / Test Architect Review

| Field | Value |
|---|---|
| Role | Senior QA / Test Architect |
| Date | 2026-10-29 |
| Product | SyncroNow AI (`syncrona` 1.2.0) |
| Scope | Test pyramid, mocking strategy, coverage floors, mutation testing, live/contract testing against ServiceNow, release-family matrix, Windows, flakiness, runtime, fixture hygiene, CLI/MCP e2e, regression protection for destructive operations (`push --prune`, `repair --apply --prune`, mass-delete guard) |
| Method | Read the baseline (`reviews/2026-10-29/00-current-state.md`), every `jest.config.*`, `stryker.conf.json`, `codecov.yml`, `.github/workflows/*`, the coverage meta-gate scripts and representative tests. Static counts were taken with `grep`/`find`. I computed per-file mutation scores from the existing local report `packages/core/reports/mutation/core.json`. I ran one suite read-only (`npm test -w @syncrona/fluent`, which writes only `coverage/`). I made no network calls, instance calls, installs or git mutations. Statements marked **(inference)** are reasoned, not measured. |

---

## 1. Executive summary

The unit and governance layers of this repository are unusually rigorous:
- Per-file coverage floors are annotated with measured values, and a meta-test proves the annotations match.
- The mcp-server gate fails when a dist module is missing from the coverage report.
- The suite includes property-based tests, a stdio fuzz corpus, and a strict fake ServiceNow server in `packages/mirror`.
- The rules for destructive operations are covered by about 60 focused cases.

The weaknesses sit above the unit layer:
1. **No automated test talks to a real ServiceNow instance, or to recordings of one.** There are no cassettes, no nightly PDI job and no release-family matrix. The live evidence is manual and limited to Yokohama. After the 1.2.0 Table-API-only rewrite, `push --prune` and real-write push were not re-verified live (inference from ROADMAP).
2. **Mutation testing is not part of CI and is stale.** Every config has `break: null`. The latest report predates the IND rewrite, and the module that holds the mass-delete guard (`pushPipeline.ts`) has never been mutated. In `repairCommand.ts`, line coverage is 97.65%, yet 44 mutants survive. Coverage alone does not prove these tests are strong.
3. **The destructive paths are proven only through heavy module mocks.** No test drives the real CLI binary against a fake instance plus a real git repo and asserts the DELETE calls on the wire.
4. **Windows is non-blocking and runtime is high.** The fluent package alone took 8 min 14 s locally, because ts-jest type-checks every file.

**Verdict: 7 / 10.** The unit tests are excellent. Integration, contract and live confidence lag behind what a tool that deletes customer records needs.

---

## 2. Strengths

| # | Strength | Evidence |
|---|---|---|
| S1 | Measured per-file coverage floors with drift detection. Each floor carries a `// measured L / B` annotation, and the annotations are checked. | `packages/core/jest.config.cjs` (about 39 named floors, e.g. `repairCommand.ts` {lines 95, branches 91}); `scripts/check-coverage-annotations.mjs` (1002 lines); `coverageFloors.test.ts` (GATE-3) |
| S2 | The mcp-server coverage gate does not let unloaded modules hide. A dist module missing from the report fails the gate. | `packages/mcp-server/scripts/check-coverage-gate.js:395-405` |
| S3 | A strict, reusable fake ServiceNow server (GET only, keyset paging, faithful error envelopes) used by 16 mirror test files. | `packages/mirror/test/fakeInstance/{server,corpus,prng,query}.ts` |
| S4 | Property-based testing with fast-check in 11 files, plus golden serializer fixtures. | `grep -rl fast-check packages/*/src packages/*/test` → 11 files |
| S5 | A hostile stdio frame fuzz corpus with a liveness check for the MCP server. | `packages/mcp-server/test/stdioFuzz.test.js` |
| S6 | Thorough rule coverage for the mass-delete guard: the 25 vs 26 count edge, the floor of 5 vs 6, the share cases, an empty manifest treated as 100%, `--ci` requirements, dry run, a declined prompt exiting 130, and a failed create holding its delete. | `packages/core/src/tests/pushPrune.test.ts:601-638` (32 cases), `pushCommandPrune.test.ts` (31 cases) |
| S7 | Repair-prune tests use a real git repository with a pinned identity and hooks disabled. Test isolation is good. | `packages/core/src/tests/helpers/gitFixture.ts`; `repairPruneGitEvidence`, `repairPruneGitEdges`, `repairPruneConfirm` |
| S8 | Hermetic environment: the keychain is forced off, and the audit state dir is redirected to a tmpdir. 72 core test files use `mkdtemp`. | `packages/core/jest.setup.cjs` (`SYNCRONA_USE_KEYCHAIN=0`); `packages/mcp-server/test/isolate-state.cjs` |
| S9 | A real-HTTP network smoke: the real `snClient` runs against an `http.createServer` mock, covering OAuth bearer, 401 re-auth and an unreachable host. | `packages/core/src/tests/e2eNetworkSmoke.test.ts` (6 tests) |
| S10 | A pack-and-install smoke in CI tests the published tarball, not only the workspace. | `.github/workflows/ci.yml` (about lines 201-251) |
| S11 | The Stryker configs record why they are tuned the way they are: concurrency 4 because timeouts counted as kills inflated the score, and a repo-root command runner for the governance tests. | `packages/core/stryker.conf.json`, `packages/mcp-server/stryker.conf.json` |

---

## 3. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| QA-01 | High | No live or contract tests against ServiceNow in CI. There is no record/replay, no nightly PDI job and no release-family matrix. Manual live verification covers Yokohama only, and the destructive write paths were not re-verified after the 1.2.0 rewrite. | No `schedule:` in `.github/workflows/*.yml`; `ROADMAP.md:617` (record-replay blocked on an instance); `ROADMAP.md:541-550` (IND-9 live check covered download, push --dry-run, status, doctor and query only); `docs/COMPATIBILITY.md:25-38` | Contract drift in the Table API, ACL behaviour or the response shape of another release family reaches users first. This is highest-risk for push/prune, because they delete records. |
| QA-02 | High | Mutation testing is not in CI, is stale and is not enforced. `pushPipeline.ts`, which holds the mass-delete guard, is not in `mutate`. | `break: null` in every `stryker.conf.json`; no Stryker step in any workflow; `scripts/mutation-triage.mjs` header says "NOT A GATE"; report dated 2026-08-17, before the IND-7 rewrite on 2026-10-17; local Stryker 8.7.1 vs lockfile 10.0.0 (`npm ls` reports "invalid") | The 95–100% coverage floors give no guarantee that the tests would fail on a wrong operator. Surviving mutants in destructive modules are not tracked. |
| QA-03 | Medium-High | The destructive paths are tested only through module mocks. No CLI-level e2e runs push --prune or repair --apply --prune against a fake instance and asserts the DELETEs on the wire. The exact 20% share boundary is not pinned. | `pushCommandPrune.test.ts` has 9 `jest.unstable_mockModule` calls (config, FileUtils, snClient…); `pushPipeline.ts:2010-2040` (`share > 0.2`); `pushPrune.test.ts:601-638` tests 6/20, 6/40 and 9/40 but not 8/40 | A `>=` mutant or a change in wiring between the command, the pipeline and the HTTP layer can pass every test. |
| QA-04 | Medium | The mcp-server tests are untyped JS run against `dist/`, and they run twice in `npm run check`. Coverage is measured on dist without source maps. 46 files stub `globalThis.fetch`. No e2e sends `tools/call` over stdio to a fake ServiceNow. | `packages/mcp-server/test/*.test.js` (174 files, `require('../dist/...')`); `check` runs `test:mcp` and `test:coverage:mcp` (the gate spawns the full `node --test --experimental-test-coverage`); `check-coverage-gate.js:189` | Contract drift between the tests and the TS source shows up only at runtime. The local and CI gate takes twice as long. Coverage line numbers do not map to the sources. |
| QA-05 | Medium | Windows is not a blocking platform. The job uses `continue-on-error` and runs build and tests only. 15 test files skip by platform, and the git fixture sets `core.hooksPath=/dev/null`. | `.github/workflows/ci.yml:345-391`; `loggerCoverage` :105 (`posixIt`), `configCoverage` :403/:418, `envFile` :113/:126; `helpers/gitFixture.ts` | Windows regressions in path handling or git prune evidence can ship. The `/dev/null` hooks path may behave differently under Git for Windows (inference). |
| QA-06 | Medium | Some tests exist to reach coverage targets: 100% floors combined with 27 `istanbul ignore` pragmas and about 39 `*Coverage` / `*BranchEdges` / `*Edges` / `*RevNNN` files in core, plus 16 `.cov.test.js` files in mcp-server. Without mutation testing, the floors measure execution, not assertion strength. | `packages/{mirror,fluent}/jest.config.js` (100 floors); pragma counts (`shardStore.ts` 4, `runMirrorCommand.ts` 4, fluent `compile.ts` 4); core has 526 `unstable_mockModule` calls in 115 of 195 test files, and 19 files have 8 or more; about 19% of the 7102 `expect`s are call/interaction assertions | Reported coverage looks stronger than the real defect-detection power (see QA-02: repairCommand has 97.65% lines and 44 survivors). |
| QA-07 | Medium | Fluent depends on the real SDK's contract but is tested only against a fake SDK. The goldens are pinned to 4.13.6, there is no regeneration or diff path against the real SDK, and the SDK is not installed. | `packages/fluent/.../engine.test.ts:77` (fake SDK, version "4.13.3"); `build.test.ts:25,137` ("SDK 4.13 probe"); `ls node_modules/@servicenow` is empty; peer range `~4.13`; 871 golden files, 4.1 MB | A 4.13.x patch release can change output without anyone noticing, and the native engine is assumed to be equivalent to the SDK. |
| QA-08 | Medium | Test runtime is high, and there is no CI timeout. Fluent alone ran 1591 tests in 486.5 s (8:14 wall). ts-jest has no `isolatedModules`, so every file is type-checked. No job sets `timeout-minutes`. | Local run: `Tests: 1591 passed … Time: 486.553 s`, `146s user 147s system 59% cpu 8:14.62 total`; no `isolatedModules` in any `jest.config.*`; `grep timeout-minutes .github/workflows` → none | Feedback is slow, and a hung job burns the default 6 h. The machine may have been loaded by parallel review agents (inference); the ratio still holds. |
| QA-09 | Low-Medium | Wall-clock assertions create a flake risk, and fake timers are rarely used. | `auditLockContention.test.js:53` (`elapsed >= 450`), `insightCicdRun.test.js:1049` (`< 3000`), `processRunnerSettle:45` (`< 5000`), `processRunnerStdio:19` (`< 2500`), `core-clientRev170.test.ts:120,151` (`< 5000`), `genericUtils.test.ts:99` (`>= 8`); fake timers: core 7 files, mcp 1, mirror 0; 53 mcp files use `Date.now()` | Intermittent red builds on loaded CI runners, especially Windows and macOS. |
| QA-10 | Low | The CLI e2e smoke skips silently when `dist` is not built, and it covers only help, an unknown command, check-env and config show-defaults. | `packages/core/src/tests/e2eCliSmoke.test.ts:35` (`existsSync(CLI) ? describe : describe.skip`) | A broken build order turns the only binary-level test into a no-op that still reports green. |
| QA-11 | Low | Docs and config have drifted around the gates. Codecov is non-fatal. | The CI step name says 92/79/89/92, but the core floors are 95/88/95/95 (`ci.yml` about lines 113-145 vs `jest.config.cjs:101-105`); the `codecov.yml` comment says plugins "have no tests yet", but there are 9 plugin test files (one per plugin, webpack has 2); mirror and fluent jest comments cite stale suite and test counts; Codecov uploads use `fail_ci_if_error: false` | Reviewers trust labels that are wrong. The Codecov project/patch 90% gate can silently disappear when an upload fails. |
| QA-12 | Low | Test files are named after tickets (`*RevNNN`, `mcp-coreRev153`), which makes them hard to find. Governance and meta tests live in the mcp-server suite. | 7 core `RevNNN` files and 27 rev/sec-ticket files in mcp-server; 16 governance tests in mcp (changesetFixedGroup, ciCheckChain, depcruiseSelftest, verifyPackContents…), which forced Stryker for mcp to run from the repo root with `coverageAnalysis: off` at about 32 s per mutant | Behaviour is hard to find by feature. Mutating mcp is very expensive because of the coupling. |
| QA-13 | Low | Fixture and report hygiene. The local mutation report is 358 MB (gitignored but large), and the local Stryker install is stale. Core does not declare Stryker as a devDependency. | `.gitignore:32` (`**/reports/mutation/`); baseline §3.5; `npm ls @stryker-mutator/core` reports "invalid" | Results cannot be reproduced locally: anyone who runs `npx stryker` gets a different engine version. |

---

## 4. Detailed findings

### QA-01 — No live or contract testing (High)
- Every automated test runs offline. The repo has no recorded HTTP interactions (cassettes) to replay, so the request and response shapes the code assumes have never been checked against a real instance automatically.
- `ROADMAP.md:617` lists "Live E2E record-replay" as blocked on a live instance.
- `ROADMAP.md:323-345` (R1–R7) records live verification of push --create, push --prune and init --new on 2026-10-13.
- The IND programme rewrote the transport to be Table-API-only on 2026-10-18. Its live check (IND-9, `ROADMAP.md:541-550`) exercised only download, `push --dry-run`, status, doctor and query.
- **Inference:** the code that now issues real PATCH, POST and DELETE requests for push and prune has not run against an instance since the rewrite.
- These remain mocked-only (`ROADMAP.md`, baseline §4):
  - cicd install / publish / rollback
  - fluent move-to-app
  - composite data-model layout
  - mTLS
- There is no release-family matrix. `docs/COMPATIBILITY.md:25-38` states the gap honestly.

### QA-02 — Mutation testing is not a gate (High)

Per-file results I computed from `packages/core/reports/mutation/core.json` (2026-08-17):

| File | Score | Score if timeouts count as survived | Killed | Timeout | Survived | NoCov |
|---|---|---|---|---|---|---|
| FileUtils | 84.8 | 72.4 | 205 | 35 | 37 | 6 |
| genericUtils | 94.4 | 72.2 | 78 | 24 | 5 | 1 |
| repairCommand | 80.8 | 77.0 | 201 | 10 | 44 | 6 |
| PluginManager | 76.9 | 61.5 | 48 | 12 | 18 | 0 |
| downloadCheckpoint | 81.8 | 69.7 | 23 | 4 | 6 | 0 |

- `repairCommand.ts` is the module behind `repair --apply --prune`. Its line coverage is 97.65%, but 44 mutants survive and 6 have no coverage.
- Mutants that time out count as kills. That inflates the scores, as the core Stryker config itself documents.
- The modules that are not mutated at all are the ones with the highest blast radius:
  - `pushPipeline.ts` (prune and the mass-delete guard)
  - `snClient.ts` (733 mutants, deferred)
  - `manifestBuilder.ts` (738, deferred)
- On mcp-server, the four policy modules are mutated (safetyPolicy went from 63.14% to 94.90%, per the baseline), but only by hand.
- Nothing stops a regression in score, because every config has `break: null` and no workflow runs Stryker.

### QA-03 — The destructive-operation regression net is mock-bound (Medium-High)

The guard is:
```ts
tooMany  = count > PRUNE_MASS_DELETE_COUNT                                  // 25
tooLarge = count > PRUNE_MASS_DELETE_FLOOR && share > PRUNE_MASS_DELETE_SHARE // 5, 0.2
```
(`packages/core/src/pushPipeline.ts:2010-2040`)

- Tests pin both sides of the count limit and the floor. For the share, they pin only values clearly above and below 20%:
  - 6/20 = 30%
  - 6/40 = 15%
  - 9/40 = 22.5%
- If `share > 0.2` became `share >= 0.2`, every test would still pass. 8/40 (exactly 20%) is the missing case.
- At the command layer, `pushCommandPrune.test.ts` replaces config, FileUtils, snClient and others with `unstable_mockModule`. The tests therefore prove the rules but not the wiring.
- Repair prune is better: it uses a real git repo through `gitFixture.ts`. But the instance side is still mocked.
- No test runs `node dist/cli.js push --prune --ci ...` against a fake instance and then asserts the exact set of DELETE requests it received.
- The mirror `FakeInstanceServer` is the natural base for such a test. It is GET-only today, and it is not shared outside `packages/mirror`.

### QA-04 — The mcp-server test architecture (Medium)
- The 174 test files are plain JS that `require` compiled `dist/`. TypeScript never checks the tests against the source types.
- `npm run check` executes the suite twice: once plainly, and once inside `check-coverage-gate.js`.
- Coverage is gathered with `--experimental-test-coverage` on dist without source maps (`check-coverage-gate.js:189`), so reported line numbers are dist lines.
- 46 files monkey-patch `globalThis.fetch`.
- `stdioFuzz.test.js` proves the server survives hostile frames. No test proves that a well-formed `tools/call` over real stdio reaches a fake ServiceNow and returns the expected MCP result. That is the path an AI client actually uses.

### QA-05 — Windows (Medium)
- The Windows job (`ci.yml:345-391`) is `continue-on-error: true` and skips the coverage and pack steps.
- 15 test files carry platform-skip logic.
- The git fixture sets `core.hooksPath=/dev/null`. **Inference:** Git for Windows usually maps `/dev/null` to `NUL`, but this is unverified here. If it does not work, repair-prune evidence tests either fail or run hooks from the developer's machine.
- Whether Windows is a supported platform is an owner decision (see the open questions). Today the docs and CI are ambiguous.

### QA-06 — Coverage floor credibility (Medium)
- The floors are honest in the sense that they are measured and annotated.
- But 100% floors on mirror, fluent and redaction push contributors toward:
  - `istanbul ignore` pragmas (27 in src)
  - files whose names say they exist to reach coverage (`*Coverage`, `*BranchEdges`, `.cov.test.js`)
- I sampled `commandHelpersBranchEdges.test.ts`. Its test names describe behaviour, but most assertions are about calls made to mocks.
- About 19% of core expectations assert interactions (`toHaveBeenCalled*`), which is acceptable. The concentration in the 19 files with 8 or more module mocks is the concern.
- The floors become credible once a mutation-score floor sits next to them (see QA-02).

### QA-07 — Fluent SDK contract drift (Medium)
- The native engine is meant to stand in for the real SDK (`@servicenow/sdk`).
- The only proof of equivalence is a golden set of 871 files captured from an "SDK 4.13 probe" pinned to 4.13.6 (`build.test.ts:25,137`).
- The adapter tests use a fake SDK reporting "4.13.3" (`engine.test.ts:77`).
- The peer range `~4.13` accepts future patch versions.
- No script reruns the real SDK and diffs its output against the goldens, and the SDK is not installed locally.

### QA-08 — Runtime (Medium)
Measured result of `npm test -w @syncrona/fluent`:
- 99 suites, 1591 tests, all passing, 100% coverage
- 486.5 s of Jest time, 8:14 wall

Notes:
- The baseline's grep-based estimate of about 663 cases undercounts because of `it.each`.
- Without `isolatedModules`, ts-jest runs a full type-check per test file. Type-checking already happens once in `tsc -b`, so this work is duplicated.
- CI has no `timeout-minutes`, so a hang costs up to the 6 h default.
- **Inference:** the run was probably slowed by parallel review agents on the same machine. The type-check overhead is still the dominant fixed cost.

### QA-09 — Flakiness (Low-Medium)
- Six assertions compare wall-clock durations against fixed limits (listed in the table).
- `elapsed >= 450` in `auditLockContention.test.js:53` is a lower bound. Lower bounds on real time are usually safe, but upper bounds such as `< 2500` and `< 3000` break on overloaded runners.
- Mirror uses no fake timers, and mcp uses them in only 1 file, while 53 mcp files read `Date.now()`.

### QA-10 to QA-13 (Low)
The evidence is in the findings table. These are cheap fixes:
- Fail e2eCliSmoke loudly under `CI=true`.
- Correct the CI step label and the `codecov.yml` comment.
- Make Codecov uploads fatal once the uploads are stable.
- Rename `RevNNN` files to behaviour names.
- Move the governance tests into a root-level suite.
- Refresh the local Stryker install and delete the 358 MB report.

---

## 5. Recommendations

| ID | Recommendation | Priority | Effort (Opus-5.5 h) | Depends on | Owner-blocked? |
|---|---|---|---|---|---|
| R01 | Add a CI mutation job: Stryker incremental mode (`--incremental` with a cached `stryker-incremental.json`), scoped to the destructive and policy modules (`pushPipeline`, `repairCommand`, `FileUtils`, mcp `safetyPolicy`/`inputValidation`/`endpointPolicy`), with `break` thresholds set a few points below the current scores. Run it on PRs that touch those files plus a weekly full run. | P0 | 4 | R17 | No (CI minutes budget is a soft question) |
| R02 | Pin the exact share boundary (8/40 allowed, 9/40 refused, and 5/5 vs 6/6 at the floor) and add `pushPipeline.ts` to the core Stryker `mutate` list. | P0 | 1 | — | No |
| R03 | Build a destructive-path e2e harness. Extract the mirror `FakeInstanceServer` into a shared test package and add PATCH/POST/DELETE with a request journal. Drive the built CLI binary against it with a real git repo through `gitFixture`. Assert the exact DELETE set for `push --prune`, `push --prune --ci` without scope (refused), the mass-delete refusal, `--allow-mass-delete`, and `repair --apply --prune` (`--dry-run` deletes nothing). | P0 | 6 | — | No |
| R04 | Add record/replay contract tests. Record cassettes (secrets redacted with the existing redaction package) for download, push, create, prune, query and cicd on a PDI. Replay them offline in every CI run. Add a scheduled `nightly-live.yml` that re-records against the PDI and fails on schema diffs. | P1 | 8 | R03 | Yes (PDI and GitHub secret) |
| R05 | Run a one-off live re-verification of real-write `push`, `push --create` and `push --prune` after the IND-1 rewrite, and record the result in ROADMAP. | P1 | 2 | — | Yes (instance access) |
| R06 | Add an MCP stdio e2e. Spawn the built server, send `initialize`, `tools/list` and `tools/call` (a read tool and a gated write tool) over real stdio against the fake instance, and assert the results and the audit entries. | P1 | 3 | R03 (fake server) | No |
| R07 | Add a Fluent SDK differential job. In CI only, install `@servicenow/sdk@~4.13` and run SDK build and native build on the golden inputs, diffing the output. Add `scripts/regen-fluent-goldens.mjs`. | P1 | 3 | — | Partly (SDK license acceptable in CI?) |
| R08 | Set ts-jest `isolatedModules: true` (type-checking stays in `tsc -b`), or switch to `@swc/jest`. Add `timeout-minutes` to every CI job. | P1 | 2 | — | No |
| R09 | Run the mcp suite once in `check`: have `test:coverage:mcp` replace `test:mcp` and emit source maps so coverage maps to `src/`. | P1 | 1.5 | — | No |
| R10 | Type-check the mcp tests: either `// @ts-check` plus `checkJs` against `dist/*.d.ts`, or migrate them to TS (AR9). | P2 | 6 | R09 | No |
| R11 | Make Windows a required job (drop `continue-on-error`), fix or justify each of the 15 platform skips, and use an empty temp dir for `core.hooksPath` instead of `/dev/null`. | P2 | 5 | — | Yes (is Windows supported?) |
| R12 | Replace wall-clock upper bounds with fake timers or injected clocks in the six listed tests. | P2 | 2 | — | No |
| R13 | Add a release-family matrix: cassettes per family (at least the current one and the previous one), replayed in CI, with the nightly job looping over the available PDIs. | P2 | 4 | R04 | Yes (instances per family) |
| R14 | Make `e2eCliSmoke` fail instead of skipping when `CI=true` and `dist` is missing. | P3 | 0.5 | — | No |
| R15 | Fix the drift: the CI step label (95/88/95/95), the `codecov.yml` plugin comment, and the stale jest comments. Set Codecov `fail_ci_if_error: true` once uploads are stable. | P3 | 1 | — | No |
| R16 | Rename `*RevNNN` / ticket-named tests to behaviour names, and move the governance and meta tests out of mcp-server into a root `test/governance` suite. That also lets mcp Stryker use `perTest` coverage. | P3 | 4 | — | No |
| R17 | Hygiene: align local Stryker with the lockfile (10.0.0), declare it as a devDependency in each mutated package, delete the 358 MB stale report, and keep reports as CI artifacts only. | P3 | 0.5 | — | No |

**Total: 53.5 Opus-5.5 hours.** Of these, 22 h are P0 + P1 work that is not blocked on the owner. 19 h are owner-blocked or partly blocked (R04, R05, R07, R11, R13).

---

## 6. Target test strategy

| Layer | Purpose | Tooling | Gate |
|---|---|---|---|
| Unit and property | Pure rules (guards, parsers, serializers, policies) | Jest (ts-jest with `isolatedModules` or swc), fast-check, `node:test` for mcp | Per-file coverage floors (keep) **plus** mutation-score floors on critical modules |
| Component (in-process) | Command → pipeline → transport wiring with only the network faked | Real modules, `FakeInstanceServer` over HTTP, real git via `gitFixture` | Required in CI on all three OSes |
| Contract (offline) | Request and response shapes match the real ServiceNow, per release family | Redacted cassettes recorded on a PDI, replayed in CI | Required; a schema diff fails |
| CLI / MCP e2e | The built artefact works end to end | Spawn `dist/cli.js` and the MCP server over stdio against the fake instance; the pack-install smoke | Required on Linux; nightly on Windows and macOS |
| Live | Real instance behaviour (ACLs, cicd trackers, mTLS) | Scheduled nightly workflow plus the manual release checklist | Nightly failure opens an issue; release blocked on a green nightly |
| Mutation | Proves the tests can fail | Stryker incremental on PRs touching critical modules, weekly full run | `break` thresholds on destructive and policy modules |
| Differential | Native Fluent engine matches the SDK | SDK installed in an optional CI job; goldens regenerated by a script | Required when `packages/fluent` changes |

Principles:
- Every destructive operation keeps its rule tests and also gets a wire-level test that asserts the exact DELETE set, a mutation floor, and a live check in the nightly job.
- Mock the network boundary, not the internal modules.
- Raise coverage floors only together with mutation floors.

---

## 7. Open questions for the owner

1. Can a dedicated PDI (or two, for different release families) be provisioned, with credentials stored as GitHub Actions secrets for a nightly live job and cassette recording?
2. Which ServiceNow release families must 1.2.x officially support? This sets the size of the contract matrix.
3. Is Windows a supported platform for 1.2.x? If yes, the Windows job must become blocking.
4. What CI-minutes budget is acceptable for mutation testing: PR-scoped incremental only, or also a weekly full run (about 30–60 min)?
5. Is installing `@servicenow/sdk` in a CI-only job acceptable under its license, so the native Fluent engine can be diffed against the real SDK?
6. Should the release checklist require a green live or nightly run before publishing to npm?
