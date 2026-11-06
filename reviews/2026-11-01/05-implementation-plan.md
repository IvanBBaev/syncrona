# Implementation plan — follow-up to the 2026-11-01 holistic analysis

Effort is in **Opus 5.5 hours** (one autonomous agent session at this repository's gate standard),
the unit of the roadmap's release-progress block. Every item below is tracked in
[`ROADMAP.md`](../../ROADMAP.md#holistic-analysis-2026-11-01--follow-up-plan) as `ER-52`…`ER-59`.
Items marked **(note)** fold into an existing ER item without changing its estimate (estimates are
sticky by the progress-tracking rules); the note is added to the item's row.

## 1. New items

| ID | Item | Sources | Priority | Release | Est h | Status |
|---|---|---|---|---|---|---|
| ER-52 | Break the CI audit deadlock: refresh the lockfile for the 8 in-range advisories; move both `npm audit` steps after build and tests in `ci.yml` and mirror the order in `release.yml`; keep them required | OPS-01, OPS-02 | P0 | v1.3.0 | 2 | open |
| ER-53 | Apply repository protection: run `scripts/apply-repo-protection.sh` (rulesets, strict checks, admins included, no force-push, `v*` tag protection, `dco` required) and decide Discussions (enable, or re-route `GOVERNANCE.md` to Issues) | OPS-03, OPS-04 | P0 | v1.3.0 | 0.5 | blocked-owner (admin token) |
| ER-54 | Push-safety follow-ups to ER-07/ER-08: conflict-aware prune that runs after the guard preflight; per-tier baseline persistence with a failure-path save; `dev` preflight (update-set guard, collaboration lock, connection check); lock before planning; unified exit 130 for every declined prompt; replace the six hard `process.exit()` calls | CORE-01…CORE-06 | P0 | v1.3.0 | 9 | open |
| ER-55 | MCP scope binding and fail-closed approval: `allowedScopes` applied to every write (read-before-write for record tools, required `scope` for scope-level tools); background-script scope from argument/guardrail with `global` gated; `instanceRole: production` implies required human approval and refuses without elicitation; `requireHumanApproval` guardrail key; classify `query` (with a credential-table denylist), `logout`, `use`, `config`, `mirror` in the trusted-CLI path | MCP-01…MCP-04 | P0 | v1.3.0 | 8 | open |
| ER-56 | Docs truth: extend `check-status-drift.js` to forbid unsourced literal test/coverage/advisory numbers in the status documents; fix the thirteen stale passages listed in `04-devops-docs.md` §4 OPS-10; redraw the push diagram in `docs/ARCHITECTURE.md`; rewrite the `release.yml` header and `packages/mcp-server/README.md` `:236-241`, `:286-298`; align `SECURITY.md:222-223` with ER-55 | OPS-10, CORE-09, MCP-06 | P1 | v1.3.0 | 4 | open |
| ER-57 | Staged CI: `timeout-minutes` on every `ci.yml` job; build → typecheck/lint/audit → tests ordering so cheap failures fail fast with evidence; upload mcp-server coverage to Codecov under its own flag | OPS-05, OPS-06, MCP-07 | P1 | v1.3.1 | 3 | open |
| ER-58 | Native Fluent engine maintenance: `packages/fluent/scripts/regen-goldens.mjs` with version stamps; weekly informational SDK-drift canary workflow; move `packages/core/src/fluentNativeTypes.ts` into `@syncrona/fluent` | FM-01…FM-03, CORE-08 | P2 | v1.4 (D10) | 6 | open |
| ER-59 | README diet: keep install, first push and the command table in `README.md`; move reference material to `docs/` and link it; keep the docs-drift checker green | DX (2026-10-29 DX-xx), OPS R-10 | P2 | v1.3.1 | 3 | open |

**Total new work: 35.5 h**, of which 23.5 h joins v1.3.0 (ER-52…ER-56), 6 h v1.3.1 (ER-57, ER-59)
and 6 h v1.4 (ER-58).

## 2. Notes folded into existing items (estimates unchanged)

| Existing item | Note added | Source |
|---|---|---|
| ER-20 | Node 24 leg must run the mTLS/proxy tests (undici dispatcher on Node's bundled fetch) | OPS-01 context, `dependabot.yml` ignore comment |
| ER-21 | add `cooldown` and auto-merge for the minor/patch groups once ER-52 makes the checks pass | OPS-08 |
| ER-22 | `additionalProperties: false` on every generated tool schema; contract test fails on a schema without it | MCP-05 |
| ER-25 | `status`/`doctor` print the credential-store key source (env / keychain / machine key) | CORE-07 |
| ER-29 | `fluentNativeTypes.ts` leaves core under ER-58; count it out of the core size budget | CORE-08 |
| ER-36 | `CODEOWNERS` and a pull-request template | OPS-09 |
| ER-41 | `schedule:` trigger for CodeQL | OPS-07 |
| ER-42 | sizing docs name `PAGE_SIZE_DEFAULT` (1000) and `RPS_DEFAULT` (4) and the cost per 100k records | FM-04 |

## 3. Sequencing

Four waves. Each wave ends with a green `npm run check` and one commit per item.

### Wave 1 — unblock evidence (ER-52, ER-53, housekeeping) — 2.5 h engineering + owner

1. ER-52: lockfile refresh, audit steps after tests, same in `release.yml`. Local gate green.
2. Done on 2026-11-06 before this plan was written: the ER-35 kit is committed (`3462922`) and its
   worktree removed; the ER-35 row stays `blocked-owner` until the interviews and the pilot run.
3. **Owner:** push `main` (the first green run on `origin/main` is the evidence `REL` needs);
   run `scripts/apply-repo-protection.sh` (ER-53); enable Discussions or say so. Then merge the
   Dependabot PRs that turn green.

Why first: nothing else in the plan produces GitHub evidence until the audit wall is gone, and
`REL`'s "the release runs through guarded OIDC publishing" exit criterion needs a green `main`.

### Wave 2 — safe-by-default, finished (ER-54, ER-55) — 17 h

4. ER-55 before ER-54: the MCP gaps are reachable by an agent today; the CLI gaps need a human to
   run `--prune` or `dev`. Inside ER-55: scope binding → background-script scope → fail-closed
   approval → CLI classification. Inside ER-54: prune ordering and conflict check → baselines →
   `dev` preflight → lock ordering → exit contract → `process.exit` removal.
5. Each sub-step gets its own tests (mcp `node:test` against `dist/`; core jest), and the
   coverage ratchets stay where they are.

### Wave 3 — tell the truth (ER-56) — 4 h

6. The drift-gate extension first (so the fixes are checked by the gate the same day), then the
   thirteen passages, the diagram, the headers. This wave depends on ER-55 for the `SECURITY.md`
   and mcp README wording, which is why it follows wave 2.

### Wave 4 — v1.3.1 / v1.4 (ER-57, ER-59, ER-58) — 12 h

7. ER-57 and ER-59 are independent and can run in parallel sessions.
8. ER-58 waits for v1.3.0 (D10 keeps native-engine work out of 1.3).

## 4. Effect on the v1.3.0 release-progress block

| | Before (`876b62b`) | After this plan |
|---|---|---|
| Items in scope | 31 + REL | 36 + REL |
| Total | 154.5 h | 178 h |
| Earned | 115.5 h | 115.5 h |
| Percent | 74.8 % | 64.9 % |
| Remaining | 39 h (26 workable, 13 blocked) | 62.5 h (49 workable, 13.5 blocked) |

The percentage drops by about 10 points because the scope grew, not because work was lost. The
History line for this change says so explicitly, as the progress-tracking rules require.

## 5. Exit criteria for v1.3.0, re-read against this plan

| Criterion (ROADMAP) | Gap found 2026-11-01 | Closed by |
|---|---|---|
| no MCP destructive or exec tool runs without out-of-band approval | approval degrades to allowed on clients without elicitation (MCP-03) | ER-55 |
| `push` detects concurrent edits and refuses Default or foreign update sets | prune is conflict-blind; `dev` bypasses the update-set guard (CORE-01, CORE-03) | ER-54 |
| the status docs pass a drift gate | gate checks the version marker only; thirteen stale passages (OPS-10) | ER-56 |
| the release runs through guarded OIDC publishing | CI red on `origin/main`, 25 unpushed commits, token-based publish (OPS-01, OPS-02) | ER-52 + owner push + ER-09 follow-through |
| Node 24 is green in CI | unchanged | ER-20 |
| the core write loop is live-verified on at least two release families | unchanged | ER-28 (owner PDIs) |

## 6. Owner decisions requested

| # | Decision | Default assumed by the plan |
|---|---|---|
| D12 | Push `main` now or after ER-52 lands locally | after ER-52 (2 h) |
| D13 | Run the protection script; make `dco` required; enable Discussions | yes to all three |
| D14 | `requireHumanApproval` default: every role, or `production` only | `production` only |
| D15 | Should prune ever delete a record edited on the instance since the pull (with `--force`)? | yes, symmetric with updates |
