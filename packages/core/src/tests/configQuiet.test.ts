// SPDX-License-Identifier: GPL-3.0-or-later
import { jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

export {};

const mockLoggerWarn = jest.fn();
const mockLoggerInfo = jest.fn();

jest.unstable_mockModule("../Logger.js", () => ({
  logger: {
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
    info: (...args: unknown[]) => mockLoggerInfo(...args),
    error: jest.fn(),
    debug: jest.fn(),
    isRoutedToStderr: () => false,
  },
}));

// ER-12: `--help` / `--version` load the config quietly, so a directory without
// sync.config.js prints no "using the default configuration" notice.
describe("loadConfigs quiet option (ER-12)", () => {
  const originalCwd = process.cwd();

  afterEach(() => {
    process.chdir(originalCwd);
    jest.resetModules();
    jest.clearAllMocks();
  });

  async function loadIn(dir: string, options?: { quiet?: boolean }) {
    process.chdir(dir);
    const cfg = await import("../config.js");
    const store = cfg.createConfigStore();
    await store.loadConfigs(options);
    return store;
  }

  function noticeLogged(): boolean {
    return mockLoggerWarn.mock.calls.some((c) => String(c[0]).includes("No sync.config.js found"));
  }

  it("prints the missing-config notice by default", async () => {
    await loadIn(fs.mkdtempSync(path.join(os.tmpdir(), "syncrona-quiet-")));
    expect(noticeLogged()).toBe(true);
  });

  it("suppresses the missing-config notice when quiet", async () => {
    await loadIn(fs.mkdtempSync(path.join(os.tmpdir(), "syncrona-quiet-")), { quiet: true });
    expect(noticeLogged()).toBe(false);
  });

  it("suppresses the flat-layout notice when quiet", async () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "syncrona-quiet-flat-"));
    fs.writeFileSync(path.join(project, "sync.config.js"), "module.exports = { flat: true };\n");
    await loadIn(project, { quiet: true });
    expect(mockLoggerInfo.mock.calls.some((c) => String(c[0]).includes("flat"))).toBe(false);
    await loadIn(project);
    expect(mockLoggerInfo.mock.calls.some((c) => String(c[0]).includes("flat"))).toBe(true);
  });
});
