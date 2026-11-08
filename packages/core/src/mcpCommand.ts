// SPDX-License-Identifier: GPL-3.0-or-later
import { Sync } from "@syncrona/types";
import { promises as fsp } from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "node:url";
import { spawn } from "child_process";
import inquirer from "inquirer";
import * as ConfigManager from "./config.js";
import { logger } from "./Logger.js";
import { getActiveInstance } from "./auth.js";
import { resolveCredentials } from "./snClient.js";
import { setLogLevel } from "./commandHelpers.js";

// ESM has no CommonJS __dirname; derive it from this module's URL so the
// bundled-sibling MCP server path candidate resolves relative to this file.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

type McpServerProcessArgs = Sync.SharedCmdArgs & {
  autoConfigure?: boolean;
  start?: boolean;
  mcpServerPath?: string;
  /** `--mcp-clients`: comma list of client ids; the project-scoped clients by default. */
  mcpClients?: string | string[];
};

/** The MCP step of `init`: `--no-mcp` skips it, `--mcp-clients` configures without asking. */
export type InitMcpArgs = Sync.SharedCmdArgs & {
  ci?: boolean;
  mcp?: boolean;
  mcpClients?: string | string[];
};

export const MCP_CLIENT_IDS = ["vscode", "claude-code", "claude-desktop", "cursor"] as const;
export type McpClientId = (typeof MCP_CLIENT_IDS)[number];

type McpServerEntry = {
  type?: "stdio";
  command: string;
  args: string[];
  cwd?: string;
};

type McpClientConfig = Record<string, unknown>;

// VS Code's mcp.json keeps its servers under `servers`; Claude Code, Claude
// Desktop and Cursor use `mcpServers`. An entry under the other client's key is ignored.
type McpServersKey = "servers" | "mcpServers";

// A project config lives in the workspace and names only this workspace. A
// global config (Claude Desktop, Cursor) is shared by every project, so an entry
// bound to this workspace's cwd is written there only when the client is named
// with --mcp-clients (MCP-19).
type McpClientTarget = {
  id: McpClientId;
  clientName: string;
  configPath: string;
  serversKey: McpServersKey;
  restartHint: string;
  global: boolean;
};

type McpClientConfigWrite = {
  changed: boolean;
  backupPath?: string;
};

function getWorkspaceRoot(): string {
  try {
    return ConfigManager.getRootDir();
  } catch (_) {
    return process.cwd();
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fsp.stat(filePath);
    return true;
  } catch (_) {
    return false;
  }
}

async function isSyncronaServerPackage(packageDir: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await fsp.readFile(path.join(packageDir, "package.json"), "utf8")) as {
      name?: unknown;
    };
    return pkg.name === "@syncrona/mcp-server";
  } catch (_) {
    return false;
  }
}

