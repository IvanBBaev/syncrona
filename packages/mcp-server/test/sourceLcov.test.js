// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const { sourceLcov } = require('../scripts/source-lcov.js');

test('LCOV maps the first segment, skips generated helpers and merges repeated TS lines', () => {
  // JS line 1 spans TS 1-2, line 2 is unmapped, line 3 starts at column 2
  // on TS 1, line 4 on TS 2.
  const input = 'TN:\nSF:dist/sub/sample.js\nDA:1,0\nDA:2,99\nDA:3,2\nDA:4,0\nend_of_record\n';
  const output = sourceLcov(input, file => {
    assert.equal(file, 'dist/sub/sample.js.map');
    return { version: 3, sources: ['../../src/sub/sample.ts'], names: [], mappings: 'AAAA,CACA;;EADA;AACA' };
  });
  assert.equal(output, 'SF:packages/mcp-server/src/sub/sample.ts\nDA:1,2\nDA:2,0\nLF:2\nLH:1\nend_of_record\n');
});

test('LCOV refuses empty reports and paths outside the compiled tree', () => {
  for (const name of ['src/file.ts', 'dist/../other.js', '/other.js']) {
    assert.throws(() => sourceLcov('SF:' + name + '\nDA:1,3\n'), /No MCP coverage lines/);
  }
});
