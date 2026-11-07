# Delivery plan — the remaining v1.3.0 work and what the 2026-11-07 lenses add

| | |
|---|---|
| Subject | SyncroNow AI (`syncrona` 1.2.0), `main` at `3086f15`; `v1.3.0` "Brownfield & safe-by-default" |
| Date | 2026-11-07 |
| Inputs | the release-progress block of [`ROADMAP.md`](../../ROADMAP.md) at `3462922` (64.9 %, 62.5 h left), the sequencing of [`reviews/2026-11-01/05-implementation-plan.md`](../2026-11-01/05-implementation-plan.md), and the six lens reports `01`…`06` of this package |
| Unit | Opus 5.5 hours (one autonomous agent session at this repository's gate standard) |

The 2026-11-01 plan sequenced its own eight items in four waves. This plan does what it did not:
it takes **every** open item of the v1.3.0 scope, draws the dependencies between them, finds the
critical path, states what can run in parallel sessions, and names the items that could be moved to
v1.3.1 if the 2026-12-15 checkpoint is at risk. Section 5 then folds in the new findings of this
package.

## 1. The open scope at `3086f15`

From the release-progress table (`ROADMAP.md`, rows with status other than `done`):

| ID | Item | Est h | Status | Code area |
|---|---|---|---|---|
| ER-20 | Node 24 support and CI legs | 4 | open | `sn-transport`, `ci.yml` |
| ER-21 | Dependabot groups, cooldown, auto-merge | 2 | open | `.github/dependabot.yml`, workflow |
| ER-25 | Credential hardening | 6.5 | open | `credential-store`, core `status`/`doctor`, mcp base URL |
| ER-28 | Live re-verification on personal PDIs, two release families | 10 | blocked-owner | core write paths; needs PDIs |
| ER-31 | Error UX: shared missing-credentials error; error-first usage | 5 | open | core `commander.ts`, `errorTaxonomy.ts`, auth |
| ER-32 | Changelog repair | 2.5 | open | `CHANGELOG.md` |
| ER-35 | Demand validation: 5 interviews, 1 pilot | 2 | blocked-owner | owner; kit committed `3462922` |
| ER-37 | CAB pack: write footprint, endpoints, role matrix, readiness docs | 6 | open | `docs/` |
| ER-52 | CI audit deadlock: lockfile refresh, audit after tests | 2 | open | `package-lock.json`, `ci.yml`, `release.yml` |
| ER-53 | Apply repository protection; decide Discussions | 0.5 | blocked-owner | GitHub settings (admin token) |
| ER-54 | Push-safety follow-ups (prune after guard, baselines, `dev` preflight, lock order, exit 130, no hard `process.exit`) | 9 | open | core `pushCommand.ts`, `Watcher.ts`, `pushGuard.ts`, `authCommands.ts`, `mcpCommand.ts` |
| ER-55 | MCP scope binding and fail-closed approval | 8 | open | `mcp-server` guardrails, tool handlers, trusted-CLI classes |
| ER-56 | Docs truth: drift gate for literal numbers, thirteen passages, push diagram, headers | 4 | open | `scripts/check-status-drift.js`, `docs/`, `SECURITY.md`, mcp README |
| REL | Tag `v1.3.0` and publish | 1 | blocked-owner | release workflow; needs green `origin/main` and the OIDC owner step |
| | **Total** | **62.5** | 49 workable, 13.5 blocked | |

## 2. Dependencies

Hard dependencies (B cannot start, or cannot produce its evidence, before A):

| A → B | Why |
|---|---|
| ER-52 → owner push (D12) | pushing before ER-52 produces another red run on `origin/main`; the plan of 2026-11-01 assumed "after ER-52" |
| owner push → ER-53 | the protection script makes `check (…)` strict; applied to a red `main` it blocks every PR including Dependabot's |
| ER-52 + owner push → ER-21 | cooldown and auto-merge are pointless while every Dependabot PR is red on the audit step |
| ER-52 → ER-20 | the undici advisory is one of the eight; the Node 24 leg (undici-based fetch, OPS note of 2026-11-01) must be added to a `ci.yml` that can go green |
| ER-55 → ER-56 | the `SECURITY.md` and mcp README wording describe the behaviour ER-55 finishes |
| ER-54 → ER-37 | the CAB pack documents the write footprint; prune and `dev` change what that footprint is (conflict check before delete, update-set guard in watch mode) |
| ER-54 → ER-28 | the live re-verification should run against the finished write paths, otherwise it is repeated |
| ER-54 ↔ ER-31 | both touch the CLI exit and error path (`process.exitCode`, declined-prompt exit 130, `errorTaxonomy.ts`); run them in the same lane, ER-54 first, so ER-31 lands on the unified contract |
| everything + green `origin/main` + OIDC owner step → REL | the exit criterion "the release runs through guarded OIDC publishing" |

Soft dependencies (B benefits from A, can start without it): lens 04 of this package → ER-37
(write footprint, roles, limits are measured there); lens 05 → ER-52 and ER-20 (advisory chains
and the Node 24 evidence); lens 01 → ER-55 and ER-25 (threat model); lens 06 → ER-35 and ER-59.

Independent of everything else: ER-25, ER-32.

## 3. Lanes and the critical path

Three parallel engineering lanes, each one Opus session per item, one commit per item, gate green
between items:

| Lane | Sequence | Hours |
|---|---|---|
| **A — safety** | ER-55 (8) → ER-54 (9) → ER-31 (5) → ER-37 (6) | 28 |
| **B — evidence and runtime** | ER-52 (2) → ER-20 (4) → ER-21 (2) → ER-25 (6.5) → ER-32 (2.5) | 17 |
| **C — truth** | ER-56 (4), after ER-55 lands in lane A | 4 |
| **Owner** | push `main` after ER-52; ER-53 (0.5); ER-28 (10) after ER-54; ER-35 (2); REL (1) last | 13.5 |

The **critical path** is lane A plus the owner steps that wait on it:
ER-55 → ER-54 → ER-37 → ER-28 → REL = **34 h of sequential work**, 10 h of which is owner-blocked
(PDIs). Lane B finishes 11 h earlier and lane C fits in its shadow. The whole scope therefore needs
at least four weeks of one-session-per-day work even with three lanes, and it cannot finish before
the owner provisions the two PDIs (D6) and runs the interviews (D11).

Calibration: the 23 ER commits so far landed on three calendar days (16 on 2026-10-30, 6 on
2026-10-31, 1 on 2026-11-06; `git log --format='%ad %s' --date=short | grep '(ER-'`). Bursts of
several items per day are realistic for small items; the 8–10 h items of lane A are one per day.

## 4. Checkpoint 2026-12-15 and the cut candidates

38 days remain to the KPI checkpoint (`python3 -c "from datetime import date; print((date(2026,12,15)-date(2026,11,7)).days)"`).
The engineering lanes fit. The risk is entirely on the owner steps: PDIs (ER-28), interviews
(ER-35), the push and the protection token (D12, ER-53), the OIDC publisher (ER-19 owner step).

If the checkpoint is at risk, these items can move to v1.3.1 **without touching an exit
criterion**:

| Cut candidate | Hours | Why it is cuttable | Why it might not be |
|---|---|---|---|
| ER-32 Changelog repair | 2.5 | no exit criterion names the changelog | a release with broken compare links is visible on npm |
| ER-31 Error UX | 5 | not an exit criterion; ER-54 already unifies the exit contract | the time-to-first-push KPI (≤ 10 min) depends on the first-hour errors (lens 06) |
| ER-25 Credential hardening | 6.5 | not an exit criterion; the machine-key fallback is documented | lens 01 rates its residue LOW (SEC2-08) and adds a 1 h note; cuttable |

Not cuttable: ER-52, ER-53, ER-54, ER-55, ER-56, ER-20, ER-28, ER-37 (the brownfield deliverable the
release is named after), REL. Cutting all three candidates saves 14 h and shortens lane A to 23 h,
lane B to 8 h.

## 5. What the 2026-11-07 lenses add

The six lens reports recommend about 99 h of work. Most of it folds into open items as notes
without new hours (estimates are sticky by the progress-tracking rules); 33 h is genuinely new and
becomes `ER-60`…`ER-74` in [`ROADMAP.md`](../../ROADMAP.md#holistic-analysis-2026-11-07--delivery-plan).
ER-71…ER-74 come from the dependency lens (`05`), which closed last; they were numbered after the
rest of this section was drafted, and the totals below include them.

### 5.1 New items

| ID | Item | Lens / finding | Release | Est h |
|---|---|---|---|---|
| ER-60 | Start-up SHA-256 digest pin of `sync.mcp.guardrails.json` and `sync.config.js`; mutating and exec tools refuse when either file changed since start; optional out-of-workspace guardrails path | 01 SEC2-02 | v1.3.1 | 2 |
| ER-61 | Boundary gate sees cross-package edges: one `includeOnly` shared by `lint:boundaries` and the self-test, widened to the sibling `dist/index.*` entry points; the self-test asserts identical options | 03 ARCH2-01 | v1.3.1 | 2 |
| ER-62 | `exports` (and `types` for mcp-server) in all 17 manifests matching today's entry points; list the 2.0 narrowing of the `mirror` and `sn-transport` indexes | 03 ARCH2-05 | v1.4 (deep-import break risk) | 3 |
| ER-63 | Compile-check `types/index.d.ts` against the runtime: a type-level test that assigns `createFluentEngine` to `SN.FluentModule` and the manifest builder's output to `SN.AppManifest` | 03 ARCH2-10 | v1.3.1 | 2 |
| ER-64 | Refuse `global` as a project scope with an explicit message in `init`, `refresh` and `push` | 04 SNP-02 | v1.3.0 | 1 |
| ER-65 | `sys_package`-bound mode for global applications (discovery by `sys_package`, not `sys_scope`) | 04 SNP-02 | v1.4 | 8 |
| ER-66 | `--allow-schema-change` guard: `sys_dictionary` type, length and reference changes are refused unless the flag is set | 04 SNP-04 | v1.3.1 | 2 |
| ER-67 | Stryker mutate lists cover `humanApproval.ts`, `policyConfig.ts`, `Watcher.ts`, `pushCommand.ts` and the full prune range of `pushPipeline.ts`; one measured weekly run before `--fail-under` | 02 QA2-03 | v1.3.0 | 1 |
| ER-68 | One real loopback mTLS handshake test: openssl CA and client certificate, `https.createServer({ requestCert: true, rejectUnauthorized: true })`, `sn-transport` driven with the cert/key/passphrase options | 02 §3 mocked-only paths (R-08) | v1.3.1 | 1.5 |
| ER-69 | Funnel instrumentation: `scripts/funnel-snapshot.mjs` reads `last-month` for all four packages, referrers and paths, manual KPI fields and a bot-floor line; one KPI sheet in `ROADMAP.md` with GTM pointing at it; kit fixes (de-led questions, consent paragraph, interview-log template, pilot step 1 = `init`) | 06 PDX-01, PDX-02, PDX-06 | v1.3.0 | 4 |
| ER-70 | `deploy` goes through the push guard: scope check, update-set guard, collaboration lock, read-before-write, `--ci` target line; explicit WARN, or `--ci` refusal, when conflict detection is inactive | 01 SEC2-05, SEC2-06 | v1.3.0 | 2.5 |
| ER-71 | Lockfile gate: a script wired into `npm run check` fails when any non-link `package-lock.json` entry lacks `integrity` or when an optional platform-binding set (`@napi-rs/keyring`, 12 targets) is incomplete; runs against the lockfile ER-52 regenerates | 05 DEP-03, DEP-04 (R-02) | v1.3.0 | 1.5 |
| ER-72 | Dev-advisory allowlist with expiry dates (the `minimatch`, `glob`, `deepmerge` ids) on the informational audit step, documented in `SECURITY.md`; revisited when eslint, jest and stryker ship fixed majors | 05 DEP-02 (R-03) | v1.3.1 | 1 |
| ER-73 | `@syncrona/mcp-server` tarball: no `.map` files (`sourceMap: false` or `inlineSources: true`), `types` and `exports` fields; `publishConfig.access: public` in `@syncrona/types`; ER-62 covers the other manifests | 05 DEP-08 (R-08) | v1.3.1 | 1 |
| ER-74 | A local `debounce` replaces `lodash` in `Watcher.ts` (one package and 4.9 MB less in the install closure) | 05 DEP-10 (R-09) | v1.3.1 | 0.5 |

v1.3.0 grows by **10 h** (ER-64, ER-67, ER-69, ER-70, ER-71). v1.3.1 takes 12 h (ER-60, ER-61,
ER-63, ER-66, ER-68, ER-72, ER-73, ER-74) and v1.4 takes 11 h (ER-62, ER-65). ER-61 is HIGH and
cheap; it is not on the critical path and can run in any free slot before 1.3.1. ER-71 joins
v1.3.0 because ER-52 regenerates the lockfile anyway and the gate is what keeps it pinned by content
afterwards; without it the next `npm install` can drop the hashes again unnoticed.

### 5.2 Notes folded into open items (estimates unchanged)

| Item | What the lenses add | Source |
|---|---|---|
| ER-54 | `refresh` seeds baselines for pre-ER-07 workspaces (today they never gain one); "N records without baseline" in the `push` summary; acceptance tests written first (prune-conflict case via `fake.save`, `devCommands` preflight assertion) | 04 SNP-01 (2.5 h), 02 QA2-01/02, 06 PDX-10 |
| ER-55 | digest and length of the full payload in the elicitation and the audit; tool-keyed approval class for the five mutating tools without `confirmDestructive`, `sync_fluent_build` as exec class; fenced error results; `.syncrona-mcp/`, `secrets.json`, `SYNCRONA_SECRETS_FILE` in the path denylist; `allowedScopes` completeness test over every mutating tool with `{ sys_id }` arguments | 01 SEC2-01, SEC2-03, SEC2-04, SEC2-07 (5 h); 02 R-01 |
| ER-56 | `TROUBLESHOOTING.md:64` contradicts `push --prune`; `ARCHITECTURE.md:89`, `:327` say two HTTP stacks, there are five; the lock is single-checkout, CAB wording "cross-developer safety = git + ER-07"; "Not covered" section in COMPATIBILITY.md; positioning sweep to D4 (Pages title, eyebrow, h1, meta; GTM, BA, COMPARISON, mcp README); truth pass on GTM, BA, PRODUCT_STATE with a now-sdk row in BA §4; `SECURITY.md:262-264` literal advisory counts under the same gate | 04 SNP-05/06/09, 03 ARCH2-03, 06 PDX-04/08, 05 DEP-11 |
| ER-37 | start from lens 04 §3 (write footprint), §4 (table-rule coverage; the README lists 4 protected `sys_` columns, the code protects 7) and §5 (limits vs Studio, app-repo, now-sdk); tracked-vs-data classification in the push summary; role matrix per command; `push --report <file>` JSON | 04 SNP-03, SNP-07, SNP-08 (4 h) |
| ER-31 | `login` distinguishes 401, 403, DNS, timeout and TLS through the taxonomy; one shared "no credentials" message; `check-env` enforces `engines`; the README states one Node floor | 06 PDX-05 (3 h) |
| ER-59 / ER-49 | quick start through the first push on a cold PDI (`--new`, update set, scope); "Getting unstuck" rows for the three first-hour refusals; the Pages quick start and the brownfield demo run the same flow | 06 PDX-03, PDX-09 (2 h) |
| ER-25 | keyed audit high-water marker; start-up notice for an unkeyed chain; `SECURITY.md` states the audit's threat model; `status`/`doctor` should print the key source (the 2026-11-01 note read as if they already did) | 01 SEC2-08 (1 h) |
| ER-51 | `init` and `mcp` gitignore `.syncrona-mcp/` and `*.bak`; retire `SN_PASSWORD` in `secrets.json` | 01 SEC2-01, SEC2-09 |
| ER-57 | `test:coverage:mcp` is the only mcp run in `check`; macOS leg = build + tests; `bench:guard`, `verify:pack`, pack smoke and Codecov on ubuntu and `main` only; Windows: per-file coverage floors scoped away from the `windows` job, `continue-on-error` dropped (`ci.yml:100`, `:360`), the real status in `docs/COMPATIBILITY.md:19` | 02 QA2-04, QA2-07; 05 DEP-06, DEP-09 (2 h) |
| ER-22 | every tool has an `outputSchema` as well; the contract test keeps an explicit, shrinking allowlist of exceptions | 02 R-06 |
| ER-26 | seed `@syncrona/test-support` with `fakeTableApi`, `gitFixture` and `withTempDir`; the fluent fake is the second consumer | 02 R-09 |
| ER-27 | the live matrix gets the ER-68 handshake test as its offline precursor | 02 §3, R-08 |
| ER-29 | the files grew since 2026-10-29 (manifestBuilder 2,549, pushPipeline 2,375 LOC; 24 files over 800); `snClient.ts`, `pushCommand.ts`, `safetyPolicy.ts` join the split list; `core-layers` depcruise rule; hoist `mapWithConcurrency`, `sleep`, `chunk*`; one dotenv parser; type-only modules for `CliCommandModule` and `UnifiedTaskType`; size-lint exemptions for declarative tables | 03 ARCH2-02, ARCH2-06, ARCH2-07, ARCH2-08 (12.5 h of 17) |
| ER-30 | split proposed: the 16-symbol CI/CD domain (8 h) moves into `sn-transport` in v1.4; `@syncrona/workspace` stays 2.0 | 03 ARCH2-04; owner decision D18 |
| ER-39 | five HTTP stacks, not two; `fluent` and `jira` go on `sn-transport` retry/auth helpers first | 03 ARCH2-03 (4 h of 28) |
| ER-47 | the plugins are 902 LOC yet 47 % of the publish surface; deprecate the two orphan babel packages on npm | 03 ARCH2-09 |
| ER-50 | replace the absolute timing assertions (`fakeInstanceFaults.test.ts:382`, `processRunnerStdio.test.js:19`) with relative bounds or a fake clock; the local gate run of 2026-11-07 (load average above 50) timed out 13 mirror tests on jest's 5 s default — `catalogService.test.ts:140` (`beforeAll` builds the whole fixture catalog) and `fakeInstance.test.ts:195` (24 paged requests) — and the isolated re-run passed 1369/1369; both sites get explicit timeouts | 02 QA2-05 |
| ER-58 | `fixtures/PROVENANCE.md` and per-fixture `sdk-version.json`; the regen script refuses to run without a bumped stamp | 02 QA2-08 |
| ER-35 | the engineering half (funnel script, KPI sheet, kit fixes) moved to ER-69; the owner steps stay: interviews, pilot, the `success-story` label, Discussions, the first outreach | 06 PDX-01/02/06 |
| ER-52 | regenerate the lockfile from the registry on a clean checkout so `resolved`/`integrity` return on the 607 entries that lack them and all 12 `@napi-rs/keyring` bindings are listed; raise the stale override floors (`fast-uri ^3.1.9`, `ip-address ^10.7.4`, `qs ^6.16.1`); ER-71 gates the result | 05 DEP-01, DEP-03, DEP-04 (2 h) |
| ER-41 | owner enables dependency graph, Dependabot alerts and security updates, secret scanning and push protection (D21); SBOM step and `actions/attest-build-provenance` for the tarballs in `release.yml`; `npm ci --ignore-scripts` in `ci.yml`; CodeQL `languages: actions` | 05 DEP-05, DEP-09 (3 h + owner) |
| ER-20 | one Node floor in `.nvmrc`, `.node-version`, every `engines`, `docs/VERSIONING.md:119` and `docs/COMPATIBILITY.md:14`; the `@babel/*` 8.x closure already requires `^22.18.0` (D23) | 05 DEP-07 |
| ER-40 | the `windows` job has failed in all of its last 40 runs (per-file coverage of `repairCommand.ts`, 90.77/94.79 against 91/95) under `continue-on-error`; it is not evidence until ER-57 scopes the floors (D22) | 05 DEP-06 |

ER-54 and ER-55 now carry about 4 h and 5 h of folded notes each. Their estimates stay at 9 h and
8 h as the rules require; if they overrun, the History line records it as an overrun, not as scope
growth.

### 5.3 Effect on the lanes

| Lane | Sequence after this package | Hours |
|---|---|---|
| **A — safety** | ER-55 (8) → ER-54 (9) → ER-70 (2.5) → ER-64 (1) → ER-31 (5) → ER-37 (6) | 31.5 |
| **B — evidence and runtime** | ER-52 (2) → ER-71 (1.5) → ER-20 (4) → ER-21 (2) → ER-69 (4) → ER-25 (6.5) → ER-32 (2.5) | 22.5 |
| **C — truth** | ER-67 (1) any time; ER-56 (4) after ER-55 | 5 |
| **Owner** | unchanged: push `main` after ER-52; ER-53; ER-28 after ER-54; ER-35; REL | 13.5 |

ER-70 and ER-64 join lane A right after ER-54 because they reuse `pushGuard.ts` and the scope
check that ER-54 finishes. ER-71 follows ER-52 directly, because the gate is written against the
lockfile ER-52 regenerates. ER-69 goes into lane B before ER-25 so that the KPI is readable well
before the 2026-12-15 checkpoint. ER-67 is the acceptance step of lane A's two big items and can run
in any free slot. The critical path stays ER-55 → ER-54 → ER-70 → ER-37 → ER-28 → REL =
**36.5 h**; lane B grows to 22.5 h and still finishes first. The cut list of §4 is unchanged; none
of the five new v1.3.0 items is cuttable, because each one closes a door an exit criterion names
(deploy and global apps for the push criterion, ER-69 for the KPI checkpoint, ER-67 as the mutation
evidence of ER-54/55, ER-71 as the evidence that the lockfile the release is built from is pinned
by content).

## 6. Effect on the release-progress block

| | Before (`3462922`) | After this package (`3086f15`) |
|---|---|---|
| Items in scope | 35 (incl. REL) | 40 (incl. REL) |
| Total | 178 h | 188 h |
| Earned | 115.5 h | 115.5 h |
| Percent | 64.9 % | 61.4 % |
| Remaining | 62.5 h (49 workable, 13.5 blocked) | 72.5 h (59 workable, 13.5 blocked) |

The percentage drops by three and a half points because the scope grew, not because work was lost;
the History line says so. The 23 h assigned to v1.3.1 and v1.4 (ER-60…ER-63, ER-65, ER-66, ER-68,
ER-72…ER-74) are outside the block. Numbers computed with the progress script
(`node ~/.claude/skills/%-relase-opus-5-5-persentage/scripts/progress.mjs ROADMAP.md`) after the
rows were written.

## 7. Owner decisions this plan needs

| # | Decision | Default assumed |
|---|---|---|
| D12 | Push `main` after ER-52 (unchanged from 2026-11-01) | yes, the same day ER-52 lands |
| D16 | Accept the three-lane order, lane A first when only one session runs | yes |
| D17 | Pre-approve the cut list of §4 if ER-28's PDIs are not available by 2026-12-01 | yes for ER-32 and ER-31; ER-25 decided per lens 01 |
| D18 | Split ER-30: move the CI/CD domain half (8 h) into `sn-transport` for v1.4 and leave `@syncrona/workspace` in 2.0 | yes |
| D19 | Global applications: refuse `global` now (ER-64) and plan the `sys_package`-bound mode for v1.4 (ER-65), or declare global apps out of scope in COMPATIBILITY.md | refuse now, plan v1.4 |
| D20 | One KPI frame: ROADMAP's 300 downloads a month at 2026-12-15, or GTM's weekly 150/200 at +90 days (lens 06 PDX-02) | ROADMAP's frame; GTM points at the ROADMAP sheet (ER-69) |
| D21 | Enable dependency graph, Dependabot alerts and security updates, secret scanning and push protection on the repository; ER-41 then adds the SBOM and tarball attestation (lens 05 DEP-05) | yes to all four; the SBOM follows in ER-41 |
| D22 | The `windows` job: a required check once ER-57 scopes the per-file floors away from it, or removed from the matrix until native Windows is supported (D7, ER-40) (lens 05 DEP-06) | stays in the matrix, non-required, until ER-57 lands; D7 applies after |
| D23 | One Node floor: 22.18 in `.nvmrc`, `.node-version`, every `engines` and the two docs (the babel 8.x closure already requires it), or pin `@babel/* 8.0.x` to keep 22.0 (lens 05 DEP-07) | 22.18, written by ER-20 |
