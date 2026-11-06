# SyncroNow AI — current-state baseline (2026-11-01, re-checked 2026-11-06)

| | |
|---|---|
| Subject | SyncroNow AI (`syncrona` 1.2.0, GPL-3.0-or-later, public), `main` at `3462922` |
| Date | Measured 2026-11-01 at `781fd19`; GitHub-side state and line references re-checked 2026-11-06 at `3462922` (one docs commit later, the ER-35 kit) |
| Method | Read-only. `git`, `gh api`, `npm audit --omit=dev --json`, the npm downloads API, and one full local `npm run check`. No instance calls, no dependency installs, no code changes. Four read-only deep dives (core and shared libraries; mcp-server and redaction; fluent, mirror and plugins; docs, CI, release and governance) fed the role reports `01`…`04`. |
| Not verified | npm-side provenance attestations, Codecov dashboards, Snyk settings. |

This baseline continues [`reviews/2026-10-29/00-current-state.md`](../2026-10-29/00-current-state.md),
which was measured before the ER-01…ER-19 work landed. It records what changed since, and what the
2026-11-01 analysis measured itself.

## 1. Repository state

| | |
|---|---|
| Version | `1.2.0` on every workspace package (lockstep), tagged `v1.2.0` 2026-10-20, published with provenance |
| `main` | `3462922` — **25 commits ahead of `origin/main` (`cce52b6`), never pushed** |
| Pending changesets | 15 `er-*.md` files for the next minor (`v1.3.0`) |
| Worktrees | none. The ER-35 validation kit, which sat uncommitted in a `_branches/` worktree on 2026-11-01, was committed as `3462922` on 2026-11-06 and the worktree removed |
| Packages | 17 npm workspaces: `syncrona` (core CLI), `@syncrona/mcp-server`, `@syncrona/types`, `@syncrona/credential-store`, `@syncrona/redaction`, `@syncrona/sn-transport`, `@syncrona/jira`, `@syncrona/mirror`, `@syncrona/fluent`, and 8 build plugins |

Since `cce52b6` the 25 commits delivered ER-01…ER-19, ER-24, ER-33, ER-45 and the ER-35 kit (see the roadmap's
release-progress History). None of them has run in GitHub Actions, because `main` was not pushed
and the last CI run on `origin/main` is red (section 4).

## 2. Local gate (`npm run check`, 2026-11-01)

The full gate ran locally in about 10 minutes and finished with **exit 0**.

| Package | Runner | Tests | Coverage (lines / branches) |
|---|---|---|---|
| `syncrona` (core) | jest | 3,362 | 99.2 % / 96.1 % (floors 95/88/95/95) |
| `@syncrona/mcp-server` | `node:test` against `dist/` | 2,350 | 98.7 % / 94.0 % (floors 90 / 80) |
| `@syncrona/mirror` | jest | 1,369 | 100 % on all axes (own floors) |
| `@syncrona/fluent` | jest | 1,591 | — |
| shared (`jira`, `credential-store`, `redaction`, `sn-transport`, `types`) | jest | 559 | — |
| 8 build plugins | jest | 112 | — |
| **Total** | | **≈ 9,340** | |

Lint (`--max-warnings=0`), dependency-cruiser (0 violations), the tool contract, both docs-drift
checkers, `check-status-drift`, `lint:text`, `lint:pages`, `verify:pack`, `bench:guard` and
`scan:secrets` were all green in the same run. The mcp-server suite runs twice inside the gate (test
step and coverage step), so raw log sums double-count it; the table above counts it once.

Two of the documents still carry the 2026-08-25 figures (4,786 or 4,942 tests, 92/79 coverage
floors). The drift is listed in [`04-devops-docs.md`](04-devops-docs.md) §3.

## 3. Dependencies (`npm audit --omit=dev --audit-level=moderate`, 2026-11-06)

| Severity | Count |
|---|---|
| critical | 0 |
| high | 4 (`body-parser`, `follow-redirects`, `undici`, `zod`) |
| moderate | 4 (`@hono/node-server`, `fast-uri`, `ip-address`, `qs`) |
| **total** | **8, every one with a fix available in range** |

