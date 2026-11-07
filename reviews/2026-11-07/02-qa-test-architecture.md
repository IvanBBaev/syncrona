# QA and test architecture — holistic analysis 2026-11-07

| | |
|---|---|
| Subject | `main` at `3086f15` (version 1.2.0, 17 workspaces, Node 22) |
| Date | 2026-11-07 |
| Lens | Test pyramid per package, mocked-only paths, the tests behind CORE-01/03 and MCP-01/03, gate economics, flakiness, mutation testing, test code quality, Fluent goldens |
| Score | 7.5 / 10 |
| Method | Static read plus counting commands only: `find … -name '*.test.*'`, `grep -rnE '^\s*(it\|test)(\.each…)?\('`, `grep -rl` for seams (`createServer`, `mkdtemp`, `unstable_mockModule`, `Date.now`, `useFakeTimers`, `numRuns`), `wc -l`, `du -sh`, the committed `packages/core/junit.xml`, and three single-file runs `node --test test/<file>.js` in `packages/mcp-server` against the existing `dist/`. No `npm install`, no `npm run check`, no whole-package suite, no instance or network call, no file modified. |
| Not verified | Wall-clock of the mcp, mirror and fluent suites (no junit committed for them); CI run durations (no network); the last Stryker scores (reports are git-ignored, `.gitignore:32`, and the local `packages/core/reports/mutation/core.json` is dated Aug 17). |

## 1. Summary

Since the 2026-10-29 QA review two of its three HIGH items landed: mutation testing runs in CI
(`.github/workflows/mutation.yml`, ER-14) and the destructive CLI paths run end to end against a
fake HTTPS instance (`packages/core/src/tests/e2eDestructive.test.ts`, ER-15). The pyramid is wide
and deep — 363 test files, about 6,900 `it`/`test` sites (3,362 executed cases in core alone),
11 property files, 2 fuzzers, 7 contract files, 703 XML goldens — and the gate is hygienic (no
`.only`/`.skip`/`.todo`, no fixed ports, home directory isolated by `test/isolate-state.cjs`).

The new material is about what the tests *agree with*. The four 2026-11-01 findings that
ER-54/ER-55 will fix are not just untested gaps: in three of the four cases a test today pins the
unsafe behaviour as the contract (QA2-01), and the fixtures that could have caught them already
exist and were not used for that case (QA2-02). The mutation configs exclude exactly those modules
(QA2-03), so the weekly run cannot notice either. The rest is economics (mcp suite run twice in
`check`, two full OS legs, no job timeouts — QA2-04), one new sub-110 ms wall-clock assertion
(QA2-05), a tool-name-only MCP contract (QA2-06), and golden regeneration with no provenance
(QA2-07).

## 2. Pyramid per package

Counts from `find packages -path '*/node_modules' -prune -o -name '*.test.*' -print` (excluding `dist`)
and `grep -rnE '^\s*(it|test)(\.each\(…\))?\('` on 2026-11-07. "Cases" are source sites; `.each`
rows expand at run time (core: 151 `.each` sites → 3,362 executed cases per `packages/core/junit.xml:2`).

| Package | Files | Cases | Unit | Mocked transport | Property | Fuzz | Contract | Golden | E2E (dist binary) | Live |
|---|---|---|---|---|---|---|---|---|---|---|
| core | 196 | 2,705 | bulk | 4 files with `createServer` (`e2eDestructive`, `e2eNetworkSmoke`, +2) | 4 | 0 | 1 (`pluginContract`) | 0 | 3 (`e2eDestructive`, `e2eCliSmoke`, `e2eNetworkSmoke`) | 0 |
| mcp-server | 187 | 2,069 | bulk | 6 files with `createServer`; 0 `globalThis.fetch` stubs | 2 | 1 (`stdioFuzz`) | 5 | 0 | 0 | 0 |
| mirror | 46 | 953 | bulk | 18 files use `FakeInstanceServer` (GET-only) | 3 | 1 (`recordPath`) | 0 | 0 | 0 | 0 |
| fluent | 99 | 663 | bulk | `install.test.ts` with injected `FakeInstance.fetch` | 0 | 0 | 0 | 29 `*Golden.test.ts` + `build.test.ts` over 703 XML | 0 | 0 |
| sn-transport | 6 | 155 | all | stubbed fetch | 1 | 0 | 0 | 0 | 0 | 0 |
| jira | 9 | 139 | all | stubbed fetch | 1 | 0 | 0 | 0 | 0 | 0 |
| credential-store | 7 | 78 | all | — | 0 | 0 | 0 | 0 | 0 | 0 |
| redaction | 4 | 24 | 3 | — | 0 | 0 | 1 (`packageContract`) | 0 | 0 | 0 |
| 8 build plugins | 9 | 112 | all | — | 0 | 0 | 0 | 0 | 0 | 0 |
| types | 0 | 0 | — | — | — | — | — | — | — | — |
| **Total** | **363** | **≈6,900** | | | **11** | **2** | **7** | **30** | **3** | **0** |

