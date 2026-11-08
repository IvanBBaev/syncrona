// SPDX-License-Identifier: GPL-3.0-or-later
// ER-20 — a request that carries an undici dispatcher must be driven by the fetch
// of the same undici package. Node's global fetch is the runtime's bundled undici,
// whose dispatcher handler API differs between majors (Node 26 rejects an undici 6
// Agent with "invalid onError method"), so the mTLS / custom-CA / proxy path goes
// through the package's own `fetch`. These tests pin the selection rule and drive
// one real proxied request through a loopback forward proxy, so every Node leg of
// the CI matrix exercises the proxy path end to end (the mutual-TLS handshake is
// covered the same way in authMethods.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
const { Agent, fetch: undiciFetch } = require('undici');

const {
  selectFetch,
  snRequestWithConfig,
  getDispatcher,
  clearDispatcherCache,
  clearTokenManagerCache,
} = require('../dist/servicenowCore.js');

const PROXY_ENV_VARS = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy'];

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

// A minimal forward proxy: absolute-form HTTP requests are relayed, CONNECT opens
// a raw tunnel. It records what it saw so the test can prove the request went
// through it instead of straight to the target.
function startProxy() {
  const seen = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    seen.push({ kind: 'forward', url: req.url });
    const target = new URL(req.url);
    const upstream = http.request(
      { host: target.hostname, port: target.port, path: target.pathname + target.search, method: req.method, headers: req.headers },
      (upRes) => {
        res.writeHead(upRes.statusCode, upRes.headers);
        upRes.pipe(res);
      }
    );
    upstream.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  });
  server.on('connect', (req, clientSocket, head) => {
    seen.push({ kind: 'connect', url: req.url });
    const [host, port] = req.url.split(':');
    const upstream = net.connect(Number(port), host, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    sockets.add(upstream);
    sockets.add(clientSocket);
    upstream.on('error', () => clientSocket.destroy());
    clientSocket.on('error', () => upstream.destroy());
  });
  server.on('connection', (socket) => sockets.add(socket));
  return {
    server,
    seen,
    async stop() {
      for (const socket of sockets) socket.destroy();
      await close(server);
    },
  };
}

test('selectFetch keeps the global fetch for a request without a dispatcher', () => {
  assert.strictEqual(selectFetch({ method: 'GET' }), globalThis.fetch);
});

test('selectFetch drives a dispatcher with the fetch of the same undici package', () => {
  const agent = new Agent();
  try {
    assert.strictEqual(selectFetch({ method: 'GET', dispatcher: agent }), undiciFetch);
  } finally {
    agent.close();
  }
});

test('selectFetch honours a global fetch replaced after load (test stubs, instrumentation)', (t) => {
  const realFetch = globalThis.fetch;
  const stub = async () => new Response('{}');
  globalThis.fetch = stub;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  const agent = new Agent();
  try {
    assert.strictEqual(selectFetch({ method: 'GET', dispatcher: agent }), stub);
    assert.strictEqual(selectFetch({ method: 'GET' }), stub);
  } finally {
    agent.close();
  }
});

test('a proxied request reaches the instance through HTTP_PROXY on this Node version', async (t) => {
  const savedEnv = {};
  for (const name of PROXY_ENV_VARS) {
    savedEnv[name] = process.env[name];
    delete process.env[name];
  }
  clearDispatcherCache();
  clearTokenManagerCache();

  let targetHits = 0;
  const target = http.createServer((req, res) => {
    targetHits += 1;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ result: [{ sys_id: 'abc' }] }));
  });
  const targetPort = await listen(target);
  const proxy = startProxy();
  const proxyPort = await listen(proxy.server);

  t.after(async () => {
    for (const name of PROXY_ENV_VARS) {
      if (savedEnv[name] === undefined) delete process.env[name];
      else process.env[name] = savedEnv[name];
    }
    clearDispatcherCache();
    clearTokenManagerCache();
    await proxy.stop();
    await close(target);
  });

  process.env.HTTP_PROXY = `http://127.0.0.1:${proxyPort}`;
  const config = {
    instance: `http://127.0.0.1:${targetPort}`,
    user: 'admin',
    password: 'secret',
    authMethod: 'basic',
    rejectUnauthorized: true,
  };
  assert.ok(getDispatcher(config), 'HTTP_PROXY must select a proxy dispatcher');

  const out = await snRequestWithConfig(config, 'GET', 'api/now/table/incident', undefined, 5000);
  assert.equal(out.status, 200);
  assert.equal(targetHits, 1, 'the instance answered exactly once');
  assert.equal(proxy.seen.length >= 1, true, 'the request went through the proxy');
  assert.ok(
    proxy.seen.every((entry) => entry.url.includes(`127.0.0.1:${targetPort}`)),
    'the proxy relayed to the instance'
  );
});
