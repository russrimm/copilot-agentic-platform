'use strict';
// Usage: node tools/validate-status-audit.js <out-file.json> [--no-fetch]
// Validates a status-audit research file against its batch (build/research/status-audit/batches/<batch>.json) and
// re-fetches every source to confirm that the quoted sentence is on the page.
// Writes <out-file>.verify.json next to the file. Prints OK and exits 0, or prints the ERROR lines and exits 1.

const fs = require('fs');
const path = require('path');
const { get, sleep } = require('./lib/net');
const { stripTags, mainText, pageTitle, metaContent } = require('./lib/html');

const root = path.join(__dirname, '..');
const STATUSES = ['ga', 'available', 'rolling', 'frontier', 'preview', 'nostatus', 'retiring'];
const VERDICTS = ['change', 'confirmed', 'mixed', 'unresolved'];
const CONFIDENCE = ['high', 'medium', 'low'];
const SUPPORTS = ['item', 'feature', 'context'];
const AS_OF = '2026-12-02';
const HOSTS = [
  'learn.microsoft.com', 'www.microsoft.com', 'microsoft.com', 'techcommunity.microsoft.com', 'devblogs.microsoft.com',
  'azure.microsoft.com', 'github.blog', 'blog.github.com', 'docs.github.com', 'support.microsoft.com', 'news.microsoft.com',
  'developer.microsoft.com',
];
// Hosts a request may be redirected through: the allowed sources plus the two hosts used for GitHub Docs files.
const FETCH_HOSTS = [...HOSTS, 'raw.githubusercontent.com', 'github.com'];
const BRITISH = /\b(organis\w+|colour\w*|centre\w*|licence\w*|optimis\w+|catalogue\w*|analys(e|ed|es|ing)\b|labell\w+|behaviour\w*|favour\w*|programme\w*|enrol\b|utilis\w+|customis\w+|summaris\w+|recognis\w+|authoris\w+|minimis\w+)\b/i;

const args = process.argv.slice(2);
const noFetch = args.includes('--no-fetch');
const dirIdx = args.indexOf('--batch-dir');
const batchDir = dirIdx >= 0 ? path.resolve(root, args.splice(dirIdx, 2)[1] || '') : path.join(root, 'build', 'research', 'status-audit', 'batches');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('usage: node tools/validate-status-audit.js <out-file.json> [--no-fetch] [--batch-dir <dir>]');
  process.exit(2);
}

const errors = [];
const warns = [];
const err = (id, msg) => errors.push(`ERROR ${id}: ${msg}`);
const warn = (id, msg) => warns.push(`WARN  ${id}: ${msg}`);

const allowedUrl = (raw) => {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  if (HOSTS.includes(h)) return true;
  return (h === 'raw.githubusercontent.com' || h === 'github.com') && u.pathname.startsWith('/github/docs/');
};

const norm = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[\u2018\u2019\u201b\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function pageDates(html) {
  const found = new Set();
  ['article:published_time', 'article:modified_time', 'ms.date', 'updated_at', 'date'].forEach((name) => {
    const v = metaContent(html, name);
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) found.add(v.slice(0, 10));
  });
  const ld = html.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/);
  if (ld) found.add(ld[1]);
  return [...found].sort();
}

function previewMarkers(title, text) {
  const out = [];
  if (/\(preview\)|\bpreview\b/i.test(title)) out.push(`title: ${title.slice(0, 120)}`);
  const m = text.slice(0, 6000).match(/.{0,70}(prerelease documentation|is in (public |private )?preview|in public preview|public preview|private preview).{0,90}/i);
  if (m) out.push(`text: ${m[0].replace(/\s+/g, ' ').trim()}`);
  return out;
}

