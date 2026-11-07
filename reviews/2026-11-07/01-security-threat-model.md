# Security threat model — analysis 2026-11-07

| | |
|---|---|
| Subject | `main` at `3086f15` (syncrona 1.2.0) |
| Date | 2026-11-07 |
| Lens | STRIDE across five trust boundaries: CLI write paths, MCP approval/guardrails/audit, credential store and the files `init`/`mcp` write, secrets in diagnostics and errors, supply chain where new since OPS-01…11 / SEC-01…15 |
| Score | 7.5 / 10 |
| Method | Static read only (`sed -n`, `grep`, `wc`). No instance calls, no network, no install, no gate run. Every `path:line` below was printed and is marked CONFIRMED; inference is marked PLAUSIBLE. |
| Disclosure note | Issue classes, files and fixes only. No request payloads or attack strings are recorded. |

## 1. Summary

The P0 work of 2026-10-29 holds up under a threat-model reading. The credential store validates
IV, tag and hex strictly before decrypting (`credential-store/src/index.ts:401-426`), `.env` is
written 0600 and gitignored (`envFile.ts:108-141`), the diagnostic log is 0700/0600 and rotated
(`Logger.ts:28-29`, `:50-53`), instance errors surface only status and headers
(`snClient.ts:191-193`, `:226-240`), every tool result passes one redaction and fencing choke point
(`index.ts:280`, `:330`), guardrails fail closed when unreadable (`toolService.ts:126-135`),
`run_node_code` is refused unless `allowFullNodeAccess` (`workspaceHandlers.ts:445-459`), child
processes get a scrubbed environment (`:86-122`, `:395-402`), and every workflow action is
SHA-pinned with `permissions:` blocks and `persist-credentials: false`.

What this review adds is the **LLM → local host** boundary that the earlier reviews treated
implicitly. The server's policy inputs (`sync.mcp.guardrails.json`, `sync.config.js`), its secrets
file and its audit state all live as plain files in the workspace or the user's home, writable by
the same OS user the approved exec tools run as. One approved exec call can therefore relax policy,
plant code the server `require`s, or re-chain the audit log. None of the nine findings is HIGH;
together they say that approval is a one-shot gate while the files it protects are standing state.
`deploy` is the one CLI write path that still has none of the ER-07/ER-08 guards.

## 2. Threat model

