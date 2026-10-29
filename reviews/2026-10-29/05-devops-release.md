# 05 — DevOps / Release and Supply-chain Review

| | |
|---|---|
| Role | Senior DevOps / Release and Supply-chain Engineer |
| Date | 2026-10-29 |
| Scope | `main` = `cce52b6`. Covers `.github/` (4 workflows, Dependabot, issue templates), `.changeset/`, the root and 17 package manifests, release docs, `CHANGELOG.md` and per-package changelogs, tags and refs, tarball contents, repo hygiene, and the Pages deployment. |
| Method | Read-only. Started from the baseline `reviews/2026-10-29/00-current-state.md`. Files were read and grepped. Commands used: `git for-each-ref refs/tags`, `git show-ref`, `npm pack --dry-run --json --ignore-scripts --workspaces` (local `dist/`, no build, no network), and `npm ls --omit=dev` (local lockfile). |
| Not verified (needs network or GitHub settings) | Branch protection and rulesets, required checks, the state of the Actions runs (Windows job, Dependabot PR checks), whether 1.0.0–1.2.0 really carry npm provenance attestations, npm 2FA and token settings, GitHub Releases, and Pages/Codecov status. Every claim about these is marked **[not verified]**. |

---

## 2. Executive summary

The CI side is well above average for a single-maintainer project:
- Actions are SHA-pinned and the token runs with least privilege.
- The tarball gate inspects contents and runs a pack-install smoke test.
- Production and dev dependencies are audited at separate thresholds.
- Secret scanning covers the full history.
- Release has a dry-run rehearsal and a git identity fix, so changeset tags are actually created.

The 1.2.0 release shows the pipeline works. The owner pushed `v1.2.0` at 21:29Z. The bot tagged all 17 packages at 21:37:31Z (`git for-each-ref refs/tags`). The npm-side publish time is **[not verified]**.

The weak spot is the **release path itself**:
- It publishes 17 packages from **one job** that also runs `npm ci` and the whole test suite.
- That job holds a `contents: write` token and a long-lived `NPM_TOKEN`.
- It has no concurrency guard, no check on which ref is being published, no protected environment and no timeout.
- If a publish fails half-way, a published `syncrona@X` can depend on `@syncrona/*@^X` packages that do not exist yet.

**Runtime support is the second risk.**
- CI tests only the floating latest Node 22.
- `engines` (`>=22`) also accepts Node 24 and 26.
- The MCP server passes an **undici 6** dispatcher to Node's global `fetch`. The project's own Dependabot comment documents that this breaks across undici majors. Node 24 bundles undici 7, so mutual-TLS, custom-CA and proxy requests are likely broken on Node 24 **[inference, untested]**.
- Node 22 reaches end of life on 2027-04-30, six months from now.

The third area is history and record-keeping:
- The squashed history leaves the CHANGELOG compare links broken (no `v1.0.0`/`v1.1.0` tags).
- Per-package changelogs contain malformed `- - ` bullets.
- Eight Dependabot PRs are waiting.
- The release runbook still tells a human to `npm run release` from a laptop.

**Verdict: 6.5 / 10.** The CI hygiene is solid. Release safety and runtime coverage are not yet at the bar for "17 lockstep packages that run with users' ServiceNow credentials".

---

## 3. Strengths

1. **Pinned and least-privilege workflows.** Every action is pinned to a SHA with a version comment (e.g. `ci.yml:32`, `release.yml:37`). Default permissions are `contents: read` (`ci.yml:18-19`, `codeql.yml:26-27`). Dependabot keeps the pins current (`dependabot.yml:50-58`).
2. **Two dependency audit gates with written reasoning.** Production is checked at `moderate` and the full tree at `high`, with a non-blocking low-severity report (`ci.yml:54-101`). The release workflow repeats the production audit (`release.yml:64-65`).
3. **Tarball checks.**
   - `scripts/verify-pack-contents.mjs` checks LICENSE, `main` and `bin` presence, and blocks forbidden files.
   - It also smoke-runs each bin using only its declared dependency closure (`:1-25`).
   - The CI pack-install smoke installs from local tarballs and asserts no `@syncrona/*` package came from the registry (`ci.yml:201-251`).
