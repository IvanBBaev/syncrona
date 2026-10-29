# 03 — Security Review

| Field | Value |
|---|---|
| Role | Senior Application Security Engineer |
| Date | 2026-10-29 |
| Subject | SyncroNow AI (`syncrona` 1.2.0, GPL-3.0, public) |
| Scope | Credential storage, auth flows, transport (TLS, proxy, redirects), redaction, MCP guardrails (`safetyPolicy`, `policyConfig`, confirmation, audit), prompt-injection fencing, path handling, command execution, mass-delete and create-table guards, secret logging, supply chain, GitHub workflows |
| Method | Static, read-only review of source, docs and workflows against the baseline `00-current-state.md`. No code execution, no network or instance calls, no dependency installation. Severity is the reviewer's judgement. Items marked *[inference]* were derived from reading code and were not reproduced at runtime. |
| Disclosure note | This document is public. It names areas, files, issue classes and fixes. It contains no exploit steps, payloads or proofs of concept. Exploit-level detail is kept in the maintainer's private notes. |

## 1. Executive summary

The core building blocks are sound. They include:

- An AES-256-GCM credential store with strict tag validation, 0600/0700 permissions and atomic writes.
- `shell:false` process spawning with a scrubbed child environment.
- A detailed default-deny analysis of `git` subcommands.
- Table-name and endpoint validation.
- A shared create-table deny list.
- A fail-closed guardrail config.
- An HMAC-chained audit log.
- SHA-pinned CI actions with gitleaks, npm-audit gates and npm provenance.
- A `SECURITY.md` that discloses residual risks honestly.

The main weakness is architectural. Most guardrails on the MCP server are enforced by a flag the model itself supplies (`confirmDestructive`). That flag is not a human decision. If the agent is steered by injected content, it can reach everything behind those guardrails. That content can arrive through ServiceNow record data, Jira text or repository files, and several of those channels are not fenced as untrusted. Behind the guardrails sit background-script execution, record creation, arbitrary local program execution and unconfirmed reads of local files.

Secondary issues:

- A recomputable machine-key fallback that is always accepted on decrypt.
- Cross-instance credential reach in one insight tool.
- `http://` instance URLs being accepted on the MCP path.
- A release workflow with broad token scope and a long-lived npm token.

**Verdict: 6.5 / 10.** It is solid for a single developer working against non-production instances. It is not yet defensible against prompt-injected agents connected to production credentials.

## 2. Threat model

**Assets**
- ServiceNow credentials (Basic, OAuth secrets/refresh tokens, JWT keys, API keys, mTLS keys) held in `~/.syncrona` stores.
- Jira credentials.
- Write access to ServiceNow instances: server-side script execution, record create/update/delete, deploy.
- The local workspace and home directory: source, `.env` files, SSH and cloud credentials.
- Integrity of the audit trail.
- The npm package and its release pipeline (downstream users).

**Actors**
- A legitimate developer at the CLI.
- An LLM agent driving the MCP server. It is trusted to follow instructions but can be steered by content it reads.
- A malicious or compromised content author. This could be a record author on the instance, a Jira reporter, a contributor to a cloned repo, or a dependency author.
- A local unprivileged process or another OS user on the same host.
- A network attacker (MITM, malicious proxy).
- A CI or supply-chain attacker (compromised dependency, workflow abuse).

**Trust boundaries**
1. CLI/MCP process ↔ ServiceNow instance over HTTPS. This involves TLS settings, proxy and redirects.
2. Instance and Jira data → LLM context. Data crosses into instructions here, which is the prompt-injection boundary.
3. LLM agent → MCP tool calls. The agent's intent becomes a local or remote side effect. This is the guardrail boundary.
4. MCP process → local OS through child processes and the file system.
5. Credential store at rest ↔ other local principals.
6. Repository/CI → npm registry. This is the publish boundary.

## 3. Strengths

