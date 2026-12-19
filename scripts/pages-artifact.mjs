#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-33 / D8 — curated GitHub Pages artifact.
//
// `pages.yml` used to upload the whole `docs/` tree, so business and planning
// documents (go-to-market, validation interviews, product state) and the
// design notes were published next to the site. The artifact is now built from
// an explicit allowlist: only the site and the user documentation below are
// copied, so a new document under `docs/` stays private until it is listed in
// PUBLIC.
//
// Modes:
//   node scripts/pages-artifact.mjs --out <dir>   copy the PUBLIC entries into <dir>
//   node scripts/pages-artifact.mjs --check       gate: every PUBLIC entry exists, no
//                                                 INTERNAL entry is public, and every
//                                                 git-tracked file under docs/ is
//                                                 classified as one or the other
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsRoot = path.join(repoRoot, "docs");

// Published. A directory entry ends with "/" and covers everything under it.
export const PUBLIC = [
  ".nojekyll",
  "index.html",
  "robots.txt",
  "sitemap.xml",
  "assets/",
  "ARCHITECTURE.md",
  "CLI_REFERENCE.md",
  "COMPARISON.md",
  "COMPATIBILITY.md",
  "DATA_MODEL.md",
  "ENTERPRISE_READINESS.md",
  "MCP_TOOLS.md",
  "MIGRATING_FROM_NOW_SDK.md",
  "MONOREPO_GUIDE.md",
  "MULTI_INSTANCE.md",
  "PLUGIN_DEVELOPMENT.md",
  "TROUBLESHOOTING.md",
  "VERSIONING.md",
  "WRITE_SAFETY.md",
  "mcp-quickstart.md",
];

// Kept in the repository, never published (D8).
export const INTERNAL = [
  "BUSINESS_ANALYSIS.md",
  "GO_TO_MARKET.md",
  "PRODUCT_STATE.md",
  "VALIDATION_INTERVIEWS.md",
  "ai/",
  "design/",
  "history/",
];

function covers(entry, file) {
  return entry.endsWith("/") ? file.startsWith(entry) : file === entry;
}

/**
 * Classifies docs-relative paths (POSIX separators) against the two lists.
 * Returns the files to publish, the ones left out, the unclassified ones, and
 * the entries that appear in both lists.
 */
export function classify(files, publicList = PUBLIC, internalList = INTERNAL) {
  const published = [];
  const withheld = [];
  const unclassified = [];
  for (const file of files) {
    const isInternal = internalList.some((entry) => covers(entry, file));
    const isPublic = publicList.some((entry) => covers(entry, file));
    // INTERNAL wins: a broad public directory entry must never publish an
    // internal document that sits under it.
    if (isInternal) withheld.push(file);
    else if (isPublic) published.push(file);
    else unclassified.push(file);
  }
  // A public entry inside an internal one would publish nothing; an internal
  // entry inside a public directory is the intended way to carve it out.
  const conflicts = publicList.filter((p) => internalList.some((i) => covers(i, p)));
  const missing = publicList.filter((entry) => !files.some((file) => covers(entry, file)));
  return { published, withheld, unclassified, conflicts, missing };
}

function trackedDocs() {
  const out = execFileSync("git", ["ls-files", "-z", "--", "docs"], { cwd: repoRoot, encoding: "utf8" });
  return out
    .split("\0")
    .filter(Boolean)
    .map((file) => file.slice("docs/".length));
}

function check() {
  const result = classify(trackedDocs());
  const problems = [];
  for (const entry of result.conflicts) problems.push(`listed as both PUBLIC and INTERNAL: ${entry}`);
  for (const entry of result.missing) problems.push(`PUBLIC entry matches no tracked file: docs/${entry}`);
  for (const file of result.unclassified) {
    problems.push(`unclassified: docs/${file} — add it to PUBLIC or INTERNAL in scripts/pages-artifact.mjs`);
  }
  if (problems.length > 0) {
    console.error("pages-artifact: the Pages allowlist is out of date.");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `pages-artifact: ${result.published.length} file(s) published, ${result.withheld.length} kept internal.`
  );
}

function build(outDir) {
  const target = path.resolve(outDir);
  fs.rmSync(target, { recursive: true, force: true });
  const { published, unclassified } = classify(trackedDocs());
  for (const file of published) {
    const destination = path.join(target, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(docsRoot, file), destination);
  }
  console.log(`pages-artifact: copied ${published.length} file(s) to ${target}.`);
  if (unclassified.length > 0) {
    console.log(`pages-artifact: left out ${unclassified.length} unclassified file(s): ${unclassified.join(", ")}`);
  }
}

function main(argv = process.argv.slice(2)) {
  if (argv[0] === "--check") return check();
  if (argv[0] === "--out" && argv[1]) return build(argv[1]);
  console.error("usage: node scripts/pages-artifact.mjs --check | --out <dir>");
  process.exit(2);
}

// Only run when invoked as a script; the regression test imports `classify`.
const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href;
if (isMain) main();
