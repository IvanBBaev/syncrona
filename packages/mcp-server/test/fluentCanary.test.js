// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/fluent-canary.yml'), 'utf8');

test('the weekly Fluent comparison runs outside PR and release gates with read-only access', () => {
  assert.match(workflow, /^  schedule:/m);
  assert.match(workflow, /^  workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^  (?:push|pull_request|pull_request_target):|: write|secrets\./m);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /timeout-minutes: \d+/);
  assert.doesNotMatch(workflow, /--write\b/);
});

test('the canary uses the supported peer range and checks an isolated SDK installation', () => {
  const pkg = require('../../fluent/package.json');
  const { SUPPORTED_SDK_RANGE } = require('../../fluent/dist/engine.js');
  assert.equal(SUPPORTED_SDK_RANGE, pkg.peerDependencies['@servicenow/sdk']);
  assert.match(workflow, /engine\.js"\)\.SUPPORTED_SDK_RANGE/);
  assert.match(workflow, /npm install --prefix "\$prefix" --ignore-scripts .*"@servicenow\/sdk@\$range"/);
  assert.match(workflow, /regen-goldens\.mjs --check --sdk "\$version" --sdk-dir "\$sdk"/);
  assert.match(workflow, /exit "\$result"/);
});
