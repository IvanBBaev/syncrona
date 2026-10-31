#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-09 / D5 — release guards, run by `release.yml` before anything is built
// or published.
//
// A release may start in two ways, and each has its own rule:
//   - a `v*` tag push: the tag must name the version every published package
//     carries (the changesets `fixed` group keeps them in lockstep), and the
//     tagged commit must already be on `main`, so a tag on an unreviewed branch
//     cannot publish;
//   - a manual dispatch: only from `main`. A dry-run rehearsal follows the
//     same rule, so a rehearsal always tests what a real release would ship.
//
// Usage (in CI, after a checkout with the full history of main):
//   node scripts/release-guard.mjs
// It reads GITHUB_EVENT_NAME, GITHUB_REF and GITHUB_SHA, and exits 1 with one
// line per violation.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Returns the violations for one release run; an empty list means the run may go on.
 * `versions` maps each package name to its version; `onMain` says whether the
 * commit is reachable from main (only consulted for tag pushes).
 */
export function checkRelease({ event, ref, versions, onMain }) {
  const problems = [];
  const distinct = [...new Set(Object.values(versions))];
  if (distinct.length !== 1) {
    const listed = Object.entries(versions)
      .map(([name, version]) => `${name}@${version}`)
      .join(", ");
    problems.push(`the packages are not on one version: ${listed}`);
  }
  if (event === "workflow_dispatch") {
    if (ref !== "refs/heads/main") problems.push(`a manual release runs only from main, not ${ref}`);
    return problems;
  }
  if (event !== "push" || !ref.startsWith("refs/tags/")) {
    problems.push(`a release starts only from a v* tag push or a dispatch from main, not ${event} on ${ref}`);
    return problems;
  }
  const tag = ref.slice("refs/tags/".length);
  const match = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(tag);
  if (!match) {
    problems.push(`tag ${tag} is not a release tag (v<major>.<minor>.<patch>[-<pre>])`);
  } else if (distinct.length === 1 && match[1] !== distinct[0]) {
    problems.push(`tag ${tag} does not match the package version ${distinct[0]}`);
  }
  if (!onMain) problems.push(`the commit tagged ${tag} is not on main`);
  return problems;
}

/**
 * Name → version of every published workspace package. The private root
 * manifest is left out: changesets never bumps it, so it is not part of the
 * lockstep.
 */
export function readVersions(root = repoRoot) {
  const versions = {};
  const packagesDir = path.join(root, "packages");
  for (const entry of fs.readdirSync(packagesDir).sort()) {
    const file = path.join(packagesDir, entry, "package.json");
    if (!fs.existsSync(file)) continue;
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    if (manifest.private) continue;
    versions[manifest.name] = manifest.version;
  }
  return versions;
}

function isOnMain(sha) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", sha, "origin/main"], { cwd: repoRoot, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function main() {
  const event = process.env.GITHUB_EVENT_NAME || "";
  const ref = process.env.GITHUB_REF || "";
  const sha = process.env.GITHUB_SHA || "HEAD";
  const onMain = event === "push" ? isOnMain(sha) : true;
  const problems = checkRelease({ event, ref, versions: readVersions(), onMain });
  if (problems.length > 0) {
    console.error("release-guard: this run must not publish.");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`release-guard: ${event} on ${ref} may release.`);
}

// Only run when invoked as a script; the regression test imports `checkRelease`.
const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href;
if (isMain) main();
