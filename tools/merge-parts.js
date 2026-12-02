'use strict';
// Usage: node merge-parts.js <batch-name>
// Merges build/research/out/<batch>.part-*.json (each { "items": { id: {...} } }) into <batch>.json
// in batch order, then runs the validator with --fix. After the first merge edit <batch>.json directly.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const batch = process.argv[2];
if (!batch) {
  console.error('usage: node merge-parts.js <batch-name>');
  process.exit(2);
}
const root = path.join(__dirname, '..');
const outDir = path.join(root, 'build', 'research', 'out');
const batchFile = path.join(root, 'build', 'research', 'batches', `${batch}.json`);
const spec = JSON.parse(fs.readFileSync(batchFile, 'utf8'));

const parts = fs.readdirSync(outDir).filter((f) => f.startsWith(`${batch}.part-`) && f.endsWith('.json')).sort();
if (!parts.length) {
  console.error(`no parts found for ${batch} in ${outDir}`);
  process.exit(2);
}
const merged = {};
parts.forEach((f) => {
  const doc = JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'));
  Object.assign(merged, doc.items || doc);
});

const ordered = {};
spec.items.forEach((it) => { if (merged[it.id]) ordered[it.id] = merged[it.id]; });
Object.keys(merged).filter((id) => !ordered[id]).forEach((id) => { ordered[id] = merged[id]; });

const target = path.join(outDir, `${batch}.json`);
fs.writeFileSync(target, `${JSON.stringify({ batch, items: ordered }, null, 2)}\n`);
console.log(`merged ${parts.length} part(s), ${Object.keys(ordered).length} items -> ${path.relative(root, target)}`);

const res = spawnSync(process.execPath, [path.join(__dirname, 'validate-enrichment.js'), target, '--items', batchFile, '--fix'], { stdio: 'inherit' });
process.exit(res.status === null ? 1 : res.status);
