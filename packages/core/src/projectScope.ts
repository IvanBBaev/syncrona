// SPDX-License-Identifier: GPL-3.0-or-later
/** The global session scope is valid, but cannot isolate a single application's files. */
export function assertProjectScope(scope: string | undefined): void {
  if (scope?.trim().toLowerCase() === "global") {
    throw new Error('Unsupported project scope "global". Select a scoped application such as x_acme_app.');
  }
}
