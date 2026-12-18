// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const targets = [
  "darwin-arm64", "darwin-x64", "freebsd-x64", "linux-arm-gnueabihf",
  "linux-arm64-gnu", "linux-arm64-musl", "linux-riscv64-gnu", "linux-x64-gnu",
  "linux-x64-musl", "win32-arm64-msvc", "win32-ia32-msvc", "win32-x64-msvc",
];

export function lockErrors({ packages = {} }) {
  const errors = [];
  for (const [location, entry] of Object.entries(packages)) {
    if (!/(^|\/)node_modules\//.test(location) || entry.link) continue;
    if (!/^sha(?:1|256|384|512)-[A-Za-z0-9+/]+=*$/.test(entry.integrity ?? "")) {
      errors.push(`${location}: missing or invalid integrity`);
    }
  }
  const keyring = packages["node_modules/@napi-rs/keyring"];
  for (const target of targets) {
    const name = `@napi-rs/keyring-${target}`;
    const binding = packages[`node_modules/${name}`];
    if (!keyring?.version || keyring.optionalDependencies?.[name] !== keyring.version ||
        binding?.version !== keyring.version || binding.link) {
      errors.push(`${name}: missing or inconsistent platform binding`);
    }
  }
  return errors;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const errors = lockErrors(JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8")));
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log("Lockfile integrity and keyring platform bindings verified.");
}
