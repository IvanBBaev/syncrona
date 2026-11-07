# ServiceNow platform semantics — holistic analysis 2026-11-07

| | |
|---|---|
| Subject | `main` at `3086f15` (version 1.2.0) |
| Date | 2026-11-07 |
| Lens | Update-set capture, scope semantics, Table-API-only limits, brownfield adoption, CAB readiness (ER-37 input), what Studio / app-repo / now-sdk do that this tool cannot |
| Audience | Platform owners and CABs adopting an existing scoped application |
| Scope | `packages/core` (push, guard, scope, manifest, data model), `packages/sn-transport` (create policy), `packages/types`, README and `docs/` |
| Method | Static read only (`sed`, `grep`, `wc`); no instance call, no MCP tool, no `npm`. Platform behaviour the code does not test is marked PLAUSIBLE. Line references were printed at `3086f15`. |
| Prior work | SNA-01…15 (2026-10-29), CORE-01…09 and MCP-01…07 (2026-11-01); only new findings or changed evidence below |
| Score | **7 / 10** |

## 1. Score: 7 / 10

ER-07 and ER-08 closed SNA-01 and SNA-03: every PATCH is preceded by a read of `sys_mod_count`,
`sys_updated_on` and `sys_scope`, and a push refuses the Default set, a foreign application's set
and a set that is not in progress (`updateSetGuard.ts:43-51`). The read-only documents (flows,
playbooks, workflows) are declared as such, and the data model is opt-in with named exclusions.
What keeps the score at 7 is the brownfield edge: a workspace that predates ER-07 never gains
conflict baselines and is not told so (SNP-01), a global-scope application cannot be isolated
and is not refused (SNP-02), the update-set message covers writes the platform does not capture
(SNP-03), and the CAB material (write footprint, roles, limits) still exists only in code.

## 2. Strengths (new since 2026-10-29)

- Update set resolved the way the platform does it: `updateSetForScope<app sys_id>` first, then
  `sys_update_set` (`scopeManagement.ts:99-108`); `--update-set` creates the set with
  `application` (`snClient.ts:711-715`), points both preferences and reads the choice back
  (`scopeManagement.ts:149-162`). The assumption is written down (`updateSetGuard.ts:3-12`).
- Scope re-check on every write path: update (`pushGuard.ts:181-192`), adopt
  (`pushPipeline.ts:1322`), prune (`pushPipeline.ts:2221-2231`); `sys_scope`, `sys_package`,
  `sys_policy`, `sys_update_name`, `sys_class_name`, `sys_domain*` are never PATCHed
  (`metaFields.ts:127-135`), the six audit stamps never stored (`:106-113`).
- `sys_choice` is never filtered by a `sys_scope` term it does not have (`dataModel.ts:37-49`),
  and dictionary pushes send only columns that differ from the current row, so an unchanged
  `internal_type`/`max_length` does not re-run the dictionary engine (`pushPipeline.ts:570-586`).
- `init --new` looks the scope up in `sys_scope` (parent of `sys_app` and `sys_store_app`,
  `appCreator.ts:237-246`) and sends a five-column `sys_app` body (`:216-224`).
- `repair`, `download`, `refresh`, `status`, `query`, `mirror` send no write
  (`grep "client\.\(post\|patch\|delete\|put\)" repairCommand.ts packages/mirror/src/*.ts`: no hit).

## 3. Instance write footprint (ER-37 input)

