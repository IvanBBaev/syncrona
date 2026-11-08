import { describe, expect, it, jest } from "@jest/globals";
import type { SN } from "@syncrona/types";
import type { SNClient } from "../snClient.js";
import { logger } from "../Logger.js";
import {
  GUARD_READ_CHUNK,
  GUARD_READ_FIELDS,
  guardKey,
  guardRecords,
  recordPushedBaselines,
} from "../pushGuard.js";
import {
  carryRecordBaselines,
  remoteBaseline,
  withoutRecordBaselines,
} from "../recordBaselines.js";

// ER-07: the pre-push read-back (conflict + scope checks) and the baselines it
// compares against.

const SCOPE = "a".repeat(32);
const OTHER_SCOPE = "b".repeat(32);
const ID_1 = "1".repeat(32);
const ID_2 = "2".repeat(32);
const HOST = "dev1.service-now.com";

type Row = Record<string, unknown>;

const fakeClient = (rows: Row[] | Error, host = HOST) => {
  const tableAPIGet = jest.fn(async (_table: string, query: string) => {
    if (rows instanceof Error) throw rows;
    const ids = query.replace(/^sys_idIN/, "").split(",");
    return { data: { result: rows.filter((row) => ids.includes(String(row.sys_id))) } };
  });
  return { client: { instanceHost: host, tableAPIGet } as unknown as SNClient, tableAPIGet };
};

const manifest = (records: Record<string, Partial<SN.MetaRecord>>, baselineInstance = HOST): SN.AppManifest => ({
  scope: "x_app",
  baselineInstance,
  tables: {
    sys_script_include: {
      records: Object.fromEntries(
        Object.entries(records).map(([name, record]) => [
          name,
          { name, sys_id: "", files: [], ...record } as SN.MetaRecord,
        ])
      ),
    },
  },
});

const target = (sysId: string) => ({ table: "sys_script_include", sysId });
const row = (sysId: string, extra: Row = {}): Row => ({
  sys_id: sysId,
  sys_scope: SCOPE,
  sys_mod_count: "4",
  sys_updated_on: "2026-10-30 10:00:00",
  sys_updated_by: "jane",
  ...extra,
});

// A 403 is outside the retry policy, so the read gives up at once.
const forbidden = () =>
  Object.assign(new Error("Request failed with status code 403"), { isAxiosError: true, response: { status: 403 } });