Timing evidence actually measured: `packages/core/junit.xml:2` reports 3,362 tests, 196 suites,
summed suite time 68.5 s; the five slowest suites are `e2eDestructive` 28.7 s, `buildCicdRequest`
27.9 s, `planFluentAction` 26.3 s, `baseType` 21.3 s, `metaFields` 20.9 s — four of the five are
pure unit suites, so the cost is ts-jest compilation of large modules, not I/O (PLAUSIBLE).
Single mcp files against `dist/`: `contract.test.js` 41 tests in 1.38 s wall, `toolAnnotations.contract.test.js`
5 in 0.37 s, `er01HumanApproval.test.js` 14 in 0.53 s (CONFIRMED, `/usr/bin/time -p`).

### Mocked-only paths and the ER item that would cover each

| Path | Where it is tested today | Seam | Covered by |
|---|---|---|---|
| `cicd install/publish/rollback` | `packages/core/src/tests/cicdCommand.test.ts` (1,442 lines) | mocked client; transport errors are hand-built `TypeError("fetch failed")` (`:764-767`, `:1001`) | ER-27 record/replay, ER-28 live |
| `fluent install` | `packages/fluent/test/install.test.ts:15,43` | `FakeInstance.fetch` injected into `nativeInstall` | ER-27 / ER-28 |
| `move-to-app` | `packages/core/src/tests/fluentCommand.test.ts`, `packages/fluent/test/engine.test.ts` | mocked SDK/client | ER-28 |
| mTLS | `packages/sn-transport/test/authMethods.test.ts:462-475` (policy fields only); `packages/mcp-server/test/dispatcherCertRotation.test.js:8` ("fake PEM is fine" — undici parses lazily) | no client-certificate handshake anywhere; only `e2eDestructive` and `mcp-server/test/authMethods.test.js` start an `https.createServer` | none — see R-08 |
| OAuth (password / client-credentials / jwt-bearer) | `packages/sn-transport/test/authMethods.test.ts:36-156`, `packages/core/src/tests/oauth.test.ts`, `cicdOAuthTokenCount.test.ts` | stubbed fetch | ER-28 |
| mirror sweep vs. real instance | `packages/mirror/test/fakeInstance/` (8 files, 18 consumers) | in-process HTTP fake, GET only | ER-27 nightly |

## 3. Findings

| ID | Severity | Verdict | One line |
|---|---|---|---|
| QA2-01 | HIGH | CONFIRMED | Tests pin the unsafe behaviour behind MCP-03 and CORE-01/03; they must change with ER-54/ER-55 |
| QA2-02 | HIGH | CONFIRMED | The fixtures that would have caught CORE-01 and MCP-01 exist and lack the one case each |
| QA2-03 | HIGH | CONFIRMED | Stryker `mutate` lists exclude `humanApproval.ts`, `policyConfig.ts`, `Watcher.ts`, `pushCommand.ts` and `pruneRecords` |
| QA2-04 | MEDIUM | CONFIRMED | `check` runs the mcp suite twice; CI runs the whole gate on two OSes with no `timeout-minutes` |
| QA2-05 | MEDIUM | CONFIRMED | New 110 ms wall-clock upper bound against a real local server; older bounds remain |
| QA2-06 | MEDIUM | CONFIRMED | The MCP tool contract checks names only; nothing asserts `additionalProperties`/`outputSchema` per tool |
| QA2-07 | LOW | CONFIRMED | 703 goldens compared byte for byte with no provenance stamp or regeneration script |
| QA2-08 | LOW | CONFIRMED | Three unrelated fake instances, 532 `unstable_mockModule` calls, 2,885-line test file |

## 4. Detailed findings

