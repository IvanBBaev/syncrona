// SPDX-License-Identifier: GPL-3.0-or-later
import { resolveAuthMethod } from "@syncrona/sn-transport";
import type { SNCredentials } from "./snClient.js";

// resolveAuthMethod() reports a gap as prose ("api-key requires SN_API_KEY."),
// while status and doctor list bare variable names. Presentation only: the
// verdict stays the resolver's, and an unrecognized shape falls back to the
// whole issue so a gap can never be dropped from the report.
function envVarFromIssue(issue: string): string {
  const match = /requires ([A-Z][A-Z0-9_]*)\.?$/.exec(issue.trim());
  return match ? match[1] : issue;
}

// Which environment variables the configuration still needs, for the auth method
// it actually selects. Demanding SN_USER + SN_PASSWORD unconditionally would
// report every method that identifies the caller by client id or API key — not
// as a user — as unconfigured, and skip its connectivity check. Asking the
// transport's own resolver (the one that decides how the client authenticates)
// keeps the two from ever drifting apart.
export function missingCredentialEnvVars(credentials: SNCredentials): string[] {
  const missing: string[] = [];
  if (!credentials.instance) {
    missing.push("SN_INSTANCE");
  }
  const resolved = resolveAuthMethod({
    explicit: credentials.authMethod,
    hasPassword: !!credentials.password,
    hasClientId: !!credentials.clientId,
    hasClientSecret: !!credentials.clientSecret,
    hasApiKey: !!credentials.apiKey,
    hasBearerToken: !!credentials.bearerToken,
    hasJwtKey: !!credentials.jwtKey,
  });
  // Basic and the OAuth password grant authenticate AS a user, so they still
  // need SN_USER; the resolver only validates the secret side of each method.
  if (
    (resolved.method === "basic" || resolved.method === "oauth-password") &&
    !credentials.user
  ) {
    missing.push("SN_USER");
  }
  missing.push(...resolved.issues.map(envVarFromIssue));
  return missing;
}

export function missingCredentialMessage(missing: string[]): string {
  return `Missing environment variables: ${missing.join(", ")}. Run \`syncrona login\` or configure the missing values.`;
}
