// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');

test('lockfile guard checks nested dependencies, workspaces and the complete native binding set', async () => {
  const { lockErrors } = await import('../../../scripts/check-lockfile.mjs');
  const lock = structuredClone(require('../../../package-lock.json'));
  assert.deepEqual(lockErrors(lock), []);
  lock.packages['node_modules/a/node_modules/b'] = { version: '1' };
  assert.match(lockErrors(lock).join(), /node_modules\/b: missing/);
  delete lock.packages['node_modules/a/node_modules/b'];
  const name = '@napi-rs/keyring-win32-x64-msvc';
  delete lock.packages['node_modules/' + name];
  delete lock.packages['node_modules/@napi-rs/keyring'].optionalDependencies[name];
  assert.match(lockErrors(lock).join(), /win32-x64-msvc/);
  assert.equal(lockErrors({}).length, 12);
});
