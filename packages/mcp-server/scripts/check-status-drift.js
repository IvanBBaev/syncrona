// SPDX-License-Identifier: GPL-3.0-or-later
//
// Status-drift gate (ER-10). The project's maturity and version are stated by
// hand in the policy and status documents, and those statements went stale
// before: SECURITY, SUPPORT and GOVERNANCE still said "pre-1.0 (`0.x`)" two
// minors after 1.0.0, ROADMAP named 1.0.0 as the current version under a 1.2.0
// release, and the root package.json sat at 0.9.0. This gate pins each of those
// statements to `packages/core/package.json`, the version the release workflow
// publishes:
//
// - no status document calls the project pre-1.0, `0.x` or alpha;
// - every `**Current version:** `x.y.z`` marker names the core version, and the
//   documents that carry one still do;
// - SECURITY's supported-versions table names the current major and minor;
// - the root package.json and the lockfile root carry the core version.
//
// It is a grep-gate over a short, explicit document list, like the claims-drift
// gate beside it: keep the list and the patterns small.
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CORE_PACKAGE_JSON = 'packages/core/package.json';

// Documents that state the project's maturity or support policy.
const STATUS_DOCS = [
  'SECURITY.md',
  'SUPPORT.md',
  'CONTRIBUTING.md',
  'GOVERNANCE.md',
  'ROADMAP.md',
  'docs/PRODUCT_STATE.md',
  'docs/ENTERPRISE_READINESS.md',
  'docs/COMPATIBILITY.md',
];

// Documents that must carry a `**Current version:**` marker.
const CURRENT_VERSION_DOCS = ['ROADMAP.md', 'docs/PRODUCT_STATE.md'];

// Maturity wording that contradicts a 1.x release. A `0.x` named as an
// unsupported line ("every `0.x` pre-release") is a fact, not a status claim, so
// only the status forms are matched: "pre-1.0", a parenthesised `(0.x` status,
// and "alpha".
const FORBIDDEN_STATUS_PATTERNS = [
  { pattern: /\bpre-1\.0\b/i, label: '"pre-1.0"' },
  { pattern: /\(\s*`?0\.x`?\s*[,)]/, label: 'a "(0.x)" status' },
  { pattern: /\balpha\b/i, label: '"alpha"' },
];

const CURRENT_VERSION_REGEX = /\*\*Current version:\*\*\s*`([^`]+)`/g;
const SECURITY_LINE_REGEX = /Latest `(\d+)\.x` minor \(currently `(\d+)\.(\d+)`\)/;

function readText(rootDir, relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), 'utf8');
}

function readJson(rootDir, relativePath) {
  return JSON.parse(readText(rootDir, relativePath));
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function findForbiddenStatus(relativePath, text) {
  const errors = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    // Historical plans can quote fixed baselines. Current status needs a
    // reproducible source on the same line whenever a measured number appears.
    const measured = /\b\d[\d,]*\s+(?:passing|tests?|suites?|(?:audit )?vulnerabilities|advisories)\b|\d+(?:\.\d+)?%\s+(?:lines|branches|coverage)\b|\bcoverage\s*[:=]?\s*\d+(?:\.\d+)?%/i;
    const source = /https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/\d+|\bsource:\s*\S+/i;
    const clean = line.replace(/[*`]/g, '');
    if (relativePath !== 'ROADMAP.md' && measured.test(clean) && !source.test(clean)) {
      errors.push(`${relativePath}:${i + 1} needs a CI run link or source for the measured count.`);
    }
    for (const { pattern, label } of FORBIDDEN_STATUS_PATTERNS) {
      if (pattern.test(line)) {
        errors.push(`${relativePath}:${i + 1} calls the project ${label}; it is on the 1.x line.`);
      }
    }
  });
  return errors;
}

function checkCurrentVersionMarkers(relativePath, text, coreVersion, required) {
  const errors = [];
  const markers = [...text.matchAll(CURRENT_VERSION_REGEX)];
  if (required && markers.length === 0) {
    errors.push(`${relativePath} has no **Current version:** marker; it must name ${coreVersion}.`);
  }
  for (const match of markers) {
    if (match[1] !== coreVersion) {
      errors.push(
        `${relativePath}:${lineOf(text, match.index)} says the current version is ${match[1]}; ` +
          `${CORE_PACKAGE_JSON} is ${coreVersion}.`,
      );
    }
  }
  return errors;
}

function checkSecurityPolicy(text, coreVersion) {
  const [major, minor] = coreVersion.split('.');
  const match = SECURITY_LINE_REGEX.exec(text);
  if (!match) {
    return [
      'SECURITY.md has no "Latest `N.x` minor (currently `N.M`)" row in its supported-versions table.',
    ];
  }
  if (match[1] !== major || match[2] !== major || match[3] !== minor) {
    return [
      `SECURITY.md supports "latest ${match[1]}.x minor (currently ${match[2]}.${match[3]})"; ` +
        `the current release is ${major}.${minor}.`,
    ];
  }
  return [];
}

function checkRootVersion(rootDir, coreVersion) {
  const errors = [];
  const rootVersion = readJson(rootDir, 'package.json').version;
  if (rootVersion !== coreVersion) {
    errors.push(
      `package.json (workspace root) is ${rootVersion}; ${CORE_PACKAGE_JSON} is ${coreVersion}. ` +
        'Run node scripts/sync-root-version.mjs.',
    );
  }
  const lock = readJson(rootDir, 'package-lock.json');
  const lockVersions = [lock.version, lock.packages?.['']?.version];
  if (lockVersions.some((version) => version !== coreVersion)) {
    errors.push(
      `package-lock.json root is ${lockVersions.join(' / ')}; ${CORE_PACKAGE_JSON} is ${coreVersion}. ` +
        'Run node scripts/sync-root-version.mjs.',
    );
  }
  return errors;
}

/** Return the list of drift errors for the tree at `rootDir` (empty when clean). */
function validateStatusDrift(rootDir = ROOT_DIR) {
  const coreVersion = readJson(rootDir, CORE_PACKAGE_JSON).version;
  const errors = [];
  for (const relativePath of STATUS_DOCS) {
    const text = readText(rootDir, relativePath);
    errors.push(...findForbiddenStatus(relativePath, text));
    errors.push(
      ...checkCurrentVersionMarkers(
        relativePath,
        text,
        coreVersion,
        CURRENT_VERSION_DOCS.includes(relativePath),
      ),
    );
    if (relativePath === 'SECURITY.md') {
      errors.push(...checkSecurityPolicy(text, coreVersion));
    }
  }
  errors.push(...checkRootVersion(rootDir, coreVersion));
  return errors;
}

function runCli(rootDir = ROOT_DIR, log = console.log, logError = console.error) {
  const errors = validateStatusDrift(rootDir);
  if (errors.length > 0) {
    logError('Status drift detected:');
    for (const error of errors) {
      logError(`- ${error}`);
    }
    return 1;
  }
  log('Status drift check passed.');
  return 0;
}

if (require.main === module) {
  const exitCode = runCli();
  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

module.exports = {
  validateStatusDrift,
  findForbiddenStatus,
  runCli,
  STATUS_DOCS,
  CURRENT_VERSION_DOCS,
  FORBIDDEN_STATUS_PATTERNS,
  CORE_PACKAGE_JSON,
  ROOT_DIR,
};
