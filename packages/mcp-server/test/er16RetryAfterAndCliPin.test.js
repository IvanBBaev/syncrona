// SPDX-License-Identifier: GPL-3.0-or-later
//
// ER-16 (ARCH REC-01, REC-02): the MCP retry loop honours Retry-After through
// the shared computeRetryDelay, and the CLI the server launches is pinned —
// resolved from the installed package with a version check, and an npx
// fallback that never downloads.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  snRequest,
  clearServiceNowSecretsCache,
  clearTokenManagerCache,
} = require('../dist/servicenowCore.js');
const { resolveSyncroCli } = require('../dist/processRunner.js');

const REAL_GLOBAL_FETCH = global.fetch;
test.afterEach(() => {
  global.fetch = REAL_GLOBAL_FETCH;
});

function mkResponse(status, payload, headers = {}) {
  return {
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => JSON.stringify(payload),
  };
}

async function withBasicEnv(fn) {
  const keys = ['SN_INSTANCE', 'SN_USER', 'SN_PASSWORD', 'SN_AUTH_METHOD'];
  const old = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, {
    SN_INSTANCE: 'dev123.service-now.com',
    SN_USER: 'admin',
    SN_PASSWORD: 'secret',
  });
  delete process.env.SN_AUTH_METHOD;
  clearServiceNowSecretsCache();
  clearTokenManagerCache();
  try {
    await fn();
  } finally {
    for (const k of keys) {
      if (old[k] === undefined) delete process.env[k];
      else process.env[k] = old[k];
    }
    clearServiceNowSecretsCache();
    clearTokenManagerCache();
  }
}

test('a 429 with Retry-After waits the server-requested time before retrying', async () => {
  await withBasicEnv(async () => {
    const sentAt = [];
    global.fetch = async () => {
      sentAt.push(Date.now());
      return sentAt.length === 1
        ? mkResponse(429, { error: { message: 'throttled' } }, { 'retry-after': '1' })
        : mkResponse(200, { result: [] });
    };
    const res = await snRequest('GET', '/api/now/table/incident', undefined, 5000);
    assert.equal(res.status, 200);
    assert.equal(sentAt.length, 2);
    // The jittered backoff alone is at most 800 ms; only the header explains ~1 s.
    assert.ok(sentAt[1] - sentAt[0] >= 950, `waited ${sentAt[1] - sentAt[0]} ms`);
  });
});

test('a Retry-After longer than the remaining budget returns the throttled response', async () => {
  await withBasicEnv(async () => {
    let calls = 0;
    global.fetch = async () => {
      calls += 1;
      return mkResponse(503, { error: { message: 'busy' } }, { 'retry-after': '30' });
    };
    const startedAt = Date.now();
    const res = await snRequest('GET', '/api/now/table/incident', undefined, 2000);
    assert.equal(res.status, 503);
    assert.equal(calls, 1, 'a wait past the deadline is not taken');
    assert.ok(Date.now() - startedAt < 1000);
  });
});

test('a retryable status without Retry-After still retries on the jittered backoff', async () => {
  await withBasicEnv(async () => {
    let calls = 0;
    global.fetch = async () => {
      calls += 1;
      return mkResponse(503, { error: { message: 'busy' } });
    };
    const startedAt = Date.now();
    const res = await snRequest('GET', '/api/now/table/incident', undefined, 5000);
    assert.equal(res.status, 503);
    assert.equal(calls, 3);
    // Two sleeps, each at most min(800, 120 * 2^n) ms.
    assert.ok(Date.now() - startedAt < 1500);
  });
});

const NO_LOCAL = { localCoreCli: '/nonexistent/core/dist/index.js', exists: () => false };
const PKG = path.resolve('/proj', 'node_modules', 'syncrona', 'package.json');

test('resolveSyncroCli prefers the monorepo sibling build when it exists', () => {
  const launch = resolveSyncroCli('/proj', { localCoreCli: '/repo/core/dist/index.js', exists: () => true });
  assert.deepEqual(launch, {
    command: 'node',
    prefix: ['/repo/core/dist/index.js'],
    source: '/repo/core/dist/index.js',
  });
});

