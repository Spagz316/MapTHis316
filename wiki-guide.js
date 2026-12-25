// MapTHis316 add-on: the Wikipedia Section (Build 141, MJ's Build 11 from plan Build A-2).
// MJ (Dec 20): travel guides from Wikivoyage plus the Wikipedia article when you tap a place, like OsmAnd, no Google.
// - Tapping a Wikipedia dot opens a readable article card: the summary first (Wikipedia's free REST summary), then Read
//   More loads the article's sections as plain text. For a town or city that has a Wikivoyage guide, a Travel Guide tab
//   sits beside the Article tab (the same free services on en.wikivoyage.org).
// - A place whose OpenStreetMap data carries a wikipedia or wikidata tag (Nearby results), or a town or city picked in
//   search, gets a Wikipedia button on its card that opens the same article card.
// - What you opened is kept for the visit (memory, plus this tab's session storage), so it reads again with no signal.
// - Settings live in one Wikipedia section in the search pull-up, A to Z: Article Pictures, Travel Guides and Wikipedia
//   Nearby (menu-groups.js puts them there).
// Fetched words only ever go in as text (textContent, tags stripped), never as page code. Pictures are https only, from
// Wikimedia's own picture server. Links are built here from fixed https addresses and open in a new tab with noopener.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const $ = id => document.getElementById(id);
  const HDR = { 'Api-User-Agent': 'MapTHis316/1.0 (personal web map)' };
  const WP = 'https://en.wikipedia.org', WV = 'https://en.wikivoyage.org', WD = 'https://www.wikidata.org';
  const MOBILE = { [WP]: 'https://en.m.wikipedia.org', [WV]: 'https://en.m.wikivoyage.org' };
  const K = { guide: 'myMapWikiGuide', pics: 'myMapWikiPics' };
  const st = { guide: store.get(K.guide) !== '0', pics: store.get(K.pics) !== '0' };

  // ---------- plain text only ----------
  const plain = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/\s+\n/g, '\n').trim();
  const encT = t => encodeURIComponent(String(t).replace(/ /g, '_'));
  const okThumb = u => typeof u === 'string' && /^https:\/\/upload\.wikimedia\.org\/[^\s"'<>]+$/.test(u) ? u : '';
  const siteOf = lang => lang === 'en' || !lang ? WP : /^[a-z]{2,3}(-[a-z]{2,8})?$/.test(lang) ? `https://${lang}.wikipedia.org` : '';
  const mobileOf = site => MOBILE[site] || site.replace('.wikipedia.org', '.m.wikipedia.org');
  const nameOf = site => site === WV ? 'Wikivoyage' : 'Wikipedia';

  // ---------- kept for the visit ----------
  const CK = 'myMapWikiCache', MAXN = 30, MAXTXT = 60000;
  const cache = new Map();
  try { const o = JSON.parse(sessionStorage.getItem(CK) || '[]'); if (Array.isArray(o)) o.forEach(([k, v]) => { if (typeof k === 'string' && v && typeof v === 'object') cache.set(k, v); }); } catch { }
  let saveT = null;
  function keep(k, patch) {
    const v = Object.assign(cache.get(k) || {}, patch); cache.delete(k); cache.set(k, v);
    while (cache.size > MAXN) cache.delete(cache.keys().next().value);
    clearTimeout(saveT); saveT = setTimeout(() => { try { sessionStorage.setItem(CK, JSON.stringify([...cache])); } catch { /* full: memory still has it */ } }, 300);
    return v;
  }
  const json = async u => { const r = await fetch(u, { headers: HDR }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); };

  async function summary(site, title) {
    const k = site + '|' + title, c = cache.get(k);
    if (c && c.sum) return c.sum;
    const s = await json(`${site}/api/rest_v1/page/summary/${encT(title)}`);
    const co = s.coordinates && isFinite(s.coordinates.lat) && isFinite(s.coordinates.lon) ? [+s.coordinates.lat, +s.coordinates.lon] : null;
    const sum = { title: plain(s.title || title).slice(0, 200), desc: plain(s.description).slice(0, 200), text: plain(s.extract).slice(0, 4000), thumb: okThumb(s.thumbnail && s.thumbnail.source),
      qid: /^Q\d+$/.test(s.wikibase_item || '') ? s.wikibase_item : '', type: String(s.type || ''), co };
    keep(k, { sum }); if (sum.title !== title) keep(site + '|' + sum.title, { sum });
    return sum;
  }
  // the whole article as plain text (TextExtracts), cut into its sections; reference lists are left out
  const SKIP = /^(references|external links|see also|notes|further reading|sources|bibliography|citations|footnotes|gallery)$/i;
  async function sections(site, title) {
    const k = site + '|' + title, c = cache.get(k);
    if (c && c.secs) return c.secs;
    const j = await json(`${site}/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&formatversion=2&origin=*&titles=${encT(title)}`);
    const pg = j && j.query && Array.isArray(j.query.pages) ? j.query.pages[0] : j && j.query && j.query.pages ? Object.values(j.query.pages)[0] : null;
    const raw = plain(pg && pg.extract).slice(0, MAXTXT);
    const secs = []; let cur = { h: '', lvl: 2, text: [] };
    raw.split('\n').forEach(line => {
      const m = /^(={2,6})\s*(.*?)\s*\1\s*$/.exec(line.trim());
      if (m) { secs.push(cur); cur = { h: m[2].slice(0, 120), lvl: m[1].length, text: [] }; return; }
      if (line.trim()) cur.text.push(line.trim());
    });
    secs.push(cur);
    const out = []; let skipLvl = 0;
    secs.forEach(s => { if (skipLvl && s.lvl > skipLvl) return; skipLvl = SKIP.test(s.h) ? s.lvl : 0; if (!skipLvl && (s.text.length || (s.h && s.lvl === 2))) out.push({ h: s.h, lvl: s.lvl, text: s.text }); });
    const clean = out.filter((s, i) => s.text.length || (out[i + 1] && out[i + 1].lvl > s.lvl));
    keep(k, { secs: clean });
    return clean;
  }
  async function sitelinks(qid) {
    if (!/^Q\d+$/.test(qid || '')) return {};
    const k = 'wd|' + qid, c = cache.get(k);
    if (c && c.links) return c.links;
    const j = await json(`${WD}/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=enwiki|enwikivoyage&format=json&origin=*`);
    const sl = (j && j.entities && j.entities[qid] && j.entities[qid].sitelinks) || {};
    const links = { wp: sl.enwiki && sl.enwiki.title ? plain(sl.enwiki.title) : '', wv: sl.enwikivoyage && sl.enwikivoyage.title ? plain(sl.enwikivoyage.title) : '' };
    keep(k, { links });
    return links;
  }
  const TOWNISH = /\b(city|town|village|borough|hamlet|municipality|township|census-designated place|county seat|neighbou?rhood|capital|national park|state park|island)\b/i;
  const far = (a, b) => a && b ? map.distance(a, b) : 0;

  // ---------- the card ----------
  // a pane: summary first, then Read More loads the sections, all as text
  function pane(kind) {
    const p = document.createElement('div'); p.className = 'wk-pane'; p.dataset.p = kind; p.setAttribute('role', 'tabpanel');
    p.innerHTML = '<p class="wk-d" hidden></p><p class="i wk-x">Loading the summary\u2026</p><button type="button" class="wk-more" hidden>Read More</button><div class="wk-secs" hidden></div><p class="w wk-src"><a target="_blank" rel="noopener noreferrer"></a></p><p class="n wk-lic"></p>';
    return p;
  }
  function fillPane(p, site, title, onGrow) {
    const x = p.querySelector('.wk-x'), d = p.querySelector('.wk-d'), more = p.querySelector('.wk-more'), secs = p.querySelector('.wk-secs'), a = p.querySelector('.wk-src a');
    a.href = `${mobileOf(site)}/wiki/${encT(title)}`; a.textContent = `Read on ${nameOf(site)}`;
    p.querySelector('.wk-lic').textContent = `From ${nameOf(site)}, CC BY-SA 4.0.`;
    p.dataset.site = site; p.dataset.title = title;
    return summary(site, title).then(s => {
      if (s.desc) { d.textContent = s.desc; d.hidden = false; }
      x.textContent = s.text || 'No summary.';
      const im = p.querySelector('img.wthumb'); if (im) im.remove();
      if (s.thumb && st.pics) { const img = new Image(); img.src = s.thumb; img.alt = ''; img.className = 'wthumb'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; img.onerror = () => img.remove(); p.insertBefore(img, d); }
      more.hidden = false;
      more.onclick = e => { e.stopPropagation(); readMore(p, site, s.title || title, onGrow); };
      if (onGrow) onGrow();
      return s;
    }).catch(() => { x.textContent = navigator.onLine === false ? 'You\u2019re offline. Articles you open with signal can be read again here.' : 'The summary couldn\u2019t load just now.'; if (onGrow) onGrow(); return null; });
  }
  function readMore(p, site, title, onGrow) {
    const more = p.querySelector('.wk-more'), box = p.querySelector('.wk-secs');
    more.disabled = true; more.textContent = 'Loading the Article\u2026';
    sections(site, title).then(list => {
      box.textContent = '';
      list.forEach(s => {
        if (s.h) { const h = document.createElement(s.lvl > 2 ? 'h5' : 'h4'); h.textContent = s.h; box.appendChild(h); }
        s.text.forEach(t => { const para = document.createElement('p'); para.textContent = t; box.appendChild(para); });
      });
      if (!list.length) { const para = document.createElement('p'); para.textContent = 'This article has no more to read here.'; box.appendChild(para); }
      box.hidden = false; more.hidden = true;
      if (onGrow) onGrow();
    }).catch(() => {
      more.disabled = false; more.textContent = 'Read More';
      toast('The full article couldn\u2019t load just now. Articles you open with signal can be read again offline.', 3600);
    });
  }
  // opts: { title, site, qid, town, name, sub, ll }; resolves the article (and a Wikivoyage guide), then fills the card
  function card(opts, onGrow) {
    const el = document.createElement('div'); el.className = 'wk-card';
    el.innerHTML = '<b class="wk-t"></b><div class="wk-tabs" role="tablist" aria-label="Wikipedia" hidden><button type="button" role="tab" data-t="art" aria-selected="true">Article</button><button type="button" role="tab" data-t="voy" aria-selected="false">Travel Guide</button></div>';
    el.querySelector('.wk-t').textContent = opts.title || opts.name || 'Wikipedia';
    const art = pane('art'), voy = pane('voy'); voy.hidden = true; el.append(art, voy);
    const tabs = el.querySelector('.wk-tabs');
    let voyTitle = '', voyFilled = false;
    tabs.addEventListener('click', e => {
      const b = e.target.closest('[data-t]'); if (!b) return; e.stopPropagation();
      const t = b.dataset.t; tabs.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
      art.hidden = t !== 'art'; voy.hidden = t !== 'voy';
      if (t === 'voy' && !voyFilled && voyTitle) { voyFilled = true; fillPane(voy, WV, voyTitle, onGrow); }
      if (onGrow) onGrow();
    });
    (async () => {
      let site = opts.site || WP, title = opts.title || '', links = null;
      if (!title && opts.qid) { try { links = await sitelinks(opts.qid); title = links.wp || ''; site = WP; } catch { } }
      if (!title && opts.town && opts.name) title = await findTown(opts);
      if (!title) { art.querySelector('.wk-x').textContent = 'No Wikipedia article was found for this place.'; art.querySelector('.wk-src').hidden = true; art.querySelector('.wk-lic').hidden = true; if (onGrow) onGrow(); return; }
      const s = await fillPane(art, site, title, onGrow);
      if (s && s.title) el.querySelector('.wk-t').textContent = s.title;
      if (!st.guide || !s) return;
      const qid = opts.qid || s.qid;
      if (!qid || !(opts.town || TOWNISH.test(s.desc || ''))) return;
      try { links = links || await sitelinks(qid); } catch { return; }
      if (links && links.wv) { voyTitle = links.wv; tabs.hidden = false; if (onGrow) onGrow(); }
    })();
    return el;
  }
  // a town picked in search: "Name, State" first, then the name alone; it must be a real article near the spot
  async function findTown(o) {
    const seg = String(o.sub || '').split(',').map(x => x.trim()).filter(Boolean)[0] || '';
    const tries = [...new Set([seg && seg !== o.name ? `${o.name}, ${seg}` : '', o.name].filter(Boolean))];
    for (const t of tries) {
      try { const s = await summary(WP, t); if (s.type === 'disambiguation') continue; if (o.ll && s.co && far(o.ll, s.co) > 40000) continue; return s.title || t; } catch { }
    }
    return '';
  }

  // ---------- a Wikipedia dot's card (index.html calls this for each dot) ----------
  function popup(title, ll) {
    const d = document.createElement('div'); d.className = 'pop wikipop';
    let pop = null;
    const grow = () => { if (!pop && d.closest) { const w = d.closest('.leaflet-popup'); if (w) map.eachLayer(l => { if (l instanceof L.Popup && l.getElement && l.getElement() === w) pop = l; }); } if (pop && app.fitCard) requestAnimationFrame(() => app.fitCard(pop)); };
    d.appendChild(card({ title, site: WP }, grow));
    if (ll && app.coordRow) d.appendChild(app.coordRow(L.latLng(ll)));
    return d;
  }

  // ---------- the sheet, for places with a wikipedia or wikidata tag and towns from search ----------
  const sheet = document.createElement('div'); sheet.id = 'wikiSheet'; sheet.className = 'mt-trim'; sheet.hidden = true;
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Wikipedia Article');
  sheet.innerHTML = '<div class="dh"><b>Wikipedia</b><button type="button" class="x" id="wikiSheetX" aria-label="Close the article">&times;</button></div><div class="wk-body"></div>';
  document.body.appendChild(sheet);
  L.DomEvent.disableClickPropagation(sheet); L.DomEvent.disableScrollPropagation(sheet);
  $('wikiSheetX').addEventListener('click', () => { sheet.hidden = true; });
  function open(opts) {
    if (!opts || !(opts.title || opts.qid || (opts.town && opts.name))) return;
    map.closePopup();
    const b = sheet.querySelector('.wk-body'); b.textContent = '';
    b.appendChild(card(opts)); sheet.hidden = false; sheet.scrollTop = 0;
  }
  // what a place's OpenStreetMap tags say: wikipedia=en:Title (or another language), wikidata=Q123
  function fromTags(wp, wd) {
    const o = {};
    if (/^Q\d+$/.test(String(wd || '').trim())) o.qid = String(wd).trim();
    const m = /^([a-z]{2,3}(?:-[a-z]{2,8})?):(.+)$/.exec(String(wp || '').trim());
    if (m) { if (m[1] === 'en') { o.title = m[2].trim().slice(0, 200); o.site = WP; } else if (!o.qid) { const s = siteOf(m[1]); if (s) { o.title = m[2].trim().slice(0, 200); o.site = s; } } }
    return o.title || o.qid ? o : null;
  }
  const TOWN_VALS = /^(city|town|village|hamlet|suburb|borough|municipality|locality)$/;
  // the card of a search result or a Nearby place (index.html's tempPin) gets a Wikipedia button when there's something to read
  map.on('popupopen', e => {
    const mk = app.tempMarker, src = e.popup && e.popup._source;
    if (!mk || src !== mk || !mk._mt) return;
    const mt = mk._mt, el = e.popup.getContent();
    let o = mt.wiki ? fromTags(mt.wiki.wp, mt.wiki.wd) : null;
    if (!o && mt.place && mt.place.key === 'place' && TOWN_VALS.test(mt.place.val || '')) o = { town: true, name: mt.name, sub: mt.sub, ll: mk.getLatLng() };
    if (o && mt.place && mt.place.key === 'place') o.town = true;
    if (!o || !el || !el.querySelector) return;
    const acts = el.querySelector('.acts'); if (!acts || acts.querySelector('[data-a="wiki"]')) return;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.a = 'wiki'; b.textContent = 'Wikipedia';
    b.setAttribute('aria-label', 'Read about this place on Wikipedia');
    b.onclick = ev => { ev.stopPropagation(); open(Object.assign({ name: mt.name, sub: mt.sub, ll: mk.getLatLng() }, o)); };
    const del = acts.querySelector('[data-a="del"]'); acts.insertBefore(b, del || null);
  });

  // ---------- the settings: Article Pictures and Travel Guides (Wikipedia Nearby is index.html's own switch) ----------
  const menu = document.querySelector('.layers .lmenu');
  function sw(id, label, key, icon, note) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id; b.setAttribute('aria-pressed', String(st[key]));
    b.innerHTML = `<span class="aa" aria-hidden="true">${icon}</span><span></span><small class="mh"></small>`;
    b.querySelector('span:not(.aa)').textContent = label; b.querySelector('.mh').textContent = note;
    b.addEventListener('click', e => {
      e.stopPropagation(); st[key] = !st[key]; store.set(K[key], st[key] ? '1' : '0'); b.setAttribute('aria-pressed', String(st[key]));
      toast(`${label} ${st[key] ? 'on' : 'off'}`, 1800);
    });
    if (menu) menu.appendChild(b);
    return b;
  }
  sw('wikiPicsBtn', 'Article Pictures', 'pics', '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="#1a73e8"/><path d="m5 17 4.5-5 3 3.2 2.5-2.7L19 17Z" fill="#fff"/><circle cx="15.5" cy="9" r="1.7" fill="#fdd835"/></svg>',
    'Shows the article\u2019s small picture on Wikipedia cards. Off saves data.');
  sw('wikiGuideBtn', 'Travel Guides', 'guide', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 3.5h11a3 3 0 0 1 3 3V20a.5.5 0 0 1-.8.4L15 18H5Z" fill="#00897b"/><path d="M8 8h7M8 11h7M8 14h4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>',
    'Adds a Travel Guide tab from Wikivoyage on towns and cities: things to see, eat and do.');

  const css = document.createElement('style');
  css.textContent = `
  .wk-card .wk-t { display:block; font-size:16px; margin-bottom:4px; overflow-wrap:anywhere; }
  .wk-card .wk-tabs { display:flex; gap:6px; margin:4px 0 6px; }
  .wk-card .wk-tabs[hidden] { display:none; }
  .wk-card .wk-tabs button { flex:1; min-height:34px; border:1px solid var(--line, #dadce0); border-radius:17px; background:#fff; color:var(--ink, #202124); font-size:14px; font-weight:600; outline:2px solid #1a73e8; outline-offset:-2px; }
  .wk-card .wk-tabs button[aria-selected="true"] { background:#e8f0fe; color:#0b57d0; }
  .wk-card .wk-pane[hidden] { display:none; }
  .wk-card .wk-d { margin:0 0 4px; font-size:13px; color:var(--muted, #5f6368); }
  .wk-card .wthumb { display:block; max-width:100%; max-height:140px; border-radius:8px; margin:4px 0; object-fit:cover; }
  .wk-card .wk-x { margin:4px 0; line-height:1.4; white-space:pre-line; }
  .wk-card .wk-more { min-height:34px; padding:0 14px; margin:4px 0; border:2px solid #1a73e8; border-radius:17px; background:none; color:#1a73e8; font-weight:600; font-size:14px; }
  .wk-card .wk-more[hidden] { display:none; }
  .wk-card .wk-secs h4 { margin:10px 0 2px; font-size:15px; } .wk-card .wk-secs h5 { margin:8px 0 2px; font-size:14px; color:var(--muted, #5f6368); }
  .wk-card .wk-secs p { margin:3px 0; line-height:1.4; }
  .wk-card .wk-src[hidden], .wk-card .wk-lic[hidden] { display:none; }
  .wk-card .wk-lic { font-size:11px; color:var(--muted, #5f6368); margin:4px 0 0; }
  body.dark .wk-card .wk-tabs button { background:#303134; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark .wk-card .wk-tabs button[aria-selected="true"] { background:#1f3a5f; color:#8ab4f8; }
  body.dark .wk-card .wk-more { border-color:#8ab4f8; color:#8ab4f8; }
  #wikiSheet { position:fixed; z-index:1200; left:8px; right:8px; bottom:calc(8px + env(safe-area-inset-bottom)); max-width:520px; margin:0 auto; max-height:72vh; overflow:auto;
    background:var(--bg, #fff); color:var(--ink, #202124); border-radius:16px; box-shadow:var(--shadow, 0 2px 10px rgba(0,0,0,.3)); padding:8px 14px 12px; }
  #wikiSheet[hidden] { display:none; }
  #wikiSheet .dh { display:flex; align-items:center; gap:8px; } #wikiSheet .dh b { flex:1; font-size:13px; color:var(--muted, #5f6368); }
  #wikiSheet .x { width:36px; height:36px; border:0; border-radius:50%; background:none; font-size:22px; color:var(--muted, #5f6368); }
  .pop .acts button[data-a="wiki"] { --pa-c:#202124; --pa-m:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22M2.5%206h5M16.5%206h5M4%206l4.5%2012L12%209l3.5%209L20%206%22%20stroke%3D%22black%22%20stroke-width%3D%222.4%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22/%3E%3C/svg%3E"); }
  body.dark .pop .acts button[data-a="wiki"] { --pa-c:#e8eaed; }`;
  document.head.appendChild(css);

  app.wikiCard = { popup, open, card, fromTags, summary, sections, sitelinks, cache, get guide() { return st.guide; }, get pics() { return st.pics; } };
})();
