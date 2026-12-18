# SyncroNow AI — Business Analysis

> Author lens: Business Analyst (BABOK-aligned). Companion to the engineering
> docs ([ARCHITECTURE.md](ARCHITECTURE.md), [PRODUCT_STATE.md](PRODUCT_STATE.md)).
> Original assessment dated 2026-08-17. Use ROADMAP.md for current delivery status. This document is the product/market source of truth;
> the engineering `TODO`/`DONE` track delivery against it.

## 1. Product vision

**For** ServiceNow scoped-application developers and the teams that ship them,
**who** are constrained by in-platform Studio source control and manual change
movement, **SyncroNow AI is** a local-first CLI + AI (MCP) toolchain **that** lets
them edit, version, build, analyze, and deploy scoped-app code with standard
software-engineering practices, **unlike** Studio's built-in Git, **our product**
needs no companion scoped app on the instance and adds an AI/MCP layer for metadata, dependency, and impact analysis.

Bring existing ServiceNow scoped apps into Git as editable files. Use the same CLI for now-sdk and Fluent projects.

## 2. Target users (personas) & ICP

| Persona | Context | Top pain | What success looks like |
|---|---|---|---|
| **P1 — Platform Developer ("Dana")** | Builds 1–3 scoped apps; lives in VS Code, wants Git/TS | Studio source control is clunky; no local build/test | Edits locally, pushes on save, reviews diffs in Git |
| **P2 — Dev Lead / Architect ("Marco")** | Owns several scopes + a CI/CD pipeline | No automation, no visibility into dependencies/impact | Repeatable build→deploy per scope; impact analysis before change |
| **P3 — ServiceNow Consultancy / SI ("Acme Partners")** | Many clients/instances | Context-switching across instances; onboarding new devs | Multi-instance workflow; fast, documented onboarding |
| **P4 — AI-assisted Developer ("Nia")** | Uses LLM/MCP clients | LLMs can't see ServiceNow metadata/relationships | MCP tools give the model scope knowledge & impact graphs |

**Ideal Customer Profile (initial beachhead):** ServiceNow consultancies / SIs
and mid-size internal platform teams (P2/P3) that already use Git and CI and run
**multiple** scoped apps — they feel the pain most and adopt tooling fastest.
The AI/MCP angle (P4) is the differentiating wedge, not the entry point.

## 3. Quantified value proposition (hypotheses to validate)

Current docs sell features, not outcomes. Proposed measurable claims to test
with early adopters (each needs a baseline + after measurement):

- **Cycle time:** reduce "edit → running in instance" from minutes (Studio
  save/navigate) to seconds (watch-mode push on save). Target: −50% edit loop.
- **Change safety:** Git diff/PR review on scoped code → target measurable drop
  in post-deploy defects vs Studio-only flow.
- **Onboarding:** new dev productive on a scope in < 1 day via `init` + docs,
  vs multi-day Studio orientation.
- **Impact analysis:** dependency/impact report in one MCP call vs manual
  spelunking — target hours → minutes before a risky change.

> These are **hypotheses**, not proven numbers. The #1 BA gap is that none of
> them is measured yet — see KPIs (§7) and the validation plan (§11).

## 4. Competitive positioning

| Alternative | Strengths | Where SyncroNow AI wins | Where it must catch up |
|---|---|---|---|
| **ServiceNow SDK (now-sdk / Fluent)** | Author application metadata as code | Pull existing records into files without a rewrite | Defer native SDK compilation to the SDK |
| **ServiceNow Studio + native Git** | First-party, supported, OAuth/SSO | Local editor, build pipeline (TS/Babel/Webpack), AI/MCP analysis, multi-scope CLI | First-party trust, OAuth/SSO, support SLA |
| **Bespoke scripts / update sets** | Zero tooling cost | Repeatable, documented, testable, automatable | "Already works for us" inertia |

**Sharpest message:** *Native Git moved your code into Git; SyncroNow AI moves your
**workflow** into modern engineering — build pipelines, multi-scope CLI, and an
AI layer that understands your scope.* Publish this as a one-page comparison.

### SWOT

- **Strengths:** strong engineering quality (gates, tests, audit=0); works
  with/without companion app (low adoption friction); timely AI/MCP layer;
  registry-driven extensibility.
- **Weaknesses:** no authorization-code SSO (OAuth grants, API key and mTLS ship,
  but SSO is what enterprises ask for); single maintainer (bus factor 1);
  fragmented brand; npm only, no Homebrew/Windows installer; the at-rest key
  falls back to a machine-derived value when no keychain is available.
