'use strict';
// Regression suite for the built page. Usage: node tools/qa.js [--shots]
// Drives the real UI in headless Chromium (reduced motion) and exits non-zero on any failure.
//   A structure   B every product   C every family/layer   D search and filters   E keyboard
//   F deep links  G theme           H responsive           I accessibility (accessibility tree, axe-core)
//   K security    L loading         M scrolling            J console (last: covers the whole run)

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const BUILT = path.join(root, 'copilot-agentic-platform-interactive.html');
// QA_URL lets the same suite run against a served copy (for example the live site or a CSP test server).
const PAGE = process.env.QA_URL || pathToFileURL(BUILT).href;
// Expected sizes: the full chart by default. The public site build leaves a few items out (see site.omit.json).
const EXPECT = { products: Number(process.env.QA_PRODUCTS || 295), families: Number(process.env.QA_FAMILIES || 38), layers: 9 };
const shots = process.argv.includes('--shots');
const shotDir = path.join(root, 'build', 'qa', 'final');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  for (const d of dirs) {
    const p = path.join(base, d, 'chrome-win64', 'chrome.exe');
    if (fs.existsSync(p)) return p;
  }
  return 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
}

const results = [];
function check(group, name, ok, detail = '') {
  results.push({ group, name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${group}] ${name}${ok || !detail ? '' : `\n        ${detail}`}`);
}

const allProblems = []; // every console error, warning and page error from every page the suite opens

async function newPage(browser, { w = 1600, h = 1000, theme = 'light', fresh = true } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, reducedMotion: 'reduce' });
  // Record Content-Security-Policy violations (blocked inline styles or scripts) for every page and navigation.
  await context.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} :: ${e.blockedURI} :: ${(e.sample || '').slice(0, 60)}`));
    // How the layers stood the moment the page finished parsing. The page renders them in stages from 1.5 s on, so reading this
    // later would depend on how busy the machine running the suite is.
    document.addEventListener('DOMContentLoaded', () => {
      const main = document.getElementById('main-content');
      window.__first = {
        skipping: [...document.querySelectorAll('.layer, .rail')].map((l) => getComputedStyle(l).contentVisibility),
        settled: Boolean(main) && main.classList.contains('is-settled'),
      };
    });
  });
  const page = await context.newPage();
  const problems = [];
  const note = (text) => { problems.push(text); allProblems.push(`${w}px: ${text}`); };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) note(`[console.${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => note(`[pageerror] ${e.message}`));
  if (fresh) await page.goto(PAGE, { waitUntil: 'load' });
  return { context, page, problems };
}

const settle = (page, ms = 250) => page.waitForTimeout(ms);

async function main() {
  fs.mkdirSync(shotDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true });

  /* ------------------------------------------------------------ A structure */
  const { context, page, problems } = await newPage(browser);
  await settle(page, 500);
  const structure = await page.evaluate(() => {
    const cat = JSON.parse(document.getElementById('catalog-data').textContent);
    const ids = [...document.querySelectorAll('[id]')].map((n) => n.id);
    const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
    const names = {};
    cat.layers.forEach((l) => l.families.forEach((f) => f.products.forEach((p) => { names[p.id] = p.name; })));
    const wrongText = [...document.querySelectorAll('.card')].filter((c) => c.querySelector('.t').textContent !== names[c.dataset.id]).map((c) => c.dataset.id);
    // textContent, not innerText: a layer far from the viewport is skipped (content-visibility) and innerText of skipped content is empty.
    const noName = [...document.querySelectorAll('button')].filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label') || b.getAttribute('title'))).map((b) => b.outerHTML.slice(0, 80));
    const imgNoAlt = [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).length;
    const extBad = [...document.querySelectorAll('a[target="_blank"]')].filter((a) => !/noopener/.test(a.rel)).length;
    const main = document.getElementById('main-content');
    return {
      cards: document.querySelectorAll('.card').length,
      families: document.querySelectorAll('.family').length,
      layers: document.querySelectorAll('.layer, .rail').length,
      zones: document.querySelectorAll('.zone').length,
      jump: document.querySelectorAll('[data-jump]').length,
      chips: document.querySelectorAll('.chip').length,
      dupIds, wrongText, noName, imgNoAlt, extBad,
      total: document.getElementById('total-count').textContent,
      theme: document.documentElement.getAttribute('data-theme'),
      loading: document.documentElement.classList.contains('is-loading'),
      busy: main.getAttribute('aria-busy'),
      hiddenControls: ['.toolbar', '.inspector', '.site-footer'].filter((sel) => getComputedStyle(document.querySelector(sel)).visibility !== 'visible'),
      first: window.__first,
    };
  });
  check('A structure', `${EXPECT.products} product cards`, structure.cards === EXPECT.products, `found ${structure.cards}`);
  check('A structure', `${EXPECT.families} families, ${EXPECT.layers} layers/rails, 3 zones`, structure.families === EXPECT.families && structure.layers === EXPECT.layers && structure.zones === 3, JSON.stringify(structure));
  check('A structure', '9 jump links and 7 status chips', structure.jump === 9 && structure.chips === 7);
  check('A structure', `masthead total says ${EXPECT.products}`, structure.total === String(EXPECT.products), structure.total);
  check('A structure', 'card text equals catalog names exactly', structure.wrongText.length === 0, structure.wrongText.slice(0, 5).join(', '));
  check('A structure', 'no duplicate element ids', structure.dupIds.length === 0, structure.dupIds.join(', '));
  check('A structure', 'every button has an accessible name', structure.noName.length === 0, structure.noName.join(' | '));
  check('A structure', 'images have alt attributes', structure.imgNoAlt === 0, String(structure.imgNoAlt));
  check('A structure', 'the page leaves its loading state: controls shown, aria-busy removed', !structure.loading && structure.busy === null && structure.hiddenControls.length === 0, JSON.stringify({ loading: structure.loading, busy: structure.busy, hidden: structure.hiddenControls }));
  check('A structure', 'right after the page is parsed, layers are skipped (content-visibility: auto) and none is rendered ahead of time yet', Boolean(structure.first) && structure.first.skipping.length === EXPECT.layers && structure.first.skipping.every((v) => v === 'auto') && !structure.first.settled, JSON.stringify(structure.first));
  check('A structure', 'startup has no console errors or warnings', problems.length === 0, problems.join('\n        '));

  // What the page itself says about the products, so the expectations below follow the data instead of repeating numbers.
  const data = await page.evaluate(() => {
    const cat = JSON.parse(document.getElementById('catalog-data').textContent);
    return {
      order: cat.layers.flatMap((l) => l.families.flatMap((f) => f.products.map((p) => ({ id: p.id, name: p.name, status: p.status })))),
      labels: Object.fromEntries(cat.statuses.map((s) => [s.id, s.label])),
    };
  });
  const namesWith = (status) => data.order.filter((p) => p.status === status).map((p) => p.name);
  const countOf = (status) => namesWith(status).length;

  /* ---------------------------------------------------------- B all products */
  const prod = await page.evaluate(() => {
    const cat = JSON.parse(document.getElementById('catalog-data').textContent);
    const enr = JSON.parse(document.getElementById('enrichment-data').textContent).items;
    const bad = [];
    let n = 0;
    let corrected = 0;
    cat.layers.forEach((layer) => layer.families.forEach((fam) => fam.products.forEach((p) => {
      const card = document.querySelector(`.card[data-id="${p.id}"]`);
      card.click();
      n += 1;
      const e = enr[p.id];
      const title = (document.querySelector('#panel .panel-title') || {}).textContent;
      const cta = document.querySelector('#panel .learn .cta');
      const also = [...document.querySelectorAll('#panel .also a')].map((a) => a.getAttribute('href'));
      const wantAlso = (e.also || []).map((a) => a.url);
      const pill = (document.querySelector('#panel .status-pill') || {}).textContent;
      const summary = (document.querySelector('#panel .summary') || {}).textContent;
      if (title !== p.name) bad.push(`${p.id}: title "${title}"`);
      if (!cta || cta.getAttribute('href') !== e.learn.url) bad.push(`${p.id}: CTA href ${cta && cta.getAttribute('href')} != ${e.learn.url}`);
      if (cta && (cta.target !== '_blank' || !/noopener/.test(cta.rel))) bad.push(`${p.id}: CTA target/rel`);
      if (JSON.stringify(also) !== JSON.stringify(wantAlso)) bad.push(`${p.id}: also links differ`);
      if (!pill || !pill.includes(cat.statuses.find((s) => s.id === p.status).label)) bad.push(`${p.id}: status pill "${pill}"`);
      if (summary !== e.summary) bad.push(`${p.id}: summary differs`);
      if (card.getAttribute('aria-current') !== 'true') bad.push(`${p.id}: card not marked current`);
      if (document.querySelectorAll('.card[aria-current="true"]').length !== 1) bad.push(`${p.id}: more than one current card`);
      if (p.status === 'retiring' && !document.querySelector('#panel .callout--warn')) bad.push(`${p.id}: retiring item without warning callout`);
      // A product whose dot was corrected after the source chart says so, and names the status the chart showed; the others do not.
      const fix = document.querySelector('#panel .status-fix');
      if (p.correction) {
        const was = cat.statuses.find((s) => s.id === p.correction.from).label;
        if (!fix || !fix.textContent.includes(`showed ${was}.`) || (p.correction.date && !fix.textContent.includes(p.correction.date))) bad.push(`${p.id}: correction note "${fix && fix.textContent}"`);
        corrected += 1;
      } else if (fix) bad.push(`${p.id}: correction note on a product that was not corrected`);
    })));
    return { n, bad, corrected };
  });
  check('B products', `all ${EXPECT.products} products open the right panel (title, status, summary, Learn link, secondary links, correction note where the dot was corrected: ${prod.corrected})`, prod.n === EXPECT.products && prod.bad.length === 0, `${prod.n} clicked; ${prod.bad.length} problems:\n        ${prod.bad.slice(0, 12).join('\n        ')}`);

  /* ------------------------------------------------------ C families/layers */
  const groups = await page.evaluate(() => {
    const cat = JSON.parse(document.getElementById('catalog-data').textContent);
    const enr = JSON.parse(document.getElementById('enrichment-data').textContent).items;
    const bad = [];
    let nf = 0;
    let nl = 0;
    cat.layers.forEach((layer) => {
      document.querySelector(`[data-select="${layer.id}"]`).click();
      nl += 1;
      const title = document.querySelector('#panel .panel-title').textContent;
      const cta = document.querySelector('#panel .learn .cta');
      const desc = (document.querySelector('#panel .layer-desc') || {}).textContent;
      const members = document.querySelectorAll('#panel .members .member').length;
      if (title !== layer.name) bad.push(`${layer.id}: title "${title}"`);
      if (!cta || cta.getAttribute('href') !== enr[layer.id].learn.url) bad.push(`${layer.id}: CTA`);
      if (desc !== layer.description) bad.push(`${layer.id}: description differs from slide 2`);
      if (members !== layer.families.length) bad.push(`${layer.id}: ${members} members != ${layer.families.length}`);
      layer.families.forEach((fam) => {
        document.querySelector(`.family-head[data-select="${fam.id}"]`).click();
        nf += 1;
        const ft = document.querySelector('#panel .panel-title').textContent;
        const fc = document.querySelector('#panel .learn .cta');
        const fm = document.querySelectorAll('#panel .members .member').length;
        if (ft !== fam.name) bad.push(`${fam.id}: title "${ft}"`);
        if (!fc || fc.getAttribute('href') !== enr[fam.id].learn.url) bad.push(`${fam.id}: CTA`);
        if (fm !== fam.products.length) bad.push(`${fam.id}: ${fm} members != ${fam.products.length}`);
      });
    });
    return { nf, nl, bad };
  });
  check('C groups', `all ${EXPECT.families} families and ${EXPECT.layers} layers/rails open the right panel with the right members and Learn link`, groups.nf === EXPECT.families && groups.nl === EXPECT.layers && groups.bad.length === 0, groups.bad.slice(0, 12).join('\n        '));

  /* -------------------------------------------------------- D search/filter */
  await page.evaluate(() => document.querySelector('[data-action="reset"]') && document.querySelector('[data-action="reset"]').click());
  await page.fill('#search', 'mcp');
  await settle(page);
  const s1 = await page.evaluate(() => {
    const cat = JSON.parse(document.getElementById('catalog-data').textContent);
    const enr = JSON.parse(document.getElementById('enrichment-data').textContent).items;
    let expected = 0;
    cat.layers.forEach((l) => l.families.forEach((f) => f.products.forEach((p) => {
      const e = enr[p.id];
      const hay = [p.name, f.name, l.name, e.summary || '', ...(e.highlights || [])].join(' ').toLowerCase();
      if (hay.includes('mcp')) expected += 1;
    })));
    return {
      expected,
      shown: document.querySelectorAll('.card:not(.is-dim)').length,
      dim: document.querySelectorAll('.card.is-dim').length,
      marks: document.querySelectorAll('.card mark').length,
      count: document.getElementById('result-count').textContent,
    };
  });
  check('D search', 'search "mcp" matches the expected products', s1.shown === s1.expected && s1.shown + s1.dim === EXPECT.products && s1.shown > 5, JSON.stringify(s1));
  check('D search', 'matching text is highlighted with <mark>', s1.marks > 0, String(s1.marks));
  check('D search', 'result count is announced in the toolbar', new RegExp(`of ${EXPECT.products} match`).test(s1.count), s1.count);
  await page.fill('#search', 'zzzzqqq');
  await settle(page);
  const s2 = await page.evaluate(() => ({ shown: document.querySelectorAll('.card:not(.is-dim)').length, count: document.getElementById('result-count').textContent }));
  check('D search', 'no-match query shows 0 cards and "No matches."', s2.shown === 0 && /No matches/.test(s2.count), JSON.stringify(s2));
  await page.click('#search-clear');
  await settle(page);
  await page.click('.chip[data-status="retiring"]');
  await settle(page);
  const s3 = await page.evaluate(() => ({ shown: document.querySelectorAll('.card:not(.is-dim)').length, pressed: document.querySelector('.chip[data-status="retiring"]').getAttribute('aria-pressed'), names: [...document.querySelectorAll('.card:not(.is-dim) .t')].map((n) => n.textContent) }));
  check('D search', `Retiring chip keeps exactly the ${countOf('retiring')} retiring products`, s3.shown === countOf('retiring') && s3.pressed === 'true', JSON.stringify(s3));
  await page.click('.switch');
  await settle(page);
  const s4 = await page.evaluate(() => ({ visibleCards: [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).length, hiddenLayers: [...document.querySelectorAll('.layer, .rail')].filter((l) => l.hidden).length, hiddenZones: [...document.querySelectorAll('.zone')].filter((z) => z.hidden).length }));
  check('D search', `"Only matches" hides everything else (${countOf('retiring')} cards visible, empty layers/zones hidden)`, s4.visibleCards === countOf('retiring') && s4.hiddenLayers > 0, JSON.stringify(s4));
  await page.click('[data-action="reset"]');
  await page.click('.switch');
  await settle(page);
  const s5 = await page.evaluate(() => ({ shown: document.querySelectorAll('.card:not(.is-dim)').length, visible: [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).length, count: document.getElementById('result-count').textContent }));
  check('D search', `Clear filters restores all ${EXPECT.products} products`, s5.shown === EXPECT.products && s5.visible === EXPECT.products && new RegExp(`${EXPECT.products} solutions`).test(s5.count), JSON.stringify(s5));
  await page.click('.chip[data-status="rolling"]');
  await page.click('.chip[data-status="frontier"]');
  await settle(page);
  const s6 = await page.evaluate(() => document.querySelectorAll('.card:not(.is-dim)').length);
  const s6want = countOf('rolling') + countOf('frontier');
  check('D search', `multiple status chips combine (Rolling out ${countOf('rolling')} + Frontier ${countOf('frontier')} = ${s6want})`, s6 === s6want, String(s6));
  await page.click('[data-action="reset"]');

  // Enter opens the best match. Before, it opened the first card that matched anywhere, including in a summary.
  await page.fill('#search', 'copilot studio');
  await page.press('#search', 'Enter');
  await settle(page);
  const bestTitle = await page.evaluate(() => document.querySelector('#panel .panel-title').textContent);
  check('D search', 'Enter opens the best match: "copilot studio" opens Microsoft Copilot Studio, not the first product that merely mentions it', bestTitle === 'Microsoft Copilot Studio', bestTitle);
  await page.click('[data-action="reset"]');

  // Previous and Next walk the matches while a filter is on.
  const retiringNames = namesWith('retiring');
  await page.click('.chip[data-status="retiring"]');
  await page.click(`.card[data-id="${data.order.find((p) => p.status === 'retiring').id}"]`);
  const walked = [];
  for (let i = 0; i < retiringNames.length + 2; i += 1) {
    walked.push(await page.evaluate(() => document.querySelector('#panel .panel-title').textContent));
    if (await page.evaluate(() => document.querySelector('[data-nav="next"]').disabled)) break;
    await page.click('[data-nav="next"]');
  }
  const lastStep = await page.evaluate(() => ({ note: document.querySelector('.match-note').textContent, prev: document.querySelector('[data-nav="prev"]').disabled, focusInPanel: document.getElementById('inspector').contains(document.activeElement) }));
  check('D search', `Previous and Next walk only the ${retiringNames.length} matches while a filter is on, in chart order`, JSON.stringify(walked) === JSON.stringify(retiringNames), JSON.stringify({ walked, retiringNames }));
  check('D search', 'the panel says where the product is among the matches, and focus stays in the panel at the end of the list', new RegExp(`^Match ${retiringNames.length} of ${retiringNames.length}\\.`).test(lastStep.note) && !lastStep.prev && lastStep.focusInPanel, JSON.stringify(lastStep));
  await page.click('[data-action="reset"]');
  const noNote = await page.evaluate(() => document.querySelector('.match-note').hidden);
  check('D search', 'with no filter the match note is hidden and the buttons walk every product', noNote === true);
  await page.keyboard.press('Escape');

  // Filters travel in the address bar (?q=...&status=...&only=1) so a filtered view can be shared.
  const withQuery = (query) => `${PAGE}${PAGE.includes('?') ? '&' : '?'}${query}`;
  await page.fill('#search', 'mcp');
  await page.click('.chip[data-status="preview"]');
  await page.click('.switch');
  const wantQuery = `${PAGE.includes('?') ? `${new URL(PAGE).search}&` : '?'}q=mcp&status=preview&only=1`;
  // The address bar follows after a short pause (the page debounces it), so wait for it instead of sleeping a fixed time.
  await page.waitForFunction((q) => window.location.search === q, wantQuery, { timeout: 4000 }).catch(() => {});
  const sharedSearch = await page.evaluate(() => ({ search: window.location.search, count: document.getElementById('result-count').textContent }));
  check('D search', 'search text, status chips and "Only matches" are written to the address bar', sharedSearch.search === wantQuery, JSON.stringify(sharedSearch));
  const shared = await newPage(browser, { fresh: false });
  await shared.page.goto(withQuery('q=mcp&status=preview&only=1'), { waitUntil: 'load' });
  await settle(shared.page, 500);
  const restored = await shared.page.evaluate(() => ({ value: document.getElementById('search').value, pressed: [...document.querySelectorAll('.chip[aria-pressed="true"]')].map((c) => c.dataset.status), only: document.getElementById('only-matches').checked, count: document.getElementById('result-count').textContent, hiddenCards: [...document.querySelectorAll('.card')].filter((c) => c.closest('[hidden]')).length }));
  check('D search', 'opening that address restores the same filtered view', restored.value === 'mcp' && restored.pressed.join() === 'preview' && restored.only && restored.count === sharedSearch.count && restored.hiddenCards > 0, JSON.stringify({ restored, sharedCount: sharedSearch.count }));
  await shared.page.goto(withQuery(`q=${'x'.repeat(400)}&status=bogus,constructor,__proto__,preview&only=0`), { waitUntil: 'load' });
  await settle(shared.page, 300);
  const clamped = await shared.page.evaluate(() => ({ len: document.getElementById('search').value.length, pressed: [...document.querySelectorAll('.chip[aria-pressed="true"]')].map((c) => c.dataset.status), only: document.getElementById('only-matches').checked }));
  check('D search', 'a hand-edited address is tolerated: long text is cut, unknown statuses are ignored', clamped.len === 120 && clamped.pressed.join() === 'preview' && !clamped.only, JSON.stringify(clamped));
  await shared.context.close();
  await page.click('[data-action="reset"]');
  await page.click('.switch');
  const wantCleared = PAGE.includes('?') ? new URL(PAGE).search : '';
  await page.waitForFunction((q) => window.location.search === q, wantCleared, { timeout: 4000 }).catch(() => {});
  const cleared = await page.evaluate(() => window.location.search);
  check('D search', 'Clear filters empties the address bar again', cleared === wantCleared, cleared);

  /* ------------------------------------------------------------- E keyboard */
  await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
  await page.keyboard.press('/');
  check('E keyboard', '"/" focuses the search box', await page.evaluate(() => document.activeElement.id === 'search'));
  await page.keyboard.type('purview');
  await settle(page);
  await page.keyboard.press('Escape');
  await settle(page);
  check('E keyboard', 'Esc clears the search text', (await page.inputValue('#search')) === '');
  await page.keyboard.press('Escape');
  await page.focus('.card[data-id="p-microsoft-365-copilot-premium"]');
  await page.keyboard.press('ArrowRight');
  const afterRight = await page.evaluate(() => document.activeElement.dataset.id);
  const rightTop = await page.evaluate(() => Math.round(document.activeElement.getBoundingClientRect().top));
  check('E keyboard', 'ArrowRight moves focus to the next card', afterRight === 'p-microsoft-365-copilot-basic', afterRight);
  await page.keyboard.press('ArrowDown');
  const down = await page.evaluate(() => { const a = document.activeElement; return { id: a.dataset.id, cls: a.className, top: Math.round(a.getBoundingClientRect().top) }; });
  check('E keyboard', 'ArrowDown moves focus to a card in the row below', /card/.test(down.cls) && down.id !== 'p-microsoft-365-copilot-basic' && down.top > rightTop + 20, JSON.stringify({ ...down, rightTop }));
  await page.focus('.card[data-id="p-copilot-in-word"]');
  await page.keyboard.press('Enter');
  await settle(page);
  const entered = await page.evaluate(() => document.querySelector('#panel .panel-title').textContent);
  check('E keyboard', 'Enter on a focused card opens its panel', entered === 'Copilot in Word', entered);
  await page.click('[data-nav="next"]');
  await settle(page);
  const nxt = await page.evaluate(() => ({ title: document.querySelector('#panel .panel-title').textContent, focus: document.activeElement.getAttribute('data-nav') }));
  check('E keyboard', 'panel "Next" moves to the next product and keeps focus on the Next button', nxt.title === 'Copilot in Excel' && nxt.focus === 'next', JSON.stringify(nxt));
  await page.click('[data-nav="prev"]');
  await settle(page);
  check('E keyboard', 'panel "Previous" returns to the previous product', (await page.evaluate(() => document.querySelector('#panel .panel-title').textContent)) === 'Copilot in Word');
  await page.focus('.card[data-id="p-copilot-in-word"]');
  await page.keyboard.press('Escape');
  await settle(page);
  const esc = await page.evaluate(() => ({ current: document.querySelectorAll('[aria-current="true"]').length, hash: window.location.hash, guide: document.querySelector('#panel .panel-title').textContent }));
  check('E keyboard', 'Esc closes the selection and shows the guide again', esc.current === 0 && esc.hash === '' && /Six layers/.test(esc.guide), JSON.stringify(esc));
  check('E keyboard', 'selection writes a shareable #hash', await (async () => {
    await page.click('.card[data-id="p-copilot-in-excel"]');
    return (await page.evaluate(() => window.location.hash)) === '#p-copilot-in-excel';
  })());

  /* -------------------------------------------------------------- F deep link */
  const deep = await newPage(browser, { fresh: false });
  await deep.page.goto(`${PAGE}#p-github-copilot-cli`, { waitUntil: 'load' });
  await settle(deep.page, 600);
  const dl = await deep.page.evaluate(() => ({ title: document.querySelector('#panel .panel-title').textContent, current: document.querySelector('.card[aria-current="true"] .t')?.textContent, href: document.querySelector('#panel .learn .cta')?.getAttribute('href'), also: [...document.querySelectorAll('#panel .also a')].map((a) => a.getAttribute('href')) }));
  check('F deep link', '#p-github-copilot-cli opens the panel with a Learn link and a GitHub Docs link', dl.title === 'GitHub Copilot CLI' && /^https:\/\/learn\.microsoft\.com\//.test(dl.href) && dl.also.some((u) => u.startsWith('https://docs.github.com/')), JSON.stringify(dl));
  await deep.page.goto(`${PAGE}#f-microsoft-viva`, { waitUntil: 'load' });
  await settle(deep.page, 400);
  check('F deep link', '#f-microsoft-viva opens a family panel', (await deep.page.evaluate(() => document.querySelector('#panel .panel-title').textContent)) === 'Microsoft Viva');
  await deep.page.evaluate(() => { window.location.hash = ''; });
  await settle(deep.page, 400);
  check('F deep link', 'clearing the #hash clears the selection', await deep.page.evaluate(() => document.querySelectorAll('[aria-current="true"]').length === 0 && /Six layers/.test(document.querySelector('#panel .panel-title').textContent)));
  await deep.context.close();
  const bogus = await newPage(browser, { fresh: false });
  await bogus.page.goto(`${PAGE}#bogus-id`, { waitUntil: 'load' });
  await settle(bogus.page, 400);
  check('F deep link', 'an unknown #hash is ignored (guide stays, no errors)', /Six layers/.test(await bogus.page.evaluate(() => document.querySelector('#panel .panel-title').textContent)) && bogus.problems.length === 0, bogus.problems.join(' | '));
  await bogus.context.close();

  /* ----------------------------------------------------------------- G theme */
  const light = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await page.click('[data-theme-toggle]');
  const dark = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor, pressed: document.querySelector('[data-theme-toggle]').getAttribute('aria-pressed') }));
  check('G theme', 'toggle switches to dark (dark background, aria-pressed true)', light === 'light' && dark.theme === 'dark' && dark.pressed === 'true' && dark.bg !== 'rgb(238, 240, 247)', JSON.stringify(dark));
  await page.reload({ waitUntil: 'load' });
  await settle(page, 400);
  check('G theme', 'theme choice persists after reload', (await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark');
  await page.click('[data-theme-toggle]');
  await page.evaluate(() => window.localStorage.removeItem('cap-theme'));
  const forced = await newPage(browser, { fresh: false, theme: 'light' });
  await forced.page.goto(`${PAGE}?scoutTheme=dark`, { waitUntil: 'load' });
  check('G theme', '?scoutTheme=dark forces the dark theme (same convention as the other Scout pages)', (await forced.page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark');
  await forced.context.close();

  /* ------------------------------------------------------------ H responsive */
  const sizes = [
    { n: 'mobile 390x844', w: 390, h: 844 },
    { n: 'tablet 820x1180', w: 820, h: 1180 },
    { n: 'tablet-landscape 1024x768', w: 1024, h: 768 },
    { n: 'laptop 1280x800', w: 1280, h: 800 },
    { n: 'desktop 1920x1080', w: 1920, h: 1080 },
    { n: 'wide 2560x1440', w: 2560, h: 1440 },
  ];
  for (const s of sizes) {
    const r = await newPage(browser, { w: s.w, h: s.h });
    await settle(r.page, 500);
    const m = await r.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, overflowing: [...document.querySelectorAll('.card')].filter((c) => { const b = c.getBoundingClientRect(); return b.right > window.innerWidth + 1 || b.left < -1; }).length, cardMin: Math.min(...[...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect().width)) }));
    check('H responsive', `${s.n}: no horizontal overflow, no card clipped, cards >= 120px wide`, m.sw <= m.iw + 1 && m.overflowing === 0 && m.cardMin >= 120, JSON.stringify(m));
    const compactLayout = s.w < 1180;
    if (compactLayout) {
      const compact = await r.page.evaluate(() => ({ h: Math.round(document.querySelector('#toolbar').getBoundingClientRect().height), chipsShown: document.querySelector('#chips').offsetParent !== null }));
      check('H responsive', `${s.n}: toolbar is compact while filters are collapsed (<= 150px, chips hidden)`, compact.h <= 150 && !compact.chipsShown, JSON.stringify(compact));
      await r.page.click('#filters-toggle');
      await r.page.click('.chip[data-status="retiring"]');
      await settle(r.page, 300);
      const opened = await r.page.evaluate(() => ({ expanded: document.querySelector('#filters-toggle').getAttribute('aria-expanded'), chipsShown: document.querySelector('#chips').offsetParent !== null, badge: document.querySelector('#filters-badge').textContent, badgeShown: !document.querySelector('#filters-badge').hidden, count: document.querySelector('#result-count').textContent, dim: document.querySelectorAll('.card.is-dim').length }));
      check('H responsive', `${s.n}: Filters button expands the chips, a chip filters the chart and the badge shows 1`, opened.expanded === 'true' && opened.chipsShown && opened.badge === '1' && opened.badgeShown && new RegExp(`${countOf('retiring')} of ${EXPECT.products}`).test(opened.count) && opened.dim === EXPECT.products - countOf('retiring'), JSON.stringify(opened));
      await r.page.click('[data-action="reset"]');
      await r.page.click('#filters-toggle');
      await settle(r.page, 200);

      await r.page.click('.card[data-id="p-microsoft-copilot-studio"]');
      await settle(r.page, 500);
      const sheet = await r.page.evaluate(() => { const i = document.querySelector('#inspector'); const b = i.getBoundingClientRect(); return { open: i.classList.contains('is-open'), bottom: Math.round(b.bottom), vh: window.innerHeight, top: Math.round(b.top), width: Math.round(b.width), left: Math.round(b.left), iw: window.innerWidth, title: document.querySelector('#panel .panel-title').textContent, focusInPanel: document.querySelector('#inspector').contains(document.activeElement) }; });
      const centered = Math.abs(sheet.left - (sheet.iw - sheet.width) / 2) <= 2;
      check('H responsive', `${s.n}: selecting opens a centered bottom sheet (max 780px) inside the viewport with focus moved into it`, sheet.open && sheet.bottom <= sheet.vh + 1 && sheet.top > 40 && sheet.width <= 780 && centered && sheet.title === 'Microsoft Copilot Studio' && sheet.focusInPanel, JSON.stringify(sheet));
      if (shots) await r.page.screenshot({ path: path.join(shotDir, `sheet-${s.w}.png`) });
      await r.page.click('.sheet-close');
      await settle(r.page, 500);
      const closed = await r.page.evaluate(() => ({ open: document.querySelector('#inspector').classList.contains('is-open'), cur: document.querySelectorAll('[aria-current="true"]').length }));
      check('H responsive', `${s.n}: close button hides the sheet and clears the selection`, !closed.open && closed.cur === 0, JSON.stringify(closed));
    } else {
      const wideState = await r.page.evaluate(() => ({ chipsShown: document.querySelector('#chips').offsetParent !== null, filtersBtnShown: document.querySelector('#filters-toggle').offsetParent !== null, toolbarH: Math.round(document.querySelector('#toolbar').getBoundingClientRect().height) }));
      check('H responsive', `${s.n}: filters stay inline (no Filters button) and the toolbar stays <= 240px`, wideState.chipsShown && !wideState.filtersBtnShown && wideState.toolbarH <= 240, JSON.stringify(wideState));
      await r.page.click('.card[data-id="p-microsoft-copilot-studio"]');
      await settle(r.page, 400);
      const docked = await r.page.evaluate(() => { const i = document.querySelector('#inspector'); const b = i.getBoundingClientRect(); return { position: getComputedStyle(i).position, left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), iw: window.innerWidth, vh: window.innerHeight, title: document.querySelector('#panel .panel-title').textContent }; });
      check('H responsive', `${s.n}: details panel is docked beside the chart and fully on screen`, docked.position === 'sticky' && docked.right <= docked.iw && docked.left > docked.iw / 2 && docked.top >= 0 && docked.top < docked.vh && docked.title === 'Microsoft Copilot Studio', JSON.stringify(docked));
    }
    if (shots) await r.page.screenshot({ path: path.join(shotDir, `top-${s.w}.png`) });
    await r.context.close();
  }

  /* --------------------------------------------------------------------- I a11y */
  // A layer that is skipped (content-visibility) is missing from the accessibility tree, so the page renders them all soon after
  // load, and at once for Tab. This reads the tree the way assistive technology does and counts the products in it.
  const inTree = async (target) => {
    const session = await target.context.newCDPSession(target.page);
    await session.send('Accessibility.enable');
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    const names = new Set(nodes.filter((n) => n.role && n.role.value === 'button' && !n.ignored).map((n) => ((n.name && n.name.value) || '').replace(/\s+,/g, ',')));
    return data.order.filter((p) => !names.has(`${p.name}, ${data.labels[p.status]}`)).map((p) => p.name);
  };
  const stage = await newPage(browser);
  await settle(stage.page, 400);
  const early = await inTree(stage);
  await stage.page.waitForFunction(() => document.getElementById('main-content').classList.contains('is-settled'), null, { timeout: 20000 }).catch(() => {});
  await settle(stage.page, 600);
  const later = await inTree(stage);
  check('I a11y', `every one of the ${EXPECT.products} products is in the accessibility tree within seconds of load (${EXPECT.products - early.length} at first, ${EXPECT.products - later.length} after the idle rendering)`, later.length === 0, `missing: ${later.slice(0, 6).join(', ')}`);
  await stage.context.close();

  const tabbed = await newPage(browser);
  const stateAtParse = await tabbed.page.evaluate(() => window.__first);
  await tabbed.page.keyboard.press('Tab');
  await settle(tabbed.page, 300);
  const settledAfterTab = await tabbed.page.evaluate(() => document.getElementById('main-content').classList.contains('is-settled'));
  check('I a11y', 'the first Tab renders every layer at once, so a keyboard user never waits for the accessibility tree', Boolean(stateAtParse) && !stateAtParse.settled && settledAfterTab && (await inTree(tabbed)).length === 0, JSON.stringify({ stateAtParse, settledAfterTab }));
  await tabbed.context.close();

  for (const theme of ['light', 'dark']) {
    const a = await newPage(browser, { theme });
    // Render every layer, as the page does for any scroll of its own: axe skips what is not rendered, and all of it should be checked.
    await a.page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      document.getElementById('main-content').classList.add('is-settled');
    }, theme);
    // Evaluated, not injected as a script tag: the page's Content-Security-Policy refuses inline scripts it did not hash.
    await a.page.evaluate(axeSource);
    await a.page.click('.card[data-id="p-microsoft-copilot-cowork"]');
    await settle(a.page, 400);
    const ax = await a.page.evaluate(async () => {
      const res = await window.axe.run(document, { resultTypes: ['violations'] });
      return res.violations.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} :: ${(n.failureSummary || '').split('\n').slice(1, 3).join(' ').trim().slice(0, 160)}`) }));
    });
    check('I a11y', `axe-core finds no violations (${theme} theme, panel open)`, ax.length === 0, JSON.stringify(ax, null, 2));
    if (shots) {
      await a.page.evaluate(() => window.scrollTo(0, 0));
      await a.page.screenshot({ path: path.join(shotDir, `desktop-${theme}.png`) });
    }
    await a.context.close();
  }

  /* ------------------------------------------------------------ K security */
  // The page carries its own Content-Security-Policy (the host cannot send one for the file or for GitHub Pages): no network,
  // and only the inline script and style blocks that were hashed at build time. The blog's host sends its own, so QA_URL runs skip this.
  const csp = await page.evaluate(() => {
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    return { policy: meta ? meta.getAttribute('content') : null, scripts: [...document.querySelectorAll('script:not([type])')].map((s) => s.textContent), styles: [...document.querySelectorAll('style')].map((s) => s.textContent) };
  });
  if (!csp.policy && process.env.QA_URL) {
    check('K security', 'content security policy comes from the host (QA_URL run), so the page carries no meta tag', true);
  } else {
    const sha = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
    const directive = (name) => ((csp.policy || '').split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) || '').split(/\s+/).slice(1);
    check('K security', "the page ships a Content-Security-Policy that starts from default-src 'none' and allows no network", Boolean(csp.policy) && directive('default-src').join() === "'none'" && directive('connect-src').length === 0 && directive('img-src').join() === 'data:' && directive('base-uri').join() === "'none'", csp.policy);
    check('K security', 'every inline script and style block is allowed by its hash, and nothing is allowed by keyword', csp.scripts.length > 0 && csp.scripts.every((s) => directive('script-src').includes(sha(s))) && csp.styles.every((s) => directive('style-src').includes(sha(s))) && !/unsafe-/.test(csp.policy || ''), csp.policy);
  }
  const requested = [];
  const net = await newPage(browser, { fresh: false });
  net.page.on('request', (r) => requested.push(r.url()));
  await net.page.goto(PAGE, { waitUntil: 'load' });
  await net.page.click('.card[data-id="p-microsoft-copilot-studio"]');
  await settle(net.page, 400);
  // The standalone and public pages are self-contained: the document is the only request. A hosted copy (QA_URL) may load its own
  // site's assets, but nothing from another host.
  const strangers = requested.filter((u) => {
    if (u.startsWith('data:')) return false;
    return process.env.QA_URL ? new URL(u).host !== new URL(PAGE).host : u.split('#')[0].split('?')[0] !== PAGE.split('#')[0].split('?')[0];
  });
  check('K security', process.env.QA_URL ? 'loading and using the page requests nothing from another host' : 'loading and using the page makes no request other than the page itself', strangers.length === 0, strangers.slice(0, 5).join(' | '));
  await net.context.close();

  /* ------------------------------------------------------------- L loading */
  // Without scripting the page says so instead of showing controls that do nothing.
  const bare = await browser.newContext({ viewport: { width: 1280, height: 800 }, javaScriptEnabled: false });
  const barePage = await bare.newPage();
  await barePage.goto(PAGE, { waitUntil: 'load' });
  const noScript = await barePage.evaluate(() => {
    const shown = (sel) => { const n = document.querySelector(sel); return Boolean(n) && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden'; };
    return { notice: shown('.notice'), loadingText: shown('.loading'), toolbar: shown('.toolbar'), footer: shown('.site-footer'), inspector: shown('.inspector'), link: (document.querySelector('.notice a') || {}).href };
  });
  check('L loading', 'with scripts off, the page shows a notice (and a Learn link) instead of "Loading" and dead controls', noScript.notice && !noScript.loadingText && !noScript.toolbar && !noScript.footer && !noScript.inspector && /^https:\/\/learn\.microsoft\.com\//.test(noScript.link || ''), JSON.stringify(noScript));
  await bare.close();

  // When the script arrives late, the browser has already painted the first part of the page. The controls stay hidden until the
  // chart exists, so nothing visible jumps when it appears (the cumulative layout shift used to be about 0.8 here).
  if (process.env.QA_URL) {
    check('L loading', 'late script: no layout shift when the chart appears (skipped: only the built file is served in two parts)', true);
  } else {
    const html = fs.readFileSync(BUILT, 'utf8');
    const cut = html.indexOf('<script type="application/json" id="catalog-data">');
    const slow = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.write(html.slice(0, cut));
      setTimeout(() => res.end(html.slice(cut)), 1600);
    });
    await new Promise((resolve) => slow.listen(0, '127.0.0.1', resolve));
    const late = await newPage(browser, { fresh: false });
    await late.context.addInitScript(() => {
      window.__shift = 0;
      new PerformanceObserver((list) => list.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__shift += e.value; })).observe({ type: 'layout-shift', buffered: true });
    });
    await late.page.goto(`http://127.0.0.1:${slow.address().port}/`, { waitUntil: 'commit' });
    await settle(late.page, 900);
    const early = await late.page.evaluate(() => {
      const state = (sel) => getComputedStyle(document.querySelector(sel));
      return { cards: document.querySelectorAll('.card').length, painted: performance.getEntriesByName('first-paint').length, loading: state('.loading').display !== 'none', toolbar: state('.toolbar').visibility, shell: state('.shell').visibility, footer: state('.site-footer').visibility, busy: document.getElementById('main-content').getAttribute('aria-busy') };
    });
    check('L loading', 'before the script arrives the page is painted with a loading note and hidden controls', early.cards === 0 && early.painted === 1 && early.loading && early.toolbar === 'hidden' && early.shell === 'hidden' && early.footer === 'hidden' && early.busy === 'true', JSON.stringify(early));
    await late.page.waitForLoadState('load');
    await settle(late.page, 700);
    const after = await late.page.evaluate(() => ({ cards: document.querySelectorAll('.card').length, shift: window.__shift }));
    check('L loading', 'when the chart appears nothing visible shifts (cumulative layout shift is 0)', after.cards > 0 && after.shift < 0.001, JSON.stringify(after));
    await late.context.close();
    await new Promise((resolve) => slow.close(resolve));
  }

  /* ------------------------------------------------------------ M scrolling */
  // Far layers are skipped until the page has to scroll by itself; then every layer is rendered once so that jumps land exactly.
  const jumper = await newPage(browser);
  const parsed = await jumper.page.evaluate(() => window.__first);
  await settle(jumper.page, 300);
  const landing = () => jumper.page.evaluate(() => {
    const r = document.getElementById('t3').getBoundingClientRect();
    return { top: Math.round(r.top), settled: document.getElementById('main-content').classList.contains('is-settled'), skipping: getComputedStyle(document.getElementById('t3')).contentVisibility };
  });
  await jumper.page.click('[data-jump="t3"]');
  await settle(jumper.page, 400);
  const first = await landing();
  await jumper.page.click('[data-jump="l1"]');
  await settle(jumper.page, 400);
  await jumper.page.click('[data-jump="t3"]');
  await settle(jumper.page, 400);
  const second = await landing();
  const lastAtParse = parsed ? parsed.skipping[parsed.skipping.length - 1] : '';
  check('M scrolling', 'the first jump to the last layer renders every layer and lands exactly where a later jump does', lastAtParse === 'auto' && !parsed.settled && first.settled && first.skipping === 'visible' && Math.abs(first.top - second.top) <= 2, JSON.stringify({ parsed, first, second }));
  await jumper.context.close();

  const deepId = data.order[data.order.length - 1].id;
  const far = await newPage(browser, { fresh: false });
  await far.page.goto(`${PAGE.split('#')[0]}#${deepId}`, { waitUntil: 'load' });
  await settle(far.page, 600);
  const seen = await far.page.evaluate((id) => {
    const r = document.querySelector(`.card[data-id="${id}"]`).getBoundingClientRect();
    const toolbar = document.getElementById('toolbar').getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), toolbarBottom: Math.round(toolbar.bottom), vh: window.innerHeight, title: document.querySelector('#panel .panel-title').textContent };
  }, deepId);
  check('M scrolling', 'a link to the last product on the chart scrolls it into view below the toolbar', seen.top >= seen.toolbarBottom && seen.bottom <= seen.vh && seen.title === data.order[data.order.length - 1].name, JSON.stringify(seen));
  await far.context.close();

  await context.close();
  await browser.close();

  // Under a strict Content-Security-Policy a blocked inline style or script is logged as a console error,
  // so this single check covers the whole run (every viewport, theme, panel, filter and navigation).
  check('J console', 'no console errors, page errors or Content-Security-Policy violations during the entire run', allProblems.length === 0, allProblems.slice(0, 6).join('\n        '));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('FAILED:');
    failed.forEach((f) => console.log(` - [${f.group}] ${f.name}`));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
