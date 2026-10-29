# Expert review 2026-10-29 — synthesis

A multi-role senior review of SyncroNow AI (`syncrona`) at version 1.2.0 (`main` at `cce52b6`).
It starts with a baseline analysis of the current state. Eight independent role reviews build on
that baseline, and this synthesis consolidates them into one prioritized plan. The plan is tracked
in [`ROADMAP.md`](../../ROADMAP.md#expert-review-2026-10-29--consolidated-plan) as items `ER-01`…`ER-50`.

All reviews were static and read-only: no instance calls, no network, no dependency installs.
Every finding in the role reports cites `path:line` or command output, and inference is marked as
such. Effort is given in **Opus 5.5 hours** (one autonomous agent session at this repository's gate
standard), the same unit as the roadmap's release-progress block.

## Reports

| # | Report | Lens | Score | Findings | Recs | Effort |
|---|---|---|---|---|---|---|
| 00 | [Current state](00-current-state.md) | Baseline: size, structure, gates, release state, adoption, debt | — | — | — | — |
| 01 | [Software Architect](01-software-architect.md) | Boundaries, decomposition, duplication, scalability | 6.5/10 | ARCH-01…14 | REC-01…15 | 139 h |
| 02 | [ServiceNow Platform Architect](02-servicenow-platform-architect.md) | Platform semantics, update sets, CAB readiness, release families | 6/10 | SNA-01…15 | R01…R15 | 85 h |
| 03 | [Security / AppSec](03-security.md) | Threat model, MCP execution tools, credentials, supply chain | 6.5/10 | SEC-01…15 | R-01…R-14 | 37.5 h |
| 04 | [QA / Test Architect](04-qa-test-architect.md) | Test pyramid, mutation, contract and live testing | 7/10 | QA-01…13 | R01…R17 | 53.5 h |
| 05 | [DevOps / Release & Supply chain](05-devops-release.md) | CI, release pipeline, publishing, Node/OS matrix | 6.5/10 | OPS-01…17 | R-01…R-18 | 43.5 h |
| 06 | [AI / MCP Integration](06-ai-mcp-integration.md) | Tool surface, MCP conformance, agent safety, context cost | 6/10 | MCP-01…22 | R-01…R-15 | 72 h |
| 07 | [Developer Experience & Docs](07-dx-docs.md) | Time-to-first-success, CLI UX, docs IA | 5/10 | DX-01…23 | R-01…R-17 | 58 h |
| 08 | [Product & OSS strategy](08-product-oss-strategy.md) | Positioning, next release, licensing/IP, sustainability | 4.5/10 | PM-01…18 | R-01…R-19 | ~42 h + owner |
| 09 | [Owner decisions](09-owner-decisions.md) | D1–D11 resolved 2026-10-30 | — | — | — | — |

**Mean score: 6.0/10.** The raw role totals sum to about 530 h. After overlapping recommendations
are merged, the consolidated plan is **about 425 h**: 227 h engineering-completable (📋) and 198 h
blocked on an owner decision, an account setting or instance access (🔒).

## Overall verdict

The engineering core is strong and well guarded. It has enforced package boundaries
(dependency-cruiser, 0 violations), per-file coverage floors, property and fuzz tests, a fenced
prune path, protected `sys_` columns, SHA-pinned least-privilege CI and a full-history secret scan.
The weaknesses lie elsewhere, in five areas that the roles found independently:

1. **Safety decisions sit with the model, not a human.** The MCP guardrails (`confirmDestructive`,
   approval flags) are arguments the model sets itself. Execution-class tools have gaps in the
   operator opt-in, instance reads come back unredacted and unfenced, and destructive defaults are
   permissive: auto-pull of every scope, a 63-tool surface with no annotations, and background-script
   tools on by default. Raised by **Security, AI/MCP, ServiceNow Architect and Product**.
2. **Push is not yet CAB-safe.** `push` overwrites Studio edits made after the pull, because there is
   no optimistic concurrency. Update sets can land in Default or in another application's set.
   Raised by the **ServiceNow Architect**, with test-side gaps from **QA**.
3. **The documents do not tell the truth about the product.** Status docs still say "pre-1.0", and the
   roadmap header still targets v1.1.0. No next release is defined. Five competing taglines appear,
   none of which is the launch positioning. Internal business docs are published on Pages, and the
   changelog has broken compare links and a legacy tail. Raised by **Product, DX, DevOps and QA**,
   and in the baseline.
4. **Live evidence is thin for a tool that writes to instances.** Only one release family has been
   verified live. The post-1.2.0 write paths have not been re-verified, and cicd
   install/publish/rollback, move-to-app and mTLS are mocked-only. There is no record/replay contract
   layer, and mutation testing is outside CI. Raised by **QA, ServiceNow Architect and Product**.
5. **The release and runtime matrix lags the claims.** One release job holds a long-lived npm token
   with no guards, partial publishes of the 17 packages are not recoverable, Node 24 is allowed by
   `engines` but untested (and likely broken for mTLS/proxy), and the Windows job is non-required.
   Raised by **DevOps and Security**.

Secondary themes:
- Duplicated logic: two HTTP stacks; CI/CD and config logic copied across core, mcp-server and mirror;
  MCP tool definitions spread over four places. Raised by **Architect and AI/MCP**.
- Oversized core files above 2,000 lines.
- A first-hour experience that loses users. `--help` loads the credential store and can hang;
  `init` only supports Basic auth and writes the password into `.env`; `init` silently edits global
  MCP client configs. Raised by **DX**.

## Convergence map

When several roles reach the same finding independently, confidence in it is high.

| Theme | Arch | SN | Sec | QA | Ops | MCP | DX | PM | Plan items |
|---|---|---|---|---|---|---|---|---|---|
| Human-controlled approval for destructive/exec tools | | ● | ● | | | ● | | | ER-01, ER-02 |
| Safe-by-default MCP surface | | ● | ● | | | ● | ● | ● | ER-04, ER-06, ER-23, ER-24 |
| Data protection on tool output | | | ● | | | ● | | | ER-05 |
| Push concurrency and update-set safety | | ● | | ● | | | | | ER-07, ER-08, ER-15 |
| Status and positioning truth | | ● | ● | ● | ● | | ● | ● | ER-10, ER-18, ER-32, ER-33 |
| Live and contract verification | | ● | | ● | | | | ● | ER-27, ER-28 |
| Release pipeline hardening | | | ● | | ● | | | | ER-09, ER-19 |
| Single source for MCP tool definitions | ● | | | | | ● | | | ER-22 |
| IP/provenance and licensing | | | | | ● | | | ● | ER-11, ER-46 |

## Recommended next release — `v1.3.0` "Brownfield & safe-by-default"

The Product review proposes v1.3.0 "Brownfield", aimed at existing scoped apps brought into Git
without a rewrite. The Security, ServiceNow and MCP reviews add that this audience (platform owners
and their CABs) will not adopt a tool whose agent can overwrite or delete without a human decision.
The proposal combines both:

- **Scope:** all P0 items (ER-01…ER-16, 89 h) plus ER-17…ER-21, ER-24, ER-25, ER-28, ER-31…ER-33,
  ER-35 and ER-37 (64.5 h). That is **about 153.5 h**, of which about 62.5 h is owner-blocked.
- **Exit criteria:**
  - no MCP destructive or exec tool runs without out-of-band approval;
  - `push` detects concurrent edits and refuses Default or foreign update sets;
  - the status docs pass a drift gate;
  - the release runs through guarded OIDC publishing;
  - Node 24 is green in CI;
  - the core write loop is live-verified on at least two release families.
- **KPIs (internal; checkpoint 2026-12-15):**
  - npm downloads per month: 300;
  - brownfield activations reported: 5;
  - validation interviews: 5;
  - design-partner pilots: 1;
  - time-to-first-push on a cold PDI: ≤ 10 min.

## Owner decisions

All eleven were resolved on 2026-10-30; the analysis, the decision and the remaining owner step for
each are in [09-owner-decisions.md](09-owner-decisions.md).

| # | Question | Plan items |
|---|---|---|
| D1 | Approval UX for destructive and exec MCP tools (elicitation, confirm token, or both) | ER-01 |
| D2 | Change documented MCP defaults: auto-pull, default toolset, `init` auto-configure | ER-06, ER-23, ER-24 |
| D3 | Engage counsel: provenance dossier, NOTICE/CHANGELOG-tail treatment, trademark, licence strategy | ER-11, ER-32 (legacy tail), ER-46 |
| D4 | Name and scope of the next release, and the positioning copy | ER-17, ER-18 |
| D5 | npm trusted publishing, GitHub `npm-publish` environment, rulesets/required checks | ER-09, ER-19 |
| D6 | PDIs per release family, CI secrets for the nightly live job, app repo and mTLS certificate | ER-27, ER-28 |
| D7 | Is native Windows a supported platform (required CI job), or WSL only? | ER-40 |
| D8 | Which business and planning docs stay public on Pages | ER-33 |
| D9 | Package-surface changes: `@syncrona/workspace`, dropping axios, consolidating plugin packages | ER-30, ER-39, ER-47 |
| D10 | Cut list: Homebrew tap, native Windows installer, SSO auth-code grant, SDK-F4 | ER-45 |
| D11 | Run 5 demand interviews and one brownfield pilot | ER-35 |

## Handling notes

- These reports live in `reviews/`, not `docs/`. The Pages workflow publishes the whole `docs/` tree,
  and these are working documents, not site content.
- The public Security report names areas, files, issue classes and fixes only. Exploit-level detail
  is kept in the maintainer's local, git-excluded notes.
- Numbers such as stars and downloads appear here as internal metrics only. They are not for marketing.
