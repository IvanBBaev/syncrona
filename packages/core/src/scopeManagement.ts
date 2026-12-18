// SPDX-License-Identifier: GPL-3.0-or-later
// Session scope and update-set handling. Both are per-user preferences on the
// instance (`apps.current_app`, `sys_update_set`, and `updateSetForScope<app>`
// per application), so switching either one is "point the user's preference
// record at a new target, creating it if absent".
import { assertProjectScope } from "./projectScope.js";
import type { AxiosPromise } from "axios";
import { SN, Sync } from "@syncrona/types";
import * as ConfigManager from "./config.js";
import * as snClient from "./snClient.js";
import { logger } from "./Logger.js";
import { resolveScopeId } from "./pushPipeline.js";
import { escapeQueryValue } from "@syncrona/sn-transport";
import { metaValueText } from "./metaFields.js";
import {
  CurrentUpdateSet,
  UPDATE_SET_PREFERENCE,
  describeUpdateSet,
  scopeUpdateSetPreference,
  updateSetRefusal,
} from "./updateSetGuard.js";

type Client = ReturnType<typeof snClient.defaultClient>;
// Any Table API lookup that answers with rows carrying a sys_id.
type SysIdQuery = AxiosPromise<Sync.SNAPIResponse<Array<{ sys_id: string }>>>;

/** The three Table API operations behind one user preference. */
interface PreferenceRecordOps {
  find(userSysId: string): SysIdQuery;
  update(targetSysId: string, preferenceSysId: string): Promise<unknown>;
  create(targetSysId: string, userSysId: string): Promise<unknown>;
}

const sysIdOf = (query: SysIdQuery): Promise<string> =>
  snClient.unwrapTableAPIFirstItem(query, "sys_id");

const currentUserSysId = (client: Client): Promise<string> => sysIdOf(client.getUserSysId());

// An empty lookup means the user has never had this preference: create the
// record instead of updating it.
async function pointPreferenceAt(
  ops: PreferenceRecordOps,
  targetSysId: string,
  userSysId: string
): Promise<void> {
  const preferenceSysId = await snClient.unwrapTableAPIFirstItemOrEmpty(
    ops.find(userSysId),
    "sys_id"
  );
  if (preferenceSysId === "") {
    await ops.create(targetSysId, userSysId);
    return;
  }
  await ops.update(targetSysId, preferenceSysId);
}

const appPreference = (client: Client): PreferenceRecordOps => ({
  find: (user) => client.getCurrentAppUserPrefSysId(user),
  update: (target, pref) => client.updateCurrentAppUserPref(target, pref),
  create: (target, user) => client.createCurrentAppUserPref(target, user),
});

const updateSetPreference = (client: Client): PreferenceRecordOps => ({
  find: (user) => client.getCurrentUpdateSetUserPref(user),
  update: (target, pref) => client.updateCurrentUpdateSetUserPref(target, pref),
  create: (target, user) => client.createCurrentUpdateSetUserPref(target, user),
});

/**
 * Moves the session to `scopeName` and returns the scope the instance now
 * reports, read back from the same preference so a refused write shows up.
 */
export const swapScope = async (scopeName: string): Promise<SN.ScopeObj> => {
  const client = snClient.defaultClient();
  const appSysId = await sysIdOf(client.getScopeId(scopeName));
  try {
    await pointPreferenceAt(appPreference(client), appSysId, await currentUserSysId(client));
  } catch (e) {
    logger.error(e instanceof Error ? e.message : String(e));
    throw e;
  }
  return client.getSessionScope();
};

const UPDATE_SET_FIELDS = "sys_id,name,state,is_default,application";

/**
 * The application's current update set, or undefined when the user has
 * selected none for it (the instance then captures into its Default set).
 */
const readCurrentUpdateSet = async (
  client: Client,
  scopeSysId: string
): Promise<CurrentUpdateSet | undefined> => {
  const users = await snClient.unwrapSNResponse<Array<{ sys_id?: unknown }>>(client.getUserSysId());
  const userSysId = Array.isArray(users) ? metaValueText(users[0]?.sys_id) : "";
  if (!userSysId) throw new Error("Could not resolve the session user, so its current update set is unknown.");
  const perScope = scopeUpdateSetPreference(scopeSysId);
  const prefs = await snClient.unwrapSNResponse<Array<Record<string, unknown>>>(
    client.tableAPIGet(
      "sys_user_preference",
      `user=${escapeQueryValue(userSysId)}^nameIN${perScope},${UPDATE_SET_PREFERENCE}^ORDERBYDESCsys_updated_on`,
      "name,value",
      10
    )
  );
  const rows = Array.isArray(prefs) ? prefs : [];
  const valueOf = (name: string) => metaValueText(rows.find((row) => metaValueText(row.name) === name)?.value);
  const setSysId = valueOf(perScope) || valueOf(UPDATE_SET_PREFERENCE);
  if (!setSysId) return undefined;
  const sets = await snClient.unwrapSNResponse<Array<Record<string, unknown>>>(
    client.tableAPIGet("sys_update_set", `sys_id=${escapeQueryValue(setSysId)}`, UPDATE_SET_FIELDS, 1)
  );
  const row = Array.isArray(sets) ? sets[0] : undefined;
  // A preference naming a deleted set leaves the instance on the Default set.
  if (!row) return undefined;
  return {
    sysId: metaValueText(row.sys_id) || setSysId,
    name: metaValueText(row.name),
    state: metaValueText(row.state),
    isDefault: metaValueText(row.is_default) === "true",
    application: metaValueText(row.application),
  };
};

