#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-35 / D11 — weekly adoption-funnel snapshot, without telemetry.
//
// The project collects no usage data, so the funnel is read from public
// counters: npm monthly downloads of the CLI, MCP server, mirror and Fluent packages,
// GitHub stars, forks, open issues and pull requests, and the repository's
// 14-day traffic (views, clones, uniques — readable only with push access).
//
// Each run appends one JSON line to a local file and prints a Markdown summary
// with the change since the previous line. The file is the owner's working
// data: the default lives under the local-only `docs/ai/`, and nothing is
// published.
//
// Usage (needs network access and an authenticated `gh`):
//   node scripts/funnel-snapshot.mjs [--repo owner/name] [--out <file>] [--no-write] [--activations N] [--interviews N] [--pilots N] [--minutes N]
// It exits 2 on a usage error and 1 when a source cannot be read.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const PACKAGES = ["syncrona", "@syncrona/mcp-server", "@syncrona/mirror", "@syncrona/fluent"];
export const DEFAULT_REPO = "IvanBBaev/syncrona";
export const DEFAULT_OUT = path.join(repoRoot, "docs", "ai", "funnel", "snapshots.jsonl");

/** The metrics in report order, with their labels. */
export const METRICS = [
  ["npm.syncrona", "npm downloads, last month: syncrona"],
  ["npm.@syncrona/mcp-server", "npm downloads, last month: @syncrona/mcp-server"],
  ["npm.@syncrona/mirror", "npm downloads, last month: @syncrona/mirror"],
  ["npm.@syncrona/fluent", "npm downloads, last month: @syncrona/fluent"],
  ["manual.activations", "Reported brownfield activations"],
  ["manual.interviews", "Completed interviews"],
  ["manual.pilots", "Design partner pilots"],
  ["manual.minutes", "Minutes to first push"],
  ["github.stars", "GitHub stars"],
  ["github.forks", "GitHub forks"],
  ["github.openIssues", "Open issues"],
  ["github.openPullRequests", "Open pull requests"],
  ["traffic.views", "Repo views, last 14 days"],
  ["traffic.viewUniques", "Unique visitors, last 14 days"],
  ["traffic.clones", "Clones, last 14 days"],
  ["traffic.cloneUniques", "Unique cloners, last 14 days"],
];

/** Reads a dotted metric key; `npm.@syncrona/mcp-server` splits on the first dot only. */
export function metric(snapshot, key) {
  const dot = key.indexOf(".");
  const value = snapshot?.[key.slice(0, dot)]?.[key.slice(dot + 1)];
  return typeof value === "number" ? value : null;
}

function signed(delta) {
  return delta > 0 ? `+${delta}` : String(delta);
}

