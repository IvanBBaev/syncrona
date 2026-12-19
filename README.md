# SyncroNow AI

<!-- badges:start -->
| ![status: stable](https://img.shields.io/badge/status-stable-brightgreen?style=flat-square) | [![npm](https://img.shields.io/npm/v/syncrona?style=flat-square&logo=npm&logoColor=white&label=npm)](https://www.npmjs.com/package/syncrona) | [![downloads](https://img.shields.io/npm/dm/syncrona?style=flat-square&logo=npm&logoColor=white&label=downloads)](https://www.npmjs.com/package/syncrona) | [![license](https://img.shields.io/github/license/IvanBBaev/syncrona?style=flat-square&color=blue&label=license)](LICENSE) |
|:--:|:--:|:--:|:--:|
| [![node](https://img.shields.io/badge/node-%3E%3D22.18-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org) | [![TypeScript](https://img.shields.io/badge/built%20with-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/) | [![platform: ServiceNow](https://img.shields.io/badge/platform-ServiceNow-62D84E?style=flat-square)](https://www.servicenow.com/) | [![last commit](https://img.shields.io/github/last-commit/IvanBBaev/syncrona?style=flat-square&logo=git&logoColor=white&label=last%20commit)](https://github.com/IvanBBaev/syncrona/commits/main) |
| [![CI](https://img.shields.io/github/actions/workflow/status/IvanBBaev/syncrona/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI)](https://github.com/IvanBBaev/syncrona/actions/workflows/ci.yml) | [![CodeQL](https://img.shields.io/github/actions/workflow/status/IvanBBaev/syncrona/codeql.yml?branch=main&style=flat-square&logo=github&logoColor=white&label=CodeQL)](https://github.com/IvanBBaev/syncrona/actions/workflows/codeql.yml) | [![coverage](https://img.shields.io/codecov/c/github/IvanBBaev/syncrona/main?style=flat-square&logo=codecov&logoColor=white&label=coverage)](https://codecov.io/gh/IvanBBaev/syncrona) | [![Known Vulnerabilities](https://snyk.io/test/github/IvanBBaev/syncrona/badge.svg)](https://snyk.io/test/github/IvanBBaev/syncrona) |
<!-- badges:end -->

SyncroNow AI brings existing ServiceNow scoped applications into Git as editable
files. Use the CLI to preview changes, push them to a development instance and
capture them in an update set. No instance plugin is required.

## Installation

Use Node.js 22.18.0 or later and Git. On Windows, use WSL2. Native Windows
support is experimental. Run these examples in a POSIX shell.

```bash
npm i -g syncrona
```

For a local install or a source build, see [installation options](docs/CLI_REFERENCE.md#installation).

## Quick start

Use a development instance where you can create scoped apps, Script Includes
and update sets. Keep credentials and `.env` out of Git.

Log in with a development account and start in a new directory.

```bash
syncrona login
mkdir my-app && cd my-app && git init
syncrona instances
```

Check the active instance. For an **existing app**, run `syncrona init`, pick
the scope and review the downloaded files. The wizard asks before configuring
MCP clients. Commit the reviewed import, edit one tracked file and select the
same application in ServiceNow. Preview with
`syncrona push --update-set "First change" --dry-run`. If the plan matches
your edit, repeat without `--dry-run` and confirm. Skip the new-app steps below.

### First push on an empty PDI

Create a scoped app on your personal developer instance (PDI). The first command previews the request.

```bash
syncrona init --new --name "Asset Tracker" --dry-run
```

Check the instance and generated scope. This command creates the app on the instance.

```bash
syncrona init --new --name "Asset Tracker"
```

Add a Script Include locally in the default folder layout.

```bash
mkdir -p src/sys_script_include/AssetGreeting
printf '%s\n' 'function AssetGreeting() { return "Hello"; }' > src/sys_script_include/AssetGreeting/script.js
```

Select the new application in ServiceNow for the same user. Its scope must match sync.manifest.json. Preview the record and the new update set.

```bash
syncrona status
syncrona push --create --update-set "First change" --dry-run
```

Check that the preview shows only the intended create action. Confirm the push to create a non-Default update set and write the record.

```bash
syncrona push --create --update-set "First change"
```

Verify the Script Include and update set in ServiceNow. Review the staged files for secrets before committing.

```bash
git add sync.config.js sync.manifest.json src/sys_script_include/AssetGreeting/script.js
git diff --cached
```

Commit the reviewed files.

```bash
git commit -m "Add AssetGreeting to Asset Tracker"
```

### Getting unstuck

| Symptom | Next step |
| --- | --- |
| No scoped apps found | On an empty PDI, use `init --new` above. For an existing app, verify read access before creating anything. |
| Session scope mismatch | Select the application from `sync.manifest.json` in ServiceNow with the account used for login. A preview can proceed while a real push would stop. |
| Default or missing update set | Select an in-progress, non-Default set for this application, or use `--update-set "First change"` to create one. |

For authentication and connection errors, run `syncrona doctor` and see
[troubleshooting](docs/TROUBLESHOOTING.md). Read [write safety](docs/WRITE_SAFETY.md)
before enabling automatic pushes with `syncrona dev`.

## CLI

### Commands

Use `syncrona <command> --help` for options. The examples below use `npx`
for a project-local install. See the [full command reference](docs/CLI_REFERENCE.md#commands)
for flags, aliases and [support tiers](docs/VERSIONING.md#scope-tiers).

| Command | Purpose | Example |
| --- | --- | --- |
| `refresh` | Fetch new files without overwriting existing ones. | `npx syncrona refresh` |
| `dev` | Watch tracked files and push saves. | `npx syncrona dev` |
| `init` | Bind this directory to an application. | `npx syncrona init` |
| `push` | Preview a batch of local changes. | `npx syncrona push --dry-run` |
| `download <scope>` | Overwrite local files from the named scope. | `npx syncrona download my_test_app` |
| `build` | Build local files. | `npx syncrona build` |
| `deploy` | Deploy built files to the instance. | `npx syncrona deploy` |
| `docs` | Generate scope documentation. | `npx syncrona docs` |
| `repair` | Report missing and orphaned files. | `npx syncrona repair` |
| `status` | Show the workspace and instance status. | `npx syncrona status` |
| `query` | Read records via the Table API. | `npx syncrona query incident -q active=true` |
| `check-env` | Check Node.js, platform and Git. | `npx syncrona check-env` |
| `doctor` | Diagnose configuration and connectivity. | `npx syncrona doctor` |
| `plugins` | Check installed build plugins. | `npx syncrona plugins` |
| `config <action>` | Inspect or extend configuration. | `npx syncrona config add-plugin --plugin typescript` |
| `completion [shell]` | Print shell completions. | `npx syncrona completion` |
| `mcp` | Start the MCP server. | `npx syncrona mcp` |
| `login [instance]` | Store credentials for an instance. | `npx syncrona login dev123.service-now.com` |
| `logout [instance]` | Remove saved credentials. | `npx syncrona logout dev123.service-now.com` |
| `instances` | List saved instances. | `npx syncrona instances` |
| `use <instance>` | Select the active instance. | `npx syncrona use dev123.service-now.com` |
| `jira [key]` | Read an issue and related context. | `npx syncrona jira SCRUM-123` |
| `jira-login` | Save a Jira profile. | `npx syncrona jira-login` |
| `jira-logout` | Remove a Jira profile. | `npx syncrona jira-logout` |
| `mirror <action>` | Synchronize a full-instance Git mirror (experimental). | `npx syncrona mirror sync --full` |
| `cicd <action>` | Run a ServiceNow CI/CD operation. | `npx syncrona cicd run-suite --suite-name "Smoke tests"` |
| `fluent <action>` | Build and manage Fluent applications. | `npx syncrona fluent build` |

## Guides

- [Configuration and file layout](docs/CLI_REFERENCE.md#configuration) · [Push options](docs/CLI_REFERENCE.md#other-push-options) · [FAQ](docs/CLI_REFERENCE.md#faq)
- [Multiple instances](docs/MULTI_INSTANCE.md) · [Multiple scopes](docs/MONOREPO_GUIDE.md) · [Compatibility](docs/COMPATIBILITY.md)
- [MCP quick start](docs/mcp-quickstart.md) · [Tool reference](docs/MCP_TOOLS.md) · [Build plugins](docs/PLUGIN_DEVELOPMENT.md)
- [Security](SECURITY.md) · [Support](SUPPORT.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)

### Credential storage security

See the [credential store and migration instructions](docs/CLI_REFERENCE.md#credential-storage-security)
before moving credentials between machines.

### Record metadata (`.meta.json`)

See [record metadata and sidecar formats](docs/CLI_REFERENCE.md#record-metadata-metajson).

## Support

This project is built and maintained in my own time. If it saves you or your team
time, please consider supporting its continued development — sponsorship directly
funds new features, fixes and maintenance.

- **[GitHub Sponsors](https://github.com/sponsors/IvanBBaev)** — one-off or
  recurring, with no platform fee taken out (the preferred option).
- **[Ko-fi](https://ko-fi.com/ivanbbaev)** — quick one-off support; it also
  accepts **PayPal**, so it's the fallback for anyone without a GitHub account.
- **[Donate (Donatree)](https://donatr.ee/ivanbbaev/)** — a no-account donation
  page (card, PayPal and more) for a one-off tip.

[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-GitHub-ea4aaa?style=flat-square&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/IvanBBaev)
[![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-Support-ff5e5b?style=flat-square&logo=kofi&logoColor=white)](https://ko-fi.com/ivanbbaev)
[![Donate via Donatree](https://img.shields.io/badge/Donate-Donatree-22c55e?style=flat-square&logo=liberapay&logoColor=white)](https://donatr.ee/ivanbbaev/)

## Trademarks & license

ServiceNow is a registered trademark of ServiceNow, Inc. This project is an
independent, third-party tool and is not affiliated with, endorsed by, or
sponsored by ServiceNow, Inc. All other trademarks are the property of their
respective owners.

SyncroNow AI is licensed under the **[GNU General Public License v3.0](LICENSE)**
(GPL-3.0-or-later). See [NOTICE](NOTICE) for the copyright and trademark
notices. As required by the GPL, redistributions must preserve these notices and
make the corresponding source available.
