// SPDX-License-Identifier: GPL-3.0-or-later
// Codecov indexes tracked TypeScript files. The blocking gate still measures
// V8 lines and branches in dist. Publish only line data with a source mapping.
const fs = require('node:fs');
const { SourceMap } = require('node:module');

// Find the first mapping on this line. The final column of a generated
// export can point to the closing brace of an entire TypeScript function.
function firstMapping(map, index) {
  let entry = map.findEntry(index, Number.MAX_SAFE_INTEGER);
  if (entry.generatedLine !== index) return undefined;
  let low = 0;
  while (low < entry.generatedColumn) {
    const mid = Math.floor((low + entry.generatedColumn) / 2);
    const candidate = map.findEntry(index, mid);
    if (candidate.generatedLine === index) entry = candidate;
    else low = mid + 1;
  }
  return entry;
}

function sourceLcov(report, readMap = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))) {
  const output = [];
  for (const record of report.split('end_of_record')) {
    const file = /^SF:(dist\/[\w./-]+\.js)$/m.exec(record)?.[1];
    if (!file || file.split('/').includes('..')) continue;
    const map = new SourceMap(readMap(file + '.map'));
    const lines = new Map();
    for (const [, generated, hits] of record.matchAll(/^DA:(\d+),(\d+)/gm)) {
      const index = Number(generated) - 1;
      const entry = firstMapping(map, index);
      if (entry?.originalLine === undefined) continue;
      const line = entry.originalLine + 1;
      lines.set(line, Math.max(lines.get(line) ?? 0, Number(hits)));
    }
    if (!lines.size) continue;
    output.push('SF:packages/mcp-server/src/' + file.slice(5, -3) + '.ts');
    for (const [line, hits] of [...lines].sort(([a], [b]) => a - b)) output.push('DA:' + line + ',' + hits);
    output.push('LF:' + lines.size, 'LH:' + [...lines.values()].filter(Boolean).length, 'end_of_record');
  }
  if (!output.length) throw new Error('No MCP coverage lines mapped to TypeScript');
  return output.join('\n') + '\n';
}

module.exports = { sourceLcov };
