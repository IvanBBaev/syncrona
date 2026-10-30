// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-08 (SNA R03, R02): which update set a push captures into, and whether it
// may. The platform keeps the current update set per application: a write to a
// record of application X is captured in the set the user's
// `updateSetForScope<X sys_id>` preference names, and in X's Default set when
// there is none. `sys_update_set` is the set of the application currently
// selected in the UI; it is read only when the per-application preference is
// missing. Both are plain sys_user_preference rows, so another session of the
// same user can change them mid-run: the push reads the set again at the end
// and reports a change (R02). The check is best-effort; the Table API has no
// session of its own to pin the set to.
//
// This module is pure, so the push command can use it without the client; the
// instance reads live in scopeManagement.ts.

export const UPDATE_SET_PREFERENCE = "sys_update_set";
export const scopeUpdateSetPreference = (scopeSysId: string): string => `updateSetForScope${scopeSysId}`;

/** The update set a write to the application's records lands in. */
export type CurrentUpdateSet = {
  sysId: string;
  name: string;
  state: string;
  isDefault: boolean;
  application: string;
};

/** Why a push may not capture into `set`, or undefined when it may. */
export const updateSetRefusal = (
  set: CurrentUpdateSet | undefined,
  scopeSysId: string,
  allowDefault: boolean
): string | undefined => {
  const hint = "Pass --update-set <name> to create one for this push";
  if (!set) {
    return allowDefault
      ? undefined
      : "no update set is selected for this application, so the instance would capture the changes in its Default update set, " +
          `which is not promoted. ${hint}, select one in ServiceNow, or pass --allow-default-update-set.`;
  }
  const label = `"${set.name}" (${set.sysId})`;
  if (set.application !== scopeSysId) {
    return `the current update set ${label} belongs to application ${set.application || "unknown"}, not to this one (${scopeSysId}). ${hint} or select one of this application.`;
  }
  if (set.state !== "in progress") {
    return `the current update set ${label} is "${set.state || "unknown"}", not in progress. ${hint} or select an open one.`;
  }
  if (set.isDefault && !allowDefault) {
    return `the current update set ${label} is the application's Default set, which is not promoted. ${hint}, select another one, or pass --allow-default-update-set.`;
  }
  return undefined;
};

export const describeUpdateSet = (set: CurrentUpdateSet | undefined): string =>
  set ? `"${set.name}" (${set.sysId})` : "the application's Default update set";
