#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-11 / D3 — Developer Certificate of Origin check for pull requests.
//
// Every commit a pull request adds must carry a `Signed-off-by:` trailer whose
// e-mail matches the commit author (`git commit -s` writes it). Merge commits
// and commits authored by GitHub bot accounts (Dependabot and the like) are
// exempt: a bot cannot certify origin, and its changes are reviewed instead.
//
// Usage (in CI, from the checkout, with the full history):
//   node scripts/check-dco.mjs <base>..<head>
// git runs in the current directory.
// It exits 1 with one line per commit that is not signed off, and 2 on a usage
// error.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SIGN_OFF = /^Signed-off-by:\s*(.+?)\s*<([^>]+)>\s*$/gim;

/** True for GitHub App and bot accounts, which cannot sign the DCO. */
export function isBot(email) {
  return /\[bot\]@users\.noreply\.github\.com$/i.test(email);
}

/** The e-mails of every `Signed-off-by:` trailer in a commit message, lowercased. */
export function signOffEmails(message) {
  return [...message.matchAll(SIGN_OFF)].map((match) => match[2].trim().toLowerCase());
}

/**
 * Returns one problem per commit that needs a sign-off and lacks one; an empty
 * list means the range passes. Each commit is `{ sha, authorName, authorEmail,
 * parents, message }`.
 */
export function checkCommits(commits) {
  const problems = [];
  for (const commit of commits) {
    if (commit.parents.length > 1 || isBot(commit.authorEmail)) continue;
    const emails = signOffEmails(commit.message);
    const subject = commit.message.split("\n", 1)[0];
    const label = `${commit.sha.slice(0, 12)} "${subject}"`;
    if (emails.length === 0) {
      problems.push(`${label} has no Signed-off-by trailer`);
    } else if (!emails.includes(commit.authorEmail.toLowerCase())) {
      problems.push(`${label} is signed off, but not by its author <${commit.authorEmail}>`);
    }
  }
  return problems;
}

/** Reads the commits of a `base..head` range with git. */
export function readCommits(range, cwd = repoRoot) {
  const raw = execFileSync("git", ["log", "--format=%H%x00%an%x00%ae%x00%P%x00%B%x1e", range], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return raw
    .split("\x1e")
    .map((entry) => entry.replace(/^\n/, ""))
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [sha, authorName, authorEmail, parents, message] = entry.split("\x00");
      return { sha, authorName, authorEmail, parents: parents.split(" ").filter(Boolean), message: message ?? "" };
    });
}

function main() {
  const range = process.argv[2];
  if (!range || !range.includes("..")) {
    console.error("usage: node scripts/check-dco.mjs <base>..<head>");
    process.exit(2);
  }
  const commits = readCommits(range, process.cwd());
  const problems = checkCommits(commits);
  if (problems.length > 0) {
    console.error("check-dco: these commits are not signed off (see CONTRIBUTING.md, Developer Certificate of Origin):");
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("Fix: git rebase --signoff <base> and force-push the branch.");
    process.exit(1);
  }
  console.log(`check-dco: ${commits.length} commit(s) in ${range} pass.`);
}

// Only run when invoked as a script; the regression test imports `checkCommits`.
const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href;
if (isMain) main();
