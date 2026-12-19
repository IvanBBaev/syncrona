# Contributing to SyncroNow AI

## Prerequisites

- Node.js **22.18+** (22 or 24) and npm **10+** (see `.nvmrc` / `.node-version`)
- `npm install` at the repository root (npm workspaces; per-package lockfiles
  are intentionally absent — only the root `package-lock.json` is canonical)

## Repository tour

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first — it documents the
package graph, the two ServiceNow clients and their shared transport policy,
and (section 5) the **module contract**: the exact recipe for adding or
removing a CLI command (`packages/core/src/cliCommands.ts` registry) or an
MCP tool family (`packages/mcp-server/src/toolModules.ts` registry).
[docs/PRODUCT_STATE.md](docs/PRODUCT_STATE.md) tracks what is done and what
remains; `TODO` and `DONE` are the working journals.

## Quality gates — run before every change is "done"

```bash
npm run build      # build:deps (credential-store, jira, redaction, sn-transport) + all workspaces
npm run typecheck  # tsc across core + mcp-server
npm run lint       # eslint core + mcp-server, --max-warnings=0
npm run test       # workspace test suites, with counts in the test summaries
npm run check      # the full gate — every link below, in order
```

`npm run check` = build + typecheck + lint (incl. dependency boundaries) + all
workspace tests + coverage gates + `test:coverage:annotations` + governance gates
+ `verify:pack` (tarball contents and bin smoke) + `bench:guard` + `scan:secrets`.

Three of these links are newer than the rest and each mirrors something CI does,
so a local run and a CI run agree:

- **`bench:guard`** runs `scripts/bench.mjs --max-ms 25` over the CPU-bound
  manifest/doc path. Loose on purpose, and the ceiling comes from the median
  measured while the machine was **under load** (4.9 ms), not the idle median
  (0.97 ms) — a shared CI runner is the loaded case, and a performance gate that
  flakes gets disabled. It is a blowup detector for an accidental O(n²), not a
  microbenchmark.
- **`scan:secrets`** runs gitleaks over the working tree with the same
  `.gitleaks.toml` the CI `secret-scan` job uses. gitleaks is not an npm
  dependency; without it the step prints an explicit SKIPPED notice instead of a
  false pass (`brew install gitleaks` to get the real answer before you push).
  The CI job remains the enforcing gate — it scans the full history from a pinned
  action. A fixture value that trips a rule must be marked with an inline
  `gitleaks:allow` comment explaining why it is inert; do **not** allowlist its
  directory, and see the security note in `.gitleaks.toml` for why.
- **`test:coverage:annotations`** runs `scripts/check-coverage-annotations.mjs`,
  which compares every `// measured L/B` comment beside a coverage floor with the
  report that package actually produced. Both floor audits (core GATE-3,
  mcp-server `coverageGatePerFile.test.js`) enforce a maximum *headroom* — measured
  minus floor — against that comment, so a stale comment makes the judgement about
  whether a floor is safe to raise wrong. Ten of them had drifted when the gate
  first ran, in both directions. It takes the floor **keys** from the two configs
  by `require()`, so the audited set is by construction the enforced set, and it
  fails closed: a missing report, a stale report, a suspected partial report (an
  annotated file with no covered lines against a non-zero annotation — the trace of a
  filtered `--testPathPatterns` run), a floor with no annotation, or an annotation
  naming a file the report does not contain all exit non-zero rather than
  reporting "no drift". It reuses the reports the two coverage links just
  wrote, so it adds no second test run — but it must therefore stay *after* them
  in the chain.
  There is one narrow escape hatch, and only on the mcp-server side: V8 range
  coverage is not reproducible run-to-run on an unchanged tree, so an entry may
  record a **declared second reading**, `// measured L / B (also L / B: cause)`.
  Exactly the two recorded readings pass and a third is still drift — a
  declaration is not a tolerance window, which would absorb the real regressions
  this gate has caught (one moved a file by 0.42 points). The cause is mandatory,
  the *lower* reading is written first because both floor audits parse the first
  pair, and the core/istanbul target rejects a declaration outright: three full
  runs there produced a byte-identical summary, so an istanbul annotation that no
  longer matches is drift, not flicker.