- **Credential encryption.** AES-256-GCM with a random IV per write, a mandatory full-length tag and strict hex parsing (`packages/credential-store/src/index.ts:390-427`). Directories are 0700 and files 0600, written via temp file + rename (`:289`, `:448`, `:467-471`, `:804`). Filenames go through `encodeURIComponent` (`:122`, `:781`). Key precedence is env key > OS keychain > machine key, and `SECURITY.md` documents the machine key honestly as obfuscation-grade.
- **HTTPS by construction in the core CLI.** Request URLs are built as `https://<host>` after scheme stripping (`packages/core/src/instanceHost.ts`, `packages/core/src/snClient.ts:1235`, `:1318`). A loud warning fires when TLS verification is disabled (`snClient.ts:130-132`). The redirect cap is bounded (`snClient.ts:59`, `:719`).
- **Process execution hygiene.** `spawn` with `shell:false` and a fixed project cwd (`packages/mcp-server/src/processRunner.ts:43-49`). The secret-bearing environment is scrubbed for children (`handlers/workspaceHandlers.ts:68-118`). Path-qualified executables and shell `-c` are refused (`safetyPolicy.ts:213`, `:708-730`).
- **Git policy.** A per-subcommand default-deny analysis that covers config overrides, pagers, hooks and output-to-file options (`safetyPolicy.ts:423-697`).
- **Remote-write guards.**
  - Table names are regex-validated (`inputValidation.ts:5`).
  - Endpoint paths are checked for background-script execution (`serviceNowCrudHandlers.ts:253-333`).
  - Create-table policy is shared between the CLI and MCP, with a non-widenable deny set for user, role, group, property and CMDB tables (`packages/sn-transport/src/createPolicy.ts`, `packages/mcp-server/src/createTablePolicy.ts`).
  - Prune has mass-delete limits.
- **Guardrail config fails closed.** An invalid config refuses to start (`policyConfig.ts`, REV-84). There are prototype-pollution guards.
- **Audit.** Every tool call is audited with sanitized arguments (`toolService.ts:329-386`). Redaction comes from a dedicated leaf package (`audit.ts:22`, `:496`, `:532`). There is an HMAC hash chain and a symlink refusal on the high-water file (`audit.ts:95-120`, `:237-245`).
- **Untrusted-data fencing exists.** `wrapUntrustedData` neutralizes fence breakouts (`runtimeUtils.ts:38-58`) and is applied to ATF, script search, CI/CD, Jira and record history.
- **CI hygiene.** `permissions: contents: read`, SHA-pinned actions, `pull_request` rather than `pull_request_target`, no `github.event.*` interpolation into scripts, gitleaks, an npm-audit gate and CodeQL.
- **Health endpoint** binds to loopback by default (`healthServer.ts:36`, `:54`).
- No committed secrets were observed in the reviewed files.

