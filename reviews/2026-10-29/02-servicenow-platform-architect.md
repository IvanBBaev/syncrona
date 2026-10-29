# 02 — ServiceNow Platform / Technical Architect Review

| Field | Value |
|---|---|
| Role | Senior ServiceNow Platform / Technical Architect (CTA-level lens) |
| Date | 2026-10-29 |
| Subject | `syncrona` monorepo ("SyncroNow AI"), version 1.2.0, `main` at `cce52b6` |
| Scope | Platform semantics of every write path: scope, update sets, `sys_update_xml` capture, cross-scope, protected `sys_` columns, concurrency. Also Table API load and pagination, Flow Designer decoding, the Fluent native engine compared with the SDK, `sn_cicd` usage, the mirror at enterprise scale, release-family compatibility, and CAB / enterprise readiness |
| Method | Static reading of docs and source only. No network calls, no instance calls, no `npm install`, no git mutation. Baseline: `reviews/2026-10-29/00-current-state.md`. Evidence is given as `path:line` or command output. `[inference]` marks a conclusion drawn from code that is not proven at runtime. `[platform knowledge]` marks ServiceNow behaviour stated from experience that the repo does not verify |

---

## 1. Executive summary

- **Engineering quality is well above typical community tooling.** Push cannot move records between scopes or domains: `sys_scope`, `sys_package`, `sys_policy`, `sys_update_name`, `sys_class_name` and `sys_domain*` are protected (`packages/core/src/metaFields.ts:104-111`). Prune checks git evidence, re-verifies scope and has mass-delete limits (`packages/core/src/pushPipeline.ts:2130-2170`). Creation adopts an existing record rather than duplicating it, scoped by `sys_scope` (`snClient.ts:551-570`, `pushPipeline.ts:1437-1447`).
- **Push overwrites Studio edits without warning.** It is a two-way compare with no baseline and no `sys_mod_count` / `sys_updated_on` precondition. The code says so itself (`packages/core/src/pushPipeline.ts:578-581`). On a shared dev instance this means silent overwrites. This is the top platform risk.
- **Scope and update set are steered through the integration user's `sys_user_preference` rows** (`apps.current_app`, `sys_update_set`; `scopeManagement.ts:1-4`, `snClient.ts:645-698`). Three consequences follow:
  - Concurrent pipelines or an interactive session on the same user race each other.
  - There is no guard against capturing into the *Default* update set.
  - Update sets are created with only a `name` and no `application` field (`snClient.ts:709-710`).
- **The MCP server is not "Table API only".** It runs background scripts in the `global` scope through the `sys.scripts.do` UI endpoint, which needs admin (`packages/mcp-server/src/servicenowCore.ts:1360-1510`, `packages/mcp-server/README.md:282-294`). It also auto-downloads every `x_*` scope at startup by default (`packages/mcp-server/src/scopeBootstrap.ts:21-39`). Both are CAB blockers until they are documented and made opt-in.
- **Release compatibility rests on one manual run on one family (Yokohama p13).** `cicd install/publish/rollback`, `fluent move-to-app` and mTLS have only been run against mocks (`docs/COMPATIBILITY.md:29-30`, baseline §live-verification). There is no live CI.
- **`sn_cicd` is used correctly but only partly.** It covers ATF and app-repo install/publish/rollback, with retry and resume. It has no progress cancel, Instance Scan, update-set endpoints, batch install or plugin activation (`packages/core/src/cicdCommand.ts:253-306`, grep below).
- **The mirror is designed with enterprise scale in mind:**
  - keyset paging on `ORDERBYsys_id` (`packages/sn-transport/src/mirrorPolicy.ts:488-555`)
  - an explicit, reasoned exclusion tier for `syslog`-class tables (`packages/mirror/src/catalog/tiers.ts:16-17`)
  - `sys_audit_delete` used only as an advisory hint (`packages/mirror/src/sync/reconciler.ts:7-38`)
  - Retry-After handling with a cap (`mirrorPolicy.ts:397-441`)
