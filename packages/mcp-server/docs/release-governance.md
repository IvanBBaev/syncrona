# Release and Governance Checklist

## Versioning

- Follow semantic versioning for `@syncrona/mcp-server`.
- Increment minor for backward-compatible feature additions.
- Increment major for breaking tool contract changes.

## Version bump procedure

`npx changeset version` bumps the packages and nothing else. The claims gate
compares the version badge in the repository-root `docs/index.html` against
`packages/core/package.json`, and `packages/mcp-server/test/contract.test.js` runs
that gate as a unit test — so a forgotten badge fails the **test** phase of
`npm run check`, well before the gate that would have named the cause. Bump the
site before running anything:

1. Run `npx changeset version`. Every `@syncrona/*` package moves in lockstep; the
   root `package.json` version stays behind by design and must not be "fixed".
2. In the repository-root `docs/index.html`, set both the visible badge
   (`<span class="version">vX.Y.Z`) and the JSON-LD `"softwareVersion"` to the new
   `packages/core/package.json` version.
3. Add the release heading to the repository-root `CHANGELOG.md`.
4. Only then run `npm run check`, which runs the test suites first and the
   governance gates after them.
5. Commit the bump, land it on `main`, and push the release tag — see
   [Publishing](#publishing). Nothing is published from a laptop.

## Publishing

Releases are tag-driven and run only in `.github/workflows/release.yml`:

1. On the commit that carries the bump, already on `main`, push the tag
   `v<version>` (for example `git tag v1.3.0 && git push origin v1.3.0`). The tag
   must equal the version every published package carries; a tag on a commit that
   is not on `main` is refused before anything is built
   (`scripts/release-guard.mjs`).
2. The workflow runs three jobs, each with only the rights it needs:
   - **build** — read-only and without secrets: the release guards, `npm ci`,
     `npm run check`, the production audit, then `npm pack` for every published
     workspace into an artifact with `SHA256SUMS` and `release-manifest.json`.
   - **publish** — verifies the checksums and publishes those exact tarballs with
     provenance, leaves first (a package only after every `@syncrona` package it
     depends on), and skips each version npm already has. It never installs
     dependencies, so no dependency code runs next to the npm token.
   - **tag** — creates and pushes the `<name>@<version>` tags once every package
     is on npm. It is the only job that can write to the repository.
3. To rehearse, run the workflow manually from `main` with `dry_run` ticked (the
   default): the same build and tarballs, then `npm publish --dry-run` for each.

`npm run release` runs the same publish step over `release-tarballs/` and refuses
to publish outside GitHub Actions. Locally, rehearse with
`node scripts/publish-tarballs.mjs --pack <dir>` and
`node scripts/publish-tarballs.mjs --publish <dir> --dry-run`.

## Partial-publish recovery

A release that stops halfway — a registry outage, an expired token, a timeout —
leaves some packages of the new version on npm and the rest not. Do not bump the
version and do not publish by hand: **re-run the failed jobs** of the same
workflow run. The publish job skips every version npm already has and publishes
the rest in the same order, and the tag job only adds missing tags, so a re-run
finishes the release. The checksums make sure the re-run publishes the tarballs
the first run built, not a rebuild.

If the build itself was wrong (a broken package reached npm), fix forward: land
the fix, bump to the next patch version, and release it; then deprecate the
broken version (below).

## Dist-tags

- A release version (`1.3.0`) is published under `latest`.
- A prerelease version (`1.3.0-rc.1`, tag `v1.3.0-rc.1`) is published under
  `next`, so `npm install syncrona` never picks it up.
- Moving a dist-tag by hand (`npm dist-tag add syncrona@<version> latest`) is only
  for rolling `latest` back to a good version while a fix ships; record why in
  the changelog.

## Deprecate, never unpublish

Do not `npm unpublish` a released version: projects that pinned it break, and
npm never lets that version number be reused. Deprecate it instead, for every
package of the lockstep set:

```sh
npm deprecate "syncrona@1.3.0" "Broken install on Windows; use 1.3.1"
npm deprecate "@syncrona/mcp-server@1.3.0" "Broken install on Windows; use 1.3.1"
```

Unpublishing is only for a version that leaked a secret, and then only after the
secret is revoked.

## Repository protection

`scripts/apply-repo-protection.sh` sets the GitHub rulesets the release flow
relies on: no force-push or deletion on `main`, the CI checks required before a
merge, and `v*` / `*@*` tags that only the owner can create, move or delete. It
prints the plan and asks before applying; the owner runs it.

## Changelog policy

- Update top-level `CHANGELOG.md` for every release.
- Include: added tools, behavioral changes, migration notes.

## Backward compatibility notes

- Keep existing tool names stable.
- Additive schema updates are preferred.
- For removals/renames, provide deprecation window and migration guidance.

## Audit retention guidance

- Keep `.syncrona-mcp/audit.log` under retention policy aligned with compliance needs.
- Rotate or archive log when size threshold is exceeded.

## Incident response guidance

1. Freeze mutating operations.
2. Collect audit logs and diagnostics timeline.
3. Reproduce with `dryRun=true` flows.
4. Roll forward with explicit remediation plan.
5. Document root cause and prevention actions.
