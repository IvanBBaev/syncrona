# Write safety and migration

## Before upgrading

1. Select the intended ServiceNow instance and application. For deployment, select
   an in-progress update set owned by that application, other than Default.
2. Keep local changes in version control. Check the target record and reconcile
   any instance edits before overwriting or deleting it. A manifest created on a
   different host cannot establish whether the target has changed.
3. For MCP writes and code execution, use a client that supports form
   elicitation. Remove obsolete approval switches from operator configuration.

## CLI behavior

| Operation | Check before writing | If modification counters cannot be compared |
| --- | --- | --- |
| `push` (tracked records) | Workspace lock, update set, remote record, scope and conflict checks | Warn and allow PATCH |
| `dev` | Same checks for each batch. Retry on lock contention | Warn and allow PATCH |
| `deploy` | Same lock, application update set and record checks, no force override | Warn and allow PATCH, including in CI |
| `push --prune` | Git deletion evidence, selection and volume checks, scope and conflict checks, then a second preflight of approved deletions | Refuse deletion unless explicitly forced |

The record guard compares `sys_mod_count` with the manifest for that instance.
For PATCH, a returned scope must match. Tables without a scope column can omit
it. DELETE always requires a matching scope. A successful guarded PATCH saves
the returned counter when available without replacing another host's baselines.

### Dictionary updates

For existing `sys_dictionary` records, review the `schema-change` rows in
`push --dry-run` before using `push --allow-schema-change` on the selected
files. This covers type, reference and maximum length, even when no baseline
exists. Watch mode, deployment and `--force` cannot grant this approval.
See [editing a data model](DATA_MODEL.md#editing-and-pushing).

### Deployment

```sh
npx syncrona build --diff main
npx syncrona deploy --ci --dry-run
npx syncrona deploy --ci
```

The preview shows the selected records' count and target. It does not acquire
the write lock or certify that the update set and records will pass preflight.
A real CI deploy prints its target, skips interactive prompts and uses the diff
manifest if present. An empty diff is a no-op. No diff manifest selects the full
build. A busy lock or refused update set stops the deployment with exit 1.
A refused record fails the command but other eligible PATCHes may succeed.
Resolve the reported conflict and rebuild before retrying.

### Deletion

```sh
npx syncrona push --diff main --prune --dry-run
npx syncrona push --diff main --prune
```

Review the planned records and the target before confirming. A refusal in the
initial deletion plan holds every deletion, even when there are no PATCHes.
A refusal in the PATCH preflight also holds every deletion. A 404 during
initial discovery is ambiguous. That record is skipped and stays in the manifest.

The CLI rechecks only approved deletions after the prompts and creation phase.
If a record has changed, left scope or become unreadable at this stage, no
DELETE is sent. `--force` explicitly overrides missing or changed counters
for the whole push, including PATCHes. It cannot authorize a different scope.
`--allow-mass-delete` changes the volume and CI selection rules only.

These checks are optimistic. A write can race the final read. DELETE requests
are sequential and independent. A later request failure does not roll back an
earlier success or a record created before the final preflight. Inspect the
reported results and compare the manifest with the instance before retrying.

## MCP clients

A destructive, host-execution or instance-execution call requires an explicit
approval for that call. Without form elicitation the server returns
`APPROVAL_REQUIRED`. Declining or cancelling returns `APPROVAL_DECLINED`.
An error or timeout returns `APPROVAL_UNAVAILABLE`. Existing execution opt-ins,
scope policies and production restrictions still apply. Read-only calls and
effective dry runs do not request approval.

Neither `confirmDestructive`, `requireHumanApproval: false` (including per
environment) nor `SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL=0` replaces approval.
Use a trusted client that presents the request to a person. The server sees
the client's response and cannot independently verify who answered.

## Regression checks

After building the workspaces, run `npm run test:core` and `npm run test:mcp`.
The core suites cover mixed deletion plans, stale counters, scope changes,
lock release and deployment against a local HTTPS Table API fake. The MCP
suites exercise clients with and without form elicitation over stdio.
Use `npm run check` for the full repository gate.

## Push report

```sh
npx syncrona push --diff main --prune --dry-run
npx syncrona push --diff main --prune --report change-123.json
```

Choose a new private path outside source control. The real push opens it
exclusively with mode 0600. The preview creates no report. A refused or
interrupted push may leave an empty or incomplete file. Always check the
exit status and verify the selected update set after the run.

Schema version 1 includes the selected update-set ID, the number of failed
creation operations and a records array with method, table, sysId, outcome
and classification. Successful new records appear as POST and adopted
records as PATCH. Failed creation attempts without an ID contribute to
the aggregate count. No field contents or raw API errors are included.

Reporting reads the hierarchy in `sys_db_object` once per distinct table
and follows its parents. Metadata descendants are potential capture
candidates, data rows need separate promotion, and unknown means there
was insufficient evidence. Confirm actual capture on the instance.
A failed operation can reflect a local persistence error after a remote
write. Never replay a batch from the report alone.
