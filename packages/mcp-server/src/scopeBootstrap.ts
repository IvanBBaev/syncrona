// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync, mkdirSync, writeFileSync } from "fs";
import path from "path";
import {
  AUTO_PULL_ALL_SCOPES_ENV,
  AUTO_PULL_SCOPES_ENV,
  PROJECT_DIR,
  SCOPE_BOOTSTRAP_TIMEOUT_MS,
} from "./runtimeConfig";
import {
  cloneDefaultGuardrailConfig,
  isProductionInstance,
  isScopeAllowed,
  type GuardrailConfig,
} from "./policyConfig";
import { asRecord, toStringField } from "./recordUtils";
import { runSyncroCliCommand } from "./processRunner";
import { listScopes } from "./sessionContext";
import { getServiceNowConfig } from "./servicenowCore";

// A ServiceNow scope code is `x_<vendor>_<app>` — lowercase letters, digits and
// underscores only. The instance is only semi-trusted here (auto-pull runs
// unattended at startup once enabled), so a scope value must never be able to
// carry `../` or absolute-path fragments into `path.join`/`mkdirSync`/a child
// `cwd`. Anything that doesn't match is skipped and logged rather than written.
const VALID_SCOPE_CODE = /^x_[a-z0-9_]+$/;

export function isValidScopeCode(scopeCode: string): boolean {
  return VALID_SCOPE_CODE.test(scopeCode);
}

// ER-06 (SNA R06): the startup pull downloads every x_* scope the credential can
// read into the workspace, so it is opt-in — an MCP client launch must not
// silently fan out over a whole instance.
function shouldAutoPullAllScopes(): boolean {
  const raw = toStringField(process.env[AUTO_PULL_ALL_SCOPES_ENV]).trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(raw);
}

// ER-06: SYNCRONA_MCP_AUTO_PULL_SCOPES=<x_a,x_b> narrows the pull; null when unset.
function readAutoPullScopeList(): string[] | null {
  const raw = toStringField(process.env[AUTO_PULL_SCOPES_ENV]).trim();
  if (!raw) {
    return null;
  }
  return raw
    .split(",")
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0);
}

async function listScopedApplications(timeoutMs: number): Promise<Array<{ scope: string; name: string }>> {
  const rows = await listScopes(timeoutMs, "scopeSTARTSWITHx_", 5000);
  return rows
    .map((row) => ({
      scope: toStringField(asRecord(row).scope),
      name: toStringField(asRecord(row).name),
    }))
    .filter((row) => row.scope.length > 0)
    .sort((a, b) => a.scope.localeCompare(b.scope));
}

function writeScopeWorkspace(scopeCode: string): void {
  // Defence in depth: never build a filesystem path from an unvalidated scope
  // code even if a caller forgot to pre-filter.
  if (!isValidScopeCode(scopeCode)) {
    throw new Error(`Refusing to write workspace for invalid scope code: ${scopeCode}`);
  }
  const scopeDir = path.join(PROJECT_DIR, "packages", scopeCode);
  const sourceDir = path.join(scopeDir, "src");
  mkdirSync(sourceDir, { recursive: true });

  const configPath = path.join(scopeDir, "sync.config.js");
  if (!existsSync(configPath)) {
    writeFileSync(
      configPath,
      [
        "module.exports = {",
        '  sourceDirectory: "src",',
        '  buildDirectory: "build",',
        "  rules: [],",
        "  excludes: {},",
        "  includes: {},",
        "  tableOptions: {},",
        "  refreshInterval: 30,",
        "};",
        "",
      ].join("\n"),
      "utf-8"
    );
  }

  const packagePath = path.join(scopeDir, "package.json");
  if (!existsSync(packagePath)) {
    writeFileSync(
      packagePath,
      `${JSON.stringify(
        {
          name: scopeCode,
          private: true,
          version: "1.0.0",
        },
        null,
        2
      )}\n`,
      "utf-8"
    );
  }

}