### QA2-01 — tests pin the behaviour ER-54/ER-55 will change (HIGH, extends ER-54/ER-55)
- `packages/mcp-server/test/er01HumanApproval.test.js:235-249` — `assert.deepEqual(decision, { allowed: true, approval: 'client-unsupported', approvalClass: 'destructive' })` for a port with `supports: false` and the default guardrail config. The only refusal case is the env switch (`:252-262`, `REQUIRE_HUMAN_APPROVAL_ENV`). Source: `packages/mcp-server/src/humanApproval.ts:207-220`. Under ER-55 ("`instanceRole: production` implies required human approval and refuses without elicitation", `ROADMAP.md:469`) this file needs a production case; the deepEqual will fail the moment the decision gains a field.
- `packages/core/src/tests/pushCommandPrune.test.ts:9` documents "the order prune -> pushFiles in a real run" as the tested contract; ER-54 moves prune after the guard preflight (`ROADMAP.md:468`). Source: `packages/core/src/pushCommand.ts:1272` (`pruneRecords`) before `:1283` (`pushFiles`), update-set check at `:1198-1209`.
- `packages/core/src/tests/watcherQueue.test.ts:326` — `expect(mockPushFiles).toHaveBeenCalledWith([], undefined, { force: false })` pins the direct call at `packages/core/src/Watcher.ts:184`. No watcher or dev test mentions an update-set guard or lock (`grep -rln "updateSet|collaborationLock|acquireLock" watcher*.test.ts dev*.test.ts` → none).
- Impact: a green suite today is evidence *for* the fail-open and guard-less paths. Fix: rewrite these three as the ER-54/ER-55 acceptance tests (R-01).