- **Verdict: 6 / 10.** It is a strong engineering base for a single developer's or a small team's dev instance. It is not yet CAB-ready for enterprise or regulated estates. The P0 items are small (about 16 h in total) and would raise the score to about 7.5. Multi-family live verification is the remaining gap to 8+, and it needs owner-provided instances.

**Score justification.** +3 for its strict write-path safety design: protected columns, prune evidence and adopt-not-duplicate. +2 for honest documentation of its limits and good retry and rate handling. +1 for a mirror designed with scale in mind. The score loses points for:
- the lost-update risk
- session-preference side effects
- undeclared `sys.scripts.do` usage in MCP and the default auto-pull
- live verification on a single family only

---

## 2. Strengths

| # | Strength | Evidence |
|---|---|---|
| S1 | Push cannot change scope, package, policy, update name, class or domain on a record | `packages/core/src/metaFields.ts:104-111`; `README.md:1191` |
| S2 | Server-maintained `sys_` audit columns are never sent | `metaFields.ts:104-111` (`sys_created_*`, `sys_updated_*`, `sys_mod_count`) |
| S3 | Prune is fenced in five ways: git evidence of deletion, a check of the instance-side `sys_scope` before DELETE, a 404 treated as "unverified", a 25-record / 20 % limit, and a `--ci` scope requirement | `pushPipeline.ts:2130-2170`; `pushCommand.ts:840-857`; `README.md:386-446` |
| S4 | `--create` adopts a matching record in the same scope instead of duplicating it, and refuses records from another scope | `snClient.ts:551-570`; `pushPipeline.ts:1233-1256`, `:1437-1447` |
| S5 | `--create` has a table allowlist (`sys_metadata` descendants) and a denylist (`sys_user*`, `sys_user_group`, `sys_properties`, `cmdb_ci`) | `README.md:386-446` |
| S6 | A dry run never writes the scope preference, and a scope mismatch only warns | `packages/core/src/commandHelpers.ts:106-119` |
| S7 | A scope mismatch fails with exit 1 unless the user chose `--scope-swap` | `commandHelpers.ts:120-139` |
| S8 | Retry-After is honoured, with backoff, and requests per second are capped | `snClient.ts:222-267`, `:414-416`; `mirrorPolicy.ts:73-84`, `:397-441` |
| S9 | `sn_cicd` handling retries 408/425/429/5xx, polls the progress tracker with a timeout, resumes with `--progress-id`, and separates exit codes for success, run failure and test failure | `cicdCommand.ts:446-493`, `:600-680` |
| S10 | Flow payload decoding handles base64 + gzip and bounds the inflated size at 4 MiB, reporting a larger payload as `unknown` instead of crashing | `packages/core/src/flow/flowValues.ts:21-22`, `:55-74` |
| S11 | Flow, playbook and workflow documents are explicitly read-only and are skipped on push, so the tool cannot corrupt a Flow Designer graph | `pushPipeline.ts:198`, `:274-288`; `docs/MIGRATING_FROM_NOW_SDK.md` (Flow Designer section) |
| S12 | The mirror uses keyset pagination with a loop guard. A non-advancing page fails rather than looping forever | `packages/mirror/src/sync/fetcher.ts:59`, `:418`; `mirrorPolicy.ts:488-555` |
| S13 | Mirror table exclusion is a deliberate, recorded tier, so "never mirrored" can be told apart from "never seen" | `packages/mirror/src/catalog/tiers.ts:3-46` |
| S14 | A hibernating-instance HTML answer is detected rather than committed as data | `packages/mirror/src/http/client.ts` (`getAttachmentBinary`, `isHtml` guard) |
| S15 | The limitations are documented honestly: SSO, the MFA install path, the SDK build split and the lack of live CI | `docs/COMPATIBILITY.md` ("Honest gap"); `docs/MIGRATING_FROM_NOW_SDK.md` |

---

