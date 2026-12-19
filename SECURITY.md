# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately — **do not open a public
issue** for security reports. Use GitHub's "Report a vulnerability" (Security
Advisories) on the repository, or contact the maintainer directly. We aim to
acknowledge reports within a few business days.

When reporting, include: affected version, reproduction steps, and impact.

## Supported versions

SyncroNow AI is on the stable `1.x` line and follows semantic versioning (see
[docs/VERSIONING.md](docs/VERSIONING.md)).

| Version | Supported |
|---|---|
| Latest `1.x` minor (currently `1.2`) | ✅ bug and security fixes |
| The previous `1.x` minor | ✅ security fixes only, until the next minor ships |
| Older `1.x` minors, and every `0.x` pre-release | ❌ upgrade to the latest minor |

Fixes ship as a new patch release of the supported minor; there are no
backports to unsupported lines.

## Data handling

SyncroNow AI is a developer tool that talks to your ServiceNow instance. You should
understand what it touches:

- **Credentials.** The CLI authenticates to ServiceNow. Credentials come from
  (in precedence order) `--instance-profile` env vars, plain `SN_*` env vars / a
  project `.env`, or the global credential store written under `~/.syncrona/`.
  Run `syncrona status --debug-credentials` to see which source is used.
- **At-rest protection.** The credential store encrypts files (AES-256-GCM). The
  key is resolved as: `SYNCRONA_STORE_KEY` (explicit) > the **OS keychain**
  (default; macOS Keychain / Windows Credential Manager / libsecret via the
  optional `@napi-rs/keyring`, opt out with `SYNCRONA_USE_KEYCHAIN=0`) > a legacy
  machine-derived key (obfuscation-grade fallback when no keychain is available).
  Prefer the keychain or an explicit key; treat the machine as the trust boundary
  for the fallback. For CI/shared environments use `SYNCRONA_STORE_KEY` from a
  secrets manager. See the "Credential storage security" section in the core README.
- **Transport.** Authentication uses HTTP Basic auth over HTTPS by default, and
  every ServiceNow inbound REST auth method is supported in **both** the CLI and
  the MCP server — selected with `SN_AUTH_METHOD`, or adopted from the stored
  profile saved by `syncrona login` when the environment supplies no auth
  material (env always wins; a stored profile for a different instance is
  ignored, failing closed to Basic-from-store). Mutual TLS is the one env-only
  exception: cert/key paths are never read from the store in either client.
  (See the README authentication table):
  - **OAuth 2.0** — password, client-credentials, and JWT-bearer grants. All
    exchange at `oauth_token.do` for a short-lived Bearer token (refreshed on
    expiry/401). JWT-bearer signs an RS256 assertion with the key at `SN_JWT_KEY`.
    Tokens are held in memory per process and **never written to disk**.
  - **Inbound REST API key** — `SN_API_KEY` sent as a header (default
    `x-sn-apikey`, override `SN_API_KEY_HEADER`).
  - **Pre-issued bearer token** — `SN_BEARER_TOKEN`, read from the environment
    only: never written to the credential store, never logged, never refreshed.
  - **Injected UI session (Fluent tier)** — `SN_SESSION_COOKIE` /
    `SN_SESSION_TOKEN`, read from the environment only and handed to the
    ServiceNow SDK as is: never written to the credential store, never logged,
    never renewed. A session cookie is a full browser session for its user, so
    treat it like a password and keep it out of shell history and committed
    `.env` files.
  - **Mutual TLS** — client certificate/key at `SN_CLIENT_CERT` / `SN_CLIENT_KEY`
    (optional `SN_CLIENT_KEY_PASSPHRASE`), applied at the TLS layer and
    combinable with any of the above.

  Key material for JWT-bearer and mTLS is referenced **by path** and read at
  request time — it is never copied into the encrypted credential store or logs.
  Use a dedicated least-privilege integration user/credential and rotate it if a
  credential file, API key, or private key may have been exposed. (The MCP
  server's legacy `sys.scripts.do` fallback reuses the same `Authorization`
  header — whichever auth method is configured — and the same mTLS/proxy
  dispatcher as the primary REST path; it is a best-effort last resort — see
  CR22.)
- **What is read/written.** SyncroNow AI reads scoped-application source/metadata
  from the instance and writes it to local files; `push`/`deploy` write code
  back to the instance (with a confirmation prompt unless `--ci`). The MCP
  server reads metadata for analysis and keeps an audit log under
  `.syncrona-mcp/` (with secret redaction — the detectors live in
  `@syncrona/redaction`, a package that imports nothing, so every consumer asks
  the same code whether a key name or a value is credential material, and an
  oversized value is redacted rather than skipped).
