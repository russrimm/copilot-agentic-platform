'use strict';
// Usage: node learn-peek.js <url> [--chars 1800] [--headings]
// Fetches a Learn (or docs.github.com) page and prints a compact, grounded extract:
// final URL, HTTP status, title, meta description, last-updated date and the opening article text.

const { get } = require('./lib/net');
const { pageTitle, metaContent, mainText, headings, normalizeUrl, NOT_FOUND_TITLE } = require('./lib/html');

async function main() {
  const args = process.argv.slice(2);
  const charsIdx = args.indexOf('--chars');
  const chars = charsIdx >= 0 ? Number(args.splice(charsIdx, 2)[1]) || 1800 : 1800;
  const showHeadings = args.includes('--headings');
  const target = args.find((a) => !a.startsWith('--'));
  if (!target) {
    console.error('usage: node learn-peek.js <url> [--chars 1800] [--headings]');
    process.exit(2);
  }
  const res = await get(normalizeUrl(target));
  const title = pageTitle(res.text);
  console.log(`URL: ${res.url}`);
  console.log(`STATUS: ${res.status}${NOT_FOUND_TITLE.test(title) ? '  (looks like a not-found page)' : ''}`);
  console.log(`TITLE: ${title}`);
  console.log(`DESCRIPTION: ${metaContent(res.text, 'description')}`);
  const updated = metaContent(res.text, 'ms.date') || metaContent(res.text, 'updated_at');
  if (updated) console.log(`UPDATED: ${updated}`);
  if (showHeadings) console.log(`HEADINGS: ${headings(res.text, 2).slice(0, 14).join(' | ')}`);
  console.log(`TEXT: ${mainText(res.text).replace(/\s+/g, ' ').slice(0, chars)}`);
}

main().catch((err) => {
  console.error(`peek error: ${err.message}`);
  process.exit(1);
});
