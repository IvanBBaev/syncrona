// SPDX-License-Identifier: GPL-3.0-or-later
import { classifyOperations, pushOperations } from "../pushReport.js";

it("reports only identifiers, methods and outcomes, including unavailable hierarchy evidence", async () => {
  const targets = ["a", "b", "c", "d", "a"].map((table, i) => ({ table, sysId: String(i), skipped: i === 2 }));
  const rows = pushOperations("DELETE", targets, [{ success: true, message: "private" }]);
  const calls: string[] = [];
  const result = await classifyOperations(rows, async table => {
    calls.push(table);
    if (table === "d") throw new Error("offline");
    if (table === "c") return undefined;
    return table === "a";
  });
  expect(calls).toEqual(["a", "b", "c", "d"]);
  expect(result.map(r => r.classification)).toEqual(["metadata", "data", "unknown", "unknown", "metadata"]);
  expect(result.map(r => r.outcome)).toEqual(["accepted", "failed", "skipped", "failed", "failed"]);
  expect(JSON.stringify(result)).not.toContain("private");
});
