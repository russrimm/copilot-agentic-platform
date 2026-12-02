'use strict';
// Usage: node tools/profile.js [--w 1600] [--h 1000] [--trace]
// CPU-profiles the page load (top self-time functions) and optionally summarizes main-thread trace events.

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const one = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };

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
  const url = `file:///${path.join(root, 'copilot-agentic-platform-interactive.html').replace(/\\/g, '/')}`;
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
  const context = await browser.newContext({ viewport: { width: Number(one('w', 1600)), height: Number(one('h', 1000)) } });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send('Profiler.enable');
  await client.send('Profiler.setSamplingInterval', { interval: 200 });
  await client.send('Profiler.start');
  if (args.includes('--trace')) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const wall = Date.now() - t0;
  const { profile } = await client.send('Profiler.stop');

  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const cf = n.callFrame;
    const key = `${cf.functionName || '(anonymous)'} ${path.basename(cf.url || '')}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (profile.timeDeltas[i] || 0));
  });
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  console.log(`wall ${wall} ms, profiled ${(total / 1000).toFixed(0)} ms`);
  [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18).forEach(([k, v]) => console.log(`${(v / 1000).toFixed(1).padStart(8)} ms  ${k}`));

  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    return { dcl: Math.round(n.domContentLoadedEventEnd), responseEnd: Math.round(n.responseEnd), domInteractive: Math.round(n.domInteractive), paint: Object.fromEntries(performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)])) };
  });
  console.log(JSON.stringify(nav));

  if (args.includes('--trace')) {
    const buf = await browser.stopTracing();
    const events = JSON.parse(buf.toString()).traceEvents || [];
    const agg = new Map();
    events.filter((e) => e.ph === 'X' && e.dur).forEach((e) => agg.set(e.name, (agg.get(e.name) || 0) + e.dur));
    console.log('--- trace: top event durations (ms, inclusive, may overlap) ---');
    [...agg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22).forEach(([k, v]) => console.log(`${(v / 1000).toFixed(1).padStart(9)}  ${k}`));
  }
  await browser.close();
}

main().catch((err) => { console.error(err); process.exit(1); });
