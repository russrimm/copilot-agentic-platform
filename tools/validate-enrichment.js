'use strict';
// Usage: node validate-enrichment.js <file.json> [--items <batch.json>] [--fix] [--offline]
// Checks schema, writing rules, US English and (unless --offline) that every URL resolves to a real page.
// --fix rewrites the file with normalized URLs and redirect targets.

const fs = require('fs');
const { get } = require('./lib/net');
const { pageTitle, normalizeUrl, NOT_FOUND_TITLE } = require('./lib/html');

const MATCH = new Set(['dedicated', 'related', 'hub']);
const CONFIDENCE = new Set(['high', 'medium', 'low']);
const ALLOWED_HOSTS = new Set(['learn.microsoft.com', 'docs.github.com']);

const BRITISH = [
  'colour', 'behaviour', 'organis', 'centre', 'analyse', 'catalogue', 'licence', 'optimis', 'utilis', 'customis',
  'personalis', 'recognis', 'summaris', 'authoris', 'centralis', 'standardis', 'minimis', 'prioritis', 'visualis',
  'favour', 'programme', 'defence', 'whilst', 'modelling', 'labelled', 'labelling', 'travelling', 'judgement',
  'artefact', 'neighbour', 'honour', 'practise', 'emphasis(e|ed|ing)\\b', 'synchronis', 'normalis', 'virtualis',
  'monetis', 'capitalis', 'categoris', 'finalis', 'initialis', 'penalis', 'specialis', 'generalis', 'mobilis',
  '\\bgrey\\b', '\\benrol\\b', '\\bfulfil\\b',
];
const BRITISH_RE = new RegExp(`\\b(${BRITISH.join('|')})`, 'i');

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

function kindOf(id, known) {
  if (known && known[id]) return known[id];
  if (id.startsWith('p-')) return 'product';
  if (id.startsWith('f-')) return 'family';
  return 'layer';
}