4. **Gate parity and its own guard.** `test/ciCheckChain.test.js` fails if a link of `npm run check` has no CI step (`ci.yml:142-143`, `:160-162`).
5. **Release rehearsal.** `workflow_dispatch` defaults to `dry_run: true`, which runs `npm publish --dry-run --workspaces` (`release.yml:18-24`, `:94-96`). The git identity for annotated tags is set explicitly (`release.yml:67-76`); tags `*@1.2.0` exist, authored by `github-actions[bot]`.
6. **Lockstep versioning is configured and documented.** `.changeset/config.json` has `fixed: [["syncrona","@syncrona/*"]]` with `access: public`. `docs/VERSIONING.md` explains the REV-138 glob pitfall.
7. **Small, clean packages.** All 17 tarballs total **1.50 MB packed / 5.46 MB unpacked**. Every package uses `files: ["dist"]` and none ships tests or sources (pack dry-run). The production dependency closure is about 112 paths for `syncrona` and about 110 for `@syncrona/mcp-server` (`npm ls --omit=dev`).
8. **Line endings are part of the contract.** `.gitattributes` sets `* text=auto eol=lf` and explains why.
9. **Pages deploys are serialized** (`pages.yml:39-41`) and limited to `docs/**` paths.

---

## 4. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| OPS-01 | High | The release workflow has no concurrency guard, ref guard, protected environment or timeout. | `release.yml` has no `concurrency:`, `environment:` or `timeout-minutes:` (grep shows 0). Triggers at `:18-27` accept any `v*` tag on any commit and a dispatch from any branch with `dry_run=false`. | Double publish races. A publish from an unreviewed branch or tag. A hung job can run up to 6 h. |
| OPS-02 | High | Build, test and publish run in one job that holds the publish credentials. The checkout keeps a write-scoped token on disk. | Permissions at `release.yml:29-31` (`contents: write`, `id-token: write`) apply to the whole job. `npm ci` (`:46`) and `npm run check` (`:49`) run all dependency lifecycle and test code in that job. Checkout at `:37` has no `persist-credentials: false`. `NPM_TOKEN` is injected at `:86`. | A compromised dev dependency can push to the repo or alter `dist/` before `changeset publish` re-packs it. This is not SLSA-style isolation of build from publish. |
| OPS-03 | High | Publishing uses a long-lived `NPM_TOKEN` instead of npm OIDC trusted publishing. | `release.yml:84-87`. The header comment (`:5-10`) still describes the pre-launch "dormant" setup. | A stealable, long-lived token can publish all 17 packages. Provenance only says *where* the package was built; it does not stop a token-based publish from somewhere else. |
| OPS-04 | High (inference) | Node 24+ is accepted but never tested. The undici 6 dispatcher passed to global `fetch` is known to break across undici majors. | `engines` is `>=22` / `>=22.12` (`packages/*/package.json`, `docs/VERSIONING.md:94-96`). CI uses only `.nvmrc` = `22` (`ci.yml:36`). Global `fetch` plus an undici `Agent`/`EnvHttpProxyAgent` is used at `servicenowCore.ts:42-60` and `:547/:1116/:1315`. `dependabot.yml:24-32` says a different undici major breaks this fetch ("every mutual-TLS request fails"). | Node 24 has been Active LTS for a year. On Node 24, users of mTLS, custom-CA or proxy in the MCP server likely get "fetch failed". The supported floor (22.12.0) is also never tested. |
| OPS-05 | Medium | A partial publish is not safe for consumers, and there is no recovery runbook. | `changeset publish` publishes all unpublished packages concurrently, not leaves-first **[inference from changesets behaviour]**. Internal ranges are `^1.2.0` (`packages/core/package.json` deps). `release-governance.md` has no recovery section. | If, say, `syncrona@1.3.0` lands but `@syncrona/mirror@1.3.0` fails, `npm i -g syncrona` fails with ETARGET until someone re-runs. Re-running is safe only because changesets skips versions that already exist, and the whole `npm run check` repeats. |
| OPS-06 | Medium | The runbook says to publish locally, which conflicts with the CI release. | `packages/mcp-server/docs/release-governance.md:26` says "Publish with `npm run release`". Root `package.json` `release` = `npm run build && changeset publish`. | A laptop publish has no provenance and no CI gate, and needs a personal npm token. Two release paths will drift. |
| OPS-07 | Medium | The runtime matrix is narrow: Node 22 only, Windows not required, no WSL, and Node 22 reaches EOL on 2027-04-30. | `ci.yml:29` (ubuntu, macos), `:358-360` (`continue-on-error: true`). `packaging/windows/install.ps1` is not exercised by any workflow (grep). `VERSIONING.md` says "floor moves only in a major". | Windows users are unprotected even though there is a Windows installer. Dropping Node 22 forces a 2.0 inside about six months, and nothing plans for it. |
| OPS-08 | Medium | Eight Dependabot PRs are unmerged, including the production minor/patch group. | `git show-ref`: 8 `origin/dependabot/*` branches (typescript 7.0.2, chalk 6.0.1, dotenv 18.0.8, `@napi-rs/keyring` 2.1.1, fast-check 4.10.2, prod/dev minor-patch, actions). | Production fixes don't reach users. TypeScript 7 is a large migration that gets harder as it waits. |
| OPS-09 | Medium | Release history integrity: compare links are broken, there are no `v1.0.0`/`v1.1.0` tags, legacy-upstream entries remain, and per-package changelogs have malformed bullets. | `CHANGELOG.md:1629-1641`. `git tag` shows only `v1.2.0` plus `*@1.2.0`. Malformed `- - ` bullet counts: core 16, fluent 38, mcp-server 6, types 3, plugins 1 each. | Users and auditors can't diff releases. The changelogs that ship in each tarball and on npm render badly. |
| OPS-10 | Medium | Releases have no SBOM, no GitHub Release object and no artifact attestation. | No `sbom`/`cyclonedx` anywhere in `.github`, `scripts` or `package.json` (grep). `release.yml` creates no GitHub Release. | Enterprise consumers who ask for an SBOM get nothing. Release notes live only in `CHANGELOG.md`. |
| OPS-11 | Medium | CI does redundant work: the TypeScript tree is built about 3 times per OS, and macOS repeats the platform-independent gates. | `npm run build` (`ci.yml:108`), then `quality:all` → `quality:core` = core `prepack` again (root `package.json`), then `verify:pack` → `npm pack --dry-run --workspaces`, which re-runs every `prepack` (`verify-pack-contents.mjs:10,76`). The macOS leg also runs 3 audits, lint, coverage, bench and pack. Release repeats all of it and then `changeset publish` packs (prepack) a 4th time. | Slower PR feedback and wasted runner minutes. If the repo becomes private, macOS minutes cost 10x. |
| OPS-12 | Low | The in-gate secret scan always reports SKIPPED on CI. The release workflow has no secret scan at all. | `ci.yml:183-191`, `scripts/scan-secrets.mjs:61`. `release.yml` relies on `npm run check`, where the scan skips. | A visible "skipped" gate trains people to ignore it. A tag on a commit `ci.yml` never scanned (e.g. pushed directly) is published unscanned. |
| OPS-13 | Low | There is no CODEOWNERS, no PR template and no changeset-presence check. | `git ls-files` has no `CODEOWNERS`, no `pull_request_template`, and no `changeset status` call in workflows. | Release-relevant changes (workflows, `files:`, versions) need no designated review. A PR can merge without a changeset, so the change is missing from the next release notes. |
| OPS-14 | Low | CodeQL has no schedule, workflow files are not linted, and there is no actions-security linter. | `codeql.yml:13-17` (push/PR only; the comment at `:11-12` says to re-add `schedule:` once public). There is no actionlint or zizmor. | New CodeQL queries don't re-scan a quiet `main`. Injection or permission mistakes in workflows are caught only by review. |
| OPS-15 | Low | Package metadata gaps: no `exports` maps, engines differ (core `>=22.12.0`, others `>=22.0.0`), and mcp-server ships 61 `.map` files without sources. | Package metadata dump. `packages/core/package.json:15-17`. `packages/mcp-server/tsconfig.json:8` `sourceMap: true`. Pack shows `maps=61` for mcp-server. | Deep imports become implicit public API, so adding `exports` later is a breaking change. The maps add weight but resolve to nothing. |
| OPS-16 | Low | Pages publishes the entire `docs/` tree, including business and planning documents. | `pages.yml:49-52` (`path: docs`). `docs/` contains `BUSINESS_ANALYSIS.md`, `GO_TO_MARKET.md` and `VALIDATION_INTERVIEWS.md`. | Internal strategy is served from the product site. It is already public in the repo, but the site carries brand weight. |
| OPS-17 | Low | Version labels and repo hygiene. | Root `package.json` version is `0.9.0` (documented as intentional in `VERSIONING.md` "root package.json … stays behind"). The coverage label says 92/79/89/92 vs the real 95/88/95/95 (`ci.yml:125`, root `test:coverage:core`). `.nvmrc` floats to `22`, so release builds are not reproducible to the patch level. Local: 342 MB git-ignored `reports/`, 3.7 MB `packages/core/reports`, and `stash@{0}` "site-wip-before-rename". | Misleading signals. Disk weight in the local working tree (ignored, so no commit risk). |
| OPS-18 | Info | Codecov upload failures don't fail CI. | `ci.yml:268-343` (7 uploads, `fail_ci_if_error: false`). | Acceptable: the jest thresholds are the real gate. Seven near-identical steps could be one matrix or loop. |

