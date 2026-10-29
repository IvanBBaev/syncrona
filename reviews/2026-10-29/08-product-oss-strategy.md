# 08 — Product and open-source strategy review

| | |
|---|---|
| Role | Senior Product Manager (B2B developer tools) + Open-Source Program Office lead |
| Date | 2026-10-29 |
| Scope | `main` at `cce52b6`, package version 1.2.0. In scope: product positioning, ICP, roadmap focus, next-release definition, adoption funnel, community health, licensing, IP/provenance, trademark, sustainability, enterprise-readiness signals and competitive moat |
| Method | Read-only. Sources: the baseline `reviews/2026-10-29/00-current-state.md`; README, ROADMAP, LICENSE, NOTICE, SECURITY, SUPPORT, GOVERNANCE, CONTRIBUTING, CODE_OF_CONDUCT; `docs/` product pages; the TODO/DONE structure; the CHANGELOG head and tail; `package.json` metadata for all 17 packages; `.github/`. No network calls were made. Market facts come from the owner's 2026-10-29 launch analysis and are tagged **[context from owner analysis]**. My own reasoning is tagged **[inference]** |
| Disclaimer | This review is not legal advice. Licensing, IP and trademark items are written as questions for a lawyer |

Naming used in this report: "the legacy upstream" means the project this codebase was originally derived from. It is not named here on purpose.

---

## 2. Executive summary

**Verdict: 4.5 / 10** as a product and open-source program. The engineering score is much higher, and that gap is the main finding.

The engineering is far ahead of the product. There are about 94.6k production LOC and about 5.5k tests behind 9 chained gates (baseline §2–3). Against that, adoption is pre-traction: about 3 stars and about 79 npm downloads a month (internal metrics, baseline §7).

Four problems dominate, and none of them needs more code:

1. **The legal gate was passed over, not closed.**
   - The IP/provenance clearance is labelled a "Hard gate on every public step below" (`ROADMAP.md:381-384`).
   - TODO requires a lawyer's sign-off "BEFORE the first public publish" (`TODO:3079-3081`).
   - Even so, the repo went public (`ROADMAP.md:390`), three npm releases shipped (baseline §4.3), and a LinkedIn launch went out. The sign-off is still 🔒.
   - The later steps raise new questions for counsel rather than closing old ones:
     - the line-match "re-authoring" (`ROADMAP.md:532-536`)
     - removing the provenance notes from `NOTICE` (`ROADMAP.md:577-579`)
     - squashing the history (baseline §4.3)
2. **Positioning is fragmented.** The positioning chosen for the launch ("existing scoped apps into Git as plain files — no rewrite, nothing installed") does not appear in the README, on the site or in GO_TO_MARKET. Four other taglines compete with it (PM-02).
3. **Scope sprawl for one maintainer, with no next release defined.**
   - The surface is 27 commands, 63 MCP tools and 17 packages.
   - Some of it competes head-on with ServiceNow's own SDK, for example a 21.7k-LOC native Fluent compiler.
   - The ROADMAP release block still targets v1.1.0 (`ROADMAP.md:22-24`).
4. **Status claims contradict each other.**
   - The README badge says "status: stable" (`README.md:4`).
   - SECURITY, GOVERNANCE and SUPPORT say "pre-1.0 / 0.x / alpha" (`SECURITY.md:14`, `GOVERNANCE.md:9`, `SUPPORT.md:3`).
   - An enterprise evaluator notices this kind of mismatch first.

The fix is a short **"Brownfield 1.3"** release. It stays small on purpose:
- one message used everywhere
- a curated core that carries a stability promise, with everything else marked experimental
- a safe-by-default MCP toolset
- truthful status docs
- a funnel that can actually be measured
- running at the same time: a lawyer engagement on provenance and trademark, and 5 demand interviews

---

## 3. Strengths

- **A defensible wedge exists.** Brownfield conversion to Fluent is the friction in the market [context from owner analysis]. The project already says, in its own comparison, that it works on existing non-Fluent apps without conversion (`docs/COMPARISON.md` row "Works on existing (non-Fluent) scoped apps"). It also needs nothing installed on the instance since 1.2.0 (`README.md:172`, `docs/COMPATIBILITY.md:24`).
- **Honest-by-design documentation culture.** The project openly states its own gaps:
  - COMPATIBILITY admits its one ✅ row comes from a single manual run (`docs/COMPATIBILITY.md:33-39`).
  - COMPARISON has an "Honest gaps" section.
  - GOVERNANCE states the bus factor is 1 (`GOVERNANCE.md:9-13`).
  - TODO calls demand validation "STILL THE #1 GAP" (`TODO:3033-3035`).

  This builds trust with enterprises.
