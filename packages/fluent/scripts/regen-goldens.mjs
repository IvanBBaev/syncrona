// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';

const fixtures = fileURLToPath(new URL('../test/fixtures/', import.meta.url));
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const exact = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function canAdvance(version, previous) {
  if (typeof previous !== 'string' || (!exact.test(previous) && previous !== '4.13.x')) {
    throw new Error('Invalid SDK stamp: ' + previous);
  }
  // 4.13.6 is the latest exact baseline in this corpus. Do not assign
  // an invented historical patch to the older 4.13 probes.
  const baseline = (previous === '4.13.x' ? '4.13.6' : previous).split('.').map(BigInt);
  const target = version.split('.').map(BigInt);
  const first = target.findIndex((part, i) => part !== baseline[i]);
  return first >= 0 && target[first] > baseline[first];
}

function records(directory, scope) {
  const files = new Map();
  for (const dir of fs.readdirSync(directory, { withFileTypes: true })) {
    // The compiler goldens cover record updates. Scope and package/SBOM
    // metadata are separately exercised by build.test.ts.
    if (!dir.isDirectory() || dir.name === 'scope' || (scope && !scope.has(dir.name))) continue;
    for (const file of fs.readdirSync(path.join(directory, dir.name))) {
      if (!file.endsWith('.xml') || /^sys_module_[a-f0-9]{32}\.xml$/.test(file)) continue;
      const key = dir.name + '/' + file;
      files.set(key, fs.readFileSync(path.join(directory, key), 'utf8'));
    }
  }
  if (!files.size) throw new Error('No compiler XML in ' + directory);
  return files;
}

