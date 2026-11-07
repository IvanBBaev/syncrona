# Product, DX and funnel — holistic analysis 2026-11-07

| | |
|---|---|
| Subject | `main` at `3086f15` (local; `origin/main` at `cce52b6`) |
| Date | 2026-11-07 |
| Lens | The funnel from first contact to first push, and what the data says: public counters, the README first-run path, first-hour error messages, positioning consistency, the ER-35 validation kit, docs IA, competitive framing |
| Scope | `README.md`, `docs/index.html`, `docs/GO_TO_MARKET.md`, `docs/VALIDATION_INTERVIEWS.md`, `docs/BUSINESS_ANALYSIS.md`, `docs/COMPARISON.md`, `docs/MIGRATING_FROM_NOW_SDK.md`, `docs/TROUBLESHOOTING.md`, `docs/PRODUCT_STATE.md`, `.github/ISSUE_TEMPLATE/`, `scripts/funnel-snapshot.mjs`, `docs/ai/funnel/snapshots.jsonl`, `packages/*/package.json`, `ROADMAP.md`, and in `packages/core/src/`: `cliCommands`, `commands`, `wizard`, `bootstrap`, `authCommands`, `mcpCommand`, `diagnosticsCommands`, `errorTaxonomy`, `commandHelpers`, `updateSetGuard`, `devCommands`, `Watcher`, `appUtils` |
| Method | Read of the files above; offline runs of the built CLI (`HOME=<scratch> SYNCRONA_USE_KEYCHAIN=0 CI=1 NO_COLOR=1 node packages/core/dist/index.js --version`, `--help`, `init|login|push|mcp|check-env|doctor --help`); `curl -s https://api.npmjs.org/downloads/point/last-month/<pkg>` for the four packages; `gh api repos/IvanBBaev/syncrona` and `.../traffic/{views,clones,popular/referrers,popular/paths}`; `grep` for every tagline, link and message. No instance call, no `login`, no `init`, no `push`; the snapshot file was not written. |
| Not verified | Share of automated downloads in the npm counts; what `aocr.org` is; the interactive `login`/`init` wizard against a live instance; the Windows/WSL path; PM-01…PM-18 of the 2026-10-29 product review (only the preview was read, so overlaps there are possible) |
| Score | 5.5 / 10 |

## 1. Score: 5.5 / 10

The product guards the first push well: `--help` is side-effect free (ER-12), the wizard refuses
to start without a stored profile (ER-13), the MCP step asks before writing client configs
(ER-24), and `push` reads every record back and refuses the Default update set. What is missing is
the funnel around it. The v1.3.0 KPIs cannot be read from the data the project collects: the
weekly snapshot records two of four packages, the four optional-package counts are near-uniform
(an automated floor), and the four non-npm KPIs have no field anywhere. The README quick start
stops at `git commit` and never shows the push the KPI measures, the Pages landing shows a third
flow, and the positioning approved in D4 lives on four surfaces while at least seven top-level
messages are live. The 14-day traffic shows 33 unique visitors, 23 of them from one unexplained
referrer on one day — there is no human funnel to optimise yet, only one to instrument.

## 2. Strengths

- `node packages/core/dist/index.js --version` with a scratch `HOME` printed `1.2.0` in 3.7 s wall,
  touched no store and ran no update check (`packages/core/src/bootstrap.ts`, `isSideEffectFreeInvocation`) — ER-12 holds.