### QA2-02 — the catching tests were one case away (HIGH, extends ER-54/ER-55)
- CORE-01: `packages/core/src/tests/helpers/fakeTableApi.ts:40-43,122` already models `sys_mod_count` with a `save` that bumps it, and `e2eDestructive.test.ts:256-316` uses it for the ER-07 push conflict. The `push --prune` block (`:153-254`) never bumps a doomed record before `--prune`; `packages/core/src/tests/pushPrune.test.ts:145-159` gives `planRecordPrune` a client with only `getRecordScope`, `deleteRecord`, `getScopeId`. One e2e case "a deleted-locally record saved on the instance since the pull is refused by `--prune`" would have failed at `pushPipeline.ts:2189-2271`.
- MCP-01: `packages/mcp-server/test/er06SafeSurface.test.js:187-199` covers "scope outside the list" and "`sync_cicd_run` by `appSysId` alone"; there is no case for a record write carrying neither `scope` nor `appSysId` while `allowedScopes` is set — the branch at `packages/mcp-server/src/policyConfig.ts:464` (`typeof args.scope === "string" ? … : ""`; `isScopeAllowed` at `:416`; the 2026-11-01 report's `:461` is the empty-list early return three lines above and its `:417` the body of `isScopeAllowed`, so both reports point at the same branch) then returns allowed. The package already has the right pattern: `safetyPolicy.tableCompleteness.test.js` iterates a policy table; the same iteration over every mutating tool with `allowedScopes: ['x_a']` and `{ sys_id }` args would have listed the fail-open tools.
- CORE-03: a `devCommands.test.ts` assertion that `checkPushUpdateSet`/the lock runs before `startWatching` (the thing `pushCommand.ts:1198-1209` does and `Watcher.ts:11-14` does not import).

### QA2-03 — mutation testing excludes the modules behind the findings (HIGH, extends ER-14 → new ER-67)
- `packages/core/stryker.conf.json` mutates `pushPipeline.ts:1879-2243` plus five utility modules; `planRecordPrune` (`:2189`) and the mass-delete limit (`:2087-2115`) are inside, `pruneRecords` (`:2272`, file ends `:2375`) is outside, and `pushCommand.ts`, `Watcher.ts`, `appUtils.ts` are not listed.
- `packages/mcp-server/stryker.conf.json` mutates `safetyPolicy`, `inputValidation`, `createTablePolicy`, `endpointPolicy` and states "servicenowCore.ts and policyConfig.ts are intentionally OUT of scope"; `humanApproval.ts` is absent. `thresholds.break` is `null` in all four configs; the only gate is `scripts/mutation-triage.mjs --fail-under` (core 60, mcp 90) in `mutation.yml`, whose PR path filter therefore never triggers on a change to these files.
- Impact: the weekly run (ER-14, 180-min cap) cannot see a `!` flipped in `humanApproval.ts:207` or `policyConfig.ts:464`. Fix: R-02.

### QA2-04 — gate economics (MEDIUM, extends ER-57)
- Root `package.json`: `test` → `test:mcp` (full `node --test` suite), then `test:coverage:gates` → `test:coverage:mcp` → `check-coverage-gate.js:726-732` spawns the full suite again with `--experimental-test-coverage`. `packages/mcp-server/scripts/quality-gates.sh` skips its own run under `SKIP_TESTS=1`, so `check` runs mcp exactly twice (not three times); its comment names the double run as known. Wall-clock of one run not measured here.
- `.github/workflows/ci.yml:28-30` runs the whole `check` chain (build, lint, tests, coverage gates, annotations, `quality:all`, `verify:pack`, `bench:guard`, `scan:secrets`, pack-install smoke, 7 Codecov uploads) on `ubuntu-latest` and `macos-latest`; `windows` (`:358-391`) repeats build + 4 test steps as `continue-on-error`. `grep -n timeout-minutes .github/workflows/ci.yml` → none; only `mutation.yml` has one (180).
- Candidates to run on `main` only or on one OS only: `bench:guard`, `verify:pack`, pack-install smoke, Codecov uploads, the governance scripts; macOS needs build + tests at most. The `npm audit` steps still precede the build (`:54-55`, `:91-92`; ER-52).

### QA2-05 — flakiness (MEDIUM, extends ER-50)
- New since 2026-10-29: `packages/mirror/test/fakeInstanceFaults.test.ts:381-382` asserts `pageElapsed >= 110` **and** `statsElapsed < 110` ms for two real HTTP round trips to an in-process server; a loaded shared runner (the same one running two OS legs) can miss a 110 ms ceiling. `packages/credential-store/test/keychainProvisionRace.test.ts:191` (`mtime` within 5 s) is benign.
- Observed while this package's own gate ran (2026-11-07, host load average above 50): 13 tests in `packages/mirror` timed out on jest's 5 s default — the `beforeAll` of `catalogService.test.ts:140`, which starts the fake instance and builds the whole fixture catalog at `pageSize: 5` for 12 tests, and `fakeInstance.test.ts:195`, which pages 24,000 rows in 24 requests. The isolated re-run of the package passed 1369/1369. Neither site declares a timeout; the failure is load, not logic, which is exactly the class of flake a shared CI runner produces (QA2-04).
- Still present from the earlier list: `processRunnerSettle.test.js:45` (< 5000), `processRunnerStdio.test.js:19` (< 2500), `core-clientRev170.test.ts:120,151`, `insightCicdRun.test.js:1049`.
- `Date.now()` appears in 56 of 187 mcp test files versus 1 file with fake timers (`grep -rl "useFakeTimers|mock.timers"` → core 7, fluent 1, jira 1, mcp 1); `backgroundScriptAuthBudget.test.js:133` documents an in-file ordering dependency ("Runs first: the next test jumps Date.now() forward").
- Clean: zero `.only`/`.skip`/`.todo`; platform skips are conditional and explicit (`e2eDestructive.test.ts:23-25`, `fluentBuild.test.js:1051,1060,1109`); no fixed ports; fast-check has 58 `numRuns` sites and no pinned seed outside a documented reproduction comment (`jira/test/adf.property.test.ts:258`).

### QA2-06 — tool contract is name-only (MEDIUM, extends ER-22; MCP-05)
- `packages/mcp-server/scripts/check-tool-contract.js:7,82,154-159` checks a `REQUIRED_TOOLS` floor, duplicates and a name hash; `test/toolAnnotations.contract.test.js:18-54` checks the four annotation hints. `grep -rn additionalProperties test/` hits only fixture literals in `tool-reference.test.js:150,176`; `outputSchema` appears in 4 test files, none iterating the tool list.
- `src/toolSchemas.ts` declares 63 tools (`grep -c 'name: "'`), 10 `additionalProperties` and 8 `outputSchema` occurrences. A shape contract with a shrinking allowlist (R-06) is a 1-hour gate that does not wait for the 16-hour Zod rewrite.

### QA2-07 — golden mechanics (LOW, extends ER-58; FM-01)
- `find packages/fluent/test/fixtures -name '*.xml' | wc -l` → 703 (871 files, 4.1 MB, 44 fixture directories). Compared byte for byte, file name prefixed so a mismatch names the file: `test/compiler/testGolden.test.ts:31-38`, `test/build.test.ts:169-171`; the only normalisations are the SBOM tool string (`build.test.ts:165-166`) and the pinned clock/serial (`build.test.ts:40-43`).
- Provenance lives in test comments only ("SDK 4.13.6 probe", `testGolden.test.ts:3`); no `fixtures/*.md`, no version stamp, no regeneration script (`ls packages/fluent/scripts` → none). A regeneration PR is a 703-file diff with nothing to diff it against.

### QA2-08 — test code quality (LOW, extends ER-26/ER-50)
- Three independent fake instances: `core/src/tests/helpers/fakeTableApi.ts` (HTTPS + openssl), `mirror/test/fakeInstance/` (8 files), `fluent/test/helpers/fakeInstance.ts` (fetch-injected), plus ad-hoc `createServer` in 6 mcp files. `mkdtemp` in 75 core, 64 mcp, 11 mirror, 4 fluent, 4 credential-store files. `jest.unstable_mockModule`: 532 calls in 117 core files.
- Largest files: `mcp-server/test/index.test.js` 2,885 lines, `core/src/tests/fluentCommand.test.ts` 2,158, `mcp-server/test/insightCicdRun.test.js` 1,800. Naming noise persists: 8 `*Coverage.test.ts`, 16 `.cov.test.js`, 7 `Rev[0-9]*`, 17 `*Edges.test.ts`.

## 5. Recommendations (Opus 5.5 hours)

| ID | Hours | Extends / proposes | What |
|---|---|---|---|
| R-01 | 1.5 | ER-54, ER-55 (acceptance tests) | Write the four catching tests first: e2eDestructive prune-conflict case via `fake.save`; `devCommands` preflight assertion; `allowedScopes` completeness over every mutating tool with `{ sys_id }` args; `production` + `supports: false` → refused. Rewrite `er01HumanApproval.test.js:235-249`, `pushCommandPrune.test.ts` order, `watcherQueue.test.ts:326` as the new contract. |
| R-02 | 1.0 | new ER-67 | Add `humanApproval.ts`, `policyConfig.ts` to the mcp `mutate` list and extend core to `pushPipeline.ts:1879-2375` + `Watcher.ts`; measure the mutant count in one weekly run before setting `--fail-under`. |
| R-03 | 0.5 | ER-57 | Make `test:coverage:mcp` the only mcp run in `check` (drop `test:mcp` from root `test`, or have the gate emit the test result). |
| R-04 | 1.0 | ER-57 | `timeout-minutes` on every `ci.yml` job; macOS leg = build + tests; `bench:guard`, `verify:pack`, pack-install smoke and Codecov on ubuntu and `main` only. |
| R-05 | 0.5 | ER-50 | Replace `fakeInstanceFaults.test.ts:382` with a relative bound (`statsElapsed < pageElapsed`) or a fake clock; same treatment for `processRunnerStdio.test.js:19`; explicit timeouts on `catalogService.test.ts:140` and `fakeInstance.test.ts:195` (the two sites that timed out under load on 2026-11-07). |
| R-06 | 1.0 | ER-22 (early gate) | `toolSchemas.contract.test.js`: every tool has `additionalProperties: false` and an `outputSchema`, with an explicit shrinking allowlist of the current exceptions. |
| R-07 | 1.0 | ER-58 | `fixtures/PROVENANCE.md` + per-fixture `sdk-version.json`; the regen script refuses to run without bumping the stamp. |
| R-08 | 1.5 | new ER-68 (ER-27 gets a note) | One real mTLS handshake test: openssl CA + client cert (reuse `fakeTableApi.hasOpenssl`), `https.createServer({ requestCert: true, rejectUnauthorized: true })`, drive `sn-transport` with the cert/key/passphrase options. |
| R-09 | 1.0 | ER-26 | Seed `@syncrona/test-support` with `fakeTableApi`, `gitFixture` and a `withTempDir` helper; migrate the fluent fake as the second consumer. |
| **Total** | **9.0** | | |

## 6. Open questions for the owner

1. ER-55: should the non-production default stay fail-open (`client-unsupported` → allowed) with only `production` refusing, or should the default become `requireHumanApproval: true`? R-01 writes the test either way, but the deepEqual at `er01HumanApproval.test.js:245-249` encodes the first reading.
2. Is macOS a release-relevant platform (users on it) or a second Linux? If the latter, R-04 reduces it to build + tests.
3. Mutation budget: the weekly run has a 180-minute cap and a 36-minute mcp leg; is adding `policyConfig.ts`/`humanApproval.ts` acceptable even if it doubles that leg (count unknown until measured)?
4. Golden regeneration: who approves a 703-file diff and against which SDK pin policy (D10)?

## 7. Handling notes

- Read-only review: no tracked file modified, no `npm install`, no whole-package suite, no `npm run check`, no instance or network call. The three single-file runs used the existing `packages/mcp-server/dist/` (41 + 5 + 14 tests, all passing).
- Known findings from `reviews/2026-10-29/04-qa-test-architect.md` are not repeated unless the evidence changed: QA-02 (mutation not in CI) and QA-03 (no destructive e2e) are resolved by ER-14/ER-15 and superseded here by QA2-03's scope point; the wall-clock list (QA-08) gained one entry (QA2-05).
- Numbers for suites other than core are source counts, not executed counts; `.each` expansion differs per package.
