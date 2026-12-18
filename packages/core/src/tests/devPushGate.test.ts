// SPDX-License-Identifier: GPL-3.0-or-later
import { jest } from "@jest/globals";

const mockAcquire = jest.fn(async (..._a: unknown[]) => ({ acquired: true, reason: "" }));
const mockRelease = jest.fn(async () => undefined);
const mockCheckPushUpdateSet = jest.fn(async (..._a: unknown[]) => ({ refusal: undefined as string | undefined }));

jest.unstable_mockModule("../pushCommand.js", () => ({
  acquireCollaborationLock: (...a: unknown[]) => mockAcquire(...a),
  releaseCollaborationLock: () => mockRelease(),
}));
jest.unstable_mockModule("../appUtils.js", () => ({
  checkPushUpdateSet: (...a: unknown[]) => mockCheckPushUpdateSet(...a),
}));

const { createDevPushGate, createWriteGate } = await import("../devPushGate.js");

describe("createDevPushGate (ER-54)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("takes the lock as `dev`, checks the update set, and keeps the lock for a go", async () => {
    const gate = createDevPushGate({ allowDefaultUpdateSet: true, instanceProfile: "dev" });
    await expect(gate.enter()).resolves.toEqual({ kind: "go" });
    expect(mockAcquire).toHaveBeenCalledWith("dev", "dev");
    expect(mockCheckPushUpdateSet).toHaveBeenCalledWith({ allowDefault: true, persistScopeId: true });
    expect(mockRelease).not.toHaveBeenCalled();
    await gate.leave();
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("uses the deploy lock and suggests only supported recovery steps", async () => {
    mockCheckPushUpdateSet.mockResolvedValueOnce({ refusal: "Pass --update-set" });
    const gate = createWriteGate("deploy", { allowDefaultUpdateSet: false });
    await expect(gate.enter()).resolves.toEqual({ kind: "refuse", reason: expect.stringContaining("non-Default") });
    expect(mockAcquire).toHaveBeenCalledWith("deploy", undefined);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("asks for a retry when the lock is held, without checking the update set", async () => {
    mockAcquire.mockResolvedValueOnce({ acquired: false, reason: "push is running." });
    const gate = createDevPushGate({ allowDefaultUpdateSet: false });
    await expect(gate.enter()).resolves.toEqual({ kind: "retry", reason: "push is running." });
    mockAcquire.mockResolvedValueOnce({ acquired: false, reason: "" });
    await expect(gate.enter()).resolves.toEqual({
      kind: "retry",
      reason: "another run holds the collaboration lock.",
    });
    expect(mockCheckPushUpdateSet).not.toHaveBeenCalled();
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("refuses and releases the lock when the update set is refused", async () => {
    mockCheckPushUpdateSet.mockResolvedValueOnce({ refusal: "Default set selected." });
    const gate = createDevPushGate({ allowDefaultUpdateSet: false });
    await expect(gate.enter()).resolves.toEqual({ kind: "refuse", reason: "Default set selected." });
    expect(mockCheckPushUpdateSet).toHaveBeenCalledWith({ allowDefault: false, persistScopeId: true });
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("releases the lock and rethrows when the update-set check throws", async () => {
    mockCheckPushUpdateSet.mockRejectedValueOnce(new Error("lookup failed"));
    const gate = createDevPushGate({ allowDefaultUpdateSet: false });
    await expect(gate.enter()).rejects.toThrow("lookup failed");
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });
});