## 4. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| SEC-01 | High | Destructive-action confirmation is asserted by the model, not by a human | `handlers/serviceNowCrudHandlers.ts:253-333`; `handlers/workspaceHandlers.ts:~300-362`; `policyConfig.ts:40-51` | A steered agent can run server-side scripts, create or modify records and run local programs with no human in the loop |
| SEC-02 | High | `run_workspace_command` runs arbitrary interpreters after self-confirmation, which bypasses the `allowFullNodeAccess` opt-in that gates `run_node_code` | `handlers/workspaceHandlers.ts:~300-362`, `:364-430`; `safetyPolicy.ts:28-40`, `:708-730` | The operator's "no arbitrary code" setting does not hold. Local code execution is reachable with default config |
| SEC-03 | Medium-High | Read-only allowlist commands (`cat`, `git show`, …) run without confirmation on any path, and their output reaches the model unredacted. One allowlisted git subcommand performs network access | `safetyPolicy.ts:421-697`; `runtimeUtils.ts:66-82` | Local secrets outside the workspace can enter the LLM context. There is an unconfirmed outbound channel *[inference]* |
| SEC-04 | Medium | Untrusted-data fencing is incomplete | `runtimeUtils.ts:38-58` (helper); unfenced: `serviceNowCrudHandlers.ts:73-155` (`sn_query_records`), metadata get/list, scope knowledge, script analysis, command output | Instance-authored text reaches the model as unmarked content, which raises the prompt-injection success rate that SEC-01/02 then amplify |
| SEC-05 | Medium | `sync_compare_instances` loads any stored instance profile named in tool arguments | `handlers/insightCompareInstances.ts:179-199`; `servicenowCore.ts:675` | The agent reads from instances (including production) beyond the one the MCP server was configured for. Read-only, but it widens the data-exfiltration scope |
| SEC-06 | Medium | The machine-derived store key is recomputable from host and user names with a constant salt, and decryption always falls back to it even when a strong key is configured | `credential-store/src/index.ts:103`, `:141-149`, `:432-445` | A copied store is decryptable offline with modest context. A file encrypted under the machine key is still accepted after the user moves to an env or keychain key *[inference: downgrade/substitution]* |
| SEC-07 | Medium | Release workflow token scope and publish controls are broad | `.github/workflows/release.yml` (workflow-level `contents: write`, `id-token: write`; `npm ci` and full check in the same job; no `environment:`; no `concurrency`; `workflow_dispatch` from any ref; long-lived `NPM_TOKEN`; token-in-URL in the homebrew job) | A compromised dev dependency or install script runs with repo-write and OIDC capability during release. Publishing is not gated by reviewers |
| SEC-08 | Medium-Low | The MCP path accepts an `http://` instance URL as given | `packages/mcp-server/src/servicenowCore.ts:985-990` (contrast `core/src/instanceHost.ts`) | Credentials can be sent in cleartext through misconfiguration. Inconsistent with the CLI |
| SEC-09 | Low-Medium | Audit trail gaps: the script body is replaced by its length, the chain key is weak under the machine key, and the log lives in the agent-writable workspace | `audit.ts:95-120`, `:533-534`; `SECURITY.md` audit claims | Forensics cannot show what server-side code ran. Integrity is weak where the store uses the machine key (acknowledged in code, REV-127) |
| SEC-10 | Low | The diagnostic log has no redactor | `SECURITY.md` (diagnostic log section); `packages/core/src/Logger.ts` | When enabled, request and error detail may persist secrets to `~/.syncrona/logs/cli.log` |
| SEC-11 | Low | `syncrona mcp` auto-configure prefers a workspace-local server entry point and writes it into global AI-client configs | `packages/core/src/mcpCommand.ts:80-105` | Running auto-configure in an untrusted checkout wires that checkout's code into the global client config *[inference]* |
| SEC-12 | Low | Session-mutating MCP tools (scope, update set, prepare session, Fluent build) take no confirmation | `SECURITY.md`; `safetyPolicy.ts:89-156` | A steered agent can redirect subsequent writes to a different scope or update set |
| SEC-13 | Low | Path-component validation does not reject Windows reserved device names or `:` | `packages/sn-transport/src/pathSafety.ts` | Record names from the instance may map to device names or alternate data streams on Windows *[inference]* |
| SEC-14 | Low | Security governance gaps | No `CODEOWNERS`; CodeQL only when public (`codeql.yml`); policy-module mutation testing not in CI; 8 unmerged Dependabot PRs; `SECURITY.md:13-14` still states pre-1.0; dependency audit table dated 2026-08-25 | Security-critical modules can change without designated review, and the advertised support policy is stale |
| SEC-15 | Info | The health server is unauthenticated on loopback | `healthServer.ts:36`, `:54` | Local processes can query status. Acceptable while it exposes no secrets or actions |

## 5. Detailed findings

### SEC-01 — Model-asserted confirmation (High)
`confirmDestructive` is a tool argument, so the same model that decides to act also asserts confirmation. Out of the box, `DEFAULT_GUARDRAIL_CONFIG` has no deny lists and `enforcePreflightForMutations: false`. As a result, the only barrier to background-script execution, record writes and command execution is a flag the model sets. MCP client approval prompts may help, but they are client-dependent and often switched to auto-approve.

**Fix:**
- Add an out-of-band approval channel: MCP elicitation, or a client-side confirmation the server can verify, such as a per-session nonce surfaced to the human.
- Ship a per-environment default that denies execution-class tools (`sn_execute_background_script`, `run_workspace_command` for non-allowlisted commands, `run_node_code`) unless the operator enables them.
- Mark which tools honor `confirmDestructive` as advisory in the tool descriptions and in `SECURITY.md`.

### SEC-02 — Interpreter execution bypasses the code-execution opt-in (High)
`run_node_code` is disabled unless the operator sets `allowFullNodeAccess`. However, `run_workspace_command` accepts any non-blocked executable once the model asserts confirmation. Interpreters other than shells are not in `BLOCKED_COMMANDS` or `BLOCKED_SHELL_INTERPRETERS`, so the opt-in is not a boundary.

