#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-19 / OPS R-02, R-04 — the three steps of `release.yml`, one per job:
//
//   --pack <dir>             build job (no secrets): `npm pack` every published
//                            workspace into <dir>, then write release-manifest.json
//                            (name, version, file, internal dependencies) and
//                            SHA256SUMS.
//   --publish <dir>          publish job: verify SHA256SUMS, then publish the
//                            tarballs leaves first — a package only after every
//                            @syncrona package it depends on — and skip each
//                            version npm already has, so a failed run is
//                            finished by running it again. Add --dry-run to
//                            rehearse with `npm publish --dry-run`.
//   --tag <dir>              tag job: create the missing `<name>@<version>` tags
//                            on HEAD (the workflow pushes them).
//
// Publishing the tarball the build job packed means the publish job never runs
// `npm ci` or any dependency code. A real publish runs only on GitHub Actions:
// a laptop publish has no provenance and skips the release gates.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = "release-manifest.json";
const SUMS = "SHA256SUMS";

/** True for the CLI package and the @syncrona scope — the lockstep set. */
export function isInternal(name) {
  return name === "syncrona" || name.startsWith("@syncrona/");
}

/**
 * Orders packages so each one comes after every internal package it depends
 * on; ties keep name order so the log is stable. Throws on a cycle or on a
 * dependency that is not in the release.
 */
export function publishOrder(packages) {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  for (const pkg of packages) {
    for (const dep of pkg.dependsOn) {
      if (!byName.has(dep)) throw new Error(`${pkg.name} depends on ${dep}, which is not in the release`);
    }
  }
  const order = [];
  const done = new Set();
  const visiting = new Set();
  const visit = (name, chain) => {
    if (done.has(name)) return;
    if (visiting.has(name)) throw new Error(`dependency cycle: ${[...chain, name].join(" -> ")}`);
    visiting.add(name);
    for (const dep of [...byName.get(name).dependsOn].sort()) visit(dep, [...chain, name]);
    visiting.delete(name);
    done.add(name);
    order.push(byName.get(name));
  };
  for (const name of [...byName.keys()].sort()) visit(name, []);
  return order;
}

/** `latest` for a release, `next` for a prerelease (1.3.0-rc.1). */
export function distTag(version) {
  return version.includes("-") ? "next" : "latest";
}

export function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Renders SHA256SUMS in the `sha256sum` format, so `sha256sum -c` reads it too. */
export function renderSums(entries) {
  return entries.map(({ hash, file }) => `${hash}  ${file}\n`).join("");
}

/** Returns the files whose hash differs from SHA256SUMS, or that it lists but are missing. */
export function verifySums(dir) {
  const bad = [];
  const lines = fs.readFileSync(path.join(dir, SUMS), "utf8").split("\n").filter(Boolean);
  for (const line of lines) {
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!match) {
      bad.push(`malformed line: ${line}`);
      continue;
    }
    const file = path.join(dir, match[2]);
    if (!fs.existsSync(file)) bad.push(`${match[2]} is missing`);
    else if (sha256(file) !== match[1]) bad.push(`${match[2]} does not match its checksum`);
  }
  return bad;
}

export function readWorkspaces() {
  const packagesDir = path.join(repoRoot, "packages");
  const packages = [];
  for (const entry of fs.readdirSync(packagesDir).sort()) {
    const file = path.join(packagesDir, entry, "package.json");
    if (!fs.existsSync(file)) continue;
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    if (manifest.private) continue;
    const ranges = { ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies };
    packages.push({
      name: manifest.name,
      version: manifest.version,
      dependsOn: Object.keys(ranges).filter(isInternal).sort(),
    });
  }
  return packages;
}

function npm(args, options = {}) {
  return execFileSync("npm", args, { cwd: repoRoot, encoding: "utf8", ...options });
}

function pack(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const workspaces = readWorkspaces();
  const packed = JSON.parse(npm(["pack", "--workspaces", "--json", "--pack-destination", dir]));
  const fileOf = new Map(packed.map((entry) => [entry.name, entry.filename]));
  const release = workspaces.map((pkg) => {
    const file = fileOf.get(pkg.name);
    if (!file) throw new Error(`npm pack produced no tarball for ${pkg.name}`);
    return { ...pkg, file };
  });
  fs.writeFileSync(path.join(dir, MANIFEST), `${JSON.stringify(release, null, 2)}\n`);
  const sums = [...release.map((pkg) => pkg.file), MANIFEST].map((file) => ({ hash: sha256(path.join(dir, file)), file }));
  fs.writeFileSync(path.join(dir, SUMS), renderSums(sums));
  console.log(`packed ${release.length} packages into ${dir}`);
}

function readRelease(dir) {
  const bad = verifySums(dir);
  if (bad.length > 0) throw new Error(`release artifact failed verification:\n  - ${bad.join("\n  - ")}`);
  return JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), "utf8"));
}

/** True when the registry already has this exact version; an unknown package or version is false. */
function isPublished(name, version) {
  try {
    return npm(["view", `${name}@${version}`, "version", "--json"], { stdio: ["ignore", "pipe", "pipe"] }).trim() !== "";
  } catch (error) {
    if (/E404|404 Not Found/.test(`${error.stdout}${error.stderr}`)) return false;
    throw error;
  }
}

function publish(dir, dryRun) {
  if (!dryRun && process.env.GITHUB_ACTIONS !== "true") {
    throw new Error("a real publish runs only in .github/workflows/release.yml; use --dry-run to rehearse locally");
  }
  const order = publishOrder(readRelease(dir));
  let published = 0;
  for (const pkg of order) {
    const spec = `${pkg.name}@${pkg.version}`;
    const exists = isPublished(pkg.name, pkg.version);
    if (exists && !dryRun) {
      console.log(`skip    ${spec} (already on npm)`);
      continue;
    }
    const args = ["publish", path.join(dir, pkg.file), "--access", "public", "--tag", distTag(pkg.version)];
    if (dryRun) args.push("--dry-run");
    else args.push("--provenance");
    console.log(`${dryRun ? "rehearse" : "publish"} ${spec}${dryRun && exists ? " (already on npm; a real run skips it)" : ""}`);
    npm(args, { stdio: "inherit" });
    published += 1;
  }
  console.log(`${dryRun ? "rehearsed" : "published"} ${published} of ${order.length} packages`);
}

function tag(dir) {
  const release = readRelease(dir);
  const existing = new Set(
    execFileSync("git", ["tag", "--list"], { cwd: repoRoot, encoding: "utf8" }).split("\n").filter(Boolean),
  );
  for (const pkg of release) {
    const name = `${pkg.name}@${pkg.version}`;
    if (existing.has(name)) {
      console.log(`tag exists ${name}`);
      continue;
    }
    execFileSync("git", ["tag", "-a", name, "-m", name], { cwd: repoRoot, stdio: "inherit" });
    console.log(`tagged     ${name}`);
  }
}

function main(argv) {
  const [mode, dir] = argv;
  const dryRun = argv.includes("--dry-run");
  if (!dir || !["--pack", "--publish", "--tag"].includes(mode)) {
    console.error("usage: publish-tarballs.mjs --pack <dir> | --publish <dir> [--dry-run] | --tag <dir>");
    process.exit(2);
  }
  const target = path.resolve(dir);
  try {
    if (mode === "--pack") pack(target);
    else if (mode === "--publish") publish(target, dryRun);
    else tag(target);
  } catch (error) {
    console.error(`publish-tarballs: ${error.message}`);
    process.exit(1);
  }
}

// Only run when invoked as a script; the regression test imports the helpers.
const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href;
if (isMain) main(process.argv.slice(2));
