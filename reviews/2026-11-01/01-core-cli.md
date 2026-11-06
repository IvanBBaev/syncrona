# Core CLI and shared libraries — holistic analysis 2026-11-01

| | |
|---|---|
| Lens | Push safety after ER-07/ER-08, command exit contract, credential handling, package boundaries |
| Date | 2026-11-01, line references re-checked 2026-11-06 at `3462922` |
| Scope | `packages/core`, `packages/credential-store`, `packages/sn-transport`, `packages/redaction`, `packages/jira`, `packages/types` |
| Method | Static read of the push, dev, auth and MCP command paths and their tests; the local gate run recorded in [`00-current-state.md`](00-current-state.md) §2. No instance calls. |
| Not verified | Behaviour against a live instance (ER-28 is still blocked); Windows keychain behaviour. |

## 1. Score: 7.5 / 10

The core is in good shape: 3,362 jest tests at 99 % line coverage, dependency-cruiser boundaries
with 0 violations, property tests on the manifest and sanitizer, and the ER-07/ER-08 work gave
`push` the two guards the 2026-10-29 review asked for (read-before-write concurrency and the
update-set check). The remaining findings are the edges those guards do not yet cover, and an exit
contract that is still inconsistent across commands.

## 2. Strengths

- **Read-before-write push guard** (`packages/core/src/pushGuard.ts`): every record is read back
  before a PATCH, compared with the stored baseline (`sys_mod_count`, `sys_updated_on`), and a
  record saved on the instance since the pull is refused unless `--force`. The TOCTOU window is
  documented in the file header (`pushGuard.ts:3-13`) rather than hidden.
- **Scope re-verification** on every write: a record outside the application scope is refused even
  with `--force`.
- **Update-set guard**: a session capturing into the application's Default set is refused unless
  `--allow-default-update-set`; a set of another application or one that is not in progress is
  always refused.
- **Fenced prune** (`--prune`): git-deleted tracked files only, 25-record / 20 % limit,
  `--allow-mass-delete` to lift it, confirmation unless `--ci`, and a declined delete cancels the
  run with exit 130 before anything is written (`pushCommand.ts:1171-1177`).
- **Checkpoint and resume**, collaboration lock (`pushCommand.ts:621`), redaction of logs through
  `@syncrona/redaction`, and an AES-256-GCM credential store with env → keychain → machine-key
  fallback (`credential-store/src/index.ts:363-378`).
- Shared option contract: `--dry-run` is either implemented or refused with an explanation, and a
  registry test enforces that every command states which side it is on.

## 3. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| CORE-01 | HIGH | CONFIRMED | `--prune` deletes without the concurrency guard and before the guard runs | `pushPipeline.ts:2221` reads only `getRecordScope()`; `pushCommand.ts:1272` (`pruneRecords`) precedes `:1283` (`pushFiles`, where the guard lives) | A record edited on the instance after the pull is deleted without the "saved since pull" refusal that protects updates; a declined or failing guard afterwards cannot undo the deletes |
| CORE-02 | MEDIUM | CONFIRMED | Baselines are saved once, at the end of the whole push | `pushPipeline.ts:840` `if (guard) await saveBaselines(client, pushed);` | A push that fails or is interrupted after some records were written leaves those records with stale baselines; the next push reports them as "saved on the instance since the pull" and demands `--force`, which then also overwrites genuine concurrent edits |
| CORE-03 | HIGH | CONFIRMED | `dev` watch mode pushes without the update-set guard, the collaboration lock or a preflight | `Watcher.ts:184` `pushFiles(buildables, undefined, { force: false })`; `devCommands.ts:15-31` | The guard that makes `push` CAB-safe is bypassed by the command developers run most; a watch session can capture into Default or into another application's set, and two developers can watch-push the same scope at once |
| CORE-04 | MEDIUM | CONFIRMED | The collaboration lock is taken after planning, not before | `pushCommand.ts:1140` after the plan and preflight reads | Two concurrent pushes both plan against the same instance state, then serialize on the lock; the second one pushes a plan that is already stale. The guard catches record-level conflicts, prune does not (CORE-01) |
| CORE-05 | MEDIUM | CONFIRMED | Declined prompts exit with different codes | `pushCommand.ts:1153` (overwrite declined → `return`, exit 0), `:1188` (`if (!proceed) return;`), `:1176` (delete declined → 130), `:1344` (Ctrl-C → 130) | A CI wrapper or the MCP `sync_push` tool cannot tell "the user said no" from "nothing to push"; the 130 contract introduced for prune and Ctrl-C does not cover the older prompts |
| CORE-06 | LOW | CONFIRMED | Hard `process.exit()` in command bodies | `authCommands.ts:405, 413, 446, 558, 629`; `mcpCommand.ts:511` | Skips the `finally` cleanup that `pushCommand.ts:1353-1355` deliberately preserves; makes the commands untestable in-process and inconsistent with the `process.exitCode` convention of the rest of core |
| CORE-07 | MEDIUM | CONFIRMED | Credential-store key source is silent | `credential-store/src/index.ts:363-378` `getStoreKey()` falls through env → keychain → `getMachineKey()` without telling the user which one was used | On a machine where the keychain is unavailable (CI runner, headless Linux, WSL without a secret service), secrets are encrypted with a derivable machine key and the user does not learn it; `status`/`doctor` do not report the key source |
| CORE-08 | LOW | CONFIRMED | Native Fluent type generation lives in core | `packages/core/src/fluentNativeTypes.ts` (583 lines) | The native engine is otherwise contained in `@syncrona/fluent`; this slice duplicates the package boundary the 2026-10-29 architect review asked to keep (ARCH-xx) and grows core, whose oversized files are already an open item (ER-29) |
| CORE-09 | LOW | PLAUSIBLE | Docs describe the pre-ER-07 push flow | `docs/ARCHITECTURE.md:126-150` push diagram has no guard, update-set, prune or baseline step | A contributor reading the architecture doc gets the 1.1-era flow; tracked as part of the docs-truth item in [`04-devops-docs.md`](04-devops-docs.md) |

