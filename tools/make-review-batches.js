'use strict';
// Usage: node tools/make-review-batches.js [size]
// Selects the items an independent reviewer must re-verify against their sources and writes
// build/research/review/batch-NN.json. Selection:
//   - every item whose Learn link is not a dedicated page (related / hub)
//   - every low-confidence item
//   - every item whose user-visible note contains a digit (dates, versions, counts)
//   - a seeded 15% random sample of everything else (reproducible)

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const size = Number(process.argv[2]) || 26;
const qa = JSON.parse(fs.readFileSync(path.join(root, 'build', 'research', 'qa-index.json'), 'utf8'));
const data = JSON.parse(fs.readFileSync(path.join(root, 'data', 'enrichment.json'), 'utf8')).items;
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
const statusLabel = Object.fromEntries(catalog.statuses.map((s) => [s.id, s.label]));

const ctx = {};
catalog.layers.forEach((l) => {
  ctx[l.id] = { layer: l.name };
  l.families.forEach((f) => {
    ctx[f.id] = { layer: l.name };
    f.products.forEach((p) => { ctx[p.id] = { layer: l.name, family: f.name, status: statusLabel[p.status] }; });
  });
});

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const must = new Set();
const reasons = {};
const why = (id, r) => { must.add(id); (reasons[id] = reasons[id] || []).push(r); };
Object.entries(qa).forEach(([id, q]) => {
  if (q.match !== 'dedicated') why(id, `link is ${q.match}`);
  if (q.confidence === 'low') why(id, 'low confidence');
  if (q.note && /\d/.test(q.note)) why(id, 'note contains a date or number');
});

const rest = Object.keys(qa).filter((id) => !must.has(id));
const rand = rng(20261201);
const sample = rest.filter(() => rand() < 0.15);
sample.forEach((id) => why(id, 'random sample'));

const selected = Object.keys(qa).filter((id) => must.has(id));
// keep chart order, then deal round-robin so each reviewer gets a mix of topics
const buckets = Array.from({ length: Math.ceil(selected.length / size) }, () => []);
selected.forEach((id, i) => buckets[i % buckets.length].push(id));

const outDir = path.join(root, 'build', 'research', 'review');
fs.mkdirSync(path.join(outDir, 'out'), { recursive: true });
fs.readdirSync(outDir).filter((f) => f.endsWith('.json')).forEach((f) => fs.unlinkSync(path.join(outDir, f)));

buckets.forEach((ids, i) => {
  const name = `batch-${String(i + 1).padStart(2, '0')}`;
  const items = ids.map((id) => ({
    id,
    kind: qa[id].kind,
    name: qa[id].name,
    ...ctx[id],
    reasons: reasons[id],
    researcherFlag: qa[id].flag || undefined,
    confidence: qa[id].confidence,
    current: data[id],
  }));
  fs.writeFileSync(path.join(outDir, `${name}.json`), `${JSON.stringify({ batch: name, items }, null, 2)}\n`);
  console.log(`${name}: ${items.length} items`);
});
console.log(`selected ${selected.length} of ${Object.keys(qa).length} (${must.size - sample.length} required + ${sample.length} sampled) in ${buckets.length} review batches`);