- `wizard.ts:187-194,213-215` stop `init` with "Run 'syncrona login' first" / "profile … is incomplete" before any instance call — ER-13 holds.
- `mcpCommand.ts:525-555` lists the exact files it would write (including `.syncrona-mcp/secrets.json`) and prompts "Configure the MCP clients now?" — ER-24 holds; `--ci` or no TTY leaves configs unchanged with a hint.
- `updateSetGuard.ts:39-56` and `pushCommand.ts:26` refuse a push into the Default, a foreign or a closed update set with a message that names the fix (`--update-set`, `--allow-default-update-set`).
- `docs/TROUBLESHOOTING.md:29-38` is a real 401/403 table (wrong creds, OAuth refresh, roles/ACL, stale `.env`, API-key header); `:44-45` covers ENOTFOUND and a URL pasted as host; `instanceHost.ts:9-18` normalises the latter.
- `docs/MIGRATING_FROM_NOW_SDK.md:1-60` frames now-sdk honestly ("overlap but are not the same thing") with a command map.
- Link check over `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `SUPPORT.md`, `GOVERNANCE.md`, `docs/*.md`, `packages/*/README.md`: 109 relative Markdown links, 0 broken.
- `scripts/funnel-snapshot.mjs`, `docs/GO_TO_MARKET.md:65-79` and the success-story template exist (ER-35 kit, OPS-11 closed).

## 3. Funnel numbers (internal metrics, not marketing)

| Metric | Value | Source and date |
|---|---:|---|
| npm `syncrona`, last month | 246 | `curl -s https://api.npmjs.org/downloads/point/last-month/syncrona`, 2026-11-07 |
| npm `@syncrona/mcp-server`, last month | 314 | same endpoint, 2026-11-07 |
| npm `@syncrona/mirror`, last month (optional package) | 229 | same endpoint, 2026-11-07 |
| npm `@syncrona/fluent`, last month (optional package) | 244 | same endpoint, 2026-11-07 |
| npm `syncrona` / `@syncrona/mcp-server`, last week | 26 / 40 | `docs/ai/funnel/snapshots.jsonl`, entry 2026-11-06 |
| GitHub stars / forks / open issues (all Dependabot PRs) / Discussions | 3 / 0 / 8 / off | `gh api repos/IvanBBaev/syncrona`, 2026-11-07 |
| Views, 14 days: total / unique | 76 / 33 | `gh api .../traffic/views`; spikes 2026-10-30 (15/4), 2026-11-01 (26/1), 2026-11-05 (18/18) |
| Clones, 14 days: total / unique | 143 / 72 | `gh api .../traffic/clones`; spike 2026-10-27 (42/18) |
| Referrers, 14 days (count/uniques) | aocr.org 23/23, linkedin.com 4/3, ivanbbaev.github.io 2/1, Google 1/1, com.linkedin.android 1/1, github.com 1/1 | `gh api .../traffic/popular/referrers`, 2026-11-07 |
| Popular paths, 14 days | Overview 14/12, `/tree/main` 3/3, `/pulls` 3/2, `/tree/main/packages` 3/2, `README.md` 3/1, `docs/MCP_TOOLS.md` 3/1, `/tree/main/docs` 3/1, `ROADMAP.md` 2/2, `pull/29` 2/2 | `gh api .../traffic/popular/paths`, 2026-11-07 |
| Interviews / pilots / brownfield activations / time-to-first-push | not recorded anywhere | `grep` of `scripts/funnel-snapshot.mjs` and `docs/ai/`: no field, no log |

Reading (PLAUSIBLE): two optional packages that nobody installs on purpose (229, 244) sit within
10 % of the main CLI (246) — the month is dominated by mirrors, CI and scanners. The human signal
is the 33 unique viewers, of whom 23 arrived from `aocr.org` on a single day and 5 from LinkedIn;
the Pages landing sent 1 unique visitor to the repository. Clones (72 uniques) exceed viewers,
which fits Dependabot and CI, not developers.

## 4. First-run path (README read literally, cold PDI)