The audit step is the first step after `npm ci` in `ci.yml` (`:54`) and in `release.yml` (`:100`),
before build, lint and tests. With 8 production advisories it fails every workflow run before a
single test executes (section 4). Dependabot's production group PR #66 carries the fixes; it is red
for the same reason.

## 4. CI, protection and release state (GitHub, 2026-11-06)

| | |
|---|---|
| Last `ci.yml` run on `origin/main` | `cce52b6`, 2026-10-22, **failure** (audit step); the previous green run was `14f8fdb` on 2026-10-19 |
| Open Dependabot PRs | #57 (actions group), #59 (typescript 7), #60 (fast-check 4), #61 (keyring 2), #62 (dotenv 18), #63 (chalk 6), #64 (dev group), #66 (prod group) — every one red on `check (ubuntu-latest)`, `check (macos-latest)` and `windows`; `secret-scan`, CodeQL and Snyk pass |
| Branch protection on `main` | legacy branch protection, **no rulesets**. Required contexts: `check (ubuntu-latest)`, `check (macos-latest)`, `secret-scan`, `Analyze (javascript-typescript)`. `strict: false`, `enforce_admins: false`, `allow_force_pushes: true`, no required reviews, no linear history, `dco` not required |
| Tag protection | none (`v*` tags unprotected) |
| Discussions | disabled, while `GOVERNANCE.md:28` routes questions there |
| `scripts/apply-repo-protection.sh` (ER-19) | present, never run |
| Release workflow | `release.yml` split into build → publish (leaves first, idempotent, provenance) → tag (ER-19). Still publishes with the long-lived `NPM_TOKEN` (`:144`); OIDC trusted publishing is an owner step. The header comment (`:5-10`) still calls the workflow "OWNER-GATED … dormant" although it published 1.0.0, 1.1.0 and 1.2.0 |
| CodeQL | on push and pull request only; no `schedule:` |
| Dependabot | weekly, three groups (production minor+patch, development minor+patch, github-actions), undici majors ignored; no cooldown, no auto-merge |

## 5. Adoption (internal metrics, not for marketing)

| Metric | 2026-10-29 | 2026-11-06 | v1.3.0 KPI (checkpoint 2026-12-15) |
|---|---|---|---|
| GitHub stars | 3 | 3 | — |
| Forks / open issues | 0 / 0 | 0 / 0 | — |
| `syncrona` downloads, last 30 days | 79 | 90 | 300 / month |
| `@syncrona/mcp-server` downloads, last 30 days | — | 151 | — |
| Interviews / pilots | 0 / 0 | 0 / 0 | 5 / 1 |

## 6. Roadmap state

The release-progress block in [`ROADMAP.md`](../../ROADMAP.md) read **74.8 %** for `v1.3.0` at
`876b62b` (2026-10-31): 115.5 h of 154.5 h earned, 39 h left (26 h workable: ER-20, ER-21, ER-25,
ER-31, ER-32, ER-37; 13 h owner-blocked: ER-28, ER-35, REL). The follow-up items that this
analysis adds (ER-52…ER-59) are in [`05-implementation-plan.md`](05-implementation-plan.md).

## 7. What this baseline changes against 2026-10-29

- The MCP tool count of **63** in `docs/MCP_TOOLS.md` and `scripts/check-tool-contract.js` is
  correct (43 `sync_*`, 17 `sn_*`, 2 `run_*`, 1 `jira_get_issue`). An intermediate count of 43 during
  this analysis was a `sync_`-prefix-only grep and was withdrawn.
- ER-01…ER-19 moved the safety architecture: destructive and exec tools elicit a human decision
  when the client supports elicitation, tool output is redacted and fenced, push reads every record
  back before a PATCH, the update-set guard refuses Default and foreign sets, and the release
  workflow is split and guarded. The remaining gaps in those features are the subject of the role
  reports.
- Nothing of that work has GitHub CI evidence yet (section 4).
