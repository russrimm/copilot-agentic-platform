'use strict';
// Usage: node tools/serve-csp.js <dist-dir> [port]
// Serves a built static site with the response headers from its staticwebapp.config.json (globalHeaders and
// per-route headers), so pages can be tested under the same Content-Security-Policy they get on Azure Static
// Web Apps. Mirrors SWA basics: directory index files, 404 page rewrite, and /folder -> /folder/ redirects.
// `upgrade-insecure-requests` is removed because plain-http localhost has no TLS to upgrade to.

const fs = require('fs');
const http = require('http');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const port = Number(process.argv[3]) || 4399;
const config = JSON.parse(fs.readFileSync(path.join(dist, 'staticwebapp.config.json'), 'utf8'));
const globalHeaders = { ...(config.globalHeaders || {}) };
if (globalHeaders['Content-Security-Policy']) {
  globalHeaders['Content-Security-Policy'] = globalHeaders['Content-Security-Policy'].replace(/;?\s*upgrade-insecure-requests/, '');
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.xml': 'application/xml', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

const routeHeaders = (urlPath) => {
  const out = {};
  (config.routes || []).forEach((r) => {
    const prefix = r.route.endsWith('/*') ? r.route.slice(0, -1) : null;
    if ((prefix && urlPath.startsWith(prefix)) || r.route === urlPath) Object.assign(out, r.headers || {});
  });
  return out;
};

const exists = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { rel = '/'; }
    const target = path.normalize(path.join(dist, rel));
    // Compare against dist plus a separator: a bare startsWith(dist) also admits a sibling such as "<dist>-private".
    if (target !== dist && !target.startsWith(dist + path.sep)) { res.writeHead(400); res.end('bad path'); return; }

    let file = null;
    let status = 200;
    if (rel.endsWith('/')) file = [path.join(target, 'index.html')].find(exists) || null;
    else if (path.extname(rel)) file = exists(target) ? target : null;
    else if (exists(path.join(target, 'index.html'))) {
      res.writeHead(301, { Location: `${rel}/${url.search}` });
      res.end();
      return;
    } else file = [`${target}.html`].find(exists) || null;

    if (!file) { file = path.join(dist, '404.html'); status = 404; }
    const headers = { ...globalHeaders, ...routeHeaders(rel), 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' };
    if (status === 404 && !exists(file)) {
      res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(status, headers);
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`serving ${dist} on http://127.0.0.1:${port} with SWA headers`));