**Fix:**
- Treat general-purpose interpreters and package runners as code execution and put them behind the same operator opt-in.
- Better, switch `run_workspace_command` to an operator-defined allowlist (default: the read-only set plus project scripts).

### SEC-03 — Unconfirmed reads and unredacted output (Medium-High)
Commands in the read-only allowlist skip confirmation regardless of their path arguments. Their output is returned verbatim with no redaction and no fencing. One allowlisted git subcommand contacts a remote, which makes it an unconfirmed outbound channel *[inference]*.

**Fix:**
- Resolve path arguments and require them to stay inside the workspace (realpath, no symlink escape).
- Deny well-known secret files such as `.env*`, key files and credential stores.
- Pass command output through `@syncrona/redaction` and `wrapUntrustedData`.
- Remove network-touching git subcommands from the unconfirmed set.

### SEC-04 — Incomplete fencing (Medium)
Fencing exists but is applied per handler. Generic record queries, metadata reads, scope knowledge, script analysis and command output return raw content. `SECURITY.md` already notes that fencing is advisory and that some Jira fields are not fenced.

**Fix:**
- Fence at one choke point, the tool-result serializer in `toolService`, for every tool tagged as returning external data.
- Add a test that fails when a new external-data tool is registered without the tag.

### SEC-05 — Cross-instance reach (Medium)
The compare tool resolves stored profiles by name from arguments, so the agent's read reach is every instance the user has ever logged in to.

**Fix:**
- Restrict profiles to an operator-configured allowlist (`policyConfig`), or require profiles to share the configured instance's environment class.
- Record both profiles in the audit entry.

### SEC-06 — Machine-key fallback (Medium)
The machine key is derived deterministically from non-secret inputs and a constant salt, which `SECURITY.md` documents. The additional problem is that `decryptWithFallback` tries the machine key whenever the primary key fails, even when the user has configured a strong key.

**Fix:**
- When an env or keychain key is active, refuse machine-key ciphertext by default.
- Provide a `rewrap` / migrate command and a doctor warning while legacy files remain.
- Consider a per-install random salt kept beside the store.
- Warn at login when only the machine key is available.

### SEC-07 — Release workflow scope (Medium)
The release job holds `contents: write` and `id-token: write` while it installs dependencies and runs the full check suite. There is no protected `environment`, no concurrency guard, and manual dispatch can publish from any ref. Publishing uses a long-lived `NPM_TOKEN`. The dormant homebrew job places a token in a clone URL.

**Fix:**
- Split the work into a read-only build/test job and a minimal publish job. The publish job should run inside a protected `environment` with required reviewers, restrict dispatch to `main` and release tags, and add `concurrency`.
- Set `persist-credentials: false`.
- Move to npm trusted publishing (OIDC) and revoke the static token.
- Use a credential helper instead of token-in-URL.

### SEC-08 — Cleartext instance URLs on MCP (Medium-Low)
`instanceToBaseUrl` preserves an explicit `http://` scheme, while the CLI always normalizes to https.

**Fix:**
- Reuse `normalizeInstanceHost` and force https.
- If plain HTTP is ever needed for local mocks, allow it only for loopback hosts behind an explicit opt-in.

### SEC-09 — Audit trail completeness and integrity (Low-Medium)
The audit records `<script:N chars>` instead of identifying the script, so it cannot answer what code ran. Under the machine key the HMAC chain gives tamper-evidence only against unsophisticated edits. The log directory sits in the workspace, which the agent can modify through command tools.

**Fix:**
- Record a SHA-256 of script and code bodies, with an option to store bodies in a separate 0600 file.
- Support an audit directory outside the workspace.
- Tone down the "exactly what the assistant did" wording until this is done.

### SEC-10 — Diagnostic log without redaction (Low)
This is documented as a known limitation.

**Fix:** route file-transport messages through `@syncrona/redaction` and create the log with 0600.

### SEC-11 — Workspace-preferred MCP entry point (Low)
Entry-point resolution checks an env override, then a workspace-relative build, before the installed package. It then writes the chosen path into global client configs.

**Fix:**
- Prefer the installed package.
- Use a workspace build only for the repo itself (verified package name) or with an explicit flag.
- Print the resolved path before writing configs.

### SEC-12 — Unconfirmed session mutation (Low)
This is documented.

**Fix:** require confirmation or an audit-visible notice when the scope or update set changes, and show the active scope in each mutating tool's result.

