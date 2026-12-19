// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-07 (SNA R01, R04): before push PATCHes a record, it reads the record back
// from the instance and refuses to write when
//  - someone saved the record on the instance after the local copy was pulled:
//    its `sys_mod_count` is no longer the baseline the manifest recorded, so
//    the push would silently overwrite that edit (the conflict check), or
//  - the record no longer belongs to the application's scope (the scope check).
// The read is one `sys_idIN` query per table and chunk, not one per record.
//
// The Table API has no conditional update (no If-Match), so a save that lands
// between this read and the PATCH still loses. The guard narrows the window
// from "since the last pull" to the length of one push; it does not close it.
import { SN } from "@syncrona/types";
import { PUSH_RETRY_LIMIT, PUSH_RETRY_WAIT } from "./constants.js";
import { logger } from "./Logger.js";
import { metaValueText } from "./metaFields.js";
import { type RemoteBaseline, remoteBaseline } from "./recordBaselines.js";
import { isRetryableRequestError, retryOnErr, SNClient, unwrapSNResponse } from "./snClient.js";

/** The columns the pre-read selects. */
export const GUARD_READ_FIELDS = "sys_id,sys_scope,sys_mod_count,sys_updated_on,sys_updated_by";

/** sys_ids per `sys_idIN` query; keeps the request URL well under common limits. */
export const GUARD_READ_CHUNK = 100;

const SYS_ID_PATTERN = /^[0-9a-f]{32}$/i;

export type GuardTarget = { table: string; sysId: string };

/** Why the guard refused a record; nothing was sent for it. */
export type GuardRefusal = {
  kind: "conflict" | "scope" | "missing" | "unreadable" | "schema-change";
  message: string;
};

export type GuardOptions = {
  /** `push --force`: skip the conflict check. The scope check still runs. */
  force: boolean;
  allowSchemaChange?: boolean;
};

export const guardKey = (table: string, sysId: string): string => `${table}/${sysId}`;

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * True when the manifest's baselines were read from the instance `client`
 * talks to. Baselines from another instance say nothing about this one: its
 * `sys_mod_count` counts different saves.
 */
export const baselinesApply = (manifest: SN.AppManifest, client: SNClient): boolean =>
  typeof manifest.baselineInstance === "string" &&
  manifest.baselineInstance !== "" &&
  manifest.baselineInstance === client.instanceHost;

const manifestRecord = (
  manifest: SN.AppManifest,
  table: string,
  sysId: string
): SN.MetaRecord | undefined =>
  Object.values(manifest.tables?.[table]?.records ?? {}).find((record) => record.sys_id === sysId);

const conflictMessage = (
  local: SN.MetaRecord,
  row: Record<string, unknown>,
  remote: RemoteBaseline
): string => {
  const updatedBy = metaValueText(row.sys_updated_by);
  const when = remote.sys_updated_on ? ` on ${remote.sys_updated_on}` : "";
  const who = updatedBy ? ` by ${updatedBy}` : "";
  const pulled = local.sys_updated_on ? ` (pulled at ${local.sys_updated_on})` : "";
  return (
    `refusing to overwrite: the record was saved on the instance${when}${who} after the local copy was pulled${pulled}; ` +
    `sys_mod_count ${local.sys_mod_count} → ${remote.sys_mod_count}. Nothing was sent and the local file is kept. ` +
    "Merge the instance's change into the file and push again with --force, or run `syncrona download` to take the instance's version."
  );
};

const readRows = async (
  client: SNClient,
  table: string,
  sysIds: string[]
): Promise<Map<string, Record<string, unknown>>> => {
  const rows = new Map<string, Record<string, unknown>>();
  for (let start = 0; start < sysIds.length; start += GUARD_READ_CHUNK) {
    const chunk = sysIds.slice(start, start + GUARD_READ_CHUNK);
    const result = await retryOnErr(
      () =>
        unwrapSNResponse<Record<string, unknown>[]>(
          client.tableAPIGet(table, `sys_idIN${chunk.join(",")}`, GUARD_READ_FIELDS, chunk.length)
        ),
      PUSH_RETRY_LIMIT,
      PUSH_RETRY_WAIT,
      (left) => logger.debug(`Pre-push read of ${table} failed; retrying with ${left} left...`),
      isRetryableRequestError
    );
    for (const row of Array.isArray(result) ? result : []) {
      const sysId = row && typeof row === "object" ? metaValueText(row.sys_id) : "";
      if (sysId) rows.set(sysId, row);
    }
  }
  return rows;
};

/**
 * Read every target back and decide which may be written. Returns the refused
 * ones keyed by guardKey; a target not in the map passes. Read-only.
 *
 * `scopeId` is the application's sys_id, or an Error when it could not be
 * resolved: then no record can be checked and every target is refused (fail
 * closed). A record the instance does not return is refused too — it is gone,
 * or a read ACL hides it, and a blind PATCH could not succeed either way.
 */
