/**
 * Scope tiers of the CLI surface (docs/VERSIONING.md "Scope tiers").
 *
 * - core: the brownfield loop (pull → edit → push) and what it needs. Bugs here
 *   block a release; breaking changes only in a major.
 * - supported: covered by the same semver promise, fixed on a best-effort
 *   priority behind core.
 * - experimental: shipped and tested, but outside the stability promise and
 *   feature-frozen; every run prints a one-line notice.
 *
 * Every command in the registry must have a tier (a registry test enforces it),
 * so a new command cannot ship without that decision.
 */
export type CommandTier = "core" | "supported" | "experimental";

export const COMMAND_TIERS: Readonly<Record<string, CommandTier>> = {
  init: "core",
  refresh: "core",
  download: "core",
  push: "core",
  dev: "core",
  status: "core",
  repair: "core",
  query: "core",
  "check-env": "core",
  doctor: "core",
  config: "core",
  completion: "core",
  mcp: "core",
  login: "core",
  logout: "core",
  instances: "core",
  use: "core",
  build: "supported",
  deploy: "supported",
  docs: "supported",
  plugins: "supported",
  cicd: "supported",
  fluent: "supported",
  jira: "supported",
  "jira-login": "supported",
  "jira-logout": "supported",
  mirror: "experimental",
};

export const SCOPE_TIERS_DOC = "docs/VERSIONING.md#scope-tiers";

/** Tier of a registry command name, or undefined for an unknown name. */
export function commandTier(name: string): CommandTier | undefined {
  return Object.prototype.hasOwnProperty.call(COMMAND_TIERS, name) ? COMMAND_TIERS[name] : undefined;
}

/** `--help` description: experimental commands carry an "[experimental]" prefix. */
export function tieredDescribe(name: string, describe: string): string {
  return commandTier(name) === "experimental" ? `[experimental] ${describe}` : describe;
}

/** The one-line notice an experimental surface prints when it runs. */
export function experimentalNotice(surface: string): string {
  return `${surface} is Experimental: outside the stability promise and feature-frozen (see ${SCOPE_TIERS_DOC}).`;
}