### SEC-13 — Windows path components (Low)
**Fix:** reject reserved device names (with or without extension), `:`, and trailing dots or spaces in `isSafePathComponent`.

### SEC-14 — Governance (Low)
**Fix:**
- Add `CODEOWNERS` for the `safetyPolicy`, `policyConfig`, `audit`, `credential-store`, `redaction`, `sn-transport` and `.github/` paths.
- Run CodeQL unconditionally.
- Run mutation testing for the policy modules in CI (or nightly) with a threshold.
- Triage the Dependabot backlog.
- Update the supported-versions section and the audit date in `SECURITY.md`.

### SEC-15 — Health server (Info)
No action is needed beyond keeping it free of secrets and actions. Optionally require a token when it is bound beyond loopback.

## 6. Recommendations

Effort is in Opus 5.5 hours: wall-clock hours of one autonomous session at the project's gate standard, including tests and docs.

| ID | Recommendation | Priority | Effort (h) | Depends on | Owner-blocked? |
|---|---|---|---|---|---|
| R-01 (SEC-01) | Out-of-band human approval for execution-class tools (MCP elicitation or verifiable nonce), with a deny-by-default env profile for exec tools | P0 | 6 | — | Yes (UX/policy decision) |
| R-02 (SEC-02) | Gate interpreters and non-allowlisted commands in `run_workspace_command` behind `allowFullNodeAccess` or an operator command allowlist | P0 | 3 | — | No |
| R-03 (SEC-03) | Workspace path containment and a secret-file deny list for read-only commands, redaction and fencing of command output, and removal of network git subcommands from the unconfirmed set | P1 | 4 | R-02 | No |
| R-04 (SEC-04) | Central untrusted-data fencing in the tool-result path, plus a registry test | P1 | 4 | — | No |
| R-05 (SEC-07) | Release hardening: split jobs, protected environment, ref restriction, concurrency, `persist-credentials: false`, npm OIDC trusted publishing | P1 | 3 | — | Yes (repo/npm settings) |
| R-06 (SEC-06) | Refuse machine-key fallback when a strong key is active, add a rewrap command, doctor and login warnings | P1 | 4 | — | No |
| R-07 (SEC-05) | Allowlist profiles for cross-instance tools and audit both profiles | P2 | 2 | — | No |
| R-08 (SEC-08) | Force https on the MCP base URL (loopback-only HTTP opt-in) | P2 | 1 | — | No |
| R-09 (SEC-09) | Audit SHA-256 of script and code bodies, an optional external audit dir, and corrected `SECURITY.md` wording | P2 | 2 | R-06 | No |
| R-10 (SEC-10) | Redact the diagnostic log and create it 0600 | P2 | 1.5 | — | No |
| R-11 (SEC-11) | Installed-package-first MCP entry-point resolution, printing the resolved path | P3 | 1.5 | — | No |
| R-12 (SEC-12) | Confirmation or notice on scope and update-set changes | P3 | 1.5 | R-01 | No |
| R-13 (SEC-13) | Windows reserved-name and ADS rejection in `pathSafety` | P3 | 1 | — | No |
| R-14 (SEC-14) | CODEOWNERS, unconditional CodeQL, policy mutation testing in CI, Dependabot triage, `SECURITY.md` refresh | P2 | 3 | — | Partly (branch protection) |

**Total estimated effort: 37.5 Opus-5.5 hours** (P0: 9, P1: 15, P2: 9.5, P3: 4).

## 7. Open questions

1. Is the MCP server meant to be used against production instances? If so, R-01 becomes a release blocker. If it is dev/test only, `SECURITY.md` should say so explicitly.
2. Which MCP clients are officially supported, and can the project rely on client-side approval (elicitation) being available and enforced?
3. Is `sync_compare_instances` intended to reach arbitrary stored profiles, or only a configured pair?
4. Is there a supported use case for `http://` instances (local mocks)?
5. Can the npm package move to trusted publishing (OIDC), and can a protected `environment` with required reviewers be configured for a single-maintainer repo?
6. Should the audit log be considered a security control (tamper-evident, outside the workspace) or a developer convenience? The answer sets the bar for SEC-09.
7. Are any users known to rely on the machine-key fallback after configuring a keychain or env key (that is, does R-06 need a migration window)?
