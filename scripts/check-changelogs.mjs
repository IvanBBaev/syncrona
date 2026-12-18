// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = "https://github.com/IvanBBaev/syncrona";

// CI uses shallow checkouts. Derive the comparison chain from linked headings
// through the first public tag, without requiring network access or local tags.
export function releaseErrors(text) {
  const versions = [...text.matchAll(/^## \[(\d+\.\d+\.\d+(?:-[\w.-]+)?)\]/gm)].map((m) => m[1]);
  const first = versions.indexOf("1.2.0");
  if (first < 0) return ["Missing first tagged release [1.2.0]"];
  if (new Set(versions).size !== versions.length) return ["Duplicate release heading"];
  const expected = new Map([["Unreleased", repo + "/compare/v" + versions[0] + "...HEAD"]]);
  for (let i = 0; i <= first; i++) {
    expected.set(versions[i], i === first
      ? repo + "/tree/v" + versions[i]
      : repo + "/compare/v" + versions[i + 1] + "...v" + versions[i]);
  }
  const labels = new Set(expected.keys());
  const errors = [];
  if (!/^## \[Unreleased\]\s*$/m.test(text)) errors.push("Missing [Unreleased] heading");
  for (const [, label, url] of text.matchAll(/^\[([^\]]+)\]:[ \t]+(\S+)/gm)) {
    if (!labels.has(label) && !url.includes("/compare/")) continue;
    if (expected.get(label) !== url) errors.push("Invalid release link [" + label + "]: " + url);
    expected.delete(label);
  }
  for (const label of expected.keys()) errors.push("Missing release link [" + label + "]");
  return errors;
}

export function bulletErrors(file, text) {
  return text.split("\n").flatMap((line, i) =>
    /^\s*-\s+-\s/.test(line) ? [file + ":" + (i + 1) + " has a duplicate list marker"] : []);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const read = (file) => readFileSync(join(root, file), "utf8");
  const errors = releaseErrors(read("CHANGELOG.md"));
  for (const name of readdirSync(join(root, "packages"))) {
    const file = join("packages", name, "CHANGELOG.md");
    if (existsSync(join(root, file))) errors.push(...bulletErrors(file, read(file)));
  }
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log("Changelog links and package lists verified.");
}
