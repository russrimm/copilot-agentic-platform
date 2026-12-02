'use strict';
// Usage: node learn-search.js "<query>" [--top 6]
// Prints compact results from the public Microsoft Learn search API (en-us).

const { get } = require('./lib/net');

async function main() {
  const args = process.argv.slice(2);
  const topIdx = args.indexOf('--top');
  const top = topIdx >= 0 ? Number(args.splice(topIdx, 2)[1]) || 6 : 6;
  const query = args.join(' ').trim();
  if (!query) {
    console.error('usage: node learn-search.js "<query>" [--top 6]');
    process.exit(2);
  }
  const url = `https://learn.microsoft.com/api/search?search=${encodeURIComponent(query)}&locale=en-us&%24top=${top}`;
  const res = await get(url, { accept: 'application/json' });
  if (res.status !== 200) {
    console.error(`search failed: HTTP ${res.status}`);
    process.exit(1);
  }
  const data = JSON.parse(res.text);
  const results = Array.isArray(data.results) ? data.results : [];
  console.log(`query: ${query}  (${results.length} results)`);
  results.forEach((r, i) => {
    const desc = String(r.description || '').replace(/\s+/g, ' ').trim().slice(0, 190);
    console.log(`${i + 1}. ${String(r.title || '').trim()}\n   ${r.url}\n   ${desc}`);
  });
}

main().catch((err) => {
  console.error(`search error: ${err.message}`);
  process.exit(1);
});