// Mirror the volatile reference masks in the corresponding compiler tests.
function stable(name, text) {
  if (name === 'aiagent') return text.replace(/(<role name="[^"]*">)[0-9a-f]{32}/g, '$1<random>');
  if (name === 'form') return text.replace(/(view="|display_value="x_snc_bprobe_byname">)[0-9a-f]{32}/g, '$1<random>');
  if (name === 'list') return text.replace(/(view="|<view name="x_snc_bprobe_byname">)[0-9a-f]{32}/g, '$1<random>');
  if (name === 'choiceset' || name === 'table') return text.replace(/(<super_class name="task">)[0-9a-f]{32}/g, '$1<random>');
  if (name === 'record') return text.replace(/(<other name="CAB Approval">)[0-9a-f]{32}/g, '$1<random>');
  if (name === 'attach') {
    // Compare the decompressed bytes in addition to the non-volatile XML.
    const chunks = new Map();
    for (const [, data, id] of text.matchAll(/<sys_attachment_doc [\s\S]*?<data>([^<]*)<\/data>[\s\S]*?<sys_attachment>([0-9a-f]{32})</g)) {
      if (!chunks.has(id)) chunks.set(id, []);
      chunks.get(id).push(Buffer.from(data, 'base64'));
    }
    const contents = [...chunks].map(([id, parts]) => [id, gunzipSync(Buffer.concat(parts)).toString('base64')]);
    for (const [, id] of text.matchAll(/<sys_update_name>sys_attachment_doc_([0-9a-f]{32})</g)) {
      text = text.replaceAll(id, '<doc id>');
    }
    return JSON.stringify(contents) + text.replace(/<(data|length|size_compressed)>[^<]*<\/\1>/g, '<$1/>');
  }
  return text;
}

// The override fixture has exactly one coalesced delete per table. Keep the
// historical filenames and IDs used by the native test's injected generator.
function alignDeleteIds(old, next) {
  for (const [file, xml] of next) {
    const match = /^(author_elective_update\/(?:sys_ui_policy_action|sys_user_role|sys_user_role_contains)_)([0-9a-f]{32})\.xml$/.exec(file);
    if (!match || !xml.includes('action="DELETE"')) continue;
    const target = [...old.keys()].find(item => item.startsWith(match[1]) && item.length === file.length);
    if (!target || target === file || next.has(target)) continue;
    next.delete(file);
    next.set(target, xml.replaceAll(match[2], target.slice(-36, -4)));
  }
}

function prepareSdk(scratch, version, supplied) {
  const sdk = path.join(scratch, 'node_modules/@servicenow/sdk');
  if (supplied) {
    fs.mkdirSync(path.dirname(sdk), { recursive: true });
    fs.symlinkSync(path.resolve(supplied), sdk, 'junction');
  } else {
    fs.writeFileSync(path.join(scratch, 'package.json'), '{"private":true}');
    execFileSync('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--no-save',
      '@servicenow/sdk@' + version], { cwd: scratch, stdio: 'inherit' });
  }
  const pkg = json(path.join(sdk, 'package.json'));
  if (pkg.name !== '@servicenow/sdk' || pkg.version !== version) throw new Error('SDK package/version mismatch');
  return path.join(sdk, pkg.bin['now-sdk']);
}

function main() {
  const { values } = parseArgs({ options: {
    sdk: { type: 'string' }, 'sdk-dir': { type: 'string' },
    check: { type: 'boolean' }, write: { type: 'boolean' },
  } });
  const { sdk: version, write } = values;
  if (!exact.test(version) || (write && values.check)) {
    throw new Error('Usage: regen-goldens.mjs --sdk X.Y.Z [--sdk-dir PATH] [--check | --write]');
  }
  const projects = fs.readdirSync(fixtures).filter(name => fs.existsSync(path.join(fixtures, name, 'project')));
  if (!projects.length) throw new Error('No golden projects found');
  for (const name of projects) {
    const { sdkVersion } = json(path.join(fixtures, name, 'sdk-version.json'));
    if (!canAdvance(version, sdkVersion) && write) throw new Error(name + ': --write requires a newer SDK stamp');
  }

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'syncrona-goldens-'));
  const pending = new Map();
  let changes = 0;
  let failures = 0;
  try {
    const bin = prepareSdk(scratch, version, values['sdk-dir']);
    const pkg = json(path.join(fixtures, 'batch1/build/probe-package.json'));
    pkg.devDependencies['@servicenow/sdk'] = version;
    for (const name of projects) {
      const fixture = path.join(fixtures, name);
      const project = path.join(scratch, name);
      fs.cpSync(path.join(fixture, 'project'), project, { recursive: true });
      fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify(pkg, null, 4));
      const build = spawnSync(process.execPath, [bin, 'build'], {
        cwd: project, encoding: 'utf8', timeout: 120000,
        env: { ...process.env, CI: '1', NO_COLOR: '1', NO_TELEMETRY: '1' },
      });
      if (build.error) throw build.error;
      const output = stripVTControlCharacters(build.stdout + '\n' + build.stderr);
      if (build.status !== 0) {
        const diagnostic = output.split(/\r?\n/).find(line => /error/i.test(line));
        const message = name + ': SDK build failed. ' + (diagnostic ?? build.signal ?? build.status);
        console.error(message);
        failures++;
        continue;
      }
      const expected = path.join(fixture, 'expected');
      const old = records(expected);
      const scope = new Set([...old.keys()].map(file => file.split('/')[0]));
      const next = records(path.join(project, 'dist/app'), scope);
      if (name === 'override') alignDeleteIds(old, next);
      for (const file of new Set([...old.keys(), ...next.keys()])) {
        if (stable(name, old.get(file) ?? '') === stable(name, next.get(file) ?? '') && old.has(file) === next.has(file)) continue;
        console.log('XML drift:', name, file);
        changes++;
        pending.set(path.join(expected, file), next.get(file));
      }
      const log = path.join(expected, 'sdk-build.txt');
      if (fs.existsSync(log)) {
        const warnings = text => text.split(/\r?\n/).filter(line => /warning|error/i.test(line)).join('\n');
        const diagnostics = warnings(output).replaceAll(project, '<project>');
        if (warnings(fs.readFileSync(log, 'utf8')) !== diagnostics) {
          console.log('Diagnostics drift:', name);
          changes++;
        }
        pending.set(log, ['[now-sdk] SDK ' + version, diagnostics].filter(Boolean).join('\n') + '\n');
      }
      pending.set(path.join(fixture, 'sdk-version.json'),
        JSON.stringify({ sdkVersion: version, evidence: 'now-sdk build' }, null, 2) + '\n');
    }
    // Never update a fixture until every SDK build succeeded.
    if (failures) throw new Error(failures + " SDK build(s) failed. No fixture updates applied.");
    if (write) {
      for (const [file, text] of pending) {
        if (text === undefined) fs.unlinkSync(file);
        else {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, text);
        }
      }
    } else if (changes) process.exitCode = 1;
    console.log('SDK', version, 'projects:', projects.length, 'differences:', changes);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