CI spans multiple jobs. Ubuntu builds and type-checks, lints, then runs the
suites. Both blocking dependency audits still run after tests even on failure
to preserve test evidence on dependency updates. macOS runs the build and
suites. Both matrix legs run MCP tests once through `test:coverage:mcp`.
The native Windows job runs all suites with the core global Jest thresholds.
The individual core floors remain enforced on Linux and macOS.

Ubuntu pushes to `main` also run tarball inspection, pack-install smoke,
benchmark checks and Codecov uploads. The `mcp-server` flag reports TypeScript
lines mapped from the same V8 run. The blocking MCP gate scores the original
compiled lines and branches. Run `MCP_LCOV=1 npm run test:coverage:mcp`
after `npm run build:deps` to reproduce the upload file locally.

The workflow checks its coverage of the local command chain.
`packages/mcp-server/test/ciCheckChain.test.js` re-derives the chain from the
root `package.json` and fails the build if a link has no matching step in
`.github/workflows/ci.yml`, so the local gate and the CI gate cannot drift apart.

`npm run test:mutation` is deliberately **not** a link — a mutation run is far
too slow for a per-change gate. The **Mutation** workflow
(`.github/workflows/mutation.yml`) runs six jobs. Core covers prune, the
watcher and the push command. MCP covers four original policies together,
then human approval and policy configuration separately.

Pull requests can reuse incremental reports. The MCP command runner lacks
per-test coverage, so its cache key includes the sources, tests, runner,
configuration and lockfile. Weekly runs and manual dispatches both use
`--force` to remeasure all targets. A manual run cannot cancel a weekly run.
For a full measurement from the default branch, run
`gh workflow run mutation.yml --ref main` and inspect the six job summaries.

Each job checks that its report contains exactly the requested modules
and at least one scored mutant per module. Runtime errors and unknown
statuses invalidate the result. Inspect the JSON artifact for the complete
list of survivors. The lower end of the score band counts timeouts as
survivors. Raise existing thresholds as tests improve.

