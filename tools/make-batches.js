'use strict';
// Usage: node make-batches.js [cap]
// Splits the catalog into research batches (families stay together) and writes
// build/research/items.json plus build/research/batches/batch-NN.json.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
const cap = Number(process.argv[2]) || 26;
const statusLabel = Object.fromEntries(catalog.statuses.map((s) => [s.id, s.label]));

const groups = [];
catalog.layers.forEach((layer) => {
  const layerItem = {
    id: layer.id,
    kind: 'layer',
    name: layer.name,
    kicker: layer.kicker,
    description: layer.description,
    families: layer.families.map((f) => f.name),
  };
  layer.families.forEach((fam, idx) => {
    const group = [];
    if (idx === 0) group.push(layerItem);
    group.push({
      id: fam.id,
      kind: 'family',
      name: fam.name,
      subtitle: fam.subtitle || undefined,
      layer: layer.name,
      members: fam.products.map((p) => p.name),
    });
    fam.products.forEach((p) => {
      group.push({ id: p.id, kind: 'product', name: p.name, status: statusLabel[p.status], layer: layer.name, family: fam.name });
    });
    groups.push({ order: groups.length, items: group });
  });
});

// first-fit decreasing, then restore chart order inside each batch
const bins = [];
[...groups].sort((a, b) => b.items.length - a.items.length).forEach((g) => {
  const bin = bins.find((b) => b.size + g.items.length <= cap);
  if (bin) {
    bin.groups.push(g);
    bin.size += g.items.length;
  } else bins.push({ groups: [g], size: g.items.length });
});
bins.sort((a, b) => Math.min(...a.groups.map((g) => g.order)) - Math.min(...b.groups.map((g) => g.order)));

const outDir = path.join(root, 'build', 'research', 'batches');
fs.mkdirSync(outDir, { recursive: true });
fs.readdirSync(outDir).filter((f) => f.endsWith('.json')).forEach((f) => fs.unlinkSync(path.join(outDir, f)));

const all = [];
bins.forEach((bin, i) => {
  const name = `batch-${String(i + 1).padStart(2, '0')}`;
  const items = bin.groups.sort((a, b) => a.order - b.order).flatMap((g) => g.items);
  fs.writeFileSync(path.join(outDir, `${name}.json`), `${JSON.stringify({ batch: name, items }, null, 2)}\n`);
  all.push(...items);
  const kinds = items.reduce((m, it) => ({ ...m, [it.kind]: (m[it.kind] || 0) + 1 }), {});
  console.log(`${name}: ${items.length} items ${JSON.stringify(kinds)}  (${bin.groups.length} groups)`);
});
fs.writeFileSync(path.join(root, 'build', 'research', 'items.json'), `${JSON.stringify(all, null, 2)}\n`);
console.log(`total ${all.length} items in ${bins.length} batches`);
if (all.length !== 342) throw new Error(`expected 342 items, got ${all.length}`);
