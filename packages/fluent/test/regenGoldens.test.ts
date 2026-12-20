// SPDX-License-Identifier: GPL-3.0-or-later
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const source = path.join(__dirname, "../scripts/regen-goldens.mjs");

test("each buildable golden has a traceable SDK stamp", () => {
  const fixtures = path.join(__dirname, "fixtures");
  const projects = fs.readdirSync(fixtures).filter((name) => fs.existsSync(path.join(fixtures, name, "project")));
  expect(projects.length).toBeGreaterThan(0);
  for (const project of projects) {
    const dir = path.join(fixtures, project);
    const stamp = JSON.parse(fs.readFileSync(path.join(dir, "sdk-version.json"), "utf8"));
    expect(stamp.sdkVersion).toMatch(/^(4\.13\.x|\d+\.\d+\.\d+)$/);
    if (stamp.evidence !== "now-sdk build") {
      const evidence = fs.readFileSync(path.resolve(dir, stamp.evidence), "utf8");
      expect(evidence).toContain(stamp.sdkVersion.replace(/\.x$/, ""));
    }
  }
});

describe("offline SDK regeneration", () => {
  let root: string;
  const file = (name: string) => path.join(root, name);
  function put(name: string, value: string) {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), value);
  }
  const fixture = "test/fixtures/batch1";
  const xml = fixture + "/expected/update/row.xml";
  const stamp = fixture + "/sdk-version.json";
  const run = (...args: string[]) => spawnSync(process.execPath, [
    file("scripts/regen-goldens.mjs"), "--sdk-dir", file("sdk"), ...args,
  ], { encoding: "utf8" });

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "regen-test-"));
    put("scripts/regen-goldens.mjs", fs.readFileSync(source, "utf8"));
    put("sdk/package.json", JSON.stringify({ name: "@servicenow/sdk", version: "4.13.10", bin: { "now-sdk": "build.js" } }));
    put("sdk/build.js", [
      'const fs = require("node:fs");',
      'if (fs.existsSync("fail")) process.exit(1);',
      'fs.mkdirSync("dist/app/update", { recursive: true });',
      'fs.writeFileSync("dist/app/update/row.xml", "<next/>");',
      'console.log("warning TS1: test");',
    ].join("\n"));
    put(fixture + "/project/now.config.json", "{}");
    put(fixture + "/build/probe-package.json", '{"devDependencies":{}}');
    put(fixture + "/expected/sdk-build.txt", "");
    put(xml, "<old/>");
    put(stamp, '{"sdkVersion":"4.13.9"}');
  });
  afterEach(() => fs.rmSync(root, { force: true, recursive: true }));

  it("rejects missing, floating, same, older and mismatched versions without modifying fixtures", () => {
    expect(run("--write").status).toBe(2);
    for (const version of ["latest", "4.13.9", "4.13.8", "4.14.0"]) {
      expect(run("--write", "--sdk", version).status).toBe(2);
    }
    expect(fs.readFileSync(file(xml), "utf8")).toBe("<old/>");
  });

  it("only updates XML, diagnostics and stamps on an explicit version bump", () => {
    const check = run("--check", "--sdk", "4.13.10");
    expect(check.status).toBe(1);
    expect(check.stdout).toContain("XML drift");
    expect(check.stdout).toContain("Diagnostics drift");
    expect(fs.readFileSync(file(xml), "utf8")).toBe("<old/>");
    expect(run("--write", "--sdk", "4.13.10").status).toBe(0);
    expect(fs.readFileSync(file(xml), "utf8")).toBe("<next/>");
    expect(JSON.parse(fs.readFileSync(file(stamp), "utf8")).sdkVersion).toBe("4.13.10");
    expect(run("--sdk", "4.13.10").status).toBe(0);
  });

  it("does not partially regenerate when a later build fails", () => {
    for (const name of ["second", "third"]) {
      put("test/fixtures/" + name + "/project/fail", "");
      put("test/fixtures/" + name + "/sdk-version.json", '{"sdkVersion":"4.13.x"}');
    }
    const result = run("--write", "--sdk", "4.13.10");
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("2 SDK build(s) failed");
    expect(fs.readFileSync(file(xml), "utf8")).toBe("<old/>");
    expect(JSON.parse(fs.readFileSync(file(stamp), "utf8")).sdkVersion).toBe("4.13.9");
  });
});
