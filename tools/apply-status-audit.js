'use strict';
// Usage: node tools/apply-status-audit.js [--dry-run]
// Turns the audit results into corrections in data/status-overrides.json and writes build/research/status-audit/report.md.
//
// A correction is applied only when the final result for an item is a change (decision accept or adjust, high or medium
// confidence), it went through the independent review, and at least one of its item-level sources had its quote confirmed
// on the live page by tools/validate-status-audit.js. Anything else leaves the dot as it is and is listed in the report.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'build', 'research', 'status-audit');
const dryRun = process.argv.includes('--dry-run');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const DATE = 'December 2, 2026';

const { items } = readJson(path.join(dir, 'items.json'));
const catalog = readJson(path.join(root, 'data', 'catalog.json'));
const overridesPath = path.join(root, 'data', 'status-overrides.json');
const overridesDoc = readJson(overridesPath);
const blog = fs.existsSync(path.join(dir, 'blog-audit.json')) ? readJson(path.join(dir, 'blog-audit.json')).items : {};

const catalogStatus = new Map();
catalog.layers.forEach((l) => l.families.forEach((f) => f.products.forEach((p) => catalogStatus.set(p.id, p.status))));
const labels = new Map(catalog.statuses.map((s) => [s.id, s.label]));

const collect = (folder, pattern) => {
  const out = { items: {}, verify: {} };
  if (!fs.existsSync(folder)) return out;
  fs.readdirSync(folder)
    .filter((f) => pattern.test(f))
    .forEach((f) => {
      Object.assign(out.items, readJson(path.join(folder, f)).items || {});
      const vf = path.join(folder, f.replace(/\.json$/, '.verify.json'));
      if (fs.existsSync(vf)) Object.assign(out.verify, readJson(vf).items || {});
    });
  return out;
};
const research = collect(path.join(dir, 'out'), /^batch-\d+\.json$/);
const review = collect(path.join(dir, 'review', 'out'), /^review-\d+\.json$/);

const existing = new Set(overridesDoc.overrides.map((o) => o.id));
const applied = [];
const skipped = [];
const unchanged = [];

items.forEach((it) => {
  const r = review.items[it.id];
  const base = research.items[it.id];
  const final = r || base;
  const verify = (r ? review.verify : research.verify)[it.id] || [];
  if (!final) return skipped.push({ it, why: 'no result at all' });
  if (final.verdict !== 'change') return unchanged.push({ it, final, reviewed: Boolean(r) });
  if (!r) return skipped.push({ it, final, why: 'proposed change was never independently reviewed' });
  if (!['accept', 'adjust'].includes(r.decision)) return skipped.push({ it, final, why: `review decision is ${r.decision}` });
  if (!['high', 'medium'].includes(r.confidence)) return skipped.push({ it, final, why: `confidence is ${r.confidence}` });
  if (r.proposedStatus === it.chartStatus || !labels.has(r.proposedStatus)) return skipped.push({ it, final, why: 'status is not a valid change' });
  if (existing.has(it.id)) return skipped.push({ it, final, why: 'an override already exists' });
  const itemSources = (r.sources || []).filter((s) => s.supports === 'item');
  const confirmed = verify.some((v) => v.quoteVerified === true && itemSources.some((s) => s.url === v.url));
  if (!confirmed) return skipped.push({ it, final, why: 'no item-level quote was confirmed on a live page' });
  const ordered = [...itemSources, ...(r.sources || []).filter((s) => s.supports !== 'item')];
  const entry = {
    id: it.id,
    name: it.name,
    from: catalogStatus.get(it.id),
    to: r.proposedStatus,
    date: DATE,
    evidence: r.evidence,
    ...(r.scopeNotes ? { notes: r.scopeNotes } : {}),
    sources: [...new Set(ordered.map((s) => s.url))],
  };
  if (entry.from !== it.chartStatus) return skipped.push({ it, final, why: `catalog status is ${entry.from}, not ${it.chartStatus}` });
  applied.push({ it, final: r, entry, quote: itemSources[0] });
});

const lines = [];
lines.push(`# Status audit result (${DATE})`, '');
lines.push(`${items.length} products shown as Preview or "Status not stated" were checked against official sources.`);
lines.push(`${applied.length} corrections applied, ${unchanged.length} left unchanged, ${skipped.length} change(s) not applied.`, '');
lines.push(`## Corrections applied (${applied.length})`, '');
applied.forEach(({ it, final, entry, quote }) => {
  lines.push(`- **${it.name}**: ${labels.get(it.chartStatus)} to ${labels.get(entry.to)} (${final.confidence}). ${entry.evidence}`);
  if (quote) lines.push(`  - ${quote.publisher || 'Source'}, ${quote.published}: ${quote.url}`);
});
lines.push('', `## Left unchanged (${unchanged.length})`, '');
['confirmed', 'mixed', 'unresolved'].forEach((v) => {
  const group = unchanged.filter((x) => x.final.verdict === v);
  lines.push(`### ${v} (${group.length})`, '');
  group.forEach(({ it, final }) => {
    const b = blog[it.id];
    const note = b && b.reviewed && b.verdict === 'verified' && b.status !== it.chartStatus ? ` [blog audit verified ${b.status}]` : '';
    lines.push(`- ${it.name} (${labels.get(it.chartStatus)}): ${final.evidence || ''}${note}`);
  });
  lines.push('');
});
lines.push(`## Changes not applied (${skipped.length})`, '');
skipped.forEach(({ it, final, why }) => lines.push(`- ${it.name}: ${why}${final ? ` (proposed ${final.proposedStatus}, ${final.confidence})` : ''}`));
lines.push('');

console.log(`applied ${applied.length}, unchanged ${unchanged.length}, not applied ${skipped.length}`);
applied.forEach(({ it, entry }) => console.log(`  + ${it.name}: ${entry.from} -> ${entry.to}`));
skipped.forEach(({ it, why }) => console.log(`  ! ${it.name}: ${why}`));

if (dryRun) {
  console.log('dry run: nothing written');
} else {
  overridesDoc.overrides.push(...applied.map((a) => a.entry));
  fs.writeFileSync(overridesPath, `${JSON.stringify(overridesDoc, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'report.md'), `${lines.join('\n')}\n`);
  console.log(`wrote ${path.relative(root, overridesPath)} (${overridesDoc.overrides.length} overrides) and build/research/status-audit/report.md`);
}
