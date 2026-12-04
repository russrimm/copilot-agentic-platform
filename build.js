'use strict';
// Usage: node build.js           standalone page with every item (copilot-agentic-platform-interactive.html)
//        node build.js --site    page for russrimmerman.com (site/copilot-agentic-platform/index.html):
//                                adds the blog's head metadata and leaves out the items listed in site.omit.json
//        node build.js --pages   public page for GitHub Pages (pages/index.html): self-contained like the standalone
//                                page, and leaves out the items listed in site.omit.json
// Inlines CSS, JS, catalog, enrichment and icons into one self-contained HTML file. The standalone and --pages builds also carry a
// Content-Security-Policy meta tag that allows each inline script and style by its hash; the --site build leaves the policy to the blog's host.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = __dirname;
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const publicTargets = ['--site', '--pages'].filter((flag) => process.argv.includes(flag));
if (publicTargets.length > 1) throw new Error('Use only one of --site and --pages.');
const TARGET = publicTargets.length ? publicTargets[0].slice(2) : 'standalone';
const PUBLIC_MODE = TARGET !== 'standalone'; // public builds leave out the items in site.omit.json
const SITE_MODE = TARGET === 'site'; // the blog build also carries the blog's own head metadata and markup

const catalog = JSON.parse(read('data', 'catalog.json'));
const enrichmentPath = path.join(root, 'data', 'enrichment.json');
const enrichmentDoc = fs.existsSync(enrichmentPath) ? JSON.parse(fs.readFileSync(enrichmentPath, 'utf8')) : { items: {} };

// Status corrections made after the chart's date (data/status-overrides.json). An entry that no longer matches the catalog
// fails the build, so a stale one is noticed instead of silently masking a newer deck.
const overridesPath = path.join(root, 'data', 'status-overrides.json');
const statusOverrides = fs.existsSync(overridesPath) ? JSON.parse(fs.readFileSync(overridesPath, 'utf8')).overrides : [];
const knownStatuses = new Set(catalog.statuses.map((s) => s.id));
const productsById = new Map(catalog.layers.flatMap((l) => l.families.flatMap((f) => f.products)).map((p) => [p.id, p]));
statusOverrides.forEach(({ id, from, to, date }) => {
  const product = productsById.get(id);
  if (!product) throw new Error(`status-overrides.json: ${id} is not in the catalog`);
  if (!knownStatuses.has(to)) throw new Error(`status-overrides.json: unknown status "${to}" for ${id}`);
  if (product.status !== from) throw new Error(`status-overrides.json: ${id} is "${product.status}" in the catalog but the override expects "${from}"; delete the override if the catalog is now right`);
  product.status = to;
  product.correction = date ? { from, date } : { from }; // lets the panel say which dots differ from the source chart
});
if (statusOverrides.length) {
  const lastChecked = statusOverrides.map((o) => o.date).filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  catalog.meta.readingTips.push(`Status dots follow the source chart, except for ${statusOverrides.length} that were corrected afterward against official Microsoft and GitHub sources${lastChecked ? ` (last checked ${lastChecked})` : ''}.`);
}

const tally = () => ({
  products: catalog.layers.reduce((n, l) => n + l.families.reduce((m, f) => m + f.products.length, 0), 0),
  families: catalog.layers.reduce((n, l) => n + l.families.length, 0),
  layers: catalog.layers.length,
});

// The chart's own numbers must hold before anything ships.
if (JSON.stringify(tally()) !== JSON.stringify({ products: 295, families: 38, layers: 9 })) {
  throw new Error(`Unexpected catalog shape: ${JSON.stringify(tally())}`);
}

