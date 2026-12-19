// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { McpError } from "./errors";
import { GUARDRAIL_CONFIG_FILE, PROJECT_DIR } from "./runtimeConfig";
import { isMutatingTool } from "./safetyPolicy";
import { getToolAnnotations } from "./toolAnnotations";

type Snapshot = { digest: string; raw?: Buffer };
type Change = { file: "guardrails" | "workspace"; before: string; after: string };

// Distinguish an optional missing file from a dangling link, a directory or a
// failed read. Never evaluate the workspace JS to compute its fingerprint.
function snapshot(file: string): Snapshot {
  try {
    if (!lstatSync(file, { throwIfNoEntry: false })) return { digest: "absent" };
    if (statSync(file).isFile()) {
      const raw = readFileSync(file);
      return { digest: createHash("sha256").update(raw).digest("hex"), raw };
    }
  } catch {
    // An I/O error cannot establish that the previously trusted bytes remain.
  }
  return { digest: "unreadable" };
}

export function pinPolicy(
  projectDir: string,
  guardrails: string,
  required: boolean,
  report: (change: Change) => void
) {
  if (!path.isAbsolute(guardrails)) {
    throw new Error("SYNCRONA_MCP_GUARDRAILS_FILE must be an absolute path.");
  }
  const paths = { guardrails, workspace: path.join(projectDir, "sync.config.js") };
  const initial = { guardrails: snapshot(guardrails), workspace: snapshot(paths.workspace) };
  if (required && !initial.guardrails.raw) {
    throw new Error("SYNCRONA_MCP_GUARDRAILS_FILE must name a readable file.");
  }
  const changed = new Set<keyof typeof paths>();
  function check(file: keyof typeof paths): boolean {
    if (!changed.has(file)) {
      const before = initial[file].digest;
      const after = snapshot(paths[file]).digest;
      if (before === "unreadable" || before !== after) {
        changed.add(file);
        report({ file, before, after });
      }
    }
    return changed.has(file);
  }

  return {
    // Parse the same bytes we pinned. Reopening the file between the policy
    // check and preflight would allow inconsistent decisions within a call.
    guardrailText(): string | undefined {
      if (initial.guardrails.digest === "unreadable") throw new Error("Unreadable startup policy");
      return initial.guardrails.raw?.toString("utf8");
    },
    assertWorkspaceUnchanged() {
      if (check("workspace")) throw policyChanged();
    },
    denies(tool: string): boolean {
      check("guardrails");
      check("workspace");
      // sync_status spawns the CLI, which can load executable workspace JS.
      return changed.size > 0 && (isMutatingTool(tool) || tool === "sync_status" ||
        getToolAnnotations(tool)?.readOnlyHint !== true);
    },
  };
}

export function policyChanged(): McpError {
  return new McpError("Policy files changed or are unreadable. Review both files and restart the MCP server.", {
    code: "POLICY_CHANGED",
  });
}

// Only the running server has a session. Standalone library callers can still
// inspect arbitrary project directories without registering a server.
let session: ReturnType<typeof pinPolicy> | undefined;
export function startPolicySession(report: (change: Change) => void) {
  session ??= pinPolicy(PROJECT_DIR, GUARDRAIL_CONFIG_FILE,
    process.env.SYNCRONA_MCP_GUARDRAILS_FILE !== undefined, report);
  return session;
}

export function policySession(projectDir: string = PROJECT_DIR) {
  return projectDir === PROJECT_DIR ? session : undefined;
}