async function resolveMcpServerPath(explicitPath: string | undefined, workspaceRoot: string): Promise<string> {
  const explicit = String(explicitPath || "").trim();
  if (explicit) {
    // Resolved against the invoking cwd BEFORE the stat, and the absolute path
    // is what gets returned: the client configs and the spawn both run with
    // cwd=workspaceRoot, so a relative path validated here as-is would be
    // consumed against a different base than the one it was checked in.
    const resolved = path.resolve(explicit);
    if (await pathExists(resolved)) {
      return resolved;
    }
    // An explicit --mcp-server-path is honoured or it fails: falling through to
    // the discovery candidates would start a DIFFERENT server than the one that
    // was asked for, or report "unable to find" without ever naming the typo.
    const where = resolved === explicit ? explicit : `${explicit} (resolved to ${resolved})`;
    throw new Error(
      `MCP server entrypoint not found at --mcp-server-path: ${where}`
    );
  }

  const fromEnv = String(process.env.SYNCRONA_MCP_SERVER_PATH || "").trim();
  // SEC-11: installed packages come before the workspace build. The chosen path
  // is written into GLOBAL client configs, so preferring whatever
  // packages/mcp-server a checkout carries would wire an untrusted checkout's
  // code into every later client session. The workspace build is only taken
  // for this repository itself, verified by its package name.
  const workspaceBuild = (await isSyncronaServerPackage(path.join(workspaceRoot, "packages", "mcp-server")))
    ? path.join(workspaceRoot, "packages", "mcp-server", "dist", "index.js")
    : "";
  const candidates = [
    // Same base-mismatch hazard as the explicit flag: the env var may be
    // relative, and the consumers resolve against workspaceRoot, not cwd.
    fromEnv ? path.resolve(fromEnv) : "",
    path.join(workspaceRoot, "node_modules", "@syncrona", "mcp-server", "dist", "index.js"),
    // An installed CLI lives at <node_modules>/syncrona/dist, so the server it
    // ships beside is <node_modules>/@syncrona/mcp-server — a global install
    // (`npm i -g syncrona @syncrona/mcp-server`) found nothing, because only the
    // monorepo sibling below was tried. It goes before that sibling: in
    // node_modules the unscoped sibling is whatever unrelated package is called
    // "mcp-server".
    path.resolve(__dirname, "..", "..", "@syncrona", "mcp-server", "dist", "index.js"),
    workspaceBuild,
    path.resolve(__dirname, "..", "..", "mcp-server", "dist", "index.js"),
  ].filter((item) => item.length > 0);

  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    "Unable to find MCP server entrypoint. Install @syncrona/mcp-server next to syncrona, build it, or provide --mcp-server-path."
  );
}

// An MCP client config must be a JSON object. Arrays are excluded explicitly:
// `typeof [] === "object"`, and JSON.stringify drops the non-index properties of
// an array — so an array config would swallow the mcpServers entry and still be
// written back (and reported) as a success.
function isMcpClientConfigDocument(value: unknown): value is McpClientConfig {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// VS Code's mcp.json is JSONC: comments and trailing commas are normal there,
// and other clients' configs pick them up from hand edits. JSON.parse rejects
// both, and a config read as malformed is replaced — every other server in it
// was lost. Strip them outside string literals so plain JSON.parse can read it.
function stripJsonc(raw: string): string {
  return dropOutsideStrings(dropOutsideStrings(raw, "comments"), "trailingCommas");
}

function dropOutsideStrings(raw: string, what: "comments" | "trailingCommas"): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        out += raw[i + 1] ?? "";
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (what === "comments" && ch === "/" && raw[i + 1] === "/") {
      while (i + 1 < raw.length && raw[i + 1] !== "\n") i += 1;
    } else if (what === "comments" && ch === "/" && raw[i + 1] === "*") {
      const end = raw.indexOf("*/", i + 2);
      if (end === -1) {
        // left in place so JSON.parse rejects the file as malformed
        out += raw.slice(i);
        break;
      }
      i = end + 1;
      out += " ";
    } else if (what === "trailingCommas" && ch === "," && /^\s*[}\]]/.test(raw.slice(i + 1))) {
      // dropped: only whitespace stands between it and the closing bracket
    } else {
      out += ch;
    }
  }
  return out;
}