describe("guardRecords", () => {
  it("passes a record whose sys_mod_count still matches the baseline", async () => {
    const { client, tableAPIGet } = fakeClient([row(ID_1)]);
    const refusals = await guardRecords(client, manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }), [target(ID_1)], SCOPE, {
      force: false,
    });
    expect(refusals.size).toBe(0);
    expect(tableAPIGet).toHaveBeenCalledWith("sys_script_include", `sys_idIN${ID_1}`, GUARD_READ_FIELDS, 1);
  });

  it("refuses a record saved on the instance after the pull, naming who and when", async () => {
    const { client } = fakeClient([row(ID_1, { sys_mod_count: "6" })]);
    const refusals = await guardRecords(
      client,
      manifest({ A: { sys_id: ID_1, sys_mod_count: 4, sys_updated_on: "2026-10-29 09:00:00" } }),
      [target(ID_1)],
      SCOPE,
      { force: false }
    );
    const refusal = refusals.get(guardKey("sys_script_include", ID_1));
    expect(refusal?.kind).toBe("conflict");
    expect(refusal?.message).toContain("by jane");
    expect(refusal?.message).toContain("sys_mod_count 4 → 6");
    expect(refusal?.message).toContain("--force");
  });

  it("lets --force overwrite a conflict", async () => {
    const { client } = fakeClient([row(ID_1, { sys_mod_count: "6" })]);
    const refusals = await guardRecords(client, manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }), [target(ID_1)], SCOPE, {
      force: true,
    });
    expect(refusals.size).toBe(0);
  });

  it("refuses a record in another scope even with --force", async () => {
    const { client } = fakeClient([row(ID_1, { sys_scope: OTHER_SCOPE })]);
    const refusals = await guardRecords(client, manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }), [target(ID_1)], SCOPE, {
      force: true,
    });
    expect(refusals.get(guardKey("sys_script_include", ID_1))?.kind).toBe("scope");
  });

  it("accepts a sys_scope reference object and a table without a sys_scope column", async () => {
    const withRef = fakeClient([row(ID_1, { sys_scope: { value: SCOPE, link: "x" } })]);
    expect(
      (await guardRecords(withRef.client, manifest({}), [target(ID_1)], SCOPE, { force: false })).size
    ).toBe(0);
    const { sys_scope: _scope, ...noScope } = row(ID_2);
    const without = fakeClient([noScope]);
    expect(
      (await guardRecords(without.client, manifest({}), [target(ID_2)], SCOPE, { force: false })).size
    ).toBe(0);
  });

  it("refuses a record the instance did not return", async () => {
    const { client } = fakeClient([]);
    const refusals = await guardRecords(client, manifest({}), [target(ID_1)], SCOPE, { force: false });
    expect(refusals.get(guardKey("sys_script_include", ID_1))?.kind).toBe("missing");
  });

  it("fails closed when the read fails, the sys_id is malformed, or the scope is unknown", async () => {
    const failing = fakeClient(forbidden());
    const readRefusals = await guardRecords(failing.client, manifest({}), [target(ID_1)], SCOPE, { force: false });
    expect(readRefusals.get(guardKey("sys_script_include", ID_1))?.kind).toBe("unreadable");

    const ok = fakeClient([row(ID_1)]);
    const badId = await guardRecords(ok.client, manifest({}), [target("../etc")], SCOPE, { force: false });
    expect(badId.get(guardKey("sys_script_include", "../etc"))?.kind).toBe("unreadable");

    const noScope = await guardRecords(ok.client, manifest({}), [target(ID_1)], new Error("no scope"), {
      force: true,
    });
    expect(noScope.get(guardKey("sys_script_include", ID_1))?.message).toContain("no scope");
    expect(ok.tableAPIGet).not.toHaveBeenCalled();
  });

  it("skips the conflict check for a record without a baseline and for another instance's baselines", async () => {
    const { client } = fakeClient([row(ID_1, { sys_mod_count: "9" }), row(ID_2, { sys_mod_count: "9" })]);
    const legacy = await guardRecords(client, manifest({ A: { sys_id: ID_1 } }), [target(ID_1)], SCOPE, {
      force: false,
    });
    expect(legacy.size).toBe(0);
    const foreign = await guardRecords(
      client,
      manifest({ B: { sys_id: ID_2, sys_mod_count: 1 } }, "prod.service-now.com"),
      [target(ID_2)],
      SCOPE,
      { force: false }
    );
    expect(foreign.size).toBe(0);
  });

  it("ER-54: warns once about the records it cannot check, but not under --force or for another instance", async () => {
    const warn = jest.spyOn(logger, "warn").mockImplementation(() => logger);
    try {
      const { client } = fakeClient([row(ID_1), row(ID_2)]);
      const both = [target(ID_1), target(ID_2)];
      await guardRecords(client, manifest({ A: { sys_id: ID_1 }, B: { sys_id: ID_2, sys_mod_count: 4 } }), both, SCOPE, {
        force: false,
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/^1 record\(s\) have no conflict baseline[\s\S]*syncrona refresh/);
      warn.mockClear();
      await guardRecords(client, manifest({}, ""), both, SCOPE, { force: false });
      expect(String(warn.mock.calls[0][0])).toMatch(/^2 record\(s\)/);
      warn.mockClear();
      await guardRecords(client, manifest({}), both, SCOPE, { force: true });
      expect(warn).not.toHaveBeenCalled();
      await guardRecords(client, manifest({}, "prod.service-now.com"), both, SCOPE, { force: false });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain("were read from prod.service-now.com");
    } finally {
      warn.mockRestore();
    }
  });

  it("reads one table in chunks of GUARD_READ_CHUNK sys_ids", async () => {
    const ids = Array.from({ length: GUARD_READ_CHUNK + 1 }, (_, i) => i.toString(16).padStart(32, "0"));
    const { client, tableAPIGet } = fakeClient(ids.map((id) => row(id)));
    const refusals = await guardRecords(client, manifest({}), ids.map(target), SCOPE, { force: false });
    expect(refusals.size).toBe(0);
    expect(tableAPIGet).toHaveBeenCalledTimes(2);
  });
});