export const guardRecords = async (
  client: SNClient,
  manifest: SN.AppManifest,
  targets: GuardTarget[],
  scopeId: string | Error,
  options: GuardOptions
): Promise<Map<string, GuardRefusal>> => {
  const refusals = new Map<string, GuardRefusal>();
  if (targets.length === 0) return refusals;
  if (scopeId instanceof Error) {
    const message =
      `refusing to push: the application scope is unknown, so the record's scope cannot be checked ` +
      `(${scopeId.message}). Nothing was sent.`;
    for (const target of targets) {
      refusals.set(guardKey(target.table, target.sysId), { kind: "unreadable", message });
    }
    return refusals;
  }

  const checkConflicts = !options.force && baselinesApply(manifest, client);
  if (!options.force && !checkConflicts && manifest.baselineInstance) {
    logger.warn(
      `The manifest's conflict baselines were read from ${manifest.baselineInstance}, but this push goes to ` +
        `${client.instanceHost}: edits made on ${client.instanceHost} since the last pull cannot be detected. ` +
        "Run `syncrona refresh` against this instance to record its baselines."
    );
  }
  // ER-54 (SNP-01): a record without a baseline is pushed unchecked. Say so
  // once per run instead of letting the guard pass it silently.
  let unchecked = 0;

  const byTable = new Map<string, string[]>();
  for (const target of targets) {
    if (!SYS_ID_PATTERN.test(target.sysId)) {
      refusals.set(guardKey(target.table, target.sysId), {
        kind: "unreadable",
        message: `refusing to push: "${target.sysId}" is not a sys_id. Nothing was sent.`,
      });
      continue;
    }
    const ids = byTable.get(target.table) ?? [];
    if (!ids.includes(target.sysId)) ids.push(target.sysId);
    byTable.set(target.table, ids);
  }

  for (const [table, sysIds] of byTable) {
    let rows: Map<string, Record<string, unknown>>;
    try {
      rows = await readRows(client, table, sysIds);
    } catch (e) {
      const message =
        `could not read the record back from the instance before writing it: ${errorMessage(e)}. ` +
        "Nothing was sent.";
      for (const sysId of sysIds) refusals.set(guardKey(table, sysId), { kind: "unreadable", message });
      continue;
    }
    for (const sysId of sysIds) {
      const key = guardKey(table, sysId);
      const row = rows.get(sysId);
      if (!row) {
        refusals.set(key, {
          kind: "missing",
          message:
            "the instance returned no such record — it was deleted, or a read ACL hides it from this user. " +
            "Nothing was sent; `syncrona refresh` drops a deleted record from the manifest.",
        });
        continue;
      }
      // A table without a sys_scope column answers without the key; only a
      // column that is there and names another scope is a refusal.
      if ("sys_scope" in row) {
        const recordScope = metaValueText(row.sys_scope);
        if (recordScope !== scopeId) {
          refusals.set(key, {
            kind: "scope",
            message:
              `refusing to push: the record belongs to scope "${recordScope || "unknown"}", ` +
              `not to this application (${scopeId}). Nothing was sent.`,
          });
          continue;
        }
      }
      if (options.force) continue;
      const local = manifestRecord(manifest, table, sysId);
      const remote = remoteBaseline(row);
      if (!checkConflicts || typeof local?.sys_mod_count !== "number" || typeof remote.sys_mod_count !== "number") {
        unchecked += 1;
        continue;
      }
      if (remote.sys_mod_count !== local.sys_mod_count) {
        refusals.set(key, { kind: "conflict", message: conflictMessage(local, row, remote) });
      }
    }
  }
  if (unchecked > 0 && !(manifest.baselineInstance && !checkConflicts)) {
    logger.warn(
      `${unchecked} record(s) have no conflict baseline that can be compared, so an edit saved on the instance ` +
        "since they were pulled cannot be detected and this push overwrites it. " +
        "Run `syncrona refresh` to record their baselines."
    );
  }
  return refusals;
};

/**
 * Record the baselines a push left behind, so the next push compares against
 * the save it made itself and not against the pull before it. Returns the
 * manifest to save, or undefined when nothing changed.
 *
 * Baselines from another instance are not mixed in: when the manifest's
 * belong to a different one, it is left as it is. A record whose PATCH answer
 * carried no `sys_mod_count` loses its baseline — keeping the old one would
 * report the push's own save as a conflict next time.
 */
export const recordPushedBaselines = (
  manifest: SN.AppManifest,
  instanceHost: string,
  pushed: Map<string, RemoteBaseline>
): SN.AppManifest | undefined => {
  if (pushed.size === 0 || !instanceHost) return undefined;
  if (manifest.baselineInstance && manifest.baselineInstance !== instanceHost) return undefined;
  const tables: SN.TableMap = { ...manifest.tables };
  let changed = manifest.baselineInstance !== instanceHost;
  for (const [table, tableConfig] of Object.entries(manifest.tables ?? {})) {
    let records: SN.TableConfigRecords | undefined;
    for (const [name, record] of Object.entries(tableConfig.records ?? {})) {
      const remote = pushed.get(guardKey(table, record.sys_id));
      if (!remote) continue;
      const next: SN.MetaRecord = { ...record };
      delete next.sys_mod_count;
      delete next.sys_updated_on;
      if (typeof remote.sys_mod_count === "number") {
        next.sys_mod_count = remote.sys_mod_count;
        if (remote.sys_updated_on) next.sys_updated_on = remote.sys_updated_on;
      }
      records = records ?? { ...tableConfig.records };
      records[name] = next;
      changed = true;
    }
    if (records) tables[table] = { ...tableConfig, records };
  }
  return changed ? { ...manifest, tables, baselineInstance: instanceHost } : undefined;
};
