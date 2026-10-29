# 07 — Developer Experience & Documentation Review

| | |
|---|---|
| **Role** | Senior Developer Experience Engineer / Technical Writer |
| **Date** | 2026-10-29 |
| **Subject** | `syncrona` monorepo (brand "SyncroNow AI"), npm `syncrona` 1.2.0, 27 CLI commands |
| **Scope** | README, `docs/` (published on GitHub Pages), CONTRIBUTING, SECURITY, CHANGELOG head, `packages/mcp-server/README.md`, CLI help/registry, error and output formatting, init/wizard flow, MCP auto-configure, completion, config docs |
| **Baseline** | `reviews/2026-10-29/00-current-state.md` (docs drift D1–D22 is referenced, not repeated) |
| **Method** | Static reading with `path:line` evidence. The built CLI (`packages/core/dist/index.js`) was run read-only with an isolated empty `HOME`, an empty cwd, no credentials, `SYNCRONA_USE_KEYCHAIN=0` where noted, and a 30 s `alarm` timeout. No instance or network command was run on purpose. Internal relative `.md` links were checked statically with a shell loop. Statements marked **(inference)** are reasoned from code, not observed at runtime. |

---

## 1. Executive summary

**Verdict: 5 / 10.**

The product underneath is strong:

- It has a real command surface.
- Its `--dry-run` contract is enforced.
- Exit codes are documented (0 / 1 / 2 / 130).
- Most command help texts include examples.
- Destructive operations are labelled.
- `check-env`, `instances` and `completion` are good.
- Static relative `.md` links currently resolve (0 broken).

The first hour for a new ServiceNow developer is a different story. It is undermined by:

1. **A README that does not sell or guide.** The first screen is 12 badges plus sponsorship. There are two contradictory quick starts. The 1,316 lines mix tutorial, reference and history.
2. **The first command misbehaves.** `--help` and `--version` load configuration, the credential store, the keychain and the update check. In a real `HOME` this took 6.7 s with the keychain disabled, and hung for more than 120 s with it enabled.
3. **The init path forks against users of the modern auth methods it advertises.** The interactive wizard needs a username and password in the stored profile. It also writes a plaintext password to `.env` and silently edits global Claude Desktop and Cursor configs.
4. **Missing-credential errors never say "run `syncrona login`".**
5. **MCP, the "AI" in the brand, is hard to discover.** The README overview does not mention it. The MCP quickstart assumes a source build and is not linked from the README.
6. **Internal business documents (go-to-market, validation interviews, business analysis) and stale status docs are published on the public Pages site.**

Most fixes are documentation and small CLI changes: about **58 Opus-5.5 hours** in total, of which about 19 h are P0/P1.

---

## 2. Strengths

- **The `--dry-run` contract is enforced, not just documented.** Commands without a preview mode refuse the flag instead of ignoring it (`CLAUDE.md` "Shared option contracts"; observed: `docs --dry-run` exits 1 with an explanation).
- **Good per-command help on the risky commands.** `init --help` and `push --help` have concrete examples and `[DESTRUCTIVE]` labels.
- **Good diagnostics entry points.**
  - `check-env` prints clear ✓ lines.
  - `instances` with no profiles says "No saved instances. Run `syncrona login` to add one." This is the model message the rest of the CLI should copy.
- **Exit-code taxonomy is documented per command family.** `mirror`, `cicd` and `fluent` all use 0 / 1 / 2 (`CLAUDE.md` command reference; README commands table).
- **Shell completion is available.** `completion bash` prints the install hint.
- **The `fluent build` error is specific.** It says "Run `syncrona fluent init` first, or pass --project".
- **The update notifier is careful.** It stays off in CI and when not on a TTY, and has a 1.5 s timeout (`packages/core/src/updateNotifier.ts:158-161, 265`).
- **Docs for the main differentiators exist.**
  - `docs/MIGRATING_FROM_NOW_SDK.md` (251 lines)
  - `docs/MULTI_INSTANCE.md`
  - `docs/TROUBLESHOOTING.md`, which includes a native-Windows row (`docs/TROUBLESHOOTING.md:112`)
  - `docs/MCP_TOOLS.md`, the full tool reference (1,033 lines)