---

## 5. Detailed findings

### OPS-01 — Release workflow guards
`release.yml` fires on any `v*` tag push or on a manual dispatch with `dry_run` unticked. Nothing checks that:
- the tag commit is reachable from `origin/main`;
- the tag name matches `packages/core/package.json` `version`;
- the dispatch ref is `refs/heads/main`.

There is no `concurrency:` block. A tag push plus a dispatch, or two quick tags, run `changeset publish` in parallel. The registry rejects the second publish of each version, but the loser's run fails half-way and both push tags.

There is no `environment:`, so there is no required-reviewer pause and no environment-scoped secret. The token is a repository secret that every workflow on a push event can read.

There is no `timeout-minutes`, so the default is 360 min.

**Fix:**
- Add `concurrency: { group: release, cancel-in-progress: false }`.
- Add a first step that asserts `git merge-base --is-ancestor $GITHUB_SHA origin/main` and that the tag equals the version.
- Add `environment: npm-publish`, with the owner as required reviewer.
- Set `timeout-minutes: 45`.

### OPS-02 / OPS-03 — Separate build from publish; move to trusted publishing
Today a single job runs everything:
1. `npm ci`, which runs the install scripts of the whole dev tree (961 lockfile entries).
2. The full test suite.
3. `changeset publish`, which runs `prepack` (tsc) again and uploads.

