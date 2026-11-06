# DevOps, release, governance and documentation — holistic analysis 2026-11-01

| | |
|---|---|
| Lens | CI health on GitHub, repository protection, release workflow, dependency hygiene, truth of the status documents |
| Date | 2026-11-01; GitHub state re-checked 2026-11-06 at `3462922` (local) / `cce52b6` (`origin/main`) |
| Scope | `.github/`, `scripts/`, `SECURITY.md`, `CONTRIBUTING.md`, `GOVERNANCE.md`, `docs/PRODUCT_STATE.md`, `docs/ARCHITECTURE.md`, `packages/mcp-server/README.md`, `ROADMAP.md` |
| Method | `gh api` for runs, checks, protection and rulesets; `npm audit --omit=dev --json`; read of the workflows and the status docs; `grep` for every literal count the docs carry. |
| Not verified | npm-side trusted-publishing settings; Codecov project settings; Snyk configuration. |

## 1. Score: 6.5 / 10

The release engineering work of ER-09, ER-11, ER-19 and ER-33 is real: the release workflow is
split into build → publish → tag with lockstep and branch guards, there is a DCO check, a Pages
allowlist and a protection script. But none of it has run on GitHub, because `main` has not been
pushed for 25 commits and the last run on `origin/main` is red. The red is self-inflicted: the
audit step comes first and fails on in-range advisories, and the Dependabot PR that fixes them fails
on the same step. Meanwhile the status documents still carry numbers from August.

## 2. Strengths

- **Release workflow (ER-19)**: build → publish leaves-first (idempotent, skips already-published
  versions) → tag; `release-guard.mjs` checks branch, tag and lockstep version; provenance enabled;
  `timeout-minutes` on both jobs (`release.yml:63, :115`).
- **Supply chain**: SHA-pinned actions, least-privilege `permissions`, full-history secret scan,
  Snyk and CodeQL on pull requests, a DCO check (ER-11), `verify:pack` on the tarball contents.
- **Repository hygiene gates**: docs-drift checkers for README and CLAUDE.md, `check-status-drift`
  for the version markers, `lint:text` against invisible and bidi characters, `lint:pages` for the
  Pages allowlist (ER-33).
- **Protection script** (`scripts/apply-repo-protection.sh`, ER-19) encodes the intended rulesets.
- **Dependabot** grouped into mergeable weekly PRs, with a documented reason for the one ignore.