- **The docs drift gate exists.** README and CLAUDE.md command coverage is CI-checked.
- **No broken relative `.md` links** across README, CONTRIBUTING, SECURITY, `docs/*.md` and the mcp-server README (static loop, 0 hits).

---

## 3. Findings

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| DX-01 | High | `--help` and `--version` run the full bootstrap: config load, credential-store preload, keychain and update check. They are slow, can hang, and print a config notice. | `packages/core/src/bootstrap.ts` `init()` order is `loadConfigs` → dotenv → `preloadStoredCredentials` → `runUpdateNotifier` → yargs. Observed: real `HOME` with keychain enabled hung >120 s; with `SYNCRONA_USE_KEYCHAIN=0` it took 6.7 s wall / 0.55 s CPU; isolated `HOME` `--version` took 2.4–2.7 s; "No sync.config.js found; using the default configuration." is printed on `--help`. | The first command a user types feels broken. This hurts trust and CI scripts. |
| DX-02 | High | The interactive `init` wizard only works with password profiles. API-key, OAuth client-credentials and JWT profiles get "No active credentials profile found. Run 'syncrona login' first." | `packages/core/src/wizard.ts` `getWizardCredentials()` (~167-198) requires `user` and `password` **(inference from code; not run against a stored non-Basic profile)**. `login --help` advertises these methods. | Exactly the enterprise users the auth matrix targets hit a misleading dead end at step 3. |
| DX-03 | High | The README has two contradictory onboarding paths, and its first screen is badges and sponsorship, not the pitch. | `README.md:3-8` has 12 badges starting with "status: stable"; `:10-16` sponsorship and 3 donate badges; `:20-24` emoji overview. Quick start `:126-134` is `npm i -g` → `login` → `init`. "Instructions" `:247-271` is `npm init` → `npm i -D` → `npx syncrona init` with no login, and tells the user to gitignore `.env` by hand (the wizard already does it). | Time-to-first-success depends on which section the reader finds. The value proposition ("existing scoped apps into Git, nothing installed on the instance") is not above the fold. |
| DX-04 | High | MCP onboarding assumes a source checkout and is not discoverable. | `docs/mcp-quickstart.md` uses `cd <SYNCRONA_REPO>; npm install; npm run mcp:build; node <SYNCRONA_REPO>/packages/mcp-server/dist/index.js`. `packages/mcp-server/README.md` "Example MCP client config" points at `/absolute/path/to/syncrona_ai/packages/mcp-server/dist/index.js`. Neither shows `syncrona mcp` or the npm bin. The only link to `mcp-quickstart.md` is from `docs/TROUBLESHOOTING.md`; README `:41-87` does not link it. The README overview `:20-24` never mentions AI or MCP. | The "AI" half of the brand is invisible to npm users, and the documented path does not match how the product ships. |
| DX-05 | High | `init` silently writes per-user global configs of other applications. | `packages/core/src/commands.ts:299-351` calls `mcpCommand({autoConfigure:true})` after the wizard. `packages/core/src/mcpCommand.ts:240-305` writes `.vscode/mcp.json`, the Claude Desktop config (if present) and `~/.cursor/mcp.json` (if present). There is no prompt, and `init --help` has no opt-out flag. | Surprising side effects outside the project. Enterprise reviewers will flag it, and users cannot predict or undo it. |
| DX-06 | Medium | Missing-credential errors do not name the fix (`syncrona login`). | Observed with no credentials: `status` prints "Missing environment variables: SN_INSTANCE, SN_USER, SN_PASSWORD" (exit 1). `doctor` prints the same plus "Doctor checks found issues." `refresh` / `push` print "Failed to check your scope! ... run `npx syncrona init`" plus a generic `--log-level debug` / `doctor` hint. | Users are pushed toward env vars (plaintext) or a re-init instead of the encrypted store. The root cause is hidden. |
| DX-07 | Medium | The wizard writes plaintext `SN_PASSWORD` into `.env` although credentials already live in the encrypted store. | `packages/core/src/wizard.ts` `setupDotEnv` (~219-240) writes `SN_INSTANCE` / `SN_USER` / `SN_PASSWORD`, then calls `ensureGitignored`. | This contradicts the "encrypted at rest" story (`packages/mcp-server/README.md` "prefer `syncrona login`"). The secret lands on disk in the repo folder. |
| DX-08 | Medium | `--json` is inconsistent, and failures in JSON mode emit no JSON. | `status --json` and `doctor --json` print "Unknown argument: json". `query` uses `-o json`. `mirror status --json`, `fluent build --json` and `jira --json` print plain stderr on failure, with no JSON document. | Scripts and agents cannot rely on a machine contract, especially for diagnostics. |
| DX-09 | Medium | Usage errors dump the full help; there are no typo suggestions; the messages name the wrong token. | `syncrona pus` prints the full help, then "Unknown argument: pus" (exit 1), with no "did you mean push". `query incident` without `-q` prints the full help, then "Missing required argument: query". | The actual error is at the bottom of a screen of text and is mislabelled. |
| DX-10 | Medium | Help shows camelCase flag names, while the docs use kebab-case. | Per-command help lists `--logLevel`, `--dryRun`, `--instanceProfile`, `--scopeSwap`, `--authMethod`. README, CLAUDE.md and error hints use `--log-level`, `--dry-run`. | Two spellings for every flag. Copy-paste from help and from docs looks different. |
| DX-11 | Medium | `download` prompts for confirmation even without a TTY, and before it checks credentials. | `download x_test < /dev/null` showed the "Downloading will overwrite manifest and files. Are you sure?" prompt and exited 130. | It cannot be scripted without `--ci` knowledge, and the user confirms a destructive action before learning that they are not logged in. |
| DX-12 | Medium | Docs IA leads with internal and business documents, and the Pages site publishes them. | README `:41-87` starts with ARCHITECTURE, PRODUCT_STATE, BUSINESS_ANALYSIS. `docs/GO_TO_MARKET.md`, `docs/VALIDATION_INTERVIEWS.md` and `docs/BUSINESS_ANALYSIS.md` are tracked under `docs/`, and `pages.yml` publishes all of `docs/` (baseline). | Newcomers get strategy memos instead of a tutorial. Internal positioning becomes public. |
| DX-13 | Medium | Status docs are stale and contradict the release. | `SECURITY.md:14` says "This project is pre-1.0 (`0.x`, alpha)"; the package is 1.2.0. Also baseline D1–D12: ROADMAP targets v1.1.0, PRODUCT_STATE is dated 2026-08-25, COMPATIBILITY says "scoped fallback", ENTERPRISE_READINESS mentions a companion app, README `:36-40` says `sync_fluent_build` is mocked while ROADMAP `:338` says it was verified. | Readers cannot tell what is true. The security policy misstates the supported versions. |
| DX-14 | Medium | There are no worked examples or tutorial. The "Examples" section has no examples. | `README.md:1272-1276` only points at `syncrona docs`. The README's only code walkthrough is a 60-line transpiled Babel output (`:632-696`). | Users cannot see an end-to-end flow (existing app → Git → change → push → PR) or a CI pipeline sample. |
| DX-15 | Medium | Windows guidance is WSL-only and scattered. | `README.md:154-169` (WSL required; native unsupported); `:1203-1206` (`differentiatorField` colon breaks Windows paths); `docs/TROUBLESHOOTING.md:112`. There is no WSL setup page (Node in WSL, where to clone, VS Code Remote-WSL, keychain behaviour in WSL). The baseline notes the windows CI job is `continue-on-error`. | Many target users are on Windows, so the first-success path for the core audience is undocumented. |
| DX-16 | Medium | The README is a 1,316-line monolith. The commands table has paragraph-sized cells, and the "Aliases" column is used for flags. | `README.md:277-309`: the `fluent` row (`:309`) is about 400 words; `repair` is `:291`; the `jira`, `jira-login`, `jira-logout`, `mirror` and `fluent` rows (`:304-309`) put flags in "Aliases". The TOC (`:89-119`) omits many sections. | The reference cannot be scanned, and the drift gate keeps the README as the canonical reference, which pressures it to grow. |
| DX-17 | Low | The workflow diagrams contradict the recommended workflow. | `README.md:535-592` says "author code on your ServiceNow dev instance" and uses "master version"; `:626-630` says "no longer edit it directly in ServiceNow". | It confuses the core mental model of a Git-first tool. |
| DX-18 | Low | Typos, dated or informal tone, and odd headings. | `README.md:622` "and and"; `:710` "It's contents"; `:1043-1047` "There are WAY too many files" / "OR"; `:1098` "💪 POWER 💪"; `:1139` "relatively new feature"; `:22` "👀". | Lowers the perceived quality for enterprise tech leads. |
| DX-19 | Low | Brand and vendor naming is inconsistent in the CLI. | The wizard success message says "Open Claude and start coding." (`wizard.ts` ~145), but auto-configure targets VS Code, Claude Desktop and Cursor, not Claude Code's `.mcp.json` **(inference)**. Top-level help descriptions mix styles: "Start Development Mode", "Provisions an initial project for you", "[DESTRUCTIVE] Push all files…". README `:123` says "all fifteen `@syncrona/*` packages", but `packages/*/package.json` defines 16 `@syncrona/*` names (publication status not verified). | Small credibility leaks. The message implies a client the tool does not configure. |
| DX-20 | Low | `login` accepts secrets as argv flags, and the README demonstrates it. | `login --help` offers `--password`, `--client-secret`, `--api-key`; `README.md:217` shows `--api-key XXXX`. No stdin or `-` option was seen **(inference: none in help)**. | Secrets end up in shell history and the process list. The docs teach the risky form. |
| DX-21 | Low | "Support" means sponsorship in the README but help in `SUPPORT.md`. | `README.md:1289-1304` vs `SUPPORT.md`. | Users looking for help land on a donate section. |
| DX-22 | Low | The top-level help has no grouping, getting-started epilogue or docs URL. | Observed `syncrona --help`: a flat list of 27 commands. | With 27 commands, newcomers cannot see the 5-command happy path. |
| DX-23 | Low | The no-apps-found wizard message misses the built-in alternative. | `wizard.ts` ~74: "Create a new scoped app in ServiceNow Studio first" does not mention `syncrona init --new`. | A missed chance to show a feature that removes a context switch. |

