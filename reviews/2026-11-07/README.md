# Holistic analysis 2026-11-07 — synthesis

A single-maintainer, read-only analysis of SyncroNow AI (`syncrona` 1.2.0, `main` at `3086f15`)
one week after the [holistic analysis of 2026-11-01](../2026-11-01/README.md) and five weeks after
the [expert review of 2026-10-29](../2026-10-29/README.md). Those two packages asked whether the
P0 work closed the gaps the roles found. This one changes the lenses: six views that the earlier
rounds did not have (a STRIDE threat model, test architecture, architecture metrics, ServiceNow
platform semantics, dependencies and supply chain, the product funnel) are applied to the same
`main`, with ER-01…ER-59 taken as given. The result is tracked in
[`ROADMAP.md`](../../ROADMAP.md#holistic-analysis-2026-11-07--delivery-plan) as items `ER-60`…`ER-74`.

Everything was static and read-only: `git`, `gh api`, `gh run list`, `npm audit --json`, `npm view`,
the npm downloads API, `cloc`-style line counts and dependency-cruiser runs with the repository's
own configuration. No instance calls, no dependency installs, no code changes before the package was
written. Every finding cites `path:line` or command output and is marked CONFIRMED or PLAUSIBLE.
Effort is in **Opus 5.5 hours**, the unit of the roadmap's release-progress block.

## Reports

| # | Report | Lens | Score | Findings | Recs | Effort |
|---|---|---|---|---|---|---|
| 00 | [Current state](00-current-state.md) | Delta since 2026-11-06: repo, gate, CI, adoption, open scope | — | — | — | — |
| 01 | [Security threat model](01-security-threat-model.md) | STRIDE across five trust boundaries: CLI writes, MCP approval and audit, credential store, diagnostics, supply chain | 7.5/10 | SEC2-01…09 | R-01…R-08 | 11 h |
| 02 | [QA and test architecture](02-qa-test-architecture.md) | Test pyramid per package, mocked-only paths, gate economics, flakiness, mutation testing, goldens | 7.5/10 | QA2-01…08 | R-01…R-09 | 9 h |
| 03 | [Architecture metrics](03-architecture-metrics.md) | Size distribution, dependency graph and boundary gate, public API surface, duplication, cohesion, `@syncrona/types` | 6/10 | ARCH2-01…10 | R-01…R-11 | 34 h (7.5 h new) |
| 04 | [ServiceNow platform](04-servicenow-platform.md) | Update-set capture, scope semantics, Table-API-only limits, brownfield adoption, CAB readiness, Studio / app-repo / now-sdk comparison | 7/10 | SNP-01…09 | R-01…R-10 | 19.25 h |
| 05 | [Dependencies and supply chain](05-dependencies-supply-chain.md) | Advisory chains and the audit order, lockfile integrity and platform bindings, GitHub security features, the Windows job, Node floors, tarball contents, licences | 6/10 | DEP-01…11 | R-01…R-10 | 11.5 h (4 h new) |
| 06 | [Product, DX and funnel](06-product-dx-funnel.md) | First contact to first push: counters, README first run, first-hour errors, positioning, the ER-35 kit, docs IA, competitive framing | 5.5/10 | PDX-01…10 | R-01…R-08 | 14.5 h |
| 07 | [Delivery plan](07-delivery-plan.md) | Open scope, dependencies, three lanes and the critical path, checkpoint and cut list, new items ER-60…ER-74, owner decisions D16…D23 | — | — | — | 33 h new |

**Mean score: 6.6/10** (7.1 on 2026-11-01, 6.0 on 2026-10-29; the lenses differ, so the three
means measure different things). The six lenses propose about **99 h** of work, of which
**33 h** is new (items ER-60…ER-74) and the rest extends open items without
changing their estimates. **10 h** of the new work joins v1.3.0; the remainder goes to v1.3.1 and
v1.4.

## Overall verdict

The 2026-11-01 analysis found that the guards built in October had unguarded doors next to them
(`--prune`, `dev`, baselines, the optional `scope` argument) and planned ER-54 and ER-55 to close
them. The new lenses find no HIGH security issue and no regression in the gate, and they confirm
that the architecture of the safety features is right. They also find that the pattern of
2026-11-01 repeats one level further out, and that two things nobody had measured are broken.

1. **The guards have more sibling doors.** `deploy` writes through `AppUtils.pushFiles` with none
   of the ER-07/ER-08 checks (`commands.ts:561`, `pushPipeline.ts:812`); a workspace created before
   ER-07 never gains a baseline because `refresh` saves none and `sameInstance` needs one
   (`recordBaselines.ts:51-54`), so brownfield users have no conflict detection at all; `global` is
   accepted as a project scope although discovery runs on `sys_scope` and cannot isolate a global
   app (`manifestBuilder.ts:293-294`); a `sys_dictionary` push changes types and lengths with no
   schema guard. (SEC2-05/06 → ER-70; SNP-01 → ER-54 note; SNP-02 → ER-64, ER-65; SNP-04 → ER-66.)
2. **Two gates are blind where they are trusted most.** The boundary gate's `--include-only`
   pattern drops every cross-package edge through `dist/index.js`, so the 0-violation result in CI
   proves less than the roadmap claims, and the self-test cruises with different options
   (`package.json:29`, `scripts/depcruise-selftest.mjs:61-64`). Stryker's mutate lists do not
   contain the modules behind the ER-54/ER-55 findings (`humanApproval.ts`, `policyConfig.ts`,
   `Watcher.ts`, `pushCommand.ts`), and `thresholds.break` is `null`. (ARCH2-01 → ER-61; QA2-03 →
   ER-67; ARCH2-10 → ER-63.)
3. **The KPI cannot be read.** `scripts/funnel-snapshot.mjs` reads two of four packages, the last
   week only, and views plus clones only, while the two KPI frames disagree with each other (GTM:
   weekly 150/200 at +90 days; ROADMAP: 300 a month at 2026-12-15). The validation kit leads its
   questions and its pilot starts at step 2. Whatever happens before 2026-12-15, the checkpoint has
   no instrument. (PDX-01/02/06 → ER-69; frame decision → owner.)
4. **The core grew while the split waited.** `manifestBuilder.ts` is at 2,549 lines and
   `pushPipeline.ts` at 2,375, up since 2026-10-29; 24 source files exceed 800 lines, five HTTP
   stacks exist where the docs say two, and the 17 manifests publish without `exports`. ER-29,
   ER-30 and ER-39 keep their estimates but their notes now list what grew. (ARCH2-02…05 → ER-29,
   ER-30 notes, ER-62, D18.)
5. **The lockfile pins versions, not content.** 607 of 926 third-party entries in
   `package-lock.json` (274 of them production) carry neither `resolved` nor `integrity`, only 1 of
   the 12 `@napi-rs/keyring` platform bindings is listed, and dependency graph, Dependabot alerts,
   secret scanning and push protection are switched off on the public repository. The 8 production
   advisories are all fixable in range, but the audit step that reports them runs before the tests
   and blocks the fix (ER-52). The `windows` job has failed in all of its last 40 runs under
   `continue-on-error` and has never counted as evidence. (DEP-01/03/04 → ER-52 note, ER-71;
   DEP-05 → ER-41 note, D21; DEP-06 → ER-57 and ER-40 notes, D22; DEP-07 → ER-20 note, D23.)

Secondary: the MCP server re-reads `sync.mcp.guardrails.json` and `sync.config.js` on every call
without a digest pin, so a workspace write changes the policy mid-session (SEC2-02 → ER-60);
`.syncrona-mcp/secrets.json` sits outside the path denylist and only this repository's own
`.gitignore` ignores it (SEC2-01 → ER-55/ER-51 notes); the mTLS path is mocked-only (lens 02 §3, R-08 → ER-68);
the status docs contradict the code on `push --prune`, on the number of HTTP stacks and on the
lock's reach (SNP-09, ARCH2-03, SNP-06 → ER-56 note).

## Convergence with the earlier packages

| Theme | 2026-10-29 | 2026-11-01 | 2026-11-07 | Plan items |
|---|---|---|---|---|
| Safety decisions sit with the model | ER-01, ER-02 | degrades to allowed; `scope` optional (ER-55) | payload digest in the elicitation; tool-keyed approval class; guardrail digest pin | ER-55 note, ER-60 |
| Push is not CAB-safe | ER-07, ER-08 | prune, `dev`, baselines (ER-54) | `deploy`, brownfield baselines, `global`, schema changes | ER-70, ER-54 note, ER-64/65, ER-66 |
| The documents do not tell the truth | ER-10, ER-18 | ungated numbers (ER-56) | `--prune`, HTTP stacks, lock reach, positioning sweep, "Not covered" | ER-56 note |
| Live evidence is thin | ER-27, ER-28 | no CI evidence (ER-52) | mTLS mocked-only; Stryker lists miss the guarded modules; timing-based tests | ER-67, ER-68, ER-50 note |
| Release and runtime matrix lags | ER-09, ER-19 | protection script not run (ER-53) | lockfile without content hashes; one keyring binding; GitHub security features off; Windows never green; Node floors disagree | ER-52/41/57/20/40 notes, ER-71…ER-74 |
| Oversized core files, duplicated stacks | ER-29, ER-39 | — | files grew; five stacks; no `exports`; boundary gate blind | ER-29/30/39 notes, ER-61, ER-62 |
| First-hour experience loses users | ER-31, ER-49, ER-59 | — | KPI unreadable, two frames, led questions, quick start stops before the first push | ER-69, ER-31/49/59 notes |

## New and extended items

| ID | Item | Release | Est h | Source |
|---|---|---|---|---|
| ER-60 | Start-up digest pin of guardrails and `sync.config.js` | v1.3.1 | 2 | SEC2-02 |
| ER-61 | Boundary gate sees cross-package edges | v1.3.1 | 2 | ARCH2-01 |
| ER-62 | `exports` in all 17 manifests | v1.4 | 3 | ARCH2-05 |
| ER-63 | Compile-check `types/index.d.ts` against the runtime | v1.3.1 | 2 | ARCH2-10 |
| ER-64 | Refuse `global` as a project scope | v1.3.0 | 1 | SNP-02 |
| ER-65 | `sys_package`-bound mode for global applications | v1.4 | 8 | SNP-02 |
| ER-66 | `--allow-schema-change` guard | v1.3.1 | 2 | SNP-04 |
| ER-67 | Stryker lists cover the guarded modules | v1.3.0 | 1 | QA2-03 |
| ER-68 | One real loopback mTLS handshake test | v1.3.1 | 1.5 | 02 §3, R-08 |
| ER-69 | Funnel instrumentation, one KPI frame, kit fixes | v1.3.0 | 4 | PDX-01/02/06 |
| ER-70 | `deploy` goes through the push guard | v1.3.0 | 2.5 | SEC2-05/06 |
| ER-71 | Lockfile gate: `integrity` on every entry, complete platform bindings | v1.3.0 | 1.5 | DEP-03/04 |
| ER-72 | Dev-advisory allowlist with expiry dates | v1.3.1 | 1 | DEP-02 |
| ER-73 | mcp-server tarball without maps, with `types`/`exports`; `@syncrona/types` publishConfig | v1.3.1 | 1 | DEP-08 |
| ER-74 | Local `debounce` replaces `lodash` | v1.3.1 | 0.5 | DEP-10 |

Notes without new hours were folded into ER-20, ER-22, ER-25, ER-26, ER-27, ER-29, ER-30, ER-31,
ER-35, ER-37, ER-39, ER-40, ER-41, ER-47, ER-49, ER-50, ER-51, ER-52 and ER-54…ER-59 (plan §5.2).
ER-54 and ER-55 carry about 4 h and 5 h of such notes; their estimates stay, and an overrun is
recorded as an overrun.

## Effect on the v1.3.0 release-progress block

Scope grows from 178 h to 188 h (ER-64, ER-67, ER-69, ER-70, ER-71). Earned work stays at 115.5 h,
so the percentage falls from 64.9 % to 61.4 %, with 72.5 h left (59 h workable, 13.5 h owner-blocked).
The critical path is ER-55 → ER-54 → ER-70 → ER-37 → ER-28 → REL, 36.5 h, of which 10 h waits on
the owner's PDIs. The cut list of the plan (§4) is unchanged.

## Owner decisions

| # | Question | Default assumed |
|---|---|---|
| D12 | Push `main` after ER-52 (unchanged from 2026-11-01) | yes, the same day ER-52 lands |
| D16 | Accept the three-lane order, lane A first when only one session runs | yes |
| D17 | Pre-approve the cut list of plan §4 if ER-28's PDIs are not available by 2026-12-01 | yes for ER-32 and ER-31; ER-25 per lens 01 |
| D18 | Split ER-30: CI/CD domain half into `sn-transport` for v1.4, `@syncrona/workspace` stays 2.0 | yes |
| D19 | Global applications: refuse `global` now (ER-64) and plan the `sys_package` mode (ER-65), or declare them out of scope in COMPATIBILITY.md | refuse now, plan v1.4 |
| D20 | One KPI frame: ROADMAP's 300 downloads a month at 2026-12-15, or GTM's weekly 150/200 at +90 days | ROADMAP's frame; GTM points at the ROADMAP sheet (ER-69) |
| D21 | Enable dependency graph, Dependabot alerts and security updates, secret scanning and push protection; ER-41 adds the SBOM and attestation after | yes to all four |
| D22 | The `windows` job: required once ER-57 scopes the per-file floors away from it, or removed until native Windows is supported (D7, ER-40) | stays, non-required, until ER-57; then D7 |
| D23 | One Node floor: 22.18 everywhere (the babel 8.x closure needs it), or pin `@babel/* 8.0.x` to keep 22.0 | 22.18, written by ER-20 |

D13…D15 from 2026-11-01 stay open; D3 (Sincronia naming, counsel) is still the owner's. D16…D23 are
new in this package and are recorded in plan §7 as well; lens 05 §6 keeps two more open questions
(the `@servicenow/sdk` peer range, a third-party notice for the installers) that need no decision
before v1.3.0.

## Handling notes

- These reports live in `reviews/`, not `docs/`; the Pages allowlist (`scripts/pages-artifact.mjs`)
  classifies only `docs/`, so nothing here is published.
- The security report names areas, files and issue classes only. No request payloads that exercise
  the gaps are recorded in the repository.
- Two lenses independently claimed "new ER-60" for different items; the security lens kept ER-60 and
  the architecture lens's items were renumbered ER-61…ER-63. Lens 06 called the `dev` update-set gap
  new; it is CORE-03 and already in ER-54, and the report says so now.
- Lens 02 cites `policyConfig.ts:464` for the `allowedScopes` branch and `:416` for `isScopeAllowed`;
  the 2026-11-01 report cites `:461` (the empty-list early return three lines above) and `:417` (the
  body of `isScopeAllowed`). Both point at the same branch, verified at `3086f15`.
- Lens 05 closed after plan §5 was drafted. Its four new items were numbered ER-71…ER-74 in this
  synthesis and then written into plan §5.1 and the roadmap, and every total in the package was
  recomputed with the progress script. The lens ran one `npm audit fix --dry-run`, which writes
  nothing; its report discloses the registry traffic.
- The package's own gate ran twice at `3086f15` plus these Markdown files. The first `npm run check`
  (2026-11-07, host load average above 50 from unrelated work) exited 1 at `npm run test`: 13 tests
  in `packages/mirror` hit jest's 5 s default timeout in `catalogService.test.ts:140` and
  `fakeInstance.test.ts:195`, and nothing after the test step ran. The isolated mirror run passed
  1369/1369, and the second full run (load falling from 64 to 33) exited 0 with `secret-scan: no
  findings.` as its last line. Lens 02 records the two sites under QA2-05 and the fix under ER-50.
- Stars and download counts appear as internal metrics only. They are not for marketing.
- Line references were taken at `3086f15`. The 2026-11-01 reports reference `781fd19`/`3462922` and
  the 2026-10-29 reports `cce52b6`; the three sets are not interchangeable.
