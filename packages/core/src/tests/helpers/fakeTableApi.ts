// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-15: a fake ServiceNow Table API for end-to-end tests that drive the built
// CLI binary as a child process. The CLI always talks `https://<instance>/`, so
// the fake serves HTTPS with a throwaway self-signed certificate (made with
// openssl, as the mcp-server auth tests do); the child trusts it through
// NODE_EXTRA_CA_CERTS. Every request is kept in a journal, so a test can assert
// the exact set of writes a command sent — and that a refused run sent none.
import { execFileSync } from "child_process";
import fs from "fs";
import https from "https";
import { AddressInfo } from "net";
import os from "os";
import path from "path";

export type JournalEntry = { method: string; path: string; query: string };

/** One instance record the fake knows: its table, sys_id and owning scope. */
export type FakeRecord = { table: string; sysId: string; scopeId: string };

export type FakeTableApi = {
  /** `127.0.0.1:<port>`, the value for SN_INSTANCE. */
  instance: string;
  /** Path of the certificate the child must trust (NODE_EXTRA_CA_CERTS). */
  caPath: string;
  journal: JournalEntry[];
  /** `table/sys_id` of every record still on the fake instance. */
  remaining: () => string[];
  /** The journal's writes (everything but GET), as `METHOD table/sys_id`. */
  writes: () => string[];
  close: () => Promise<void>;
};

/** True when openssl can make the test certificate; tests skip otherwise. */
export const hasOpenssl = (): boolean => {
  try {
    execFileSync("openssl", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

const TABLE_PREFIX = "/api/now/table/";

/**
 * Start the fake. The session user works in `scope` (sys_id `scopeId`), so the
 * CLI's scope check passes; `records` answer the per-record scope GET of
 * `push --prune`, accept a PATCH and disappear when DELETEd. Anything else answers an empty
 * result, so an unexpected request shows up in the journal, not as a crash.
 */
export const startFakeTableApi = async (options: {
  scope: string;
  scopeId: string;
  records: FakeRecord[];
}): Promise<FakeTableApi> => {
  const certDir = fs.mkdtempSync(path.join(os.tmpdir(), "syncrona-e2e-cert-"));
  const keyPath = path.join(certDir, "key.pem");
  const caPath = path.join(certDir, "cert.pem");
  execFileSync(
    "openssl",
    [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-keyout", keyPath, "-out", caPath, "-days", "1",
      "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
    ],
    { stdio: "ignore" }
  );

  const records = new Map(options.records.map((r) => [`${r.table}/${r.sysId}`, r]));
  const journal: JournalEntry[] = [];

  const server = https.createServer(
    { key: fs.readFileSync(keyPath), cert: fs.readFileSync(caPath) },
    (req, res) => {
      const url = new URL(req.url || "/", "https://127.0.0.1");
      journal.push({ method: req.method || "", path: url.pathname, query: url.search });
      const respond = (status: number, payload?: unknown) => {
        res.statusCode = status;
        if (payload === undefined) return res.end();
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(payload));
      };
      // Drain any body before answering; the fake never needs it.
      req.resume();
      req.on("end", () => {
        if (!url.pathname.startsWith(TABLE_PREFIX)) return respond(404, { error: { message: "Not found" } });
        const [table, sysId] = url.pathname.slice(TABLE_PREFIX.length).split("/").map(decodeURIComponent);
        if (sysId !== undefined) {
          const record = records.get(`${table}/${sysId}`);
          if (!record) return respond(404, { error: { message: "No Record found" } });
          if (req.method === "DELETE") {
            records.delete(`${table}/${sysId}`);
            return respond(204);
          }
          if (req.method === "GET" || req.method === "PATCH") {
            return respond(200, { result: { sys_id: record.sysId, sys_scope: record.scopeId } });
          }
          return respond(405, { error: { message: "Not allowed" } });
        }
        if (req.method !== "GET") return respond(405, { error: { message: "Not allowed" } });
        if (table === "sys_user") return respond(200, { result: [{ sys_id: "e2e-user" }] });
        if (table === "sys_user_preference") return respond(200, { result: [{ value: options.scopeId }] });
        if (table === "sys_scope") {
          return respond(200, { result: [{ sys_id: options.scopeId, scope: options.scope }] });
        }
        return respond(200, { result: [] });
      });
    }
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    instance: `127.0.0.1:${port}`,
    caPath,
    journal,
    remaining: () => [...records.keys()].sort(),
    writes: () =>
      journal
        .filter((entry) => entry.method !== "GET")
        .map((entry) => `${entry.method} ${entry.path.slice(TABLE_PREFIX.length)}`)
        .sort(),
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(certDir, { recursive: true, force: true });
    },
  };
};