function checkItem(id, it, kind, out, { expectConfidence = true } = {}) {
  const err = (m) => out.errors.push(`${id}: ${m}`);
  const warn = (m) => out.warnings.push(`${id}: ${m}`);
  if (!it || typeof it !== 'object') return err('missing item');

  const needsSummary = kind !== 'layer';
  if (needsSummary) {
    const n = words(it.summary);
    if (!it.summary) err('summary is required');
    else {
      if (n < 8) err(`summary too short (${n} words)`);
      if (n > 60) err(`summary too long (${n} words; max 60)`);
      else if (n > 48) warn(`summary is long (${n} words; aim for 25-45)`);
    }
  } else if (it.summary) warn('layers do not need a summary (chart text is used)');

  const hl = Array.isArray(it.highlights) ? it.highlights : [];
  if (kind === 'product' && (hl.length < 2 || hl.length > 3)) err(`highlights must have 2-3 entries (has ${hl.length})`);
  if (kind !== 'product' && hl.length > 3) err('highlights must have at most 3 entries');
  hl.forEach((h, i) => {
    const n = words(h);
    if (typeof h !== 'string' || n < 3) err(`highlight ${i + 1} too short`);
    else if (n > 24) err(`highlight ${i + 1} too long (${n} words)`);
    else if (n > 18) warn(`highlight ${i + 1} is long (${n} words)`);
  });

  const text = [it.summary, ...hl, it.note].filter(Boolean).join(' ');
  if (BRITISH_RE.test(text)) warn(`possible non-US spelling: "${(text.match(BRITISH_RE) || [])[0]}"`);
  if (/\u2014/.test(text)) warn('contains an em dash; use a comma, colon or en dash instead');
  if (/[`*[\]]|\*\*/.test(text)) err('summary/highlights must be plain text (no markdown)');
  if (/\b(generally available|public preview|private preview|in preview|is GA)\b/i.test(it.summary || '')) warn('summary mentions availability status; the chart shows status separately');

  const l = it.learn;
  if (!l || typeof l !== 'object') err('learn link is required');
  else {
    let host = '';
    try { host = new URL(l.url).hostname; } catch { err('learn.url is not a valid URL'); }
    if (host && host !== 'learn.microsoft.com') err(`learn.url must be on learn.microsoft.com (got ${host})`);
    if (!MATCH.has(l.match)) err('learn.match must be dedicated, related or hub');
    if (!l.title || !String(l.title).trim()) err('learn.title is required');
  }

  if (it.also !== undefined && !Array.isArray(it.also)) err('also must be an array');
  (it.also || []).forEach((a, i) => {
    let host = '';
    try { host = new URL(a.url).hostname; } catch { err(`also[${i}].url is not a valid URL`); }
    if (host && !ALLOWED_HOSTS.has(host)) err(`also[${i}] host not allowed: ${host}`);
    if (!a.label || String(a.label).length > 70) err(`also[${i}].label missing or over 70 characters`);
  });
  if ((it.also || []).length > 3) err('also allows at most 3 links');
  if (it.confidence !== undefined && !CONFIDENCE.has(it.confidence)) err('confidence must be high, medium or low');
  if (it.confidence === undefined && expectConfidence) warn('confidence missing');
}

async function checkUrl(url) {
  try {
    const res = await get(url, { retries: 2, hosts: [...ALLOWED_HOSTS] });
    const title = pageTitle(res.text);
    if (res.status !== 200) return { ok: false, reason: `HTTP ${res.status}` };
    if (NOT_FOUND_TITLE.test(title) && !/404/.test(url)) return { ok: false, reason: `not-found page ("${title.slice(0, 60)}")` };
    return { ok: true, finalUrl: normalizeUrl(res.url), title };
  } catch (err) {
    return { ok: false, reason: `network error: ${err.message}` };
  }
}

async function pool(list, size, fn) {
  const results = [];
  let next = 0;
  const workers = Array.from({ length: Math.min(size, list.length) }, async () => {
    while (next < list.length) {
      const i = next;
      next += 1;
      results[i] = await fn(list[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const itemsIdx = args.indexOf('--items');
  const itemsFile = itemsIdx >= 0 ? args[itemsIdx + 1] : null;
  // The value after --items is not the file to validate. Without --items there is nothing to skip.
  const file = args.find((a, i) => !a.startsWith('--') && !(itemsIdx >= 0 && i === itemsIdx + 1));
  const fix = args.includes('--fix');
  const offline = args.includes('--offline');
  if (!file) {
    console.error('usage: node validate-enrichment.js <file.json> [--items <batch.json>] [--fix] [--offline]');
    process.exit(2);
  }

  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const map = doc.items && typeof doc.items === 'object' ? doc.items : doc;
  const out = { errors: [], warnings: [] };

  const kinds = {};
  let expected = null;
  if (itemsFile) {
    const spec = JSON.parse(fs.readFileSync(itemsFile, 'utf8'));
    const specItems = Array.isArray(spec) ? spec : spec.items;
    expected = specItems.map((i) => i.id);
    specItems.forEach((i) => { kinds[i.id] = i.kind; });
    expected.filter((id) => !map[id]).forEach((id) => out.errors.push(`${id}: missing from output`));
    Object.keys(map).filter((id) => !kinds[id]).forEach((id) => out.errors.push(`${id}: not part of this batch`));
  }

  // Research batches carry a confidence rating; the merged data/enrichment.json does not, so only batches are checked for it.
  const expectConfidence = typeof doc.batch === 'string';
  Object.keys(map).forEach((id) => checkItem(id, map[id], kindOf(id, kinds), out, { expectConfidence }));

  if (!offline) {
    const refs = [];
    Object.entries(map).forEach(([id, it]) => {
      if (it && it.learn && it.learn.url) refs.push({ id, slot: 'learn', ref: it.learn });
      (it && it.also ? it.also : []).forEach((a, i) => refs.push({ id, slot: `also[${i}]`, ref: a }));
    });
    const unique = [...new Set(refs.map((r) => { try { return normalizeUrl(r.ref.url); } catch { return r.ref.url; } }))];
    const checked = new Map();
    const results = await pool(unique, 6, checkUrl);
    unique.forEach((u, i) => checked.set(u, results[i]));
    refs.forEach((r) => {
      let norm;
      try { norm = normalizeUrl(r.ref.url); } catch { return; }
      const res = checked.get(norm);
      if (!res.ok) {
        out.errors.push(`${r.id}: ${r.slot} URL failed (${res.reason}): ${r.ref.url}`);
        return;
      }
      const host = new URL(res.finalUrl).hostname;
      if (!ALLOWED_HOSTS.has(host)) out.errors.push(`${r.id}: ${r.slot} redirects off-site to ${res.finalUrl}`);
      if (res.finalUrl !== r.ref.url) {
        if (res.finalUrl !== norm) out.warnings.push(`${r.id}: ${r.slot} redirected ${r.ref.url} -> ${res.finalUrl}`);
        if (fix) r.ref.url = res.finalUrl;
      }
    });
    if (fix) fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
    console.log(`urls checked: ${unique.length}`);
  }

  const total = Object.keys(map).length;
  console.log(`items: ${total}${expected ? ` / expected ${expected.length}` : ''}`);
  out.warnings.forEach((w) => console.log(`WARN  ${w}`));
  out.errors.forEach((e) => console.log(`ERROR ${e}`));
  console.log(out.errors.length ? `FAILED: ${out.errors.length} error(s), ${out.warnings.length} warning(s)` : `OK: 0 errors, ${out.warnings.length} warning(s)`);
  process.exit(out.errors.length ? 1 : 0);
}

main().catch((err) => {
  console.error(`validate error: ${err.stack || err.message}`);
  process.exit(1);
});