- **Community health files are present:**
  - SECURITY with private disclosure and a data-handling section
  - SUPPORT
  - GOVERNANCE, which includes a succession intent
  - CODE_OF_CONDUCT
  - issue templates with a security contact link (`.github/ISSUE_TEMPLATE/config.yml`)
  - FUNDING, NOTICE with a trademark disclaimer, and the README trademark section (`README.md:1306-1316`)
- **Supply-chain signals are better than peers'** [inference]: npm provenance, SHA-pinned actions, CodeQL, gitleaks and Dependabot (baseline §4).
- **Enterprise auth breadth.** Basic, OAuth password / client-credentials / JWT-bearer, API key and mTLS are all supported (`SECURITY.md` data handling; `docs/ENTERPRISE_READINESS.md:10-25`). This removes the historical #1 enterprise blocker, BA4 (`TODO:3055-3064`).
- **The business-analysis groundwork exists:** personas, ICP, KPI candidates, a GTM one-pager and an interview script (`docs/BUSINESS_ANALYSIS.md`, `docs/GO_TO_MARKET.md`, `docs/VALIDATION_INTERVIEWS.md`). It has not been executed yet.

---

## 4. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| PM-01 | Critical | IP/provenance "hard gate" is still 🔒, yet every public step it was meant to gate has already happened | `ROADMAP.md:381-384`, `ROADMAP.md:390-399`, `TODO:3073-3083`, `docs/GO_TO_MARKET.md:46`, `docs/ENTERPRISE_READINESS.md:121,135` | Legal exposure for the owner. Any enterprise legal review that asks "is provenance cleared?" gets "no" from the project's own docs |
| PM-02 | High | Five competing value propositions; the launch positioning is absent from the README and the site | `README.md:18-24`, `docs/index.html:234`, `docs/GO_TO_MARKET.md:9-10`, `docs/BUSINESS_ANALYSIS.md:18-20`, `ROADMAP.md:3-5`, `docs/COMPARISON.md` "one-line difference" | Launch traffic lands on a different message from the post. Low conversion [inference] |
| PM-03 | High | No next release defined; the release-progress block targets an already-shipped v1.1.0 | `ROADMAP.md:22-35`, `ROADMAP.md:59` ("Current version 1.0.0"), baseline D2/D7 | Nothing to rally contributors around, and no exit criteria or KPIs |
| PM-04 | High | Scope sprawl relative to one maintainer and to the chosen wedge | baseline §1.2–1.5, §2.1 (27 cmds / 63 tools / 17 pkgs; fluent 21.7k LOC; mirror 15.6k LOC) | Maintenance load grows faster than adoption. The native Fluent engine chases a moving first-party target (`@servicenow/sdk ~4.13` peer) |
| PM-05 | High | Contradictory maturity signals: "stable" badge versus "pre-1.0 alpha" policy docs | `README.md:4`, `SECURITY.md:14`, `GOVERNANCE.md:9`, `SUPPORT.md:3` | Enterprise evaluators read contradictions as immaturity, and SECURITY's supported-versions statement is wrong |
| PM-06 | High | Legacy-upstream CHANGELOG tail with third-party handles conflicts with "no inherited code left", while the provenance notes were removed from NOTICE | `CHANGELOG.md:1577-1641`, `CHANGELOG.md:18-19`, `ROADMAP.md:577-579` | If attribution obligations remain, the tail may be the only remaining credit. Deleting it naively could make things worse. A lawyer has to decide |
| PM-07 | High | Competitive table is stale against the market: "AI/MCP analysis — SDK ❌" while ServiceNow ships Build Agent Skills and an official Claude plugin [context from owner analysis]. BUSINESS_ANALYSIS has no SDK/Fluent row and no MCP-server competitors | `docs/COMPARISON.md:18`, `docs/BUSINESS_ANALYSIS.md:54-57` | The "AI" moat claim is falsifiable today, which damages credibility in the exact community targeted |
| PM-08 | Medium | Strategic contradiction: the internal goal is to replace now-sdk, while the public launch says to complement Fluent | baseline §1.6 (internal notes), `docs/MIGRATING_FROM_NOW_SDK.md:1-12`, launch positioning [context from owner analysis] | Investment flows to SDK parity (R1–R8, native engine) instead of the brownfield wedge |
| PM-09 | Medium | MCP competes on breadth: 63 tools with no curated default profile, and high-blast-radius tools in the default surface | baseline §1.3, `packages/mcp-server/src` (only `SYNCRONA_MCP_CREATE_TABLE_ALLOWLIST` / `_AUTO_PULL_ALL_SCOPES` env switches found) | "Tool count" is a losing axis against 6+ OSS servers [context from owner analysis]. A large default surface is an enterprise security objection |
| PM-10 | Medium | GPL-3.0 implications not analysed per package: plugin SDK, types and preset carry the same copyleft as the CLI. Contributions are inbound=outbound with no CLA/DCO | all 17 `package.json` → `GPL-3.0-or-later`; `GOVERNANCE.md:75-76`; `TODO:3082-3083` ("forecloses a closed-source paid tier") | Possible procurement friction for some enterprises [inference]. A future relicense or dual-license option closes with the first external contribution |
| PM-11 | Medium | Trademark proximity: "SyncroNow" embeds "Now", and package names embed "servicenow" | NOTICE trademark section; `@syncrona/babel-preset-servicenow`; site hero `docs/index.html:234` | Rebrand risk, which costs more the later it happens [inference]. Brand item BA6 is still open in TODO, against "decided" in ROADMAP (`TODO:3069`, `ROADMAP.md:385`) |
| PM-12 | Medium | Adoption funnel cannot be measured: no KPI targets, no telemetry, Discussions possibly disabled, and 0 npm keywords on all 17 packages | `docs/BUSINESS_ANALYSIS.md:111`, `docs/GO_TO_MARKET.md:58-63`, `.github/ISSUE_TEMPLATE/config.yml:8`, package metadata scan | No way to tell whether the launch worked. Discoverability on npm is weak |
| PM-13 | Medium | Launch went out with the GTM launch checklist unmet (demand, IP, Homebrew, brand) | `docs/GO_TO_MARKET.md:42-52` | The project's own sequencing (validate → soft launch → content → broad) was skipped. The next announcement needs a reason to exist |
| PM-14 | Medium | Bus factor 1 with no concrete continuity mechanics: sole npm publisher, sole decision maker, no CODEOWNERS or PR template | `GOVERNANCE.md:9-24,60-70`, baseline §4.2 | An enterprise adopter's single biggest risk question goes unanswered |
| PM-15 | Medium | README is reference-first: 1,316 lines, the emoji legacy-toned overview, the value statement not on top, no demo | `README.md:18-24`, baseline D14, `docs/GO_TO_MARKET.md:49` | Time-to-value for a visitor arriving from LinkedIn is poor |
| PM-16 | Low | Planning artefacts are oversized: TODO 3,083 lines with 258 done against 8 open, which breaks its own "active only" policy | `TODO:1-17`, baseline D17 | High context cost for humans and agents; signals churn rather than focus |
| PM-17 | Low | History squash removes the public audit trail that would support a provenance argument; CHANGELOG compare links point at tags that do not exist | baseline §4.3, D16; `CHANGELOG.md:1627-1633` | Weakens provenance evidence and the integrity of the release record |
| PM-18 | Low | Validation evidence relies on a "shared vendor instance"; whose instance it is and under what terms is undocumented | `ROADMAP.md:27`, `docs/COMPATIBILITY.md:29` | A possible IP question about whose resources produced the work [inference]. One for counsel |

