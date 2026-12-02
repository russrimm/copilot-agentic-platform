'use strict';
// Usage: node tools/apply-review.js [--dry]
// Applies reviewer patches (build/research/review/out/review-NN.json) to the research batch files
// (build/research/out/batch-NN.json), the single source for data/enrichment.json.
// A patch entry: { "<id>": { "verdict": "ok" | "fix", "reason": "...", "fixes": { summary?, highlights?, note?, learn?, also?, flag? } } }
// After applying, run: node tools/merge-enrichment.js && node tools/validate-enrichment.js data/enrichment.json --items build/research/items.json

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dry = process.argv.includes('--dry');
const reviewDir = path.join(root, 'build', 'research', 'review', 'out');
const qa = JSON.parse(fs.readFileSync(path.join(root, 'build', 'research', 'qa-index.json'), 'utf8'));
const ALLOWED = new Set(['summary', 'highlights', 'note', 'learn', 'also', 'flag', 'confidence']);

const batches = {};
const load = (name) => {
  if (!batches[name]) batches[name] = JSON.parse(fs.readFileSync(path.join(root, 'build', 'research', 'out', `${name}.json`), 'utf8'));
  return batches[name];
};

const stats = { ok: 0, fix: 0, missing: 0, fields: {} };
const log = [];
fs.readdirSync(reviewDir).filter((f) => /^review-\d+\.json$/.test(f)).sort().forEach((f) => {
  const doc = JSON.parse(fs.readFileSync(path.join(reviewDir, f), 'utf8'));
  Object.entries(doc.items || doc).forEach(([id, r]) => {
    if (!qa[id]) { stats.missing += 1; log.push(`${f}: unknown id ${id}`); return; }
    if (r.verdict !== 'fix') { stats.ok += 1; return; }
    stats.fix += 1;
    const target = load(qa[id].batch).items[id];
    Object.entries(r.fixes || {}).forEach(([field, value]) => {
      if (!ALLOWED.has(field)) { log.push(`${id}: ignored field ${field}`); return; }
      if (value === null || value === '') delete target[field];
      else target[field] = value;
      stats.fields[field] = (stats.fields[field] || 0) + 1;
    });
    log.push(`${id}: ${Object.keys(r.fixes || {}).join(', ')}  (${r.reason || ''})`);
  });
});

if (!dry) Object.entries(batches).forEach(([name, doc]) => fs.writeFileSync(path.join(root, 'build', 'research', 'out', `${name}.json`), `${JSON.stringify(doc, null, 2)}\n`));
log.forEach((l) => console.log(l));
console.log(`${dry ? '[dry run] ' : ''}ok ${stats.ok}, fix ${stats.fix}, problems ${stats.missing}, fields ${JSON.stringify(stats.fields)}`);