| Asset | Threat (STRIDE) | Existing control | Gap | Plan |
|---|---|---|---|---|
| Instance records in app scope | T: stale overwrite, out-of-scope write | read-before-write + scope check `pushGuard.ts:181-203`; update-set guard `updateSetGuard.ts:30-53`; lock `pushCommand.ts:1140-1148`; checkpoint fingerprints `:1106-1107` | `deploy` bypasses all of it (`commands.ts:561`); conflict check silently off without `baselineInstance` (`pushGuard.ts:51-54`, `:133`) | SEC2-05, SEC2-06 → ER-54 |
| Instance records (deletion) | T/D: mass delete | 25 / 20 % limit, git-deleted only, exit 130 on decline (`pushCommand.ts:839-855`, `:1162-1175`) | prune conflict-blind (CORE-01, known) | ER-54 |
| Local files no record claims | D: wrong prune | HEAD-blob match only, containment, root refusal (`repairCommand.ts:476-506`, `:42-47`, `:692-696`) | — | — |
| MCP guardrail policy | T/E: relax `allowExecTools`, `allowFullNodeAccess`, `allowedScopes` | fail closed on unreadable file (`toolService.ts:126-135`) | file re-read per call from the workspace, no integrity pin (`:113-124`, `runtimeConfig.ts:48`) | SEC2-02 → new ER-60 |
| MCP server process | E: code execution in-process | `run_node_code` gate (`workspaceHandlers.ts:445-459`) | `sync.config.js` `require`d per request (`workspaceLayout.ts:71-73`); `sync_fluent_build` runs adapter code in-process with no exec gate (`safetyPolicy.ts:109-114`) | SEC2-02, SEC2-04 → ER-60, ER-55 |
| Human approval decision | R/S: approver misled about payload | elicitation with summary (`humanApproval.ts:121-142`) | script shown to 200 chars, total 400, no digest (`:54-55`, `:133`, `:139-140`); audit keeps `<script:N chars>` (`audit.ts:533-534`) | SEC2-03 → ER-55 |
| Session state (scope, update set) | T: silent retarget | MUTATING_TOOLS list (`safetyPolicy.ts:91-119`) | approval needs `confirmDestructive === true` (`humanApproval.ts:75`); these tools take no such arg | SEC2-04 → ER-55 (SEC-12) |
| Instance credential | I: disclosure to the model | denylists `workspacePathPolicy.ts:13-49`; credential-table denylist `toolOutputProtection.ts:187-219`; redaction `:140-149` | `.syncrona-mcp/secrets.json` may hold `SN_PASSWORD` (`servicenowCore.ts:733-735`) and is outside both denylists | SEC2-01 → ER-55 |
| Instance credential at rest | I: file leak via git | `.env` gitignored by `init`/`login` (`wizard.ts:272`, `authCommands.ts:474`) | `.syncrona-mcp/` and `<config>.bak` never added to the project's `.gitignore` (`mcpCommand.ts:289-292`) | SEC2-01, SEC2-09 → ER-51 |
| Credential store key | I: derivable key | keychain default, env override (`credential-store/src/index.ts:209-220`, `:363-378`) | machine-key fallback (SEC-06, known); key source not shown by `status` (CORE-07, unchanged) | ER-25 |
| Audit log | R: repudiation / re-chaining | HMAC chain + out-of-band high-water (`audit.ts:148-154`, `:156-160`) | high-water is unkeyed JSON (`:214-232`); key falls to machine key or sha256 (`:113-141`); exec tools run as the same user | SEC2-08 → ER-25 |
| Model context | S: prompt injection via instance text | fence for all but TRUSTED_OUTPUT_TOOLS (`toolOutputProtection.ts:44-57`, `:160`) | error results are never fenced (`:160`) | SEC2-07 → ER-55 |
| Diagnostic output | I: secrets in logs | no body in error messages (`snClient.ts:191-193`); `--debug-credentials` prints presence only (`diagnosticsCommands.ts:248-289`) | diagnostic log has no redactor (SEC-10, known) | ER-25 |
| Release artefacts | T: supply chain | SHA pins, `permissions:`, `persist-credentials: false` | `NPM_TOKEN` publish (`release.yml:35`, `:144`; SEC-07, known) | ER-41 |