---

## 5. Detailed findings

### PM-01 — The IP/provenance gate was passed over (Critical)

**What the docs say.**
- ROADMAP defines IP/provenance clearance as a "**Hard gate on every public step below**" (`ROADMAP.md:381-384`).
- TODO BA8 makes it explicit (`TODO:3073-3083`). In paraphrase:
  - An earlier MIT relicense had conflicted with GPL-3.0 obligations that already applied.
  - That conflict was fixed by moving to GPL-3.0-or-later.
  - The remaining item is "a lawyer's sign-off on the GPL-3.0-only vs -or-later variant and that no employer-proprietary code is mixed in, BEFORE the first public publish."

**What actually happened.** Every gated step went ahead while the gate stayed 🔒:
- Repo made public on 2026-06-21 (`ROADMAP.md:390`).
- npm publishes 0.9.1 → 1.2.0 (`ROADMAP.md:393`; baseline §4.3).
- The LinkedIn launch.

**Later actions that change the picture**, each of which counsel should see:
- **IND-1..9 re-authoring** measured "upstream line-match" falling to 0 (`ROADMAP.md:532-536`, `:556-562`). Line-match is a textual metric. Whether a rewrite done *from the existing code, its tests and its call sites* (`ROADMAP.md:603-606`) is still a derivative work is a legal question, not a metric question **[inference; question for lawyer]**.
- **`NOTICE` was stripped of provenance notes** (`ROADMAP.md:577-579`).
  - The GPL generally requires that existing copyright and license notices be kept intact.
  - Removing them is the one step that can turn a compliant derivative into a non-compliant one **[question for lawyer]**.
