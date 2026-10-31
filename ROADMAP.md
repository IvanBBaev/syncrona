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

<!-- release-progress:begin -->
## Release progress (Opus 5.5 hours)

> Maintained by the `%-relase-opus-5-5-persentage` skill. Unit: wall-clock hours
> of one autonomous Opus 5.5 session at this project's gate standard.
> Numbers are computed by the skill's script from the table below.

| | |
|---|---|
| Release target | `v1.3.0` — "Brownfield & safe-by-default" (current version `1.2.0`, published 2026-10-20) |
| Progress | **66.0 %** — 102 h of 154.5 h earned |
| Remaining | **52.5 h** Opus 5.5 (39.5 h workable now, 13 h blocked) |
| Blocked by | owner: personal PDIs on two release families (ER-28), 5 interviews and 1 pilot (ER-35), the go to tag and publish (REL) |
| Calibration | ER estimates from the 2026-10-29 expert review; ER-01…ER-08 and ER-12…ER-16 landed 2026-10-29…10-30 roughly on estimate (one item per session, 1–10 h each) |
| Updated | 2026-10-31 at `4b83032` |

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
| ER-09 | Release guards: tag/version/branch checks before publish | ROADMAP ER table, P0 | `open` | 2 |
| ER-10 | Status truth across the status docs plus a drift gate | ROADMAP ER table, P0 | `done` | 5 |
| ER-11 | IP/provenance dossier and trademark check (engineering part; owner files the evidence bundle) | ROADMAP ER table, P0 | `open` | 4 |
| ER-12 | Side-effect-free `--help` | ROADMAP ER table, P0 | `done` | 3 |
| ER-13 | `init` for every auth method, no secrets in `.env` | ROADMAP ER table, P0 | `done` | 4 |
| ER-14 | Incremental mutation testing in CI; pinned mass-delete boundary | ROADMAP ER table, P0 | `done` | 5 |
| ER-15 | CLI end-to-end tests for destructive paths | ROADMAP ER table, P0 | `done` | 6 |
| ER-16 | MCP retry honours `Retry-After`; pinned CLI version for the MCP server | ROADMAP ER table, P0 | `done` | 6 |
| ER-17 | Define v1.3.0 and the scope tiers (Core / Supported / Experimental) | ROADMAP ER table, P1 | `done` | 4 |
| ER-18 | One positioning message; README first screen | ROADMAP ER table, P1 | `done` | 5 |
| ER-19 | Split release jobs, npm OIDC trusted publishing, runbook, rulesets (owner applies the npm/GitHub settings) | ROADMAP ER table, P1 | `open` | 7.5 |
| ER-20 | Node 24 support and CI legs | ROADMAP ER table, P1 | `open` | 4 |
| ER-21 | Dependabot groups, cooldown, auto-merge | ROADMAP ER table, P1 | `open` | 2 |
| ER-24 | Consent before `init` edits MCP client configs; MCP quickstart | ROADMAP ER table, P1 | `done` | 7 |
| ER-25 | Credential hardening | ROADMAP ER table, P1 | `open` | 6.5 |
| ER-28 | Live re-verification on personal PDIs across two release families | ROADMAP ER table, P1; D6 | `blocked-owner` | 10 |
| ER-31 | Error UX: shared missing-credentials error; error-first usage | ROADMAP ER table, P1 | `open` | 5 |
| ER-32 | Changelog repair | ROADMAP ER table, P1 | `open` | 2.5 |
| ER-33 | Curate the GitHub Pages artifact | ROADMAP ER table, P1; D8 | `done` | 3 |
| ER-35 | Demand validation: 5 interviews and 1 pilot (the kit is engineering work; the interviews are the owner's) | ROADMAP ER table, P1; D11 | `blocked-owner` | 2 |
| ER-37 | CAB pack: write footprint, endpoints, role matrix, readiness docs | ROADMAP ER table, P1 | `open` | 6 |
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
<!-- release-progress:end -->

- **Current version:** `1.2.0` — tagged `v1.2.0` on 2026-10-20 and published on npm
  by the `Release` workflow with build provenance
  (`predicateType: https://slsa.dev/provenance/v1`). `1.2.0` made the Table API the
  only path ([v1.2.0](#v120--table-api-only--own-codebase)), `1.1.0` (2026-10-13)
  closed the everyday gap to the ServiceNow SDK ([v1.1.0](#v110--now-sdk-parity)),
  and `1.0.0` (2026-08-25) was the first stable release. The bullets below are the
  1.0.0 status record and keep their dates; the current open work is the
  [expert-review plan](#expert-review-2026-10-29--consolidated-plan).
- **Engineering readiness:** ~90% (9/10) — gate suite green, 0 production-dependency
  vulnerabilities, OAuth on CLI + MCP, CI hardened, and corporate proxy/TLS (G9),
  a perf baseline (G14), resumable download (G3), `config add-plugin` (DX8), an
  error taxonomy (DX19), the `repair` command, flat layout (DX17), mutation
  testing (G13) and read-only **Jira issue context** shipped. The 2026-07-13
  hardening wave added a `completion` command (23 CLI commands), a machine-checked
  MCP output contract (`outputSchema` + `structuredContent` on the stable-shape
  tools), MCP stdio stdout-purity guarantees, and raised the MCP coverage gate to
  90/80 (measured ~94% line). A second adversarial pass over the build-plugin
  pipeline, the shared Jira renderer, and the coverage-gate tooling closed seven
  more real defects (REV-4..REV-10) — three build plugins that operated on the
  disk file instead of the piped content, a tsconfig-without-`compilerOptions`
  crash, a shared-options mutation and empty-output-as-failure bug, a
  RangeError on an out-of-range Jira date node, and a coverage gate that silently
  ignored a misspelled threshold flag — each with a regression test. A third
  full-repo adversarial sweep (2026-07-16) closed twenty-one more real defects
  (REV-11..REV-31, 0 refuted): the last build plugin that re-bundled the disk file
  instead of the piped content plus a webpack compiler-resource leak and a swallowed
  config-load error, a cross-file comment-state leak in the babel plugin, `push --ci`
  and download-resume paths that silently truncated data, a non-atomic collaboration
  -lock reclaim, Table-API 400/403/404 tables marked complete-but-empty, flat-layout
  `repair`, a stalled push-retry queue, an invalid-config-file generator, a lossy
  credential filename, `^`-query and `.`/`..` path-injection gaps, a config-sandbox
  stdout leak that escaped onto the protocol channel, an uncaught health-server
  crash, and two exit-code and three governance-anchor gaps — each with a regression
  test (core 740 tests, mcp 962 tests, mcp coverage 94.14% line / 87.05% branch). A
  fourth full-repo adversarial sweep (2026-07-16) closed thirteen more real defects
  (REV-32..REV-44, 0 refuted): a push checkpoint that resumed a grown diff (dropping
  new records) or a switched instance, a cross-realm `RegExp` check that disabled every
  regex-matched build transform, a `.env` writer that corrupted backslash/quote secrets
  (dotenv v17 round-trip), an `isValidScope` that dropped every file at the repo root, a
  manifest query that omitted the configured display/differentiator fields (prune-delete
  risk), a `sync_preflight_check` false all-clear on empty overrides, a docs-drift gate
  blind to a removed last-of-family tool, a recent-changes bound it never applied, one
  undecodable credential filename hiding all instances, a typescript-plugin that fed raw
  JSON `compilerOptions` into `createProgram`, and an unrenamed aliased `@expandModule`
  import — each with a regression test (core 747 tests, mcp 967 tests, credential-store
  60, typescript-plugin 8, babel-remove-modules 10). A fifth full-repo adversarial sweep
  (2026-07-17) closed thirty-seven more real defects (REV-45..REV-81, 0 refuted): a
  `push --dry-run` that cleared the resume checkpoint it only meant to preview, a
  `push --ci` that exited 0 after a collaboration-lock abort (a no-op deploy reading as
  success), a checkpoint resume keyed on `table:sysId` that skipped a record edited after
  it succeeded, a `--log-level` typo that winston turned into silence for every line
  including errors, a documented `init --ci` that yargs `.strict()` rejected and a
  `deploy` that never registered `--ci` at all, `status` and `doctor` diagnosing every
  non-Basic auth method as unconfigured, a `logout` that announced purges it had not
  performed, a Jira `HTTP 403` routed to the re-login hint, a manifest query passing its
  already-resolved display field as its own fallback, a global/sticky `lastIndex` leak
  across `determinePlugins` calls, a `sync_validate_before_push` that reported `ready`
  while holding errors and degraded a failed conflict query into a silent all-clear, a
  `sync_compare_instances` that read a fulfilled non-2xx as a diff, a
  `run_workspace_command` whose destructive gate matched a substring and which never
  wrote a mutation audit entry, a brand display name used as an npm identifier, zod
  schemas rejecting the empty string their own tool defaults emit, an OAuth token fetch
  that silently ignored `timeoutMs` for lack of an abort signal, an `SN_AUTH_METHOD`
  resolved against `Object.prototype`, three ADF holes (block/inline confusion, a
  never-throws contract that threw, a missing `embedCard`), a `removeAllCredentials`
  counting what it listed rather than what it deleted plus a config cast that accepted
  valid-JSON non-objects, six build-plugin defects (a comment-tag regex swallowing the
  next prose word, fused adjacent comments, an unguarded options deref, a forced
  `moduleResolution`, eslint options never forwarded, and a function-form webpack config
  flattened by `Object.assign`), and five holes in the governance gates themselves —
  unparseable metadata swallowed into `{}`, zero-test `dist` modules invisible to the
  coverage verdict, quote-style-only tool extraction, an indentation-anchored claims
  parse, and a docs-drift gate that failed from any cwd but the root — each with a
  regression test (core 788 tests / 76 suites, mcp 1040 tests, jira 97, credential-store
  66, sn-transport 52, mcp coverage 94.94% line / 87.07% branch). A sixth,
  security-focused adversarial wave (2026-07-17..18) closed forty-eight more findings
  (REV-82..REV-129), each re-attacked by an independent adversarial pass before closing:
  the in-process `vm` "safe sandbox" was removed after a reproduced host RCE
  (`console.log.constructor` escape) in favor of a real child process with string code
  generation disabled and a credential-scrubbed environment; `run_workspace_command`
  moved to a default-deny read-only allowlist whose git gate resolves the real
  subcommand through global-option values, confirms any verb not on a read-only
  allowlist (closing a git-alias RCE and every unlisted mutating verb), and always
  confirms inline `-c`/`--config-env` config injection; guardrail policy loading fails
  closed on unreadable, non-object, or prototype-poisoning configs; the audit log became
  a keyed tamper-evident HMAC chain (store-derived key without SYNCRONA_STORE_KEY,
  symlinked-path refusal, quarantine retention cap, fail-closed mutating writes) with
  value-based secret redaction broadened to vendor-prefixed API tokens and raw 256-bit
  hex; the unified change workflow analyzes the actually-executed script and floors its
  risk on a trusted no-caller-policy analysis, so neither `riskLevel:"low"` nor zeroed
  `policy.weights` bypasses the approval and self-attestation gates; core's pull path
  gained path-traversal containment re-anchored to the workspace source root and
  null-prototype missing-file maps (manifest-driven arbitrary-write and
  prototype-pollution primitives closed); and three honest-limits notes now document
  what the machine-derived chain key, the final-component symlink checks, and the
  child-environment scrub deliberately do NOT guarantee — each behavioral fix with a
  regression test (core 807 tests / 81 suites, mcp 1271 tests, mcp coverage 94.84%
  line / 87.92% branch). A seventh full-repo adversarial sweep (2026-07-24..25)
  triaged 108 raw findings down to 85 and confirmed **59** through a three-lens
  panel that defaults to refuting under uncertainty (REV-130..REV-192; 20 high,
  39 medium, 26 refuted): every build plugin failed to load at runtime
  (`await import()` of a directory throws `ERR_UNSUPPORTED_DIR_IMPORT`), `build`
  exited 0 when records failed to build, `push <relative-path>` silently pushed
  nothing because containment ran on the unresolved path, a 403 on one table
  silently dropped it from the rebuilt manifest so `repair --prune` then deleted
  its local source, `repair --prune` also deleted live manifest-tracked files
  whose bytes had drifted, and `init` derived package directory names from the
  server-supplied scope with no path-component validation; the audit chain kept
  its high-water marker in world-shared `/tmp`, rewrote a symlinked log in place,
  returned early on a fully-legacy log so the truncation tripwire never ran, and
  emitted duplicate seq numbers under concurrent writers; the git allowlist
  validated the subcommand verb but never its own options (unconfirmed RCE and
  arbitrary file clobber) and matched binaries on basename alone; `dryRun` was
  ignored by `run_workspace_command`/`run_node_code` and never handed to
  `sync_unified_change_workflow`, so a simulation performed the real apply and
  was audited as a dry run; the typescript-plugin ignored `extends` chains and
  silently downgraded a string-valued `target` to CommonJS (unrunnable in Rhino);
  and the repo's own gates leaked — the boundary self-test ignored rule severity
  (every rule could be downgraded to `warn` with both gates green), CI omitted
  `verify:pack`, and the packed-bin smoke symlinked the whole workspace
  `node_modules` into the staged package so it could not detect an undeclared
  runtime dependency — each with a regression test (core 868 tests / 89 suites,
  mcp 1408 tests, jira 102, credential-store 66, sn-transport 55, mcp coverage
  95.41% line / 88.57% branch). The remaining distance
  to 10/10 is owner/live-gated (npm publish, live-instance verification, Windows host,
  business decisions), not engineering-completable offline.
- **Seventh-wave re-examination + release hardening (2026-08-17):** the six
  findings the seventh-wave panel refuted were re-examined with reproduction
  harnesses instead of argument — **all six reproduced as real defects** and are
  now fixed, each with a test that fails on the unfixed code (watch-mode retry
  ladder, keychain key-provision write race, Jira empty-comment-page wipe,
  `sys.scripts.do` abort-before-auth, webpack-plugin Windows config discovery,
  MCP credential-store auth-method degradation to Basic). The profile
  instance-fallback second look resolved with a loud once-per-process warning
  (MCP path included), win32 path semantics are pinned by a host-independent
  regression suite (drive-letter-case fix in `isUnderPath`), and the release
  pipeline gained the git identity `changeset publish` needs to create its
  per-package tags (the silent failure that shipped 0.9.0/0.9.1 untagged).
  0.9.4 is live on npm with provenance (16 packages; `@syncrona/mirror` and
  `@syncrona/redaction` joined at 0.9.3, and 0.9.2 was never published). 0.9.4 is
  a patch over 0.9.3: the record-metadata layer announced there only worked on
  instances *without* the companion scoped app, which is the opposite of the
  documented setup.
  Suite totals as measured for the release (2026-08-20): **4786 tests** — core
  1238 / 114 suites, mcp 1696, mirror 1290 / 43 suites, jira 126,
  credential-store 70, redaction 132, sn-transport 151, and 83 across the eight
  build plugins.
  The remaining distance to 1.0 was owner/live-gated (live-instance
  verification, native Windows CI host, Homebrew tap, business decisions), not
  engineering-completable offline.
- **1.0.0 (2026-08-25).** Two of those gates closed. The primary workflow was
  run end to end against a live **Yokohama patch 13** instance — byte-exact
  `download`, a `push` edit that landed and was restored, `build --diff`,
  `deploy --ci`, `--json` and `--dry-run` (recorded in
  [`docs/COMPATIBILITY.md`](docs/COMPATIBILITY.md)) — and the Homebrew formula
  was verified against the real registry tarball: `brew style`,
  `brew audit --strict --online`, build-from-source, install, `brew test`, and
  the installed binary printing its version. The dev-dependency tree, which no
  workflow audited, is now gated in CI and at zero findings.
  **Published 2026-08-25** off the `v1.0.0` tag, after the dispatch dry-run
  rehearsal passed on the same tree: all 16 packages live with SLSA provenance,
  and — for the first time — `changeset publish` created and pushed all 16
  per-package tags, the step that failed silently through 0.9.0/0.9.1.
  **Still open past 1.0:** a native Windows CI host, the `homebrew-tap`
  repository itself (the `update-homebrew` job is still gated on an unset
  `HOMEBREW_TAP_READY` and was skipped again on this release), a live-instance
  E2E job in CI (G11), and the business decisions (BA1 external users, BA5
  support tier).
- **Shared foundation grew by one leaf (2026-08-17):** the credential detectors
  that had been hardened inside the MCP audit trail over five reviews moved out
  into **`@syncrona/redaction`**, a fifteenth workspace package that imports
  nothing — `@syncrona/types` included — so a security primitive at the bottom of
  the graph can be audited on its own. A `redaction-is-leaf` dependency-cruiser
  rule and the package's own manifest contract test both enforce that. In the same
  pass `@syncrona/sn-transport` gained `mirrorPolicy.ts` (instance-failure
  taxonomy — transient / auth / ACL / not-found / fatal, retry schedule, and a
  tri-state reachability probe that keeps wrong-credentials, wrong-URL and
  hibernating-instance as three distinct operator actions) and `pathSafety.ts`
  (turning instance-supplied names into filenames legal on every supported
  filesystem: separator folding, a byte-rather-than-code-point cap, deterministic
  collision resolution). `@syncrona/redaction` first published at 0.9.3 and is
  live at 1.0.0 with the rest, which the fixed changesets version group handled
  without any configuration change.
- **Last updated:** 2026-10-30 (current version); the 1.0.0 record above dates from 2026-08-25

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

## v0.5 — First public publish (beta)

Goal: ship SyncroNow AI to npm and open the repository. This milestone is gated
mostly by **owner decisions**, with a small amount of engineering left.

### Owner decisions (must clear first)
- 🔒 **IP / provenance clearance** (BA8 / R1) — verify ownership of pre-existing
  code and the right to distribute it publicly; the repo now lives on a
  personal account. **Hard gate on every public step below.** The legal
  sign-off is still required.
- ✅ **Brand unification** (BA6) — **decided & implemented**: product **SyncroNow
  AI**, npm scope `@syncrona/*`, CLI command `syncrona`, MCP server
  `syncrona-mcp-server`. On-disk conventions (`.syncrona*`) and the
  versioned at-rest crypto salt are intentionally left unchanged (no migration
  pre-publish). Repo rename to match is the only owner step left (cosmetic).
- ✅ **Repository → public** — done 2026-06-21; the repo is now public and the
  CodeQL workflow (guarded to public repos) activates automatically. (Confirm IP
  clearance below is settled, since it was the intended gate for this step.)
- ✅ **npm publish + 2FA** (D5) — done 2026-08-17: the `@syncrona` scope is
  claimed with 2FA + an automation token, and 0.9.1 shipped to npm with
  provenance for all 14 packages via the `release` workflow. Follow-up fix in
  [`release.yml`](.github/workflows/release.yml): `changeset publish` creates
  annotated tags, which need a committer identity on the runner — without one
  the tag call fails silently inside changesets (the reason 0.9.0/0.9.1
  published without per-package tags).
- 🔒 **Business model / sustainability** (BA5) — OSS-only vs OSS + paid support;
  ownership and co-maintainer (bus factor is 1 today).

### Engineering (completable once decisions land)
- ✅ **Release automation** (G6) — Changesets wired in (`.changeset/`,
  `npm run changeset` / `version-packages` / `release`); `@syncrona/*` packages
  version in lockstep. The publish step itself stays owner-gated.
- ✅ **CI publish with provenance** (D5) — [`release.yml`](.github/workflows/release.yml)
  publishes via Changesets with `--provenance` (`id-token: write`); dormant until
  the `NPM_TOKEN` secret + public repo land.
- ✅ **Per-package READMEs** — npm landing pages for every published package
  (all 13 have a README and `repository`/`author` metadata).
- ✅ **OS keychain credential strength** (AR2) — the at-rest key resolves from
  `SYNCRONA_STORE_KEY` (CI / secrets manager) or the OS keychain (the DEFAULT
  backend via the optional `@napi-rs/keyring`; opt out with
  `SYNCRONA_USE_KEYCHAIN=0`), falling back to the legacy machine-derived key.

---

## v1.0 — Production & enterprise

Goal: a supportable, broadly installable 1.0 that clears the enterprise gate.

### Distribution
- 🚧 **Homebrew tap** (D5) — formula template shipped in
  [`packaging/homebrew/`](packaging/homebrew/syncrona.rb); owner step left is
  creating the `homebrew-tap` repo and the first publish (release action fills the
  tarball `url`/`sha256`).
- 🚧 **Windows support** (D5) — [`packaging/windows/install.ps1`](packaging/windows/install.ps1)
  shipped; Windows Credential Manager works natively via `@napi-rs/keyring`
  (the keychain is the default; disable with `SYNCRONA_USE_KEYCHAIN=0`).
  Win32 path semantics are now regression-tested on any host (the suite forces
  `path.win32`): drive-letter case-folding in `isUnderPath` (a lowercase `c:`
  cwd from Git Bash / VS Code no longer makes `push`/`build` see zero files),
  traversal/containment invariants, and the webpack-plugin's Windows config
  discovery (`path.join` + `pathToFileURL` instead of a POSIX-style split that
  produced an invalid import specifier) —
  `packages/core/src/tests/win32PathSemantics.test.ts`,
  `packages/webpack-plugin/test/win32ConfigDiscovery.test.js`. Reserved device
  names (`CON`, `NUL`) and trailing dots/spaces stay as-is by contract (renaming
  would diverge on-disk layouts; `repair`'s canonical-name check already defuses
  the prune vector). A native `windows-latest` CI job now runs build + tests
  as a non-required job (`windows` in `.github/workflows/ci.yml`); remaining:
  get it green on main, then decide whether to make it required.

### Auth & connectivity
- ✅ **Proxy / TLS configuration** (G9) — CLI honors `HTTPS_PROXY` / `NO_PROXY`
  automatically; custom CA bundle via `SYNCRONA_CA_BUNDLE` / `NODE_EXTRA_CA_CERTS`,
  plus a warned `SYNCRONA_TLS_REJECT_UNAUTHORIZED=0` opt-out for test instances.
  The MCP fetch-client follow-up shipped 2026-07-18: the native-fetch client now
  routes through an undici `EnvHttpProxyAgent` dispatcher honoring
  `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`, composed with the existing
  mutual-TLS/custom-CA dispatcher cache.
- 🔒 **SSO / authorization-code grant** — beyond password grant; needs a product
  decision and per-instance OAuth app configuration.

### Quality & enforcement
- ✅ **Machine-enforced module boundaries** (G10) — dependency-cruiser runs in
  `npm run lint` (`lint:boundaries`): no circular dependencies, and the shared
  foundation packages may not import the core/mcp-server consumers.
- ✅ **Mutation testing** (G13) — done 2026-06-21: Stryker (jest runner,
  `npm run test:mutation`, non-blocking gate) wired on `credential-store` +
  `sn-transport`; the credential-store mutation score was later lifted to 81.6%
  (2026-06-24).
- ✅ **Performance baseline** (G14) — `npm run bench` measures the manifest →
  doc pipeline over a deterministic synthetic dataset (median/p95/runs-sec) and
  can fail on a `--max-ms` threshold for a non-blocking CI job.
- ✅ **Thin handler coverage** (QA-2) — done 2026-06-21: five per-handler test
  suites (against `dist`, per the AR9 decision) cover the weakest handlers'
  validation/guard/dry-run paths. The old "ratchet toward 80%" target is long
  passed — MCP coverage stands at 95.41% line / 88.57% branch against 90/80 gates.
- ✅ **Re-examine the six refuted high-severity findings** (seventh wave,
  2026-07-25) — done 2026-08-17, and the second look was warranted: reproduction
  harnesses confirmed **all six** as real defects (every refutation had been
  argued, not executed). Each fix landed with a test that fails on the unfixed
  code: the `Watcher.ts` retry ladder never engaged because push failures
  resolve to `{ success: false }` instead of rejecting — failed watch pushes
  now requeue with capped exponential backoff
  (`watcherResolvedPushFailureRetry.test.ts`); the `keyFromKeychain()` write
  race (two processes both generating a fresh key, the lost write leaving
  stored credentials permanently undecryptable) is closed with a cross-process
  lock plus a double-checked re-read (`keychainProvisionRace.test.ts`); an
  empty dedicated Jira comment response no longer wipes the embedded comment
  page (`commentMergeEmptyResponse.test.ts`); the `sys.scripts.do` fallback
  resolves auth before arming the abort timer and budgets the OAuth token leg
  (`backgroundScriptFallbackAuthBudget.test.js`); the webpack-plugin discovers
  `webpack.config.js` on Windows via `path.join` + `pathToFileURL` — the old
  POSIX split produced an invalid import specifier that threw on every file
  (`win32ConfigDiscovery.test.js`); and the MCP server now adopts the stored
  profile's auth method — OAuth grants, API key — all-or-nothing instead of
  silently degrading to Basic, with env auth material always winning and an
  instance mismatch failing closed (`authStoreMultiMethod.test.js`; mTLS stays
  env-only in both clients, and the stale SECURITY claim that the fallback is
  "Basic-only" is corrected — it reuses the full Authorization and mTLS
  dispatcher).
- ✅ **Second look: profile fallback to the base instance** (review pass,
  2026-08-07) — resolved 2026-08-17. The contract stays (a credentials-only
  profile that overrides no instance remains legal — a hard error would break
  that documented overlay use), but the fallback is no longer silent: when a
  named profile defines no instance and resolution falls back to the base
  `SN_INSTANCE`, the CLI warns once per process, naming the profile, the
  fallback instance, and the variable that silences the warning (e.g.
  `SN_INSTANCE_QA`). The `mcp` path is covered without extra code —
  `syncrona mcp` resolves credentials *before* persisting
  `.syncrona-mcp/secrets.json`, so the warning fires (on stderr, MCP-protocol
  safe) before the fallback is inherited by later sessions
  (`profileInstanceFallbackWarning.test.ts`, `mcpProfileFallbackWarning.test.ts`).

### Product & support
- 🔒 **ServiceNow compatibility matrix** — test against named ServiceNow releases
  on live instances (today: documented as release-agnostic via REST/Table API).
- 🔒 **Support SLA / commercial tier** (BA5) — business decision.
- ✅ **CR22** — verified live (2026-07-03). Fixed a trigger bug (the fallback
  keyed on HTTP 404, but a real instance without the scoped app answers `400`)
  and confirmed the documented limit: `sys.scripts.do` under Basic-only auth
  returns 200 but does **not** execute the script without a UI session/CSRF
  token. Now correctly reachable; still Basic-auth-limited as documented.
- ✅ **Diagnostic telemetry** (G7, engineering part) — shipped 2026-06-13:
  opt-in local diagnostic log (`SYNCRONA_DIAGNOSTIC_LOG=1` appends CLI output to
  `~/.syncrona/logs/cli.log`; rotated, off by default, documented in SECURITY.md).
- 🔒 **KPI metrics** (G7 remainder / BA7) — the opt-in structured-events schema
  (downloads, activation, retention) instruments the KPI set defined in BA7,
  which is gated on the publish/owner decisions above.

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
| ER-09 | Release guards: tag/version/branch checks before publish | OPS R-01 | 📋 + owner step | 2 |
| ER-10 | Status truth across SECURITY / ROADMAP / PRODUCT_STATE / root `package.json`, plus a drift gate | PM R-04, OPS R-18, QA R15 | ✅ | 5 |
| ER-11 | IP/provenance dossier, private evidence bundle of pre-squash refs, trademark check | PM R-01…R-03, R-11 | 📋 + owner step | 4 + owner |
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
| ER-19 | Split release jobs, npm OIDC trusted publishing, release runbook, rulesets | OPS R-02…R-04, R-14; SEC R-05 | 📋 + owner step | 7.5 |
| ER-20 | Node 24 support (undici-based fetch for mTLS/proxy) and matching CI legs | OPS R-05 | 📋 | 4 |
| ER-21 | Dependabot: land the group PRs, add a cooldown and auto-merge for minor/patch | OPS R-06 | 📋 | 2 |
| ER-22 | Single-source, strict (Zod) MCP tool definitions with `outputSchema` | ARCH REC-05; MCP R-03, R-08 | 📋 | 16 |
| ER-23 | Consolidate the 63 tools to about 25 plus toolsets; rewrite tool descriptions | MCP R-06, R-07 | 📋 | 14 |
| ER-24 | Consent before `init` edits MCP client configs; MCP quickstart around npm | DX R-04, R-05; MCP R-13 | ✅ | 7 |
| ER-25 | Credential hardening: refuse the machine-key fallback when a strong key is active, a rewrap command, https-only MCP base URL, redacted 0600 diagnostic log | SEC R-06, R-08, R-10 | 📋 | 6.5 |
| ER-26 | MCP stdio end-to-end tests and shared test infrastructure | QA R06, R08, R09 | 📋 | 6.5 |
| ER-27 | Record/replay contract layer, nightly live job, release-family matrix | QA R04, R13; SNA R08 | 📋 + owner step | 20 |
| ER-28 | Live re-verification of the rewritten write paths and the mocked-only areas; Xanadu/Zurich runs | QA R05; SNA R10; PM R-17 | 📋 + owner step | 10 |
| ER-29 | Split oversized modules (manifest builder, push pipeline); keyset paging; ARCHITECTURE.md | ARCH REC-04, REC-07, REC-13 | 📋 | 17 |
| ER-30 | `@syncrona/workspace` package and a shared CI/CD domain module | ARCH REC-03, REC-15 | 🔒 2.0 | 20 |
| ER-31 | Error UX: a shared "missing credentials" error naming `syncrona login`; error-first usage output | DX R-06, R-08 | 📋 | 5 |
| ER-32 | Changelog repair (compare links, legacy tail) | OPS R-08 | 📋 | 2.5 |
| ER-33 | Curate the GitHub Pages artifact (publish only site content) | DX R-07, OPS R-17 | ✅ | 3 |
| ER-34 | Claude Code plugin with skills for the core workflows | MCP R-10 | 📋 | 8 |
| ER-35 | Demand validation (5 interviews, 1 brownfield pilot) and an adoption funnel | PM R-09, R-10 | 📋 + owner step | 2 + owner |
| ER-36 | Community and npm hygiene: CODEOWNERS, PR template, starter issues, package metadata, changeset status check | PM R-13, OPS R-13 | 📋 | 3 |
| ER-37 | CAB pack: instance write footprint, endpoint list, role matrix, refreshed compatibility and readiness docs | SNA R09, PM R-16 | 📋 | 6 |

### P2 — structure and scale (114.5 h)

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-38 | `CoreContext` dependency injection | ARCH REC-08 | 📋 | 16 |
| ER-39 | Unify the two HTTP stacks; shared `SnErrorClass` | ARCH REC-06, REC-09 | 📋 | 28 |
| ER-40 | Windows as a required CI job, plus a WSL guide | QA R11, OPS R-11, DX R-10 | 📋 + owner step | 12 |
| ER-41 | Supply chain: SBOM, weekly CodeQL, actionlint, gitleaks | OPS R-09, R-12, R-15; SEC R-14 | 📋 | 6 |
| ER-42 | Throughput: adaptive concurrency on 429/503, bounded mirror table concurrency, sizing docs | SNA R13, ARCH REC-12 | 📋 | 14 |
| ER-43 | Docs depth: unified JSON contract, tutorial and recipes, per-command reference, grouped help, kebab-case flags, stdin secrets for `login` | DX R-09, R-11…R-15 | 📋 | 23 |
| ER-44 | MCP resources/prompts and an agent eval suite | MCP R-11, R-09 | 📋 | 12 |
| ER-45 | Planning hygiene and plan cuts (Homebrew tap, Windows installer, SSO auth-code, SDK-F4) | PM R-15, R-19 | 📋 | 3.5 |

### P3 — later (52.5 h)

| ID | Item | Sources | Status | Est h |
|---|---|---|---|---|
| ER-46 | Licence strategy review | PM R-12 | 🔒 counsel | owner |
| ER-47 | Consolidate the 8 plugin packages; ESM and a single test runner | ARCH REC-11, REC-14 | 🔒 2.0 | 28 |
| ER-48 | Streamable HTTP transport with MCP OAuth | MCP R-15 | 🔒 demand | 12 |
| ER-49 | Brownfield demo (existing scoped app into Git) | PM R-18 | 📋 | 3 |
| ER-50 | Hygiene: behaviour-named tests, Stryker alignment, Windows reserved names in `pathSafety`, portable record file names | QA R16, R17; SEC R-13; SNA R15 | 📋 | 8.5 |
| ER-51 | `login` keeps secrets out of `.env` too: write only `SN_INSTANCE`, and resolve mTLS cert/key paths from the stored profile (today `resolveTlsMaterial` reads them only from env) | DX R-03 (found in ER-13) | 📋 | 3 |

### Next release — v1.3.0 "Brownfield & safe-by-default"

Decided 2026-10-30 (owner decisions D2, D4, D6, D7, D10; ER-17).

**Positioning.** Fluent is for the apps you'll write next. SyncroNow AI is for the ones you
already have: existing scoped apps into Git as plain files — no rewrite, nothing installed on the
instance — and the same CLI drives your now-sdk/Fluent projects when you get there.

**Scope** (about 153.5 h; the release-progress block above tracks it):

- all P0 items, ER-01…ER-16;
- ER-17…ER-21, ER-24, ER-25, ER-28, ER-31…ER-33, ER-35 and ER-37.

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

**KPIs** (internal; checkpoint 2026-12-15):

- npm downloads per month: 300;
- brownfield activations reported: 5;
- validation interviews: 5;
- design-partner pilots: 1;
- time-to-first-push on a cold PDI: ≤ 10 min.

---

## Backlog / post-1.0

Engineering-completable, not release-blocking; sequenced by demand.

- ✅ **Download progress/resume** (G3) — per-table progress + a
  `sync.download.checkpoint.json` so an interrupted download resumes instead of
  starting over (parity with push).
- ✅ **`--flat` mode** (DX17) — core shipped 2026-06-21: lossless, reversible
  flat↔folder conversion, `flat` config flag, README docs. (The automatic
  pull/push pipeline wiring stays an opt-in preview until a live-instance
  round-trip validates it.)
- ✅ **`syncrona repair`** (DX18) — shipped 2026-06-21: reconciles the manifest
  against local files; `--apply` re-downloads missing files, `--apply --prune`
  deletes orphans (confirmed unless `--ci`).
- ✅ **Error taxonomy** (DX19) — shipped 2026-06-21: `classifyError` sorts any
  failure into network / auth / config / data / unknown, and every CLI error
  sink prints an actionable `→ <hint>` next-step line.
- ✅ **`config add-plugin`** (DX8) — shipped 2026-06-21: resolves a plugin by
  alias or package name, reports installed-vs-missing, and prints the install
  command plus a paste-ready `rules` snippet.
- ✅ **Push progress bar** (DX24) — shipped 2026-06-21: TTY-only
  `[====   ] 30/100 (30%) ~2m 10s left` bar with a throughput-derived ETA,
  wired into both push phases (the ETA-rendering bug was fixed the same day,
  with a regression test).
- **ts-jest migration of MCP tests** (AR9) — deferred by decision (2026-06-21,
  re-confirmed 2026-06-24): TODO marks it high-risk for zero behavior change
  and not engineering-completable offline; testing the compiled `dist` is a
  deliberate choice, and the 1271 MCP tests stay green against `dist`.
- ✅ **Module-state context object** (AR11) — done 2026-06-21: `TOOL_METRICS` is
  no longer an exported, externally-spliced array; it is encapsulated behind
  accessors mutated in one place and reset/rehydrated explicitly.
- 🔒 **Live E2E record-replay** (G11 follow-up) — recording requires a live
  ServiceNow instance with credentials; the local E2E slices shipped 2026-06-12.

---

## Discovery & validation (continuous)

- 🔒 **Target persona / user-research loop** (BA1) — 5–8 interviews with the
  SI/consultancy beachhead to tie the roadmap to real demand.
- 🔒 **Quantify the value proposition** (BA2) — pilot with 1–2 teams to measure
  edit-loop cycle time, change safety, onboarding time, and impact-analysis time.

---

> **Note:** SyncroNow AI is now a **public** repository (2026-06-21) with CodeQL
> active, and the `@syncrona/*` packages are **live on npm** with provenance
> (0.9.1, 2026-08-17). The remaining public-facing item (Homebrew tap) still
> sits behind the owner steps above. Internal item IDs (G*, AR*, CR*, DX*, BA*)
> reference [`TODO`](TODO) and [`DONE`](DONE).
