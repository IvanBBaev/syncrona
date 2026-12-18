// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');

const example = `## [Unreleased]
## [1.3.0] - 2027-01-01
## [1.2.0] - 2026-10-19
## 1.1.0 - 2026-10-13
[Unreleased]: https://github.com/IvanBBaev/syncrona/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/IvanBBaev/syncrona/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/IvanBBaev/syncrona/tree/v1.2.0
`;

test('changelog compares consecutive tagged releases and starts Unreleased at the latest tag', async () => {
  const { releaseErrors } = await import('../../../scripts/check-changelogs.mjs');
  assert.deepEqual(releaseErrors(example), []);
  for (const invalid of [
    example.replace('v1.3.0...HEAD', 'v1.2.0...HEAD'),
    example.replace('v1.2.0...v1.3.0', 'v1.1.0...v1.3.0'),
    example.replace(/\[1.2.0\]: .+/, ''),
    example + '[1.1.0]: https://github.com/IvanBBaev/syncrona/compare/v1.0.0...v1.1.0',
    example + '[Unreleased]: https://example.invalid/',
  ]) assert.ok(releaseErrors(invalid).length);
});

test('changelog flags duplicate markers while allowing nested lists', async () => {
  const { bulletErrors } = await import('../../../scripts/check-changelogs.mjs');
  assert.deepEqual(bulletErrors('package', '- Main\n  - Child'), []);
  assert.match(bulletErrors('package', '## 1.0\n- - Broken')[0], /package:2/);
});
