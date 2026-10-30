// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-08: the update set a push captures into. The pure decision
// (updateSetRefusal) and the instance reads behind it (scopeManagement's
// checkPushUpdateSet, readPushUpdateSet and the scoped createAndAssignUpdateSet)
// against a client whose Table API answers from an in-memory preference map.
import { jest } from "@jest/globals";
import {
  CurrentUpdateSet,
  describeUpdateSet,
  scopeUpdateSetPreference,
  updateSetRefusal,
} from "../updateSetGuard.js";

const APP = "app-1";
const OPEN: CurrentUpdateSet = {
  sysId: "us-open",
  name: "STRY1 fix",
  state: "in progress",
  isDefault: false,
  application: APP,
};

describe("updateSetRefusal", () => {
  it("allows an open, non-default set of the application", () => {
    expect(updateSetRefusal(OPEN, APP, false)).toBeUndefined();
  });

  it("refuses no selected set unless the Default set is allowed", () => {
    expect(updateSetRefusal(undefined, APP, false)).toMatch(/no update set is selected.*--allow-default-update-set/);
    expect(updateSetRefusal(undefined, APP, true)).toBeUndefined();
  });

  it("refuses the Default set unless allowed", () => {
    const set = { ...OPEN, isDefault: true, name: "Default" };
    expect(updateSetRefusal(set, APP, false)).toMatch(/"Default" \(us-open\) is the application's Default set/);
    expect(updateSetRefusal(set, APP, true)).toBeUndefined();
  });

  it("always refuses a set of another application", () => {
    const set = { ...OPEN, application: "app-2" };
    expect(updateSetRefusal(set, APP, true)).toMatch(/belongs to application app-2, not to this one \(app-1\)/);
    expect(updateSetRefusal({ ...set, application: "" }, APP, true)).toMatch(/application unknown/);
  });

  it("always refuses a set that is not in progress", () => {
    expect(updateSetRefusal({ ...OPEN, state: "complete" }, APP, true)).toMatch(/is "complete", not in progress/);
    expect(updateSetRefusal({ ...OPEN, state: "" }, APP, true)).toMatch(/is "unknown"/);
  });

  it("names the set, or the Default set when none is selected", () => {
    expect(describeUpdateSet(OPEN)).toBe('"STRY1 fix" (us-open)');
    expect(describeUpdateSet(undefined)).toBe("the application's Default update set");
    expect(scopeUpdateSetPreference(APP)).toBe("updateSetForScopeapp-1");
  });
});

// --- instance reads -----------------------------------------------------------

type Resp = Promise<{ data: { result: unknown } }>;
const ok = (result: unknown) => Promise.resolve({ data: { result } });

// user preference name -> value, and update set sys_id -> row
const prefs = new Map<string, string>();
const sets = new Map<string, Record<string, string>>();
const setRow = (set: CurrentUpdateSet) => ({
  sys_id: set.sysId,
  name: set.name,
  state: set.state,
  is_default: String(set.isDefault),
  application: set.application,
});

const prefOps = (name: string) => ({
  find: jest.fn(() => ok(prefs.has(name) ? [{ sys_id: `pref-${name}` }] : [])),
  overwrite: jest.fn(async (value: string, _preferenceSysId?: string) => {
    prefs.set(name, value);
  }),
  insert: jest.fn(async (value: string, _userSysId?: string) => {
    prefs.set(name, value);
  }),
});
const prefOpsByName = new Map<string, ReturnType<typeof prefOps>>();
const opsFor = (name: string) => {
  if (!prefOpsByName.has(name)) prefOpsByName.set(name, prefOps(name));
  return prefOpsByName.get(name) as ReturnType<typeof prefOps>;
};

const mockClient = {
  getUserSysId: jest.fn(() => ok([{ sys_id: "user-1" }])),
  getScopeId: jest.fn(() => ok([{ sys_id: APP }])),
  createUpdateSet: jest.fn((name: string, application?: string) => {
    sets.set("us-new", setRow({ sysId: "us-new", name, state: "in progress", isDefault: false, application: application ?? "" }));
    return ok({ sys_id: "us-new" });
  }),
  getCurrentUpdateSetUserPref: (user: string) => opsFor("sys_update_set").find(user),
  updateCurrentUpdateSetUserPref: (value: string, pref: string) => opsFor("sys_update_set").overwrite(value, pref),
  createCurrentUpdateSetUserPref: (value: string, user: string) => opsFor("sys_update_set").insert(value, user),
  userPreference: (name: string) => opsFor(name),
  tableAPIGet: jest.fn((table: string, query: string) => {
    if (table === "sys_user_preference") {
      expect(query).toContain("user=user-1^nameIN");
      return ok([...prefs.entries()].map(([name, value]) => ({ name, value })));
    }
    const id = query.replace(/^sys_id=/, "");
    return ok(sets.has(id) ? [sets.get(id)] : []);
  }),
};

const mockGetManifest = jest.fn();
jest.unstable_mockModule("../snClient.js", () => ({
  defaultClient: () => mockClient,
  retryOnErr: (task: () => unknown) => task(),
  processPushResponse: jest.fn(),
  getErrorResponseStatus: () => undefined,
  isRetryableRequestError: () => false,
  SNClient: class {},
  resolveCredentials: jest.fn(),
  unwrapSNResponse: async (p: Resp) => (await p).data.result,
  unwrapTableAPIFirstItem: async (p: Resp, key: string) =>
    ((await p).data.result as Record<string, unknown>[])[0]?.[key],
  unwrapTableAPIFirstItemOrEmpty: async (p: Resp, key: string) =>
    ((await p).data.result as Record<string, unknown>[])[0]?.[key] ?? "",
}));
jest.unstable_mockModule("../config.js", () => ({
  getManifest: (...a: unknown[]) => mockGetManifest(...a),
  getConfig: () => ({}),
  updateManifest: jest.fn(),
}));

let Scope: typeof import("../scopeManagement.js");
beforeAll(async () => {
  Scope = await import("../scopeManagement.js");
});

beforeEach(() => {
  prefs.clear();
  sets.clear();
  prefOpsByName.clear();
  mockGetManifest.mockReturnValue({ scope: "x_demo", scopeId: APP, tables: {} });
});

describe("checkPushUpdateSet", () => {
  it("reads the per-application preference first", async () => {
    sets.set("us-open", setRow(OPEN));
    sets.set("us-ui", setRow({ ...OPEN, sysId: "us-ui", application: "app-2" }));
    prefs.set("sys_update_set", "us-ui");
    prefs.set(scopeUpdateSetPreference(APP), "us-open");

    const check = await Scope.checkPushUpdateSet({ allowDefault: false, persistScopeId: false });

    expect(check).toEqual({ scopeSysId: APP, set: OPEN });
  });

  it("falls back to the UI's current set when the application has none", async () => {
    sets.set("us-ui", setRow({ ...OPEN, sysId: "us-ui", application: "app-2" }));
    prefs.set("sys_update_set", "us-ui");

    const check = await Scope.checkPushUpdateSet({ allowDefault: true, persistScopeId: false });

    expect(check.set?.sysId).toBe("us-ui");
    expect(check.refusal).toMatch(/belongs to application app-2/);
  });

  it("treats no preference, or one naming a deleted set, as the Default set", async () => {
    await expect(Scope.readPushUpdateSet(APP)).resolves.toBeUndefined();
    prefs.set(scopeUpdateSetPreference(APP), "us-gone");
    const check = await Scope.checkPushUpdateSet({ allowDefault: false, persistScopeId: false });
    expect(check.set).toBeUndefined();
    expect(check.refusal).toMatch(/no update set is selected/);
  });

  it("fails when the session user cannot be resolved", async () => {
    mockClient.getUserSysId.mockReturnValueOnce(ok([]));
    await expect(Scope.readPushUpdateSet(APP)).rejects.toThrow(/session user/);
    mockClient.getUserSysId.mockReturnValueOnce(ok({}));
    await expect(Scope.readPushUpdateSet(APP)).rejects.toThrow(/session user/);
  });

  it("treats a non-list answer as no preference or no set", async () => {
    mockClient.tableAPIGet.mockReturnValueOnce(ok({}));
    await expect(Scope.readPushUpdateSet(APP)).resolves.toBeUndefined();
    prefs.set(scopeUpdateSetPreference(APP), "us-open");
    mockClient.tableAPIGet
      .mockReturnValueOnce(ok([{ name: scopeUpdateSetPreference(APP), value: "us-open" }]))
      .mockReturnValueOnce(ok({}));
    await expect(Scope.readPushUpdateSet(APP)).resolves.toBeUndefined();
  });

  it("keeps the preference's sys_id when the set row omits it", async () => {
    const { sys_id: _omitted, ...row } = setRow(OPEN);
    sets.set("us-open", row);
    prefs.set(scopeUpdateSetPreference(APP), "us-open");
    await expect(Scope.readPushUpdateSet(APP)).resolves.toEqual(OPEN);
  });
});

describe("createAndAssignUpdateSet (scoped)", () => {
  it("creates the set in the application and selects it for both preferences", async () => {
    prefs.set("sys_update_set", "us-old");

    const created = await Scope.createAndAssignUpdateSet("STRY1 fix", { scoped: true });

    expect(created).toEqual({ name: "STRY1 fix", id: "us-new" });
    expect(mockClient.createUpdateSet).toHaveBeenCalledWith("STRY1 fix", APP);
    expect(opsFor("sys_update_set").overwrite).toHaveBeenCalledWith("us-new", "pref-sys_update_set");
    expect(opsFor(scopeUpdateSetPreference(APP)).insert).toHaveBeenCalledWith("us-new", "user-1");
    expect(prefs.get(scopeUpdateSetPreference(APP))).toBe("us-new");
  });

  it("throws when another session selected a different set in the meantime", async () => {
    const ops = opsFor(scopeUpdateSetPreference(APP));
    ops.insert.mockImplementationOnce(async () => {
      prefs.set(scopeUpdateSetPreference(APP), "us-race");
    });
    sets.set("us-race", setRow({ ...OPEN, sysId: "us-race", name: "Theirs" }));

    await expect(Scope.createAndAssignUpdateSet("Mine", { scoped: true })).rejects.toThrow(
      /current update set is now "Theirs" \(us-race\); another session changed it/
    );
  });

  it("keeps the unscoped behaviour without the option", async () => {
    await Scope.createAndAssignUpdateSet("Plain");
    expect(mockClient.createUpdateSet).toHaveBeenLastCalledWith("Plain", undefined);
    expect(prefOpsByName.has(scopeUpdateSetPreference(APP))).toBe(false);
  });
});
