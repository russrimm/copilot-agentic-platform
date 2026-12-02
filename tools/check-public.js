'use strict';
// Guard for the public build. Usage: node tools/check-public.js [html-file]   (default: pages/index.html)
// Fails when the page mentions an item listed in site.omit.json (by name or id) or does not carry the reduced product count.

const fs = require('fs');
const path = require('path');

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

const rel = path.relative(root, file);
if (problems.length) {
  console.error(`FAIL ${rel}\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`ok ${rel}: ${expected} products, none of the ${omitted.length} omitted items present`);