## 4. Detailed findings

### CORE-01 — prune is conflict-blind and runs before the guard

`planRecordPrune` (`pushPipeline.ts` from `:2200`) classifies each candidate by a single
`getRecordScope()` call: a 404 becomes "unverified", a scope mismatch becomes "error", everything
else is "delete". It never reads `sys_mod_count` or `sys_updated_on`, so it cannot tell whether the
record changed on the instance after the pull. The deletes then run (`pushCommand.ts:1272`) before
`pushFiles` (`:1283`), which is where the read-before-write guard refuses stale updates. The order
also means a declined guard decision later in the run cannot restore what prune already deleted.

**Fix:** make prune read the full guard tuple and apply the same "saved since pull" refusal (with
`--force` as the override), and move the prune step after the guard's preflight so a refused push
deletes nothing. ER-54.

### CORE-02 — one baseline save for the whole push

`saveBaselines(client, pushed)` runs once after the last tier (`pushPipeline.ts:840`). If the push
stops midway (network error, a refused record in a later tier, Ctrl-C), the records already written
carry the new `sys_mod_count` on the instance while the local baseline still holds the old one. The
next push flags every one of them as a concurrent edit.

**Fix:** persist baselines per tier (or per batch of `pushConcurrency`), and on a refused or failed
run write the baselines for what was actually pushed. ER-54.

### CORE-03 — `dev` watch bypasses the guards

`Watcher.ts:184` calls `pushFiles` directly with `{ force: false }`. The read-before-write guard is
inside `pushFiles`, so individual record conflicts are still caught, but the update-set check, the
collaboration lock and the connection preflight all live in `pushCommand.ts` and are skipped. The
`dev` command's option set (`devCommands.ts:15-31`) has no `--allow-default-update-set` either, so
the watch session cannot even express the choice.

**Fix:** run the update-set guard once when the watcher starts and again when the session's current
set changes; take the collaboration lock for the lifetime of the watch; share the preflight with
`push`. ER-54.

### CORE-04 — lock after planning

The lock is acquired at `pushCommand.ts:1140`, after the plan and the preflight reads. Moving it
before planning costs one extra round trip but closes the plan-then-serialize window. ER-54.

### CORE-05 — exit contract for declined prompts

The 130 convention (`pushCommand.ts:1172-1177`, `:1338-1346`) should apply to every "the user
declined" exit: overwrite (`:1153`), the `--create` adoption prompt (`:1185-1188`), and the
equivalents in `deploy`, `download`, `repair` and `fluent`. ER-54 (push) with the other commands as
follow-ups in the same item.

### CORE-06 — hard `process.exit`

Replace the six `process.exit()` calls with `process.exitCode = n; return;`, which lets the
registry's `finally` blocks run and makes the commands testable in-process. ER-54.

### CORE-07 — silent key source

`getStoreKey()` should report the source it resolved to, and `status`/`doctor` should print it
("credential store key: keychain | env | machine key (derivable)"). Whether the machine-key fallback
should require an opt-in is an owner decision already attached to ER-25 (credential UX); this review
only adds the surfacing. ER-25 note.

### CORE-08 — `fluentNativeTypes.ts` in core

Move it into `@syncrona/fluent` behind the adapter port that the rest of the native engine already
uses; core keeps the CLI wiring only. D10 keeps native-engine work out of v1.3.0, so this is
scheduled for v1.4 in ER-58.

## 5. Recommendations

| # | Recommendation | Item | Est h |
|---|---|---|---|
| R-01 | Conflict-aware prune after the guard preflight (CORE-01, CORE-04 ordering) | ER-54 | 3 |
| R-02 | Per-tier / per-batch baseline persistence with failure-path save (CORE-02) | ER-54 | 2 |
| R-03 | `dev` preflight: update-set guard, lock, connection check (CORE-03) | ER-54 | 2.5 |
| R-04 | Unified 130 exit for declined prompts; replace hard `process.exit` (CORE-05, CORE-06) | ER-54 | 1.5 |
| R-05 | Surface the credential-store key source in `status`/`doctor` (CORE-07) | ER-25 (note) | — |
| R-06 | Move `fluentNativeTypes.ts` into `@syncrona/fluent` (CORE-08) | ER-58 | 1.5 of 6 |
| R-07 | Redraw the push diagram with the guard steps (CORE-09) | ER-56 | 0.5 of 4 |

## 6. Open questions for the owner

- Should prune honour `--force` the same way updates do (overwrite a concurrent edit), or should a
  concurrently edited record never be deleted by prune at all? The plan assumes the former for
  symmetry; the stricter rule is a one-line change.
- Should `dev` refuse to start when the session captures into Default, or warn once and continue
  (the mode is interactive by nature)? The plan assumes refuse-unless-flag, matching `push`.