describe("recordPushedBaselines", () => {
  const pushed = (count?: number) =>
    new Map([[guardKey("sys_script_include", ID_1), count === undefined ? {} : { sys_mod_count: count, sys_updated_on: "t" }]]);

  it("records the save the push made as the new baseline", () => {
    const next = recordPushedBaselines(manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }), HOST, pushed(5));
    expect(next?.tables.sys_script_include.records.A).toMatchObject({ sys_mod_count: 5, sys_updated_on: "t" });
    expect(next?.baselineInstance).toBe(HOST);
  });

  it("drops the baseline when the PATCH answer carried none", () => {
    const next = recordPushedBaselines(manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }), HOST, pushed());
    expect(next?.tables.sys_script_include.records.A.sys_mod_count).toBeUndefined();
  });

  it("leaves another instance's baselines alone and does nothing for an empty push", () => {
    const foreign = manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }, "prod.service-now.com");
    expect(recordPushedBaselines(foreign, HOST, pushed(5))).toBeUndefined();
    expect(recordPushedBaselines(foreign, HOST, new Map())).toBeUndefined();
  });
});

describe("record baselines", () => {
  it("reads the baseline columns of a Table API row", () => {
    expect(remoteBaseline({ sys_mod_count: "12", sys_updated_on: "2026-10-30 10:00:00" })).toEqual({
      sys_mod_count: 12,
      sys_updated_on: "2026-10-30 10:00:00",
    });
    expect(remoteBaseline({ sys_mod_count: "" })).toEqual({});
    expect(remoteBaseline(undefined)).toEqual({});
  });

  it("strips every record's baseline", () => {
    const table = manifest({ A: { sys_id: ID_1, sys_mod_count: 4, sys_updated_on: "t" } }).tables.sys_script_include;
    expect(withoutRecordBaselines(table).records.A).toEqual({ name: "A", sys_id: ID_1, files: [] });
  });

  it("keeps a tracked record's old baseline on refresh and takes a new record's fresh one", () => {
    const previous = manifest({ A: { sys_id: ID_1, sys_mod_count: 4, sys_updated_on: "old" } });
    const next = manifest({
      A: { sys_id: ID_1, sys_mod_count: 7, sys_updated_on: "new" },
      B: { sys_id: ID_2, sys_mod_count: 2 },
    });
    const carried = carryRecordBaselines(previous, next);
    expect(carried.tables.sys_script_include.records.A).toMatchObject({ sys_mod_count: 4, sys_updated_on: "old" });
    expect(carried.tables.sys_script_include.records.B.sys_mod_count).toBe(2);
  });

  it("ER-54: seeds a tracked record that had no baseline, and reports how many", () => {
    const next = manifest({ A: { sys_id: ID_1, sys_mod_count: 7 }, B: { sys_id: ID_2 } });
    const onSeeded = jest.fn();
    const same = carryRecordBaselines(manifest({ A: { sys_id: ID_1 }, B: { sys_id: ID_2 } }), next, onSeeded);
    expect(same.tables.sys_script_include.records.A.sys_mod_count).toBe(7);
    expect(onSeeded).toHaveBeenCalledWith(1);
    const legacy = carryRecordBaselines(manifest({ A: { sys_id: ID_1 } }, ""), next);
    expect(legacy.tables.sys_script_include.records.A.sys_mod_count).toBe(7);
    const quiet = jest.fn();
    carryRecordBaselines(manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }), next, quiet);
    expect(quiet).not.toHaveBeenCalled();
  });

  it("gives a tracked record no baseline when it came from another instance, or the refresh names none", () => {
    const next = manifest({ A: { sys_id: ID_1, sys_mod_count: 7 } });
    const foreign = carryRecordBaselines(
      manifest({ A: { sys_id: ID_1, sys_mod_count: 4 } }, "prod.service-now.com"),
      next
    );
    expect(foreign.tables.sys_script_include.records.A.sys_mod_count).toBeUndefined();
    const foreignLegacy = carryRecordBaselines(manifest({ A: { sys_id: ID_1 } }, "prod.service-now.com"), next);
    expect(foreignLegacy.tables.sys_script_include.records.A.sys_mod_count).toBeUndefined();
    const unnamed = carryRecordBaselines(
      manifest({ A: { sys_id: ID_1 } }, ""),
      manifest({ A: { sys_id: ID_1, sys_mod_count: 7 } }, "")
    );
    expect(unnamed.tables.sys_script_include.records.A.sys_mod_count).toBeUndefined();
  });
});