function isServerMap(value: unknown): value is Record<string, McpServerEntry> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function writeMcpClientConfig(
  mcpConfigPath: string,
  serversKey: McpServersKey,
  mcpServerPath: string,
  workspaceRoot: string
): Promise<McpClientConfigWrite> {
  await fsp.mkdir(path.dirname(mcpConfigPath), { recursive: true });

  let config: McpClientConfig = {};
  let existingRaw: string | null = null;
  try {
    existingRaw = await fsp.readFile(mcpConfigPath, "utf8");
  } catch (_) {
    // No config file yet (or it cannot be read): start from an empty document.
    existingRaw = null;
  }

  if (existingRaw !== null) {
    let parsed: unknown;
    try {
      // Windows editors often save JSON with a UTF-8 byte order mark, which
      // JSON.parse rejects; reading it as malformed would wipe every other
      // server in the file.
      const text = existingRaw.replace(/^\uFEFF/, "");
      const plain = stripJsonc(text);
      parsed = JSON.parse(plain);
      if (plain !== text && isMcpClientConfigDocument(parsed)) {
        logger.warn(`Comments and trailing commas in ${mcpConfigPath} are not kept when it is rewritten.`);
      }
    } catch (_) {
      parsed = undefined;
    }

    if (isMcpClientConfigDocument(parsed)) {
      config = parsed;
    } else {
      // Self-healing is kept (the command must not abort on a corrupt file); the
      // previous contents survive in the backup written below.
      logger.warn(`Replacing malformed MCP client config: ${mcpConfigPath}`);
      config = {};
    }
  }

  // Same array exclusion as the document-level guard: spreading an array here
  // would register its elements as servers named "0", "1", ... — a garbage
  // entry per element, written back as a success.
  const existing = config[serversKey];
  const existingServers = isServerMap(existing) ? existing : {};

  // The absolute path of the running Node: GUI clients start without the
  // shell's PATH (nvm, Homebrew), so a bare `node` fails there with ENOENT.
  const entry: McpServerEntry = {
    command: process.execPath,
    args: [mcpServerPath],
    cwd: workspaceRoot,
  };
  config[serversKey] = {
    ...existingServers,
    "syncrona": serversKey === "servers" ? { type: "stdio", ...entry } : entry,
  };

  // Earlier releases wrote the VS Code entry under `mcpServers`, where VS Code
  // never looks. Drop that dead copy so the file holds one syncrona entry.
  const legacy = config.mcpServers;
  if (serversKey !== "mcpServers" && isServerMap(legacy) && "syncrona" in legacy) {
    const { syncrona: _dead, ...others } = legacy;
    if (Object.keys(others).length > 0) {
      config.mcpServers = others;
    } else {
      delete config.mcpServers;
    }
  }

  const next = JSON.stringify(config, null, 2);
  if (existingRaw === next) {
    return { changed: false };
  }
  // The file is backed up before it is replaced, so a hand-edited config (or a
  // malformed one that is being reset) can always be restored.
  let backupPath: string | undefined;
  if (existingRaw !== null) {
    backupPath = `${mcpConfigPath}.bak`;
    await fsp.writeFile(backupPath, existingRaw, "utf8");
  }
  await fsp.writeFile(mcpConfigPath, next, "utf8");
  return { changed: true, backupPath };
}

/**
 * Parses `--mcp-clients` (a comma list, or the array a repeated flag yields).
 * Undefined when the flag is absent or empty; an unknown id is an error rather
 * than a silent skip, so a typo cannot pass for "configured".
 */
