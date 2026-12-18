// SPDX-License-Identifier: GPL-3.0-or-later
import { jest } from "@jest/globals";
import { loginFailureHint } from "../errorTaxonomy.js";

const resolve = jest.fn<() => Record<string, string>>();
const warning = jest.fn<() => Promise<string | null>>();
const error = jest.fn();
const warn = jest.fn();
const handler = jest.fn();
jest.unstable_mockModule("../snClient.js", () => ({ resolveCredentials: resolve }));
jest.unstable_mockModule("../Logger.js", () => ({ logger: { error, warn } }));
jest.unstable_mockModule("../commandHelpers.js", () => ({
  resolveInstanceProfile: () => "project",
  getActiveStoreDecryptWarning: warning,
}));
const { runRemoteCommand } = await import("../remotePreflight.js");

describe("remote CLI preflight", () => {
  const priorExit = process.exitCode;
  const tty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
  beforeEach(() => {
    jest.clearAllMocks();
    process.exitCode = 0;
    Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: false });
    resolve.mockReturnValue({ instance: "test.invalid", authMethod: "api-key", apiKey: "fixture" });
    warning.mockResolvedValue(null);
  });
  afterEach(() => {
    process.exitCode = priorExit;
    if (tty) Object.defineProperty(process.stdin, "isTTY", tty);
    else Reflect.deleteProperty(process.stdin, "isTTY");
  });

  it.each(["dev", "refresh", "download", "push", "deploy"] as const)(
    "%s checks login before confirmation and scope reads", async (command) => {
      resolve.mockReturnValue({});
      await runRemoteCommand(command, {}, handler);
      expect(resolve).toHaveBeenCalledWith("project");
      expect(error).toHaveBeenCalledWith(expect.stringContaining("syncrona login"));
      expect(error).toHaveBeenCalledTimes(1);
      expect(handler).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    }
  );

  it("preserves the recovery hint for a broken active store", async () => {
    resolve.mockReturnValue({});
    warning.mockResolvedValue("Stored credentials failed to decrypt");
    await runRemoteCommand("push", { ci: true }, handler);
    expect(warn).toHaveBeenCalledWith("Stored credentials failed to decrypt");
  });

  it.each(["download", "push", "deploy"] as const)("%s refuses a prompt without a terminal", async (command) => {
    await runRemoteCommand(command, {}, handler);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("--ci"));
    expect(handler).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  it("keeps download preview local and permits unattended reads and explicit CI runs", async () => {
    await runRemoteCommand("download", { dryRun: true }, handler);
    expect(resolve).not.toHaveBeenCalled();
    await runRemoteCommand("refresh", {}, handler);
    await runRemoteCommand("deploy", { dryRun: true }, handler);
    await runRemoteCommand("push", { ci: true }, handler);
    Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: true });
    await runRemoteCommand("download", {}, handler);
    expect(handler).toHaveBeenCalledTimes(5);
    expect(error).not.toHaveBeenCalled();
  });
});

it.each([
  [{ response: { status: 401 } }, "401"],
  [{ response: { status: 403 } }, "403"],
  [{ cause: { code: "ENOTFOUND" } }, "DNS"],
  [{ code: "EAI_AGAIN" }, "DNS"],
  [{ code: "ETIMEDOUT" }, "timed out"],
  [{ code: "ECONNABORTED" }, "timed out"],
  [{ response: { status: 408 } }, "timed out"],
  [{ code: "CERT_HAS_EXPIRED" }, "TLS"],
  [new Error("certificate error"), "TLS"],
  [new Error("private diagnostic detail"), "instance URL"],
] as const)("gives a safe login hint for %j", (failure, hint) => {
  expect(loginFailureHint(failure)).toContain(hint);
  expect(loginFailureHint(failure)).not.toContain("private diagnostic detail");
});
