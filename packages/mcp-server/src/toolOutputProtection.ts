// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Central protection for what a tool hands back to the model (ER-05).
 *
 * Every tool result passes through {@link protectToolResponse} at the single
 * CallTool choke point in index.ts, after dispatch and before the response
 * leaves the server. Doing it there, rather than in each handler, is the point:
 * a new tool cannot forget it, and the registry test pins every tool to one of
 * the two output classes below.
 *
 * Three protections, in order:
 *
 * 1. Secret redaction. Every string value in the result is scanned for the
 *    credential shapes `@syncrona/redaction` knows (JWT, PEM, URL userinfo,
 *    vendor tokens, `password=` pairs, raw key hex), and every string held under
 *    a credential-named key (`password`, `client_secret`, `private_key`, …) or
 *    in the `value` of a password-typed record is replaced by a stable marker.
 *    This applies to error results too, since an instance error body can echo
 *    the request.
 * 2. Untrusted-content fencing. A successful result of any tool that is not in
 *    {@link TRUSTED_OUTPUT_TOOLS} is wrapped in the untrusted-data fence, so a
 *    record value written to read as instructions arrives marked as data. The
 *    default is to fence: a tool is only exempt when it is listed here.
 * 3. A read-side denylist for credential tables, enforced by the handlers that
 *    take a caller-chosen table ({@link assertTableReadable}).
 */
import { looksLikeSecretValue, redactValue } from "@syncrona/redaction";

import { wrapUntrustedData } from "./runtimeUtils";
import type { ToolResponse } from "./toolResponse";

/**
 * Tools whose result the server composes itself and which never echo instance,
 * Jira or workspace text beyond identifiers. Their text stays plain JSON.
 *
 * The session tools are here for a second reason: they declare an MCP
 * outputSchema, and the spec pairs structuredContent with the same JSON in the
 * text block, which a fence would break. The strings they carry from the
 * instance are scope and update-set names and sys_ids.
 *
 * Adding a tool here is a security decision: it means its output can never
 * carry text a third party wrote.
 */
export const TRUSTED_OUTPUT_TOOLS: ReadonlySet<string> = new Set([
  "sync_status",
  "sync_get_session_context",
  "sync_set_scope",
  "sync_list_scopes",
  "sync_set_update_set",
  "sync_list_update_sets",
  "sync_prepare_session",
  "sync_refresh",
  "sync_health_check",
  "sync_metrics_trend",
  "sync_tool_contract_info",
  "sync_table_api_coverage_matrix",
]);

// Key names whose string value is credential material whatever it looks like.
// Narrower than `isSensitiveKey`, which is tuned for audit logs and would also
// blank ordinary record columns such as `keywords` or `certified`. A dot-walked
// column (`basic_auth_profile.password`) is matched on its last segment.
const CREDENTIAL_KEY =
  /(^|[^a-z])(password|passwd|passphrase|secret|client_secret|private_key|api_key|apikey|access_token|refresh_token|bearer_token|credential|credentials)([^a-z]|$)/;

// `sys_properties` and similar records hold a secret under a neutral `value`
// key; their `type` column says so.
const PASSWORD_TYPES = new Set(["password", "password2"]);

const PEM_BLOCK = /-----BEGIN [A-Z ]*PRIVATE KEY[A-Z ]*-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY[A-Z ]*-----|$)/g;

function isCredentialKey(key: string): boolean {
  const lastSegment = key.split(".").pop() ?? key;
  const normalized = lastSegment.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  return CREDENTIAL_KEY.test(normalized);
}

/**
 * Redact credential-shaped content in free text.
 *
 * A private-key block is removed wherever it sits. After that a single-line
 * value is judged as a whole, and a multi-line value (a script, a log) line by
 * line, so one `password=…` line in a 300-line script costs that line and not
 * the script. `looksLikeSecretValue` fails closed on a line past its scan
 * budget, which is what we want for a minified blob.
 */