| # | Step | README | Code | Stall point |
|---|---|---|---|---|
| 1 | `npm i -g syncrona` | `README.md:15-33` ("Node.js 22+; on Windows, run inside WSL2"); `:184-199` "Node.js version 22.0 or later" | `packages/core/package.json:15-17` `engines.node >=22.12.0`; `check-env` tests `nodeMajor >= 22` (`diagnosticsCommands.ts:596-666`) | Three different Node floors (22.0 / 22 / 22.12.0); the README does not say to run `check-env` first |
| 2 | `syncrona login` | `:15-33` "instance URL + credentials" | `authCommands.ts:386` instance prompt, `:418-421` picker of 5 methods (Basic default), `:448-452` one failure message for every cause, then `process.exit(1)` | Method choice with no guidance on which a PDI needs; any 401/403/DNS/timeout prints "Cannot authenticate to <host> using <method>. Check the instance URL and credentials." |
| 3 | `mkdir my-app && cd my-app && git init` | `:15-33` | — | Pages quick start (`docs/index.html:411-510`) has no `git init` and no commit; it goes `login` → `init` → `dev` |
| 4 | `syncrona init` | `:15-33`; `init --help` "Provisions an initial project for you", no mention that `login` must come first | `commands.ts:299-352`; `wizard.ts:330-342` "Source directory:", `:81-105` zero-app path ("Create a new scoped app in ServiceNow Studio first"), app picker, download, "Setup complete. Run 'npx syncrona dev'…" | A cold PDI has zero scoped apps: the wizard exits 1 unless the user types a scope by hand; `--new` (the way out) is not in the quick start; `--dry-run` without `.env` refuses (`commands.ts:334-341`) |
| 5 | MCP client prompt | not in the quick start | `mcpCommand.ts:525-555` | Fine on a TTY (consent + file list); under `--ci`/no TTY silently skipped with a hint |
| 6 | `git add -A && git commit` | `:15-33` — the quick start ends here | — | No push is shown; the KPI "time-to-first-push" has no documented path to measure |
| 7 | first `push` (not in the quick start) | `:44`, `:418-424` mention the Default-update-set refusal and `--update-set` | `commandHelpers.ts:97-130` `scopeCheck` (session scope must equal the manifest scope); `updateSetGuard.ts:39-56` | Two refusals a first-time user meets only at the push: wrong session application scope, and no update set selected. Neither prerequisite is in the quick start |

## 5. Taglines inventory (top-level messages that are live)

| Surface | Message | Matches D4 (`ROADMAP.md:415`)? |
|---|---|---|
| `README.md:10-13`, `packages/core/package.json` description, `docs/index.html:30-32` (og:description), `:235-239` (hero lead) | "Fluent is for the apps you'll write next. SyncroNow AI is for the ones you already have…" | yes (ER-17/ER-18 surfaces) |
| `docs/index.html:17` title, `:230-232` eyebrow | "SyncroNow AI — ServiceNow source control & build pipeline" | no |
| `docs/index.html:28` og:title, `:234` h1 | "Your ServiceNow code, in Git." | no |
| `docs/index.html:19-21` meta description | feature list, "27 CLI commands, 6 build plugins … 63 tools" | no |
| GitHub About (`gh api repos/IvanBBaev/syncrona` `.description`, 2026-11-07) | "Modern CLI + AI-ready MCP server for ServiceNow — edit scoped-app code as plain files, version it in Git, and run metadata, dependency and impact analysis." | no (20 topics incl. knowledge-graph, mermaid, impact-analysis) |
| `docs/GO_TO_MARKET.md:9-14`, `docs/BUSINESS_ANALYSIS.md:17-19` | "Treat ServiceNow code like real application code — versioned, testable, automatable, and AI-analyzable, from your own editor." + "Lead with workflow, hook with AI" | no (BA says to put it at the top of README/landing) |
| `docs/BUSINESS_ANALYSIS.md:59-61`, `docs/COMPARISON.md:46-50` | "Native Git moved your code into Git; SyncroNow AI moves your workflow into modern engineering…" | no |
| `packages/mcp-server/README.md:9` vs `packages/mcp-server/package.json:4` | "MCP server package for automating SyncroNow AI + ServiceNow operational tasks from AI chat clients" vs "lets AI assistants read, analyse and safely change existing ServiceNow scoped apps, with production and out-of-scope writes refused" | package.json yes, README no |
| root `package.json:5`, `packages/mirror/package.json:4`, `packages/fluent/package.json:4` | per-package descriptions, workflow wording | neutral |

Count: 7 distinct top-level messages across the public surfaces; D4 is on 4 of them.

## 6. Docs link check and IA

