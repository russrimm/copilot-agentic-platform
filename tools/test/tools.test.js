'use strict';
// Unit and integration tests for the build and research tools. Usage: npm run test:tools   (node --test, no extra packages)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { assertPublicUrl, isPrivateAddress, get, BlockedUrlError } = require('../lib/net');

const tools = path.join(__dirname, '..');
const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

/* ------------------------------------------------------------------ net.js */

test('isPrivateAddress flags every non-public range and nothing public', () => {
  [
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '224.0.0.1', '198.18.0.1', '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '[::1]',
  ].forEach((ip) => assert.equal(isPrivateAddress(ip), true, ip));
  ['8.8.8.8', '1.1.1.1', '172.32.0.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:8.8.8.8'].forEach((ip) => assert.equal(isPrivateAddress(ip), false, ip));
});

test('assertPublicUrl refuses anything but an https URL to a named public host', async () => {
  const blocked = [
    'http://learn.microsoft.com/en-us/',
    'ftp://learn.microsoft.com/',
    'https://user:secret@learn.microsoft.com/',
    'https://127.0.0.1/',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/',
    'https://localhost/',
    'https://intranet/',
    'https://printer.local/',
    'https://app.internal/',
    'not a url',
  ];
  for (const url of blocked) await assert.rejects(assertPublicUrl(url, { lookup: publicLookup }), BlockedUrlError, url);
  await assert.rejects(assertPublicUrl('https://evil.example/', { hosts: ['learn.microsoft.com'], lookup: publicLookup }), /host not allowed/);
  const ok = await assertPublicUrl('https://learn.microsoft.com/en-us/', { hosts: ['learn.microsoft.com'], lookup: publicLookup });
  assert.equal(ok.hostname, 'learn.microsoft.com');
});

test('assertPublicUrl refuses a host name that resolves to a private address (DNS rebinding)', async () => {
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }];
  await assert.rejects(assertPublicUrl('https://rebind.example/', { lookup }), /non-public address/);
});

test('get follows redirects by hand and checks every hop', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = [];
  const lookup = async (host) => [{ address: host === 'internal.example' ? '10.0.0.8' : '93.184.216.34', family: 4 }];
  const redirect = (location) => new Response(null, { status: 302, headers: { location } });

  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    assert.equal(init.redirect, 'manual');
    if (String(url) === 'https://a.example/start') return redirect('/final');
    if (String(url) === 'https://a.example/final') return new Response('<title>done</title>', { status: 200 });
    if (String(url) === 'https://a.example/to-internal') return redirect('https://internal.example/admin');
    if (String(url) === 'https://a.example/to-http') return redirect('http://a.example/plain');
    if (String(url) === 'https://a.example/loop') return redirect('/loop');
    if (String(url) === 'https://a.example/big') return new Response('x', { status: 200, headers: { 'content-length': String(64 * 1024 * 1024) } });
    throw new Error(`unexpected request ${url}`);
  };

  const done = await get('https://a.example/start', { lookup, retries: 0 });
  assert.deepEqual([done.status, done.url, done.text], [200, 'https://a.example/final', '<title>done</title>']);

  calls.length = 0;
  await assert.rejects(get('https://a.example/to-internal', { lookup, retries: 0 }), /non-public address/);
  assert.deepEqual(calls, ['https://a.example/to-internal'], 'the private hop is never requested');

  await assert.rejects(get('https://a.example/to-http', { lookup, retries: 0 }), /https only/);
  await assert.rejects(get('https://a.example/loop', { lookup, retries: 0 }), /too many redirects/);
  await assert.rejects(get('https://a.example/big', { lookup, retries: 0 }), /too large/);
  await assert.rejects(get('https://a.example/start', { lookup, retries: 0, hosts: ['learn.microsoft.com'] }), /host not allowed/);
});

/* ------------------------------------------------------- validate-enrichment */

const goodItem = {
  summary: 'A short but sufficiently long summary of the product for the validator tests.',
  highlights: ['First highlight about the product', 'Second highlight about the product'],
  learn: { url: 'https://learn.microsoft.com/en-us/example', match: 'dedicated', title: 'Example' },
};

test('validate-enrichment finds the file with or without --items, in any argument order', (t) => {
  const dir = tempDir(t);
  const data = path.join(dir, 'enrichment.json');
  const batch = path.join(dir, 'items.json');
  fs.writeFileSync(data, JSON.stringify({ items: { 'p-example': goodItem } }));
  fs.writeFileSync(batch, JSON.stringify([{ id: 'p-example', kind: 'product' }]));
  const script = path.join(tools, 'validate-enrichment.js');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

  for (const args of [[data, '--offline'], ['--offline', data], [data, '--items', batch, '--offline'], ['--items', batch, data, '--offline']]) {
    const r = run(...args);
    assert.equal(r.status, 0, `${args.join(' ')}\n${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /OK: 0 errors, 0 warning/, 'the merged data file is not expected to carry a confidence rating');
  }
  assert.equal(run('--offline').status, 2, 'no file prints the usage');
});

test('validate-enrichment still reports problems', (t) => {
  const dir = tempDir(t);
  const data = path.join(dir, 'enrichment.json');
  fs.writeFileSync(data, JSON.stringify({ items: { 'p-example': { ...goodItem, summary: 'Too short.' } } }));
  const r = spawnSync(process.execPath, [path.join(tools, 'validate-enrichment.js'), data, '--offline'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /summary too short/);
});

/* --------------------------------------------------------------- serve-csp */

const freePort = () => new Promise((resolve) => {
  const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const request = (port, pathname) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: pathname }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject);
});

test('serve-csp serves its folder with the configured headers and nothing outside it', async (t) => {
  const dir = tempDir(t);
  const dist = path.join(dir, 'dist');
  const sibling = path.join(dir, 'dist-private'); // shares the served folder's name as a prefix
  fs.mkdirSync(dist);
  fs.mkdirSync(sibling);
  fs.writeFileSync(path.join(dist, 'index.html'), '<p>served</p>');
  fs.writeFileSync(path.join(dist, 'staticwebapp.config.json'), JSON.stringify({ globalHeaders: { 'Content-Security-Policy': "default-src 'self'; upgrade-insecure-requests" } }));
  fs.writeFileSync(path.join(sibling, 'secret.txt'), 'top secret');

  const port = await freePort();
  const child = spawn(process.execPath, [path.join(tools, 'serve-csp.js'), dist, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => child.kill());
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (/serving/.test(String(d))) resolve(); });
    child.on('exit', (code) => reject(new Error(`serve-csp exited early (${code})`)));
  });

  const page = await request(port, '/');
  assert.equal(page.status, 200);
  assert.equal(page.headers['content-security-policy'], "default-src 'self'", 'upgrade-insecure-requests is dropped for plain-http localhost');

  const missing = await request(port, '/missing');
  assert.equal(missing.status, 404);
  assert.equal(missing.body, 'Not Found');
  assert.equal(missing.headers['content-security-policy'], "default-src 'self'");

  fs.writeFileSync(path.join(dist, '404.html'), '<p>custom not found</p>');
  const custom404 = await request(port, '/missing');
  assert.equal(custom404.status, 404);
  assert.equal(custom404.body, '<p>custom not found</p>');
  fs.unlinkSync(path.join(dist, '404.html'));

  for (const evil of ['/..%2fdist-private/secret.txt', '/%2e%2e%2fdist-private%2fsecret.txt', '/..%5cdist-private%5csecret.txt']) {
    const r = await request(port, evil);
    assert.notEqual(r.status, 200, evil);
    assert.doesNotMatch(r.body, /top secret/, evil);
  }
});