All of this happens with `contents: write` in the persisted checkout credentials.

Target design:
- **build job** (`contents: read`, no secrets): `npm ci` → `npm run check` → `npm pack` every workspace → upload the tarballs plus a `SHA256SUMS` file as an artifact.
- **publish job** (`environment: npm-publish`, `id-token: write`, no checkout of untrusted code): download the artifact, verify the checksums, then for each tarball in dependency order run `npm publish <tgz> --provenance --access public`, skipping any version already on the registry.
- **tag job** (`contents: write`): create the `v*` and `*@X` tags and a GitHub Release.

Trusted publishing then replaces `NPM_TOKEN`:
- Configure a trusted publisher (repo, `release.yml`, environment) on each of the 17 npm package settings pages.
- Set "require 2FA and disallow tokens".
- Revoke the token.

Trusted publishing needs npm CLI ≥ 11.5.1. Node 22 bundles npm 10, so add an `npm i -g npm@^11` step, or run the publish job on Node 24 **[verify the current npm minimum at migration time]**.

### OPS-04 — Node 24 and the undici dispatcher
`servicenowCore.ts` imports `Agent` and `EnvHttpProxyAgent` from the `undici` dependency (pinned to major 6 by `dependabot.yml:30-32`). It passes them as `dispatcher` to **Node's global `fetch`**, which is Node's *bundled* undici:
- Node 22 bundles 6.x, so the majors match today.
- Node 24 bundles 7.x.
- The Dependabot comment records that an undici-8 dispatcher on Node 22 made every mTLS request fail.