## 3. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| OPS-01 | HIGH | CONFIRMED | CI audit deadlock: the `npm audit` step runs before build and tests and fails on 8 in-range advisories; the Dependabot PR that fixes them fails on the same step | `ci.yml:54-55` (first step after `npm ci`, `--audit-level=moderate`), `:91-92` (`--audit-level=high`, dev + prod); last run on `origin/main` (`cce52b6`, 2026-10-22) failed; PR #66 red on all three `check` legs | No GitHub evidence for any of the 25 unpushed commits; every Dependabot PR is red; `REL` (tag and publish) cannot start because the required contexts cannot pass. The release workflow has the same step at `release.yml:100` |
| OPS-02 | HIGH | CONFIRMED | `main` carries 25 unpushed commits (ER-01…ER-19, ER-24, ER-33, ER-45, the ER-35 kit) | `git rev-list origin/main..main` = 25; `origin/main` = `cce52b6` | The published repository shows the pre-review state; contributors, Dependabot rebases and CodeQL all work against stale code. Pushing is the owner's call (push only on request), but the plan has to name it |
| OPS-03 | HIGH | CONFIRMED | Repository protection is legacy and permissive; the ER-19 script was never run | `gh api .../branches/main/protection`: `strict: false`, `enforce_admins: false`, `allow_force_pushes: true`, no required reviews, `dco` not required; `gh api .../rulesets` = `[]`; no tag protection | A force-push to `main` or a retag of `v1.2.0` is possible for the admin account; `GOVERNANCE.md:45` ("`main` is protected: PRs require the CI checks to pass") is true only for the four listed contexts and false for admins |
| OPS-04 | MEDIUM | CONFIRMED | Discussions are disabled while governance routes questions there | `gh api repos/...` `has_discussions: false`; `GOVERNANCE.md:28`; `docs/ai/owner-actions-2026-10-30.md` lists "enable Discussions" (D11) unchecked | A user following the docs finds no Discussions tab |
| OPS-05 | MEDIUM | CONFIRMED | `ci.yml` has no `timeout-minutes` on any job | `grep timeout-minutes .github/workflows/*.yml` hits only `mutation.yml` and `release.yml` | A hung jest worker or a stuck keychain prompt on the macOS leg burns the 6-hour default and blocks the queue |
| OPS-06 | LOW | CONFIRMED | mcp-server coverage not uploaded to Codecov | `ci.yml` flags: core, jira, credential-store, sn-transport, redaction, mirror, fluent | See MCP-07 |
| OPS-07 | LOW | CONFIRMED | CodeQL has no `schedule:` | `codeql.yml:13-17` push/PR only; comment at `:11` says "Re-add a `schedule:` trigger" | New CodeQL queries do not re-scan `main` between pushes; already in ER-41 |
| OPS-08 | LOW | CONFIRMED | Dependabot has no cooldown and no auto-merge | `.github/dependabot.yml` has `groups` and `ignore` only | Already ER-21; listed for completeness |
| OPS-09 | LOW | CONFIRMED | No `CODEOWNERS`, no pull-request template | `.github/` holds `FUNDING.yml`, `ISSUE_TEMPLATE/`, `dependabot.yml`, `workflows/` | Already ER-36 |
| OPS-10 | HIGH | CONFIRMED | Status documents carry stale literal numbers and pre-ER statements; the drift gate checks only the version markers | see §4 OPS-10 for the full list; `packages/mcp-server/scripts/check-status-drift.js` compares `**Current version:**` markers, SECURITY policy and the root version only | Tests "4786" (actual ≈ 9,340), coverage floors "92/79" (actual 95/88 and 90/80), "0 vulnerabilities, 2026-08-25" (actual 8), "owner-gated … dormant" release workflow (published three versions), `allowedScopes` promise stronger than the code (MCP-01). A reader cannot trust a number in the docs; the v1.3.0 exit criterion "the status docs pass a drift gate" is met only for the version string |
| OPS-11 | LOW | RESOLVED | The ER-35 validation kit sat uncommitted in a `_branches/` worktree on 2026-11-01 | committed as `3462922` on 2026-11-06 (`.github/ISSUE_TEMPLATE/brownfield_success_story.md`, `scripts/funnel-snapshot.mjs`, its test, docs updates); worktree removed | Closed before this report was written; kept for the record. ER-35 stays `blocked-owner` for the interviews and the pilot |

## 4. Detailed findings

### OPS-01 — the audit deadlock

The order inside the `check` job is `npm ci` → audit (prod, moderate) → … → audit (dev + prod,
high) → low report → build → lint → tests. Any in-range advisory fails the job before a test runs.
Today there are eight (`body-parser`, `follow-redirects`, `undici`, `zod` high; `@hono/node-server`,
`fast-uri`, `ip-address`, `qs` moderate), all with fixes inside the current semver ranges. PR #66
(the production group) would fix most of them, but it is tested by the same job, which fails on the
advisories still present at the time the rebased lockfile is audited, or on the dev-side advisories
the group does not touch.

**Fix (ER-52):**

1. Refresh the root lockfile locally (`npm update` within ranges, or `npm audit fix` without
   `--force`), run the gate, commit as its own change.
2. Move both audit steps after build and tests, so an advisory is a red step with full test
   evidence beside it rather than a wall. Keep them required; a job is still red when the audit is.
3. Mirror the order in `release.yml` (audit after build, before publish).
4. Push of `main` is the owner's call. Once pushed, the first green run on `main` is the evidence
   `REL` needs.

### OPS-03 — protection

Run `scripts/apply-repo-protection.sh` (rulesets: required contexts incl. `dco`, `strict` status
checks, admins included, no force-push, linear history optional; tag ruleset for `v*`). Requires
the owner's token with admin rights; 0.5 h of engineering time to run and verify. ER-53.

### OPS-04 — Discussions

Either enable Discussions (one click, then the welcome post the D11 action list already drafts) or
change `GOVERNANCE.md:28` to route questions to Issues with the `question` label. The plan keeps the
docs as they are and asks the owner to enable it, because the D11 kit assumes the channel exists.
ER-53.

### OPS-10 — stale statements, complete list

