// SPDX-License-Identifier: GPL-3.0-or-later
//
// Keep the private root workspace on the released version. `changeset version`
// bumps the fixed `syncrona` / `@syncrona/*` group but never the private root,
// which is how the root once sat at 0.9.0 under a 1.2.0 release. Run after
// `changeset version` (the `version-packages` script does); the status-drift gate
// fails the build when the two disagree.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreVersion = JSON.parse(readFileSync(path.join(root, 'packages/core/package.json'), 'utf8')).version;

function setVersion(file, apply) {
  const full = path.join(root, file);
  const json = JSON.parse(readFileSync(full, 'utf8'));
  if (!apply(json)) {
    return false;
  }
  writeFileSync(full, `${JSON.stringify(json, null, 2)}\n`);
  return true;
}

const changed = [
  setVersion('package.json', (pkg) => {
    if (pkg.version === coreVersion) return false;
    pkg.version = coreVersion;
    return true;
  }),
  setVersion('package-lock.json', (lock) => {
    if (lock.version === coreVersion && lock.packages?.['']?.version === coreVersion) return false;
    lock.version = coreVersion;
    if (lock.packages?.['']) lock.packages[''].version = coreVersion;
    return true;
  }),
].some(Boolean);

console.log(changed ? `root workspace version set to ${coreVersion}` : `root workspace version already ${coreVersion}`);