- **History was squashed** (baseline §4.3). The best evidence of a careful re-authoring is no longer on `main`. It is still reachable through other refs (`git rev-list --count --all` = 135), so it can still be preserved.

**Why it matters for product.** Enterprise legal review asks this question first. Today the project's own ROADMAP and ENTERPRISE_READINESS (`docs/ENTERPRISE_READINESS.md:121,135`) answer it with 🔴 / 🔒.

### PM-02 — Positioning is fragmented

| Surface | Message |
|---|---|
| README overview (`README.md:18-24`) | "a tool for managing ServiceNow code in a more modern way", with emoji and a Studio jab. Its tone is likely carried over from the legacy upstream **[inference]** |
| Site hero (`docs/index.html:234`) | "Your ServiceNow code, in Git." |
| ROADMAP / BA / GTM (`ROADMAP.md:3-5`, `docs/BUSINESS_ANALYSIS.md:18-20`, `docs/GO_TO_MARKET.md:9-10`) | "Treat ServiceNow code like real application code — versioned, testable, automatable, and AI-analyzable" |
| COMPARISON one-liner | "moves your **workflow** into modern engineering — for existing apps and Fluent apps alike" |
| Launch (2026-10-29) [context from owner analysis] | "Fluent is for the apps you'll write next. SyncroNow AI is for the ones you already have: existing scoped apps into Git as plain files — no rewrite, nothing installed on the instance." |

The launch line is the strongest of the five.
- It names the enemy: a rewrite.
- It names the ICP: teams with existing scoped apps.
- It defuses the first-party threat by making the product complementary.

Yet the phrases "write next", "already have" and "no rewrite" appear nowhere in the README or on the site (grep). "Nothing installed" appears only deep in the README, at line 172. A LinkedIn reader who clicks through meets a different product story.

### PM-03 — No next release defined

- The release-progress block still reads target `v1.1.0` at 98.3 %, blocked on CLEAN (`ROADMAP.md:22-35`).
- The v1.2.0 section is all ✅ (`ROADMAP.md:526+`). The status narrative says "Current version: 1.0.0" (`ROADMAP.md:59`).
- TODO has 8 open items, and 6 of them are owner business items (`TODO:3033-3071`).

So no engineering milestone exists and no success metric exists. The default behaviour this invites is more hardening rounds. CHANGELOG 1.1.0 itself says "Most of this release is the hardening that followed."

### PM-04 — Scope sprawl and what to cut

The surface — 27 commands, 63 tools, 17 lockstep packages, about 94.6k LOC — is maintained by one person. Against the brownfield wedge, I rank the surface like this **[inference]**:

| Tier | Members | Rationale |
|---|---|---|
| **Core (stability promise)** | `init`, `download`, `refresh`, `dev`, `push` (incl. `--create`/`--prune`), `status`, `repair`, `doctor`, `check-env`, `login`/`logout`/`instances`/`use`, `query`, read-only MCP analysis tools | This is the "existing apps into Git" loop |
| **Supported** | `build`/`deploy` + build plugins, `cicd run-suite/run-test`, `mirror` | `mirror` is on-message: it brings a whole existing instance into Git. Keep it, but sell it second |
| **Experimental (no stability promise, feature-frozen)** | Native Fluent engine (`--engine native`), `fluent move-to-app`, composite data-model layout, `cicd install/publish/rollback`, `sn_autonomous_remediation_workflow`, `run_node_code`, `jira*`, `docs` | Mocked-only parts (`ROADMAP.md:323`), first-party overlap, or off-wedge |
| **Defer / cut from plans** | Homebrew tap, native Windows installer, SSO auth-code grant, "replace now-sdk" parity work (SDK-F4) | Owner-blocked or no demand signal. `npx` is enough for the ICP |