| Document | Lines | Says | Reality (2026-11-06) |
|---|---|---|---|
| `SECURITY.md` | 262-264 | "**0 vulnerabilities**, 2026-08-25" (three rows) | 8 production advisories; the table should not carry a dated count at all |
| `SECURITY.md` | 222-223 | "`allowedScopes` refuses a write to a scope outside the list" | only when the call has a string `scope` argument (MCP-01); true after ER-55 |
| `CONTRIBUTING.md` | 25 | "4786 tests: core jest (1238) + mcp node:test (1696) + mirror jest (1290) + shared (479) + plugins (83)" | core 3,362; mcp 2,350; mirror 1,369; fluent 1,591 (missing); shared 559; plugins 112 |
| `CONTRIBUTING.md` | 225-226 | "owner-gated publish" | release workflow has published 1.0.0, 1.1.0, 1.2.0 |
| `CONTRIBUTING.md` | 229 | "statements 92 / branches 79 / functions 89 / lines 92" | core 95/88/95/95; mcp 90 lines / 80 branches; mirror 100 |
| `CONTRIBUTING.md` | 303-307 | "should stay at 0 vulnerabilities" | describes an aspiration as a state; restate as the gate rule |
| `GOVERNANCE.md` | 28 | "Discussions (questions)" | Discussions disabled (OPS-04) |
| `GOVERNANCE.md` | 45 | "`main` is protected: PRs require the CI checks to pass" | four contexts, not admins, force-push allowed (OPS-03) |
| `GOVERNANCE.md` | 59 | "Releases … are **owner-gated**" | the gate is the workflow's branch/tag/version guard, not dormancy |
| `docs/PRODUCT_STATE.md` | 16-18 | "4942 passing", "97.85 % lines / 88.51 %", "0 vulnerabilities" | ≈ 9,340; 99.2 / 96.1 (core); 8 advisories |
| `docs/ARCHITECTURE.md` | 126-150 | push diagram: plan → push → manifest | missing guard preflight, update-set check, prune, baselines (CORE-09) |
| `packages/mcp-server/README.md` | 236-241, 286-298 | `confirmDestructive`-only model; "deny-list … can be bypassed by interpreters"; approval metadata "not verified" | three-class model with elicitation (ER-01/ER-02) (MCP-06) |
| `.github/workflows/release.yml` | 5-10 | "OWNER-GATED: this workflow stays dormant until the owner decisions land" | ran three releases; header should describe the guards |

**Fix (ER-56):**

1. Extend `check-status-drift.js` so that the documents in the table above may not contain a literal
   test count, coverage percentage or advisory count unless it is sourced: either from a generated
   `docs/_generated/status.json` the gate writes (counts and coverage from the gate's own output),
   or replaced by a sentence that names the gate command instead of its last result.
2. Fix every row in the table.
3. Redraw the push diagram; rewrite the release.yml header; rewrite the two README sections.

### OPS-11 — ER-35 kit

Resolved on 2026-11-06 (`3462922`) before this report was finished. No action remains on the
engineering side; the interviews and the pilot are the owner's.

## 5. Recommendations

| # | Recommendation | Item | Est h |
|---|---|---|---|
| R-01 | Lockfile refresh for the 8 advisories; audit steps after build/tests in `ci.yml` and `release.yml` (OPS-01) | ER-52 | 2 |
| R-02 | Push `main` (owner) and confirm the first green run (OPS-02) | REL prerequisite | — |
| R-03 | Run the protection script; decide Discussions (OPS-03, OPS-04) | ER-53 | 0.5 |
| R-04 | `timeout-minutes` on every `ci.yml` job; stage the job so audit/lint/typecheck fail fast after build; mcp-server Codecov flag (OPS-05, OPS-06) | ER-57 | 3 |
| R-05 | Drift gate for literal numbers; fix the thirteen stale passages (OPS-10) | ER-56 | 4 |
| R-06 | CodeQL schedule (OPS-07) | ER-41 (note) | — |
| R-07 | Dependabot cooldown and auto-merge (OPS-08) | ER-21 (note) | — |
| R-08 | CODEOWNERS and PR template (OPS-09) | ER-36 (note) | — |
| R-09 | README diet: move reference material to `docs/`, keep the README to install, first push and links | ER-59 | 3 |

## 6. Open questions for the owner

- Push `main` now (25 commits), or after ER-52 lands locally so the first run on `origin/main` is
  green? The plan recommends after ER-52, which is 2 h of work.
- Should `dco` become a required context? The DCO check exists (ER-11) but is not in the required
  set; the protection script can add it.
- Enable Discussions or re-route questions to Issues?