The [full run on main](https://github.com/IvanBBaev/syncrona/actions/runs/50486943118)
used manual dispatch with the weekly `--force` settings on 19 December 2026.
For each new job, subtract five percentage points from the measured lower
bound and round down to a multiple of five to allow for runner variation.

| Target | Killed / scored | Timeouts | Lower bound | Initial minimum |
| --- | ---: | ---: | ---: | ---: |
| Watcher | 180 / 240 | 26 | 75.00% | 70% |
| Push command | 812 / 1114 | 73 | 72.89% | 65% |
| Human approval | 263 / 302 | 0 | 87.09% | 80% |
| Policy configuration | 598 / 653 | 0 | 91.58% | 85% |

Prune retains its 60% minimum and the original MCP policies retain 90%.

Run it by hand (or per package, e.g. `npm --workspace syncrona run test:mutation`)
when you change logic whose tests you want to trust. Two things to know before you do:

- **Never hand-inject a mutant into the real source tree.** Verifying "does my test
  kill this mutant?" by editing `src/` directly means every other suite run —
  yours, another terminal's, an editor's test task — compiles and executes the
  mutant and reports failures that are not real. That has cost real debugging time
  here. Stryker itself is safe in this respect: it copies the repo into
  `.stryker-tmp/sandbox-*/` and builds that copy's own `dist/`, so the tree you
  work in is untouched (verified: the sandbox `dist/` is a real directory, rebuilt
  per mutant, while the checkout's `dist/` keeps its timestamp). If you must
  hand-inject, do it in a scratch clone, or restore and re-verify by checksum.
- **Read the timeout count before the score, and treat `concurrency` as part of the
  measurement.** Stryker scores a `TimedOut` mutant as a **kill**, so timeouts inflate
  the number rather than making it conservative — and in this repo they are mostly not
  hangs. Stryker calibrates every mutant's allowance from a dry run it performs *solo*
  (`timeoutFactor * netTime + timeoutMS + timeOverheadMS`) and then runs mutants
  N-at-a-time, so the allowance never accounts for the contention they actually run
  under. Measured on `packages/core`: re-running `genericUtils.ts` unchanged at
  `--concurrency 1` moved **47 of its 60 timeouts to Killed and 2 to Survived**, taking
  the band from `[36.27%, 95.10%]` to `[77.67%, 94.17%]` while Stryker's own headline
  moved only 95.10% → 94.17%. `packages/core/stryker.conf.json` therefore pins
  `concurrency: 4` (lower it further on a smaller machine); the mcp-server config still
  runs at 12 with no coverage analysis, since its command runner reports only a
  whole-suite exit code. Quote a run as a **band** — Stryker's figure at the top, the
  same figure with every timeout counted as a survivor at the bottom.
- **A mutation run saturates the machine.** Running another heavy suite alongside it
  does not corrupt your tree, but it adds to exactly the contention described above.
  Let the run finish before you start something big.
- **A table-completeness fixture must be a literal list inside the test file.** A
  list derived by parsing the source at runtime moves *with* the mutant — the
  assertion stays true, the mutant survives, and the test measures nothing while
  looking rigorous. See `test/safetyPolicy.tableCompleteness.test.js`, which is why
  that suite spells out all 302 allowlisted git subcommand options by hand.

Both configs write a machine-readable report next to the console output
(`packages/core/reports/mutation/core.json`,
`reports/mutation/mcp-server.json` — both gitignored). Read it with:

```bash
node --max-old-space-size=8192 scripts/mutation-triage.mjs reports/mutation/mcp-server.json
```

The extra heap is not optional for a large module: the report for `safetyPolicy.ts`
alone is ~350 MB, because Stryker embeds the full source next to every one of its
1039 mutants.

It prints the score, the killed/timeout/survived/no-coverage split, and — the part
that matters — **survivors grouped by mutator**. The clear-text reporter lists
survivors in file order, which hides the only thing worth knowing: whether you are
looking at N problems or one missing kind of test. The first `safetyPolicy.ts`
measurement came back with 383 survivors, of which 327 were `StringLiteral` and most
of those the same shape — one entry emptied out of a policy table. That is a single
gap, and it took one table-completeness suite to close. Use `--mutator <name>` to
drill into one group and `--limit 0` to print them all.

A `RuntimeError` mutant is not noise to skip past — Stryker cannot grade it, so the
mutant escapes scoring entirely, and in `packages/core` every instance so far has been
the same real harness defect: an unhandled promise rejection killing the Jest ESM
worker with exit code 1 instead of failing a test. That one is fixed at the root
(`waitForUnhandledRejections: true` in `jest.config.cjs`, pinned in both directions by
`unhandledRejectionConfig.test.ts` — read the comment there before touching it, the
obvious alternative is a no-op). Reproducing a `RuntimeError` is cheap and does not
need the full run: `npx stryker run --concurrency 1 --cleanTempDir false --mutate
'<file>:<from>-<to>'`, then activate one mutant inside the kept sandbox with
`__STRYKER_ACTIVE_MUTANT__=<id>` and run Jest there directly. Note that `--mutate`
line ranges require the mutant's AST node to be **fully contained** in the range — a
range that ends mid-statement silently drops exactly the mutants you were chasing and
looks like a clean run. Never hand-edit a mutant into the real source tree instead.

### `npm run race:lock` — the collaboration-lock race harness

`npm run race:lock` builds, then spawns N real processes against one real temp
directory and releases them from a busy-wait barrier into the same millisecond:

```bash
npm run race:lock                                            # 20 rounds × 12 racers
node scripts/lock-race.mjs --rounds 20 --racers 24 --mode stale
node scripts/lock-race.mjs --racers 12 --hold-ms 0 --release 0
```

Also not a `check` link — it costs minutes and needs a quiet machine. Run it whenever
you touch `acquireCollaborationLock` / `releaseCollaborationLock` / `evictLockFile` in
`packages/core/src/pushCommand.ts`. Three things to know:

- **It must be separate processes.** The lock's two load-bearing mechanisms are
  kernel-level — `link()`'s all-or-nothing publication and `process.kill(pid, 0)`
  liveness. Neither means anything inside one Node process against a mocked
  filesystem, so the unit suites can only assert the logic *around* them. Every real
  defect this lock has had was found here and was invisible to the unit suites.
- **"One winner per round" is the wrong invariant.** The first version of this check
  used it and reported 15/15 failures against correct code: a winner that releases —
  or simply exits, freeing its lock by pid liveness — legitimately hands the lock to a
  racer still in its retry loop. Sequential handoff is the system working. The harness
  instead flags overlapping *held intervals* and, decisively, a holder that ever polls
  its own lock file and sees anything but its own pid.
- **A green run with no contention is a false green**, so the harness exits non-zero as
  `INCONCLUSIVE` when a multi-racer run records no losses and no handoffs, and rejects
  non-integer `--rounds` / `--racers` / `--hold-ms`. Both guards exist because a matrix
  run once "passed" all nine configurations instantly — zsh does not word-split
  unquoted expansions, `--rounds` parsed to `NaN`, and zero rounds ran.

### `scripts/stdio-fuzz.js` — the MCP stdio boundary harness

Unlike the two above, this one **is** in the default suite (`test/stdioFuzz.test.js`),
because it costs 221 ms. Run it standalone for a readable report:

```bash
cd packages/mcp-server && npm run build && node scripts/stdio-fuzz.js
# frames=42 messages=68 stdout=46802B violations=0
```

It spawns the compiled server as a real child process and writes 42 hostile frames
into its stdin, checking five invariants after each: stdout stays pure JSON-RPC,
the process still answers a `ping`, no response id was unrequested or reused, no
error payload leaks a stack frame or an absolute path, and the corpus never made
the server do real work. Two things to know before you add a frame:

- **Keep it non-executing.** The corpus uses tool names that do not exist and
  argument shapes the boundary rejects before dispatch. That is the whole reason it
  can live in the default suite — and it is checked, not trusted: the harness reads
  the server's own audit log at the end and fails on any `tool.call` with
  `ok: true`. The check exists because the first draft's two `timeoutMs` frames
  named the real `sync_status` tool, each spawned a 2–4 s subprocess, and the run
  became flaky under load. Prove a timeout or dispatch *semantic* in a unit test;
  prove only the *bytes* here.
- **Write non-ASCII payloads as escapes, not literals.** The bidi-override frame
  (Trojan Source, CVE-2021-42574) uses `\u202E`/`\u202C` string escapes. With the
  literal characters in the file, `grep` classifies the whole source as binary and
  silently matches nothing — which cost real time here — and the file would itself
  carry the exact bytes a source scanner exists to flag.

CI runs the same gates plus governance checks (tool-contract hash,
README/CLAUDE.md docs-drift, release checklist) — on GitHub Actions via
`.github/workflows/ci.yml` (matrix: ubuntu + macOS), with CodeQL SAST in
`.github/workflows/codeql.yml` and the guarded publish in
`.github/workflows/release.yml`.

The core Jest coverage floor is a ratchet in `packages/core/jest.config.cjs`:
global thresholds, tree-wide globs and per-file floors protect different levels of the codebase.
Use that configuration for current thresholds. Raise, never lower. Each floor records its measurement
inline as `// measured L/B`, and those comments are machine-checked from both
sides: GATE-3 asserts the floor sits under its annotation and within the allowed
headroom, `test:coverage:annotations` asserts the annotation still equals reality.
Some mcp-server entries carry a second reading in the `(also L / B: cause)` form
described above; both floor audits read the first pair only, which is why that
pair must be the lower of the two.

Branch floors sit further under the measurement than line floors on purpose —
branch coverage is what moves between macOS and Linux CI. That used to include
`process.platform`, and it cost a red build: `mcpCommand.ts` had no named floor,
measured 83.33 / 68.18 on macOS, and failed the tree-wide line floor **by a single
line** on ubuntu (77.77 / 52.27). The fix was not a lower floor but a suite that
*pins* the platform instead of reading it. `process.platform` now appears in
exactly two source files here (`mcpCommand.ts`, `diagnosticsCommands.ts`), and
every arm of both is pinned by a test — including the arms a macOS host used to
walk into for free. Verified by re-running the whole core suite with
`process.platform` forced to `linux`: **every one of the 21 annotated files, and
both platform files, measure identically on the two platforms**, so the annotation
gate above cannot go red on one half of the CI matrix and green on the other.
Re-run that check before adding a `process.platform` branch. **A test that mirrors the source's own
`process.platform` branching to build its expectations is not a test** — on the
other OS both arms go false, the assertion loop iterates zero times, and it passes
having asserted nothing. Pin the platform and assert the behaviour.

The MCP server gate works the same way through
`packages/mcp-server/scripts/check-coverage-gate.js`: **90% line / 80% branch**
aggregate, an **80 / 45** per-file default, and named floors for the policy, audit,
transport and process-spawning modules. In both packages a floor whose pattern no
longer matches any file **fails** the gate rather than silently gating nothing — if
you rename a module, move its floor with it.

**Running a single test file:** run it from inside the package — ts-jest is
configured per-package — e.g. `cd packages/core && npx jest src/tests/foo.test.ts`,
or `npm --workspace syncrona test`. Running `npx jest <file>` from the
**repo root** falls back to Babel and fails to parse TypeScript (`as` casts);
that's a runner-resolution quirk, not a code error.

## Developer Certificate of Origin

Contributions are accepted under the
[Developer Certificate of Origin 1.1](https://developercertificate.org/) and
the project license (GPL-3.0-or-later). By adding a `Signed-off-by:` trailer
to a commit you certify that you wrote the change, or otherwise have the right
to submit it under that license. There is no separate CLA.

- Sign every commit with your real name and the e-mail you commit with:
  `git commit -s` adds `Signed-off-by: Your Name <you@example.com>`.
- Forgot it? `git rebase --signoff origin/main` signs the commits of your
  branch; then force-push the branch.
- The `dco` job in CI (`scripts/check-dco.mjs`) checks every commit a pull
  request adds; merge commits and bot accounts such as Dependabot are exempt.

## Conventions

- **Coverage is a ratchet.** `packages/core/jest.config.cjs` thresholds may be
  raised, never lowered.
- **stdout discipline (MCP):** the MCP server speaks JSON-RPC on stdout —
  log only to stderr (`logger.ts`).
- **Transport policy lives in `@syncrona/sn-transport`** — never re-hardcode
  scoped prefixes, retry statuses, endpoint-not-found statuses, instance-error
  classification, or on-disk record naming in a client.
- **Secret detection lives in `@syncrona/redaction`** — never add a local
  "does this look like a password?" check. That package imports nothing (not even
  `@syncrona/types`), so it can be reviewed on its own; a second copy of the rules
  is a copy that stops being reviewed. Both leaf rules are machine-enforced
  (`types-is-leaf`, `redaction-is-leaf` in `.dependency-cruiser.cjs`).
- **Command tables drift-checked:** changing the CLI surface requires updating
  README and CLAUDE.md in the same change, or CI fails.
- **Destructive CLI actions confirm first** and support `--dry-run`/`--ci`.
- **Security:** never commit `.env` / credentials. Review findings and document accepted risks in
  [SECURITY.md](SECURITY.md#dependency-audit-posture). CI gates shipped code at
  `--audit-level=moderate` and the dev tree at `--audit-level=high`.
- Tests must be order-independent: restore `global.fetch`, close servers in
  `finally`, and reset module caches via the provided seams
  (`clearServiceNowSecretsCache`, `clearScopedApiPrefixCache`).

### Lockfile portability

Run `node scripts/check-lockfile.mjs` after dependency changes. The lint step
also checks the integrity field of every installed non-link dependency and
the full keyring platform matrix. Regenerate a damaged lockfile from a clean
checkout without a platform-specific node_modules tree. Review registry and
version changes before committing. The check validates metadata, while npm
verifies the downloaded content.