On the Fluent tier specifically: it is 21.7k LOC with a 0.53 test:src ratio (baseline §2.1). It chases `@servicenow/sdk ~4.13`. ServiceNow controls that spec and is investing heavily in it [context from owner analysis].
- *Driving* the SDK (a thin adapter) fits the complement story.
- A *native compiler* that re-implements the SDK is a maintenance liability, and it contradicts the launch line [inference].
- Recommendation: freeze it, keep it experimental, and do not market it.

### PM-05 — Maturity signals contradict each other

- `README.md:4` shows a "status: stable" badge.
- `SECURITY.md:14` says "pre-1.0 (`0.x`, alpha). Only the latest published version receives fixes."
- `GOVERNANCE.md:9` says "Pre-1.0 (`0.x`)". `SUPPORT.md:3` says "pre-1.0".

The docs-drift gates cover only the command tables (baseline §5). A procurement or security reviewer reads SECURITY.md before anything else.

### PM-06 and PM-17 — Legacy CHANGELOG tail and provenance record

- `CHANGELOG.md:1577-1625` holds 2020 entries from the legacy upstream, with third-party handles and link refs (`:1634-1641`).
- At the same time, `CHANGELOG.md:18-19` says "no inherited code is left", and NOTICE carries no provenance (`ROADMAP.md:577-579`).

These two facts point in opposite directions:
- **For brand:** the tail is residue.
- **For compliance:** it may be the last attribution of the original authors.

So the tail should not be deleted until counsel answers whether attribution obligations survive the re-authoring. If they do, the right fix is a proper attribution section in NOTICE, not a CHANGELOG tail. If they do not, remove it and record the decision. Either way:
- Archive the pre-squash history privately as evidence (it is reachable via other refs, baseline §4.3).
- Fix the compare links that point at non-existent `v1.0.0`/`v1.1.0` tags.

### PM-07 — Competitive table is stale

`docs/COMPARISON.md:18` marks the ServiceNow SDK "❌" for AI/MCP analysis. Per the owner's own market read, ServiceNow now ships Build Agent Skills and an official Claude plugin, and 6+ OSS ServiceNow MCP servers exist [context from owner analysis].

`docs/BUSINESS_ANALYSIS.md:54-57` lists only Studio and update sets. It has no SDK/Fluent row and no MCP-server row.

The defensible moat is **not** "has AI". It is:
1. Brownfield as plain files, with no conversion and nothing installed.
2. Multi-scope, multi-instance from one repo.
3. Safety engineering: dry-run contract, prune guards, audit, redaction.
4. Instance-wide Git mirror.

The comparison should lead with these.

### PM-09 — MCP breadth versus safety

- 63 tools are exposed. 5 of them are high-blast-radius (baseline §1.3).
- No tool profile or toolset switch was found in `packages/mcp-server/src`. The only `SYNCRONA_MCP_*` switches are an allowlist and auto-pull.

In a crowded MCP market, "fewer, safer, scope-aware tools by default" sets the product apart for enterprise buyers. "63 tools" does not **[inference]**.

### PM-10 — License strategy (questions for counsel)

- **Why GPL at all.** GPL-3.0 appears to be inherited, not chosen (`TODO:3074-3076`). If so, the owner may lack the unilateral right to relicense or dual-license the whole codebase. Whether the re-authored packages are free of that obligation (IND-5 plugins, IND-6 types) is exactly the provenance question in PM-01.
- **Enterprise friction** [inference]. Running a GPL CLI internally generally does not trigger distribution duties. However, many enterprise OSS policies flag GPL by default.

  The friction lands hardest on the **extension surface**: `@syncrona/types` and the plugin contract. Teams writing their own plugins or MCP integrations will ask whether their code becomes a derivative.
