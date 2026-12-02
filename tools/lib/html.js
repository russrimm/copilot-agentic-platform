'use strict';

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', reg: '®', trade: '™', copy: '©',
};

function decode(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, g) => {
    if (g[0] === '#') {
      const code = g[1].toLowerCase() === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    const key = g.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : m;
  });
}

function stripTags(html) {
  const text = html
    .replace(/<(script|style|nav|aside|footer|header|svg|noscript|button|form|dialog)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(text)
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function metaContent(html, name) {
  const tag = html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*>`, 'i'));
  if (!tag) return '';
  const dq = tag[0].match(/content="([^"]*)"/i);
  const sq = tag[0].match(/content='([^']*)'/i);
  const value = dq ? dq[1] : sq ? sq[1] : '';
  return decode(value).replace(/\s+/g, ' ').trim();
}

function pageTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decode(m[1]).replace(/\s+/g, ' ').trim() : '';
}

function mainText(html) {
  const m = html.match(/<main\b[\s\S]*?<\/main>/i);
  let body = m ? m[0] : html;
  const h1 = body.search(/<h1\b/i);
  if (h1 > 0) body = body.slice(h1); // skip "Read in English / Edit / Access requires authorization" boilerplate
  return stripTags(body);
}

function headings(html, level = 2) {
  const out = [];
  const re = new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)</h${level}>`, 'gi');
  let m = re.exec(html);
  while (m) {
    const t = stripTags(m[1]);
    if (t) out.push(t);
    m = re.exec(html);
  }
  return out;
}

/** Normalize to the canonical en-us Learn form; keep only the `view` query parameter, drop fragments. */
function normalizeUrl(input) {
  const u = new URL(input);
  const view = u.searchParams.get('view');
  u.hash = '';
  u.search = '';
  u.hostname = u.hostname.toLowerCase();
  if (u.hostname === 'learn.microsoft.com') {
    const trailing = u.pathname.length > 1 && u.pathname.endsWith('/');
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length && /^[a-z]{2}-[a-z]{2}$/i.test(parts[0])) parts[0] = 'en-us';
    else parts.unshift('en-us');
    u.pathname = `/${parts.join('/')}${trailing ? '/' : ''}`;
    if (view) u.searchParams.set('view', view);
  }
  return u.toString();
}

const NOT_FOUND_TITLE = /page not found|404|doesn.?t exist|can.?t be found/i;

module.exports = { decode, stripTags, metaContent, pageTitle, mainText, headings, normalizeUrl, NOT_FOUND_TITLE };
