'use strict';
// Usage: node tools/make-status-review-batches.js [--max 6]
// Reads the research outputs (build/research/status-audit/out/batch-NN.json and .verify.json), the blog audit cross-check
// (blog-audit.json) and writes the items that need an independent review to
// build/research/status-audit/review/batches/review-NN.json, plus review/selection.json.
//
// Selected: every proposed change; every item where the blog audit verified a different status than the agent proposed;
// every "confirmed" verdict that is not high confidence; every item that has no research result.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'build', 'research', 'status-audit');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const maxIdx = process.argv.indexOf('--max');
const MAX = maxIdx >= 0 ? Number(process.argv[maxIdx + 1]) || 6 : 6;

const { asOf, items } = readJson(path.join(dir, 'items.json'));
const blog = fs.existsSync(path.join(dir, 'blog-audit.json')) ? readJson(path.join(dir, 'blog-audit.json')).items : {};

const research = {};
const verify = {};
fs.readdirSync(path.join(dir, 'out'))
  .filter((f) => /^batch-\d+\.json$/.test(f))
  .forEach((f) => {
    Object.assign(research, readJson(path.join(dir, 'out', f)).items || {});
    const vf = path.join(dir, 'out', f.replace(/\.json$/, '.verify.json'));
    if (fs.existsSync(vf)) Object.assign(verify, readJson(vf).items || {});
  });

const selected = [];
const quiet = [];
items.forEach((it) => {
  const r = research[it.id];
  const b = blog[it.id];
  const reasons = [];
  if (!r) reasons.push('no research result');
  else {
    if (r.verdict === 'change') reasons.push(`agent proposes ${it.chartStatus} -> ${r.proposedStatus}`);
    if (b && b.reviewed && b.verdict === 'verified' && b.status !== r.proposedStatus) {
      reasons.push(`blog audit verified "${b.status}", agent says "${r.proposedStatus}" (${r.verdict})`);
    }
    if (r.verdict === 'confirmed' && r.confidence !== 'high') reasons.push(`confirmed with ${r.confidence} confidence`);
  }
  if (reasons.length) {
    selected.push({
      id: it.id,
      name: it.name,
      layer: it.layer,
      family: it.family,
      chartStatus: it.chartStatus,
      chartStatusLabel: it.chartStatusLabel,
      reasons,
      agent: r || null,
      verify: verify[it.id] || [],
      blog: b && b.reviewed ? b : null,
    });
  } else {
    quiet.push({ id: it.id, name: it.name, verdict: r.verdict, status: r.proposedStatus, confidence: r.confidence });
  }
});

fs.rmSync(path.join(dir, 'review', 'batches'), { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'review', 'batches'), { recursive: true });
fs.mkdirSync(path.join(dir, 'review', 'out'), { recursive: true });

// Balanced batches of at most MAX items, in the order of the chart so related families stay together.
const pieces = Math.max(1, Math.ceil(selected.length / MAX));
const size = Math.max(1, Math.ceil(selected.length / pieces));
const balanced = [];
for (let i = 0; i < selected.length; i += size) balanced.push(selected.slice(i, i + size));

balanced.forEach((batchItems, i) => {
  const batch = `review-${String(i + 1).padStart(2, '0')}`;
  fs.writeFileSync(path.join(dir, 'review', 'batches', `${batch}.json`), `${JSON.stringify({ batch, asOf, items: batchItems }, null, 2)}\n`);
  console.log(`${batch}: ${batchItems.length} items`);
  batchItems.forEach((x) => console.log(`   ${x.id}  [${x.reasons.join(' | ')}]`));
});
fs.writeFileSync(path.join(dir, 'review', 'selection.json'), `${JSON.stringify({ asOf, selected: selected.map((x) => ({ id: x.id, reasons: x.reasons })), notSelected: quiet }, null, 2)}\n`);
console.log(`selected ${selected.length} of ${items.length} for review in ${balanced.length} batches; ${quiet.length} not selected`);