## 3. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| SNA-01 | High | Push has no optimistic concurrency. An instance-side change made after the last pull is overwritten without warning | `packages/core/src/pushPipeline.ts:578-581`; `snClient.ts:459-469` (plain `PATCH`); grep for `sys_mod_count` in the push path finds only the denylist | Silent lost updates on shared dev instances. Studio edits by colleagues disappear and only show up later in version history |
| SNA-02 | High | Scope and update set are controlled by writing the integration user's `sys_user_preference` (`apps.current_app`, `sys_update_set`). This changes the state of the user's interactive UI sessions and races with concurrent runs on the same user | `packages/core/src/scopeManagement.ts:1-4`, `:61-88`; `snClient.ts:645-698` (`:656-657`) | Pipelines that share an integration user can capture into each other's update sets. A developer's browser session silently changes scope or update set |
| SNA-03 | High | No guard against the *Default* update set, and no check that the current update set belongs to the target application. Created update sets have no `application` field | `snClient.ts:709-710` (`client.post(tablePath("sys_update_set"), { name })`); `grep -rn "is_default\|Default update" packages/core/src` returns nothing | Customer changes can land in Default, or in a global or other-app update set, and fall outside the promotion path. This is a classic CAB defect [platform knowledge: an update set's application must match the scope being edited, or the platform switches or warns in the UI, but the Table API does not] |
| SNA-04 | Medium | A plain update by manifest `sys_id` does not re-check the record's `sys_scope`. Only prune and adoption do | `pushPipeline.ts:641` (update) compared with `getRecordScope` used only at `:1243` and `:2144` | A stale or hand-edited manifest can patch a record in another scope. The scope-preference check covers the session, not the record [inference] |
| SNA-05 | High (CAB) | The MCP server runs background scripts in the `global` scope through `sys.scripts.do`, a UI endpoint with a CSRF token that needs admin. ATF is also triggered this way, in parallel with `sn_cicd` | `packages/mcp-server/src/servicenowCore.ts:1360-1510`; `scriptsBackgroundPage.ts`; `workflowHandlers.ts:542`; `safetyPolicy.ts:103`; `packages/mcp-server/README.md:282-294` | Contradicts a "Table API only, nothing installed" story. Arbitrary global code execution is a security-review item, and it is recorded in `sys_script_execution_history` |
| SNA-06 | High | MCP startup auto-downloads **all** `x_*` scopes (up to 5000), one after another. This is on by default | `packages/mcp-server/src/scopeBootstrap.ts:21-28`, `:30-39`, `:88-160` (`SYNCRONA_MCP_AUTO_PULL_ALL_SCOPES`) | Heavy Table API load on start. Pointed at prod, it also exfiltrates all scoped code to a laptop. The child process gets only `SN_INSTANCE/SN_USER/SN_PASSWORD`, so OAuth and API-key profiles probably fail or fall back [inference] |
| SNA-07 | Medium | MCP has no global read-only mode or tool allowlist. The safety policy is documented as "a guardrail, not a security boundary", and `approvalId`/approvers are not verified | `packages/mcp-server/README.md:269-280`; `safetyPolicy.ts:92-170`; `grep -rn "READ_ONLY\|READONLY\|TOOL_ALLOWLIST" packages/mcp-server/src` returns nothing | An enterprise cannot give an agent a provably read-only prod connection, apart from instance-side ACLs on the integration user |
| SNA-08 | High (adoption) | Live verification covers a single family and patch (Yokohama p13), run manually. Xanadu and Zurich are only "expected-compatible", and there is no live CI and no record/replay | `docs/COMPATIBILITY.md:29-30`, "Honest gap" paragraph; baseline `00-current-state.md` (live-verification section) | Enterprises on N-1 / N+1 families get no evidence. Platform API changes between families go unnoticed |
| SNA-09 | Medium | `cicd install/publish/rollback`, `fluent move-to-app`, composite data-model writes and mTLS have run against mocks only | `docs/MIGRATING_FROM_NOW_SDK.md` (1.1.0 write paths, live-run 2026-10-13, with those exceptions); baseline | The highest-impact write paths, which install apps on target instances, have no live evidence |
| SNA-10 | Medium | `sn_cicd` coverage stops at ATF and app-repo. There is no progress cancel, Instance Scan, update-set retrieve/preview/commit, batch install, plugin activation or source-control apply | `cicdCommand.ts:253-306`; `grep -rn "instance_scan\|progress/.*cancel\|update_set/\|app/batch\|plugin/" packages/core/src` returns nothing | Classic update-set pipelines and quality gates (Instance Scan) still need other tooling. A timed-out run cannot be cancelled cleanly [platform knowledge: these endpoints exist under `api/sn_cicd`] |
| SNA-11 | Medium | The native Fluent install uploads through `sn_appclient_upload_processor.do` with a UI-session login. SSO/MFA accounts cannot install, and API-key profiles are refused | `docs/MIGRATING_FROM_NOW_SDK.md` (`FLUENT_LOGIN_MFA`); `packages/fluent/src/` (`uiSession.ts`, `install.ts`) | Most enterprises enforce SSO for humans and do not allow basic-auth service accounts on UI endpoints, so the native path fails there |
| SNA-12 | Medium | Throughput settings ignore instance-side limits. Push concurrency can be up to 50 while the per-process cap is 20 rps. Separate processes share no limiter, and the defaults do not account for semaphores or the transaction quota | `README.md:386-446` (`--push-concurrency 1–50`, default 10); `snClient.ts:414-416`; `packages/mcp-server/README.md:96` | Several CI agents plus an MCP auto-pull can saturate the API semaphore pool on a small dev node [platform knowledge: default API_INT semaphores are small, and the transaction quota cancels long requests] |
| SNA-13 | Low | Enterprise documentation has drifted. `COMPATIBILITY.md:30` still says "Table API + scoped fallback", although that fallback was removed in 1.2.0. `ENTERPRISE_READINESS.md` is from 2026-08-25. There is no "what the tool writes on the instance" disclosure | `docs/COMPATIBILITY.md:30`; `docs/ENTERPRISE_READINESS.md` header; baseline drift items D8, D10 | A CAB or security reviewer cannot get an accurate footprint from the docs |
| SNA-14 | Low | Flow Designer and UIB coverage is one-way. Flows, actions and playbooks are decoded read-only, UIB/workspaces are JSON-only, and `sys_uxf_snapshot` is never pushed | `pushPipeline.ts:198`, `:274-288`; `docs/MIGRATING_FROM_NOW_SDK.md` | Teams that build mostly in Flow Designer or UIB still need update sets or app-repo for those artifacts. This is a reasonable choice, but it should be stated as product scope |
| SNA-15 | Low | `differentiatorField` puts a colon in file names, which Windows filesystems reject | `README.md` (`differentiatorField` section) | Teams with Windows developers or WSL setups that mount NTFS hit file-write failures |

---

## 4. Detailed findings

### SNA-01 — No optimistic concurrency on push (High)

**Context.** On shared dev instances, several developers, Studio and Flow Designer edit the same application at the same time. The platform's own conflict handling happens only at update-set preview and commit, not on Table API writes [platform knowledge].

**Evidence.** The code states the gap itself:
> "not a three-way merge: no pulled baseline is kept. A column someone changed on the instance since the last pull ... IS sent and overwrites that change"

That comment is at `packages/core/src/pushPipeline.ts:578-581`. `updateRecord` is a plain `client.patch(tablePath(table, sysId), changes)` (`packages/core/src/snClient.ts:459-469`). `sys_mod_count` is referenced only as a field that is never sent (`metaFields.ts:104-111`).

**Risk.** Silent loss of another developer's work. The tool writes no `sys_update_xml` conflict record. The overwrite still lands as a new version in the current update set, so a reviewer sees it as an intended change [platform knowledge].

**Recommendation (R01).**
1. Store `sys_mod_count` and `sys_updated_on` per record in the manifest at download or refresh time.
2. Before `PATCH`, batch-read those columns for the target sys_ids, one `sys_idIN…` query per table.
3. Refuse records that changed since the pull, report them as conflicts, and offer `--force` or `--refresh-conflicts`.
4. In `--ci`, fail closed.

### SNA-02 — Session state through user preferences (High)

**Context.** On the platform, the current application and current update set belong to the user and are persisted in `sys_user_preference` [platform knowledge]. Writing them from an integration changes every session of that user.

**Evidence.**
- `packages/core/src/scopeManagement.ts:1-4` (design comment), `:61-71` (`swapScope`), `:77-88` (`createAndAssignUpdateSet`).
- `snClient.ts:656-657` reads `apps.current_app` and `sys_update_set`.
- The preference is never restored after a run. Grep for a restore or revert step finds none [inference].

**Risk.**
- Two CI jobs, or one CI job and an MCP agent, using the same service account race each other. Job B can switch the update set while job A is in the middle of a push.
- A human using the same account sees the scope switch in their browser.

**Recommendation (R02).**
- Require a dedicated integration user per pipeline (document it, and warn in `doctor`).
- Read the preference back immediately before the first write and again at the end of the run. Report any change as a concurrency error.
- Optionally restore the previous values. Keep the documentation honest that this is best-effort, because the platform offers no transaction-scoped session through the Table API [platform knowledge].

### SNA-03 — Default and foreign update-set capture (High)

**Evidence.**
- `createUpdateSet` posts only `{ name }` (`snClient.ts:709-710`).
- Nothing checks `is_default` or `application` of the current update set: `grep -rn "is_default\|Default update" packages/core/src` returns nothing.
- `--update-set` with a blank value keeps whatever set is current (`pushCommand.ts:1160-1174`).

**Risk.**
- A push with no `--update-set` captures into whatever set is current, often *Default*. Changes in Default are not promoted.
- An update set created while the preference points at another app inherits that app [platform knowledge].
- Both failures surface only at promotion time, on another instance, after the CAB has approved.

**Recommendation (R03).**
1. Set `application = <scope sys_id>` when creating an update set.
2. Before the first write, read the current `sys_update_set` record. Fail if `is_default=true`, or if `application` does not match the manifest scope, or if its state is not `in progress`, unless `--allow-default-update-set` is given.
3. Show the update set name and sys_id in the push summary and the JSON output.

### SNA-04 — Plain updates do not re-verify record scope (Medium)

**Evidence.** `getRecordScope` is used on the adoption path (`pushPipeline.ts:1243`) and the prune path (`:2144`), but not before the update at `:641`.

**Risk** [inference]. After a manifest merge or a hand edit, a sys_id can point at a record in another scope. The session-scope check passes, and the platform will still allow the write if cross-scope write access is granted or the user is admin [platform knowledge].

**Recommendation (R04).** Fold this into R01's batch pre-read: request `sys_scope` alongside `sys_mod_count`, and refuse records in another scope. This costs one extra field and no extra round-trip.

### SNA-05 — MCP uses `sys.scripts.do` in global scope (High for CAB)

**Evidence.**
- `packages/mcp-server/src/servicenowCore.ts:1360-1510` logs in through the UI and posts to Scripts-Background with a CSRF token in `global`.
- `packages/mcp-server/README.md:282-294` says it needs admin, sometimes elevated `security_admin`, and that runs are recorded in `sys_script_execution_history`.
- ATF is run through the same path (`safetyPolicy.ts:103`), although `sn_cicd` already offers `testsuite/run` (`cicdCommand.ts:253-306`).

**Risk.**
- Security teams treat arbitrary global server-side code as equivalent to full admin.
- Many enterprises block UI endpoints for service accounts, or enforce SSO there.
- A duplicated ATF trigger path means two sets of behaviour and two sets of failure modes to support.

**Recommendation (R05).**
- Put background-script tools behind an explicit opt-in such as `SYNCRONA_MCP_ENABLE_BACKGROUND_SCRIPTS=1`, disabled by default.
- Route `sync_run_atf_tests` through the `sn_cicd` client the CLI already has.
- Disclose `sys.scripts.do` usage in the CAB footprint document (R09).

### SNA-06 — MCP auto-pull of all scopes is on by default (High)

**Evidence.**
- `packages/mcp-server/src/scopeBootstrap.ts:21-28` defaults to on.
- `:30-39` lists up to 5000 `x_*` scopes.
- `:88-160` runs `syncrona download <scope> --ci` sequentially and forwards only `SN_INSTANCE`, `SN_USER` and `SN_PASSWORD`.

**Risk.**
- Load: minutes to hours of Table API traffic on each agent start in large estates.
- Data handling: all scoped source is copied to the developer's disk without anyone asking for it.
- Auth: OAuth and API-key profiles are not forwarded to the child process [inference].

**Recommendation (R06).** Default to off, and add an allowlist variable for the scopes to pull. Refuse to auto-pull when the instance is flagged as production (`instance.type` or a guardrail flag). Forward the active credential profile, not raw environment variables.

### SNA-07 — No provable read-only MCP mode (Medium)

**Evidence.**
- `packages/mcp-server/README.md:269-280` says the safety policy is "a guardrail, not a security boundary".
- `safetyPolicy.ts:92-170` lists the mutating and dry-run-aware tools.
- Grep shows no read-only or allowlist environment switch.

**Recommendation (R07).**
- Add `SYNCRONA_MCP_MODE=readonly`, which leaves mutating tools out of the tool list entirely rather than refusing them at call time.
- Add `SYNCRONA_MCP_TOOLS=<allowlist>`.
- Document that the real boundary is the integration user's roles and ACLs, and publish a least-privilege role matrix (R09).

### SNA-08 / SNA-09 — Release-family and write-path verification (High / Medium)

**Evidence.**
- `docs/COMPATIBILITY.md:29` shows a single dated manual run on Yokohama p13.
- Xanadu and Zurich are marked "expected-compatible".
- The mocked-only paths are listed in `docs/MIGRATING_FROM_NOW_SDK.md` and the baseline.

**Risk.** The areas most likely to break between families have the least verification:
- app-repo install semantics
- the `sn_appclient` upload processor
- the `sys_hub_flow` payload format
- UIB tables
- the CI/CD API version

[platform knowledge]

**Recommendation (R08, R10).** See section 6. In short:
1. Build a recorded-fixture harness: a scrubbed HTTP cassette per family, replayed in CI.
2. Run a scheduled live job against owner-provided PDIs.
3. Do a one-off live run of install, publish, rollback, move-to-app and mTLS before any enterprise claim.

### SNA-10 — Partial `sn_cicd` surface (Medium)

**Evidence.** `cicdCommand.ts:253-306` lists `testsuite/run`, `tests/run_test` and `app_repo/install|publish|rollback`. Grep finds no Instance Scan, progress cancel, update-set, batch install or plugin endpoints.

**Recommendation (R11).** In priority order:
1. `progress/{id}/cancel`, to support a timeout followed by a cancel.
2. `instance_scan/full_scan` and `suite_scan`, as a quality gate with exit 2 on findings.
3. `update_set/retrieve`, `preview` and `commit`, for classic pipelines.
4. Batch install.

Every new endpoint must be live-verified before it is released (ties to R10).

### SNA-11 — Native install depends on a UI session (Medium)

**Evidence.** `docs/MIGRATING_FROM_NOW_SDK.md` describes the `sn_appclient_upload_processor.do` login, `FLUENT_LOGIN_MFA`, and the refusal of API-key profiles. The OAuth bridge needs read access on `sys_user_session`.

**Recommendation (R12).**
- Offer an `--engine sdk` or app-repo publish-then-install route through `sn_cicd` (OAuth-capable) as the documented enterprise path.
- Keep the UI-session route for PDIs.
- Make the selection explicit in `doctor`.

### SNA-12 — Throughput vs instance limits (Medium)

**Evidence.**
- `README.md:386-446` (concurrency 1–50, default 10).
- `snClient.ts:414-416` (per-process requests-per-second cap).
- `packages/mcp-server/README.md:96` (cap of 20).

**Risk** [platform knowledge]. Integration semaphores on small nodes are a handful. Bursts queue and then hit the transaction quota. Separate processes each count their own budget.

**Recommendation (R13).**
- Lower the default push concurrency to about 4.
- Add adaptive back-off that cuts concurrency on 429 or 503 across all workers.
- Document how to size the semaphore pool and when to use a dedicated integration node.

### SNA-13 — Enterprise documentation drift and missing footprint (Low)

**Evidence.** `docs/COMPATIBILITY.md:30`; `docs/ENTERPRISE_READINESS.md` (status 2026-08-25); baseline drift items D8 and D10.

**Recommendation (R09).** Write one CAB pack page with four parts:

(a) Every instance-side write the tool can make:
- `sys_user_preference`
- `sys_update_set`
- metadata rows and the `sys_update_xml` they generate
- `sys_variable_value` for ATF steps
- `sys_script_execution_history` through MCP
- app-repo installs

(b) Endpoints used: Table, Attachment, Stats, `sn_cicd`, `appcreator`, and the UI endpoints `sys.scripts.do` and `sn_appclient_upload_processor.do`.

(c) A least-privilege role matrix per command.

(d) Release-family evidence.

### SNA-14 / SNA-15 — Flow and UIB scope; Windows file names (Low)

Record the read-only Flow Designer and UIB position as product scope in the README feature matrix (R14). Replace `:` in `differentiatorField` file names with a portable separator, and keep a migration that renames existing files (R15).

---

## 5. Recommendations

Effort is in Opus 5.5 hours: wall-clock time for one autonomous session working to the repo gate (`npm run check`).

| ID | Recommendation | Priority | Effort (h) | Depends on | Owner-blocked? |
|---|---|---|---|---|---|
| R01 | Optimistic concurrency: store `sys_mod_count`/`sys_updated_on` at pull, batch pre-read before PATCH, report conflicts, `--force`, fail closed in `--ci` (SNA-01) | P0 | 8 | — | n |
| R03 | Update-set guard: set `application` on create; refuse Default, foreign-app or closed sets; show the set in the summary and JSON (SNA-03) | P0 | 5 | — | n |
| R06 | MCP auto-pull off by default, scope allowlist, production refusal, forward the active credential profile (SNA-06) | P0 | 2 | — | n |
| R02 | Detect preference races: read back before and after a run, `doctor` warns about a shared integration user, optional restore (SNA-02) | P1 | 4 | R03 | n |
| R04 | Re-verify record `sys_scope` on plain updates through R01's pre-read (SNA-04) | P1 | 2 | R01 | n |
| R05 | Put MCP background-script tools behind opt-in; route ATF through `sn_cicd` (SNA-05) | P1 | 5 | — | n |
| R07 | MCP read-only mode and tool allowlist that remove tools from the list (SNA-07) | P1 | 4 | — | n |
| R09 | CAB pack: instance write footprint, endpoint list, role matrix, refresh of `COMPATIBILITY.md:30` and `ENTERPRISE_READINESS.md` (SNA-13) | P1 | 5 | R03, R05 | n |
| R10 | One-off live run of `cicd install/publish/rollback`, `move-to-app`, composite data-model and mTLS; record the results in COMPATIBILITY (SNA-09) | P1 | 6 | — | y (instances, app repo, mTLS certificate) |
| R08 | Release-family harness: scrubbed HTTP cassettes per family replayed in CI, plus a scheduled live smoke job on PDIs (SNA-08) | P1 | 16 | R10 | y (PDIs per family, CI secrets) |
| R13 | Adaptive concurrency on 429/503, lower default push concurrency, sizing documentation (SNA-12) | P2 | 4 | — | n |
| R11 | `sn_cicd` additions: progress cancel, Instance Scan gate, update-set retrieve/preview/commit, batch install (SNA-10) | P2 | 12 | R10 | partly (live verification) |
| R12 | Enterprise install path: app-repo or OAuth route in place of the UI session, selection shown in `doctor` (SNA-11) | P2 | 8 | R11 | partly |
| R14 | State the Flow Designer and UIB read-only scope in the feature matrix (SNA-14) | P3 | 1 | — | y (product decision) |
| R15 | Portable `differentiatorField` file names plus a rename migration (SNA-15) | P3 | 3 | — | n |

**Total: 85 h.** P0 is 15 h, P1 is 42 h, P2 is 24 h and P3 is 4 h.

---

## 6. Live-verification plan by release family

**Preconditions (owner).**
- One PDI or sub-prod instance per family: Xanadu (N-2), Yokohama (N-1, already verified at p13), Zurich (N), and Australia (N+1) as soon as it is available.
- One dedicated integration user per instance, with a documented role set.
- One app-repo-enabled instance pair for publish and install.
- An mTLS certificate profile on one instance.

**Per-family checklist.** Each row is run, scrubbed and recorded as a cassette (R08). Its result is stored in `docs/COMPATIBILITY.md` with the date, family and patch.

| # | Area | Test | Expected evidence |
|---|---|---|---|
| L1 | Auth | Basic, OAuth password, client-credentials, JWT-bearer, API key, mTLS | Successful `status` and `doctor` per method |
| L2 | Download / refresh | Scoped app with at least 200 files across BR, SI, client script, UI action, REST, ATF | Manifest equals the instance record count |
| L3 | Push update | Edit 3 files, push with `--update-set` | `sys_update_xml` rows in the named set, with `application` equal to the scope (after R03) |
| L4 | Concurrency | Edit the same record in Studio after the pull, then push | Conflict reported, nothing overwritten (after R01) |
| L5 | Default guard | Push with no update set while the preference points at Default | Refused (after R03) |
| L6 | Create / adopt | `--create` with a new file, then repeat | Created once, adopted the second time, no duplicate |
| L7 | Prune | Delete 2 tracked files, `--prune --dry-run` then a real run | Only in-scope records deleted; limits enforced |
| L8 | Scope swap | `--scope-swap` from global | Preference changed and read back; restore checked (after R02) |
| L9 | Flow decoding | 3 flows (subflow, action, decision), 1 playbook | Documents decode, with no `unknown` payloads below 4 MiB |
| L10 | Fluent | `build`, `pack`, `install` on `--engine native` and `--engine sdk` | Install tracker completes; app visible in `sys_app` |
| L11 | Fluent move-to-app | Move 2 global records into a global app | Records repackaged; exit 0 |
| L12 | cicd | `run-suite`, `run-test`, `publish`, `install`, `rollback`, resume with `--progress-id` | Exit codes 0, 1 and 2 as documented |
| L13 | Mirror | `init`, `sync --full`, `sync`, `sync --reconcile`, `verify`, with a seeded deletion | Deletion propagated; keyset walk complete; 429 handled |
| L14 | MCP | Read-only mode, then a mutating tool with guardrails | Mutating tools absent in read-only mode; preflight enforced |
| L15 | Load | Push of 300 records at concurrency 4 and 10 on a single node | No transaction-quota cancellations; 429 back-off observed |

**Cadence.**
- Cassette replay on every PR, offline.
- Live smoke (L1, L2, L3, L12) weekly on the N and N-1 families.
- The full matrix before each minor release and on each new family's GA.

---

## 7. Open questions for the owner

1. **Target customer.** Is the goal single developers on PDIs, or enterprise teams with CAB? The answer decides whether R08–R12 are roadmap items or "won't do".
2. **Integration-user model.** Can the documentation require one dedicated integration user per pipeline? That turns SNA-02 into a documented precondition instead of a code change.
3. **Background scripts in MCP.** Is `sys.scripts.do` a deliberate long-term capability, or a stop-gap? If it is deliberate, it needs its own security section and a disabled-by-default switch.
4. **Instances.** Can you provide PDIs for Xanadu, Zurich and Australia, plus an app-repo pair and an mTLS-enabled instance, for R08 and R10? Can the cassettes be stored in the repo once scrubbed?
5. **Flow Designer and UIB.** Will they stay read-only permanently? If write support is planned, it should go through app-repo or update-set XML, not row-level Table API writes.
6. **Conflict policy.** When R01 detects a conflict, should the default be to refuse, or to refresh the local file and refuse? In `--ci`, should it fail or skip?
7. **Update-set lifecycle.** Should `push --update-set` also be able to close or complete the set and run `sn_cicd` preview and commit, so that `syncrona` covers the classic promotion flow end to end?