| Command | Table / endpoint | Verb | Evidence | Update-set capture |
|---|---|---|---|---|
| `push` | `api/now/table/<t>/<sys_id>` | PATCH | `snClient.ts:459` | yes for `sys_metadata` descendants (PLAUSIBLE); none for data rows (SNP-03) |
| `push --create` | `api/now/table/<t>` with `sys_scope` | POST | `pushPipeline.ts:1811`, `snClient.ts:506-513` | yes when the table is tracked (PLAUSIBLE); `scoped: false` creates carry no `sys_scope` (`:1478-1480`, `:1511`) |
| `push --prune` | `api/now/table/<t>/<sys_id>` | DELETE | `pushPipeline.ts:2293`, `snClient.ts:614-615` | a tracked delete is captured (PLAUSIBLE, untested) |
| `push`, `--scope-swap`, `init` | `sys_user_preference` `apps.current_app` | POST/PATCH | `scopeManagement.ts:56-60, 72-82`, `snClient.ts:648-656` (PUT/POST) | no (user data); changes the user's UI session (SNA-02) |
| `push --update-set` | `sys_update_set`; `sys_user_preference` `sys_update_set`, `updateSetForScope<id>` | POST; POST/PATCH | `snClient.ts:711-715`, `scopeManagement.ts:149-155` | n/a |
| `init --new` | `sys_app` | POST | `appCreator.ts:227-232`; insert rule switches the current app (`:410`) | platform-side |
| `cicd` | `api/sn_cicd/*` | POST/GET | `snClient.ts:721-726` | n/a; needs `sn_cicd.sys_ci_automation` |
| `fluent install` (native) | `sn_appclient_upload_processor.do`, `api/now/wfa_fluent/activate_flows` | POST | `fluent/src/install.ts:15-19, 566`; SNA-11 | n/a |
| `dev` | as `push`, without update-set guard or lock | PATCH | CORE-03 | as `push` |
| MCP | any table via `sn_create/update/delete_record`; `sys.scripts.do` | POST/PATCH/DELETE; UI POST | MCP-01; `servicenowCore.ts:1384-1424`, `docs/MCP_TOOLS.md:824, 839-849` | scripts: whatever the script does; runs as global (MCP-02) |
| `download`, `refresh`, `repair`, `status`, `query`, `mirror`, `build`, `docs` | Table API | GET only | grep above; `README.md:453, 480` (`--dry-run` sends only GET requests) | — |

Roles are named nowhere: `README.md:385` and `SECURITY.md:302` say "least-privilege roles" without a
list. PLAUSIBLE minimum: `admin` in practice for `sys_script*`/`sys_ui_*` writes and for `sys.scripts.do`;
`sn_cicd.sys_ci_automation` for `cicd`; the own-user `sys_user_preference` rows need no extra role.

## 4. Table-rule coverage