The symmetric case, a 6.x dispatcher on Node 24's 7.x fetch, is the same class of mismatch **[inference — not tested; no Node 24 CI leg exists]**.

**Fix:** call `undici.fetch` (the dependency's own) whenever a dispatcher is attached. That removes the coupling to Node's bundled copy. Then add Node 24 (required) and Node 26 (non-required) legs on ubuntu, plus a `22.12.0` floor leg.

### OPS-05 — Partial-publish semantics
With a fixed group and `^X` internal ranges, the consumer-visible unit is "all 17 at version X". `changeset publish` provides no ordering or atomicity guarantee **[inference]**.

**Fix:**
- Publish leaves-first: `types`, `redaction`, `sn-transport`, `credential-store`, `jira`, `mirror`, `fluent`, the plugins, `mcp-server`, and finally `syncrona`. The entry point then becomes visible only after its whole dependency closure exists.
- Make the loop idempotent: skip a package when `npm view <name>@<v> version` already returns that version.
- Write a recovery runbook covering three cases: re-run the publish job only, `npm deprecate` for a broken version, and never `unpublish` after 72 h.
- Use dist-tags explicitly: `latest` for main, and `next` from changesets pre-mode for betas, or a `1.x` maintenance branch after 2.0.

### OPS-06 — Two release paths
`release-governance.md:26` says "Publish with `npm run release`". That would publish from a developer machine, without provenance and with a personal token, while the real 1.2.0 was published by `release.yml`.

**Fix:** rewrite the procedure as "version PR → merge → push `vX.Y.Z` tag → approve the environment". Make the root `release` script refuse to run unless `CI=true` and `GITHUB_WORKFLOW=Release`.

### OPS-07 — Matrix and EOL
- Node 22's EOL in April 2027 plus the "floor moves only in a major" policy means a **2.0 is needed before 2027-04-30**. Plan it now, together with `exports` maps (OPS-15), the undici major, and Node ≥ 24.
- The Windows job's actual pass/fail state is **[not verified]**.
- **Fix:** add the Windows checks on a schedule first, fix the failures, then require them. Add an `install.ps1` smoke test on `windows-latest`. WSL is effectively covered by the ubuntu leg; say so in `COMPATIBILITY.md`.

### OPS-08 — Dependency flow
**Fix:**
- Merge the two minor/patch groups and the actions group now.
- Enable auto-merge for those groups when the required checks pass (owner setting).
- Handle the majors one at a time: chalk 6 and dotenv 18 are likely small; `@napi-rs/keyring` 2 needs a check that the native prebuilds cover Windows, macOS and Linux on arm64 and x64; TypeScript 7 is a toolchain migration of its own (Go-based `tsc`, and the declaration output may differ).
- Add `cooldown` (Dependabot `cooldown.default-days: 3`) to blunt freshly published malicious versions.

### OPS-09 — History and changelogs
Tags for 1.0.0 and 1.1.0 cannot be recreated faithfully, because their commits are not ancestors of `main`.

**Fix:**
- Point the `[1.0.0]`/`[1.1.0]` link refs at the npm version pages (`https://www.npmjs.com/package/syncrona/v/1.1.0`).
- Add `[1.2.0]: …/releases/tag/v1.2.0` and `[Unreleased]: …/compare/v1.2.0...HEAD`.
- Delete the 2020 legacy-upstream sections and contributor handles (`:1577-1641`, which also touches the open IP sign-off).
- Add a changelog lint for dead link refs and for `- - ` bullets. The cause is changeset files whose body starts with `- `.

### OPS-10 — SBOM and attestations
**Fix:** in the publish job, run `npm sbom --sbom-format cyclonedx --workspace <pkg>`. Attach the SBOMs, the tarballs and `SHA256SUMS` to a GitHub Release created from the `CHANGELOG.md` section. Add `actions/attest-build-provenance` over the tarballs. npm provenance already covers the registry side once OIDC is in place.

### OPS-11 — CI cost
**Fix:**
- Build once. Use `--ignore-scripts` on the `verify:pack` dry-run when `dist/` is fresh, and drop `quality:core` from CI, since it equals `build`.
- Trim the macOS leg to `npm ci` → build → tests.
- Add `timeout-minutes` to every job.
- Cache Jest's cache directory.

Expected effect: several minutes saved per OS per run **[inference: no timing data was read]**.

---

## 6. Recommendations

| ID | Recommendation | Priority | Effort (Opus-5.5 h) | Depends on | Owner-blocked? |
|---|---|---|---|---|---|
| R-01 | Release guards: `concurrency: release`, tag-on-main and tag==version assertion, dispatch only from `main`, `timeout-minutes`, `environment: npm-publish` with required reviewer (OPS-01). | P0 | 2 | — | Partly: create the environment and reviewer in repo settings |
| R-02 | Split release into build (read-only, packs tarballs and checksums) → publish (OIDC, idempotent, leaves-first loop) → tag/Release jobs; `persist-credentials: false` (OPS-02, OPS-05). | P1 | 4 | R-01 | No |
| R-03 | npm trusted publishing for all 17 packages; npm ≥ 11.5.1 in the publish job; remove `NODE_AUTH_TOKEN`; revoke `NPM_TOKEN`; set "disallow tokens" (OPS-03). | P1 | 1.5 | R-02 | **Yes**: npmjs.com settings for each package |
| R-04 | Release runbook rewrite: tag-driven flow, partial-publish recovery, deprecate-not-unpublish, dist-tag policy; make the root `release` script CI-only (OPS-05, OPS-06). | P1 | 1.5 | R-02 | No |
| R-05 | Use `undici.fetch` for dispatcher requests; add Node 24 (required), Node 26 (non-required) and `22.12.0` floor legs (OPS-04). | P1 | 4 | — | No |
| R-06 | Land the 3 group PRs (prod, dev, actions); add Dependabot `cooldown`; enable auto-merge for minor/patch groups (OPS-08). | P1 | 2 | — | Partly: the auto-merge setting |
| R-07 | Majors: chalk 6, dotenv 18, keyring 2 (verify prebuilds), fast-check 4, then TypeScript 7 (OPS-08). | P2 | 6 | R-06 | No |
| R-08 | Fix changelog link refs, remove the legacy sections, repair `- - ` bullets, add a changelog lint to `check` (OPS-09). | P1 | 2.5 | — | Partly: the legacy removal touches the open IP sign-off |
| R-09 | CycloneDX SBOM per package, GitHub Release with notes, tarballs, checksums and build-provenance attestation (OPS-10). | P2 | 2.5 | R-02 | No |
| R-10 | CI cost: single build, `--ignore-scripts` pack check, drop the duplicate `quality:core`, trim the macOS leg, job timeouts, Jest cache (OPS-11). | P2 | 3 | — | No |
| R-11 | Windows: get the job green, add an `install.ps1` smoke test, then make it required; document WSL coverage (OPS-07). | P2 | 6 | R-10 | Partly: required-check setting |
| R-12 | Install pinned gitleaks in the check job, or drop the in-CI parity step; add a secret scan to the release build job; enable push protection (OPS-12). | P2 | 1 | R-02 | Partly: push protection setting |
| R-13 | CODEOWNERS (workflows, `package.json`s, `.changeset`, scripts), PR template, CI `changeset status --since=origin/main` check (OPS-13). | P2 | 1.5 | — | No |
| R-14 | Rulesets: required checks (check ubuntu/macos, secret-scan, CodeQL, Node 24), protected `v*` and `*@*` tags, no force-push on `main`; ship a script for the owner to apply (OPS-01, OPS-13). | P1 | 0.5 | R-05 | **Yes**: GitHub admin |
| R-15 | CodeQL weekly `schedule:` plus `actions` language; actionlint and zizmor job (OPS-14). | P2 | 1 | — | No |
| R-16 | 2.0 plan: `exports` maps, a uniform engines floor (Node ≥ 24 at 2.0), undici major, drop or complete mcp-server source maps, publint and attw in `verify:pack` (OPS-07, OPS-15). | P3 | 2 | R-05 | Owner decision on the 2.0 timing |
| R-17 | Curated Pages artifact (site plus public docs only; exclude business and planning docs) (OPS-16). | P3 | 1 | — | No |
| R-18 | Hygiene: fix the coverage labels; pin `.nvmrc` to an exact 22.x.y (Renovate or manual bumps); remove the local 342 MB reports and the stale stash (OPS-17). | P3 | 1 | — | Local cleanup needs owner OK |

**Total: 43.5 Opus-5.5 hours.** The P0+P1 subset (R-01–R-06, R-08, R-14) is 18 h.

---

## 7. Target pipeline (short)

```
PR ──► ci.yml
       ├─ check (ubuntu, Node 22.12 floor | 22 latest | 24)  required
       ├─ check-macos (build + test only)                     required
       ├─ windows (build + test + install.ps1 smoke)          required once green
       ├─ node-26 canary                                      non-required
       ├─ secret-scan (gitleaks, full history)                required
       ├─ codeql + actionlint/zizmor                          required
       └─ changeset-status                                    required
main ──► changesets "Version Packages" PR (human merges)
tag vX.Y.Z (protected, on main, == version) ──► release.yml  [concurrency: release]
       ├─ build    contents:read, no secrets: npm ci → check → npm pack ×17 → SHA256SUMS → artifact
       ├─ publish  environment npm-publish (owner approval), id-token:write, OIDC
       │           verify sums → leaves-first, skip-if-exists npm publish --provenance
       └─ release  contents:write: per-package tags, GitHub Release (notes, SBOMs, tarballs, attestation)
       └─ homebrew (unchanged, gated)
```

---

## 8. Open questions for the owner

1. **Branch protection:** which checks are required on `main` today, and are tags protected? **[not verified]**
2. Did the 1.0.0–1.2.0 publishes really get npm provenance? Run `npm view syncrona@1.2.0 --json | jq .dist.attestations`. Was 1.0.0 published locally?
3. Are you willing to configure trusted publishing for 17 packages on npmjs.com, and to switch the packages to "disallow tokens"?
4. **Node policy:** add Node 24 as a required leg now (via a minor release, since `engines` already allows it)? Ship a **2.0 with a Node ≥ 24 floor** before Node 22 reaches EOL on 2027-04-30?
5. What is the Windows job's current pass/fail state, and is native Windows a supported platform or "best effort / use WSL"?
6. Can the 2020 legacy-upstream CHANGELOG sections be deleted now, or does that wait for the IP/provenance sign-off?
7. Should `BUSINESS_ANALYSIS.md`, `GO_TO_MARKET.md` and `VALIDATION_INTERVIEWS.md` stay on the public Pages site?
8. Is a beta channel wanted (changesets pre-mode → `next` dist-tag) for 1.3 and 2.0?