async function main() {
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`ERROR cannot read ${file}: ${e.message}`);
    process.exit(1);
  }
  const batchName = path.basename(file, '.json');
  const batchFile = path.join(batchDir, `${batchName}.json`);
  if (!fs.existsSync(batchFile)) {
    console.error(`ERROR no batch file for ${batchName}: ${batchFile}`);
    process.exit(1);
  }
  const expected = new Map(JSON.parse(fs.readFileSync(batchFile, 'utf8')).items.map((i) => [i.id, i]));
  const got = doc.items && typeof doc.items === 'object' ? doc.items : {};
  if (doc.batch !== batchName) err('file', `"batch" is "${doc.batch}", expected "${batchName}"`);

  expected.forEach((_, id) => {
    if (!got[id]) err(id, 'missing from the file');
  });
  Object.keys(got).forEach((id) => {
    if (!expected.has(id)) err(id, 'is not in this batch');
  });

  Object.entries(got).forEach(([id, it]) => {
    const exp = expected.get(id);
    if (!exp) return;
    if (it.chartStatus !== exp.chartStatus) err(id, `chartStatus is "${it.chartStatus}", the batch says "${exp.chartStatus}"`);
    if (!VERDICTS.includes(it.verdict)) err(id, `verdict must be one of ${VERDICTS.join(', ')}`);
    if (!STATUSES.includes(it.proposedStatus)) err(id, `proposedStatus must be one of ${STATUSES.join(', ')}`);
    if (!CONFIDENCE.includes(it.confidence)) err(id, `confidence must be one of ${CONFIDENCE.join(', ')}`);
    if (it.verdict === 'change') {
      if (it.proposedStatus === exp.chartStatus) err(id, 'verdict is change but proposedStatus equals the chart status');
      if (it.confidence === 'low') err(id, 'a change needs high or medium confidence; use unresolved otherwise');
    } else if (it.proposedStatus !== exp.chartStatus) {
      err(id, `proposedStatus must equal the chart status ("${exp.chartStatus}") unless the verdict is change`);
    }
    if (it.verdict === 'confirmed' && exp.chartStatus === 'nostatus') err(id, 'confirmed is not available for a "Status not stated" item');
    if (batchName.startsWith('review-') && !['accept', 'reject', 'adjust'].includes(it.decision)) err(id, 'a review needs decision accept, reject or adjust');
    if (it.decision !== undefined && ['accept', 'reject', 'adjust'].includes(it.decision)) {
      if (it.decision === 'reject' && it.verdict === 'change') err(id, 'decision reject cannot have verdict change');
      if (it.decision !== 'reject' && it.verdict !== 'change') err(id, `decision ${it.decision} needs verdict change`);
    }

    ['evidence', 'scopeNotes'].forEach((field) => {
      const v = it[field];
      if (v === undefined || v === '') {
        if (field === 'evidence') err(id, 'evidence is required');
        return;
      }
      if (typeof v !== 'string') return err(id, `${field} must be a string`);
      if (field === 'evidence' && (v.length < 20 || v.length > 600)) err(id, `evidence must be 20 to 600 characters (is ${v.length})`);
      if (/\u2014/.test(v)) err(id, `${field} contains an em dash`);
      if (/[`*#]/.test(v)) warn(id, `${field} contains markdown characters`);
      if (BRITISH.test(v)) warn(id, `${field} may use British spelling: ${(v.match(BRITISH) || [])[0]}`);
    });

    const sources = Array.isArray(it.sources) ? it.sources : null;
    if (!sources) return err(id, 'sources must be an array');
    if (sources.length > 5) err(id, 'at most 5 sources');
    if ((it.verdict === 'change' || it.verdict === 'confirmed') && !sources.some((s) => s.supports === 'item')) {
      err(id, `${it.verdict} needs at least one source with supports "item"`);
    }
    if (it.verdict === 'change' && it.confidence !== 'low' && sources.length === 0) err(id, 'a change needs sources');
    sources.forEach((s, i) => {
      const where = `sources[${i}]`;
      if (!allowedUrl(s.url || '')) err(id, `${where}.url is not an allowed official https URL: ${s.url}`);
      if (!s.title) err(id, `${where}.title is required`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s.published || '')) err(id, `${where}.published must be YYYY-MM-DD`);
      else if (s.published > AS_OF) err(id, `${where}.published is after ${AS_OF}`);
      if (!SUPPORTS.includes(s.supports)) err(id, `${where}.supports must be one of ${SUPPORTS.join(', ')}`);
      if (typeof s.quote !== 'string' || s.quote.length < 15 || s.quote.length > 400) err(id, `${where}.quote must be 15 to 400 characters`);
    });
  });

  const verify = {};
  if (!noFetch) {
    const cache = new Map();
    for (const [id, it] of Object.entries(got)) {
      if (!expected.has(id) || !Array.isArray(it.sources)) continue;
      verify[id] = [];
      for (const s of it.sources) {
        if (!allowedUrl(s.url || '') || typeof s.quote !== 'string') continue;
        let page = cache.get(s.url);
        if (!page) {
          page = { status: 0, finalUrl: s.url, title: '', dates: [], text: '', full: '', error: '' };
          try {
            const res = await get(s.url, { retries: 1, hosts: FETCH_HOSTS });
            page.status = res.status;
            page.finalUrl = res.url;
            page.title = pageTitle(res.text);
            page.dates = pageDates(res.text);
            page.text = norm(mainText(res.text));
            page.full = norm(stripTags(res.text));
          } catch (e) {
            page.error = String(e.message || e);
          }
          cache.set(s.url, page);
          await sleep(250);
        }
        const needsQuote = s.supports === 'item' && (it.verdict === 'change' || it.verdict === 'confirmed');
        const entry = { url: s.url, status: page.status, finalUrl: page.finalUrl, title: page.title, pageDates: page.dates, quoteVerified: null, previewMarkers: [] };
        if (page.error || page.status !== 200) {
          const why = page.error || `HTTP ${page.status}`;
          (needsQuote ? err : warn)(id, `could not read ${s.url} (${why})`);
        } else if (page.full.length < 600) {
          warn(id, `${s.url} has almost no static text (client-rendered?); the quote could not be checked`);
        } else {
          const q = norm(s.quote);
          entry.quoteVerified = page.text.includes(q) || page.full.includes(q);
          entry.previewMarkers = previewMarkers(page.title, page.full);
          if (!entry.quoteVerified) (needsQuote ? err : warn)(id, `quote not found on ${s.url}: "${s.quote.slice(0, 90)}"`);
          if (page.dates.length && !page.dates.some((d) => Math.abs(Date.parse(d) - Date.parse(s.published)) <= 3 * 86400000)) {
            warn(id, `published ${s.published} does not match the page dates (${page.dates.join(', ')}) for ${s.url}`);
          }
        }
        verify[id].push(entry);
      }
    }
    fs.writeFileSync(file.replace(/\.json$/, '.verify.json'), `${JSON.stringify({ file: path.basename(file), checkedAt: new Date().toISOString(), items: verify }, null, 2)}\n`);
  }

  const tally = Object.values(got).reduce((a, it) => ({ ...a, [it.verdict]: (a[it.verdict] || 0) + 1 }), {});
  console.log(`${path.basename(file)}: ${Object.keys(got).length}/${expected.size} items  ${JSON.stringify(tally)}`);
  Object.entries(got).forEach(([id, it]) => {
    const checks = (verify[id] || []).map((v) => (v.quoteVerified === true ? 'quote ok' : v.quoteVerified === false ? 'QUOTE MISSING' : 'unchecked')).join(', ');
    console.log(`  ${id}: ${it.verdict} -> ${it.proposedStatus} (${it.confidence})${checks ? `  [${checks}]` : ''}`);
  });
  warns.forEach((w) => console.log(w));
  if (errors.length) {
    errors.forEach((e) => console.log(e));
    console.log(`FAILED: ${errors.length} error(s)`);
    process.exit(1);
  }
  console.log('OK');
}

main().catch((e) => {
  console.error(`ERROR ${e.stack || e}`);
  process.exit(1);
});
