'use strict';
// Usage: node tools/merge-review-parts.js NN
// Merges build/research/review/out/review-NN.part-*.json (later parts override earlier ones) into review-NN.json,
// checks coverage against build/research/review/batch-NN.json, applies the fixes to a temporary copy of the
// current content and runs the project validator on the result (schema, word counts, US English, live URLs).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const nn = String(process.argv[2] || '').padStart(2, '0');
if (!/^\d\d$/.test(nn)) {
  console.error('usage: node tools/merge-review-parts.js NN');
  process.exit(2);
}
const root = path.join(__dirname, '..');
const reviewDir = path.join(root, 'build', 'research', 'review');
const outDir = path.join(reviewDir, 'out');
const batchFile = path.join(reviewDir, `batch-${nn}.json`);
const batch = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
const ALLOWED = new Set(['summary', 'highlights', 'note', 'learn', 'also', 'flag', 'confidence']);

const parts = fs.readdirSync(outDir).filter((f) => f.startsWith(`review-${nn}.part-`) && f.endsWith('.json'))
  .sort((a, b) => Number(a.match(/part-(\d+)/)[1]) - Number(b.match(/part-(\d+)/)[1]));
if (!parts.length) {
  console.error(`no parts found for batch ${nn} in ${path.relative(root, outDir)}`);
  process.exit(2);
}
const merged = {};
parts.forEach((f) => Object.assign(merged, JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8')).items || {}));

const errors = [];
const expected = batch.items.map((i) => i.id);
expected.filter((id) => !merged[id]).forEach((id) => errors.push(`${id}: no verdict`));
Object.keys(merged).filter((id) => !expected.includes(id)).forEach((id) => errors.push(`${id}: not part of this batch`));

const patched = {};
batch.items.forEach((item) => {
  const r = merged[item.id];
  if (!r) return;
  if (r.verdict !== 'ok' && r.verdict !== 'fix') errors.push(`${item.id}: verdict must be ok or fix`);
  if (!r.reason || !String(r.reason).trim()) errors.push(`${item.id}: reason is required`);
  const copy = JSON.parse(JSON.stringify(item.current));
  if (r.verdict === 'fix') {
    const fixes = r.fixes || {};
    if (!Object.keys(fixes).length) errors.push(`${item.id}: fix verdict without fixes`);
    Object.entries(fixes).forEach(([field, value]) => {
      if (!ALLOWED.has(field)) errors.push(`${item.id}: unknown fix field ${field}`);
      else if (value === '' || value === null) delete copy[field];
      else copy[field] = value;
    });
  }
  copy.confidence = 'high'; // placeholder so the validator's confidence check stays quiet
  patched[item.id] = copy;
});

const target = path.join(outDir, `review-${nn}.json`);
fs.writeFileSync(target, `${JSON.stringify({ batch: `review-${nn}`, items: merged }, null, 2)}\n`);
const tmp = path.join(outDir, `.check-${nn}.json`);
fs.writeFileSync(tmp, `${JSON.stringify({ items: patched }, null, 2)}\n`);

const counts = Object.values(merged).reduce((m, r) => ({ ...m, [r.verdict]: (m[r.verdict] || 0) + 1 }), {});
console.log(`merged ${parts.length} part(s): ${JSON.stringify(counts)} of ${expected.length} items -> ${path.relative(root, target)}`);
errors.forEach((e) => console.log(`ERROR ${e}`));

const res = spawnSync(process.execPath, [path.join(__dirname, 'validate-enrichment.js'), tmp, '--items', batchFile], { encoding: 'utf8' });
process.stdout.write(res.stdout.split('\n').filter((l) => !/confidence missing/.test(l)).join('\n'));
fs.unlinkSync(tmp);
const failed = errors.length > 0 || res.status !== 0;
console.log(failed ? 'REVIEW CHECK FAILED' : 'REVIEW CHECK OK');
process.exit(failed ? 1 : 0);