- **Inbound = outbound, no CLA/DCO** (`GOVERNANCE.md:75-76`).
  - With 0–few external contributors today, the owner still holds the option of a permissive license for the types/plugin SDK, or a dual license. That assumes the provenance answer allows it.
  - Each external PR merged under GPL-only closes that option a little further.
  - Decide before the first meaningful external contribution.
- **Monetization.** TODO already concludes that GPL forecloses a closed paid tier (`TODO:3082-3083`). Support, SLA, training or hosted options remain open.

### PM-11 — Trademark

NOTICE has a correct nominative disclaimer. Three items are still worth a lawyer's look **[questions for counsel]**:
1. "Syncro**Now**" sits next to ServiceNow's "Now" family of marks (Now Platform, Now Assist, `now-sdk`) in the same field of use.
2. `@syncrona/babel-preset-servicenow` places the mark inside a product identifier.
3. The site badge "platform: ServiceNow" links to servicenow.com, and the hero reads "Your ServiceNow code".

Point 3 is likely fine as nominative use [inference].

Brand is "decided" according to ROADMAP (`ROADMAP.md:385-389`) but BA6 is still open in TODO (`TODO:3069`). A rename is cheapest now, while there are about 79 monthly downloads.

### PM-12 / PM-13 — The funnel cannot be measured, and the launch skipped the project's own sequencing

- GO_TO_MARKET lists the post-launch metrics but says "Set target values (currently missing) before launch" (`docs/GO_TO_MARKET.md:58-63`).
- BUSINESS_ANALYSIS says "no business KPIs" (`docs/BUSINESS_ANALYSIS.md:111`).
- There is no telemetry, which is correct for trust.
- The Discussions contact link says "enable Discussions on the repo to use this" (`.github/ISSUE_TEMPLATE/config.yml:8`), so Discussions may be off.
- All 17 packages have **0 `keywords`**, and none has `bugs` or `funding` fields. npm search ranking and the "Fund" prompt both depend on these.

### PM-14 — Bus factor

GOVERNANCE is honest about the bus factor but has no mechanics:
- no second npm owner on the `@syncrona` scope
- no documented release runbook handoff
- no CODEOWNERS file, no PR template (baseline §4.2)
- no "maintainer emeritus" or escrow plan

For an enterprise, "what happens if Ivan stops" needs a one-paragraph concrete answer.

### PM-15 / PM-16 — Docs ergonomics

- The README has 1,316 lines, starting with a TOC of reference sections. GTM's own checklist asks for "value statement on top, 90s demo GIF, quickstart that works cold" (`docs/GO_TO_MARKET.md:49`).
- TODO violates its "active work only" policy (`TODO:3-5`). It has 258 done items and 8 open.

### PM-18 — Validation instance provenance

- Live verification and the blocked CLEAN item use a "shared vendor instance" (`ROADMAP.md:27`, `docs/COMPATIBILITY.md:29`).
- If that instance, or the credentials, belong to an employer or a client, it adds to the employer-IP question already listed in BA8 **[question for counsel]**.
- Moving verification to a personal developer instance (PDI) removes the question going forward [inference].

---

## 6. Recommendations

Effort is in Opus-5.5 hours, where one hour is one autonomous agent session at this repo's gate standard. "owner" marks owner-only work (legal, business, accounts).

