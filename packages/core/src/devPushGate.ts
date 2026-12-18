// SPDX-License-Identifier: GPL-3.0-or-later
// ER-54 (R-03, CORE-03): what `dev` checks before each batch it pushes.
//
// `push` takes the collaboration lock and refuses an update set that would
// capture its writes in the wrong place. `dev` pushed every save without
// either check, so a watcher could overwrite a concurrent `push` mid-run or
// capture its edits into the Default set (or another application's set)
// without a word. The gate gives every drain the same two checks.
import * as AppUtils from "./appUtils.js";
import { acquireCollaborationLock, releaseCollaborationLock } from "./pushCommand.js";

/**
 * What a drain may do with its batch:
 * - `go`: push it; `leave()` must run once the push is over.
 * - `retry`: another run holds the lock; requeue the batch and try later.
 * - `refuse`: the update set does not allow the push; drop the batch (the next
 *   save queues it again) and say why. No lock is held after `retry` or `refuse`.
 */
export type DevGateDecision =
  | { kind: "go" }
  | { kind: "retry"; reason: string }
  | { kind: "refuse"; reason: string };

export interface DevPushGate {
  /** Take the lock and check the update set. A thrown error holds no lock. */
  enter(): Promise<DevGateDecision>;
  /** Release the lock `enter()` took for a `go`. */
  leave(): Promise<void>;
}

export const createWriteGate = (command: "dev" | "deploy", options: {
  allowDefaultUpdateSet: boolean;
  instanceProfile?: string;
}): DevPushGate => ({
  async enter() {
    const lock = await acquireCollaborationLock(command, options.instanceProfile);
    if (!lock.acquired) {
      return { kind: "retry", reason: lock.reason || "another run holds the collaboration lock." };
    }
    try {
      const check = await AppUtils.checkPushUpdateSet({
        allowDefault: options.allowDefaultUpdateSet,
        persistScopeId: true,
      });
      if (check.refusal) {
        await releaseCollaborationLock();
        const reason = command === "deploy"
          ? "Select an in-progress, non-Default update set for this application in ServiceNow before deploying."
          : check.refusal;
        return { kind: "refuse", reason };
      }
      return { kind: "go" };
    } catch (e) {
      await releaseCollaborationLock();
      throw e;
    }
  },
  leave: () => releaseCollaborationLock(),
});

export const createDevPushGate = (options: Parameters<typeof createWriteGate>[1]): DevPushGate =>
  createWriteGate("dev", options);