- **Opportunities:** AI-assisted ServiceNow dev is early and differentiating;
  SI/consultancy beachhead; plugin ecosystem.
- **Threats:** ServiceNow improves native Git further; IP/provenance ambiguity;
  enterprise security policies that forbid Basic auth / password storage.

## 5. Stakeholder analysis

| Stakeholder | Interest | Influence | Engagement |
|---|---|---|---|
| Maintainer/author | Ships & sustains the tool | High | Owns roadmap; **bus-factor risk** (§9) |
| Adopting dev teams (P1–P3) | Daily workflow value | High | Need a feedback channel (currently none) |
| ServiceNow platform owners / security | Compliance, data handling | High (gate) | Need OAuth, data-handling statement, support |
| AI/MCP client users (P4) | Tooling for LLMs | Medium | Early differentiator |
| Legal / employer (provenance) | IP ownership, trademark | High (gate) | **Verify before public distribution** (§9 R1) |

## 6. Requirements (high level)

### Functional (have / gap)
- FR-1 Local edit→build→push of scoped code — **have** (dev/push/build/deploy).
- FR-2 Download/refresh scope from instance — **have**.
- FR-3 Multi-instance / profiles — **have** (login/use/instances, profiles).
- FR-4 AI/MCP analysis (metadata, dependency, impact, docs) — **have** (~60 tools).
- FR-5 Diagnostics (status, doctor, check-env) — **have**.
- FR-6 OAuth password grant is available on CLI and MCP. Validate SSO requirements separately.
- FR-7 See [product state](PRODUCT_STATE.md) for download and recovery support.

