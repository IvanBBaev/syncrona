# Holistic analysis 2026-11-01 — synthesis

A single-maintainer, read-only re-read of SyncroNow AI (`syncrona` 1.2.0, `main` at `3462922`)
one month after the [expert review of 2026-10-29](../2026-10-29/README.md), after ER-01…ER-19,
ER-24, ER-33 and ER-45 landed. It asks two questions: did the P0 work close the gaps the eight
roles found, and what did it leave open or newly expose. The answer is tracked in
[`ROADMAP.md`](../../ROADMAP.md#holistic-analysis-2026-11-01--follow-up-plan) as items `ER-52`…`ER-59`.

Everything was static and read-only: `git`, `gh api`, `npm audit`, the npm downloads API and one
full local `npm run check`. No instance calls, no dependency installs, no code changes. Every finding
cites `path:line` or command output and is marked CONFIRMED or PLAUSIBLE. Effort is in **Opus 5.5
hours**, the unit of the roadmap's release-progress block. The GitHub-side state was re-checked on
2026-11-06 before this package was written; nothing on `main` had changed.

## Reports

| # | Report | Lens | Score | Findings | Recs | Effort |
|---|---|---|---|---|---|---|
| 00 | [Current state](00-current-state.md) | Baseline: repo, gate, dependencies, CI, protection, adoption | — | — | — | — |
| 01 | [Core CLI and shared libraries](01-core-cli.md) | Push safety after ER-07/08, exit contract, credentials, boundaries | 7.5/10 | CORE-01…09 | R-01…R-07 | 10.5 h |
| 02 | [MCP server](02-mcp-server.md) | Scope binding, approval degradation, trusted-CLI classes, schemas, docs | 7.5/10 | MCP-01…07 | R-01…R-07 | 9.5 h |
| 03 | [Fluent, mirror, plugins](03-fluent-mirror-plugins.md) | SDK pin maintenance, canary, sizing | 7/10 | FM-01…05 | R-01…R-04 | 6 h |
| 04 | [DevOps, release, governance, docs](04-devops-docs.md) | CI health, protection, release, dependency hygiene, docs truth | 6.5/10 | OPS-01…11 (OPS-11 resolved) | R-01…R-09 | 12.5 h |
| 05 | [Implementation plan](05-implementation-plan.md) | ER-52…ER-59, notes on existing items, waves, release effect, owner decisions D12…D15 | — | — | — | 35.5 h |

**Mean score: 7.1/10** (up from 6.0 on 2026-10-29). The new work totals **35.5 h**: 23.5 h joins
v1.3.0, 6 h goes to v1.3.1 and 6 h to v1.4.

## Overall verdict

The 2026-10-29 P0 work did what it set out to do. Push reads every record back before it writes,
the update-set guard refuses Default and foreign sets, the MCP server has a three-class command model
with human elicitation, tool output is redacted and fenced, the release workflow is split and
guarded, the Pages tree is allowlisted. The local gate is green at about 9,340 tests with core at
99 % line coverage.

Four gaps remain, and each one sits exactly at the edge of a feature that was just built:

1. **The guards have unguarded doors.** `--prune` deletes without the concurrency check and before
   the guard runs; `dev` watch mode pushes without the update-set guard or the lock; baselines are
   saved once at the end, so an interrupted push poisons the next one. (CORE-01…04 → ER-54.)
2. **MCP guardrails are keyed on optional inputs.** `allowedScopes` applies only when the call
   carries a `scope` string, background scripts are hard-coded to the global scope, and on a client
   without elicitation the approval flow lets destructive calls through unless an environment
   variable is set. (MCP-01…04 → ER-55.)
3. **Nothing has GitHub evidence.** `main` is 25 commits ahead of `origin/main`; the last run on
   `origin/main` is red because the audit step runs before the tests and fails on eight in-range
   advisories, and the Dependabot PR that would fix them fails on the same step. Branch protection
   is legacy and permissive and the ER-19 protection script was never run. (OPS-01…03 → ER-52,
   ER-53, owner push.)
4. **The documents still describe August.** Test counts, coverage floors, "0 vulnerabilities",
   an "owner-gated, dormant" release workflow that has shipped three releases, and a stronger
   `allowedScopes` promise than the code keeps. The drift gate checks only the version string.
   (OPS-10 → ER-56.)

Secondary: the native Fluent engine's SDK 4.13.6 golden pin has no regeneration script or canary
(FM-01/02 → ER-58, v1.4 under D10); `ci.yml` has no job timeouts and does not upload mcp-server
coverage (ER-57); the README is still a reference manual (ER-59).

## Convergence with the 2026-10-29 themes

| 2026-10-29 theme | State after ER-01…ER-19 | Residual in this analysis | Plan items |
|---|---|---|---|
| Safety decisions sit with the model | elicitation shipped (ER-01, ER-02) | degrades to allowed without elicitation; scope guardrail optional | ER-55 |
| Push is not CAB-safe | guard + update-set check shipped (ER-07, ER-08) | prune, `dev`, baselines, lock order | ER-54 |
| The documents do not tell the truth | status/version markers gated (ER-10, ER-18) | numbers and pre-ER statements ungated | ER-56 |
| Live evidence is thin | unchanged | unchanged; plus no CI evidence at all for the new work | ER-28, ER-52, owner push |
| Release and runtime matrix lags | release split and guarded (ER-09, ER-19) | protection script not run; token publish; Node 24 open | ER-53, ER-20 |

## Effect on the v1.3.0 release-progress block

Scope grows from 154.5 h to 178 h (ER-52…ER-56). Earned work stays at 115.5 h, so the percentage
falls from 74.8 % to 64.9 %, with 62.5 h left (49 h workable, 13.5 h owner-blocked). The exit
criteria depend on the new items (section 5 of the plan), which is why they join 1.3.0 instead of
waiting.

## Owner decisions

| # | Question | Default assumed |
|---|---|---|
| D12 | Push `main` now or after ER-52 lands locally | after ER-52 |
| D13 | Run the protection script; require `dco`; enable Discussions | yes to all three |
| D14 | `requireHumanApproval` default: every role, or `production` only | `production` only |
| D15 | May prune delete a record edited on the instance since the pull (with `--force`)? | yes, symmetric with updates |

## Handling notes

- These reports live in `reviews/`, not `docs/`; the Pages allowlist (`scripts/pages-artifact.mjs`)
  classifies only `docs/`, so nothing here is published.
- The MCP report names areas, files and issue classes only. No request payloads that exercise the
  gaps are recorded in the repository.
- Stars and download counts appear as internal metrics only. They are not for marketing.
- Line references were taken at `781fd19` and re-checked at `3462922`, a docs-only commit that touches
  none of the cited source files. The 2026-10-29 reports reference `cce52b6`; the two sets are
  not interchangeable.
