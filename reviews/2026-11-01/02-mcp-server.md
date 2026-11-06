# MCP server — holistic analysis 2026-11-01

| | |
|---|---|
| Lens | Scope binding of the guardrails, approval degradation, trusted-CLI classification, schema strictness, documentation truth |
| Date | 2026-11-01, line references re-checked 2026-11-06 at `3462922` |
| Scope | `packages/mcp-server` (63 tools), `packages/redaction` as used by tool output protection |
| Method | Static read of `policyConfig.ts`, `humanApproval.ts`, `safetyPolicy.ts`, `servicenowCore.ts`, `toolSchemas.ts`, the README and `docs/MCP_TOOLS.md`; the gate run in [`00-current-state.md`](00-current-state.md) §2 (2,350 `node:test` tests at 98.7 % lines). No MCP client was connected. |
| Disclosure note | This report names areas, files and issue classes. It does not contain request payloads that exercise the gaps. |

## 1. Score: 7.5 / 10

ER-01…ER-06 and ER-24 moved the server from "the model confirms its own destructive calls" to a
three-class model: a read-only allowlist, confirm-only trusted CLI subcommands, and an exec class
that elicits a human decision when the client supports elicitation. Tool output is redacted and
fenced, the audit log is hash-chained, every tool declares MCP annotations, and the default toolset
is the safe one. What remains is that several guardrails are keyed on an optional argument or an
environment variable rather than on the request itself.

## 2. Strengths

- **Human approval through MCP elicitation** for destructive and exec tools, with a per-class
  decision and an audit record (`humanApproval.ts`).
- **Three-class command model** (`safetyPolicy.ts`): read-only CLI subcommands run freely,
  destructive subcommands (`push`, `deploy`, `download`, `cicd`, `dev`, `refresh`, `:49-56`) need
  confirmation, and anything that is not the bare `syncrona` binary is exec-class.
- **Guardrails JSON** (`policyConfig.ts`): `instanceRole`, `allowedScopes`, `allowProductionWrites`,
  tool allow/deny lists, toolsets; `instanceRole` is normalised (`:132-135`) so `prod` means
  `production`.
- **Tool output protection**: instance reads pass through `@syncrona/redaction` and are fenced as
  untrusted data before they reach the model.
- **Contract gates**: `scripts/check-tool-contract.js` keeps `docs/MCP_TOOLS.md`, the schemas and the
  registry in step; tests run against `dist/`, the artefact that ships.
- 63 tools, each with `readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint`.

## 3. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| MCP-01 | HIGH | CONFIRMED | `allowedScopes` is enforced only when the call carries a string `scope` argument | `policyConfig.ts:461` returns early when the list is empty, otherwise checks `args.scope` only if it is a string; `isScopeAllowed` (`:417`) is never consulted for record-level writes keyed by `sys_id` | A write tool called with a table and `sys_id` but no `scope` passes the scope guardrail regardless of the record's actual `sys_scope`. `SECURITY.md:223` promises that "`allowedScopes` refuses a write to a scope outside the list" |
| MCP-02 | HIGH | CONFIRMED | Background scripts always execute in the global scope | `servicenowCore.ts:1417` `sys_scope: "global",` hard-coded | A guardrail that allows a single application scope still lets a background script run as global; the script's own effect is not scope-bound either |
| MCP-03 | HIGH | CONFIRMED | Without client elicitation, human approval degrades to "allowed" unless an env opt-in is set | `humanApproval.ts:207-220`: `if (!port.supportsElicitation())` → refuse only when `SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL` is truthy (`:31`), else `{ allowed: true, approval: "client-unsupported" }` | On a client without elicitation (most non-interactive hosts), destructive and exec tools run with no human decision and the operator has to know the variable; "no destructive or exec tool runs without out-of-band approval" (v1.3.0 exit criterion) is not met by default, and a production `instanceRole` does not change this |
| MCP-04 | MEDIUM | CONFIRMED | `syncrona query`, `logout`, `use`, `mirror` and `config` are not classified in the trusted-CLI path | `safetyPolicy.ts:49-56` lists six destructive subcommands; the read-only allowlist does not name these five | `query` can read any table the credential can (including credential-bearing ones) as a "read-only" call; `logout`/`use` change which instance later calls hit; `mirror sync` writes a whole tree; `config add-plugin` edits project config. Whether each lands as read-only, confirm-only or exec depends on fall-through, not on a decision |
| MCP-05 | MEDIUM | CONFIRMED | Tool schemas rarely close `additionalProperties` | `toolSchemas.ts`: 10 occurrences across 63 tools | Unknown arguments pass validation; combined with MCP-01 a misspelt `scope` key silently disables the scope check. ER-22 (single source of tool definitions) is the natural place to make strictness the default |
| MCP-06 | MEDIUM | CONFIRMED | README still describes the pre-ER-02 command filter | `packages/mcp-server/README.md:286-298` ("deny-list … can be bypassed by interpreters or tools it does not list"); `:236-241` describes `confirmDestructive` as the only check | Users read a weaker model than the one shipped and may add their own compensating controls; or they trust the "approval metadata not verified" sentence that ER-01 made partly false |
| MCP-07 | LOW | CONFIRMED | mcp-server coverage is not uploaded to Codecov | `ci.yml` uploads flags `core`, `jira`, `credential-store`, `sn-transport`, `redaction`, `mirror`, `fluent` only | The package with the safety model has no coverage trend visible outside the local gate |

