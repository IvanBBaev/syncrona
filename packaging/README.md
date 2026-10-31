# Packaging & distribution

Install paths for the SyncroNow AI CLI (`syncrona`). npm is the supported
channel. The Homebrew tap and the native Windows installer below are kept as
scaffolding only: both are **not planned** (owner decision D10, 2026-10-30) and are
reopened when users ask for them.

## 1. npm (primary)

```sh
npm install -g syncrona
syncrona --help
```

Publishing is automated via Changesets + provenance in
[`.github/workflows/release.yml`](../.github/workflows/release.yml). Requires the
`NPM_TOKEN` secret and a public repo (provenance attestations).

## 2. Homebrew (macOS / Linux) — not planned

> The tap repository does not exist, so the commands below do not work today. The
> release workflow's `update-homebrew` job stays dormant (gated on
> `HOMEBREW_TAP_READY`) until the tap is reopened on demand.

[`homebrew/syncrona.rb`](homebrew/syncrona.rb) is the source-of-truth
formula template. On each tagged core release, the release workflow copies it to
the `homebrew-tap` repo and fills in the published tarball `url` + `sha256`.

```sh
brew tap ivanbbaev/tap
brew install syncrona
```

> The `url`/`sha256` in the template are placeholders until the first npm publish.

## 3. Windows — installer not planned

> The script below is unverified. The supported way to run the CLI on Windows is
> inside WSL2 with `npm install -g syncrona`.

[`windows/install.ps1`](windows/install.ps1) verifies Node >= 22 and installs the
CLI globally from npm.

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

Credential storage on Windows uses the **Windows Credential Manager** natively
via the optional `@napi-rs/keyring` dependency. As of D5 the keychain is the
**default** backend (opt out with `SYNCRONA_USE_KEYCHAIN=0`). Native Windows is
supported in addition to WSL; WSL remains the recommended path for parity with
the documented Unix workflows.
