'use strict';
// Usage: node tools/make-status-audit-batches.js [--max 6]
// Lists every product the public chart shows as Preview or "Status not stated" (after data/status-overrides.json,
// without the items in site.omit.json) and splits them into research batches of related families.
// Writes build/research/status-audit/items.json and build/research/status-audit/batches/batch-NN.json.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'build', 'research', 'status-audit');
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), 'utf8'));

const maxIdx = process.argv.indexOf('--max');
const MAX = maxIdx >= 0 ? Number(process.argv[maxIdx + 1]) || 6 : 6;
const AS_OF = 'December 2, 2026';
const LABELS = { preview: 'Preview', nostatus: 'Status not stated' };

const catalog = readJson('data', 'catalog.json');
const enrichment = readJson('data', 'enrichment.json').items || {};
const overrides = new Map(readJson('data', 'status-overrides.json').overrides.map((o) => [o.id, o.to]));
const omitted = new Set(readJson('site.omit.json').omit.map((o) => o.name));

const families = [];
catalog.layers.forEach((layer) => {
  layer.families.forEach((family) => {
    const items = [];
    family.products.forEach((product) => {
      const status = overrides.get(product.id) || product.status;
      if (!LABELS[status] || omitted.has(product.name)) return;
      const e = enrichment[product.id] || {};
      items.push({
        id: product.id,
        name: product.name,
        layer: layer.name,
        family: family.name,
        chartStatus: status,
        chartStatusLabel: LABELS[status],
        leads: {
          summary: e.summary || '',
          learn: e.learn || null,
          also: e.also || [],
          note: e.note || '',
        },
      });
    });
    if (items.length) families.push(items);
  });
});

// Related families stay together; a family larger than MAX is split into balanced pieces.
const chunks = [];
let current = [];
const flush = () => {
  if (current.length) chunks.push(current);
  current = [];
};
families.forEach((items) => {
  if (items.length > MAX) {
    flush();
    const pieces = Math.ceil(items.length / MAX);
    const size = Math.ceil(items.length / pieces);
    for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  } else if (current.length + items.length > MAX) {
    flush();
    current = items.slice();
  } else {
    current = current.concat(items);
  }
});
flush();

fs.rmSync(path.join(outDir, 'batches'), { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'batches'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'out'), { recursive: true });

const all = chunks.flat();
fs.writeFileSync(path.join(outDir, 'items.json'), `${JSON.stringify({ asOf: AS_OF, items: all }, null, 2)}\n`);
chunks.forEach((items, i) => {
  const batch = `batch-${String(i + 1).padStart(2, '0')}`;
  fs.writeFileSync(path.join(outDir, 'batches', `${batch}.json`), `${JSON.stringify({ batch, asOf: AS_OF, items }, null, 2)}\n`);
  console.log(`${batch}: ${items.length} items  (${[...new Set(items.map((x) => x.family))].join('; ')})`);
});
console.log(`total: ${all.length} items in ${chunks.length} batches (statuses: ${Object.keys(LABELS).map((k) => `${k}=${all.filter((x) => x.chartStatus === k).length}`).join(', ')})`);