## 4. Detailed findings

### MCP-01 — scope guardrail keyed on an optional argument

`policyConfig.ts` evaluates `allowedScopes` only against `args.scope` when that argument is a
string. Record-level tools (`sn_update_record`-style calls keyed by table and `sys_id`,
`sync_push` of a manifest) carry no `scope` argument, so the check is skipped. The documented
contract (`SECURITY.md:222-223`) is stronger than the code.

**Fix:** when `allowedScopes` is non-empty, every write must be bound to a scope. Either require the
`scope` argument on every write tool (schema-level, fails validation otherwise), or read the target
record's `sys_scope` before the write (one GET, which ER-07 already does on the CLI side) and apply
`isScopeAllowed` to the result. The plan does the read-before-write for record tools and makes
`scope` required for scope-level tools. ER-55.

### MCP-02 — hard-coded global scope for background scripts

`servicenowCore.ts:1417` sets `sys_scope: "global"` for `sys_script_execution`-style runs. The
scope should come from the tool argument (validated against `allowedScopes`) with the guardrail's
single allowed scope as the default, and `global` should require either an empty `allowedScopes` or
an explicit `allowGlobalScripts` guardrail. ER-55.

### MCP-03 — approval degrades to allowed

`humanApproval.ts:207-220` is explicit about the design: when the client cannot elicit, the server
lets the call through (recorded as `client-unsupported`) unless the operator set
`SYNCRONA_MCP_REQUIRE_HUMAN_APPROVAL`. The 2026-10-29 owner decision D1 chose elicitation; it did
not choose "allowed by default when elicitation is missing". Two changes close the gap without
breaking interactive clients:

1. `instanceRole: production` implies `requireHumanApproval`; a production write with no
   elicitation fails closed with `APPROVAL_REQUIRED` and a message that names the variable and the
   guardrail key.
2. The guardrails file gets a `requireHumanApproval` key (default `true` for destructive and exec
   classes; `false` only by explicit choice), so the opt-in is in the policy file an operator
   reviews, not only in the process environment.

ER-55.

### MCP-04 — unclassified CLI subcommands

Add `query` to the read-only allowlist with a denylist of credential-bearing tables (`sys_user`
password fields, `oauth_*`, `sys_certificate`, `sys_auth_profile_*`, `sys_properties` with
`is_private`), classify `logout`/`use`/`config` as confirm-only, and `mirror sync|init` as
destructive (it writes the tree) while `mirror status|verify|report` stay read-only. ER-55.

### MCP-05 — schema strictness

`additionalProperties: false` on every tool schema, generated from the single source ER-22 is
building. Until ER-22 lands, a contract test that fails when a tool schema lacks the key is the
cheap guard. ER-22 note.

### MCP-06 — README truth

Rewrite `packages/mcp-server/README.md:236-241` and `:286-298` to the three-class model and the
elicitation flow, and state plainly what degrades on a client without elicitation (after MCP-03 is
fixed, that will be "the call is refused in production and needs the opt-in elsewhere"). ER-56.

## 5. Recommendations

| # | Recommendation | Item | Est h |
|---|---|---|---|
| R-01 | Bind `allowedScopes` to every write (read-before-write for record tools, required `scope` for scope-level tools) | ER-55 | 3 |
| R-02 | Background-script scope from argument/guardrail; `global` gated | ER-55 | 1.5 |
| R-03 | Production role implies required approval; `requireHumanApproval` guardrail key; fail closed without elicitation | ER-55 | 2 |
| R-04 | Classify `query`/`logout`/`use`/`mirror`/`config`; credential-table denylist for `query` | ER-55 | 1.5 |
| R-05 | `additionalProperties: false` everywhere, enforced by the contract test | ER-22 (note) | — |
| R-06 | README sections `:236-241`, `:286-298` and SECURITY `:222-223` rewritten to the shipped model | ER-56 | 1 of 4 |
| R-07 | Upload mcp-server coverage to Codecov with its own flag | ER-57 | 0.5 of 3 |

## 6. Open questions for the owner

- Should `requireHumanApproval` default to `true` for every instance role (strict) or only for
  `production` (the plan's assumption, to keep PDI workflows on clients without elicitation usable)?
- Is `run_background_script` in the global scope ever a legitimate need under a non-empty
  `allowedScopes`? If not, the `allowGlobalScripts` key can be dropped and `global` simply refused.