// Public builds (--site, --pages): drop the products named in site.omit.json (and any family left empty) and fix every count.
const omittedCount = { n: 0 };
if (PUBLIC_MODE) {
  const names = new Set(JSON.parse(read('site.omit.json')).omit.map((o) => o.name));
  const found = new Set();
  catalog.layers.forEach((layer) => {
    layer.families.forEach((fam) => {
      fam.products = fam.products.filter((p) => {
        if (!names.has(p.name)) return true;
        found.add(p.name);
        return false;
      });
    });
    layer.families = layer.families.filter((fam) => fam.products.length > 0);
    layer.count = layer.families.reduce((n, f) => n + f.products.length, 0);
  });
  const unknown = [...names].filter((n) => !found.has(n));
  if (unknown.length) throw new Error(`site.omit.json names that are not in the catalog: ${unknown.join(', ')}`);
  omittedCount.n = found.size;
  const shown = tally().products;
  catalog.meta.total = shown;
  catalog.meta.readingTips = catalog.meta.readingTips.map((t) => t.replace('– 295 in all.', `– ${shown} shown here.`));
  catalog.meta.readingTips.push('Pre-release items that no public Microsoft or GitHub page describes yet are not shown, so the count here is lower than in the source chart.');
}
const counts = tally();

// Keep only what the page renders (drops QA-only fields such as flag and confidence) and only for items that are shipped.
const shippedIds = new Set([
  ...catalog.layers.map((l) => l.id),
  ...catalog.layers.flatMap((l) => l.families.map((f) => f.id)),
  ...catalog.layers.flatMap((l) => l.families.flatMap((f) => f.products.map((p) => p.id))),
]);
const items = {};
Object.entries(enrichmentDoc.items || {}).forEach(([id, it]) => {
  if (!shippedIds.has(id)) return;
  const slim = {};
  if (it.summary) slim.summary = it.summary;
  if (it.highlights && it.highlights.length) slim.highlights = it.highlights;
  if (it.learn) slim.learn = { url: it.learn.url, title: it.learn.title, match: it.learn.match };
  if (it.also && it.also.length) slim.also = it.also.map((a) => ({ label: a.label, url: a.url }));
  if (it.note) slim.note = it.note;
  items[id] = slim;
});

const allIds = [...shippedIds];
const missing = allIds.filter((id) => !items[id] || !items[id].learn);
if (missing.length) console.warn(`WARNING: ${missing.length} of ${allIds.length} items have no enrichment/learn link yet.`);

// Brand icons: PNG files plus an inline SVG for the Windows logo (drawn from shapes in the deck).
const icons = {};
const iconDir = path.join(root, 'assets', 'icons');
// Sorted: readdir order differs between file systems, and the page must be byte-identical wherever it is built.
fs.readdirSync(iconDir).filter((f) => f.endsWith('.png')).sort().forEach((f) => {
  icons[path.basename(f, '.png')] = `data:image/png;base64,${fs.readFileSync(path.join(iconDir, f)).toString('base64')}`;
});
const windowsSvg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='#0078D4' d='M3 5.1l7.6-1.1v7.3H3zM11.7 3.9 21 2.6v8.7h-9.3zM3 12.4h7.6v7.3L3 18.6zM11.7 12.4H21v9.1l-9.3-1.3z'/></svg>";
icons.windows = `data:image/svg+xml;utf8,${encodeURIComponent(windowsSvg)}`;

// Identical images are stored once; the page resolves "@id" aliases.
const firstSeen = new Map();
Object.keys(icons).sort().forEach((id) => {
  const data = icons[id];
  if (firstSeen.has(data)) icons[id] = `@${firstSeen.get(data)}`;
  else firstSeen.set(data, id);
});

const asJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const generated = enrichmentDoc.generated || new Date().toISOString().slice(0, 10);

// `node build.js` writes the standalone page. The public builds write the same page with a disclaimer and the head metadata
// their host needs: `--site` for russrimmerman.com (the blog supplies its own icons), `--pages` for GitHub Pages (the page
// stays self-contained and names the blog page as its canonical URL).
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const PAGE_TITLE = 'Microsoft Copilot and Agentic Platform: interactive chart';
const localIcon =
  '<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 32 32\'%3E%3Cdefs%3E%3ClinearGradient id=\'g\' x1=\'0\' y1=\'0\' x2=\'1\' y2=\'1\'%3E%3Cstop offset=\'0\' stop-color=\'%231273d1\'/%3E%3Cstop offset=\'1\' stop-color=\'%23a246c5\'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=\'32\' height=\'32\' rx=\'8\' fill=\'url(%23g)\'/%3E%3Cpath d=\'M9 22l7-13 7 13\' fill=\'none\' stroke=\'white\' stroke-width=\'3\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3Ccircle cx=\'16\' cy=\'20\' r=\'2\' fill=\'white\'/%3E%3C/svg%3E">';