const userPreferenceOps = (client: Client, preference: string): PreferenceRecordOps => {
  const ops = client.userPreference(preference);
  return { find: ops.find, update: ops.overwrite, create: ops.insert };
};

/**
 * Creates an update set named `name` and makes it the current user's active
 * one; returns its name and sys_id.
 *
 * ER-08: with `scoped`, the set is created in the project's application and
 * becomes that application's current set too (`updateSetForScope<app>`, which
 * the instance consults for writes to the application's records). The choice is
 * read back, and a set another session selected in the meantime is an error.
 */
export const createAndAssignUpdateSet = async (
  name = "",
  options: { scoped?: boolean } = {}
) => {
  logger.info(`Update Set Name: ${name}`);
  const client = snClient.defaultClient();
  const scopeSysId = options.scoped ? await resolveScopeId(client, true) : undefined;
  const created = await snClient.unwrapSNResponse(client.createUpdateSet(name, scopeSysId));
  const updateSetSysId = created.sys_id;
  const userSysId = await currentUserSysId(client);
  await pointPreferenceAt(updateSetPreference(client), updateSetSysId, userSysId);
  if (scopeSysId) {
    await pointPreferenceAt(
      userPreferenceOps(client, scopeUpdateSetPreference(scopeSysId)),
      updateSetSysId,
      userSysId
    );
    const current = await readCurrentUpdateSet(client, scopeSysId);
    if (current?.sysId !== updateSetSysId) {
      throw new Error(
        `Created update set "${name}" (${updateSetSysId}), but the application's current update set is now ` +
          `${describeUpdateSet(current)}; another session changed it. Nothing was pushed.`
      );
    }
  }
  return { name, id: updateSetSysId };
};

/** The update set a push captures into, and why it may not (ER-08). */
export type PushUpdateSetCheck = {
  scopeSysId: string;
  set: CurrentUpdateSet | undefined;
  refusal?: string;
};

/**
 * Reads the application's current update set and decides whether a push may
 * capture into it. `persistScopeId` is false for a dry run, which leaves the
 * manifest alone.
 */
export const checkPushUpdateSet = async (options: {
  allowDefault: boolean;
  persistScopeId: boolean;
}): Promise<PushUpdateSetCheck> => {
  const client = snClient.defaultClient();
  const scopeSysId = await resolveScopeId(client, options.persistScopeId);
  const set = await readCurrentUpdateSet(client, scopeSysId);
  const refusal = updateSetRefusal(set, scopeSysId, options.allowDefault);
  return { scopeSysId, set, ...(refusal ? { refusal } : {}) };
};

/** The application's current update set now, for the end-of-push re-read (R02). */
export const readPushUpdateSet = (scopeSysId: string): Promise<CurrentUpdateSet | undefined> =>
  readCurrentUpdateSet(snClient.defaultClient(), scopeSysId);

const scopeResult = (sessionScope: string, manifestScope: string): Sync.ScopeCheckResult => ({
  match: sessionScope === manifestScope,
  sessionScope,
  manifestScope,
});

/**
 * Compares the session scope with the project's manifest scope, switching the
 * session first when `swap` is set and they differ. Before the first download
 * there is no manifest, and the check passes with empty scopes.
 */
export const checkScope = async (swap: boolean): Promise<Sync.ScopeCheckResult> => {
  const manifest = ConfigManager.getManifest();
  if (!manifest) {
    return scopeResult("", "");
  }
  const projectScope = manifest.scope;
  assertProjectScope(projectScope);
  const { scope: sessionScope } = await snClient.defaultClient().getSessionScope();
  if (sessionScope === projectScope || !swap) {
    return scopeResult(sessionScope, projectScope);
  }
  const switched = await swapScope(projectScope);
  return scopeResult(switched.scope, projectScope);
};