---

## 4. Detailed findings

### 4.1 Time-to-first-success walkthrough (install → login → init → download → push)

Persona: a ServiceNow developer on Windows with a PDI, arriving from npm or GitHub.

| Step | What the user does | What happens / what the docs say | Friction |
|---|---|---|---|
| 0. Land | Opens the README or the Pages site. | Sees 12 badges, sponsorship, an emoji overview without the words "Git-first" or "no instance install" up front, then a dense now-sdk callout and a list of 20+ docs that starts with ARCHITECTURE / PRODUCT_STATE / BUSINESS_ANALYSIS (`README.md:3-87`). | High (DX-03, DX-12) |
| 1. Prereqs | Windows user. | Must discover WSL at `README.md:160`, which sits after the install section begins. There is no WSL setup guide. `check-env` helps, if the user knows to run it. | Medium (DX-15) |
| 2. Install | `npm i -g syncrona` (quick start) or `npm i -D syncrona` (Instructions). | Two paths with no stated reason to choose either (`:126-134` vs `:247-271`). The first `syncrona --help` takes seconds or hangs on keychain access and prints a config notice (DX-01). | High |
| 3. Login | `syncrona login`. | The method picker is good. Passing secrets as flags is shown in the README (DX-20). The "Instructions" path skips login entirely. | Medium |
| 4. Init | `syncrona init`. | Works for Basic auth. With API key / OAuth CC / JWT it fails with "Run 'syncrona login' first", which the user just did (DX-02). On success it writes the plaintext password to `.env` (DX-07) and silently edits Claude Desktop / Cursor configs (DX-05). The final message says "Open Claude and start coding." | High |
| 5. Download | `syncrona download x_app`. | Asks for overwrite confirmation even without a TTY. Without credentials it asks *before* failing (DX-11). The wizard already downloads, so the README's separate step is unclear. | Medium |
| 6. Edit + push | `syncrona dev` / `syncrona push`. | Good `push --help`. If credentials are missing, the error blames the scope check, not login (DX-06). The README diagrams still tell users to author on the instance (DX-17). | Medium |