function siteParts(template, target) {
  const blogOnly = target === 'site';
  const cfg = JSON.parse(read('site.config.json'));
  const description = (template.match(/<meta name="description" content="([^"]+)">/) || [])[1];
  if (!description) throw new Error('template is missing its meta description');
  const pageUrl = `${cfg.origin}${cfg.path}`;
  const pageTitle = `${PAGE_TITLE} · ${cfg.siteTitle}`;
  const image = `${cfg.origin}${cfg.ogImage}`;
  const personId = `${cfg.origin}/#person`;
  const websiteId = `${cfg.origin}/#website`;
  const graph = [
    { '@type': 'Person', '@id': personId, name: cfg.author.name, jobTitle: cfg.author.role, url: `${cfg.origin}${cfg.author.aboutPath}`, sameAs: cfg.author.sameAs },
    {
      '@type': 'WebSite',
      '@id': websiteId,
      url: `${cfg.origin}/`,
      name: cfg.siteTitle,
      description: cfg.siteDescription,
      inLanguage: 'en-US',
      author: { '@id': personId },
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${cfg.origin}/search/?q={search_term_string}` },
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'WebPage',
      '@id': `${pageUrl}#webpage`,
      url: pageUrl,
      name: PAGE_TITLE,
      description,
      inLanguage: 'en-US',
      isPartOf: { '@id': websiteId },
      author: { '@id': personId },
    },
  ];
  const head = [
    `<link rel="canonical" href="${pageUrl}">`,
    ...(blogOnly
      ? [
          '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
          '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
          '<link rel="manifest" href="/site.webmanifest">',
        ]
      : []),
    `<meta name="title" content="${escAttr(pageTitle)}">`,
    `<meta name="author" content="${escAttr(cfg.author.name)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${pageUrl}">`,
    `<meta property="og:title" content="${escAttr(pageTitle)}">`,
    `<meta property="og:description" content="${escAttr(description)}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:alt" content="${escAttr(PAGE_TITLE)}">`,
    `<meta property="og:image:width" content="${cfg.ogImageSize.width}">`,
    `<meta property="og:image:height" content="${cfg.ogImageSize.height}">`,
    `<meta property="og:site_name" content="${escAttr(cfg.siteTitle)}">`,
    '<meta property="og:locale" content="en_US">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:url" content="${pageUrl}">`,
    `<meta name="twitter:title" content="${escAttr(pageTitle)}">`,
    `<meta name="twitter:description" content="${escAttr(description)}">`,
    `<meta name="twitter:image" content="${image}">`,
    `<meta name="twitter:image:alt" content="${escAttr(PAGE_TITLE)}">`,
    ...(blogOnly ? [`<script type="application/ld+json">${asJson({ '@context': 'https://schema.org', '@graph': graph })}</script>`] : []),
  ].join('\n');
  const home = blogOnly ? '/' : `${cfg.origin}/`;
  const footer = `<p>This is a personal page by Russ Rimmerman and is not an official Microsoft publication. Microsoft product names, logos and icons are trademarks of the Microsoft group of companies. <a href="${home}">Back to russrimmerman.com</a></p>`;
  return { cfg, head, footer, pageTitle };
}