test('resolveSyncroCli runs the installed bin with node when versions match', () => {
  const launch = resolveSyncroCli('/proj', {
    ...NO_LOCAL,
    resolvePackageJson: () => PKG,
    readJson: () => ({ version: '1.2.3', bin: { syncrona: './dist/index.js' } }),
    serverVersion: '1.2.0',
  });
  const bin = path.resolve('/proj', 'node_modules', 'syncrona', 'dist', 'index.js');
  assert.deepEqual(launch, { command: 'node', prefix: [bin], source: bin });
});

test('resolveSyncroCli accepts a string bin field', () => {
  const launch = resolveSyncroCli('/proj', {
    ...NO_LOCAL,
    resolvePackageJson: () => PKG,
    readJson: () => ({ version: '1.2.0', bin: 'cli.js' }),
    serverVersion: '1.2.0',
  });
  assert.equal(launch.prefix[0], path.resolve('/proj', 'node_modules', 'syncrona', 'cli.js'));
});

test('resolveSyncroCli fails clearly on a major.minor mismatch', () => {
  assert.throws(
    () =>
      resolveSyncroCli('/proj', {
        ...NO_LOCAL,
        resolvePackageJson: () => PKG,
        readJson: () => ({ version: '1.1.4', bin: { syncrona: './dist/index.js' } }),
        serverVersion: '1.2.0',
      }),
    /syncrona 1\.1\.4 at .* does not match @syncrona\/mcp-server 1\.2\.0.*npm i -D syncrona@1\.2\.0/
  );
  assert.throws(
    () =>
      resolveSyncroCli('/proj', {
        ...NO_LOCAL,
        resolvePackageJson: () => PKG,
        readJson: () => ({}),
        serverVersion: '1.2.0',
      }),
    /\(unknown version\)/
  );
});

test('resolveSyncroCli skips the version check when the server version is unknown', () => {
  const launch = resolveSyncroCli('/proj', {
    ...NO_LOCAL,
    resolvePackageJson: () => PKG,
    readJson: () => ({ version: '9.9.9', bin: { syncrona: './dist/index.js' } }),
    serverVersion: '0.0.0-unknown',
  });
  assert.equal(launch.command, 'node');
});

test('resolveSyncroCli falls back to npx --no-install when nothing is installed', () => {
  const expected = {
    command: 'npx',
    prefix: ['--no-install', 'syncrona'],
    source: 'npx --no-install syncrona',
  };
  assert.deepEqual(
    resolveSyncroCli('/proj', {
      ...NO_LOCAL,
      resolvePackageJson: () => {
        throw new Error('Cannot find module');
      },
    }),
    expected
  );
  // An installed package without a usable bin falls back the same way.
  assert.deepEqual(
    resolveSyncroCli('/proj', {
      ...NO_LOCAL,
      resolvePackageJson: () => PKG,
      readJson: () => ({ version: '1.2.0', bin: { other: './x.js' } }),
      serverVersion: '1.2.0',
    }),
    expected
  );
});

test('resolveSyncroCli defaults resolve the real installed package or fall back', () => {
  // No injected resolver: exercises require.resolve and the JSON reader. In
  // this workspace syncrona resolves to packages/core, whose version moves in
  // the same fixed group as the server.
  const launch = resolveSyncroCli(process.cwd(), NO_LOCAL);
  assert.ok(['node', 'npx'].includes(launch.command));
});

test('runSyncroCliCommand reports a resolution failure as a failed run without spawning', async () => {
  const { runSyncroCliCommand } = require('../dist/processRunner.js');
  const res = await runSyncroCliCommand('push', [], 5000, process.cwd(), undefined, () => {
    throw new Error('syncrona 1.1.0 does not match @syncrona/mcp-server 1.2.0');
  });
  assert.deepEqual(res, {
    exitCode: 1,
    stdout: '',
    stderr: 'syncrona 1.1.0 does not match @syncrona/mcp-server 1.2.0',
    timedOut: false,
  });
  const nonError = await runSyncroCliCommand('push', [], 5000, process.cwd(), undefined, () => {
    throw 'boom';
  });
  assert.equal(nonError.stderr, 'boom');
});
