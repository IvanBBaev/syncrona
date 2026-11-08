// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-07: the conflict baseline of a manifest record — the `sys_mod_count` (and
// `sys_updated_on`) of the save its local files were pulled at. Push compares
// the instance's record against it before writing (see pushGuard.ts); these
// helpers record, carry and drop it. Pure: no client, no file system.
import { SN } from "@syncrona/types";
import { metaValueText } from "./metaFields.js";

/** The baseline columns of a record as the instance returned them. */
export type RemoteBaseline = { sys_mod_count?: number; sys_updated_on?: string };

/**
 * The baseline columns of a Table API row, or undefined for a column the row
 * did not carry (a table without it, a column-level read ACL).
 */
export const remoteBaseline = (row: Record<string, unknown> | undefined): RemoteBaseline => {
  const baseline: RemoteBaseline = {};
  if (!row || typeof row !== "object") return baseline;
  const count = Number.parseInt(metaValueText(row.sys_mod_count), 10);
  if (Number.isFinite(count)) baseline.sys_mod_count = count;
  const updatedOn = metaValueText(row.sys_updated_on);
  if (updatedOn !== "") baseline.sys_updated_on = updatedOn;
  return baseline;
};

/** ER-07: a table entry with every record's conflict baseline removed. */
export function withoutRecordBaselines(table: SN.TableConfig): SN.TableConfig {
  const records: SN.TableConfigRecords = {};
  for (const [name, record] of Object.entries(table.records ?? {})) {
    const { sys_mod_count: _count, sys_updated_on: _updatedOn, ...rest } = record;
    records[name] = rest;
  }
  return { ...table, records };
}

/**
 * A refresh rebuilds the manifest with the instance's current baselines, but it
 * only downloads files that are missing: a file already on disk keeps the
 * content it was pulled with. So a record the previous manifest already
 * tracked keeps the previous baseline (or none, when it had none) — taking the
 * fresh one would hide every instance edit made since that pull. A record new
 * to the manifest is downloaded whole, so its fresh baseline stands.
 *
 * Previous baselines from another instance are dropped, not carried over.
 *
 * ER-54 (SNP-01): a tracked record that had no baseline — a manifest written
 * before baselines existed, or a record whose earlier read lacked the column —
 * takes the fresh one, when the previous manifest names no other instance.
 * Otherwise it would stay unchecked forever. An edit saved on the instance
 * between its pull and this refresh is not detected; `onSeeded` reports how
 * many records were seeded so the caller can say so.
 */
export const carryRecordBaselines = (
  previous: SN.AppManifest,
  next: SN.AppManifest,
  onSeeded?: (count: number) => void
): SN.AppManifest => {
  const sameInstance =
    typeof next.baselineInstance === "string" &&
    next.baselineInstance !== "" &&
    previous.baselineInstance === next.baselineInstance;
  const maySeed =
    typeof next.baselineInstance === "string" &&
    next.baselineInstance !== "" &&
    (sameInstance || !previous.baselineInstance);
  let seeded = 0;
  const tables: SN.TableMap = Object.create(null);
  for (const [table, tableConfig] of Object.entries(next.tables ?? {})) {
    const prior = new Map<string, SN.MetaRecord>();
    for (const record of Object.values(previous.tables?.[table]?.records ?? {})) {
      prior.set(record.sys_id, record);
    }
    const records: SN.TableConfigRecords = {};
    for (const [name, record] of Object.entries(tableConfig.records ?? {})) {
      const before = prior.get(record.sys_id);
      if (!before) {
        records[name] = record;
        continue;
      }
      if (maySeed && typeof before.sys_mod_count !== "number") {
        if (typeof record.sys_mod_count === "number") seeded += 1;
        records[name] = record;
        continue;
      }
      const { sys_mod_count: _count, sys_updated_on: _updatedOn, ...rest } = record;
      const carried: SN.MetaRecord = { ...rest };
      if (sameInstance && typeof before.sys_mod_count === "number") {
        carried.sys_mod_count = before.sys_mod_count;
        if (before.sys_updated_on) carried.sys_updated_on = before.sys_updated_on;
      }
      records[name] = carried;
    }
    tables[table] = { ...tableConfig, records };
  }
  if (seeded > 0) onSeeded?.(seeded);
  return { ...next, tables };
};