let template = read('src', 'template.html');
const parts = PUBLIC_MODE ? siteParts(template, TARGET) : null;
if (PUBLIC_MODE) {
  const titleTag = `<title>${PAGE_TITLE}</title>`;
  if (!template.includes(titleTag)) throw new Error('template title changed; update PAGE_TITLE in build.js');
  template = template.replace(titleTag, () => `<title>${escAttr(parts.pageTitle)}</title>`);

  if (SITE_MODE) {
    // The blog's check-site script only recognizes an explicit label[for]; the other builds keep the plain
    // wrapping label because html-validate flags the redundant attribute there.
    const wrappingLabel = '<label class="switch">';
    if (!template.includes(wrappingLabel)) throw new Error('template switch label changed; update build.js');
    template = template.replace(wrappingLabel, () => '<label class="switch" for="only-matches">');
  }

  // Static fallbacks for the counts the script fills in at runtime, so the markup never shows the full-chart total.
  const staticCounts = [
    ['<b id="total-count">295</b>', `<b id="total-count">${counts.products}</b>`],
    ['id="result-count">295 solutions</div>', `id="result-count">${counts.products} solutions</div>`],
  ];
  for (const [from, to] of staticCounts) {
    if (!template.includes(from)) throw new Error(`template changed; update the static counts in build.js: ${from}`);
    template = template.replace(from, () => to);
  }
}

// Fills a head or footer slot. The standalone page has nothing to put there, so it drops the marker's whole line.
function fillSlot(src, name, siteValue) {
  const marker = `<!--__${name}__-->`;
  if (!src.includes(marker)) throw new Error(`template is missing ${marker}`);
  if (PUBLIC_MODE) return src.replace(marker, () => siteValue);
  return src.replace(new RegExp(`^[ \\t]*${marker}\\r?\\n`, 'm'), '');
}

let html = template.replace('<!--__ICON__-->', () => (SITE_MODE ? '' : localIcon));
html = fillSlot(html, 'HEAD_EXTRA', PUBLIC_MODE ? parts.head : '');
html = fillSlot(html, 'FOOTER_EXTRA', PUBLIC_MODE ? parts.footer : '');
html = html
  .replace('/*__CSS__*/', () => read('src', 'styles.css'))
  .replace('/*__JS__*/', () => read('src', 'app.js'))
  .replace('__CATALOG_JSON__', () => asJson(catalog))
  .replace('__ENRICHMENT_JSON__', () => asJson({ generated, items }))
  .replace('__ICONS_JSON__', () => asJson(icons))
  .replace(/\r\n/g, '\n'); // deterministic output regardless of the editor or OS that wrote the sources

// Content-Security-Policy for the builds whose host cannot send headers (GitHub Pages) and for the file opened from disk. Every
// inline script and style is allowed by its hash, so nothing else can run or style the page, and the page has no network access
// at all (fonts are the system's, icons are data: URIs). The blog build gets no tag: its host sends its own policy.
function withContentSecurityPolicy(page) {
  const hashes = (re) => {
    const found = [...page.matchAll(re)].map(([, body]) => `'sha256-${crypto.createHash('sha256').update(body.replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`); // browsers hash the text after newline normalization
    if (!found.length) throw new Error(`no inline element matches ${re}`);
    return found.join(' ');
  };
  const policy = [
    "default-src 'none'",
    `script-src ${hashes(/<script>([\s\S]*?)<\/script>/g)}`,
    `style-src ${hashes(/<style>([\s\S]*?)<\/style>/g)}`,
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const charset = '<meta charset="utf-8">';
  if (!page.includes(charset)) throw new Error('template is missing its charset tag');
  return page.replace(charset, () => `${charset}\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}
if (!SITE_MODE) html = withContentSecurityPolicy(html);

let out = path.join(root, 'copilot-agentic-platform-interactive.html');
if (TARGET === 'site') out = path.join(root, 'site', ...parts.cfg.path.split('/').filter(Boolean), 'index.html');
if (TARGET === 'pages') out = path.join(root, 'pages', 'index.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
const kb = Math.round(Buffer.byteLength(html) / 1024);
console.log(`built ${path.relative(root, out)}${PUBLIC_MODE ? ` (${TARGET} build, ${omittedCount.n} item(s) left out)` : ''}: ${kb} KB, ${counts.products} products, ${counts.families} families, ${counts.layers} layers/rails, ${Object.keys(items).length} enrichment items, ${Object.keys(icons).length} icons`);