export function redactSecretText(text: string): string {
  if (!text) {
    return text;
  }
  const withoutKeys = text.replace(PEM_BLOCK, (block) => redactValue(block));
  if (!withoutKeys.includes("\n")) {
    return looksLikeSecretValue(withoutKeys) ? redactValue(withoutKeys) : withoutKeys;
  }
  return withoutKeys
    .split("\n")
    .map((line) => (looksLikeSecretValue(line) ? redactValue(line) : line))
    .join("\n");
}

function redactNode(value: unknown, key: string | null): unknown {
  if (typeof value === "string") {
    if (key !== null && value !== "" && isCredentialKey(key)) {
      return redactValue(value);
    }
    return redactSecretText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactNode(item, null));
  }
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const passwordTyped =
      typeof source.type === "string" && PASSWORD_TYPES.has(source.type.trim().toLowerCase());
    const out: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(source)) {
      const redacted =
        passwordTyped && childKey === "value" && typeof child === "string" && child !== ""
          ? redactValue(child)
          : redactNode(child, childKey);
      // defineProperty keeps a `__proto__` key an own data property.
      Object.defineProperty(out, childKey, {
        value: redacted,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  return value;
}

/** Redact a JSON-shaped value. Exposed for tests and for handlers that build rows. */
export function redactSecretsInValue<T>(value: T): T {
  return redactNode(value, null) as T;
}

function redactBlockText(text: string): string {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(text);
      return JSON.stringify(redactSecretsInValue(parsed), null, 2);
    } catch (_) {
      // Not JSON after all: fall through to the text scan.
    }
  }
  return redactSecretText(text);
}

/**
 * Apply redaction and, unless the tool is trusted, the untrusted-data fence. An
 * error result is fenced too (ER-55, SEC2-07): its text often quotes the
 * instance's own error message or a record value, which is instance data like any
 * other. The input response is not mutated.
 */
export function protectToolResponse(toolName: string, response: ToolResponse): ToolResponse {
  if (!Array.isArray(response.content)) {
    return response;
  }
  const fence = !TRUSTED_OUTPUT_TOOLS.has(toolName);
  const content = response.content.map((block) => {
    if (!block || block.type !== "text" || typeof block.text !== "string") {
      return block;
    }
    const redacted = redactBlockText(block.text);
    return { ...block, text: fence ? wrapUntrustedData(redacted, toolName) : redacted };
  });
  const protectedResponse: ToolResponse = { ...response, content };
  if (response.structuredContent !== undefined) {
    protectedResponse.structuredContent = redactSecretsInValue(response.structuredContent);
  }
  return protectedResponse;
}

// ---------------------------------------------------------------------------
// Read-side credential-table denylist
// ---------------------------------------------------------------------------

/** Operator-only switch; the agent cannot set the server's environment. */
export const CREDENTIAL_READ_OVERRIDE_ENV = "SYNCRONA_MCP_ALLOW_CREDENTIAL_READS";

// Tables that exist to store credentials. `oauth_credential` (issued tokens) is
// caught by the `_credential` suffix rule. Every `discovery_credentials` child
// (`ssh_credentials`, `jdbc_credentials`, `api_key_credentials`, …) ends in
// `_credentials`, so the suffix rule covers the hierarchy, including children
// added by later releases or plugins.
const CREDENTIAL_TABLES = new Set(["oauth_entity", "sys_auth_profile_basic"]);

export function isCredentialTable(table: string): boolean {
  const name = table.trim().toLowerCase();
  return (
    CREDENTIAL_TABLES.has(name) || name.endsWith("_credentials") || name.endsWith("_credential")
  );
}

function credentialReadsAllowed(): boolean {
  return process.env[CREDENTIAL_READ_OVERRIDE_ENV] === "1";
}

/**
 * Return an error response when `table` is a credential store and the operator
 * has not opted in, otherwise null. Handlers call this before any request.
 */
export function assertTableReadable(table: string): ToolResponse | null {
  if (!isCredentialTable(table) || credentialReadsAllowed()) {
    return null;
  }
  return {
    isError: true,
    content: [
      {
        type: "text",
        text:
          `Reading ${table} is refused: it stores credentials. ` +
          `An operator can allow it by starting the MCP server with ${CREDENTIAL_READ_OVERRIDE_ENV}=1.`,
      },
    ],
  };
}
