// SPDX-License-Identifier: GPL-3.0-or-later
import { spawn } from "child_process";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { DEFAULT_TIMEOUT_MS, PRIMARY_SYNCRO_CLI, PROJECT_DIR, SERVER_VERSION } from "./runtimeConfig";

export type CmdResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

// Cap captured output per stream. Without this a runaway child (an infinite log
// loop, a binary dump) grows the in-memory string until the server OOMs; the
// captured text is only ever shown/parsed, so truncating it is safe.
const MAX_OUTPUT_CHARS = 5_000_000;
const TRUNCATION_NOTICE = "\n[output truncated: exceeded capture limit]";

// REV-210: escalation budget after a timeout fires. SIGTERM goes out immediately,
// SIGKILL follows after KILL_GRACE_MS, and GIVE_UP_MS after the SIGTERM we answer
// unconditionally — because `close` is not ours to wait for (see settle() below).
const KILL_GRACE_MS = 1500;
const GIVE_UP_MS = 2500;
const GIVE_UP_NOTICE =
  "\n[timed out: the child was killed but its output streams stayed open " +
  "(a grandchild process is likely still holding them); reporting without waiting " +
  "for them to close]";

export function runCommand(
  command: string,
  args: string[],
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  cwd: string = PROJECT_DIR,
  extraEnv?: Record<string, string>,
  // REV-82 (SEC-1): base environment for the child, defaulting to the server's
  // own `process.env`. A caller can pass a reduced copy (e.g.
  // scrubSecretsFromEnv(process.env)) so a spawned child never inherits
  // credential-bearing variables; `extraEnv` is still layered on top.
  envBase: NodeJS.ProcessEnv = process.env
): Promise<CmdResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: {
        ...envBase,
        ...(extraEnv || {}),
      },
      shell: false,
      // Nothing ever writes to the child's stdin. Left as an open pipe, a child
      // that reads it (a confirmation prompt, `npx` asking to install) waits for
      // input that never comes and the call burns its whole timeout; with stdin
      // ignored it reads end-of-input at once and fails fast.
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;
    let finished = false;
    let killTimer: NodeJS.Timeout | undefined;
    let giveUpTimer: NodeJS.Timeout | undefined;

    // REV-210: the single exit from this promise. Two things were wrong before.
    //
    // (1) The promise could only settle from `error` or `close`. Node emits `close`
    //     after the process has exited AND its stdio streams have been closed, so a
    //     child that spawns a grandchild with inherited stdio keeps the pipes open
    //     after it dies — and neither SIGTERM nor the follow-up SIGKILL reaches the
    //     grandchild, since the child is not spawned in its own process group. The
    //     timeout branch therefore killed the child and then waited forever. Every
    //     caller plainly awaits this function with no outer deadline, so the MCP tool
    //     call hung indefinitely. A timeout has to be a guarantee about when we
    //     answer, so the timeout branch now arms a give-up timer that settles without
    //     depending on any child event.
    //
    // (2) With more than one settle path, `resolve` had to become idempotent, and
    //     every timer had to be cleared from one place — otherwise the escalation
    //     chain keeps the event loop alive for seconds after we have already
    //     answered. Detaching the stream listeners and destroying the pipes matters
    //     for the same reason: an abandoned grandchild must not keep writing into
    //     buffers nobody will read, nor hold a handle that stops the server exiting.
    const settle = (result: CmdResult): void => {
      if (finished) {
        return;
      }
      finished = true;
      clearTimeout(timeout);
      if (killTimer) {
        clearTimeout(killTimer);
      }
      if (giveUpTimer) {
        clearTimeout(giveUpTimer);
      }
      child.stdout?.removeAllListeners("data");
      child.stderr?.removeAllListeners("data");
      resolve(result);
    };

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => {
        if (!finished) {
          child.kill("SIGKILL");
        }
      }, KILL_GRACE_MS);
      giveUpTimer = setTimeout(() => {
        if (finished) {
          return;
        }
        // Release what we can before abandoning the child: the pipes are the only
        // handles we own, and holding them would keep this process from exiting.
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.unref();
        settle({
          exitCode: 1,
          stdout: finalStdout(),
          stderr: `${finalStderr()}${GIVE_UP_NOTICE}`,
          timedOut: true,
        });
      }, GIVE_UP_MS);
    }, timeoutMs);

    // Decode through the streams' own UTF-8 decoder: converting each Buffer chunk
    // on its own turned a multi-byte character that straddles a chunk boundary
    // (Cyrillic, accented or CJK record names, emoji) into two U+FFFD characters.
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk: string) => {
      if (stdoutTruncated) {
        return;
      }
      stdout += chunk;
      if (stdout.length > MAX_OUTPUT_CHARS) {
        stdout = stdout.slice(0, MAX_OUTPUT_CHARS);
        stdoutTruncated = true;
      }
    });

    child.stderr.on("data", (chunk: string) => {
      if (stderrTruncated) {
        return;
      }
      stderr += chunk;
      if (stderr.length > MAX_OUTPUT_CHARS) {
        stderr = stderr.slice(0, MAX_OUTPUT_CHARS);
        stderrTruncated = true;
      }
    });

    const finalStdout = (): string => (stdoutTruncated ? stdout + TRUNCATION_NOTICE : stdout);
    const finalStderr = (): string => (stderrTruncated ? stderr + TRUNCATION_NOTICE : stderr);

    child.on("error", (err: Error) => {
      settle({
        exitCode: 1,
        stdout: finalStdout(),
        stderr: `${finalStderr()}\n${err.message}`,
        timedOut,
      });
    });

    child.on("close", (code: number | null) => {
      settle({
        exitCode: code ?? 1,
        stdout: finalStdout(),
        stderr: finalStderr(),
        timedOut,
      });
    });
  });
}

