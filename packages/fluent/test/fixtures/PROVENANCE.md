# Fluent compiler golden fixtures

The 43 directories with a `project/` contain local source probes and pinned
`src/fluent/generated/keys.ts`. Their `expected/` trees are the comparison
targets of the matching tests in [compiler](../compiler). Each
`sdk-version.json` records the SDK version and the evidence for that version.
Twenty-seven historical probes identify 4.13.6 exactly. The other sixteen
identify only the 4.13 series and are stamped `4.13.x`. A successful replay
with 4.13.6 establishes compatibility, not the original patch number.

The `assessment` input uses the generated sys_id of `m_choice` for
`dependsOn`. The SDK rejects the typed key object there. The literal produces
the same checked-in record XML. Native tests still cover key references.

## Reproduce

From the repository root, with Node 22.18 or newer, run

```sh
node packages/fluent/scripts/regen-goldens.mjs --sdk 4.13.6 --check
npm --workspace @syncrona/fluent test
```

The first command installs the exact SDK in a temporary directory with npm
lifecycle scripts disabled. To use an already installed SDK, append
`--sdk-dir /absolute/path/to/node_modules/@servicenow/sdk`. The tool verifies
the package name and version and invokes only its local build command on
copies. It disables SDK telemetry. No instance or credentials are required.

Check mode is the default. Exit 0 means matching output, 1 means differences,
and 2 means invalid input or an incomplete replay. Review all differences
before regeneration. To update the baseline, replace the version with a
reviewed, higher stable version and replace `--check` with `--write`.
The target must exceed every stamp, using 4.13.6 as the minimum baseline for
historical series-only stamps. Failed builds leave the originals untouched.
Run the native suite and inspect all XML, diagnostic and stamp diffs before
committing. Existing SDK build logs are refreshed with version and diagnostic
lines only, without scratch paths. Never commit credentials or local SDK files.

## Comparison scope

- Compare XML in each fixture's existing expected record directories, including
  new and removed files there. Additional SDK directories outside the declared
  fixture scope are excluded. The build-only scope and package/SBOM modules
  have separate clock and serial controls in [build.test.ts](../build.test.ts).
- Preserve the native tests' handling of random role and view references,
  external task and group IDs, and coalesced delete IDs. For attachments,
  compare decompressed content and metadata apart from encoder-specific
  chunks, compressed lengths and document IDs.
- Compare warnings and errors where an `expected/sdk-build.txt` oracle exists.
  The native suite separately checks diagnostics and generated keys.
- `dictionary/tables.d.ts` is native type output, and `probe-app` is a
  prebuilt pack inventory. Neither contains a regenerable Fluent project.
  They and `batch1/build/` are outside the compiler replay.
