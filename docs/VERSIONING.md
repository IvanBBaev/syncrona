# Versioning and Stability

How SyncroNow AI versions its packages, what stability is promised at each
surface, and which runtimes are supported. The step-by-step release procedure
lives in
[release-governance.md](../packages/mcp-server/docs/release-governance.md) —
this page describes the policy, not the checklist.

## Semantic versioning, in lockstep

All published packages follow [semantic versioning](https://semver.org/):

- **Minor** versions add backward-compatible features.
- **Major** versions are reserved for breaking changes — most importantly,
  breaking MCP tool-contract changes.

Releases are managed with [Changesets](https://github.com/changesets/changesets),
and `.changeset/config.json` pins every `@syncrona/*` package into a single
**fixed group**: `npx changeset version` moves the whole family
(`syncrona`, `@syncrona/types`, `@syncrona/mcp-server`, the build plugins, and
the rest) to the same version in one step. You never need to reason about
cross-package version compatibility — matching versions are compatible by
construction.

The group is spelled `["syncrona", "@syncrona/*"]`, and the first entry is not
redundant (REV-138): the flagship CLI publishes **unscoped**, so the glob alone
matched every package except the one users install. Changesets expands each
pattern with micromatch and reports only patterns that match *nothing*, so the
gap was silent — a release would have bumped the whole family in lockstep and
left `syncrona` on its previous version, contradicting this page.

Two version numbers sit outside the changesets group and are kept in step by
other means:

- The **root `package.json`** is a private workspace container that changesets
  never bumps. `npm run version-packages` runs `scripts/sync-root-version.mjs`
  after `changeset version` to copy the `syncrona` version into it and into the
  lockfile root, and the status-drift gate fails the build when they disagree.
  (Until 1.2.0 the root deliberately stayed at 0.9.0; that read as the product
  version to anyone who opened the repository.)
- The **website badge** (`docs/index.html`) tracks
  `packages/core/package.json` and is bumped as part of the release checklist;
  a claims-drift gate (run as a unit test) fails the build if it is forgotten.

The project shipped **1.0.0** on 2026-08-25, so the promises below are
contractual for the whole 1.x line. New capabilities — such as the 1.1.0
ServiceNow SDK parity commands (`query`, `cicd`, `fluent`, `push --create` /
`--prune`, `init --new`) — arrive in minor releases and are additive.

## Stability promises by surface

### Package entry points

During 1.x the root export of each package follows its existing `main`
and `types` fields. The declaration-only `@syncrona/types` package is for
`import type`. Each package exposes `package.json`, `README.md` and `LICENSE`.
Compiled packages retain `/dist` and deep paths such as
`@syncrona/jira/dist/errors` and `@syncrona/jira/dist/errors.js`.
Prefer the package root for new consumers.

The 2.0 plan narrows these two root indexes after a consumer review:

- `@syncrona/mirror` will explicitly list the supported command, status,
  verification, configuration and contract APIs. Internal catalog, storage
  and pipeline helpers will no longer be re-exported wholesale.
- `@syncrona/sn-transport` will explicitly list supported request, retry,
  authentication and transport policy APIs. Internal constants and helper
  types will be reviewed for removal.

No symbols are removed in 1.x. A migration guide must identify the exact
affected imports before the 2.0 release.

### MCP tool contract

The MCP server currently exposes **63 tools**
(reference: [MCP_TOOLS.md](MCP_TOOLS.md), generated from the schemas). The
tool contract is the most strictly guarded surface:

- **Tool names are hash-pinned in CI.** A contract gate keeps a pinned list of
  required tool names and checks it *both ways* — a missing tool, a renamed
  tool, a duplicate, or a new tool that was not consciously added to the pin
  all fail the build. A short contract hash computed over the sorted tool
  names makes any change to the name set visible at a glance.
- **Additive schema updates are preferred.** New optional inputs and new
  output fields are backward-compatible; existing tool names stay stable.
- **Removals and renames are breaking** — they require a major version, a
  deprecation window, and migration guidance (see
  [release-governance.md](../packages/mcp-server/docs/release-governance.md)).

### CLI

The CLI exposes **27 commands** (see the README
[command table](../README.md#commands)). Documentation-drift gates keep the
README command table, `CLAUDE.md`, and the actual command registry aligned, so
a command cannot be added, renamed, or removed without the change being
visible in the user-facing docs in the same commit. Command removals or
renames are treated like tool-contract changes: deprecation notice first,
removal in a major version.

### Optional ServiceNow SDK tier

`@syncrona/fluent` versions in lockstep with the rest of the family, but the
ServiceNow SDK it drives is a separate, third-party package: `@servicenow/sdk`
is an **optional peer dependency** pinned to a tested minor range (`~4.13`),
never bundled. The SDK's programmatic API is not covered by syncrona's
stability promise; widening the peer range is a deliberate change that ships
in a syncrona minor release once the new SDK line has been tested.

### Configuration and file formats

`sync.config.js`, `sync.manifest.json`, and the checkpoint files are consumed
by the same lockstep-versioned code, so no cross-version compatibility matrix
is needed. Unknown config keys warn and are ignored (never a hard failure),
which keeps older configs working across upgrades.

## Scope tiers

Since v1.3.0 every surface belongs to one of three tiers. The registry in
`packages/core/src/commandTiers.ts` assigns each CLI command its tier, and a
registry test fails the build when a command has none.

| Tier | Members | Promise |
|---|---|---|
| **Core** | `init`, `refresh`, `download`, `push`, `dev`, `status`, `repair`, `query`, `check-env`, `doctor`, `config`, `completion`, `mcp`, `login`, `logout`, `instances`, `use`; the MCP server's `core` toolset | The brownfield loop. Full semver promise; a defect here blocks a release; breaking changes only in a major after a deprecation window. Live-verified on every release. |
| **Supported** | `build`, `deploy`, `docs`, `plugins`, `cicd`, `fluent` on the ServiceNow SDK engine, `jira`, `jira-login`, `jira-logout`; the remaining MCP tools | The same semver promise. Defects are fixed by priority behind Core. |
| **Experimental** | `mirror`, the native Fluent engine (`fluent --engine native`, and the automatic fallback when `@servicenow/sdk` is missing), native Windows (outside WSL2) | Shipped and tested, but outside the stability promise: behaviour and output may change in a minor release. Each run prints a one-line notice, and `--help` marks the command `[experimental]`. |

**Experimental is feature-frozen** for v1.3 and v1.4: those releases fix
defects in it but add no features. After that it is either promoted to
Supported (on evidence of use) or deprecated through the normal policy below.

On Windows the supported setup is WSL2 (Ubuntu). Native Windows is best
effort: `syncrona check-env` reports it as Experimental, and a native Windows
installer is not planned.

## Node.js support window

| Component | Requirement |
| --- | --- |
| Repository baseline | Node.js **>= 22.18**, npm **>= 10** (root `engines`; `.nvmrc` and `.node-version` pin `22.18.0`) |
| `syncrona` (core CLI) | Node.js **>= 22.18** |
| All other `@syncrona/*` packages | Node.js **>= 22.18** |
| Verified majors | Node.js **22** (the floor, every CI leg) and **24** (the `node-24` CI job) |

One floor is written in every `engines`, `.nvmrc` and `.node-version`. It is 22.18
because the `@babel/*` 8.x packages under the babel plugins already require
`^22.18.0 || >=24.11.0`; 1.3.0 states that floor instead of the 22.0 / 22.12 the
manifests used to declare.

The support floor moves forward only in a **major** release.
`syncrona check-env` verifies the local runtime against these requirements.

## Deprecation policy

When a surface covered by a stability promise has to change incompatibly:

1. The old behavior is kept working and marked deprecated, with migration
   guidance in the `CHANGELOG.md` release notes.
2. The deprecation ships in a minor release and remains through a deprecation
   window.
3. The removal lands only in a major release.

Every release updates the top-level [CHANGELOG.md](../CHANGELOG.md) with added
tools, behavioral changes, and migration notes — that file is the canonical
place to check before upgrading.