/** A Markdown table of the snapshot, with the change since `previous` when there is one. */
export function renderReport(current, previous) {
  const lines = [`## Funnel snapshot ${current.date}`, ""];
  lines.push(previous ? `Change since ${previous.date}.` : "First snapshot; no change column yet.", "");
  lines.push("| Metric | Value | Change |", "|---|---:|---:|");
  for (const [key, label] of METRICS) {
    const now = metric(current, key);
    const samePeriod = !key.startsWith("npm.") || current.period === previous?.period;
    const before = samePeriod && previous?.repo === current.repo ? metric(previous, key) : null;
    const value = now === null ? "n/a" : String(now);
    const change = now === null || before === null ? "—" : signed(now - before);
    lines.push(`| ${label} | ${value} | ${change} |`);
  }
  const optional = PACKAGES.slice(2).map((name) => metric(current, `npm.${name}`));
  if (optional.every(Number.isFinite)) {
    lines.push("", `Possible automation floor (optional package minimum): ${Math.min(...optional)}. This is a proxy, not a count of bots.`);
  }
  for (const [label, rows] of [["Referrers", current.referrers], ["Paths", current.paths]]) {
    lines.push("", `### ${label} (14 days)`);
    if (!rows) lines.push("Unavailable");
    else if (!rows.length) lines.push("No results");
    else for (const row of rows) {
      const name = String(row.referrer ?? row.path).replace(/[\r\n`<>]/g, " ");
      lines.push(`- \`${name}\` — ${row.count} views, ${row.uniques} unique`);
    }
  }
  if (current.github?.discussions === false) {
    lines.push("", "GitHub Discussions are off, so the funnel has no Discussions count (owner action, D11).");
  }
  return lines.join("\n");
}

/** The last snapshot in a JSON-lines file, or null when there is none. */
export function lastSnapshot(file) {
  if (!fs.existsSync(file)) return null;
  const lines = fs.readFileSync(file, "utf8").split("\n").filter((line) => line.trim());
  return lines.length > 0 ? JSON.parse(lines[lines.length - 1]) : null;
}

function gh(endpoint) {
  return JSON.parse(execFileSync("gh", ["api", endpoint], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
}

async function npmMonthly(name) {
  const response = await fetch(`https://api.npmjs.org/downloads/point/last-month/${name}`);
  if (!response.ok) throw new Error(`npm downloads for ${name}: HTTP ${response.status}`);
  return (await response.json()).downloads;
}

/** Reads every source; traffic is null when the token lacks push access. */
export async function collect(repo, read = gh, downloads = npmMonthly) {
  function trafficPage(kind) {
    try { return read(`repos/${repo}/traffic/popular/${kind}`); }
    catch { return null; }
  }
  const npm = {};
  for (const name of PACKAGES) npm[name] = await downloads(name);
  const info = read(`repos/${repo}`);
  const issues = read(`search/issues?q=${encodeURIComponent(`repo:${repo} is:issue is:open`)}&per_page=1`);
  const pulls = read(`search/issues?q=${encodeURIComponent(`repo:${repo} is:pr is:open`)}&per_page=1`);
  let traffic = null;
  try {
    const views = read(`repos/${repo}/traffic/views`);
    const clones = read(`repos/${repo}/traffic/clones`);
    traffic = { views: views.count, viewUniques: views.uniques, clones: clones.count, cloneUniques: clones.uniques };
  } catch {
    traffic = null;
  }
  return {
    period: "last-month",
    referrers: trafficPage("referrers"),
    paths: trafficPage("paths"),
    date: new Date().toISOString().slice(0, 10),
    repo,
    npm,
    github: {
      stars: info.stargazers_count,
      forks: info.forks_count,
      openIssues: issues.total_count,
      openPullRequests: pulls.total_count,
      discussions: info.has_discussions,
    },
    traffic,
  };
}

export function parseArgs(argv) {
  const options = { repo: DEFAULT_REPO, out: DEFAULT_OUT, write: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--no-write") options.write = false;
    else if (["--activations", "--interviews", "--pilots", "--minutes"].includes(arg)) {
      const value = argv[++i];
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error(`Invalid count for ${arg}`);
      options.manual ??= {};
      options.manual[arg.slice(2)] = Number(value);
    }
    else if ((arg === "--repo" || arg === "--out") && argv[i + 1]) options[arg.slice(2)] = argv[++i];
    else throw new Error(`unknown or incomplete argument: ${arg}`);
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(options.repo)) throw new Error(`--repo must be owner/name, not ${options.repo}`);
  return options;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`funnel-snapshot: ${error.message}`);
    console.error("usage: node scripts/funnel-snapshot.mjs [--repo owner/name] [--out <file>] [--no-write] [--activations N] [--interviews N] [--pilots N] [--minutes N]");
    process.exit(2);
  }
  try {
    const previous = lastSnapshot(options.out);
    const current = await collect(options.repo);
    current.manual = options.manual ?? {};
    console.log(renderReport(current, previous));
    if (options.write) {
      fs.mkdirSync(path.dirname(options.out), { recursive: true });
      fs.appendFileSync(options.out, `${JSON.stringify(current)}\n`);
      console.log(`\nAppended to ${path.relative(process.cwd(), options.out) || options.out}.`);
    }
  } catch (error) {
    console.error(`funnel-snapshot: ${error.message}`);
    process.exit(1);
  }
}

// Only run when invoked as a script; the regression test imports the helpers.
const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href;
if (isMain) await main();