| Check | Result | Command |
|---|---|---|
| Relative `.md` links in `README.md` | 31 distinct targets, 0 broken | `grep -oE '\]\((\./\|\.\./)?[A-Za-z0-9_./-]+\.md' README.md \| sort -u \| wc -l`, each target resolved with `test -f` |
| Relative `.md` links in `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `SUPPORT.md`, `GOVERNANCE.md`, `docs/*.md`, `packages/*/README.md` | 109 link occurrences, 0 broken | same `grep` in a `for` loop over the files, `test -f` relative to each file's directory, 2026-11-07 |
| `README.md` length | 1388 lines; 1316 at `cce52b6` → 1356 at `6ee45d7` → 1388 at HEAD | `git show <rev>:README.md \| wc -l` |
| `README.md:68-76` docs list | leads with `ARCHITECTURE.md` and `PRODUCT_STATE.md` (Pages-INTERNAL) before the user guides | read |
| `README.md:1323-1342` "Getting unstuck" | no row for 401/403, "no scoped apps were found", or the update-set refusal | read |
| `docs/sitemap.xml` | one `<loc>` (the root) | read |
| `docs/ai/` (funnel snapshots, owner actions, outreach drafts) | git-excluded, `git ls-files docs/ai` = 0 | `.git/info/exclude:12` |
| Sincronia mentions in `README.md`, `docs/*.md`, `docs/index.html`, `NOTICE`, `CHANGELOG.md` | 0 | `grep -rli sincronia …` |

## 7. Findings

| ID | Severity | Status | Finding | Evidence | Impact |
|---|---|---|---|---|---|
| PDX-01 | HIGH | CONFIRMED | The v1.3.0 KPI "300 npm downloads/month" cannot be read from the data the project collects, and the four non-npm KPIs are recorded nowhere | `ROADMAP.md:450-454`; `scripts/funnel-snapshot.mjs:26` (`PACKAGES = ["syncrona", "@syncrona/mcp-server"]`), `:85` (`last-week`), `:99-101` (views and clones only); optional packages at 229/244 vs CLI 246 (`curl`, 2026-11-07) | The target is already "met" by the automated floor; interviews, pilots, activations and time-to-first-push can neither be hit nor missed on record (extends ER-35) |
| PDX-02 | HIGH | CONFIRMED | Two KPI frames contradict each other, and the pilot success criterion does not match the KPI | `docs/GO_TO_MARKET.md:68-75` weekly 150/200, stars 30, 5 ext issues, "90 days after v1.3.0"; `ROADMAP.md:450-454` monthly 300, 5 activations, by 2026-12-15, ≤ 10 min first push; `docs/VALIDATION_INTERVIEWS.md:104-106` "within one working session" | Whichever number is read, the other document says it is wrong; the pilot cannot produce the KPI's unit (extends ER-35) |
| PDX-03 | HIGH | CONFIRMED | The README quick start never reaches a push; a cold-PDI first push needs two prerequisites the quick start does not state, and the Pages quick start is a third, different flow | `README.md:15-33` ends at `git commit`; `wizard.ts:81-105` zero-app exit; `commandHelpers.ts:97-130` `scopeCheck`; `updateSetGuard.ts:39-56`; `docs/index.html:411-510` (`login` → `init` → `dev`, no git) | The KPI "time-to-first-push ≤ 10 min" has no documented path; the first failures a new user meets (no apps, scope, Default update set) are discovered, not announced (extends ER-49, ER-59) |
| PDX-04 | MEDIUM | CONFIRMED | Seven distinct top-level messages are live; D4 is on four surfaces (README, core `package.json`, hero lead, og:description) and absent from the title, eyebrow, h1, meta description, GitHub About, GTM, BA, COMPARISON and the mcp-server README | §5 table | ER-17/ER-18 are "done" for the surfaces they listed; the first thing a visitor reads on Pages (title/eyebrow/h1) and on GitHub (About) is the pre-D4 message (extends ER-18) |
| PDX-05 | MEDIUM | CONFIRMED | `login` prints one message for every failure; the "no credentials" wording differs across six commands; three Node floors are stated | `authCommands.ts:448-452`; `appCreator.ts:354` vs `cicdCommand.ts:1056`, `fluentCommand.ts:250`, `mirrorCommand.ts:215`, `queryCommand.ts:66`, `commandHelpers.ts:47,129`; `errorTaxonomy.ts:108-137` lumps 401 and 403; `diagnosticsCommands.ts` `nodeMajor >= 22` vs `engines >=22.12.0` vs README "22.0" | A wrong password, a missing role, a typo in the host and a corporate proxy all read the same at the one moment the user has the least context (extends ER-31) |
| PDX-06 | MEDIUM | CONFIRMED | The validation kit would not yield comparable interviews: leading questions, no consent text, no log template, a redundant pilot step, and the whole evidence trail outside git | `docs/VALIDATION_INTERVIEWS.md:48` (Q6 names the product), `:64-66` (Q9 offers the answers), `:29` "Record (with consent)" without wording, `:77-81` fields but no file, `:97` "`syncrona init`, then `syncrona download`" (init already downloads; `README.md:315` calls download "Only use this if you know what you are doing!"); `success-story` label not created and Discussions off (`config.yml`, `gh api`); `docs/ai/` git-excluded | Five interviews run from this script answer the hypotheses with the interviewer's words; the KPI evidence exists only on this machine (extends ER-35, OPS-04, OPS-11) |
| PDX-07 | MEDIUM | CONFIRMED | Traffic shows no human funnel yet: 33 uniques in 14 days, 23 from one referrer on one day, Pages → repository 1 unique, clones above views | §3 table | Any A/B of README or landing is noise at this volume; the first job is instrumentation and one outreach, not polish (internal metric) |
| PDX-08 | LOW | CONFIRMED | Strategy docs contradict decisions D4 and D10, and the Sincronia lineage is named nowhere public | `docs/GO_TO_MARKET.md:12-14` "lead with workflow", `:33`, `:47` Homebrew; `docs/PRODUCT_STATE.md:1-20` "distribution beyond npm (Homebrew tap, native Windows installer)" as the biggest gap; `docs/BUSINESS_ANALYSIS.md:52-76` §4 has no now-sdk row, SWOT "no Homebrew/Windows installer"; `grep -rli sincronia` = 0 | A reader of the strategy docs plans a launch the roadmap has cut; the competitive table omits the main alternative (extends OPS-10, ER-56) |
| PDX-09 | LOW | CONFIRMED | The README grew by 72 lines after the positioning work; its docs list leads with internal documents; the "Getting unstuck" table misses the three first-hour failures | §6 table; `README.md:68-76`, `:1323-1342` | The diet planned for v1.3.1 starts from a larger base (extends ER-59, DX-12); links themselves are sound |
| PDX-10 | LOW | CONFIRMED | `login` still writes client secrets and API keys to `.env` while the wizard writes `SN_INSTANCE` only; `dev` pushes on save without the update-set guard that `push` has | `authCommands.ts:462-466` (comment: "Secrets (client secret, API key) are written"); `wizard.ts:259-277`; `grep -rln updateSetGuard packages/core/src` = `pushCommand.ts`, `scopeManagement.ts` only; `devCommands.ts:84` → `Watcher.ts:184` `pushFiles(…)`; `appUtils.ts` has no update-set reference | A first-time user who follows the wizard's "Run 'npx syncrona dev'" can land changes in the Default update set that `push` would have refused (extends ER-51; the `dev` gap is CORE-03, already in ER-54) |

## 8. Detailed notes

### PDX-01/02 — what the KPI sheet would need
One table with: metric, unit, source command, cadence, baseline date, target, target date. Today
`ROADMAP.md:450-454` and `docs/GO_TO_MARKET.md:68-75` each hold half of it in different units.
The snapshot script should fetch `last-month` for all four packages (so the optional-package floor
is visible next to the CLI), add `popular/referrers` and `popular/paths`, and accept manual
fields (`interviews`, `pilots`, `activations`, `firstPushMinutes`) from a flag or a sidecar file.

### PDX-03 — the first push on a cold PDI, as the code enforces it
`login` → `init --new --name …` (a PDI has no scoped app; `wizard.ts:81-105`) → edit → select a
non-Default update set in the instance or pass `--update-set` → `push`. The session application
scope must equal the manifest scope (`commandHelpers.ts:97-130`). None of this is in `README.md:15-33`;
`:44` and `:418-424` describe the refusals but not as steps.

### PDX-05 — the login failure path
`authCommands.ts:448-452` catches every error of `checkConnection(8000)` and prints the same
sentence. The taxonomy that could tell them apart (`errorTaxonomy.ts:27-37`) is not applied there,
and it lumps 401 and 403 into one "auth" bucket, so even after ER-31 a missing role would read as a
wrong password.

## 9. Recommendations (Opus 5.5 hours)

| # | Recommendation | Item | Est h |
|---|---|---|---|
| R-01 | Funnel script: `last-month` for all four packages, referrers and paths, manual KPI fields, a bot-floor line (min of the optional packages); keep the local output but add a tracked monthly summary (PDX-01, PDX-07) | new ER-69 (engineering); ER-35 keeps the owner steps | 2 |
| R-02 | One KPI sheet in `ROADMAP.md`, GTM pointing at it; align the pilot success criterion with the KPI unit (PDX-02) | new ER-69; frame decision: owner | 1 |
| R-03 | README quick start through the first push on a cold PDI (`--new`, update set, scope), "Getting unstuck" rows for the three first-hour refusals; make the Pages quick start the same flow (PDX-03, PDX-09) | ER-59 / ER-49 (extend) | 2 |
| R-04 | Positioning sweep to D4: Pages title, eyebrow, h1, meta description; GTM, BA, COMPARISON, mcp-server README; GitHub About and topics (owner) (PDX-04) | ER-56 (note; ER-18 is `done`) | 2 |
| R-05 | `login` distinguishes 401 / 403 / DNS / timeout / TLS through the taxonomy; one shared "no credentials" message; `check-env` enforces `engines` and the README states one Node floor (PDX-05) | ER-31 (extend) | 3 |
| R-06 | Validation kit: de-lead Q6 and Q9, a consent paragraph, an interview-log template with date/interviewer/consent, pilot step 1 = `init` only, structured fields in the success-story template; owner: create the `success-story` label, decide Discussions, send the first outreach (PDX-06) | new ER-69 (kit fixes, 1 h); ER-35 (owner steps) | 1 + 1 owner |
| R-07 | Truth pass on GTM, BA, PRODUCT_STATE against D4/D10; a now-sdk row in BA §4; a lineage line in COMPARISON if D3 allows naming Sincronia (PDX-08) | ER-56 (extend) | 1.5 |
| R-08 | `dev` runs the same update-set guard as `push` before the first save-push of a session; `login` stops writing secrets to `.env` (PDX-10) | ER-54 (CORE-03 already covers the `dev` guard); ER-51 for `.env` | 1 + ER-51's own estimate |

Total new effort: 14.5 h, of which 4 h is the new item ER-69 (funnel instrumentation, one KPI frame, kit fixes), 9.5 h extend open items (ER-31, ER-51, ER-54, ER-56, ER-59) and 1 h is owner time inside ER-35.

## 10. Open questions for the owner

- KPI frame: weekly (GTM) or monthly (ROADMAP), and which horizon — 2026-12-15 or 90 days after v1.3.0?
- What is `aocr.org`, and was the 2026-11-05 spike (18 uniques) an outreach you made? Without that
  the only referrer that matters is unexplained.
- Who recruits the five interviewees and through which channel first (Community, LinkedIn, r/servicenow)?
- Enable Discussions, or route questions to Issues and drop the Discussions references?
- Should the funnel evidence (`docs/ai/funnel/`, interview logs) be tracked in git, so the KPI trail
  survives this machine?
- May the Sincronia lineage be named publicly (D3)? COMPARISON would otherwise keep omitting the
  closest ancestor.

## 11. Handling notes

- No tracked file was modified; the only addition is this file. `git status --short` before and
  after: `?? reviews/2026-11-07/`.
- Network used: the npm downloads endpoint for four packages and `gh api` on the repository and its
  traffic endpoints, as permitted; nothing else. No `*.service-now.com` traffic, no MCP tools.
- The CLI was run only with `--version` and `--help` variants under a scratch `HOME`.
- Findings DX-01…23 (2026-10-29) and OPS-01…11 (2026-11-01) were read and are not repeated; every
  overlap is marked "extends". PM-01…18 were read in preview only.
