# Owner decisions D1–D11 — resolved 2026-10-30

The owner delegated the open decisions from the [synthesis](README.md#owner-decisions-needed) to
the maintainer agent: analyse each one, decide, and unblock the plan. This record holds each
decision, the reasoning behind it, and its consequence for the `ER-*` items in
[`ROADMAP.md`](../../ROADMAP.md#expert-review-2026-10-29--consolidated-plan).

Some steps can only be performed by a person holding an account or a relationship: a lawyer
engagement, npmjs.com and GitHub admin settings, PDI provisioning, CI secrets and interviews.
Those steps are listed under **Owner action**. Everything up to that point is prepared in-repo, so
each owner action is a single, bounded step.

## Summary

| # | Decision | Plan effect | Owner action left |
|---|---|---|---|
| D1 | Human approval = MCP elicitation when the client supports it, operator opt-in env for exec-class tools, client prompts driven by annotations. No self-issued confirm token. | ER-01 → 📋 | — |
| D2 | Auto-pull off by default; exec-class tools opt-in; `core` read-only toolset available, not the default until 2.0; `init` asks before editing MCP client configs; production and scope guards in guardrails. | ER-06, ER-24 → 📋; ER-23 stays 📋 | — |
| D3 | Keep GPL-3.0-or-later; adopt DCO; freeze NOTICE and the CHANGELOG legacy tail; prepare a local-only counsel dossier and trademark fallbacks. | ER-11 engineering part 📋; ER-32 📋 (tail excluded); ER-46 decided | Send the dossier to counsel; store the evidence bundle |
| D4 | Next release is **v1.3.0 "Brownfield & safe-by-default"** with the proposed scope; positioning is the approved launch message. | ER-17, ER-18 → 📋 | — |
| D5 | Workflow-side hardening ships now with token publishing kept as fallback; OIDC is switched on once npm trusted publishers exist; rulesets ship as a script. | ER-09, ER-19 engineering part 📋 | npmjs.com trusted publishers, GitHub environment, apply rulesets script, revoke `NPM_TOKEN` |
| D6 | Live evidence comes from a personal PDI, not the shared vendor instance; record/replay layer is built; nightly live job waits for secrets. | ER-27, ER-28 → 📋 + owner step | Request a PDI; later PDIs per family, CI secrets, app repo, mTLS cert |
| D7 | Supported: macOS, Linux, Windows via WSL2. Native Windows is Experimental (best effort, non-required job). | ER-40 → 📋 (WSL guide, job green) | Make the job required once green |
| D8 | Pages publishes the site and user docs only; business and planning docs stay in the repo, out of the Pages artifact. | ER-33 → 📋 | — |
| D9 | No new public package and no plugin consolidation in 1.x; dropping axios allowed in 1.x only if no public type exposes it. | ER-39 → 📋 (constrained); ER-30, ER-47 → deferred to 2.0 | — |
| D10 | Cut the Homebrew tap, native Windows installer, SSO auth-code grant and SDK-F4 from active plans; reopen on a demand signal. | ER-45 → 📋 | — |
| D11 | Demand validation stays a person-to-person task; the kit, outreach drafts and a funnel snapshot script are prepared. | ER-35 engineering part 📋 | Run 5 interviews and 1 pilot; enable Discussions |

## D1 — Approval UX for destructive and exec MCP tools

**Problem.** `confirmDestructive` and the workflow `approval` objects are arguments that the model
fills in itself, so they record intent, not a human decision (SEC-01, MCP-02).

**Options considered.**

1. *Server-issued confirm token* (plan call returns a token, apply call echoes it). Over stdio
   every byte the server returns goes to the model, so the model can echo the token without any
   human seeing it. It binds the arguments of the two calls together, which is useful, but it is
   not human approval. Presenting it as approval would be a false safety claim.
2. *MCP elicitation* (`elicitation/create`). The client renders the question to the user and
   returns their answer; the model cannot answer it. This is genuine per-call human approval,
   available only when the client advertises the `elicitation` capability.
3. *Client-side approval prompts* driven by tool annotations (`destructiveHint`, ER-04). Clients
   such as Claude Code already ask the user before a non-read-only tool runs unless the user
   allow-listed it.
4. *Operator opt-in* set outside the conversation (env or guardrail policy). The model cannot
   change process env or the policy file through the MCP surface.

**Decision.** Combine 2, 3 and 4; reject 1.

- Destructive and exec tools ask through elicitation when the client supports it. A declined or
  cancelled elicitation refuses the call. `confirmDestructive=true` stays a required argument, so
  a client without elicitation still gets the existing gate.
- Exec-class tools (`sn_execute_background_script`, `run_node_code`, confirmable
  `run_workspace_command` invocations, the remediation and unified workflows in apply mode) also
  require an operator opt-in (`SYNCRONA_MCP_ENABLE_EXEC=1` or the guardrail policy). Without it
  they refuse with a message that names the switch. `run_node_code` already has this shape
  (`allowFullNodeAccess`).
- Annotations (ER-04) mark these tools `destructiveHint: true` so clients prompt.
- The documentation states plainly that `confirmDestructive` alone is advisory.

**Consequence.** ER-01 → 📋. Sequence ER-04 before ER-01.

## D2 — Documented MCP defaults

**Problem.** Auto-pull of every scope at server start, background-script tools on by default and
a silent edit of global client configs during `init` are the riskiest defaults (MCP-11, SNA-05,
SNA-07, DX-05).

**Analysis.** A default change is a behavioural break for existing users, so each change is
weighed against how many people rely on it. Adoption is early, so the cost of a change is lowest
now. The danger of each default differs:

- Auto-pull writes many files on startup without being asked. Few workflows depend on it, and an
  explicit opt-in keeps it available.
- Background-script execution is arbitrary server-side code on the instance. It is the highest
  blast radius on the surface.
- Hiding ~50 tools behind a `core` default would break every existing agent setup at once, and
  ER-23 is about to reshape the surface anyway.

**Decision.**

- **Auto-pull:** off by default; `SYNCRONA_MCP_AUTO_PULL_ALL_SCOPES=1` turns it on. The changelog
  entry and the server start-up log say so.
- **Exec-class tools:** opt-in, as in D1.
- **Toolsets:** add `SYNCRONA_MCP_TOOLSET=core|full`. In 1.x the default stays `full` (with exec
  tools still gated by D1); `core` is the documented safe profile. The default becomes `core` in
  2.0, together with the ER-23 consolidation.
- **Production refusal:** a guardrail field `instanceRole: "production"` (or a stored-profile flag)
  makes every instance-mutating tool refuse unless the policy sets `allowProductionWrites: true`.
- **Scope allowlist:** guardrail `allowedScopes`; mutating tools refuse other scopes.
- **`init` and client configs:** on a TTY, `init` asks before editing MCP client configs (default
  yes) and prints the files it changed. Without a TTY it edits nothing unless `--mcp-clients` is
  given. `--no-mcp` skips the step. Existing configs are backed up before they are replaced.

**Consequence.** ER-06 and ER-24 → 📋.

## D3 — Provenance, NOTICE/CHANGELOG tail, trademark, licence

**Problem.** These questions need a lawyer's answer (PM-01…03, PM-11, PM-12). An agent cannot
retain counsel, and it should not guess at legal conclusions.

**Decision.**

- **Licence:** keep GPL-3.0-or-later on all packages for now. Add a FAQ that says using the CLI or
  MCP server does not put the user's ServiceNow code under the GPL. Adopt DCO (sign-off) for
  contributions now, regardless of counsel's answer, because it costs nothing and preserves
  options. A permissive licence for `@syncrona/types` or a CLA is revisited only after counsel.
- **NOTICE and the CHANGELOG legacy tail:** frozen until counsel answers. The compare-link fixes in
  ER-32 go ahead; the legacy tail is left untouched.
- **Dossier:** the agent prepares a provenance dossier and three trademark fallback names with a
  rename cost estimate. They are local-only (`docs/ai/`, git-excluded), because they discuss
  legacy history in detail.
- **Evidence bundle:** this checkout holds only the squashed history (`efe8b4f` onward). The
  pre-squash refs live in the original work-machine repository. The bundle is created there.

**Owner action.** Send the dossier to counsel; create and store the `git bundle --all` of the
pre-squash repository off-repo.

**Consequence.** ER-11 engineering part → 📋; ER-32 → 📋 without the tail; ER-46 decided (revisit
after counsel).

## D4 — Next release and positioning

**Decision.** The next release is **v1.3.0 "Brownfield & safe-by-default"**, with the scope and exit
criteria in the synthesis. The positioning is the message already approved for the 1.2.0 launch:

> Fluent is for the apps you'll write next. SyncroNow AI is for the ones you already have:
> existing scoped apps into Git as plain files — no rewrite, nothing installed on the instance —
> and the same CLI drives your now-sdk/Fluent projects when you get there.

It goes into the first screen of the README, the site hero and the npm descriptions. Scope tiers
(Core / Supported / Experimental) go into `docs/VERSIONING.md`. Experimental tier: native Fluent
engine, mirror, native Windows.

**Consequence.** ER-17 and ER-18 → 📋.

## D5 — Release publishing and repository protection

**Analysis.** npm trusted publishing (OIDC) and GitHub rulesets are account settings, so only the
owner can switch them on. If the workflow drops `NODE_AUTH_TOKEN` before trusted publishers exist,
the next release fails halfway through 17 packages. Shipping the workflow change first is safe
only if the token stays as a fallback.

**Decision.**

- Ship the workflow guards now:
  - `concurrency`;
  - tag == version and tag-on-main assertions;
  - dispatch from `main` only;
  - timeouts;
  - `persist-credentials: false`;
  - a split of build and publish into separate jobs;
  - an idempotent publish loop that publishes leaf packages first.
- `id-token: write` and `--provenance` go in now; the token remains until the owner switches.
- The `environment: npm-publish` reference is added once the environment exists. A missing
  environment is created implicitly without protection, which would look protected while not
  being protected.
- Ship `scripts/apply-repo-protection.sh`, which applies the rulesets through `gh api`, for the
  owner to run.

**Owner action.**

1. Configure a trusted publisher on npmjs.com for each package.
2. Create the `npm-publish` environment with a required reviewer.
3. Run the protection script.
4. Remove `NPM_TOKEN` and set "disallow tokens".

**Consequence.** ER-09 and ER-19 engineering parts → 📋.

## D6 — Live verification resources

**Analysis.** Past live verification used a shared vendor instance. PM-18 points out that an
instance or credentials that belong to an employer or client add to the IP question in D3.
Personal developer instances (PDIs) are free, and they remove that question for all future
evidence.

**Decision.**

- New live verification evidence, including the re-verification of the rewritten write paths,
  comes from a **personal PDI**. The shared vendor instance is not used for evidence recorded in
  `COMPATIBILITY.md` from now on.
- Build the record/replay contract layer from those PDI runs, with scrubbed cassettes.
- Write the nightly live job, but guard it on the presence of its secrets. Until the secrets exist
  it is skipped, not red.

**Owner action.**

- Request a PDI on the ServiceNow developer portal and store its credential locally with
  `syncrona login`.
- Later:
  - add PDIs for further release families;
  - add the CI secrets;
  - provide an app repo and an mTLS certificate for the `cicd install/publish/rollback` and mTLS
    paths, which are mocked only today.

**Consequence.** ER-27 (layer) and ER-28 → 📋 + owner step (PDI).

## D7 — Windows

**Analysis.** Many ServiceNow developers work on Windows. The native Windows job is not green, and
a required red job would block every merge. WSL2 already runs the Linux path.

**Decision.** Supported platforms are macOS, Linux and Windows via WSL2. Native Windows is
Experimental: best effort, with a non-required CI job. The work is to get that job green and to
write the WSL guide. The job becomes required once it has stayed green for two weeks.

**Owner action.** Flip the required-check setting at that point. The ruleset script from D5 can
include it.

**Consequence.** ER-40 → 📋.

## D8 — Public Pages content

**Decision.** The Pages artifact contains the site (`index.html`, assets, `robots.txt`,
`sitemap.xml`) and user documentation only. `GO_TO_MARKET.md`, `VALIDATION_INTERVIEWS.md`,
`BUSINESS_ANALYSIS.md` and `PRODUCT_STATE.md`, plus `docs/ai/` and `docs/design/`, stay in the
repository but out of the published artifact. The Pages workflow builds an explicit allowlist, not
a denylist, so new internal documents are private by default.

**Consequence.** ER-33 → 📋.

## D9 — Package surface

**Decision.**

- No new public package (`@syncrona/workspace`) and no plugin-package consolidation in 1.x. Each is
  a public contract that is hard to withdraw, and the plugin packages have independent installs.
  Both move to 2.0 planning.
- Shared CI/CD and workspace logic can still be deduplicated inside existing packages.
- Dropping axios in 1.x is allowed only if no exported type or option exposes axios. Otherwise it
  waits for 2.0.

**Consequence.** ER-39 → 📋 with that constraint. ER-30 and ER-47 are deferred to 2.0, marked
🔒 with the reason "2.0".

## D10 — Cut list

**Decision.** Cut the Homebrew tap, the native Windows installer, the SSO authorization-code grant
and SDK-F4 from active plans. Each is reopened only on a concrete demand signal: an issue, a pilot
requirement or repeated interview evidence. The planning documents move them to a "Not planned"
list instead of deleting them.

**Consequence.** ER-45 → 📋.

## D11 — Demand validation

**Decision.** Interviews and pilots are person-to-person and are run by the owner. The agent
prepares the following:

- the outreach message drafts (sent only with the owner's explicit yes);
- the refreshed interview script in `docs/VALIDATION_INTERVIEWS.md`;
- a brownfield success-story issue template;
- a local, unpublished weekly funnel snapshot script for npm downloads, GitHub traffic, issues and
  stars.

**Owner action.** Run 5 interviews and 1 brownfield pilot; enable GitHub Discussions.

**Consequence.** ER-35 engineering part → 📋.