Estimated time-to-first-success **(inference)**:

- About 10–15 min for a Basic-auth macOS or Linux user who follows the quick start.
- 45+ min or a blocked init for a Windows user, or for an enterprise user with API-key / OAuth-CC / JWT auth.

The target should be under 10 min on WSL with any supported auth method.

### 4.2 DX-01 — Bootstrap does too much before parsing argv

`--help`, `--version` and `completion` need neither credentials nor config. Running `preloadStoredCredentials()` before yargs means the following are on the critical path of the cheapest command:

- the keychain unlock
- encrypted-store reads
- a possible network update check, gated only by TTY and CI

The "No sync.config.js found; using the default configuration." line is printed for every command, including outside a project. The fix is to short-circuit when argv contains only `--help`, `--version` or `completion`, and to load credentials lazily inside the commands that need them.

### 4.3 DX-02 / DX-07 — Wizard credential handling

The wizard reads the active store profile but needs `user` and `password`, then copies those values into `.env`. Two consequences follow:

1. Every non-Basic method in the auth matrix fails the interactive init with a message that sends the user back to the step they just completed.
2. Basic users get their encrypted secret duplicated in plaintext.

The project `.env` should hold only non-secret binding (`SN_INSTANCE`, or a profile name such as `SYNCRONA_PROFILE`), and the transport should resolve secrets from the store.

