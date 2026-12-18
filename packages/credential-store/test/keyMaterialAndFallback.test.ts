// SPDX-License-Identifier: GPL-3.0-or-later
import { randomBytes } from "crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import {
  rewrapLegacyCredentials,
  getStoreKey,
  getStoreKeySource,
  getMachineKey,
  clearStoreKeyCache,
  encrypt,
  saveCredentials,
  loadCredentials,
  loadCredentialsSync,
  getActiveInstanceSync,
  filenameToInstance,
  instanceToFilename,
  getSyncronaDir,
} from "../src/index";

// Exercises the key-material parser, the legacy-key decrypt fallback and the
// sync read fallbacks — all reached only indirectly through the public API, so
// the store directory is pinned to a throwaway temp home and the key source is
// driven by the env precedence.
const STORE_KEY = "SYNCRONA_STORE_KEY";
const USE_KEYCHAIN = "SYNCRONA_USE_KEYCHAIN";
let savedStoreKey: string | undefined;
let savedUseKeychain: string | undefined;
let tmpHome: string;
let homedirSpy: jest.SpyInstance;

beforeAll(() => {
  savedStoreKey = process.env[STORE_KEY];
  savedUseKeychain = process.env[USE_KEYCHAIN];
});

beforeEach(() => {
  clearStoreKeyCache();
  delete process.env[STORE_KEY];
  process.env[USE_KEYCHAIN] = "0"; // keep the keychain out of these tests
  tmpHome = mkdtempSync(path.join(os.tmpdir(), "sync-keymat-"));
  homedirSpy = jest.spyOn(os, "homedir").mockReturnValue(tmpHome);
});

afterEach(() => {
  homedirSpy.mockRestore();
  rmSync(tmpHome, { recursive: true, force: true });
  clearStoreKeyCache();
  if (savedStoreKey === undefined) delete process.env[STORE_KEY];
  else process.env[STORE_KEY] = savedStoreKey;
  if (savedUseKeychain === undefined) delete process.env[USE_KEYCHAIN];
  else process.env[USE_KEYCHAIN] = savedUseKeychain;
});

const credDir = () => path.join(getSyncronaDir(), "credentials");
const writeEncFile = (instance: string, plaintext: string) => {
  mkdirSync(credDir(), { recursive: true });
  writeFileSync(
    path.join(credDir(), instanceToFilename(instance)),
    encrypt(plaintext, getStoreKey())
  );
};

describe("key material parsing (via SYNCRONA_STORE_KEY)", () => {
  it("accepts a 32-byte base64 key", () => {
    const keyBuf = randomBytes(32);
    process.env[STORE_KEY] = keyBuf.toString("base64");
    clearStoreKeyCache();
    expect(getStoreKeySource()).toBe("env");
    expect(getStoreKey().equals(keyBuf)).toBe(true);
  });

  it("rejects a key that is neither 64-hex nor a 32-byte base64 blob", () => {
    process.env[STORE_KEY] = "definitely-too-short";
    clearStoreKeyCache();
    expect(() => getStoreKey()).toThrow(/32-byte key/);
  });
});

describe("getMachineKey", () => {
  it("still derives a 32-byte key when os.userInfo() throws", () => {
    const spy = jest.spyOn(os, "userInfo").mockImplementation(() => {
      throw new Error("no passwd entry");
    });
    expect(getMachineKey()).toHaveLength(32);
    spy.mockRestore();
  });
});

describe("filenameToInstance", () => {
  it("strips only the trailing .enc, not an embedded one", () => {
    expect(filenameToInstance("scope.enc.enc")).toBe("scope.enc");
  });
});

describe("instanceToFilename / filenameToInstance encoding", () => {
  it("round-trips instances containing filesystem-unsafe characters", () => {
    const names = [
      "dev12345.service-now.com",
      "https://dev12345.service-now.com", // full URL with ":" and "/"
      "tenant a", // space
      "a:b",
      "weird/inst",
    ];
    for (const name of names) {
      expect(filenameToInstance(instanceToFilename(name))).toBe(name);
    }
  });

  it("does not collapse distinct instances onto the same credential file", () => {
    // The old `replace(/[^a-zA-Z0-9.-]/g, "_")` mapped all three to "a_b.enc",
    // silently overwriting two of the three logins.
    const distinct = ["a:b", "a/b", "a b"];
    const files = distinct.map(instanceToFilename);
    expect(new Set(files).size).toBe(distinct.length);
  });

  it("keeps a plain host filename byte-identical to the legacy scheme (back-compat)", () => {
    // Hostnames use only [A-Za-z0-9.-], which encodeURIComponent leaves intact,
    // so credential files written under the old scheme still resolve unchanged.
    expect(instanceToFilename("dev12345.service-now.com")).toBe(
      "dev12345.service-now.com.enc"
    );
  });
});

describe("explicit machine-key migration", () => {
  it("fails closed until rewrapped and is idempotent", async () => {
    const INSTANCE = "legacy.service-now.com";
    await saveCredentials(INSTANCE, "admin", "legacy-pw");
    await expect(rewrapLegacyCredentials()).rejects.toThrow(/keychain/);
    process.env[STORE_KEY] = randomBytes(32).toString("hex");
    clearStoreKeyCache();
    expect(getStoreKeySource()).toBe("env");
    await expect(loadCredentials(INSTANCE)).rejects.toThrow();
    expect(loadCredentialsSync(INSTANCE)).toBeNull();
    expect(await rewrapLegacyCredentials()).toBe(1);
    expect(await rewrapLegacyCredentials()).toBe(0);
    const loaded = await loadCredentials(INSTANCE);
    expect(loaded).toEqual({
      instance: INSTANCE,
      user: "admin",
      password: "legacy-pw",
    });
  });
});

describe("loadCredentialsSync fallbacks", () => {
  beforeEach(() => {
    process.env[STORE_KEY] = "a".repeat(64);
    clearStoreKeyCache();
  });

  it("fills missing user/password with empty strings", () => {
    writeEncFile("partial.sn.com", JSON.stringify({ instance: "partial.sn.com" }));
    expect(loadCredentialsSync("partial.sn.com")).toEqual({
      instance: "partial.sn.com",
      user: "",
      password: "",
    });
  });

  it("falls back to the requested instance when the stored record omits it", () => {
    writeEncFile("noinst.sn.com", JSON.stringify({ user: "u", password: "p" }));
    expect(loadCredentialsSync("noinst.sn.com")).toEqual({
      instance: "noinst.sn.com",
      user: "u",
      password: "p",
    });
  });

  it("returns null for a corrupt credential file", () => {
    mkdirSync(credDir(), { recursive: true });
    writeFileSync(
      path.join(credDir(), instanceToFilename("corrupt.sn.com")),
      "garbage:data:nothex"
    );
    expect(loadCredentialsSync("corrupt.sn.com")).toBeNull();
  });
});

describe("getActiveInstanceSync", () => {
  const writeConfig = (obj: unknown) => {
    mkdirSync(getSyncronaDir(), { recursive: true });
    writeFileSync(path.join(getSyncronaDir(), "config.json"), JSON.stringify(obj));
  };

  it("returns null when the active instance is blank/whitespace", () => {
    writeConfig({ activeInstance: "   " });
    expect(getActiveInstanceSync()).toBeNull();
  });

  it("returns the trimmed active instance when present", () => {
    writeConfig({ activeInstance: "live.service-now.com" });
    expect(getActiveInstanceSync()).toBe("live.service-now.com");
  });
});