| Rule | Mapping | Evidence |
|---|---|---|
| Field type → extension | `css`→`.css`; `html`, `html_script`, `html_template`→`.html`; `script`, `script_plain`, `script_server`→`.js`; `xml`→`.xml`; `json`, `json_translations`→`.json`; anything else → `.txt` or sidecar only | `fieldMap.ts:3-12, 43`; `tablePresets.ts:125` |
| Record name | per-table display field, default `name`; `sys_ui_policy`→`short_description`, `sp_widget`/`sp_page`→`id`, `sys_atf_step`→`sys_id` | `fieldMap.ts:19-40` |
| Discovery | `sys_metadata` where `sys_scope=<id>` grouped by `sys_class_name`; `sys_db_object`/`sys_dictionary` fallbacks; `sys_package` never used | `manifestBuilder.ts:254, 293-294`; `grep sys_package packages/core/src`: comments only (`metaFields.ts:97, 118, 128`) |
| Scoping classes | `scope-column`, `choice-owner` (`sys_choice`), `operator-query` (no scope column, operator's query bounds the read) | `manifestBuilder.ts:1570, 1758` |
| Presets | `uib` (JSON columns of `sys_ux_*`), `workspace`, `ai`; `flow`, `playbook`, `workflow` are read-only decoded documents; `sys_uxf_snapshot` and runtime tables excluded | `tablePresets.ts:12-16, 26-115`; `README.md:1005-1007, 1047` |
| Data model (opt-in) | `sys_db_object`, `sys_dictionary`, `sys_dictionary_override`, `sys_documentation`, `sys_choice`, `sys_properties`, `sys_user_role*`, `sys_security_acl*`, `sys_scope_privilege`, `sys_ui_policy*` | `dataModel.ts:21-35`; composite layout `dataModelComposite.ts:10-33` |
| Excluded by default | `sys_scope_privilege`, `sys_dictionary`, `sys_relationship`, `sys_security_acl`, `sys_ui_policy`, forms/lists, import sets, catalog, portal, reporting | `defaultOptions.ts:9-40` |
| Never created | `sys_user`, `sys_user_has_role`, `sys_user_role`, `sys_user_group`, `sys_properties`, `cmdb_ci`; other tables need "extends `sys_metadata`" or the env allowlist | `createPolicy.ts:33-40`; `pushPipeline.ts:1478-1480` |
| Protected `sys_` columns | stored, never written: `sys_id`, `sys_created_*`, `sys_updated_*`, `sys_mod_count`; written never: `sys_scope`, `sys_package`, `sys_policy`, `sys_update_name`, `sys_class_name`, `sys_domain`, `sys_domain_path` | `metaFields.ts:106-113, 127-135` |

## 5. Limits of the Table-API-only design (vs Studio / app-repo / now-sdk)

| Capability | Status | Evidence / note |
|---|---|---|
| Attachments, `db_image`, `sys_app_file` binaries | not handled, not documented | no hit for `sys_attachment`, `db_image`, `sys_app_file` in `packages/*/src` or `README.md`/`docs/`; the two tables extend `sys_metadata`, so the sweep lists them as sidecar-only records (SNP-05) |
| Flows, actions, playbooks, legacy workflows | read-only documents | `README.md:1047`; SNA-14 |
| ACLs, UI policies, dictionary | opt-in data-model records; `sys_security_acl_role` and `sys_ui_policy_action` named by dot-walk | `dataModel.ts:21-35, 76-83`; `docs/DATA_MODEL.md:52-64` |
| Global-scope application | not isolable, not refused | SNP-02 |
| Store / protected application files | writes refused by the platform's `sys_policy` (PLAUSIBLE); the tool never sends `sys_policy` | `metaFields.ts:127-135` |
| Conditional update (`If-Match`) | none in the Table API; read-before-write narrows the window | `pushGuard.ts:3-13` |
| Update-set preview / commit, app publish version bump | `cicd publish` only; no update-set retrieve/commit | SNA-10 |
| Delete propagation | explicit `push --prune` only | `README.md:458-480`; `docs/TROUBLESHOOTING.md:64` still says it is "intentionally not supported" (SNP-09) |

## 6. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| SNP-01 | HIGH | CONFIRMED | A workspace created before ER-07 never gains conflict baselines through `refresh`, and `push` does not say so | `recordBaselines.ts:51-54` (`sameInstance` needs `previous.baselineInstance`), `:68` (fresh baseline dropped for every already-tracked record), `:70-73` (old one carried only when present); `downloadPipeline.ts:437, 474` (refresh path); `manifestBuilder.ts:2175, 2183-2185` (the new manifest does get `baselineInstance`); `pushGuard.ts:133-140` (warning only when `!checkConflicts`), `:193-203` (no local `sys_mod_count` → no compare); `pushPipeline.ts:582-584` ("without a baseline … IS sent and overwrites") | A 1.1-era brownfield workspace upgraded to 1.2 pushes with ER-07 silently off until each record has been pushed once (`pushGuard.ts:219-247`); only a full `download` (`commands.ts:214`, no carry) rebaselines. Extends ER-07 / ER-54 |
| SNP-02 | HIGH | CONFIRMED (code) / PLAUSIBLE (platform) | Global-scope applications cannot be isolated and `global` is not refused as a project scope | discovery by `sys_scope` only (`manifestBuilder.ts:293-294`); `resolveScopeId` by `sys_scope.scope` name (`pushPipeline.ts:1180-1195`, `snClient.ts:628-629`); `grep '"global"' packages/core/src` hits only the session fallback (`snClient.ts:176, 681-682, 696`) and `fluentCommand.ts:848`; POST carries `sys_scope` but no `sys_package` (`pushPipeline.ts:1811`); scope guard compares `sys_scope` only (`pushGuard.ts:181-192`) | On the platform a global custom app is `sys_scope = global`, `sys_package = <app>` (PLAUSIBLE). `scope: "global"` enumerates every global `sys_metadata` row; a global app's records are indistinguishable from the platform's and from other global apps'. Most pre-scoped-app estates are exactly this. No ROADMAP item (`grep -i global ROADMAP.md`) |
| SNP-03 | MEDIUM | CONFIRMED (code) / PLAUSIBLE (platform) | "Changes are captured in update set …" is printed for the whole push, including writes the platform does not capture | `pushCommand.ts:1196-1210` (one check per run, message at `:1209`); `operator-query` tables (`manifestBuilder.ts:1570, 1758`) and `scoped: false` creates (`pushPipeline.ts:1478-1480, 1511, 1811`) are data rows; `sys_choice` is captured only through its dictionary context (PLAUSIBLE); a `--prune` DELETE of a tracked record is captured (PLAUSIBLE, untested) | A CAB reads "captured" as "promotable"; data rows and `sys_user_preference` writes are not. Extends ER-37 and ER-28 (live check) |
| SNP-04 | MEDIUM | CONFIRMED (code) / PLAUSIBLE (platform) | Schema-changing dictionary columns go through without confirmation | `withoutUnchangedMetaColumns` drops only unchanged `internal_type`/`reference`/`max_length` (`pushPipeline.ts:570-586`); no refusal or flag for a changed one (`grep "internal_type\|max_length" dataModel.ts`: no hit); comment `:580-584` admits the overwrite with `--force` or without a baseline (SNP-01) | The UI warns before altering a physical column; the Table API does not (PLAUSIBLE). A shrunk `max_length` or changed `internal_type` reaches production data. New item |
| SNP-05 | MEDIUM | CONFIRMED | Attachments, images and `sys_app_file` are outside the model and no document says so | no hit for `sys_attachment`, `db_image`, `sys_app_file`, `attachment` in `packages/*/src`, `README.md`, `docs/`; `manifestBuilder.ts:293-294` lists any `sys_metadata` descendant | A brownfield app with images, icons or attached files round-trips its sidecars but never its binaries; `docs/COMPATIBILITY.md` has no coverage section. Extends ER-37 / ER-56 |
| SNP-06 | MEDIUM | CONFIRMED | The collaboration lock is a file in one checkout; two developers on two machines are protected only by ER-07 per record | `pushCommand.ts:72-73, 106-107`, `:621-645` (`createExclusiveWithContent(getCollaborationLockPath())`); `grep -i collaboration README.md`: no hit | Creates (idempotency lookup by name, `pushPipeline.ts:1850-1870`), prune (CORE-01) and baseline-less records (SNP-01) are not covered between machines; the name suggests more than it does. Extends ER-37 / ER-56 |
| SNP-07 | LOW | CONFIRMED | No role matrix or minimum-privilege statement | `README.md:385`, `SECURITY.md:302`; §3 above is the first endpoint list | A CAB cannot approve an integration user it cannot describe. Extends ER-37 |
| SNP-08 | LOW | CONFIRMED | No persisted per-push record of what was written | evidence today: console log, `sync.push.checkpoint.json` (`pushCommand.ts:72`), `--dry-run` (`README.md:453, 480`), `sync.diff.manifest.json` (`commands.ts:383-395` records that it was never written before the fix); MCP has a hash-chained audit (`mcp-server/src/audit.ts`), core has none | The CAB artefact (instance, user, update set, table/sys_id/action per record, timestamps) has to be reconstructed from logs. Extends ER-37 |
| SNP-09 | LOW | CONFIRMED | `TROUBLESHOOTING.md:64` contradicts `push --prune` | `docs/TROUBLESHOOTING.md:64` ("Delete propagation is intentionally not supported") vs `README.md:458-480`, `cliCommands.ts:172-183` | Stale docs-truth row. Extends ER-56 |

## 7. Detailed notes

**SNP-01.** The design comment (`recordBaselines.ts:37-45`) is right for a workspace that already
has baselines: a refresh must not take the instance's `sys_mod_count` for a file it did not
re-download. For a workspace that has none it has the opposite effect: the fresh baseline is the
only one that will ever be offered and it is discarded, while the manifest still receives
`baselineInstance`, so `baselinesApply` is true and the `pushGuard.ts:134-140` warning never
fires. Fix: when `previous.baselineInstance` is absent, keep the fresh baseline for every record
whose local field files hash-equal the freshly fetched content (one extra GET per record, once),
and make `push` print "N record(s) have no baseline; the concurrent-edit check is skipped for
them" with a hint to `download` (or a new `refresh --rebaseline`).

**SNP-02.** Refuse `scope: "global"` in `init`/`download`/`push` today with a message naming the
limitation. Full support is a `sys_package`-bound mode: discovery on `sys_metadata.sys_package`,
scope guard and prune guard on `sys_package`, POST body with `sys_package`, update-set
preference `updateSetForScope<app sys_id>` (the application is the `sys_app`, not the scope).

**SNP-03.** The push summary should classify each written record as "tracked (update set)" or
"data (not captured)" from the `extendsSysMetadata` walk the create planner already runs
(`pushPipeline.ts:1478-1480`), and ER-28 should add one live check: after a push with one PATCH,
one POST and one DELETE, count the `sys_update_xml` rows of the set.

**SNP-04.** Refuse a changed `internal_type`, `reference`, or a smaller `max_length` on
`sys_dictionary` unless `--allow-schema-change`; list them in `--dry-run` as `schema-change` rows.

## 8. Recommendations

| # | Recommendation | Item | Est h (Opus 5.5) |
|---|---|---|---|
| R-01 | Rebaseline-on-first-refresh for baseline-less workspaces; "N records without baseline" message in `push`; `refresh --rebaseline` (SNP-01) | ER-54 (extends) | 2.5 |
| R-02 | Refuse `global` as a project scope with an explicit message (SNP-02, now) | new ER-64 "Global applications: refuse `global` as a project scope" | 1 |
| R-03 | `sys_package`-bound mode for global applications (SNP-02, v1.4) | new ER-65 "Global applications: `sys_package`-bound mode" (v1.4) | 8 |
| R-04 | Tracked-vs-data classification in the push summary; live `sys_update_xml` count in the ER-28 plan (SNP-03) | ER-37 (extends), ER-28 (extends) | 1.5 + owner |
| R-05 | `--allow-schema-change` guard for `sys_dictionary` type/length/reference changes (SNP-04) | new ER-66 "Data-model schema guard" | 2 |
| R-06 | "Not covered" section in COMPATIBILITY.md: attachments, images, `sys_app_file`, UIB snapshots, flows read-only, store apps, global apps (SNP-05) | ER-37 / ER-56 (extends) | 1 |
| R-07 | Document the lock as single-checkout; CAB wording "cross-developer safety = git + ER-07" (SNP-06) | ER-56 (extends) | 0.5 |
| R-08 | Role matrix per command from §3; `sn_cicd.sys_ci_automation`, `admin` where the platform demands it (SNP-07) | ER-37 (extends) | 1 |
| R-09 | `push --report <file>` JSON: instance, user, update set, per-record table/sys_id/action/result, timestamps (SNP-08) | ER-37 (extends) | 1.5 |
| R-10 | Fix `TROUBLESHOOTING.md:64` (SNP-09) | ER-56 (extends) | 0.25 |

## 9. Open questions for the owner

- Are global custom applications in the v1.3/v1.4 target market at all? If yes, R-03 is the
  largest single item this review adds; if no, R-02 plus a COMPATIBILITY row closes SNP-02.
- Should a record without a baseline be refused by default (push only what the guard can
  protect) or pushed with the warning R-01 proposes? The report assumes warn-and-push for the
  upgrade path, refuse under `--ci`.
- Is the `updateSetForScope<sys_id>` preference name verified on Yokohama (ER-08 landed against
  mocks)? It is the one platform assumption every update-set claim rests on; one `sys_user_preference`
  query on the vendor instance settles it (ER-28, L-list).

## 10. Handling notes

- Read-only review: no tracked file was modified, no `npm` command, no `npm run check`, no
  instance or network call. Every line reference was printed with `sed -n`/`grep -n` at `3086f15`.
- PLAUSIBLE marks platform behaviour the code assumes but does not test: update-set capture of
  Table API writes and deletes, `sys_package` ownership of global-app records, dictionary-engine
  side effects of REST writes, `sys_policy` refusal for store apps. ER-28's live run is where they
  become CONFIRMED.
- Numbers in this report come from the commands named next to them; no test or coverage count was
  taken.
