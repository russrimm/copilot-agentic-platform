'use strict';

(() => {
  const readJson = (id) => JSON.parse(document.getElementById(id).textContent);
  const catalog = readJson('catalog-data');
  const enrichmentDoc = readJson('enrichment-data');
  const enrichment = enrichmentDoc.items || {};
  const ICONS = readJson('icon-data');

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sheetMQ = window.matchMedia('(max-width: 1179.98px)');

  /* ------------------------------------------------------------ helpers */

  const SVGS = {
    search: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.8 3.8"/></svg>',
    close: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>',
    external: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 4.5h-3A1.5 1.5 0 0 0 4 6v8.5A1.5 1.5 0 0 0 5.5 16H14a1.5 1.5 0 0 0 1.5-1.5v-3"/><path d="M11.5 4H16v4.5M16 4l-6.5 6.5"/></svg>',
    copy: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7.5" y="7.5" width="8.5" height="8.5" rx="2"/><path d="M12.5 7.5V6A1.5 1.5 0 0 0 11 4.5H6A1.5 1.5 0 0 0 4.5 6v5A1.5 1.5 0 0 0 6 12.5h1.5"/></svg>',
    check: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 10.5 3.6 3.6L15.5 6"/></svg>',
    prev: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-5 5 5 5"/></svg>',
    next: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg>',
  };

  function icon(name) {
    const tpl = document.createElement('template');
    tpl.innerHTML = SVGS[name];
    return tpl.content.firstElementChild;
  }

  /**
   * Builds an element. `css` applies properties through the CSSOM (style.setProperty) instead of a style
   * attribute, so the page also runs under a Content-Security-Policy with style-src-attr 'none'.
   */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'css') Object.entries(value).forEach(([prop, v]) => node.style.setProperty(prop, String(v)));
        else if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, String(value));
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function iconImg(id, cls, size) {
    let src = ICONS[id];
    if (src && src.charAt(0) === '@') src = ICONS[src.slice(1)]; // alias to an identical icon
    if (!src) return null;
    return el('img', { class: cls || null, src, alt: '', width: size, height: size, draggable: 'false' });
  }

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function safeUrl(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && (u.hostname === 'learn.microsoft.com' || u.hostname === 'docs.github.com');
    } catch {
      return false;
    }
  }

  /* --------------------------------------------------------------- index */

  const statusOrder = catalog.statuses.map((s) => s.id);
  const statusMeta = Object.fromEntries(catalog.statuses.map((s) => [s.id, s]));
  const zoneById = Object.fromEntries(catalog.zones.map((z) => [z.id, z]));
  const layerById = new Map();
  const familyById = new Map();
  const productById = new Map();
  const readingOrder = [];
  const statusTotals = {};

  catalog.layers.forEach((layer, li) => {
    layer.type = 'layer';
    layer.index = li;
    layer.products = [];
    layerById.set(layer.id, layer);
    layer.families.forEach((fam) => {
      fam.type = 'family';
      fam.layer = layer;
      familyById.set(fam.id, fam);
      fam.products.forEach((p) => {
        p.type = 'product';
        p.family = fam;
        p.layer = layer;
        p.order = readingOrder.length;
        productById.set(p.id, p);
        readingOrder.push(p.id);
        layer.products.push(p);
        statusTotals[p.status] = (statusTotals[p.status] || 0) + 1;
      });
    });
  });
  const total = readingOrder.length;
  const getItem = (id) => productById.get(id) || familyById.get(id) || layerById.get(id) || null;

  const SHORT = { l1: 'People', l2: 'Agentic work', l3: 'Agents', l4: 'Build', l5: 'IQ', l6: 'Platform', t1: 'Govern', t2: 'Protect', t3: 'Defend' };
  const LOCATOR_LABEL = { l1: '1', l2: '2', l3: '3', l4: '4', l5: '5', l6: '6', t1: 'Govern', t2: 'Protect', t3: 'Defend' };

  const tally = (products) => products.reduce((acc, p) => ({ ...acc, [p.status]: (acc[p.status] || 0) + 1 }), {});

  /* -------------------------------------------------------------- chart */

  const chartRoot = $('#main-content');
  const inspector = $('#inspector');
  const panelHost = $('#panel-host');
  const live = $('#live');

  function buildCard(p, i) {
    const status = statusMeta[p.status];
    const textEl = el('span', { class: 't' }, p.name);
    p.textNode = textEl;
    p.markKey = '';
    const btn = el(
      'button',
      { type: 'button', class: p.hero ? 'card card--hero' : 'card', 'data-id': p.id, 'data-s': p.status, 'aria-controls': 'inspector', css: { '--i': Math.min(i, 24) } },
      p.hero ? iconImg(p.icon, 'h-icon', 36) : null,
      el('span', { class: 'dot', 'data-s': p.status, 'aria-hidden': 'true' }),
      textEl,
      el('span', { class: 'sr-only' }, `, ${status.label}`),
    );
    p.node = btn;
    return el('li', null, btn);
  }

  function buildFamily(fam) {
    const cols = Math.min(Math.max(fam.cols, 1), 7);
    const head = el(
      'button',
      { type: 'button', class: 'family-head', 'data-select': fam.id, 'aria-controls': 'inspector' },
      el('span', { class: 'f-icons' }, fam.icons.map((id) => iconImg(id, null, 24))),
      el('span', { class: 'f-text' }, el('span', { class: 'f-name' }, fam.name), fam.subtitle ? el('span', { class: 'f-sub' }, fam.subtitle) : null),
      fam.root ? null : el('span', { class: 'f-count', 'aria-hidden': 'true' }, String(fam.products.length)),
    );
    const heroes = fam.products.filter((p) => p.hero);
    const rest = fam.products.filter((p) => !p.hero);
    const section = el(
      'section',
      { class: fam.root ? 'family family--root' : 'family', 'data-id': fam.id, css: { '--cols': cols }, 'aria-labelledby': `${fam.id}-title` },
      el('h4', { class: 'family-title', id: `${fam.id}-title` }, head),
      heroes.length ? el('ul', { class: 'cards cards--heroes' }, heroes.map((p, i) => buildCard(p, i))) : null,
      rest.length ? el('ul', { class: 'cards' }, rest.map((p, i) => buildCard(p, heroes.length + i))) : null,
    );
    fam.node = section;
    return section;
  }

  function buildLayer(layer, zi, li) {
    const isRail = layer.kind === 'rail';
    const label = el(
      'button',
      { type: 'button', class: isRail ? 'rail-label' : 'layer-label', 'data-select': layer.id, 'aria-controls': 'inspector' },
      iconImg(layer.icon, 'l-icon', 52),
      el('span', { class: 'kicker' }, layer.kicker),
      el('span', { class: 'l-name' }, layer.name),
      layer.tagline ? el('span', { class: 'l-tag' }, layer.tagline) : null,
      el('span', { class: 'l-count' }, el('b', null, String(layer.count)), ' solutions'),
    );
    const title = el('h3', { class: isRail ? 'rail-title' : 'layer-title', id: `${layer.id}-title` }, label);
    const families = el('div', { class: 'families' }, layer.families.map((f) => buildFamily(f)));
    const section = el('section', { class: isRail ? 'rail' : 'layer', id: layer.id, 'data-id': layer.id, css: { '--zi': zi, '--li': li }, 'aria-labelledby': `${layer.id}-title` }, title);
    if (isRail) {
      section.append(families);
    } else {
      const body = el('div', { class: 'layer-body' }, families);
      if (layer.id === 'l4') {
        const [a, b, c] = catalog.meta.buildStrip;
        body.append(el('div', { class: 'build-strip', 'aria-hidden': 'true' }, a, el('span', { class: 'arrow' }, '→'), b, el('span', { class: 'arrow' }, '→'), c));
      }
      section.append(body);
    }
    layer.node = section;
    return section;
  }

  function buildChart() {
    chartRoot.replaceChildren();
    catalog.zones.forEach((zone, zi) => {
      const section = el('section', { class: `zone zone--${zone.id}`, css: { '--zi': zi }, 'aria-labelledby': `zone-${zone.id}` }, el('h2', { class: 'zone-pill', id: `zone-${zone.id}` }, zone.name));
      if (zone.id === 'trust') {
        const weights = zone.layers.map((id) => layerById.get(id).count);
        const rails = el('div', { class: 'rails', css: { '--rails-cols': weights.map((w) => `minmax(0,${w}fr)`).join(' ') } });
        zone.layers.forEach((id, li) => rails.append(buildLayer(layerById.get(id), zi, li)));
        section.append(rails);
      } else {
        zone.layers.forEach((id, li) => section.append(buildLayer(layerById.get(id), zi, li)));
        const gutter = zone.id === 'human' ? catalog.meta.gutters.context : catalog.meta.gutters.platform;
        section.append(el('div', { class: 'gutter-arrow', 'aria-hidden': 'true' }, el('span', null, gutter)));
      }
      zone.node = section;
      chartRoot.append(section);
    });
    chartRoot.append(el('div', { class: 'banner' }, el('span', { class: 'arrow', 'aria-hidden': 'true' }, '←'), el('span', null, catalog.meta.banner), el('span', { class: 'arrow', 'aria-hidden': 'true' }, '→')));
  }

  /* ------------------------------------------------------------- toolbar */

  const searchInput = $('#search');
  const searchWrap = $('#search-wrap');
  const chipHost = $('#chips');
  const jumpHost = $('#jump');
  const onlyToggle = $('#only-matches');
  const countEl = $('#result-count');

  const state = { query: '', statuses: new Set(), only: false };

  function buildToolbar() {
    statusOrder.forEach((id) => {
      const s = statusMeta[id];
      chipHost.append(
        el('button', { type: 'button', class: 'chip', 'data-status': id, 'aria-pressed': 'false', title: s.definition }, el('span', { class: 'dot', 'data-s': id, 'aria-hidden': 'true' }), s.label, el('span', { class: 'n' }, String(statusTotals[id] || 0))),
      );
    });
    let lastZone = null;
    catalog.layers.forEach((layer) => {
      if (lastZone && lastZone !== layer.zone) jumpHost.append(el('span', { class: 'sep', 'aria-hidden': 'true' }));
      lastZone = layer.zone;
      const num = layer.kind === 'layer' ? el('span', { class: 'num', 'aria-hidden': 'true' }, layer.id.slice(1)) : null;
      jumpHost.append(el('a', { href: `#${layer.id}`, 'data-jump': layer.id, class: num ? null : 'no-num' }, num, SHORT[layer.id]));
    });
  }

  function syncStatusUI() {
    $$('.chip', chipHost).forEach((c) => c.setAttribute('aria-pressed', String(state.statuses.has(c.dataset.status))));
    $$('.legend-item', panelHost).forEach((c) => c.setAttribute('aria-pressed', String(state.statuses.has(c.dataset.status))));
    const badge = $('#filters-badge');
    badge.textContent = String(state.statuses.size);
    badge.hidden = state.statuses.size === 0;
  }

  let announceTimer = 0;
  function announce(message, delay = 0) {
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => { live.textContent = message; }, delay);
  }

  function setCardText(p, tokens) {
    const key = tokens.join('|');
    if (p.markKey === key) return;
    p.markKey = key;
    if (!tokens.length) {
      p.textNode.textContent = p.name;
      return;
    }
    const re = new RegExp(`(${tokens.map(escapeRe).join('|')})`, 'ig');
    p.textNode.replaceChildren(...p.name.split(re).map((part, i) => (i % 2 ? el('mark', null, part) : part)).filter((part) => part !== ''));
  }

  function searchText(p) {
    const e = enrichment[p.id];
    return [p.name, p.family.name, p.layer.name, e ? e.summary : '', ...(e && e.highlights ? e.highlights : [])].join(' ').toLowerCase();
  }

  function applyFilters({ announceChange = true } = {}) {
    const tokens = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtering = tokens.length > 0 || state.statuses.size > 0;
    const hide = filtering && state.only;
    let matches = 0;
    const famHit = new Set();
    const layerHit = new Set();

    readingOrder.forEach((id) => {
      const p = productById.get(id);
      if (p.search === undefined) p.search = searchText(p);
      const ok = !filtering || ((state.statuses.size === 0 || state.statuses.has(p.status)) && tokens.every((t) => p.search.includes(t)));
      if (ok) {
        matches += 1;
        famHit.add(p.family.id);
        layerHit.add(p.layer.id);
      }
      p.node.classList.toggle('is-dim', filtering && !ok && !hide);
      p.node.parentElement.hidden = hide && !ok;
      setCardText(p, ok && tokens.length ? tokens : []);
    });
    familyById.forEach((fam) => {
      const hit = famHit.has(fam.id);
      fam.node.hidden = hide && !hit;
      fam.node.classList.toggle('is-dim', filtering && !hide && !hit);
    });
    layerById.forEach((layer) => {
      const hit = layerHit.has(layer.id);
      layer.node.hidden = hide && !hit;
      layer.node.classList.toggle('is-dim', filtering && !hide && !hit);
    });
    catalog.zones.forEach((zone) => { zone.node.hidden = hide && !zone.layers.some((id) => layerHit.has(id)); });

    searchWrap.classList.toggle('has-value', state.query.length > 0);
    countEl.classList.toggle('is-idle', !filtering);
    countEl.replaceChildren();
    if (filtering) {
      countEl.append(matches === 0 ? 'No matches.' : `${matches} of ${total} match`, el('button', { type: 'button', 'data-action': 'reset' }, 'Clear filters'));
      if (announceChange) announce(matches === 0 ? 'No solutions match.' : `${matches} of ${total} solutions match.`, 350);
    } else {
      countEl.append(`${total} solutions`);
      if (announceChange) announce('Filters cleared.', 350);
    }
    syncStatusUI();
  }

  function resetFilters() {
    state.query = '';
    state.statuses.clear();
    searchInput.value = '';
    applyFilters();
  }

  function toggleStatus(id) {
    if (state.statuses.has(id)) state.statuses.delete(id);
    else state.statuses.add(id);
    applyFilters();
  }

  /* ------------------------------------------------------------- inspector */

  let selectedId = null;
  let returnFocus = null;
  let pendingNav = null;

  const zoneName = (layer) => zoneById[layer.zone].name;
  const layerCrumb = (layer) => `${layer.kind === 'rail' ? 'Trust rail' : layer.kicker} · ${SHORT[layer.id]}`;

  function statusBlock(counts, count) {
    const present = statusOrder.filter((s) => counts[s]);
    const summary = present.map((s) => `${counts[s]} ${statusMeta[s].label}`).join(', ');
    return [
      el('div', { class: 'statusbar', role: 'img', 'aria-label': summary }, present.map((s) => el('i', { 'data-s': s, css: { width: `${(counts[s] / count) * 100}%` } }))),
      el('ul', { class: 'stat-legend' }, present.map((s) => el('li', null, el('span', { class: 'dot', 'data-s': s, 'aria-hidden': 'true' }), `${counts[s]} ${statusMeta[s].label}`))),
    ];
  }

  function locator(layer) {
    const group = (ids) =>
      el(
        'span',
        { class: 'grp' },
        ids.map((id) => {
          const l = layerById.get(id);
          return el('button', { type: 'button', 'data-select': id, 'aria-current': l === layer ? 'true' : null, 'aria-label': `${l.kicker}: ${l.name}`, title: `${l.kicker}: ${l.name}` }, LOCATOR_LABEL[id]);
        }),
      );
    return [
      el('h3', { class: 'sec-title' }, 'Where it sits'),
      el('div', { class: 'locator' }, catalog.zones.map((z) => group(z.layers))),
      el('p', { class: 'locator-cap' }, `${zoneName(layer)} · ${layer.kind === 'rail' ? 'Trust rail' : layer.kicker}: ${layer.name}`),
    ];
  }

  function learnBlock(item) {
    const e = enrichment[item.id];
    const learn = e && e.learn && safeUrl(e.learn.url) ? e.learn : null;
    const wrap = el('div', { class: 'learn' });
    if (!learn) {
      wrap.append(
        el('a', { class: 'cta cta--quiet', href: `https://learn.microsoft.com/en-us/search/?terms=${encodeURIComponent(item.name)}`, target: '_blank', rel: 'noopener noreferrer' }, el('span', null, 'Search Microsoft Learn'), icon('external')),
        el('p', { class: 'cta-note' }, 'A reviewed Learn link for this item is not available yet.'),
      );
      return wrap;
    }
    let label = 'Read on Microsoft Learn';
    let note = '';
    if (learn.match === 'related') {
      label = item.type === 'product' ? 'Open the closest Learn article' : 'Explore on Microsoft Learn';
      if (item.type === 'product') note = 'Learn has no page dedicated to this item. This article covers it as part of a broader topic.';
    } else if (learn.match === 'hub') {
      label = item.type === 'product' ? 'Open the Learn documentation hub' : 'Explore on Microsoft Learn';
      if (item.type === 'product') note = 'Start page for the documentation set that covers this item.';
    }
    wrap.append(
      el('a', { class: 'cta', href: learn.url, target: '_blank', rel: 'noopener noreferrer' }, el('span', null, label, el('span', { class: 'sr-only' }, ' (opens in a new tab)')), icon('external')),
      el('p', { class: 'cta-sub' }, el('b', null, learn.title)),
    );
    if (note) wrap.append(el('p', { class: 'cta-note' }, note));
    const also = (e.also || []).filter((a) => safeUrl(a.url));
    if (also.length) {
      wrap.append(
        el(
          'ul',
          { class: 'also' },
          also.map((a) => el('li', null, el('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), el('span', null, a.label, el('span', { class: 'sr-only' }, ' (opens in a new tab)')), el('span', { class: 'host', 'aria-hidden': 'true' }, new URL(a.url).hostname === 'docs.github.com' ? 'GitHub Docs' : 'Learn')))),
        ),
      );
    }
    return wrap;
  }

  function highlightList(list) {
    if (!list || !list.length) return null;
    return [el('h3', { class: 'sec-title' }, 'Highlights'), el('ul', { class: 'hl-list' }, list.map((h) => el('li', null, h)))];
  }

  function crumbs(parts) {
    const ol = el('ol', { class: 'crumbs' });
    parts.forEach((part, i) => {
      if (i) ol.append(el('li', { class: 'sep', 'aria-hidden': 'true' }, '›'));
      ol.append(el('li', null, part.id ? el('button', { type: 'button', 'data-select': part.id }, part.label) : part.label));
    });
    return ol;
  }

  function panelShell(...children) {
    return el('div', { class: 'panel', id: 'panel', tabindex: '-1' }, ...children);
  }

  function productPanel(p) {
    const e = enrichment[p.id] || {};
    const heroIcon = p.hero ? iconImg(p.icon, 'p-icon', 46) : null;
    const famIcon = iconImg(p.family.icons[0], 'p-icon', 46);
    const fallbackIcon = iconImg(p.layer.icon, 'p-icon', 46);
    const status = statusMeta[p.status];
    const siblings = p.family.products.filter((s) => s !== p);
    const retiring = p.status === 'retiring';
    return panelShell(
      crumbs([{ label: layerCrumb(p.layer), id: p.layer.id }, { label: p.family.name, id: p.family.id }]),
      el('div', { class: 'panel-head' }, heroIcon || famIcon || fallbackIcon, el('div', null, el('h2', { class: 'panel-title' }, p.name))),
      el('span', { class: 'status-pill', 'data-s': p.status }, el('span', { class: 'dot', 'data-s': p.status, 'aria-hidden': 'true' }), status.label),
      status.definition !== status.label ? el('p', { class: 'status-def' }, status.definition) : el('div', { class: 'pill-gap' }),
      e.summary ? el('p', { class: 'summary' }, e.summary) : el('p', { class: 'summary' }, 'A short description for this item is not available yet.'),
      highlightList(e.highlights),
      retiring ? el('div', { class: 'callout callout--warn' }, el('b', null, 'Retiring'), e.note || 'The chart marks this item as retiring and names a replacement in the catalog.') : e.note ? el('div', { class: 'callout' }, el('b', null, 'Good to know'), e.note) : null,
      learnBlock(p),
      locator(p.layer),
      siblings.length ? [el('h3', { class: 'sec-title' }, `More in ${p.family.name}`), el('ul', { class: 'siblings' }, siblings.map((s) => el('li', null, el('button', { type: 'button', class: 'sib', 'data-select': s.id }, el('span', { class: 'dot', 'data-s': s.status, 'aria-hidden': 'true' }), s.name))))] : null,
      el(
        'div',
        { class: 'panel-nav' },
        el('button', { type: 'button', 'data-nav': 'prev' }, icon('prev'), 'Previous'),
        el('button', { type: 'button', class: 'copy', 'data-action': 'copy-link' }, icon('copy'), el('span', null, 'Copy link')),
        el('button', { type: 'button', 'data-nav': 'next' }, 'Next', icon('next')),
      ),
    );
  }

  function familyPanel(fam) {
    const e = enrichment[fam.id] || {};
    const counts = tally(fam.products);
    return panelShell(
      crumbs([{ label: layerCrumb(fam.layer), id: fam.layer.id }]),
      el('div', { class: 'panel-head' }, iconImg(fam.icons[0], 'p-icon', 46) || iconImg(fam.layer.icon, 'p-icon', 46), el('div', null, el('h2', { class: 'panel-title' }, fam.name), el('p', { class: 'panel-sub' }, fam.subtitle || `Product family · ${fam.products.length} ${fam.products.length === 1 ? 'solution' : 'solutions'}`))),
      e.summary ? el('p', { class: 'summary' }, e.summary) : null,
      highlightList(e.highlights),
      e.note ? el('div', { class: 'callout' }, el('b', null, 'Good to know'), e.note) : null,
      learnBlock(fam),
      el('h3', { class: 'sec-title' }, 'Status mix'),
      statusBlock(counts, fam.products.length),
      el('h3', { class: 'sec-title' }, `In this family (${fam.products.length})`),
      el('ul', { class: 'members' }, fam.products.map((p) => el('li', null, el('button', { type: 'button', class: 'member', 'data-select': p.id }, el('span', { class: 'dot', 'data-s': p.status, 'aria-hidden': 'true' }), el('span', null, p.name))))),
      locator(fam.layer),
    );
  }

  function layerPanel(layer) {
    const counts = tally(layer.products);
    return panelShell(
      crumbs([{ label: `${zoneName(layer)}` }]),
      el('div', { class: 'panel-head' }, iconImg(layer.icon, 'p-icon', 46), el('div', null, el('p', { class: 'crumbs' }, layer.kicker), el('h2', { class: 'panel-title' }, layer.name), layer.tagline ? el('p', { class: 'panel-tagline' }, layer.tagline) : null)),
      el('p', { class: 'layer-desc' }, layer.description),
      learnBlock(layer),
      el('h3', { class: 'sec-title' }, `Status mix · ${layer.count} solutions`),
      statusBlock(counts, layer.products.length),
      el('h3', { class: 'sec-title' }, `Product families (${layer.families.length})`),
      el('ul', { class: 'members' }, layer.families.map((f) => el('li', null, el('button', { type: 'button', class: 'member', 'data-select': f.id }, iconImg(f.icons[0], null, 18), el('span', null, f.name), el('span', { class: 'm-count' }, String(f.products.length)))))),
      locator(layer),
    );
  }

  function guidePanel() {
    const m = catalog.meta;
    return panelShell(
      el('p', { class: 'crumbs' }, 'How to read this chart'),
      el('h2', { class: 'panel-title' }, 'Six layers, three trust rails'),
      el('p', { class: 'panel-sub' }, m.readSubtitle),
      el('p', { class: 'hint-card' }, 'Select any box to see what it is and open its Microsoft Learn documentation. Press ', el('kbd', null, '/'), ' to search and use the arrow keys to move between boxes.'),
      el('h3', { class: 'sec-title' }, 'Status markers (select to filter)'),
      el(
        'ul',
        { class: 'legend-list' },
        catalog.statuses.map((s) => el('li', null, el('button', { type: 'button', class: 'legend-item', 'data-status': s.id, 'aria-pressed': String(state.statuses.has(s.id)) }, el('span', { class: 'dot', 'data-s': s.id, 'aria-hidden': 'true' }), el('span', { class: 'l-text' }, s.label, el('small', null, s.definition)), el('span', { class: 'l-n' }, String(statusTotals[s.id] || 0))))),
      ),
      el('h3', { class: 'sec-title' }, 'Reading the chart'),
      el('ul', { class: 'tips' }, m.readingTips.map((t) => el('li', null, t))),
    );
  }

  function renderPanel(item, { resetScroll = true } = {}) {
    const hadFocus = inspector.contains(document.activeElement);
    let panel;
    if (!item) panel = guidePanel();
    else if (item.type === 'product') panel = productPanel(item);
    else if (item.type === 'family') panel = familyPanel(item);
    else panel = layerPanel(item);
    panelHost.replaceChildren(panel);
    if (resetScroll) inspector.scrollTop = 0;
    if (item && item.type === 'product') {
      const idx = item.order;
      const prevBtn = $('[data-nav="prev"]', panel);
      const nextBtn = $('[data-nav="next"]', panel);
      prevBtn.disabled = idx === 0;
      nextBtn.disabled = idx === total - 1;
    }
    if (pendingNav) {
      const target = $(`[data-nav="${pendingNav}"]`, panel);
      if (target && !target.disabled) target.focus({ preventScroll: true });
      pendingNav = null;
    } else if (hadFocus || (sheetMQ.matches && item)) {
      panel.focus({ preventScroll: true });
    }
  }

  function markCurrent(item) {
    $$('[aria-current="true"]', chartRoot).forEach((n) => n.removeAttribute('aria-current'));
    if (item && item.node) item.node.setAttribute('aria-current', 'true');
  }

  function openSheet() {
    if (!sheetMQ.matches) return;
    inspector.classList.add('is-open');
    document.documentElement.classList.add('has-sheet');
  }

  function closeSheet() {
    inspector.classList.remove('is-open');
    document.documentElement.classList.remove('has-sheet');
  }

  function updateHash(id) {
    const url = id ? `#${id}` : `${window.location.pathname}${window.location.search}`;
    try {
      window.history.replaceState(null, '', url);
    } catch {
      /* file:// previews in some browsers disallow replaceState; the hash is a convenience only */
    }
  }

  function revealNode(node) {
    if (!node) return;
    node.scrollIntoView({ block: sheetMQ.matches ? 'nearest' : 'center', inline: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  function select(id, { reveal = false } = {}) {
    const item = getItem(id);
    if (!item) return;
    if (!selectedId && document.activeElement && document.activeElement !== document.body) returnFocus = document.activeElement;
    selectedId = id;
    markCurrent(item);
    openSheet(); // before rendering: a hidden sheet cannot take focus
    renderPanel(item);
    if (reveal) revealNode(item.node);
    updateHash(id);
    if (item.type === 'product') announce(`${item.name}. ${statusMeta[item.status].label}. Details are shown in the panel.`, 80);
    else announce(`${item.name}. Details are shown in the panel.`, 80);
  }

  function clearSelection({ restoreFocus = true } = {}) {
    if (!selectedId && !inspector.classList.contains('is-open')) return;
    selectedId = null;
    markCurrent(null);
    renderPanel(null);
    closeSheet();
    updateHash(null);
    if (restoreFocus && returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function showGuide() {
    selectedId = null;
    markCurrent(null);
    renderPanel(null);
    openSheet();
    updateHash(null);
    if (sheetMQ.matches) $('#panel').focus({ preventScroll: true });
  }

  function step(delta) {
    const cur = productById.get(selectedId);
    if (!cur) return;
    const next = readingOrder[cur.order + delta];
    if (!next) return;
    pendingNav = delta > 0 ? 'next' : 'prev';
    select(next, { reveal: true });
  }

  async function copyLink(btn) {
    const url = window.location.href;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      const ta = el('textarea', { readonly: true, 'aria-hidden': 'true', class: 'offscreen' });
      ta.value = url;
      document.body.append(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
    }
    const label = ok ? 'Link copied' : 'Copy not available';
    btn.classList.toggle('done', ok);
    btn.replaceChildren(icon(ok ? 'check' : 'copy'), el('span', null, label));
    window.setTimeout(() => {
      btn.classList.remove('done');
      btn.replaceChildren(icon('copy'), el('span', null, 'Copy link'));
    }, 1800);
  }

  /* ---------------------------------------------------------------- events */

  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const card = target.closest('.card');
    if (card) {
      select(card.dataset.id);
      return;
    }
    const selector = target.closest('[data-select]');
    if (selector) {
      const id = selector.dataset.select;
      const fromChart = chartRoot.contains(selector);
      select(id, { reveal: !fromChart });
      return;
    }
    const chip = target.closest('[data-status]');
    if (chip) {
      toggleStatus(chip.dataset.status);
      return;
    }
    const nav = target.closest('[data-nav]');
    if (nav) {
      step(nav.dataset.nav === 'next' ? 1 : -1);
      return;
    }
    const action = target.closest('[data-action]');
    if (action) {
      if (action.dataset.action === 'reset') resetFilters();
      else if (action.dataset.action === 'copy-link') copyLink(action);
      else if (action.dataset.action === 'guide') showGuide();
      else if (action.dataset.action === 'close-sheet') clearSelection();
      return;
    }
    const jump = target.closest('[data-jump]');
    if (jump) {
      e.preventDefault();
      const layer = layerById.get(jump.dataset.jump);
      revealNode(layer.node);
      layer.node.classList.remove('is-flash');
      void layer.node.offsetWidth;
      layer.node.classList.add('is-flash');
      window.setTimeout(() => layer.node.classList.remove('is-flash'), 1000);
      return;
    }
    if (target.closest('[data-theme-toggle]')) toggleTheme();
  });

  let searchTimer = 0;
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    searchWrap.classList.toggle('has-value', state.query.length > 0);
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(applyFilters, 90);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      window.clearTimeout(searchTimer);
      applyFilters();
      const first = readingOrder.map((id) => productById.get(id)).find((p) => !p.node.parentElement.hidden && !p.node.classList.contains('is-dim'));
      if (first) select(first.id, { reveal: true });
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (state.query) {
        searchInput.value = '';
        state.query = '';
        applyFilters();
      } else {
        searchInput.blur();
      }
    }
  });
  $('#search-clear').addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    applyFilters();
    searchInput.focus();
  });
  onlyToggle.addEventListener('change', () => {
    state.only = onlyToggle.checked;
    applyFilters();
  });
  $('#filters-toggle').addEventListener('click', (e) => {
    const open = $('#toolbar').classList.toggle('is-open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const typing = t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (e.key === '/' && !typing) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    } else if (e.key === 'Escape' && !typing) {
      if (selectedId || inspector.classList.contains('is-open')) clearSelection();
    }
  });

  function visibleCards() {
    return $$('.card', chartRoot).filter((c) => !c.closest('[hidden]'));
  }

  function verticalNeighbor(from, cards, dir) {
    const a = from.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    let best = null;
    let bestScore = Infinity;
    cards.forEach((c) => {
      if (c === from) return;
      const b = c.getBoundingClientRect();
      const dy = (b.top + b.height / 2 - ay) * dir;
      if (dy <= 8) return;
      const score = dy + Math.abs(b.left + b.width / 2 - ax) * 2.2;
      if (score < bestScore) {
        best = c;
        bestScore = score;
      }
    });
    return best;
  }

  chartRoot.addEventListener('keydown', (e) => {
    const card = e.target instanceof Element ? e.target.closest('.card') : null;
    if (!card || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const cards = visibleCards();
    const idx = cards.indexOf(card);
    let next = null;
    if (e.key === 'ArrowRight') next = cards[idx + 1];
    else if (e.key === 'ArrowLeft') next = cards[idx - 1];
    else if (e.key === 'ArrowDown') next = verticalNeighbor(card, cards, 1);
    else if (e.key === 'ArrowUp') next = verticalNeighbor(card, cards, -1);
    if (next) {
      e.preventDefault();
      next.focus();
    }
  });

  /* ------------------------------------------------------------ scrollspy */

  let spy = null;
  let toolbarHeight = 0;

  /** Classic scrollspy: the layer crossing a thin band at the vertical center of the viewport is current. */
  function setupSpy() {
    if (spy) spy.disconnect();
    if (!('IntersectionObserver' in window)) return;
    spy = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((en) => en.isIntersecting).map((en) => en.target.id);
        if (!hit.length) return; // between layers: keep the previous one
        $$('[data-jump]', jumpHost).forEach((a) => {
          if (hit.includes(a.dataset.jump)) a.setAttribute('aria-current', 'location');
          else a.removeAttribute('aria-current');
        });
      },
      { rootMargin: '-49% 0px -49% 0px', threshold: 0 },
    );
    catalog.layers.forEach((l) => spy.observe(l.node));
  }

  /** Returns true when the height changed. Pass a measured value to avoid reading layout. */
  function syncToolbarHeight(measured) {
    const h = Math.round(measured !== undefined ? measured : $('#toolbar').getBoundingClientRect().height);
    if (h === toolbarHeight) return false;
    toolbarHeight = h;
    document.documentElement.style.setProperty('--toolbar-h', `${h}px`);
    return true;
  }

  /* ----------------------------------------------------------------- theme */

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    const themeColor = document.getElementById('theme-color');
    if (themeColor) themeColor.setAttribute('content', next === 'dark' ? '#0e0f16' : '#eef0f7');
    $('[data-theme-toggle]').setAttribute('aria-pressed', String(next === 'dark'));
    try {
      window.localStorage.setItem('cap-theme', next);
    } catch {
      /* storage can be unavailable for file:// pages; the choice just won't persist */
    }
  }

  /* ------------------------------------------------------------------ boot */

  function applyHash() {
    let id = '';
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return;
    }
    if (!id) {
      if (selectedId) clearSelection({ restoreFocus: false }); // the address bar no longer names a selection
      return;
    }
    if (getItem(id)) select(id, { reveal: true });
  }

  function init() {
    // Static chrome first: the toolbar is measured while the page is still small, so no full-page layout is forced.
    buildToolbar();
    $('#total-count').textContent = String(total);
    $('#as-of').textContent = catalog.meta.asOf;
    $('#foot-source').textContent = catalog.meta.source;
    $('#foot-note').textContent = catalog.meta.sourceNote;
    $('#foot-checked').textContent = enrichmentDoc.generated ? `Descriptions summarize Microsoft Learn pages checked on ${enrichmentDoc.generated}.` : 'Descriptions summarize Microsoft Learn pages.';
    $('[data-theme-toggle]').setAttribute('aria-pressed', String(document.documentElement.getAttribute('data-theme') === 'dark'));
    syncToolbarHeight();
    buildChart();
    applyFilters({ announceChange: false });
    renderPanel(null, { resetScroll: false });
    setupSpy();
    if (typeof ResizeObserver !== 'undefined') {
      let raf = 0;
      new ResizeObserver((entries) => {
        const box = entries[0].borderBoxSize && entries[0].borderBoxSize[0];
        const measured = box ? box.blockSize : undefined;
        window.cancelAnimationFrame(raf);
        raf = window.requestAnimationFrame(() => syncToolbarHeight(measured));
      }).observe($('#toolbar'));
    }
    sheetMQ.addEventListener('change', () => {
      closeSheet();
      if (!sheetMQ.matches && selectedId) renderPanel(getItem(selectedId));
    });
    window.addEventListener('hashchange', applyHash);
    applyHash();
  }

  init();
})();