README `:311-316` claims the wizard "prefers credentials from environment". The code does not do this, so that text should be corrected.

### 4.4 DX-04 / DX-05 — MCP discoverability and side effects

The brand promises AI, but:

- The README overview never says what the AI is.
- The only MCP onboarding doc assumes a monorepo checkout, a build, and a `node …/dist/index.js` path.
- Npm users actually have `syncrona mcp` and the server bin. These should be the documented path, with copy-paste snippets for Claude Code (`claude mcp add` / `.mcp.json`), VS Code, Cursor and Claude Desktop.

Meanwhile `init` writes those client configs without asking. The fix has three parts:

- Make auto-configure opt-in or prompted.
- Add `--no-mcp` and `--mcp-clients=<list>`.
- Print which files were changed.

### 4.5 DX-06 / DX-08 / DX-09 / DX-11 — Error and output contract

Recommended contract:

1. Any command that needs an instance checks credentials first. On failure it prints one line: "No ServiceNow credentials found for this project. Run `syncrona login` (or set SN_INSTANCE/SN_USER/SN_PASSWORD for CI)." It exits 1, and the generic doctor hint is skipped when the cause is known.
2. Every command that accepts `--json` prints one JSON document on stdout, also on failure (`{ok:false, error:{code, message, hint}}`). Add `--json` to `status` and `doctor`. Alias `query -o json` to `--json`.
3. Usage errors print the error first and only a short usage line, plus a typo suggestion (yargs `recommendCommands()`; `.showHelpOnFail(false, …)`).
4. Prompts check for a TTY. Without one they fail fast: "refusing to overwrite without confirmation; pass --ci".

### 4.6 DX-12 / DX-13 / DX-16 — Information architecture and staleness

`docs/` mixes four audiences:

- users: TROUBLESHOOTING, MIGRATING, MULTI_INSTANCE
- integrators: MCP_TOOLS, PLUGIN_DEVELOPMENT
- maintainers: ARCHITECTURE, DATA_MODEL, VERSIONING
- owner and business: GO_TO_MARKET, VALIDATION_INTERVIEWS, BUSINESS_ANALYSIS, PRODUCT_STATE

