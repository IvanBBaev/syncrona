// SPDX-License-Identifier: GPL-3.0-or-later
import type { Sync } from "@syncrona/types";

export type Operation = {
  method: "POST" | "PATCH" | "DELETE";
  table: string;
  sysId: string;
  outcome: "accepted" | "failed" | "skipped";
};

export function pushOperations(
  method: "PATCH" | "DELETE",
  targets: { table: string; sysId: string; skipped?: boolean }[],
  results: Sync.PushResult[]
): Operation[] {
  return targets.map(({ table, sysId, skipped }, i) => ({
    table, sysId, method,
    outcome: skipped ? "skipped" : results[i]?.success ? "accepted" : "failed",
  }));
}

export async function classifyOperations(
  operations: Operation[],
  lookup: (table: string) => Promise<boolean | undefined>
) {
  const capture = new Map<string, string>();
  for (const table of new Set(operations.map((item) => item.table))) {
    try {
      const tracked = await lookup(table);
      capture.set(table, tracked === undefined ? "unknown" : tracked ? "metadata" : "data");
    } catch {
      capture.set(table, "unknown");
    }
  }
  return operations.map((item) => ({ ...item, classification: capture.get(item.table) }));
}