| ID | Recommendation | Priority | Effort | Depends on | Owner-blocked? |
|---|---|---|---|---|---|
| R-01 | **Close the IP/provenance gate properly.** Engage a lawyer with a provenance dossier the agent prepares. The dossier should cover: the legacy upstream's license and copyright holders; the MIT→GPL history (`TODO:3073-3083`); the IND-1..9 method and line-match evidence; the NOTICE-stripping decision; the squash; the employer IP-assignment terms; and the validation-instance question. Ask counsel for: GPL-only vs -or-later; required attribution; whether the re-authored packages can carry another license; and whether to pause promotion until sign-off | P0 | 2 h + owner | — | Yes |
| R-02 | **Preserve evidence before anything is garbage-collected.** Make a private, off-repo `git bundle --all` of the pre-squash refs plus the IND-era diffs, and record its hash and location in an internal note | P0 | 0.5 h | — | Partly (owner stores it) |
| R-03 | **Freeze changes to NOTICE and the CHANGELOG tail until counsel answers**, then apply the answer. Either restore an attribution section in NOTICE, or remove the tail (`CHANGELOG.md:1577-1641`) and record the decision. Fix the compare links either way | P0 | 0.5 h (after R-01) | R-01 | Yes |
| R-04 | **Status truth pass, plus a gate for it.** Align SECURITY/GOVERNANCE/SUPPORT with 1.x, and define supported versions (e.g. latest minor plus security fixes for N-1). Fix the ROADMAP status prose and release block, COMPATIBILITY D8 and the COMPARISON AI row. Extend the drift checker to fail on "pre-1.0", "0.x" or a stale "Current version" in status docs | P0 | 4 h | — | No |
| R-05 | **One message everywhere.** Put the launch positioning in the first 15 lines of the README, the site hero, GTM, BUSINESS_ANALYSIS §1, the ROADMAP header and the npm `description` of `syncrona` and `@syncrona/mcp-server`. Replace the emoji overview. Add a 5-command "existing scope → Git in 2 minutes" quickstart at the top, and move the reference material to `docs/` | P0 | 4 h | — | No (owner approves copy) |
| R-06 | **Define v1.3.0 "Brownfield"** in ROADMAP (§7 below). Retarget the release-progress block. Close CLEAN out of scope, or hand it off | P1 | 1.5 h | R-05 | No |
| R-07 | **Scope tiers.** Add Core / Supported / Experimental tiers to `docs/VERSIONING.md`, the README and CLI help: experimental commands print a one-line notice. Feature-freeze the Experimental tier, including the native Fluent engine, for two minors | P1 | 3 h | R-06 | Owner decision on the tier list |
| R-08 | **Safe-by-default MCP toolset.** Add `SYNCRONA_MCP_TOOLSET=core\|full` (default `core`, about 12–15 read and analysis tools). High-blast-radius tools are opt-in only. Document it as the product's angle in the MCP market | P1 | 6 h | R-07 | No |
| R-09 | **Demand validation sprint (BA1/BA2).** Run 5 interviews recruited from LinkedIn launch responders using `docs/VALIDATION_INTERVIEWS.md`, and run 1 design-partner pilot on a real brownfield scope | P1 | owner | — | Yes |
| R-10 | **Measure the funnel without telemetry.** Set KPI targets in GTM and add a small weekly snapshot script for npm downloads, GitHub traffic, stars, issues and Discussions (internal, not published). Add a "Brownfield success story" issue/Discussion template | P1 | 2 h | — | Owner enables Discussions |
| R-11 | **Trademark check.** Ask counsel about "SyncroNow" and the `babel-preset-servicenow` package name. Prepare 3 fallback names and a rename cost estimate now, while downloads are low. Close BA6 in TODO in line with the ROADMAP | P1 | 1 h + owner | R-01 (same lawyer) | Yes |
| R-12 | **License strategy decision.** Following counsel's answer, choose: (a) GPL everywhere, plus a clear "using the CLI/MCP does not make your code GPL" FAQ; (b) a permissive license for `@syncrona/types` and the plugin SDK; or (c) a CLA for future dual licensing. Adopt DCO now regardless | P2 | 1 h + owner | R-01 | Yes |
| R-13 | **Community and npm hygiene.** Add a PR template, CODEOWNERS, "good first issue" labels and 5 seeded starter issues. Add `keywords`, `bugs` and `funding` to all 17 `package.json` files | P1 | 2 h | — | No |
| R-14 | **Continuity mechanics.** Add a second npm scope owner or a trusted backup (or move to an npm org), a release runbook in GOVERNANCE and a concrete succession paragraph. Recruit a co-maintainer from pilot teams | P2 | 1 h + owner | R-09 | Yes |
| R-15 | **Planning hygiene.** Move done TODO items to DONE (target: TODO under 300 lines). Archive the historic ROADMAP sections (v0.5, v1.0 narrative) to `docs/history/`. Fix the root `package.json` version | P2 | 3 h | R-06 | No |
| R-16 | **Enterprise evaluation pack.** One page covering data flow, what touches the instance, credential handling, MCP guardrails and tiers, an SBOM per release (CycloneDX from the lockfile in `release.yml`), and the support policy. Decide whether to offer paid support (BA5) | P2 | 4 h + owner | R-04, R-08 | Partly |
| R-17 | **Brownfield compatibility proof.** Live-verify the core loop on Xanadu and Zurich PDIs, recording the results in COMPATIBILITY. Move validation off the shared vendor instance | P2 | 3 h + owner | — | Owner provisions PDIs |
| R-18 | **Brownfield demo asset.** A 90-second asciinema/GIF of an existing scope landing in Git with a diff and a PR, plus a public sample repo | P3 | 3 h | R-05 | No |
| R-19 | **Cut from plans.** Remove from active plans: the Homebrew tap, the native Windows installer, the SSO auth-code grant and SDK-F4. Re-open each only on a demand signal | P3 | 0.5 h | R-06 | Owner decision |