/** How the MCP server launches the `syncrona` CLI. (ARCH REC-02) */
export type SyncroCliLaunch = { command: "node" | "npx"; prefix: string[]; source: string };

export type ResolveSyncroCliDeps = {
  /** Monorepo sibling build; defaults to `../../core/dist/index.js` from this file. */
  localCoreCli?: string;
  exists?: (file: string) => boolean;
  /** Returns the resolved `syncrona/package.json` path, or throws when it is not installed. */
  resolvePackageJson?: (projectDir: string) => string;
  readJson?: (file: string) => { version?: unknown; bin?: unknown };
  serverVersion?: string;
};

const defaultResolvePackageJson = (projectDir: string): string =>
  require.resolve(`${PRIMARY_SYNCRO_CLI}/package.json`, { paths: [projectDir, __dirname] });

const defaultReadJson = (file: string): { version?: unknown; bin?: unknown } =>
  JSON.parse(readFileSync(file, "utf8")) as { version?: unknown; bin?: unknown };

const majorMinor = (version: string): string | null => {
  const match = /^(\d+)\.(\d+)\./.exec(version);
  return match ? `${match[1]}.${match[2]}` : null;
};

/**
 * Pick the CLI binary the MCP server runs. In order:
 * 1. the monorepo sibling build (development checkout);
 * 2. the `syncrona` package installed for the project (or beside this server),
 *    run as `node <bin>` after a version check — the server and the CLI move in
 *    one fixed release group, so a different major.minor means the flags this
 *    server passes may not exist and the run fails loudly instead of guessing;
 * 3. `npx --no-install syncrona`, which uses a locally installed CLI or fails —
 *    it never downloads whatever version the registry serves today.
 */
export function resolveSyncroCli(
  projectDir: string = PROJECT_DIR,
  deps: ResolveSyncroCliDeps = {}
): SyncroCliLaunch {
  const exists = deps.exists ?? existsSync;
  const localCoreCli = deps.localCoreCli ?? path.resolve(__dirname, "../../core/dist/index.js");
  if (exists(localCoreCli)) {
    return { command: "node", prefix: [localCoreCli], source: localCoreCli };
  }

  let packageJsonPath: string | null = null;
  try {
    packageJsonPath = (deps.resolvePackageJson ?? defaultResolvePackageJson)(projectDir);
  } catch (_) {
    packageJsonPath = null;
  }

  if (packageJsonPath) {
    const pkg = (deps.readJson ?? defaultReadJson)(packageJsonPath);
    const cliVersion = typeof pkg.version === "string" ? pkg.version : "";
    const serverVersion = deps.serverVersion ?? SERVER_VERSION;
    // resolveServerVersion's "0.0.0-unknown" sentinel means there is nothing to pin to.
    const serverLine = serverVersion.endsWith("-unknown") ? null : majorMinor(serverVersion);
    if (serverLine && majorMinor(cliVersion) !== serverLine) {
      throw new Error(
        `${PRIMARY_SYNCRO_CLI} ${cliVersion || "(unknown version)"} at ${path.dirname(packageJsonPath)} ` +
          `does not match @syncrona/mcp-server ${serverVersion}. Install matching versions ` +
          `(npm i -D ${PRIMARY_SYNCRO_CLI}@${serverVersion}).`
      );
    }
    const bin =
      typeof pkg.bin === "string"
        ? pkg.bin
        : pkg.bin && typeof pkg.bin === "object"
          ? (pkg.bin as Record<string, unknown>)[PRIMARY_SYNCRO_CLI]
          : undefined;
    if (typeof bin === "string" && bin.length > 0) {
      const binPath = path.resolve(path.dirname(packageJsonPath), bin);
      return { command: "node", prefix: [binPath], source: binPath };
    }
  }

  return {
    command: "npx",
    prefix: ["--no-install", PRIMARY_SYNCRO_CLI],
    source: `npx --no-install ${PRIMARY_SYNCRO_CLI}`,
  };
}

export async function runSyncroCliCommand(
  subcommand: string,
  args: string[],
  timeoutMs: number,
  projectDir: string = PROJECT_DIR,
  extraEnv?: Record<string, string>,
  resolve: (projectDir: string) => SyncroCliLaunch = resolveSyncroCli
): Promise<CmdResult> {
  let launch: SyncroCliLaunch;
  try {
    launch = resolve(projectDir);
  } catch (error) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error),
      timedOut: false,
    };
  }
  return runCommand(
    launch.command,
    [...launch.prefix, subcommand, ...args],
    timeoutMs,
    projectDir,
    extraEnv
  );
}
