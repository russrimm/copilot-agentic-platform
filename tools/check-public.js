'use strict';
// Guard for the public build. Usage: node tools/check-public.js [html-file]   (default: pages/index.html)
// Fails when the page mentions an item listed in site.omit.json (by name or id), does not carry the reduced product count,
// or lacks the Content-Security-Policy that GitHub Pages cannot send as a header.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const file = path.resolve(process.argv[2] || path.join(root, 'pages', 'index.html'));
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), 'utf8'));
const productsOf = (catalog) => catalog.layers.flatMap((l) => l.families.flatMap((f) => f.products));

const fullProducts = productsOf(readJson('data', 'catalog.json'));
const omitted = readJson('site.omit.json').omit.map(({ name }) => {
  const product = fullProducts.find((p) => p.name === name);
  if (!product) throw new Error(`site.omit.json names "${name}", which is not in the catalog`);
  return product;
});
const expected = fullProducts.length - omitted.length;

const html = fs.readFileSync(file, 'utf8');
const lower = html.toLowerCase();
const problems = [];

omitted.forEach(({ name, id }) => {
  if (lower.includes(name.toLowerCase())) problems.push(`mentions "${name}"`);
  if (lower.includes(`"${id.toLowerCase()}"`)) problems.push(`contains the id "${id}"`);
});

const embedded = html.match(/<script type="application\/json" id="catalog-data">([\s\S]*?)<\/script>/);
if (!embedded) problems.push('has no embedded catalog');
else {
  const shipped = productsOf(JSON.parse(embedded[1])).length;
  if (shipped !== expected) problems.push(`embeds ${shipped} products, expected ${expected}`);
}

const staticTotal = (html.match(/<b id="total-count">(\d+)<\/b>/) || [])[1];
if (Number(staticTotal) !== expected) problems.push(`shows a static total of ${staticTotal}, expected ${expected}`);

// GitHub Pages cannot send response headers, so the page carries its policy in a meta tag: default-src 'none' and a hash for
// every inline script and style block (a block that is not hashed would not run, and nothing else may).
const policy = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/) || [])[1];
if (!policy) problems.push('has no Content-Security-Policy meta tag');
else {
  const directive = (name) => (policy.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) || '').split(/\s+/).slice(1);
  if (directive('default-src').join() !== "'none'") problems.push("the policy does not start from default-src 'none'");
  if (/unsafe-/.test(policy)) problems.push('the policy allows something by keyword (unsafe-...)');
  // A browser normalizes CRLF and CR to LF while it parses, before it hashes an inline block, so the hash is taken the same way.
  const sha = (text) => `'sha256-${crypto.createHash('sha256').update(text.replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`;
  [['script', /<script>([\s\S]*?)<\/script>/g], ['style', /<style>([\s\S]*?)<\/style>/g]].forEach(([kind, re]) => {
    const blocks = [...html.matchAll(re)];
    if (!blocks.length) problems.push(`has no inline ${kind} block, which the page needs`);
    blocks.forEach(([, body], i) => {
      if (!directive(`${kind}-src`).includes(sha(body))) problems.push(`inline ${kind} block ${i + 1} is not covered by a hash in the policy`);
    });
  });
}

const rel = path.relative(root, file);
if (problems.length) {
  console.error(`FAIL ${rel}\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`ok ${rel}: ${expected} products, none of the ${omitted.length} omitted items present, content security policy covers every inline block`);
