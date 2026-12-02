'use strict';
// Usage: node tools/report.js
// Prints a maintainer report from build/research/qa-index.json (and the review results, if present):
// link-quality breakdown, low-confidence items, and chart-vs-Learn status disagreements flagged by researchers.
// Writes build/research/maintainer-report.md (not shipped with the page).

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const qa = JSON.parse(fs.readFileSync(path.join(root, 'build', 'research', 'qa-index.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
const status = {};
catalog.layers.forEach((l) => l.families.forEach((f) => f.products.forEach((p) => { status[p.id] = p.status; })));

const rows = Object.entries(qa).map(([id, q]) => ({ id, ...q, chart: status[id] || '' }));
const by = (key) => rows.reduce((m, r) => ({ ...m, [r[key] || 'none']: (m[r[key] || 'none'] || 0) + 1 }), {});
const mismatch = rows.filter((r) => /chart (says|shows|lists|marks)|labels? .*(preview|ga|generally)|learn (says|labels|calls|lists)/i.test(r.flag) && /status|preview|generally|GA\b|frontier|retir/i.test(r.flag));
const low = rows.filter((r) => r.confidence === 'low');
const related = rows.filter((r) => r.match !== 'dedicated' && r.kind === 'product');

const lines = [];
lines.push('# Maintainer report', '');
lines.push(`Items: ${rows.length}. Link match: ${JSON.stringify(by('match'))}. Confidence: ${JSON.stringify(by('confidence'))}.`, '');
lines.push(`## Low-confidence items (${low.length})`, '');
low.forEach((r) => lines.push(`- ${r.name} (${r.id}): ${r.flag || r.note || 'no flag text'}`));
lines.push('', `## Products without a dedicated Learn page (${related.length})`, '');
related.forEach((r) => lines.push(`- ${r.name}: ${r.match} -> ${r.url}`));
lines.push('', `## Researcher flags that mention a status disagreement (${mismatch.length})`, '');
mismatch.forEach((r) => lines.push(`- ${r.name} (chart: ${r.chart}): ${r.flag}`));
fs.writeFileSync(path.join(root, 'build', 'research', 'maintainer-report.md'), `${lines.join('\n')}\n`);

console.log(lines.slice(0, 3).join('\n'));
console.log(`low-confidence ${low.length}, non-dedicated products ${related.length}, status-disagreement flags ${mismatch.length}`);
console.log('written build/research/maintainer-report.md');
