// SPDX-License-Identifier: GPL-3.0-or-later
// ER-54 (R-03): every watcher batch passes the dev push gate before it is pushed.
import { jest } from "@jest/globals";
import { Sync } from "@syncrona/types";
import type { DevGateDecision } from "../devPushGate.js";

const mockLogFilePush = jest.fn();
const mockGroupAppFiles = jest.fn();
const mockPushFiles = jest.fn();
const mockGetFileContextFromPath = jest.fn();
const mockLoggerError = jest.fn();
const mockLoggerWarn = jest.fn();
const mockLoggerInfo = jest.fn();
const mockWatch = jest.fn();
const mockEnter = jest.fn(async (): Promise<DevGateDecision> => ({ kind: "go" }));
const mockLeave = jest.fn(async () => undefined);
const gate = { enter: () => mockEnter(), leave: () => mockLeave() };

type WatchHandler = (payload: string | Error) => void;
let handlers: Record<string, WatchHandler | undefined> = {};

jest.unstable_mockModule("./../logMessages.js", () => ({
  logFilePush: (...args: unknown[]) => mockLogFilePush(...args),
}));
jest.unstable_mockModule("./../appUtils.js", () => ({
  groupAppFiles: (...args: unknown[]) => mockGroupAppFiles(...args),
  pushFiles: (...args: unknown[]) => mockPushFiles(...args),
}));
jest.unstable_mockModule("./../FileUtils.js", () => ({
  getFileContextFromPath: (...args: unknown[]) => mockGetFileContextFromPath(...args),
}));
jest.unstable_mockModule("./../Logger.js", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
    info: (...args: unknown[]) => mockLoggerInfo(...args),
  },
}));
jest.unstable_mockModule("chokidar", () => ({
  __esModule: true,
  watch: (...args: unknown[]) => mockWatch(...args),
}));

const file: Sync.FileContext = {
  filePath: "/tmp/rec1.script.js",
  name: "/tmp/rec1.script.js",
  tableName: "sys_script",
  targetField: "script",
  ext: ".js",
  sys_id: "rec_1",
  scope: "x_acme_test",
};

// The gate is async, so a drain needs several microtask turns after the debounce.
const flush = async (ms = 350): Promise<void> => {
  jest.advanceTimersByTime(ms);
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("Watcher push gate (ER-54)", () => {
  let Watcher: typeof import("../Watcher.js");

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    handlers = {};
    const instance: { on: jest.Mock; close: jest.Mock } = { on: jest.fn(), close: jest.fn() };
    instance.on.mockImplementation((event: string, cb: WatchHandler) => {
      handlers[event] = cb;
      return instance;
    });
    mockWatch.mockReturnValue(instance);
    mockGetFileContextFromPath.mockReturnValue(file);
    mockGroupAppFiles.mockReturnValue([{ table: "sys_script", sysId: "rec_1", fields: {} }]);
    mockPushFiles.mockResolvedValue([{ success: true, message: "ok" }]);
    mockEnter.mockResolvedValue({ kind: "go" });
    Watcher = await import("../Watcher.js");
    Watcher.startWatching("/tmp", { gate });
  });

  afterEach(() => {
    Watcher.stopWatching();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("pushes a batch the gate lets through and releases the lock afterwards", async () => {
    handlers["change"]!(file.filePath);
    await flush();
    expect(mockEnter).toHaveBeenCalledTimes(1);
    expect(mockPushFiles).toHaveBeenCalledTimes(1);
    expect(mockLeave).toHaveBeenCalledTimes(1);
    expect(mockEnter.mock.invocationCallOrder[0]).toBeLessThan(
      mockPushFiles.mock.invocationCallOrder[0]!
    );
    expect(mockPushFiles.mock.invocationCallOrder[0]).toBeLessThan(
      mockLeave.mock.invocationCallOrder[0]!
    );
  });

  it("postpones a batch while another run holds the lock, then pushes it", async () => {
    mockEnter.mockResolvedValueOnce({ kind: "retry", reason: "push is running (pid 42)." });
    handlers["change"]!(file.filePath);
    await flush();
    expect(mockPushFiles).not.toHaveBeenCalled();
    expect(mockLeave).not.toHaveBeenCalled();
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      "Push of 1 file(s) postponed: push is running (pid 42)."
    );
    await flush(500);
    expect(mockEnter).toHaveBeenCalledTimes(2);
    expect(mockPushFiles).toHaveBeenCalledTimes(1);
    expect(mockLeave).toHaveBeenCalledTimes(1);
  });

  it("drops a batch the update-set check refuses and does not retry it", async () => {
    mockEnter.mockResolvedValueOnce({ kind: "refuse", reason: "the Default update set is selected." });
    handlers["change"]!(file.filePath);
    await flush();
    expect(mockPushFiles).not.toHaveBeenCalled();
    expect(mockLeave).not.toHaveBeenCalled();
    expect(mockLoggerError).toHaveBeenCalledWith(
      "Push refused: the Default update set is selected. 1 file(s) not pushed; " +
        "save them again once the update set is fixed."
    );
    await flush(30_000);
    expect(mockEnter).toHaveBeenCalledTimes(1);
  });

  it("releases the lock when the push throws and retries the batch", async () => {
    mockPushFiles.mockRejectedValueOnce(new Error("socket hang up"));
    handlers["change"]!(file.filePath);
    await flush();
    expect(mockLeave).toHaveBeenCalledTimes(1);
    expect(mockLoggerError).toHaveBeenCalledWith("socket hang up");
    await flush(500);
    expect(mockPushFiles).toHaveBeenCalledTimes(2);
    expect(mockLeave).toHaveBeenCalledTimes(2);
  });

  it("retries a batch when the gate check itself throws", async () => {
    mockEnter.mockRejectedValueOnce(new Error("update set lookup failed"));
    handlers["change"]!(file.filePath);
    await flush();
    expect(mockPushFiles).not.toHaveBeenCalled();
    expect(mockLeave).not.toHaveBeenCalled();
    expect(mockLoggerError).toHaveBeenCalledWith("update set lookup failed");
    await flush(500);
    expect(mockPushFiles).toHaveBeenCalledTimes(1);
  });

  it("releases a lock granted after the watcher stopped and pushes nothing", async () => {
    let grant: (d: DevGateDecision) => void = () => undefined;
    mockEnter.mockImplementationOnce(() => new Promise<DevGateDecision>((r) => (grant = r)));
    handlers["change"]!(file.filePath);
    await flush();
    Watcher.stopWatching();
    grant({ kind: "go" });
    await flush(0);
    expect(mockLeave).toHaveBeenCalledTimes(1);
    expect(mockPushFiles).not.toHaveBeenCalled();
  });
});
