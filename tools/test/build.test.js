'use strict';
// Tests for the page build and the Content-Security-Policy guard. Usage: npm run test:tools   (node --test, no extra packages)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const tools = path.join(__dirname, '..');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

test('public builds carry a hash-based Content-Security-Policy that check-public verifies; the blog build leaves it to its host', (t) => {
  const repo = path.join(tools, '..');
  const build = (flag) => spawnSync(process.execPath, [path.join(repo, 'build.js'), flag], { encoding: 'utf8' });
  const check = (file) => spawnSync(process.execPath, [path.join(tools, 'check-public.js'), file], { encoding: 'utf8' });
  const dir = tempDir(t);

  const pages = build('--pages');
  assert.equal(pages.status, 0, pages.stderr);
  const pagesFile = path.join(repo, 'pages', 'index.html');
  const html = fs.readFileSync(pagesFile, 'utf8');
  // Boolean assertions: a failed match against a 550 KB page would otherwise print the whole page.
  assert.ok(/<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-[^']+' 'sha256-[^']+'; style-src /.test(html), 'the policy starts from default-src none and hashes both scripts');
  assert.ok(!/unsafe-(inline|eval)/.test(html), 'nothing is allowed by keyword');
  const clean = check(pagesFile);
  assert.equal(clean.status, 0, clean.stderr);

  const withoutPolicy = path.join(dir, 'no-policy.html');
  fs.writeFileSync(withoutPolicy, html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, ''));
  const missing = check(withoutPolicy);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /no Content-Security-Policy meta tag/);

  const edited = path.join(dir, 'edited.html');
  fs.writeFileSync(edited, html.replace("'use strict';", "'use strict'; /* edited after hashing */"));
  const stale = check(edited);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /inline script block \d+ is not covered by a hash/);

  const site = build('--site');
  assert.equal(site.status, 0, site.stderr);
  const siteHtml = fs.readFileSync(path.join(repo, 'site', 'copilot-agentic-platform', 'index.html'), 'utf8');
  assert.ok(!/<meta http-equiv="Content-Security-Policy"/.test(siteHtml), 'the blog build leaves the policy to its host');

  const standalone = fs.readFileSync(path.join(repo, 'copilot-agentic-platform-interactive.html'), 'utf8');
  assert.ok(/<meta http-equiv="Content-Security-Policy"/.test(standalone), 'the standalone page carries one too');
});

test('line endings do not matter: the hashes still cover the page after CRLF conversion', (t) => {
  const repo = path.join(tools, '..');
  const dir = tempDir(t);
  const pages = spawnSync(process.execPath, [path.join(repo, 'build.js'), '--pages'], { encoding: 'utf8' });
  assert.equal(pages.status, 0, pages.stderr);
  const html = fs.readFileSync(path.join(repo, 'pages', 'index.html'), 'utf8');
  const converted = path.join(dir, 'crlf.html');
  // A browser normalizes CRLF to LF before it hashes an inline block, so check-public does the same.
  fs.writeFileSync(converted, html.replace(/\r?\n/g, '\r\n'));
  const r = spawnSync(process.execPath, [path.join(tools, 'check-public.js'), converted], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
