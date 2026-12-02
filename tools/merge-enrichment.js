'use strict';
// Usage: node tools/merge-enrichment.js
// Merges build/research/out/batch-NN.json into data/enrichment.json (page content, no QA-only fields)
// and writes build/research/qa-index.json (match, confidence, flag, note per item) for the review pass.
// Fails if any catalog item is missing or any item is unknown.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'build', 'research', 'out');
const items = JSON.parse(fs.readFileSync(path.join(root, 'build', 'research', 'items.json'), 'utf8'));
const expected = new Map(items.map((i) => [i.id, i]));

const merged = {};
const dupes = [];
fs.readdirSync(outDir)
  .filter((f) => /^batch-\d+\.json$/.test(f))
  .sort()
  .forEach((f) => {
    const doc = JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'));
    Object.entries(doc.items || {}).forEach(([id, it]) => {
      if (merged[id]) dupes.push(id);
      merged[id] = { ...it, _batch: f.replace('.json', '') };
    });
  });

const missing = [...expected.keys()].filter((id) => !merged[id]);
const unknown = Object.keys(merged).filter((id) => !expected.has(id));
if (missing.length || unknown.length || dupes.length) {
  console.error(`missing: ${missing.length}`, missing.slice(0, 20));
  console.error(`unknown: ${unknown.length}`, unknown.slice(0, 20));
  console.error(`duplicates: ${dupes.length}`, dupes.slice(0, 20));
  process.exit(1);
}

const ordered = {};
const qa = {};
items.forEach(({ id, kind, name }) => {
  const it = merged[id];
  const slim = {};
  if (it.summary) slim.summary = it.summary;
  if (it.highlights && it.highlights.length) slim.highlights = it.highlights;
  slim.learn = it.learn;
  if (it.also && it.also.length) slim.also = it.also;
  if (it.note) slim.note = it.note;
  ordered[id] = slim;
  qa[id] = { kind, name, batch: it._batch, match: it.learn.match, confidence: it.confidence || '', flag: it.flag || '', note: it.note || '', url: it.learn.url, also: (it.also || []).map((a) => a.url) };
});

const today = new Date();
const generated = today.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
fs.writeFileSync(path.join(root, 'data', 'enrichment.json'), `${JSON.stringify({ generated, items: ordered }, null, 2)}\n`);
fs.writeFileSync(path.join(root, 'build', 'research', 'qa-index.json'), `${JSON.stringify(qa, null, 2)}\n`);

const tally = (key) => Object.values(qa).reduce((m, q) => ({ ...m, [q[key] || 'none']: (m[q[key] || 'none'] || 0) + 1 }), {});
console.log(`merged ${Object.keys(ordered).length} items (generated ${generated})`);
console.log('by kind      ', JSON.stringify(Object.values(qa).reduce((m, q) => ({ ...m, [q.kind]: (m[q.kind] || 0) + 1 }), {})));
console.log('by match     ', JSON.stringify(tally('match')));
console.log('by confidence', JSON.stringify(tally('confidence')));
console.log('flagged      ', Object.values(qa).filter((q) => q.flag).length, ' with note', Object.values(qa).filter((q) => q.note).length);