## 3. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| SEC2-01 | MEDIUM | CONFIRMED | `.syncrona-mcp/secrets.json` may carry the instance password, yet it is outside the read-only path denylist and is never gitignored for the user's project | `servicenowCore.ts:719-720` resolves `SYNCRONA_SECRETS_FILE` or `.syncrona-mcp/secrets.json`; `:733-735` reads `SN_PASSWORD`; the error text at `:836-839` and `:941-949` recommends the file. `workspacePathPolicy.ts:13-21` lists `.syncrona` but not `.syncrona-mcp`; `:24-38` lists `credentials.json` but not `secrets.json`. `ensureGitignored` is called only for `.env` (`wizard.ts:272`, `authCommands.ts:474`); the repo's own `.gitignore:89` ignores `.syncrona-mcp/` but nothing writes that into a user project | A read-only `run_workspace_command` on the file runs without confirmation; the content then depends on `redactBlockText` (`toolOutputProtection.ts:140-149`) catching the key (PLAUSIBLE, `CREDENTIAL_KEY` at `:63-64`). The audit log in the same directory is readable the same way. A user who follows the error text and commits the directory ships the password |
| SEC2-02 | MEDIUM | CONFIRMED facts, PLAUSIBLE chain | Policy and config are plain workspace files re-read on every call; one approved exec call makes the relaxation permanent | `toolService.ts:113-124` `readFileSync` of `sync.mcp.guardrails.json` per call, absent → permissive default (`:115-119`); `workspaceLayout.ts:71-73` deletes the require cache and `require`s `sync.config.js` per request; `run_node_code` full mode (`workspaceHandlers.ts:445-478`) and exec-class `run_workspace_command` (`:384-410`) run as the server's OS user; no digest or mtime pin of either file exists (grep `integrity|pin|sha256|createHash|mtime` in `toolService.ts`, `policyConfig.ts`, `workspaceLayout.ts` hits only the audit-integrity status variable at `toolService.ts:69-72` and a cache comment at `workspaceLayout.ts:68`) | A single human-approved exec call can set `allowExecTools`/`allowFullNodeAccess`, widen `allowedScopes`, or drop code into `sync.config.js` that executes inside the server process with the unscrubbed environment on the next call. Approval was granted once; the effect is standing |
| SEC2-03 | MEDIUM | CONFIRMED | The approver sees at most 200 characters of a script and 400 of the call; the audit keeps only the length | `humanApproval.ts:54-55` `SUMMARY_MAX_CHARS = 400; SCRIPT_PREVIEW_CHARS = 200;`, `:133` `.slice(0, SCRIPT_PREVIEW_CHARS)`, `:139-140` clip; `audit.ts:533-534` replaces the script by `<script:${v.length} chars>` | A payload whose destructive part sits past the preview is approved on its prologue and cannot be reconstructed from the audit afterwards (extends SEC-09 R-09). `push --prune --allow-mass-delete --force` through `run_workspace_command` is classified like a bare `push` (`safetyPolicy.ts:399-418`, `:49-56`); the flags reach the approver only as raw argv in the clipped summary |
| SEC2-04 | MEDIUM | CONFIRMED | Mutating tools without a `confirmDestructive` argument never elicit, and `sync_fluent_build` runs project code in-process with no exec gate | `humanApproval.ts:71-75` `if (args.confirmDestructive !== true) return null;`; `safetyPolicy.ts:91-119` MUTATING_TOOLS includes `sync_set_scope`, `sync_set_update_set`, `sync_prepare_session`, `sync_refresh`, `sync_fluent_build` (`:109-114`: "executes the project's installed adapter and build-time code in-process with the server's full environment"); grep `allowExec|getEffectiveAllow|requiresExecOptIn|approval|confirm` in `handlers/fluentHandlers.ts`: no match | Retargeting the session to another scope or update set, or running an installed adapter's build code with the server's full environment, needs no human decision. Extends SEC-12 / R-12; the Fluent angle is new |
| SEC2-05 | MEDIUM | CONFIRMED | `deploy` writes with none of the push guards | `commands.ts:561` `const pushResults = await AppUtils.pushFiles(appFileList);` (no guard argument); `pushPipeline.ts:808-813` documents that `deploy` passes no guard; `:821` `guard ? await guardBeforePush(...) : new Map()`; grep `updateSet|allowDefault|acquireLock|Lock(` in `commands.ts`: no match; `:518-523` `--ci` skips the overwrite confirmation | No read-before-write, no scope re-check, no update-set guard, no lock. A `deploy --ci` against the wrong instance or into a Default/foreign update set is a silent overwrite. Extends ER-54 (CORE-03 named `dev`; `deploy` is the same class of door) |
| SEC2-06 | LOW | CONFIRMED | Conflict detection switches off silently | `pushGuard.ts:51-54` `baselinesApply` requires `manifest.baselineInstance === client.instanceHost`; `:133` `checkConflicts = !options.force && baselinesApply(...)`; `:134-140` warns only when a *different* `baselineInstance` is present; `:193-203` refuses only when `typeof local.sys_mod_count === "number"`; `pushPipeline.ts:582-584` acknowledges the overwrite | A manifest from before ER-07, or a record without a numeric baseline, is pushed as if no one had touched it, with no message that the guard was inactive. Extends ER-54 |
| SEC2-07 | LOW | CONFIRMED | Error results are redacted but never fenced | `toolOutputProtection.ts:160` `const fence = response.isError !== true && !TRUSTED_OUTPUT_TOOLS.has(toolName);`; `index.ts:328-333` routes thrown errors through the same function | An instance error body that echoes record text (a failed script's output, a validation message quoting a field) reaches the model as plain, unfenced text. Extends SEC-04 / ER-04 |
| SEC2-08 | LOW | CONFIRMED | The audit chain's anchor is unkeyed and the key is recomputable under the default; approved exec tools run as the same user | `audit.ts:214-232` `readHighWater` parses plain JSON `{seq, hash, prefix}`; `:234-255` writes it 0700 with a warning on failure; `:113-141` key from `SYNCRONA_STORE_KEY` → `getStoreKey()` (keychain or machine key) → `null`; `:148-154` plain sha256 when null; `:98-110` states the limit; `:30` keeps 5 `.corrupt.` files | After SEC2-02 or any approved exec, the model's own process can rewrite log, chain and anchor consistently. SEC-09 named the weak key; the new angle is that the writer the chain is meant to detect is the server's own tool path. Extends ER-25 |
| SEC2-09 | LOW | CONFIRMED | `mcp` auto-configure leaves `.bak` copies of client configs in the workspace | `mcpCommand.ts:289-292` `backupPath = \`${mcpConfigPath}.bak\`` then write; `:541` tells the user; no `.gitignore` handling in the file (grep: none) | `.vscode/mcp.json` / `.mcp.json` of other servers may hold tokens; the backup is a second, untracked-by-policy copy. New vs SEC-11 (which covered the global-config direction) |

Known and unchanged, not re-reported: SEC-06 machine-key fallback (`credential-store/src/index.ts:432-445`), SEC-07 `NPM_TOKEN` publish, SEC-10 unredacted diagnostic log, MCP-03 approval degrades to allowed without elicitation (`humanApproval.ts:207-220`), CORE-07 key source silent — `getStoreKeySource()` exists (`:380-383`) but `printCredentialDiagnostics` (`diagnosticsCommands.ts:248-289`) does not call it; `ROADMAP.md:373` says `status`/`doctor` print the key source, which the code at `3086f15` does not yet do.

## 4. Detailed findings

### SEC2-01 — the secrets file is a blind spot of the path policy

The path policy was built for `.env`, SSH, cloud and the CLI's own `.syncrona` directory. The MCP
runtime's own `.syncrona-mcp/` directory came later and holds `secrets.json`, which the server reads
for `SN_PASSWORD`, plus the audit log. **Fix:** add `.syncrona-mcp` to `SECRET_DIRECTORIES` and
`secrets.json` to `SECRET_FILE_NAMES`; honour `SYNCRONA_SECRETS_FILE` in `isSecretPath`; have
`writeMcpSecretsConfig` call `ensureGitignored(workspaceRoot, ".syncrona-mcp/")`; drop the
`SN_PASSWORD` key from the file's contract (ER-51 already moves login secrets out of `.env`) or state
in the error text that the file is for the instance name only. ER-55 (policy) and ER-51 (file).

### SEC2-02 — standing state behind a one-shot gate

Approval protects the call, not what the call leaves behind. The server trusts two files on every
request and never pins them. **Fix:** at start-up record a SHA-256 of `sync.mcp.guardrails.json` and
`sync.config.js`; on each call compare, and on a change refuse every mutating and exec tool with a
`POLICY_CHANGED` error until the operator restarts the server (an explicit acknowledgement). Log the
old and new digest to the audit. Optionally let the guardrails file live outside the workspace
(`SYNCRONA_MCP_GUARDRAILS_FILE`) so an exec-class call cannot reach it. New item ER-60.

### SEC2-03 — approve what you can see

**Fix:** include `sha256:<digest>` and the byte length of the full script (and of the full argv for
`run_workspace_command`) in the elicitation text, keep the preview, and write the same digest to the
audit so a decision can be matched to a payload later. Flag-aware summaries for `push`: name
`--prune`, `--force`, `--allow-mass-delete`, `--allow-default-update-set` explicitly. ER-55; this is
R-09 of 2026-10-29 with the approval side added.

### SEC2-04 — session-mutating and build tools outside the approval class

**Fix:** `classifyApproval` should classify by tool, not by argument: `sync_set_scope`,
`sync_set_update_set`, `sync_prepare_session`, `sync_refresh` as `destructive` (elicited once, with
the target in the summary), `sync_fluent_build` as `exec` and subject to `getEffectiveAllowExecTools`
because it executes installed project code in-process. ER-55 (SEC-12 follow-through).

### SEC2-05 / SEC2-06 — deploy and the silent guard

`deploy` targets an instance the baselines may not describe, which is exactly why it needs the
scope re-check and the update-set guard more than `push` does. **Fix:** pass a guard with
`force: false` and let `baselinesApply` return "no baselines, scope check only" explicitly; run
`updateSetRefusal` and take the collaboration lock in `deployCommand`; when `--ci` is set, print one
line that names the target host and the update set. For SEC2-06, print a WARN whenever
`checkConflicts` is false for a reason other than `--force`, and refuse under `--ci` unless
`--no-baseline` is passed. ER-54.

### SEC2-07 / SEC2-08 — fencing and the audit anchor

Fence error content with the same marker as results; errors are instance text too. For the audit,
HMAC the high-water marker with the chain key and write it only when a strong key is active;
otherwise log once at start that the chain is unkeyed. Add to `SECURITY.md:197-200` that the log is
evidence against an honest client, not against an approved exec tool. ER-55 and ER-25.

## 5. Recommendations

| # | Recommendation | Item | Est h |
|---|---|---|---|
| R-01 | `.syncrona-mcp` / `secrets.json` / `SYNCRONA_SECRETS_FILE` in the path denylist; `init`/`mcp` gitignore `.syncrona-mcp/` and `*.bak`; retire `SN_PASSWORD` in `secrets.json` (SEC2-01, SEC2-09) | ER-55 + ER-51 | 1.5 |
| R-02 | Start-up digest pin of `sync.mcp.guardrails.json` and `sync.config.js`; refuse mutating/exec tools on change; optional out-of-workspace guardrails path (SEC2-02) | new ER-60 | 2 |
| R-03 | Digest + length of the full payload in the elicitation and the audit; flag-aware `push` summary (SEC2-03) | ER-55 | 1.5 |
| R-04 | Tool-keyed approval class for the five `confirmDestructive`-less mutating tools; `sync_fluent_build` as exec class (SEC2-04) | ER-55 | 1.5 |
| R-05 | `deploy`: guard with scope check, update-set guard, lock, `--ci` target line (SEC2-05) | ER-54 | 2 |
| R-06 | Explicit WARN / `--ci` refusal when conflict detection is inactive (SEC2-06) | ER-54 | 1 |
| R-07 | Fence error results (SEC2-07) | ER-55 | 0.5 |
| R-08 | Keyed high-water marker; start-up notice for an unkeyed chain; `SECURITY.md` statement of the audit's threat model (SEC2-08) | ER-25 | 1 |

Total new work: **11 h** (ER-54 3 h, ER-55 5 h, ER-25 1 h, ER-60 2 h). CORE-07 surfacing stays in
ER-25 as already planned; `ROADMAP.md:373` should be corrected until it lands (ER-56).

## 6. Open questions for the owner

- Should `.syncrona-mcp/secrets.json` keep accepting `SN_PASSWORD` at all, or carry the instance
  name only (which is what `mcpCommand.ts:545` already prints)? The plan assumes instance-name only.
- When the guardrails file changes under a running server, refuse until restart (strict) or re-elicit
  once with the diff (convenient)? The plan assumes refuse-until-restart.
- Is `sync_fluent_build` an exec-class tool (needs `allowExecTools`) or a destructive one (elicit
  only)? It runs installed project code in-process, so the plan assumes exec.
- May `deploy --ci` run without an update set check when the target has no app scope match (a
  first install)? The plan assumes refuse-with-flag, matching `push`.

## 7. Handling notes

- `docs/SECURITY.md` does not exist; the policy document is the root `SECURITY.md` (316 lines by
  `wc -l`). Its `:39` ("obfuscation-grade fallback") and `:262-264` ("0 vulnerabilities, 2026-08-25")
  are already covered by OPS-10 / ER-56.
- Counts that appear here come from commands run on `3086f15`: 8 tools declare `outputSchema`
  (`grep -c outputSchema toolSchemas.ts`), 12 tools are in `TRUSTED_OUTPUT_TOOLS`
  (`toolOutputProtection.ts:44-57`), 5 is `DEFAULT_AUDIT_MAX_CORRUPT` (`audit.ts:30`).
- Not verified: live instance behaviour; whether `redactBlockText` catches every key form in
  `secrets.json` (PLAUSIBLE only); keychain behaviour on Windows and headless Linux; whether any
  MCP client in use supports elicitation (MCP-03 context).
- No attack strings, request payloads or file contents of a secret-bearing file were recorded in
  this report or anywhere in the repository.
- This review reads the LLM → host boundary; it does not re-audit the 2026-10-29 or 2026-11-01
  items whose evidence is unchanged (SEC-06, SEC-07, SEC-10, MCP-01…03, CORE-01…04, CORE-07).
