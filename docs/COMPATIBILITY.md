# Compatibility

This page states what SyncroNow AI is known to work with, what is expected to
work, and what is not yet verified. It is intentionally honest: where something
has not been tested against a live instance, it says so.

> Status legend: ✅ tested · 🟡 expected-compatible (not formally verified) ·
> 🔴 not supported / unverified

## Runtime

| Component | Requirement | Status |
|---|---|---|
| Node.js | **>= 22.18** (see `.nvmrc`) | ✅ CI on 22.18 (ubuntu + macOS) and 24 (ubuntu, full test suites incl. the mTLS and proxy round trips) |
| npm | **>= 10** | ✅ |
| OS — macOS | supported | ✅ CI (macos-latest) |
| OS — Linux | supported | ✅ CI (ubuntu-latest) |
| OS — Windows (WSL) | supported, recommended | 🟡 documented; not in CI |
| OS — Windows (native) | `packaging/windows/install.ps1` | ✅ build + tests fail CI on native Windows regressions. Branch protection does not require the job. The installer remains **unverified** |

## ServiceNow

SyncroNow AI talks to ServiceNow over the **REST Table API** (stable across
releases) and needs nothing installed on the instance. This design makes the
core workflow largely **release-version-agnostic**.

| ServiceNow release | Status | Notes |
|---|---|---|
| **Yokohama** (`glide-yokohama-12-18-2024__patch13-hotfix5`) | ✅ manually live-verified 2026-08-21 | Full round trip on a vendor instance with **no companion app installed**, so the Table API path is the one that was exercised: `check-env`, `doctor`, `status`, `download` (byte-exact — the fetched `sys_script_include` script hashed identical to the instance value), `build`, `build --diff <ref>`, `push` (a reversible edit landed and was restored), `deploy --ci`, plus the `--json` and `--dry-run` contracts |
| Other current-family releases (Xanadu / Zurich era) | 🟡 expected-compatible | The Table API is stable across these releases, and since 1.2.0 it is the only path: the scoped-app fallback was removed |
| Earlier releases | 🟡 likely | Table API has been stable for many releases; same caveat |

**Honest gap:** the ✅ above is a **dated manual run by a maintainer**, not a
test anyone else can re-run — there is no live-instance compatibility job in CI
yet, because it needs real credentials. In CI, behavior is validated against a
**mock Table API** in the e2e network suite. Treat every 🟡 row as expected, not
guaranteed, and treat the ✅ row as true of that release on that date, until a
record-replay or live smoke test lands.

## Authentication

All methods are implemented in **both** clients (CLI axios + MCP native fetch) and
selected via `SN_AUTH_METHOD`; see the README authentication table for the env vars.

| Method | Status |
|---|---|
| HTTP Basic (over HTTPS) | ✅ default |
| OAuth 2.0 — Resource Owner Password grant | ✅ CLI + MCP (`SN_OAUTH_CLIENT_ID`/`SN_OAUTH_CLIENT_SECRET`) |
| OAuth 2.0 — Client Credentials grant | ✅ CLI + MCP (`SN_AUTH_METHOD=oauth-client-credentials`) |
| OAuth 2.0 — JWT Bearer grant | ✅ CLI + MCP (`SN_AUTH_METHOD=oauth-jwt-bearer`, RS256 via `SN_JWT_KEY`) |
| Inbound REST API Key | ✅ CLI + MCP (`SN_AUTH_METHOD=api-key`, header `x-sn-apikey`) |
| Mutual TLS (client certificate) | ✅ CLI + MCP (`SN_CLIENT_CERT`/`SN_CLIENT_KEY`, combinable with any method) |
| SSO / authorization-code / SAML | 🔴 not yet |

## How to report a compatibility result

If you run SyncroNow AI against a specific ServiceNow release, please open an
issue with the release name and the outcome (`syncrona doctor` /
`check-env` output helps). Verified results will be promoted from 🟡 to ✅ here.

## Change approval checklist

Record the package versions, test family and build, target host, application
scope, change ticket, selected update-set ID and operator. Use a dedicated
non-production account. Confirm table and field ACLs for that account.
Custom ACLs, domain separation, application access and business rules can
change the result even when a role name matches.

| Operation | Endpoint or table | Required access and expected side effects |
| --- | --- | --- |
| Discovery, download, refresh, query, repair and mirror reads | GET `api/now/table/{table}` | Read the target rows and required metadata, including `sys_scope`, `sys_db_object` and `sys_dictionary` as applicable. Local files may change. |
| Push, dev and deploy | GET and PATCH `api/now/table/{table}/{sys_id}`, plus list reads | Read and update the intended fields. Read the application and update-set preferences. Verify selected scope and update set. |
| Push with create or prune | POST to the table collection or DELETE on the individual record | Grant create or delete only for approved tables. Review the Git diff, record IDs, dependencies and recovery plan. |
| Scope swap and update-set selection | `sys_user_preference`, `sys_update_set` | Read and change the operator's application and capture preferences. Creating a set requires insert access. A second session can change those preferences. |
| Init with a new application | POST `api/now/table/sys_app` | Application creation permission and an approved scope prefix. Review the resulting session application. |
| CI/CD | `api/sn_cicd/*` | The integration account needs `sn_cicd.sys_ci_automation` and access to the requested application or ATF assets. Run, install, publish and rollback are separate changes. |
| Native Fluent install | POST `sn_appclient_upload_processor.do` and `api/now/wfa_fluent/activate_flows` | Application install and flow activation authority. Verify the asynchronous outcome. SDK-managed actions may use other endpoints. |
| MCP | Table API and enabled tool-specific endpoints | Apply the same ACLs as the corresponding CLI action. Review [tool contracts](MCP_TOOLS.md), restrict scopes and disable execution unless separately approved. |

Before a change, preserve the current files and the affected instance data.
Use a peer-reviewed diff and run a preview. Request a new, private JSON file
with [push report](WRITE_SAFETY.md#push-report) for the actual operation.
Afterwards verify each affected ID and compare expected metadata operations
with the selected set's customer updates in `sys_update_xml`. Record exceptions,
business-rule side effects and any failed or skipped entries. Reconcile
partial completion before retrying. Revert tracked changes through the
approved platform process and restore data separately from a verified backup.

## Not covered

- A local lock cannot serialize developers in separate checkouts or block
  a concurrent instance edit. Git review and remote counters remain necessary.
- Table writes do not provide a transactional application deployment, prove
  capture or replace Studio source control, the app repository or SDK packaging.
- The global namespace is unsupported as a project. A cached scope ID does
  not establish application ownership. For an existing global manifest,
  `repair` can report local differences, but `repair --apply` refuses to
  download missing files or prune local files.
- A read ACL may hide a record or field, and a table hierarchy alone cannot
  prove update tracking.
- Local HTTPS simulation is not live certification. Validate a representative
  application on two approved release families before extending support.
