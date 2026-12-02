'use strict';
// Usage: node tools/shoot.js --out build/qa/shot.png [--w 1600] [--h 1000] [--theme light|dark] [--full] [--hash p-id]
//        [--click "selector"]... [--type "selector=text"] [--key Enter] [--scroll "selector"] [--el "selector"] [--wait 900] [--dpr 1]
// Prints console errors and page errors, then saves a screenshot.

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const one = (name, fallback) => (all(name)[0] !== undefined ? all(name)[0] : fallback);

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

async function main() {
  const out = path.resolve(root, one('out', 'build/qa/shot.png'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const url = one('url', `file:///${path.join(root, 'copilot-agentic-platform-interactive.html').replace(/\\/g, '/')}`);
  const theme = one('theme', 'light');
  const hash = one('hash', '');
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
  const context = await browser.newContext({
    viewport: { width: Number(one('w', 1600)), height: Number(one('h', 1000)) },
    deviceScaleFactor: Number(one('dpr', 1)),
    colorScheme: theme === 'dark' ? 'dark' : 'light',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[console.${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  await page.goto(`${url}${hash ? `#${hash}` : ''}`, { waitUntil: 'load' });
  await page.emulateMedia({ colorScheme: theme === 'dark' ? 'dark' : 'light', reducedMotion: 'reduce' });
  await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
  await page.waitForTimeout(400);
  for (const spec of all('type')) {
    const [sel, ...rest] = spec.split('=');
    await page.fill(sel, rest.join('='));
  }
  for (const sel of all('click')) await page.click(sel);
  const key = one('key', '');
  if (key) await page.keyboard.press(key);
  const scroll = one('scroll', '');
  if (scroll) await page.locator(scroll).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(Number(one('wait', 700)));
  const el = one('el', '');
  if (el) await page.locator(el).first().screenshot({ path: out });
  else await page.screenshot({ path: out, fullPage: args.includes('--full') });
  const evalSrc = one('eval', '');
  if (evalSrc) console.log('eval =>', JSON.stringify(await page.evaluate(evalSrc)));
  console.log(`saved ${path.relative(root, out)}`);
  problems.forEach((p) => console.log(p));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