All of it is published. The README duplicates reference material that belongs in per-command pages, for example the auth/proxy/RPS reference inside "Requirements" at `:171-245`, and the long commands table. A proposed IA is in §6.

### 4.7 DX-15 — Windows/WSL

Because native Windows is unsupported, the WSL path *is* the Windows product. A dedicated page should cover:

- installing WSL Ubuntu
- Node 22 via nvm inside WSL
- cloning inside the Linux filesystem (not `/mnt/c`)
- VS Code Remote-WSL
- credential storage in WSL (no OS keychain, so the file-key fallback applies; verify)
- line endings
- the `differentiatorField` colon caveat
- `check-env` output to expect

---

## 5. Recommendations

Effort is in Opus-5.5 hours: wall-clock hours of one autonomous session at the project's gate standard.

| ID | Recommendation | Addresses | Priority | Effort (h) | Depends on | Owner-blocked? |
|---|---|---|---|---|---|---|
| R-01 | Make `--help`, `--version` and `completion` side-effect-free: skip config, credential preload and update check before yargs; load credentials lazily; drop the "No sync.config.js" notice outside instance commands. | DX-01 | P0 | 3 | — | No |
| R-02 | Rewrite the README first screen: a one-sentence pitch ("Bring existing ServiceNow scoped apps into Git — nothing installed on the instance; now-sdk compatible; MCP for AI assistants"), 4–5 badges, one canonical quick start (install → login → init → dev/push), sponsorship moved to the bottom. Delete the contradictory "Instructions" section. | DX-03, DX-21 | P0 | 3 | — | Yes (pitch wording, badge set) |
| R-03 | Let the wizard work with every stored auth method. Stop writing secrets to `.env`; write only instance/profile binding. Fix the README `:311-316` claim. | DX-02, DX-07 | P0 | 4 | — | No |
| R-04 | Ask before MCP auto-configure in `init`, add `--no-mcp` / `--mcp-clients`, print the changed files, and add a Claude Code target or change the "Open Claude" message. | DX-05, DX-19 | P1 | 3 | — | Yes (default on or off) |
| R-05 | Rewrite `docs/mcp-quickstart.md` around the npm install (`syncrona mcp`, server bin) with per-client snippets (Claude Code, VS Code, Cursor, Claude Desktop). Link it from the README overview and quick start, and fix the mcp-server README client config. | DX-04 | P1 | 3 | R-02 | No |
| R-06 | Add a shared "missing credentials" error that names `syncrona login` and is used by `status`, `doctor`, `refresh`, `push`, `download` and the others; skip the generic doctor hint when the cause is known. | DX-06 | P1 | 2 | — | No |
| R-07 | Unpublish or move internal business docs (GO_TO_MARKET, VALIDATION_INTERVIEWS, BUSINESS_ANALYSIS; possibly PRODUCT_STATE) out of the Pages tree; fix `SECURITY.md:14` and the baseline D1–D12 stale statements. | DX-12, DX-13 | P1 | 3 | — | Yes (what stays public) |
| R-08 | Error-first usage output: `showHelpOnFail(false)`, `recommendCommands()`, correct option names in "missing required" messages; a TTY check before prompts (`download` and the others). | DX-09, DX-11 | P1 | 3 | — | No |
| R-09 | Unified JSON contract: `--json` on `status` and `doctor`, a JSON error envelope on failure for every `--json` command, and `query --json` as an alias of `-o json`; document it in one place. | DX-08 | P2 | 5 | R-06 | No |
| R-10 | Write a "Windows (WSL) setup" guide and link it from the quick start and `check-env` output. | DX-15 | P2 | 3 | R-02 | No |
| R-11 | Add a tutorial ("Your first scoped app in Git in 10 minutes") plus 3 recipes: CI deploy with `--ci`, multi-instance promotion, now-sdk migration walkthrough. Replace the empty "Examples" section. | DX-14 | P2 | 6 | R-02, R-03 | No |
| R-12 | Split README reference into `docs/commands/<command>.md` (or one generated `docs/CLI.md` from the registry). Keep one-line rows in the README table; fix the "Aliases" column; extend the drift checker to the new page. | DX-16 | P2 | 6 | R-02 | No |
| R-13 | Show kebab-case flags in help (yargs `parserConfiguration` / aliases) so help matches the docs. | DX-10 | P2 | 2 | — | No |
| R-14 | Group top-level help (Getting started / Sync / Build & deploy / Instances & auth / Diagnostics / Advanced) with an epilogue: happy path plus docs URL. Normalise description style. | DX-22, DX-19 | P2 | 2 | — | No |
| R-15 | Add a stdin/prompt path for secrets in `login` (`--password-stdin` or interactive only) and remove `--api-key XXXX` from the README. | DX-20 | P2 | 2 | — | No |
| R-16 | Fix the workflow diagrams to show a Git-first flow; fix typos, headings and tone; correct the "fifteen packages" count; mention `init --new` in the no-apps message. | DX-17, DX-18, DX-19, DX-23 | P3 | 2 | R-02 | No |
| R-17 | Publish a docs site with navigation (e.g. a docs-site generator over `docs/`, following the IA in §6) instead of raw Markdown plus `index.html`. | DX-12, DX-16 | P3 | 6 | R-07, R-12 | Yes (tooling choice) |