### Non-functional requirements
- NFR-1 Run `npm run check` and both [audit gates](../SECURITY.md#dependency-audit-posture) on the candidate commit.
- NFR-2 Linux and macOS have required checks. Windows support is best effort.
- NFR-3 Prefer the keychain or a managed key. Verify the source with `syncrona doctor`. Machine-derived storage provides limited protection.
- NFR-4 Use GitHub Issues for support and the private reporting process in SECURITY.md for sensitive issues. No SLA applies.
- NFR-5 npm distribution is available. Homebrew and a native Windows installer remain open.
- NFR-6 Review the [compatibility matrix](COMPATIBILITY.md) and obtain evidence on the target family.

## 7. Success metrics (KPIs)

The [release KPI sheet](../ROADMAP.md#release-kpis) defines the current targets.
The broader measures below are research proposals.

| Goal | KPI | Source |
|---|---|---|
| Adoption | weekly npm downloads; # active workspaces | npm stats; opt-in telemetry (G7) |
| Activation | % installs that reach a first successful `push` | opt-in telemetry / survey |
| Time-to-value | median time from `install` → first `push` | telemetry / user interviews |
| Retention | teams still pushing after 30/90 days | telemetry |
| Reliability | push success rate; CI green rate | logs / CI |
| Community | # external contributors; issue response time | GitHub |

Pre-req: an **opt-in** diagnostics/telemetry mechanism (G7) — privacy-respecting,
off by default. Until then, run structured user interviews (§11).

## 8. Roadmap prioritized by business value (MoSCoW)

Historical priorities. See [the roadmap](../ROADMAP.md) for delivery status. This list groups the original backlog (D5, G1–G17, DX1–DX24) by **adoption impact**,
not technical risk.

- **Must (unlock the addressable market):**
  - G1 OAuth 2.0 / SSO (FR-6) — removes the #1 enterprise gate.
  - D5 distribution + first npm release — removes the install gate (no product
    without shipping).
  - ServiceNow compatibility matrix (NFR-6) — enterprise procurement need.
  - Provenance/IP clearance (§9 R1) — legal gate before public push.
- **Should (raise trust & conversion):**
  - Support channel + SECURITY/data-handling + issue templates (NFR-4).
  - Stronger at-rest crypto / OS keychain (AR2/D5) (NFR-3).
  - One-page competitive comparison; quantified value page (§3/§4).
  - Brand unification (one name).
- **Could (delight / stickiness):**
  - Opt-in telemetry for KPIs (G7); download progress/resume (G3); `--flat`
    mode (DX17); `repair` (DX18); richer dry-run/progress UX.
- **Won't (now):** mutation testing (G13), perf bench (G14) — engineering
  hygiene, not adoption levers; revisit post-1.0.

## 9. Risk register

| ID | Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|---|
| **R1** | **Provenance / IP** — ownership and clearance to distribute the code publicly must be confirmed before a public release. | High (legal) | Medium | Verify IP ownership and distribution rights **before** any public release; document a clear license/CLA; "ServiceNow" is a trademark of ServiceNow, Inc. — add disclaimer. |
| R2 | Enterprise SSO policies may restrict adoption | High | High | Validate supported grants and identity provider requirements with pilot teams. |
| R3 | Bus factor 1 — single maintainer | High | Medium | Document ownership; recruit co-maintainer; reduce knowledge silos (docs are now good). |
| R4 | ServiceNow extends native Git, eroding differentiation | Medium | Medium | Lean into the AI/MCP and multi-scope CLI moat; ship fast. |
| R5 | Weak at-rest credential crypto / data handling | Medium | Medium | Verify the active key and review SECURITY.md with the operator. |
| R6 | Install friction on non-npm paths | High | Medium (was High) | Retired for npm — `npx syncrona` works since 0.9.1 (2026-08-17). Homebrew tap + native Windows still open under D5. |
| R7 | Brand fragmentation hurts discoverability | Low | High | Unify on one name across npm/repo/CLI. |
| R8 | No user-research loop → building the wrong things | Medium | Medium | Run interviews; instrument KPIs; tie roadmap to demand. |

## 10. Adoption funnel & enterprise-readiness gate

**Funnel (current friction in bold):**
discover → install (`npx syncrona`, published; **Node 22 / WSL on Windows**) → init →
first push (Basic, OAuth, API key or mTLS; keychain-backed store) → daily use → **team rollout (no
support/SLA, compatibility unknown)** → advocate.

**Enterprise-readiness checklist (procurement will ask):**
- [~] OAuth/SSO auth (R2) — OAuth 2.0 password grant on CLI + MCP; full SSO/
  authorization-code remains.
- [x] Data-handling & security statement (SECURITY.md) — *2026-06-13*; **AI/MCP
  data-flow boundary added 2026-06-22** (SN data → LLM provider trust boundary).
- [~] ServiceNow version compatibility matrix — `docs/COMPATIBILITY.md` *added
  2026-06-22* (expected-compatible; live-instance verification still open, CR22).
- [~] Support model / SLA / contact — `GOVERNANCE.md` *added 2026-06-22* (best-
  effort model + bus-factor mitigation documented; **no SLA**, bus factor still 1).
- [~] License & IP clearance (R1) — relicensed to GPL-3.0 + attribution
  *2026-06-22*; legal sign-off (variant + proprietary-code clearance) still owner.
- [x] At-rest credential strength (keychain) — OS keychain is the default backend
  *(D5, 2026-06-21)*.

**Companion documents (added 2026-06-22, BA gap pass):**
[COMPATIBILITY.md](COMPATIBILITY.md) (G-G), [GO_TO_MARKET.md](GO_TO_MARKET.md)
(G-B), [VALIDATION_INTERVIEWS.md](VALIDATION_INTERVIEWS.md) (G-A, the #1 gap),
[../GOVERNANCE.md](../GOVERNANCE.md) (G-D), SECURITY.md "AI / MCP data flow" (G-C).
**Still the gating gap: G-A demand validation is unstarted — every other artifact
assumes a demand that has not been measured.**

## 11. Validation plan (next 2–4 weeks, BA actions)

1. **5–8 user interviews** across P1–P3 (esp. SI/consultancy beachhead): confirm
   top pains, current alternative, willingness to switch, must-have auth.
2. **Baseline the value hypotheses** (§3) with 1–2 pilot teams: measure edit-loop
   time, onboarding time, impact-analysis time before/after.
3. **Competitive teardown** vs native Git + the ServiceNow SDK → one-page comparison.
4. **Decide business model** (OSS + paid support? OSS only? internal?) and
   maintainer/ownership — resolves R1/R3 framing.
5. **Instrument KPIs** (§7) once opt-in telemetry (G7) lands.

## 12. What this document changed (implemented 2026-06-13)

- Added this BA report (vision, personas, quantified value, competitive/SWOT,
  stakeholders, requirements, KPIs, MoSCoW roadmap, risk register, funnel,
  validation plan).
- Added `SECURITY.md` (disclosure + data-handling statement) — closes part of
  the enterprise-readiness gate.
- Added GitHub issue/feature templates + support config — opens the
  user-feedback loop (R8, NFR-4).
- README: ServiceNow trademark disclaimer + compatibility note + links here.
- Logged BA findings as `BA1–BA8` in `TODO` for delivery tracking.

Still **owner actions** (cannot be implemented in-repo): IP/provenance clearance
(R1), business-model decision, OAuth (G1), distribution (D5), brand unification,
and the user-research/validation program (§11).
