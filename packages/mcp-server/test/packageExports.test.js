// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '../../..');
const consumer = path.join(root, 'consumer.cts');
const external = createRequire(consumer);
const packages = fs.readdirSync(path.join(root, 'packages'))
  .map(dir => path.join(root, 'packages', dir))
  .filter(dir => fs.existsSync(path.join(dir, 'package.json')));

test('all 17 workspaces preserve package roots, declarations and metadata', () => {
  assert.equal(packages.length, 17);
  for (const dir of packages) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const { name, main, types } = pkg;
    assert.deepEqual(Object.keys(pkg.exports['.']), ['types', 'default'], name);
    assert.equal(external.resolve(name), path.resolve(dir, main), name);
    const resolved = ts.resolveModuleName(name, consumer, {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
    }, ts.sys).resolvedModule;
    assert.equal(path.normalize(resolved.resolvedFileName), path.resolve(dir, types), name);
    for (const file of ['package.json', 'README.md', 'LICENSE']) {
      assert.equal(external.resolve(name + '/' + file), path.join(dir, file));
    }
    assert.throws(() => external.resolve(name + '/src/index.ts'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
    if (name === '@syncrona/types') {
      assert.equal(external.resolve(name + '/index.d.ts'), path.resolve(dir, types));
    } else {
      assert.equal(external.resolve(name + '/dist'), path.resolve(dir, main));
      assert.equal(external.resolve(name + '/dist/index'), path.resolve(dir, main));
      assert.equal(external.resolve(name + '/dist/index.js'), path.resolve(dir, main));
      assert.equal(external.resolve(name + '/dist/index.d.ts'), path.resolve(dir, types));
    }
  }
});

test('legacy deep imports resolve with and without the JS extension', () => {
  for (const specifier of ['@syncrona/jira/dist/errors', '@syncrona/mirror/dist/catalog/fieldPolicy',
    '@syncrona/sn-transport/dist/auth', 'syncrona/dist/pushGuard']) {
    assert.equal(external.resolve(specifier), external.resolve(specifier + '.js'));
    assert.equal(external.resolve(specifier + '.d.ts'), external.resolve(specifier).replace(/\.js$/, '.d.ts'));
  }
});