- **Opt-in diagnostic log.** The CLI does not write logs to disk by default.
  Setting `SYNCRONA_DIAGNOSTIC_LOG=1` appends CLI output to
  `~/.syncrona/logs/cli.log` (size-bounded with rotation) for support — it
  redacts entire messages flagged by the shared secret detector. Log files
  use mode 0600. Heuristics can miss sensitive content. Keep logging off by
  default and review logs before sharing them.

### Audit integrity limits

Audit records use a chain of hashes. A separate high-water marker binds
the file path, last sequence, hash and legacy prefix. An available key adds
HMAC authentication. A startup warning identifies an unkeyed chain.
A machine-derived key is reproducible by someone with the machine details.
Use the OS keychain or a secret-managed random key for stronger assurance.
Legacy unsigned markers are logged and upgraded on the next append.
Local checks cannot establish completeness after deletion of both files,
rollback of both files to an earlier valid pair, downgrade to legacy state
or compromise of the key. Forward audit evidence to independent storage.

The MCP ServiceNow transport requires HTTPS except for numeric loopback
addresses used by local simulators. A strong credential key never silently
falls back to machine-derived decryption. See the [migration steps](README.md#credential-storage-security).

## AI / MCP data flow

The MCP server is the feature that lets an AI assistant analyze your ServiceNow
scope. Understand the trust boundary it creates — this is **separate** from the
credential/transport story above:

- **What leaves the instance.** When an MCP client (an LLM application) calls a
  SyncroNow AI tool, the tool returns ServiceNow data to that client — scoped
  application source code, dictionary/metadata, query results, dependency and
  impact graphs, and script-analysis output. Whatever a tool returns is visible
  to the connected AI application.
- **Where it then goes is outside SyncroNow AI's control.** The MCP **client**
  (e.g. Claude Desktop, an IDE assistant, a custom agent) forwards that data to
  **its** LLM provider. SyncroNow AI secures the link between your machine and
  your ServiceNow instance; it does **not** control what the LLM client does with
  the results afterward. Treat MCP tool output as **leaving your security
  perimeter** to whatever model/provider the client is configured with.
- **The boundary, explicitly:** `instance ⇄ SyncroNow AI MCP server` is yours to
  secure (auth, least privilege, audit). `MCP client ⇄ LLM provider` is governed
  by **your AI client's** data-retention, training, and residency policy — review
  it before connecting the server to instances holding regulated or sensitive data.
- **How to limit exposure.**
  - Point the MCP server only at instances/scopes whose code/metadata you are
    comfortable sending to an LLM (dev/test instances first).
  - Use an AI client backed by a model/provider with an acceptable data policy
    (e.g. a no-training/zero-retention enterprise tier, or a self-hosted/local model).
  - Tools that write records or execute code on the instance — `sync_push`,
    `sn_create_record`, `sn_execute_background_script`,
    `sync_create_script_include`, `sync_create_script_include_and_sync`,
    `sn_update_metadata_record`, `sync_run_atf_tests`, `sync_cicd_run` — require
    `confirmDestructive=true` in their schema (a `sync_cicd_run` that only
    resumes polling an existing `progressId` dispatches nothing and accepts `false`).
    That flag is set by the model, so it is advisory on its own: see
    [Human approval and instance code execution](#human-approval-and-instance-code-execution)
    for the gates a model cannot satisfy. **Not every mutating tool does.**
    `sync_set_scope`, `sync_set_update_set` (which can also create a missing
    update set) and `sync_prepare_session` change the integration user's current
    scope/update set on the instance with no confirmation flag, so an assistant
    can re-point the session unprompted; `sync_fluent_build` builds a local
    Fluent project with no confirmation flag — it never calls the instance, but
    it overwrites the project's `dist/` and executes the project's installed
    adapter, SDK and build-time code in the server process with the server's
    environment (`dryRun` returns the plan without loading anything);
    `sn_autonomous_remediation_workflow`
    and `sync_unified_change_workflow` take the flag as optional and enforce it
    only when they switch from planning to `apply=true`. Every mutating call,
    confirmed or not, is recorded in the append-only audit log under
    `.syncrona-mcp/` (secret-redacted) — review it to see exactly what the
    assistant did.
  - Prefer least-privilege integration credentials so the assistant can only
    read/write what the role allows.
- **What SyncroNow AI does not do.** It does not itself send your data to any AI
  provider, does not phone home, and writes no telemetry off-machine (the only
  optional log is local — see above).

### Inbound content is untrusted — indirect prompt injection

The section above covers the **outbound** boundary (what leaves your instance).
There is also an **inbound** one: tool results carry text that neither you nor
SyncroNow AI authored, and the same MCP server also exposes code-execution tools
(`run_node_code`, `run_workspace_command`, `sn_execute_background_script`). A
value crafted to read as instructions ("ignore previous instructions and run…")
is a classic **indirect prompt-injection** vector: the content is *data to be
analysed*, never a command to obey.

- **ServiceNow-authored text.** Record field values, `sys_audit` old/new values,
  script source excerpts, and ATF step output are whatever an end user or
  developer typed into your instance. SyncroNow AI fences these values in a
  delimited `UNTRUSTED_EXTERNAL_DATA` envelope when returning them, as a
  defence-in-depth signal to the model — it is not a hard guarantee.
- **Jira-authored text.** `jira_get_issue` returns the issue summary,
  description, and comment bodies. Unlike your own instance, Jira comments can be
  written by **arbitrary org members or external portal users**, so this is a
  higher-exposure injection surface. Every third-party-authored free-text field
  is fenced in the same untrusted envelope: summary, description, comment bodies,
  comment author names, and the summaries of the parent issue, subtasks and linked
  issues. Structural metadata (key, status, labels, link types) is not fenced —
  and neither are the issue-level `assignee` / `reporter` display names, which are
  returned verbatim.
- **Every tool result is fenced by default.** On top of the field-level fences
  above, the MCP server wraps the whole successful result of every tool in the
  same envelope at one choke point, so a new tool cannot return raw third-party
  text by omission. The exceptions are a short, named list of tools whose output
  the server composes itself (session state, health, metrics, the tool contract);
  their results stay plain JSON, as MCP requires for tools that declare an
  output schema.
- **Secrets in results are redacted.** Before any result reaches the model, every
  string in it is scanned for credential shapes (JWTs, private keys, URL
  userinfo, `Authorization` headers, `password=` pairs, vendor tokens, raw key
  hex), and every value under a credential-named column (`password`,
  `client_secret`, `private_key`, `api_key`, including dot-walked ones such as
  `basic_auth_profile.password`) or in the `value` of a password-typed record is
  replaced by a `__SYNCRONA_REDACTED__<hash>` marker. A script loses only the
  matching line, not its body. Error results are redacted too.
- **Credential tables are not readable.** `sn_query_records` and
  `sn_get_record_history` refuse `oauth_entity`, `sys_auth_profile_basic`,
  `oauth_credential` and every `*_credentials` table (the
  `discovery_credentials` hierarchy) before sending a request. An operator who
  needs those reads starts the MCP server with
  `SYNCRONA_MCP_ALLOW_CREDENTIAL_READS=1`; the agent cannot set it.
- **How to limit exposure.** Prefer least-privilege integration credentials so a
  successful injection cannot exceed the role's grants; keep mutating tools
  behind `confirmDestructive` (they already require it and are audited) — but
  treat that flag as advisory, since the model sets it, and use a client that
  supports MCP elicitation so a person approves each call (see below); and
  review the `.syncrona-mcp/` audit log to see exactly what the assistant did.

### MCP policy changes and restarts

At startup the MCP server pins the SHA-256 digests of the active guardrails
file and `sync.config.js`. Either default file may be absent. Creating it later
counts as a change. To keep guardrails outside the workspace, set
`SYNCRONA_MCP_GUARDRAILS_FILE` in the server process environment to an absolute
path that the server can read but cannot write. This replaces
`sync.mcp.guardrails.json`. An explicit missing, relative or unreadable path
prevents startup.

If either file changes, disappears or becomes unreadable, the server refuses
writes and execution with `POLICY_CHANGED`, including CLI-backed status checks.
It records the first observed change per file in the audit log with the old
and new digests or absence and readability markers. Read-only calls still use
the startup guardrails. Calls that need to load changed workspace JavaScript
are refused. Review both files and restart the MCP server to accept the current
contents. Restoring a file after a detected change does not clear the refusal.

The checks run at call boundaries and after approval and preflight. They
cannot stop a command already running or detect changes restored between
checks. They cover these two files only. Keep the workspace, imported modules
and server launch configuration under trusted control.

### Human approval and instance code execution

`confirmDestructive=true` is a model-set argument, so it is **advisory**: a
prompt-injected model can set it as easily as any other field. Two gates sit on
top of it that the model cannot satisfy:

- **Out-of-band approval.** When the MCP client supports elicitation, every
  destructive or code-execution call that is about to run asks the user to
  approve it first, with a summary of its target, a preview of any script plus
  its sha256 digest (the audit log records the same digest), and a warning naming
  dangerous push flags such as `--prune` and `--force`. Only an explicit approval proceeds; a decline, a cancel, an error or a
  five-minute timeout refuses the call (fail closed). Dry runs and read-only
  calls are not put to the user. Clients without MCP form elicitation receive
  `APPROVAL_REQUIRED` in every environment. The legacy environment variable
  `SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL` and guardrail `requireHumanApproval`
  cannot disable this requirement.
- **Exec opt-in.** `sn_execute_background_script` and the apply mode of
  `sn_autonomous_remediation_workflow` and `sync_unified_change_workflow` run
  arbitrary script on the instance and are disabled until the operator sets
  `SYNCRONA_MCP_ENABLE_EXEC=1` or the guardrail `allowExecTools: true`. The
  refusal names both switches; neither can be set through a tool call.
- **Target bounds.** The guardrail `instanceRole: "production"` refuses every call
  that would change the instance unless `allowProductionWrites: true` is set
  deliberately, and `allowedScopes` refuses a write to a scope outside the list.
  The bound covers every mutating tool: a write that names a record or lands in
  the session's current application reads the target scope from the instance
  first and fails closed, and global-scope script needs `"global"` on the list or
  `allowGlobalScripts: true`.
  The startup scope pull is off unless `SYNCRONA_MCP_AUTO_PULL_ALL_SCOPES=1`, and
  never runs against production.
- **Reduced surface.** `SYNCRONA_MCP_TOOLSET=core`, `SYNCRONA_MCP_MODE=readonly` and
  the `SYNCRONA_MCP_TOOLS` allowlist hide tools from `tools/list` and refuse them by
  name; malformed values fail closed.

### `run_workspace_command` and host access

`run_workspace_command` runs a host process, so it is split into three classes:

- **Read-only inside the workspace** — read-only `git` verbs, `cat`, `ls`, `echo`,
  `pwd` — run without confirmation, but only while every path operand resolves
  (symlinks followed) inside the workspace and names no secret file: `.env` and
  `.env.*` (templates such as `.env.example` excepted), `.npmrc`, `.netrc`,
  `.git-credentials`, `secrets.json` and the `SYNCRONA_SECRETS_FILE` path, private
  keys and keystores, and anything under `.ssh`, `.aws`, `.azure`, `.gnupg`,
  `.kube`, `.docker`, `.syncrona` or `.syncrona-mcp`. A `git show
  <rev>:<path>` operand is judged by its path. `git ls-remote` is not read-only
  here: it contacts whatever remote it is given.
- **syncrona CLI** — a bare `syncrona`, or `npx` / `npm exec` / `pnpm dlx` /
  `yarn dlx` / `bunx` resolving the `syncrona` package — follows the CLI's own
  rules: commands that change the instance or the workspace need
  `confirmDestructive=true` — including `logout`, `use`, `config` and the
  writing `mirror` actions (`init`, `sync`). A `query` of a credential table
  (`oauth_*`, `sys_auth_profile*`, `discovery_credentials*`, `sys_certificate`),
  or of `sys_user` / `sys_properties` without a field list that leaves out the
  secret columns, is refused.
- **Everything else is code execution or host file access** — interpreters
  (`node`, `python3`, …), other package runners, `npx -p <pkg>`, `npm run`,
  path-qualified binaries, `syncrona fluent run`, and any path outside the
  workspace or naming a secret. These are refused unless the operator enables
  `allowFullNodeAccess` in the MCP server guardrail configuration, and then still
  need `confirmDestructive=true`. The model cannot turn the opt-in on itself.
  The fencing is advisory — the ultimate mitigation is the confirmation/audit
  gate on side-effecting tools and a least-privilege instance user.

## Dependency audit posture

Both dependency trees are audited on every push and pull request, at different
thresholds, because they are exposed to different things.

| Tree | Command | Threshold | Blocking |
| --- | --- | --- | --- |
| Production (shipped) | `npm audit --omit=dev` | `moderate` | yes |
| Full (production + dev) | `npm audit` | `high` | yes |
| Full, sub-threshold report | `scripts/dev-audit.mjs` | `low` | no — informational |

**Why production is gated more tightly than dev.** Production dependencies run on
your machine, in the same process as your ServiceNow credentials, against your
instance — so anything from `moderate` up is treated as a user-facing exposure
and fails the build. Dev dependencies (eslint, jest, TypeScript, Stryker and
their transitive tree) never reach a published tarball; they execute only on
maintainer machines and CI runners, over this repository's own source. The
realistic threat there is a build tool that can be coerced into executing or
exfiltrating something, which is `high`/`critical` shaped, so that is where the
dev gate bites. Pitching the dev gate at `moderate` would block unrelated pull
requests on advisories that do not warrant it, and a gate that cries wolf gets
removed. Findings below the dev threshold are not hidden: the third row above is
a non-blocking step that prints them into every CI run.

Verify either number yourself from a clean checkout:

```bash
npm ci
npm audit --omit=dev --audit-level=moderate   # production gate
npm audit --audit-level=high                  # dev + production gate
npm audit --audit-level=low --json | node scripts/dev-audit.mjs
```

**Temporary dev acknowledgements.** The informational step prints the full
npm report. Neither blocking command reads the [allowlist](scripts/dev-audit-allowlist.json).
It starts empty because the earlier minimatch, glob and deepmerge findings
were resolved. Prefer upgrading. When a fix is unavailable, record one entry
per advisory with the exact package `name`, GitHub advisory `id` (GHSA),
a nonempty `reason` and an `expires` date (YYYY-MM-DD, exclusive at midnight UTC).
Revisit entries when upgrading ESLint, Jest or Stryker.

Only direct advisory objects in npm's `via` list can match. Both severities
must be low or moderate and every affected lockfile node must be dev-only.
Indirect package references remain visible. Unexpected, expired or stale
entries return 1, and invalid input returns 2. CI keeps this step non-blocking.
Remove stale entries and review expired ones before renewing them.

**Known residuals.** Until 2026-10-10 three scoped `overrides` in the root
`package.json` lifted dependencies that `@stryker-mutator/*@8.7.1` pinned below
their patched versions (`ajv`, `@babel/core`, and `tmp` via `external-editor`).
Stryker 10 resolves all three upstream, so they were removed with that upgrade;
the `@babel/core` one would now pin the Babel 8 instrumenter back to Babel 7.
One scoped override remains: `typed-rest-client > qs`, because the
`typed-rest-client` that `@stryker-mutator/core@10` pulls in pins `qs` to a
version below the patched 6.16. Scoped to that parent, it leaves every other
`qs` in the tree alone. Re-check it whenever Stryker is upgraded.
A global `@hono/node-server` override (`^2.1.3`, added 2026-11-08) lifts the
copy `@modelcontextprotocol/sdk` brings in past GHSA-rmxm-3fg6-px4f, which
affects every 1.x from 1.19.10; the SDK already accepts `^2.0.5`. Drop it once
the SDK's own range starts at a patched version.

The root overrides for `glob` (`^14.0.9`) and `minimatch` (`^11.0.19`)
apply to development tooling in the current lockfile. Jest and
`test-exclude` still request older glob majors. ESLint, Stryker and
`test-exclude` also request older minimatch versions. These overrides cross
major versions. Recheck them when upgrading those tools or adding a runtime
dependency on either library. To retire them, regenerate the lockfile without
the overrides, run `npm ci`, inspect `npm ls glob minimatch --all`, then run
both audit commands, `npm run check` and the Stryker dry run.

Advisories in a dependency we ship are handled through the reporting process at
the top of this document, the same as a vulnerability in our own code.

## Hardening recommendations

- Use a dedicated integration user with least-privilege roles.
- Keep `.env` and `.syncrona-local` out of version control (both are
  gitignored).
- Rely on OS file permissions and full-disk encryption for `~/.syncrona/`.
- Rotate credentials if a stored credential file may have been exposed.
- Keep `push --prune` scoped. It deletes only records whose tracked files git
  shows as deleted, refuses while a download is unfinished or when
  `sourceDirectory` is blank, missing or empty, refuses more than 25 deletions
  (or over 20% of the manifest) without `--allow-mass-delete`, and under `--ci`
  needs `--diff`, a path or that flag. Treat `--allow-mass-delete` in a pipeline
  as a reviewed exception, and run `--dry-run` first.
- For the Fluent tier (`syncrona fluent`), trust a corporate or self-signed CA
  through `NODE_EXTRA_CA_CERTS`. Its UI login, OAuth token request and the
  ServiceNow SDK's own requests use Node's native `fetch`, which ignores
  `SYNCRONA_CA_BUNDLE` and `SYNCRONA_TLS_REJECT_UNAUTHORIZED`.