**Total: 58 h.** By priority:

| Priority | Hours |
|---|---:|
| P0 | 10 |
| P1 | 14 |
| P2 | 26 |
| P3 | 8 |

---

## 6. Proposed docs IA (short)

```
README.md  (≤ 250 lines: pitch, 30-second demo, quick start, links)
docs/
  getting-started/
    install.md            (npm global vs dev-dependency, Node 22)
    windows-wsl.md        (R-10)
    first-app-tutorial.md (R-11)
  guides/
    auth-and-credentials.md   (methods, store, keychain, CI env vars, mTLS, proxy)
    multi-instance.md         (MULTI_INSTANCE)
    migrating-from-now-sdk.md (MIGRATING_FROM_NOW_SDK)
    ci-cd.md                  (push/deploy --ci, cicd, mirror)
    fluent.md
    ai-mcp-quickstart.md      (R-05)
  reference/
    cli/<command>.md or CLI.md (generated from registry, drift-checked)
    configuration.md          (sync.config.js, show-defaults)
    mcp-tools.md              (MCP_TOOLS)
    exit-codes-and-json.md    (R-09)
    compatibility.md, versioning.md
  troubleshooting.md
  contributing/  (ARCHITECTURE, DATA_MODEL, PLUGIN_DEVELOPMENT, MONOREPO_GUIDE)
— not published —  GO_TO_MARKET, VALIDATION_INTERVIEWS, BUSINESS_ANALYSIS, PRODUCT_STATE
                   (private repo or excluded from pages.yml)
```

Rule: each fact lives in one page. The README links out and does not restate the reference.

---

## 7. Open questions for the owner

1. **Public business docs.** Should GO_TO_MARKET, VALIDATION_INTERVIEWS, BUSINESS_ANALYSIS and PRODUCT_STATE stay public on Pages? Or should they move private, or be excluded in `pages.yml`?
2. **MCP auto-configure default.** Should `init` keep auto-configuring MCP clients by default (with a prompt), or become opt-in? Should Claude Code (`.mcp.json`) be a first-class target?
3. **Canonical install mode.** Which is canonical, global (`npm i -g`) or per-project dev-dependency (`npx`)? The README currently teaches both.
4. **Is `.env` with `SN_PASSWORD` intentional?** Was writing it a deliberate compatibility choice (for example for the MCP server or older tooling)? Or can the project binding be secret-free?
5. **Pitch and brand.** What is the one-sentence pitch, and how prominent should "AI" and MCP be relative to "Git for scoped apps"? Should the CLI ever say "SyncroNow AI" in its output?
6. **Native Windows.** Is native Windows support on the roadmap? This decides whether the WSL guide is a stop-gap or the permanent path.
7. **Reference location.** Should the drift gate move from README to a generated `docs/CLI.md`, so the README can shrink?
