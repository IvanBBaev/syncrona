// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-15: end-to-end tests of the destructive paths. The unit suites pin
// `push --prune` and `repair --apply --prune` with mocked clients, config and
// git; here the BUILT CLI binary runs as a child process in a real git
// repository, against a fake Table API over a real HTTPS socket, so the
// wiring between the guards, git and the client is what is under test. Each
// case asserts the exact set of writes the instance received — or that a
// refused run sent none at all.
import { execFile } from "child_process";
import { existsSync } from "fs";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { commitAll, git, initRepo } from "./helpers/gitFixture.js";
import { FakeTableApi, FakeUpdateSet, hasOpenssl, startFakeTableApi } from "./helpers/fakeTableApi.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(__dirname, "../../dist/index.js");
// Native Windows is unsupported by design (check-env points at WSL), and
// without openssl there is no certificate for the HTTPS fake. A missing dist
// under CI is a broken build order, not a reason to skip: that fails below.
const describeIfReady =
  existsSync(CLI) && hasOpenssl() && process.platform !== "win32" ? describe : describe.skip;

if (process.env.CI === "true" && !existsSync(CLI)) {
  it("needs the built CLI under CI", () => {
    throw new Error(`${CLI} is missing: build the core package before its tests.`);
  });
}

const SCOPE = "x_e2e_prune";
const SCOPE_ID = "5".repeat(32);
const OTHER_SCOPE_ID = "6".repeat(32);
const TABLE = "sys_script_include";

/** A 32-hex sys_id that differs per record index. */
const sysIdOf = (index: number): string => index.toString(16).padStart(32, "0");
const nameOf = (index: number): string => `Include${index}`;
const scriptPath = (dir: string, index: number): string =>
  path.join(dir, "src", TABLE, nameOf(index), "script.js");

type CliResult = { code: number; output: string };

/**
 * A downloaded project of `count` script includes, committed to git: the
 * config, the manifest and one `script.js` per record.
 */
const makeProject = (count: number): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "syncrona-e2e-prune-"));
  fs.writeFileSync(path.join(dir, "sync.config.js"), "module.exports = { sourceDirectory: 'src' };\n");
  const records: Record<string, unknown> = {};
  for (let i = 1; i <= count; i += 1) {
    records[nameOf(i)] = { name: nameOf(i), sys_id: sysIdOf(i), files: [{ name: "script", type: "js" }] };
    fs.mkdirSync(path.dirname(scriptPath(dir, i)), { recursive: true });
    fs.writeFileSync(scriptPath(dir, i), `// ${nameOf(i)}\n`);
  }
  const manifest = { scope: SCOPE, scopeId: SCOPE_ID, tables: { [TABLE]: { records } } };
  fs.writeFileSync(path.join(dir, "sync.manifest.json"), JSON.stringify(manifest, null, 2));
  initRepo(dir);
  return dir;
};

const manifestSysIds = (dir: string): string[] => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "sync.manifest.json"), "utf8"));
  return Object.values(manifest.tables[TABLE].records as Record<string, { sys_id: string }>)
    .map((record) => record.sys_id)
    .sort();
};