**Total agent effort: about 42 Opus-5.5 hours**, plus owner work on R-01, R-09, R-11, R-12 and R-14 (legal, interviews, accounts).

---

## 7. Proposed next release — v1.3.0 "Brownfield"

**Theme:** "Your existing scoped apps in Git in minutes — no rewrite, nothing installed." The release is about message, focus and trust, not new features.

**Scope**
1. R-05: positioning everywhere, plus a README quickstart that works cold.
2. R-04: truthful status and support docs, plus the status drift gate.
3. R-07: Core / Supported / Experimental tiers, with notices in the CLI.
4. R-08: MCP `core` toolset as the default.
5. R-13: npm metadata and community templates.
6. R-17: live verification of the core loop on two more ServiceNow releases.
7. R-03: only if counsel has answered by then; otherwise ship without touching NOTICE or the CHANGELOG tail.

Explicitly **out of scope**: new commands, new MCP tools, native Fluent engine work and the Homebrew tap.

**Exit criteria**
- [ ] `npm run check` is green, and the new status-drift gate passes. No "pre-1.0" or "0.x" remains in policy docs.
- [ ] The README's first screen carries the launch positioning and a quickstart of 5 commands or fewer. A cold run on a fresh PDI takes 10 minutes or less (timed by the owner).
- [ ] `syncrona mcp` with default settings exposes only the `core` toolset. `full` needs explicit opt-in. Both are documented.
- [ ] Every Experimental command prints its tier notice, and VERSIONING states the stability promise per tier.
- [ ] COMPATIBILITY shows ✅ for at least 2 ServiceNow releases on non-shared instances.
- [ ] IP gate status is reported honestly: either signed off, or "under legal review" with the date of engagement.

**KPIs** (internal, measured weekly via R-10; targets are 60 days after release; these are starting points [inference])

| KPI | Baseline | Target |
|---|---|---|
| npm downloads / month (`syncrona`) | ~79 | 300 |
| Brownfield activations reported (issue, Discussion or interview: "existing scope in Git") | 0 | 5 |
| Validation interviews completed (BA1) | 0 | 5 |
| Design-partner pilots running (BA2) | 0 | 1 |
| External issues / Discussions opened | ~0 | 10 |
| External PRs merged (under the decided DCO/CLA regime) | 0 | 1 |
| Time-to-first-push on a cold PDI | unmeasured | ≤10 min |

---

## 8. Open questions for the owner

1. **Legal:** Was the legacy upstream GPL-licensed, and who holds its copyrights? Has an employer IP-assignment clause ever covered this work? Will you pause further promotion until counsel answers (R-01)?
2. **NOTICE:** Removing the provenance notes (2026-10-18) — was that cleared with anyone? Would you restore an attribution section if counsel advises it?
3. **Strategy:** Is the goal to *complement* Fluent (the launch message) or to *replace* now-sdk (the internal goal)? The answer decides whether the native Fluent engine is frozen or funded.
4. **Tiers:** Do you agree with the Core / Supported / Experimental split in §5 PM-04? In particular: is `mirror` "Supported", and is the native Fluent engine "Experimental"?
5. **Validation instance:** Whose instance is the "shared vendor instance", and may it be used for a personal open-source project? Can verification move to personal PDIs?
6. **Brand:** Would you consider a rename if counsel flags "SyncroNow"? What is the acceptable window — before 1.3.0?
7. **Business model (BA5):** OSS-only, or OSS plus paid support / priority fixes? Is there a price point you would test in the interviews?
8. **Continuity:** Is there anyone you would trust as a second npm scope owner or backup maintainer today?
9. **Launch response:** Which LinkedIn responders (if any) have an existing scoped app and could be the first interview or pilot?