export function parseMcpClients(value: string | string[] | undefined): McpClientId[] | undefined {
  const raw = (Array.isArray(value) ? value : [value ?? ""])
    .flatMap((item) => String(item).split(","))
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
  if (raw.length === 0) {
    return undefined;
  }
  const unknown = raw.filter((item) => !(MCP_CLIENT_IDS as readonly string[]).includes(item));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown MCP client in --mcp-clients: ${unknown.join(", ")}. Use any of: ${MCP_CLIENT_IDS.join(", ")}.`
    );
  }
  return [...new Set(raw)] as McpClientId[];
}

async function resolveMcpClientTargets(
  workspaceRoot: string,
  requested?: readonly McpClientId[]
): Promise<McpClientTarget[]> {
  const homeDir = os.homedir();
  const appData = process.env.APPDATA || "";
  const targets: McpClientTarget[] = [
    {
      id: "vscode",
      clientName: "VS Code",
      configPath: path.join(workspaceRoot, ".vscode", "mcp.json"),
      serversKey: "servers",
      restartHint: "VS Code: run `Developer: Reload Window`.",
      global: false,
    },
    {
      id: "claude-code",
      clientName: "Claude Code",
      configPath: path.join(workspaceRoot, ".mcp.json"),
      serversKey: "mcpServers",
      restartHint: "Claude Code: start it in this folder and approve the project server.",
      global: false,
    },
  ];

  const wantsClaudeDesktop = requested?.includes("claude-desktop") === true;
  if (process.platform === "darwin") {
    targets.push({
      id: "claude-desktop",
      clientName: "Claude Desktop",
      configPath: path.join(homeDir, "Library", "Application Support", "Claude", "claude_desktop_config.json"),
      serversKey: "mcpServers",
      restartHint: "Claude Desktop: fully quit and open again.",
      global: true,
    });
  } else if (process.platform === "win32" && appData) {
    targets.push({
      id: "claude-desktop",
      clientName: "Claude Desktop",
      configPath: path.join(appData, "Claude", "claude_desktop_config.json"),
      serversKey: "mcpServers",
      restartHint: "Claude Desktop: fully quit and open again.",
      global: true,
    });
  } else if (wantsClaudeDesktop) {
    // Without %APPDATA% there is no roaming profile to derive the desktop
    // client path from, and Linux has no Claude Desktop. Say so, or the skip is
    // indistinguishable from a successful configuration.
    logger.warn(
      process.platform === "win32"
        ? "APPDATA is not set: skipping Claude Desktop configuration on win32."
        : `Claude Desktop has no config location on ${process.platform}: skipped.`
    );
  }

  // Cursor keeps its global MCP config at ~/.cursor/mcp.json on every OS; the
  // %APPDATA%\Cursor path it was once looked up at on Windows never exists.
  targets.push({
    id: "cursor",
    clientName: "Cursor",
    configPath: path.join(homeDir, ".cursor", "mcp.json"),
    serversKey: "mcpServers",
    restartHint: "Cursor: run `Developer: Reload Window`.",
    global: true,
  });

  return requested
    ? targets.filter((target) => requested.includes(target.id))
    : targets.filter((target) => !target.global);
}

async function writeMcpSecretsConfig(args: Sync.SharedCmdArgs, workspaceRoot: string): Promise<string | null> {
  let instanceFromStore = "";
  try {
    const activeInstance = await getActiveInstance();
    if (activeInstance) {
      instanceFromStore = activeInstance;
    }
  } catch (_) {
    instanceFromStore = "";
  }

  const credentials = resolveCredentials(args.instanceProfile);
  // An explicit --instance-profile is a deliberate target selection, so the
  // credentials resolved for THAT profile outrank the stored active instance
  // (`syncrona use`); without a profile the stored active instance stays the
  // authority over a stale SN_INSTANCE in the environment. Never fall back
  // across that line: writing another instance into the secrets file would
  // silently point the MCP server at the wrong environment.
  const targetInstance = args.instanceProfile
    ? credentials.instance
    : instanceFromStore || credentials.instance;
  if (!targetInstance) {
    return null;
  }

  const secretsDir = path.join(workspaceRoot, ".syncrona-mcp");
  const secretsPath = path.join(secretsDir, "secrets.json");
  await fsp.mkdir(secretsDir, { recursive: true });
  await fsp.writeFile(
    secretsPath,
    JSON.stringify(
      {
        servicenow: {
          instance: targetInstance,
        },
      },
      null,
      2
    ),
    "utf8"
  );

  return secretsPath;
}

async function startMcpServerProcess(serverPath: string, workspaceRoot: string): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, [serverPath], {
      cwd: workspaceRoot,
      stdio: "inherit",
      env: process.env,
    });

    child.once("error", reject);
    child.once("close", (code) => {
      resolve(typeof code === "number" ? code : 0);
    });
  });
}

export async function mcpCommand(args: McpServerProcessArgs): Promise<void> {
  // stdout must stay byte-clean: when an MCP client launches `syncrona mcp`,
  // the spawned server inherits stdout as the MCP JSON-RPC protocol channel.
  // Route to stderr BEFORE setLogLevel(): resolving a `.syncrona-local`
  // instance profile there emits a `debug` line, so routing must already be
  // engaged. The flag is sticky, so setLogLevel()'s logger rebuild keeps it.
  logger.routeAllToStderr();
  setLogLevel(args);

  const workspaceRoot = getWorkspaceRoot();
  const shouldAutoConfigure = args.autoConfigure !== false;
  const requestedClients = parseMcpClients(args.mcpClients);
  const shouldStart = args.start !== false;

  const mcpServerPath = await resolveMcpServerPath(args.mcpServerPath, workspaceRoot);
  logger.info(`MCP server entry point: ${mcpServerPath}`);

  if (shouldAutoConfigure) {
    const clientTargets = await resolveMcpClientTargets(workspaceRoot, requestedClients);
    const updatedConfigs: McpClientTarget[] = [];
    for (const target of clientTargets) {
      const write = await writeMcpClientConfig(target.configPath, target.serversKey, mcpServerPath, workspaceRoot);
      if (!write.changed) {
        logger.info(`MCP client config already up to date (${target.clientName}): ${target.configPath}`);
        continue;
      }
      updatedConfigs.push(target);
      logger.success(
        `MCP client config updated (${target.clientName}): ${target.configPath}` +
          (write.backupPath ? ` (previous version: ${write.backupPath})` : "")
      );
    }

    const secretsPath = await writeMcpSecretsConfig(args, workspaceRoot);
    if (secretsPath) {
      logger.success(`MCP secrets config updated: ${secretsPath}`);
    } else {
      logger.error("Run syncrona login first.");
      // Missing credentials is a failure, not a normal skip — signal it so the
      // CLI exits non-zero (matches the other error paths and lets scripts/CI
      // detect that auto-configure did not complete).
      process.exitCode = 1;
      return;
    }

    if (updatedConfigs.length > 0) {
      logger.info("Restart MCP clients to pick up the updated configuration:");
      for (const target of updatedConfigs) {
        logger.info(`- ${target.restartHint}`);
      }
    }
  }

  if (!shouldStart) {
    logger.info("MCP auto-configure complete. Server start skipped (--start=false).");
    return;
  }

  logger.info(`Starting SyncroNow AI MCP server from ${mcpServerPath}...`);
  const exitCode = await startMcpServerProcess(mcpServerPath, workspaceRoot);
  if (exitCode !== 0) {
    logger.error(`SyncroNow AI MCP server exited with code ${exitCode}.`);
    process.exitCode = exitCode;
    return;
  }
}

function isInteractiveTerminal(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/**
 * The MCP step at the end of `init` (D2). `--no-mcp` skips it. `--mcp-clients`
 * configures the named clients without asking. Otherwise a terminal session is
 * shown every file the step would write and asked first (default yes); without
 * a terminal, or under --ci, nothing is edited.
 */
export async function initMcpStep(args: InitMcpArgs): Promise<void> {
  if (args.mcp === false) {
    logger.info("MCP client configuration skipped (--no-mcp).");
    return;
  }
  const requested = parseMcpClients(args.mcpClients);
  if (!requested) {
    const enableHint =
      `Run \`syncrona mcp --no-start\` to configure them later, or pass ` +
      `--mcp-clients ${MCP_CLIENT_IDS.join(",")} (any subset) to init.`;
    if (args.ci === true || !isInteractiveTerminal()) {
      logger.info(`MCP client configs left unchanged (${args.ci === true ? "--ci" : "no terminal"}). ${enableHint}`);
      return;
    }
    const workspaceRoot = getWorkspaceRoot();
    const targets = await resolveMcpClientTargets(workspaceRoot);
    logger.info("Connecting AI assistants writes these files (an existing file is backed up to <file>.bak first):");
    for (const target of targets) {
      logger.info(`- ${target.clientName}: ${target.configPath}`);
    }
    logger.info(`- MCP secrets (instance name only): ${path.join(workspaceRoot, ".syncrona-mcp", "secrets.json")}`);
    const answer = await inquirer.prompt<{ confirmed: boolean }>([
      { type: "confirm", name: "confirmed", message: "Configure the MCP clients now?", default: true },
    ]);
    if (!answer.confirmed) {
      logger.info(`MCP client configs left unchanged. ${enableHint}`);
      return;
    }
  }
  await mcpCommand({ ...args, autoConfigure: true, start: false, mcpClients: requested });
}