describeIfReady("CLI e2e: destructive paths (dist binary, fake HTTPS instance)", () => {
  const cleanup: string[] = [];
  let api: FakeTableApi | undefined;
  let home: string;

  beforeAll(() => {
    // An empty HOME keeps the developer's stored instances and state out of the run.
    home = fs.mkdtempSync(path.join(os.tmpdir(), "syncrona-e2e-home-"));
    cleanup.push(home);
  });

  afterEach(async () => {
    await api?.close();
    api = undefined;
  });

  afterAll(() => {
    for (const dir of cleanup) fs.rmSync(dir, { recursive: true, force: true });
  });

  const project = (count: number): string => {
    const dir = makeProject(count);
    cleanup.push(dir);
    return dir;
  };

  /** Start the fake with every record of a `count`-record project in scope. */
  const instance = async (
    count: number,
    overrides: Record<number, string> = {},
    updateSet?: FakeUpdateSet
  ) => {
    const records = Array.from({ length: count }, (_, k) => ({
      table: TABLE,
      sysId: sysIdOf(k + 1),
      scopeId: overrides[k + 1] ?? SCOPE_ID,
    }));
    api = await startFakeTableApi({ scope: SCOPE, scopeId: SCOPE_ID, records, updateSet });
    return api;
  };

  const runCli = (args: string[], cwd: string): Promise<CliResult> =>
    new Promise((resolve) => {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        SYNCRONA_NO_UPDATE_NOTIFIER: "1",
        CI: "1",
        SN_INSTANCE: api?.instance ?? "127.0.0.1:9",
        SN_USER: "e2e",
        SN_PASSWORD: "e2e-not-a-secret",
        NODE_EXTRA_CA_CERTS: api?.caPath ?? "",
      };
      // The bootstrap exits early under jest — the child must look like a
      // regular CLI invocation.
      delete env.JEST_WORKER_ID;
      execFile(process.execPath, [CLI, ...args], { cwd, env, timeout: 60000 }, (err, stdout, stderr) => {
        const code =
          err && typeof (err as { code?: unknown }).code === "number"
            ? ((err as { code?: number }).code as number)
            : err
              ? 1
              : 0;
        resolve({ code, output: String(stdout) + String(stderr) });
      });
    });

  const deleteRecords = (dir: string, indexes: number[]) => {
    for (const i of indexes) fs.rmSync(path.dirname(scriptPath(dir, i)), { recursive: true });
  };

  /**
   * The CI shape: the deletion is a commit, and `--diff HEAD~1` names it.
   * `--diff` reads commits (`<ref>...`), never the working tree.
   */
  const commitDeletion = (dir: string, indexes: number[]) => {
    deleteRecords(dir, indexes);
    commitAll(dir, "delete records");
  };

  /** Record the baselines a download from `fake` would have written. */
  const pulledFrom = (dir: string, fake: FakeTableApi) => {
    const manifestPath = path.join(dir, "sync.manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.baselineInstance = fake.instance;
    for (const record of Object.values(manifest.tables[TABLE].records as Record<string, { sys_id: string }>)) {
      Object.assign(record, { sys_mod_count: fake.modCount(TABLE, record.sys_id) });
    }
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    commitAll(dir, "pull");
  };

  it.each([["refresh"], ["push", "--ci", "--force"], ["init", "--new", "--scope", "global", "--name", "App"]])(
    "rejects a global project before %s contacts the instance", async (...args) => {
      const dir = project(1);
      const fake = await instance(1);
      const file = path.join(dir, "sync.manifest.json");
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.writeFileSync(file, JSON.stringify({ ...data, scope: " Global " }));
      const result = await runCli(args, dir);
      expect(result.output).toContain('Unsupported project scope "global"');
      expect(result.code).toBe(1);
      expect(fake.journal).toEqual([]);
    }, 90000
  );

  describe("push --prune", () => {
    it("refuses a legacy manifest without a baseline", async () => {
      const dir = project(3);
      const fake = await instance(3);
      commitDeletion(dir, [2]);
      const res = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1"], dir);
      expect(res.code).toBe(1);
      expect(res.output).toContain("no comparable sys_mod_count");
      expect(fake.writes()).toEqual([]);
    }, 90000);

    it("deletes exactly the records whose files git shows deleted, and drops them from the manifest", async () => {
      const dir = project(12);
      const fake = await instance(12);
      pulledFrom(dir, fake);
      commitDeletion(dir, [3, 7]);

      const res = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1"], dir);

      expect(res.code).toBe(0);
      expect(fake.writes()).toEqual([
        `DELETE ${TABLE}/${sysIdOf(3)}`,
        `DELETE ${TABLE}/${sysIdOf(7)}`,
      ]);
      expect(fake.remaining()).toHaveLength(10);
      expect(manifestSysIds(dir)).not.toContain(sysIdOf(3));
      expect(manifestSysIds(dir)).not.toContain(sysIdOf(7));
      expect(manifestSysIds(dir)).toHaveLength(10);
    }, 90000);

    it("with a target path, deletes only what git shows deleted in the working tree, never a merely absent file", async () => {
      const dir = project(12);
      const fake = await instance(12);
      pulledFrom(dir, fake);
      // Record 4's file was never committed: it is absent, not deleted.
      fs.rmSync(scriptPath(dir, 4));
      git(dir, "rm", "-q", "--cached", path.relative(dir, scriptPath(dir, 4)));
      commitAll(dir, "untrack include 4");
      deleteRecords(dir, [5]);

      const res = await runCli(["push", path.join("src", TABLE), "--prune", "--ci"], dir);

      expect(res.code).toBe(0);
      // A target also pushes the files that remain under it: one PATCH each.
      const writes = fake.writes();
      expect(writes.filter((w) => w.startsWith("DELETE"))).toEqual([`DELETE ${TABLE}/${sysIdOf(5)}`]);
      expect(writes.filter((w) => w.startsWith("PATCH"))).toHaveLength(10);
      expect(writes.some((w) => w.endsWith(sysIdOf(4)))).toBe(false);
      expect(manifestSysIds(dir)).toContain(sysIdOf(4));
    }, 90000);

    it("refuses a record owned by another scope and sends no DELETE for it", async () => {
      const dir = project(12);
      const fake = await instance(12, { 9: OTHER_SCOPE_ID });
      pulledFrom(dir, fake);
      commitDeletion(dir, [2, 9]);

      const res = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1"], dir);

      expect(fake.writes()).toEqual([]);
      expect(manifestSysIds(dir)).toContain(sysIdOf(2));
      expect(manifestSysIds(dir)).toContain(sysIdOf(9));
      expect(res.code).toBe(1);
    }, 90000);

    it("--dry-run reads the plan and sends no write", async () => {
      const dir = project(12);
      const fake = await instance(12);
      pulledFrom(dir, fake);
      deleteRecords(dir, [3, 7]);

      const res = await runCli(["push", "--prune", "--dry-run", "--ci"], dir);

      expect(res.code).toBe(0);
      expect(fake.writes()).toEqual([]);
      expect(res.output).toContain(sysIdOf(3));
      expect(manifestSysIds(dir)).toHaveLength(12);
    }, 90000);

    it("--ci without a scope is refused before any instance read of a record", async () => {
      const dir = project(12);
      const fake = await instance(12);
      pulledFrom(dir, fake);
      deleteRecords(dir, [3]);

      const res = await runCli(["push", "--prune", "--ci"], dir);

      expect(res.code).toBe(1);
      expect(res.output).toContain("Refusing to prune under --ci without a scope");
      expect(fake.writes()).toEqual([]);
      expect(fake.journal.some((entry) => entry.path.includes(`/${TABLE}/`))).toBe(false);
      expect(manifestSysIds(dir)).toHaveLength(12);
    }, 90000);

    it("refuses a mass delete and sends nothing; --allow-mass-delete lets it through", async () => {
      const dir = project(12);
      const fake = await instance(12);
      pulledFrom(dir, fake);
      // 6 of 12 records (50%) is over the 20% share limit.
      const doomed = [1, 2, 3, 4, 5, 6];
      commitDeletion(dir, doomed);

      const refused = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1"], dir);

      expect(refused.code).toBe(1);
      expect(refused.output).toContain("mass-delete limit");
      expect(fake.writes()).toEqual([]);
      expect(manifestSysIds(dir)).toHaveLength(12);

      const allowed = await runCli(
        ["push", "--prune", "--ci", "--diff", "HEAD~1", "--allow-mass-delete"],
        dir
      );

      expect(allowed.code).toBe(0);
      expect(fake.writes()).toEqual(doomed.map((i) => `DELETE ${TABLE}/${sysIdOf(i)}`));
      expect(manifestSysIds(dir)).toHaveLength(6);
    }, 120000);
  });

  describe("push conflict and scope check (ER-07)", () => {
    const baselineOf = (dir: string, index: number): number | undefined => {
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, "sync.manifest.json"), "utf8"));
      return manifest.tables[TABLE].records[nameOf(index)].sys_mod_count;
    };
    const target = path.join("src", TABLE);

    it("refuses a record saved on the instance since the pull, pushes the rest, and moves their baseline", async () => {
      const dir = project(3);
      const fake = await instance(3);
      pulledFrom(dir, fake);
      fake.editOnInstance(TABLE, sysIdOf(2));

      const res = await runCli(["push", target, "--ci"], dir);

      expect(res.code).not.toBe(0);
      expect(res.output).toContain("refusing to overwrite");
      expect(fake.writes()).toEqual([`PATCH ${TABLE}/${sysIdOf(1)}`, `PATCH ${TABLE}/${sysIdOf(3)}`]);
      expect(fs.readFileSync(scriptPath(dir, 2), "utf8")).toBe(`// ${nameOf(2)}\n`);
      // The push's own saves are the new baselines, so pushing again is no conflict.
      expect(baselineOf(dir, 1)).toBe(2);
      expect(baselineOf(dir, 2)).toBe(1);
    }, 90000);

    it("--force overwrites the instance's change and records the save it made", async () => {
      const dir = project(2);
      const fake = await instance(2);
      pulledFrom(dir, fake);
      fake.editOnInstance(TABLE, sysIdOf(1));

      const res = await runCli(["push", target, "--ci", "--force"], dir);

      expect(res.code).toBe(0);
      expect(fake.writes()).toEqual([`PATCH ${TABLE}/${sysIdOf(1)}`, `PATCH ${TABLE}/${sysIdOf(2)}`]);
      expect(baselineOf(dir, 1)).toBe(3);
      expect(fake.modCount(TABLE, sysIdOf(1))).toBe(3);
    }, 90000);

    // ER-54 (CORE-02): a prune reads the record back like a PATCH does, so a
    // record someone saved since the pull is not deleted under them.
    it("refuses to prune a record saved on the instance since the pull; --force deletes it", async () => {
      const dir = project(3);
      const fake = await instance(3);
      pulledFrom(dir, fake);
      fake.editOnInstance(TABLE, sysIdOf(2));
      commitDeletion(dir, [2]);

      const refused = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1"], dir);

      expect(refused.code).not.toBe(0);
      expect(refused.output).toContain("refusing to delete");
      expect(fake.writes()).toEqual([]);
      expect(manifestSysIds(dir)).toContain(sysIdOf(2));

      const forced = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1", "--force"], dir);

      expect(forced.code).toBe(0);
      expect(fake.writes()).toEqual([`DELETE ${TABLE}/${sysIdOf(2)}`]);
      expect(manifestSysIds(dir)).not.toContain(sysIdOf(2));
    }, 120000);

    // ER-54 (CORE-01): the read-back of the PATCHes runs before the DELETEs, and
    // a push that refuses a record deletes nothing in the same run.
    it("holds every delete back when the same push refuses a record", async () => {
      const dir = project(3);
      const fake = await instance(3);
      pulledFrom(dir, fake);
      fake.editOnInstance(TABLE, sysIdOf(1));
      fs.writeFileSync(scriptPath(dir, 1), `// ${nameOf(1)} edited\n`);
      deleteRecords(dir, [3]);
      commitAll(dir, "edit one record and delete another");

      const res = await runCli(["push", "--prune", "--ci", "--diff", "HEAD~1"], dir);

      expect(res.code).not.toBe(0);
      expect(res.output).toContain("refusing to overwrite");
      expect(res.output).toContain("held back: the push refused 1 record(s)");
      expect(fake.writes().filter((w) => w.startsWith("DELETE"))).toEqual([]);
      expect(manifestSysIds(dir)).toContain(sysIdOf(3));
    }, 90000);

    it("never writes a record that moved to another scope, even with --force", async () => {
      const dir = project(2);
      const fake = await instance(2, { 2: OTHER_SCOPE_ID });
      pulledFrom(dir, fake);

      const res = await runCli(["push", target, "--ci", "--force"], dir);

      expect(res.code).not.toBe(0);
      expect(res.output).toContain("belongs to scope");
      expect(fake.writes()).toEqual([`PATCH ${TABLE}/${sysIdOf(1)}`]);
    }, 90000);
  });

  describe("deploy --ci", () => {
    const built = () => {
      const dir = project(1);
      fs.cpSync(path.join(dir, "src"), path.join(dir, "build"), { recursive: true });
      return dir;
    };

    it("refuses Default before writing and releases the lock", async () => {
      const dir = built();
      const fake = await instance(1, {}, { isDefault: true });
      pulledFrom(dir, fake);
      const res = await runCli(["deploy", "--ci"], dir);
      expect(res.output).toContain("Deploy refused");
      expect(res.code).toBe(1);
      expect(fake.writes()).toEqual([]);
      expect(fs.existsSync(path.join(dir, "sync.collaboration.lock.json"))).toBe(false);
    }, 90000);

    it("advances the baseline and refuses a subsequent external edit", async () => {
      const dir = built();
      const fake = await instance(1);
      pulledFrom(dir, fake);
      const first = await runCli(["deploy", "--ci"], dir);
      expect(first.output).toContain(`Deploy target: ${fake.instance}`);
      expect(first.code).toBe(0);
      expect((await runCli(["deploy", "--ci"], dir)).code).toBe(0);
      fake.editOnInstance(TABLE, sysIdOf(1));
      const refused = await runCli(["deploy", "--ci"], dir);
      expect(refused.output).toContain("refusing to overwrite");
      expect(refused.code).toBe(1);
      expect(fake.writes()).toEqual(Array(2).fill(`PATCH ${TABLE}/${sysIdOf(1)}`));
    }, 90000);
  });

  it("writes a private report and refuses to overwrite an existing one", async () => {
    const dir = project(1);
    const fake = await instance(1);
    pulledFrom(dir, fake);
    const args = ["push", path.join("src", TABLE), "--ci", "--report", "result.json"];
    const first = await runCli(args, dir);
    expect(first.code).toBe(0);
    const file = path.join(dir, "result.json");
    const report = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(report.records[0]).toMatchObject({ method: "PATCH", table: TABLE, sysId: sysIdOf(1), outcome: "accepted" });
    expect(fs.statSync(file).mode & 0o077).toBe(0);
    expect((await runCli(args, dir)).code).toBe(1);
    expect(fake.writes()).toHaveLength(1);
  }, 90000);

  describe("push update-set check", () => {
    const target = path.join("src", TABLE);

    it("refuses to capture into the Default update set and writes nothing", async () => {
      const dir = project(1);
      const fake = await instance(1, {}, { isDefault: true });

      const res = await runCli(["push", target, "--ci"], dir);

      expect(res.code).not.toBe(0);
      expect(res.output).toContain("Push refused");
      expect(res.output).toContain("--allow-default-update-set");
      expect(fake.writes()).toEqual([]);
    }, 90000);

    it("--allow-default-update-set lets the push capture into the Default set", async () => {
      const dir = project(1);
      const fake = await instance(1, {}, { isDefault: true });

      const res = await runCli(["push", target, "--ci", "--allow-default-update-set"], dir);

      expect(res.code).toBe(0);
      expect(res.output).toContain('Selected update set "E2E" (e2e-update-set)');
      expect(fake.writes()).toEqual([`PATCH ${TABLE}/${sysIdOf(1)}`]);
    }, 90000);

    it("never captures into another application's update set, even with the flag", async () => {
      const dir = project(1);
      const fake = await instance(1, {}, { application: OTHER_SCOPE_ID });

      const res = await runCli(["push", target, "--ci", "--allow-default-update-set"], dir);

      expect(res.code).not.toBe(0);
      expect(res.output).toContain("belongs to application");
      expect(fake.writes()).toEqual([]);
    }, 90000);
  });

  describe("repair --apply --prune", () => {
    /**
     * Two orphans. Record 2 left the manifest (a refresh after the record was
     * deleted on the instance) while git still holds its file committed and
     * unchanged, so it is prunable. `Draft` is new local work no manifest ever
     * mapped, and is kept.
     */
    const withOrphans = (dir: string) => {
      const manifestPath = path.join(dir, "sync.manifest.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      delete manifest.tables[TABLE].records[nameOf(2)];
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
      const committed = scriptPath(dir, 2);
      const uncommitted = path.join(dir, "src", TABLE, "Draft", "script.js");
      fs.mkdirSync(path.dirname(uncommitted), { recursive: true });
      fs.writeFileSync(uncommitted, "// new local work\n");
      return { committed, uncommitted };
    };

    it("allows only local inspection of a global manifest", async () => {
      const dir = project(3);
      const fake = await instance(3);
      const { committed, uncommitted } = withOrphans(dir);
      const file = path.join(dir, "sync.manifest.json");
      const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.writeFileSync(file, JSON.stringify({ ...manifest, scope: " Global " }));
      const args = ["repair", "--apply", "--prune", "--ci"];
      const report = await runCli([...args, "--dry-run"], dir);
      expect(report.code).toBe(0);
      expect(report.output).toContain(path.join(TABLE, nameOf(2), "script.js"));
      const result = await runCli(args, dir);
      expect(result.code).toBe(1);
      expect(result.output).toContain('Unsupported project scope "global"');
      expect(existsSync(committed)).toBe(true);
      expect(existsSync(uncommitted)).toBe(true);
      expect(fake.journal).toEqual([]);
    }, 90000);

    it("--dry-run names the orphans and deletes nothing", async () => {
      const dir = project(3);
      const fake = await instance(3);
      const { committed, uncommitted } = withOrphans(dir);

      const res = await runCli(["repair", "--apply", "--prune", "--dry-run"], dir);

      expect(res.code).toBe(0);
      expect(res.output).toContain(path.join(TABLE, nameOf(2), "script.js"));
      expect(existsSync(committed)).toBe(true);
      expect(existsSync(uncommitted)).toBe(true);
      expect(fake.writes()).toEqual([]);
    }, 90000);

    it("deletes only the orphan git holds committed and unchanged", async () => {
      const dir = project(3);
      const fake = await instance(3);
      const { committed, uncommitted } = withOrphans(dir);

      const res = await runCli(["repair", "--apply", "--prune", "--ci"], dir);

      expect(res.output).toContain("Pruned 1 orphan file(s).");
      expect(existsSync(committed)).toBe(false);
      expect(existsSync(uncommitted)).toBe(true);
      // Every tracked record's file is still in place, and the instance was never written.
      for (const i of [1, 3]) expect(existsSync(scriptPath(dir, i))).toBe(true);
      expect(fake.writes()).toEqual([]);
      // git can restore what was pruned.
      git(dir, "checkout", "HEAD", "--", path.relative(dir, committed));
      expect(existsSync(committed)).toBe(true);
    }, 90000);
  });
});