export async function autoPullAllScopesAndData(
  timeoutMs: number = SCOPE_BOOTSTRAP_TIMEOUT_MS,
  guardrailConfig: GuardrailConfig = cloneDefaultGuardrailConfig()
): Promise<void> {
  if (!shouldAutoPullAllScopes()) {
    console.error(
      `Auto scope pull is off. Set ${AUTO_PULL_ALL_SCOPES_ENV}=1 to download the instance's x_* scopes at startup (narrow it with ${AUTO_PULL_SCOPES_ENV}).`
    );
    return;
  }
  if (guardrailConfig.invalid === true) {
    console.error("Auto scope pull skipped: the guardrail config is unreadable.");
    return;
  }
  if (isProductionInstance(guardrailConfig)) {
    console.error(
      'Auto scope pull skipped: the guardrail instanceRole is "production". Pull the scopes you need with `syncrona download <scope>`.'
    );
    return;
  }
  const requestedScopes = readAutoPullScopeList();

  mkdirSync(path.join(PROJECT_DIR, "packages"), { recursive: true });

  let scopes: Array<{ scope: string; name: string }> = [];
  try {
    scopes = await listScopedApplications(timeoutMs);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`Auto scope pull failed while listing scopes: ${msg}`);
    return;
  }

  if (scopes.length === 0) {
    console.error("Auto scope pull: no x_* scopes found.");
    return;
  }

  const listedCount = scopes.length;
  scopes = scopes.filter(
    (scope) =>
      (requestedScopes === null || requestedScopes.includes(scope.scope)) &&
      isScopeAllowed(guardrailConfig, scope.scope)
  );
  if (scopes.length < listedCount) {
    console.error(
      `Auto scope pull: ${scopes.length} of ${listedCount} x_* scopes pass ${AUTO_PULL_SCOPES_ENV} and the guardrail allowedScopes.`
    );
  }
  if (scopes.length === 0) {
    return;
  }

  let forwardedEnv: Record<string, string> | undefined;
  try {
    const resolved = getServiceNowConfig(PROJECT_DIR);
    forwardedEnv = {
      SN_INSTANCE: resolved.instance,
      SN_USER: resolved.user,
      SN_PASSWORD: resolved.password,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`Auto scope pull: could not resolve credentials for child downloads (${msg}).`);
  }

  let successCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  for (const scope of scopes) {
    // The scope code becomes a filesystem path and a child process cwd below.
    // A compromised/misconfigured instance could return a value with `../` or
    // path separators; validate before any path join / fs write / child cwd and
    // skip-and-log anything that doesn't match the strict scope-code shape.
    if (!isValidScopeCode(scope.scope)) {
      skippedCount += 1;
      console.error(
        `Auto scope pull: skipping invalid scope code ${JSON.stringify(scope.scope)}.`
      );
      continue;
    }
    try {
      writeScopeWorkspace(scope.scope);

      const scopeDir = path.join(PROJECT_DIR, "packages", scope.scope);
      const downloadResult = await runSyncroCliCommand(
        "download",
        [scope.scope, "--logLevel", "warn", "--ci"],
        timeoutMs,
        scopeDir,
        forwardedEnv
      );

      if (downloadResult.exitCode !== 0) {
        const stderr = downloadResult.stderr.trim();
        const stdout = downloadResult.stdout.trim();
        const details = [
          `exit=${downloadResult.exitCode}`,
          downloadResult.timedOut ? "timedOut=true" : "",
          stderr ? `stderr=${stderr.slice(0, 500)}` : "",
          stdout ? `stdout=${stdout.slice(0, 500)}` : "",
        ]
          .filter((part) => part.length > 0)
          .join("; ");
        throw new Error(
          `download failed in ${scope.scope}; ${details}`
        );
      }

      successCount += 1;
      console.error(
        `Auto scope pull: ${scope.scope} synced.`
      );
    } catch (e) {
      failedCount += 1;
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`Auto scope pull: ${scope.scope} failed: ${msg}`);
    }
  }

  console.error(
    `Auto scope pull complete: ${successCount} succeeded, ${failedCount} failed, ${skippedCount} skipped (invalid scope code), total ${scopes.length}.`
  );
}
