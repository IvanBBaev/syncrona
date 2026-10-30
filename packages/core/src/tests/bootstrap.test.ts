// SPDX-License-Identifier: GPL-3.0-or-later
import { jest } from "@jest/globals";
export {};

// init() runs under jest (JEST_WORKER_ID set), so it returns right after
// loading config + dotenv, before the network/notifier/commander steps. That
// lets us cover the two reachable branches: a broken config (hard error ->
// exitCode 1) and a clean load (resolves, early return).

// ESM namespace objects are frozen, so the previous jest.spyOn(ConfigManager,
// "loadConfigs") throws "Cannot assign to read only property". Mock the module
// with jest.fn()s instead and drive them directly (graph-complete fills in any
// other names the config graph hard-links).
const mockLoadConfigs = jest.fn();
const mockGetEnvPath = jest.fn();
const mockDotenvConfig = jest.fn();
const mockRouteAllToStderr = jest.fn();

jest.unstable_mockModule("../config.js", () => ({
  loadConfigs: (...args: unknown[]) => mockLoadConfigs(...args),
  getEnvPath: (...args: unknown[]) => mockGetEnvPath(...args),
}));

// bootstrap calls logger.routeAllToStderr() up front for protocol-channel
// commands (mcp/completion). Mock the logger so that decision is observable
// without touching the real winston transports.
jest.unstable_mockModule("../Logger.js", () => ({
  logger: {
    routeAllToStderr: (...args: unknown[]) => mockRouteAllToStderr(...args),
  },
}));

// bootstrap imports the dotenv default export; the mock captures the exact
// option object so the quiet flag (stdout purity) can be pinned below.
jest.unstable_mockModule("dotenv", () => ({
  default: { config: (...args: unknown[]) => mockDotenvConfig(...args) },
}));

jest.unstable_mockModule("../snClient.js", () => ({
  setActiveInstanceProfile: jest.fn(),
  defaultClient: jest.fn(),
  resolveCredentials: jest.fn(),
  unwrapSNResponse: jest.fn(),
  describeCredentialSource: jest.fn(),
  diagnoseCredentials: jest.fn(),
  clearStoredCredentialsCache: jest.fn(),
  getErrorResponseStatus: jest.fn(),
  isRetryableRequestError: jest.fn(),
  processPushResponse: jest.fn(),
  retryOnErr: jest.fn(),
  SNClient: jest.fn(),
  unwrapTableAPIFirstItem: jest.fn(),
  unwrapTableAPIFirstItemOrEmpty: jest.fn(),
  snClient: jest.fn(),
  preloadProjectCredentials: jest.fn(),
}));

jest.unstable_mockModule("../updateNotifier.js", () => ({
  runUpdateNotifier: jest.fn(),
}));

// The SUT is imported dynamically AFTER the module mocks are registered:
// jest.unstable_mockModule does not hoist, so a static import would bind the
// real dependencies before the mocks take effect.
let init: typeof import("../bootstrap.js").init;

describe("bootstrap init", () => {
  const prevExit = process.exitCode;
  const realArgv = process.argv;

  beforeEach(async () => {
    jest.clearAllMocks();
    ({ init } = await import("../bootstrap.js"));
    mockGetEnvPath.mockReturnValue("/tmp/does-not-exist.env");
    // init() reads process.argv to decide stdout routing. Under Jest that argv
    // belongs to the RUNNER (empty in a worker, jest's own CLI args in an
    // in-band run), so without pinning it these tests would exercise whichever
    // arm of stdoutIsProtocolChannel the runner happened to hand them. Pin a
    // plain command: this describe is about config/dotenv, not routing.
    process.argv = ["node", "syncrona", "status"];
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.exitCode = prevExit;
    process.argv = realArgv;
  });

  it("logs the message and sets exitCode=1 when config loading fails", async () => {
    mockLoadConfigs.mockRejectedValue(new Error("broken sync.config.js"));
    const errSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    process.exitCode = 0;
    await init();

    expect(errSpy).toHaveBeenCalledWith("broken sync.config.js");
    expect(process.exitCode).toBe(1);
  });

  it("stringifies a non-Error config failure before logging it", async () => {
     
    mockLoadConfigs.mockRejectedValue("plain string failure" as any);
    const errSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    process.exitCode = 0;
    await init();

    expect(errSpy).toHaveBeenCalledWith("plain string failure");
    expect(process.exitCode).toBe(1);
  });

  it("loads config + dotenv and returns early under jest", async () => {
     
    mockLoadConfigs.mockResolvedValue(undefined as any);
    mockGetEnvPath.mockReturnValue("/tmp/does-not-exist.env");

    process.exitCode = 0;
    await expect(init()).resolves.toBeUndefined();
    expect(process.exitCode).toBe(0);
  });

  it("passes quiet:true to dotenv so the v17 tip line never reaches stdout", async () => {
    // Pipeable commands (`syncrona completion bash >> ~/.bashrc`) require a
    // clean stdout; dotenv v17 prints an injection tip there unless quieted.
     
    mockLoadConfigs.mockResolvedValue(undefined as any);
    mockGetEnvPath.mockReturnValue("/tmp/does-not-exist.env");

    await init();

    expect(mockDotenvConfig).toHaveBeenCalledTimes(1);
    expect(mockDotenvConfig).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/tmp/does-not-exist.env", quiet: true })
    );
  });
});

