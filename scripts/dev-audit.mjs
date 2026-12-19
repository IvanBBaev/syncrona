// SPDX-License-Identifier: GPL-3.0-or-later
// Annotate npm's informational report only. The two blocking audits run independently.
import { readFileSync } from "node:fs";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const advisory = /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/;
const eligible = (severity) => severity === "low" || severity === "moderate";

function classify(report, packages, entries, today) {
  const findings = report?.vulnerabilities;
  if (report?.auditReportVersion !== 2 || report.error || !findings || typeof findings !== "object" || Array.isArray(findings)) {
    throw new Error("Expected npm audit JSON v2 with vulnerabilities");
  }
  if (!Array.isArray(entries)) throw new Error("Expected a dev audit allowlist array");
  const pending = new Map();
  for (const { name, id, expires, reason } of entries) {
    const key = name + " " + id;
    if (typeof name !== "string" || !name.trim() || typeof id !== "string" || !advisory.test(id) || pending.has(key) ||
        typeof reason !== "string" || !reason.trim() || typeof expires !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(expires) ||
        !Number.isFinite(Date.parse(expires)) || new Date(expires).toISOString().slice(0, 10) !== expires) {
      throw new Error("Invalid or duplicate dev advisory entry " + JSON.stringify(key));
    }
    pending.set(key, expires);
  }

  let attention = false;
  for (const [name, finding] of Object.entries(findings)) {
    // Strings in via are dependency paths, not separate advisory identities.
    if (!Array.isArray(finding.via) || !finding.via.length) throw new Error("Missing advisory chain");
    const direct = finding.via.filter((item) => typeof item !== "string");
    if (!direct.length) {
      console.log("INDIRECT", JSON.stringify(name));
      continue;
    }
    const dev = Array.isArray(finding.nodes) && finding.nodes.length > 0 &&
      finding.nodes.every((node) => packages[node]?.dev === true);
    for (const item of direct) {
      const id = item.url?.match(/^https:\/\/github\.com\/advisories\/(GHSA-[a-z0-9-]+)$/)?.[1];
      const key = name + " " + id;
      const expires = pending.get(key);
      const allowed = expires && dev && finding.name === name && item.dependency === name && item.name === name &&
        eligible(finding.severity) && eligible(item.severity);
      if (allowed) pending.delete(key);
      const status = !allowed ? "UNEXPECTED" : expires <= today ? "EXPIRED" : "ACKNOWLEDGED";
      console.log(status, JSON.stringify({ name, advisory: id ?? item.source, expires }));
      if (status !== "ACKNOWLEDGED") attention = true;
    }
  }
  for (const [key, expires] of pending) console.log(expires <= today ? "EXPIRED" : "STALE", JSON.stringify(key));
  return attention || pending.size > 0;
}

try {
  const report = read(0);
  // Preserve all npm details, including transitive paths and remediation advice.
  console.log("npm audit", JSON.stringify(report));
  const packages = read(new URL("../package-lock.json", import.meta.url)).packages;
  const entries = read(new URL("./dev-audit-allowlist.json", import.meta.url));
  if (classify(report, packages, entries, new Date().toISOString().slice(0, 10))) process.exitCode = 1;
} catch (error) {
  console.error("Dev audit unavailable:", error.message);
  process.exitCode = 2;
}
