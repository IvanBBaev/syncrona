// SPDX-License-Identifier: GPL-3.0-or-later
import fs from "node:fs";
import path from "node:path";

// ER-02 (SEC-03): path containment and a secret-file deny list for the read-only
// commands run_workspace_command runs unconfirmed. `cat` and `ls` took any path —
// `cat /home/u/.ssh/id_rsa`, `cat ../../.npmrc`, `cat .env` — and `git show
// HEAD:.env` printed a committed secret, all without confirmation, straight into the
// model context. A violation here is host access, so the handler gates it like code
// execution (operator opt-in plus confirmDestructive).

// Directory names whose contents are credentials wherever they sit.
const SECRET_DIRECTORIES = new Set([
  ".ssh",
  ".aws",
  ".azure",
  ".gnupg",
  ".kube",
  ".docker",
  ".syncrona",
  // ER-55 (SEC2-01): the MCP server's own state (audit log, approvals, tokens).
  ".syncrona-mcp",
]);

// Exact file names (lowercased) that hold credentials.
const SECRET_FILE_NAMES = new Set([
  ".npmrc",
  ".yarnrc.yml",
  ".netrc",
  "_netrc",
  ".pypirc",
  ".pgpass",
  ".git-credentials",
  "credentials",
  "credentials.json",
  // ER-55 (SEC2-01): the credential store's file backend.
  "secrets.json",
  "id_rsa",
  "id_dsa",
  "id_ecdsa",
  "id_ed25519",
]);

// Key and keystore extensions.
const SECRET_FILE_EXTENSIONS = new Set([
  ".pem",
  ".key",
  ".p12",
  ".pfx",
  ".jks",
  ".keystore",
  ".ppk",
]);

// `.env` templates that carry placeholders, not values.
const ENV_TEMPLATE_NAMES = new Set([".env.example", ".env.sample", ".env.template"]);

function isSecretFileName(name: string): boolean {
  const lowered = name.toLowerCase();
  if (SECRET_FILE_NAMES.has(lowered)) {
    return true;
  }
  if (lowered === ".env" || (lowered.startsWith(".env.") && !ENV_TEMPLATE_NAMES.has(lowered))) {
    return true;
  }
  return SECRET_FILE_EXTENSIONS.has(path.extname(lowered));
}

/** True when any segment of `value` names a secret directory or file. */
export function isSecretPath(value: string): boolean {
  // ER-55 (SEC2-01): the credential store's file may be moved anywhere.
  const secretsFile = process.env.SYNCRONA_SECRETS_FILE?.trim();
  if (secretsFile && path.resolve(value) === path.resolve(secretsFile)) {
    return true;
  }
  const segments = value.replace(/\\/g, "/").split("/").filter((segment) => segment.length > 0);
  if (segments.some((segment) => SECRET_DIRECTORIES.has(segment.toLowerCase()))) {
    return true;
  }
  const last = segments[segments.length - 1];
  return last !== undefined && isSecretFileName(last);
}

/** realpath of `target`, or of its nearest existing ancestor joined with the rest. */
function realpathOfNearestExisting(target: string): string {
  let current = target;
  const missing: string[] = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...missing.reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) {
        return target;
      }
      missing.push(path.basename(current));
      current = parent;
    }
  }
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

/** Non-flag tokens; everything after `--` counts, and a bare `-` (stdin) does not. */
function pathOperands(tokens: string[]): string[] {
  const operands: string[] = [];
  let endOfOptions = false;
  for (const token of tokens) {
    if (!endOfOptions && token === "--") {
      endOfOptions = true;
      continue;
    }
    if (!endOfOptions && token.startsWith("-")) {
      continue;
    }
    if (token.length > 0) {
      operands.push(token);
    }
  }
  return operands;
}

function fileOperandViolation(operand: string, workspaceDir: string): string | null {
  if (isSecretPath(operand)) {
    return `"${operand}" names a secret file`;
  }
  const root = realpathOfNearestExisting(path.resolve(workspaceDir));
  const resolved = realpathOfNearestExisting(path.resolve(root, operand));
  if (!isInside(root, resolved)) {
    return `"${operand}" resolves outside the workspace`;
  }
  // A symlink inside the workspace can still point at a secret file.
  if (isSecretPath(path.relative(root, resolved))) {
    return `"${operand}" resolves to a secret file`;
  }
  return null;
}

/**
 * ER-02 (SEC-03): the first path violation of a read-only invocation, or null.
 *
 * - `cat` / `ls`: every path operand must resolve (symlinks followed) inside the
 *   workspace and must not name a secret file or directory.
 * - `git`: the operands after the subcommand must not name a secret file — a
 *   `<rev>:<path>` operand is judged by its path. Containment is git's own: a
 *   read-only verb refuses a path outside the repository, and `--no-index`, the one
 *   escape, already confirms.
 *
 * Other commands carry no path semantics here (`echo`, `pwd`) or are judged
 * elsewhere (`syncrona`, and anything off the allowlist, which is exec-class).
 */
export function findWorkspacePathViolation(
  command: string,
  args: string[],
  workspaceDir: string
): string | null {
  const raw = command.trim();
  if (raw.includes("/") || raw.includes("\\")) {
    return null;
  }
  const base = raw.toLowerCase().replace(/\.(cmd|exe|bat|ps1)$/, "");
  const tokens = args.map((token) => token.trim());

  if (base === "cat" || base === "ls") {
    for (const operand of pathOperands(tokens)) {
      const violation = fileOperandViolation(operand, workspaceDir);
      if (violation) {
        return violation;
      }
    }
    return null;
  }

  if (base === "git") {
    const verbIndex = tokens.findIndex((token) => token.length > 0 && !token.startsWith("-"));
    if (verbIndex < 0) {
      return null;
    }
    for (const operand of pathOperands(tokens.slice(verbIndex + 1))) {
      const colon = operand.indexOf(":");
      const pathPart = colon >= 0 ? operand.slice(colon + 1) : operand;
      if (isSecretPath(pathPart)) {
        return `"${operand}" names a secret file`;
      }
    }
  }
  return null;
}