// The parent `syncrona mcp` process inherits its stdout to the spawned MCP
// server as the JSON-RPC transport, and `syncrona completion` pipes a script
// there — so for those commands every bootstrap-phase notice must go to stderr,
// decided from process.argv before loadConfigs() can log.
describe("bootstrap init — protocol-channel stdout routing", () => {
  const realArgv = process.argv;

  beforeEach(async () => {
    jest.clearAllMocks();
    ({ init } = await import("../bootstrap.js"));
     
    mockLoadConfigs.mockResolvedValue(undefined as any);
    mockGetEnvPath.mockReturnValue("/tmp/does-not-exist.env");
  });

  afterEach(() => {
    process.argv = realArgv;
  });

  it("routes all logger output to stderr for the `mcp` command", async () => {
    process.argv = ["node", "syncrona", "mcp"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("routes to stderr for `completion` (the piped script must keep stdout clean)", async () => {
    process.argv = ["node", "syncrona", "completion", "bash"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("finds the command past leading global options (`--log-level debug mcp`)", async () => {
    process.argv = ["node", "syncrona", "--log-level", "debug", "mcp"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("handles the `--flag=value` global-option form before the command", async () => {
    process.argv = ["node", "syncrona", "--log-level=debug", "mcp"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("does NOT route for a normal command whose stdout is human-readable text", async () => {
    process.argv = ["node", "syncrona", "status"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });

  it("does not mistake an option value of `mcp` for the command", async () => {
    process.argv = ["node", "syncrona", "--instance-profile", "mcp", "status"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });

  // The two tests below drive the argv-EXHAUSTED fall-through (the final
  // `return false`), the one path no test used to reach on purpose. It was
  // "covered" only because a Jest worker starts with an empty process.argv,
  // i.e. by the runner rather than by this suite: run the same file in-band and
  // jest's own CLI argv has a positional token, so the loop returns early and
  // the fall-through goes uncovered. Coverage that moves with how the runner was
  // invoked is the same defect class as the process.exitCode flapper.
  it("does not route when no command was given at all (bare `syncrona`)", async () => {
    process.argv = ["node", "syncrona"];
    await init();
    // A bare invocation prints yargs' help, which is human-readable text on
    // stdout. If the fall-through ever returned true, `syncrona | less` and
    // `syncrona > help.txt` would both come back empty.
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });

  // `--json` is the third protocol channel: `jira --json` and `mirror ... --json`
  // promise a pipeable document on stdout, and every logger level below `warn`
  // lands there by default — so a capability notice or a `→ hint` would be
  // interleaved with the document and break `| jq`.
  it("routes to stderr for `jira --json` so the document is the only thing on stdout", async () => {
    process.argv = ["node", "syncrona", "jira", "PROJ-1", "--json"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("routes to stderr for the `--json=true` spelling as well", async () => {
    process.argv = ["node", "syncrona", "mirror", "status", "--json=true"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("does NOT route for `--no-json` / `--json=false`, which ask for text output", async () => {
    process.argv = ["node", "syncrona", "mirror", "report", "--no-json"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
    jest.clearAllMocks();
    process.argv = ["node", "syncrona", "mirror", "report", "--json=false"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });

  // Batch 4 item 2: `query -o json|raw` promises one JSON document on stdout.
  it.each([
    [["query", "incident", "-o", "json"]],
    [["query", "incident", "--output", "raw"]],
    [["query", "incident", "--output=json"]],
    [["query", "incident", "-o=json"]],
    [["query", "incident", "-ojson"]],
    [["--log-level", "debug", "query", "incident", "-q", "active=true", "-o", "json"]],
    [["-o", "json", "query", "incident"]],
    [["--output=raw", "--log-level", "debug", "query", "incident"]],
    // `--o` is the same yargs key as `-o` (the `output` alias).
    [["query", "incident", "--o", "json"]],
    [["query", "incident", "--o=json"]],
    [["--o", "raw", "query", "incident"]],
    // A command option with a value BEFORE the subcommand: yargs lets the
    // unknown-at-top-level `-q` consume `active=true`, then dispatches `query`.
    [["-q", "active=true", "query", "incident", "-o", "json"]],
    [["--limit", "5", "-f", "sys_id", "query", "incident", "--output", "json"]],
    [["--no-count", "-q", "active=true", "query", "incident", "--o=raw"]],
  ])("routes to stderr for machine-mode query %j", async (args) => {
    process.argv = ["node", "syncrona", ...args];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(1);
  });

  it("does NOT route for a text-mode query, or an -o past the `--` separator", async () => {
    process.argv = ["node", "syncrona", "query", "incident", "-q", "active=true"];
    await init();
    process.argv = ["node", "syncrona", "query", "incident", "--", "-o", "json"];
    await init();
    // A leading -o names no protocol command unless that command is `query`.
    process.argv = ["node", "syncrona", "-o", "json", "status"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });

  it("does NOT route when a leading option swallows the `query`/`mcp` token as its value", async () => {
    // yargs' command-finding parse does not know the command-level boolean
    // `--dry-run`, so it takes `query` as its value and dispatches nothing.
    process.argv = ["node", "syncrona", "--dry-run", "query", "incident", "-o", "json"];
    await init();
    process.argv = ["node", "syncrona", "-q", "mcp", "status"];
    await init();
    // Past a leading `--` nothing is a command.
    process.argv = ["node", "syncrona", "--", "mcp"];
    await init();
    // yargs has no unique-prefix matching: `--out` is an unknown argument.
    process.argv = ["node", "syncrona", "query", "incident", "--out", "json"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });

  it("finds the command past valueless `--help` / `--version` and `--flag=value` forms", async () => {
    process.argv = ["node", "syncrona", "--version", "mcp"];
    await init();
    process.argv = ["node", "syncrona", "-q=active=true", "query", "incident", "-o", "json"];
    await init();
    expect(mockRouteAllToStderr).toHaveBeenCalledTimes(2);
  });

  it("does not route when a trailing global option swallows a token named `mcp`", async () => {
    // `mcp` here is the VALUE of --log-level, not a command, and it is also the
    // last token — so the option-skip has to run off the end of argv rather than
    // land on a positional. Getting this wrong would silently redirect the whole
    // session's output to stderr for an argv that names no protocol command.
    process.argv = ["node", "syncrona", "--log-level", "mcp"];
    await init();
    expect(mockRouteAllToStderr).not.toHaveBeenCalled();
  });
});

// ER-12: `--help`, `--version`, a bare invocation and `completion` must not reach
// the credential store or the update check, and must not print project notices.
describe("bootstrap — side-effect-free invocations", () => {
  const realArgv = process.argv;
  let isSideEffectFreeInvocation: typeof import("../bootstrap.js").isSideEffectFreeInvocation;

  beforeEach(async () => {
    jest.clearAllMocks();
    ({ init, isSideEffectFreeInvocation } = await import("../bootstrap.js"));
    mockLoadConfigs.mockResolvedValue(undefined as any);
    mockGetEnvPath.mockReturnValue("/tmp/does-not-exist.env");
  });

  afterEach(() => {
    process.argv = realArgv;
  });

  it.each([
    [[]],
    [["--help"]],
    [["--version"]],
    [["push", "--help"]],
    [["--log-level", "debug", "--help"]],
    [["completion", "zsh"]],
    [["--log-level", "debug", "completion"]],
  ])("treats %j as side-effect free", (argv) => {
    expect(isSideEffectFreeInvocation(argv)).toBe(true);
  });

  it.each([
    [["push"]],
    [["status", "--json"]],
    [["query", "incident", "-q", "active=true"]],
    [["--log-level", "completion"]],
    [["jira", "--", "--help"]],
  ])("treats %j as a real command", (argv) => {
    expect(isSideEffectFreeInvocation(argv)).toBe(false);
  });

  it("loads the config quietly for `--help`", async () => {
    process.argv = ["node", "syncrona", "--help"];
    await init();
    expect(mockLoadConfigs).toHaveBeenCalledWith({ quiet: true });
  });

  it("keeps the config notices for a real command", async () => {
    process.argv = ["node", "syncrona", "status"];
    await init();
    expect(mockLoadConfigs).toHaveBeenCalledWith({ quiet: false });
  });
});
