// MapTHis316 add-on: the Places Hub (Build 141, MJ's Build 11 from plan Build A-2).
// One row in More › Places (Places Hub) opens a window with five tabs, in this order: Categories, Favorites, Tracks,
// Media and OSM Edits. It keeps nothing of its own: each tab reads the lists the app already has.
// - Categories: your own categories (categories.js / pin-groups.js), A to Z with No Group last, and how many places each
//   holds on this map. Tap one to see its places; tap a place to go to it. Manage Categories opens My Categories.
// - Favorites: Home, Work and the two favorites from History (route-places.js). One tap for directions, or to set one.
// - Tracks: your recordings (Activities), the breadcrumb trail, Trip Stats (the Trip Odometer's last trips) and the
//   Trip Log, each opening its own window.
// - Media: notes you wrote on your places. The app doesn't attach photos to places yet, so it says what will show there.
// - OSM Edits: says what will show once OpenStreetMap Notes is built.
// Names and notes are your own words: they only ever go in as text (textContent).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const $ = id => document.getElementById(id);
  const U = window.MT_UNITS;
  const TABS = [['cats', 'Categories'], ['favs', 'Favorites'], ['tracks', 'Tracks'], ['media', 'Media'], ['osm', 'OSM Edits']];
  const TKEY = 'myMapPlacesTab';
  let tab = TABS.some(t => t[0] === store.get(TKEY)) ? store.get(TKEY) : 'cats', openCat = null;

  // ---------- the row in More › Places ----------
  const row = document.createElement('button'); row.type = 'button'; row.id = 'placesHubBtn';
  row.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.6 6.5 11 6.5 11s6.5-6.4 6.5-11A6.5 6.5 0 0 0 12 2.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8h6M9 11h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Places Hub<small class="mh">Categories, favorites, tracks, notes and map edits in one window</small>';
  const menu = $('menu'); if (menu) menu.appendChild(row);

  // ---------- the window ----------
  const hub = document.createElement('div'); hub.id = 'placesHub'; hub.className = 'mt-trim'; hub.hidden = true;
  hub.setAttribute('role', 'dialog'); hub.setAttribute('aria-label', 'Places Hub');
  hub.innerHTML = `<div class="dh"><b>Places Hub</b><button type="button" class="x" id="phClose" aria-label="Close the Places Hub">&times;</button></div>
    <div class="ph-tabs" role="tablist" aria-label="Places Hub">${TABS.map(([k, n]) => `<button type="button" role="tab" id="phTab-${k}" data-tab="${k}" aria-controls="phBody">${n}</button>`).join('')}</div>
    <div id="phBody" role="tabpanel"></div>`;
  (document.querySelector('.map-wrap') || ($('map') && $('map').parentNode) || document.body).appendChild(hub);
  L.DomEvent.disableClickPropagation(hub); L.DomEvent.disableScrollPropagation(hub);
  const body = $('phBody');

  // small DOM helpers: text only
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sec = t => body.appendChild(mk('p', 'ph-sec', t));
  const note = t => body.appendChild(mk('small', 'mh ph-note', t));
  const empty = (t, sub) => { const d = mk('div', 'ph-empty'); d.appendChild(mk('b', null, t)); if (sub) d.appendChild(mk('p', null, sub)); body.appendChild(d); return d; };
  function item(icon, title, sub, onTap, extra) {
    const b = mk('button', 'ph-row'); b.type = 'button';
    const ic = mk('span', 'aa'); ic.setAttribute('aria-hidden', 'true'); if (icon) ic.innerHTML = icon;   // icons are the app's own fixed pictures
    const t = mk('span', 'nm'); t.appendChild(mk('b', null, title)); if (sub) t.appendChild(mk('small', null, sub));
    b.append(ic, t); if (extra != null) b.appendChild(mk('span', 'kind', extra));
    b.addEventListener('click', e => { e.stopPropagation(); onTap(b); });
    return b;
  }
  const list = () => { const ul = mk('div', 'ph-list'); body.appendChild(ul); return ul; };
  const action = (label, fn, cls) => { const b = mk('button', 'ph-act' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  const D = m => U && U.dist ? U.dist(m) : `${(m / 1609.344).toFixed(1)} mi`;
  const day = t => t ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const PIN = c => `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.6 6.5 11 6.5 11s6.5-6.4 6.5-11A6.5 6.5 0 0 0 12 2.5Z" fill="${/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#1a73e8'}"/><circle cx="12" cy="9" r="2.3" fill="#fff"/></svg>`;
  const LINE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#00897b" stroke-width="2.4" stroke-linecap="round"><path d="M4 19c3-1 3-5 6-6s4-4 3-7" stroke-dasharray="2.5 3"/><circle cx="17.5" cy="5" r="2.2" fill="#00897b"/></svg>';
  const props = l => (l.feature && l.feature.properties) || {};
  const places = () => app.drawn ? app.drawn.getLayers() : [];
  function go(l) { close(); if (app.focusLayer) app.focusLayer(l); else if (l.getLatLng) { map.setView(l.getLatLng(), Math.max(map.getZoom(), 16)); l.openPopup(); } }

  // ---------- Categories ----------
  function paintCats() {
    const pg = app.pinGroups, I = app.icons;
    note('Your own categories, A to Z, with how many places each holds on this map. Tap one to see its places.');
    if (!pg) { empty('Categories aren\u2019t available on this map.'); return; }
    const NONE = pg.NONE || '';
    const by = new Map();   // routes and recordings aren't counted: they have their own places (My Places, Tracks)
    places().forEach(l => { const p = props(l); if (p.route || p.activity || (/^Track /.test(p.name || '') && l.getLatLngs)) return; const g = p.group || NONE; if (!by.has(g)) by.set(g, []); by.get(g).push(l); });
    const cats = [...pg.cfg.groups].sort(pg.byName || ((a, b) => a.name.localeCompare(b.name)));
    const ul = list();
    const add = (id, name) => {
      const ls = (by.get(id) || []).slice().sort((a, b) => String(props(a).name || '').localeCompare(String(props(b).name || '')));
      const ic = id !== NONE && I && pg.iconOf ? I.svg(pg.iconOf(id), 20) : PIN('#5f6368');
      const b = item(ic, name, null, () => { openCat = openCat === id ? null : id; paint(); }, String(ls.length));
      b.setAttribute('aria-expanded', String(openCat === id)); b.dataset.cat = id; ul.appendChild(b);
      if (openCat === id) {
        if (!ls.length) ul.appendChild(mk('p', 'ph-in ph-none', 'No places in this category on this map yet.'));
        ls.slice(0, 80).forEach(l => { const r = item(PIN(props(l).color), props(l).name || 'Place', props(l).desc ? String(props(l).desc).slice(0, 80) : null, () => go(l)); r.classList.add('ph-in'); ul.appendChild(r); });
      }
    };
    cats.forEach(g => add(g.id, g.name));
    add(NONE, 'No Group');
    if (app.categories && app.categories.manager) body.appendChild(action('Manage Categories', () => app.categories.manager()));
    note('Manage Categories makes, renames or deletes them. Deleting one keeps its places in No Group.');
  }

  // ---------- Favorites ----------
  const STAR = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" fill="#f9a825" stroke="#b07a00" stroke-width="1"/></svg>';
  const HOME = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1Z" fill="#1a73e8"/></svg>';
  const WORK = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 4h6a2 2 0 0 1 2 2v1h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h3V6a2 2 0 0 1 2-2Zm0 3h6V6H9Z" fill="#8d5a2b"/></svg>';
  function paintFavs() {
    const rp = app.routePlaces;
    note('Home, Work and your two favorites. One tap gives directions; one that isn\u2019t set yet asks where it is.');
    if (!rp || !rp.place) { empty('Favorites aren\u2019t available right now.'); return; }
    const ul = list();
    [['home', 'Home', HOME], ['work', 'Work', WORK]].forEach(([k, n, ic]) => { const p = rp.place(k);
      ul.appendChild(item(ic, n, p ? (p.addr || 'Saved') : 'Tap to set', () => { close(); if (p) rp.goPlace(k); else rp.setPlace(k); })); });
    if (rp.fav) ['fav1', 'fav2'].forEach(k => { const f = rp.fav(k);
      ul.appendChild(item(STAR, `Favorite ${f.group}`, f.ll ? [f.name, f.addr].filter(Boolean).join(' \u00b7 ') : 'Tap to set', () => { close(); if (f.ll) rp.goFav(k); else rp.setFav(k); })); });
    note('To change one, or a favorite\u2019s group, use the gold clock in the search bar (History).');
  }

  // ---------- Tracks ----------
  function paintTracks() {
    note('Your recordings, breadcrumb trail and trips, from the lists the app already keeps on this phone.');
    sec('Recordings');
    const acts = app.activities && app.activities.list ? app.activities.list() : [];
    if (acts.length) { const ul = list(); acts.slice(0, 30).forEach(a => ul.appendChild(item(LINE, a.name, [day(a.at), D(a.dist)].filter(Boolean).join(' \u00b7 '), () => { close(); try { map.fitBounds(a.l.getBounds(), { maxZoom: 17, padding: [40, 40] }); a.l.openPopup(); } catch { } }))); }
    else body.appendChild(mk('p', 'ph-none', 'No recordings on this map yet. Record in Tools saves your trip as a line here.'));
    if (app.activities && app.activities.open) body.appendChild(action('Open Activities', () => { close(); app.activities.open(); }));
    sec('Breadcrumb Trail');
    const cr = app.crumbs, pts = cr && cr.count ? cr.count() : 0;
    body.appendChild(mk('p', 'ph-none', pts > 1 ? `${D(cr.trailMiles())} of trail kept on this phone.` : 'No breadcrumb trail yet. It records while the map is open.'));
    if (pts > 1) body.appendChild(action('Show on Map', () => { close(); if (cr.setShow && !cr.cr.show) cr.setShow(true); cr.fitTrail(); }));
    sec('Trip Stats');
    const odo = app.tripOdo, hist = odo && odo.o && Array.isArray(odo.o.hist) ? odo.o.hist : [];
    if (hist.length) { const ul = list(); hist.slice(0, 10).forEach(h => { const ty = (odo.TYPES || []).find(t => t.id === h.type); ul.appendChild(item(LINE, ty ? ty.name : 'Trip', [day(h.start), D(h.dist || 0)].filter(Boolean).join(' \u00b7 '), () => { close(); odo.openStats(); })); }); }
    else body.appendChild(mk('p', 'ph-none', 'No saved trips yet. Reset on the Trip Odometer saves a trip here.'));
    if (odo && odo.openStats) body.appendChild(action('Open Trip Stats', () => { close(); odo.openStats(); }));
    sec('Trip Log');
    const tl = app.tripLog, trips = tl && tl.db && Array.isArray(tl.db.trips) ? tl.db.trips : [];
    body.appendChild(mk('p', 'ph-none', trips.length ? `${trips.length} ${trips.length === 1 ? 'trip' : 'trips'} logged, business and personal.` : 'No trips logged yet. Start Trip on the trucking map logs one.'));
    if (tl && tl.listTrips) body.appendChild(action('Open Trip Log', () => { close(); tl.listTrips(); }));
  }

  // ---------- Media ----------
  function isAddrLike(t) {
    if (/^-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+$/.test(t)) return true;   // coordinates
    const c = app.categories; if (!c || !c.parseAddr) return false;
    const a = c.parseAddr(t); return !!(a.state || a.town);
  }
  function paintMedia() {
    note('Photos and notes attached to your places on this map.');
    sec('Photos');
    empty('No Photos Yet', 'Photos you attach to your saved places will show here. The map doesn\u2019t attach photos to places yet.');
    sec('Notes');
    const ls = places().filter(l => { const p = props(l), d = String(p.desc || '').trim(); return d && !p.activity && !p.route && !/^Track /.test(p.name || '') && !isAddrLike(d); });
    if (!ls.length) { empty('No Notes Yet', 'Notes you write on a place (Edit on its card) show here, like a tight lot or a gate code reminder.'); return; }
    const ul = list();
    ls.sort((a, b) => String(props(a).name || '').localeCompare(String(props(b).name || ''))).slice(0, 80)
      .forEach(l => ul.appendChild(item(PIN(props(l).color), props(l).name || 'Place', String(props(l).desc).slice(0, 140), () => go(l))));
  }

  // ---------- OSM Edits ----------
  function paintOsm() {
    note('Fixes you send to OpenStreetMap, the free map this app is built on.');
    empty('No Map Edits Yet', 'When OpenStreetMap Notes is added, the notes you send (a missing road, a closed store, a wrong address) will show here, with whether each one has been fixed.');
  }

  // ---------- open, close, tabs ----------
  const PAINT = { cats: paintCats, favs: paintFavs, tracks: paintTracks, media: paintMedia, osm: paintOsm };
  function paint() {
    hub.querySelectorAll('.ph-tabs [data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    body.setAttribute('aria-labelledby', 'phTab-' + tab);
    body.textContent = '';
    try { PAINT[tab](); } catch { body.textContent = ''; empty('This tab couldn\u2019t open just now.'); }
  }
  function setTab(k) { if (!PAINT[k]) return; tab = k; store.set(TKEY, k); paint(); body.scrollTop = 0; }
  function open(k) { if (k && PAINT[k]) tab = k; paint(); hub.hidden = false; const t = hub.querySelector(`[data-tab="${tab}"]`); if (t) t.focus({ preventScroll: true }); }
  function close() { hub.hidden = true; }
  hub.querySelector('.ph-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { e.stopPropagation(); setTab(b.dataset.tab); } });
  hub.querySelector('.ph-tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TABS.findIndex(t => t[0] === tab), n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
    setTab(n); const b = hub.querySelector(`[data-tab="${n}"]`); if (b) b.focus(); e.preventDefault();
  });
  $('phClose').addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !hub.hidden && !document.querySelector('dialog[open]')) close(); });
  row.addEventListener('click', e => { e.stopPropagation(); const m = $('menu'); if (m) m.hidden = true; const mb = $('moreBtn'); if (mb) mb.setAttribute('aria-expanded', 'false'); open(); });
  // a category made, renamed or deleted in My Categories shows here when the window is open
  document.addEventListener('close', e => { if (!hub.hidden && e.target && e.target.tagName === 'DIALOG' && tab === 'cats') setTimeout(paint, 0); }, true);

  const css = document.createElement('style');
  css.textContent = `
  #placesHub { position:absolute; z-index:1010; left:12px; top:calc(70px + env(safe-area-inset-top)); width:min(440px, calc(100% - 24px));
    background:var(--bg); border-radius:14px; box-shadow:var(--shadow); padding:8px 12px 12px; max-height:calc(100% - 170px); overflow:auto; color:var(--ink); }
  #placesHub[hidden] { display:none; }
  #placesHub .dh { display:flex; align-items:center; gap:8px; } #placesHub .dh b { flex:1; font-size:16px; }
  #placesHub .x { width:36px; height:36px; border:0; border-radius:50%; background:none; font-size:22px; color:var(--muted); }
  #placesHub .ph-tabs { display:flex; flex-wrap:wrap; gap:4px; padding:4px 0 6px; }   /* all five tabs in view, no sideways scrolling */
  #placesHub .ph-tabs button { flex:1 1 auto; min-height:34px; padding:0 6px; border:1px solid var(--line); border-radius:17px; background:#fff; color:var(--ink); font-size:13px; font-weight:600; outline:2px solid #1a73e8; outline-offset:-2px; white-space:nowrap; }
  #placesHub .ph-tabs button[aria-selected="true"] { background:#e8f0fe; color:#0b57d0; }
  #placesHub .mh { display:block; font-size:12px; color:var(--muted); }
  #placesHub .ph-sec { margin:10px 0 2px; font-size:13px; font-weight:700; color:var(--muted); text-transform:none; }
  #placesHub .ph-list { border:2px solid #1a73e8; border-radius:12px; padding:2px 8px; margin:4px 0; }
  #placesHub .ph-row { width:100%; display:flex; align-items:center; gap:10px; min-height:46px; padding:6px 2px; border:0; border-bottom:1px solid var(--line, #f1f3f4); background:none; text-align:left; color:var(--ink); font-size:15px; }
  #placesHub .ph-list > :last-child { border-bottom:0; }
  #placesHub .ph-row .aa { flex:none; display:inline-flex; width:22px; justify-content:center; }
  #placesHub .ph-row .nm { flex:1; min-width:0; display:flex; flex-direction:column; overflow-wrap:anywhere; }
  #placesHub .ph-row .nm small { color:var(--muted); font-size:12.5px; }
  #placesHub .ph-row .kind { color:var(--muted); font-size:13px; }
  #placesHub .ph-in { padding-left:18px; }
  #placesHub .ph-none { margin:4px 0; font-size:14px; color:var(--muted); }
  #placesHub .ph-empty { border:2px dashed #1a73e8; border-radius:12px; padding:10px 12px; margin:6px 0; }
  #placesHub .ph-empty b { display:block; font-size:15px; } #placesHub .ph-empty p { margin:4px 0 0; font-size:13.5px; color:var(--muted); line-height:1.35; }
  #placesHub .ph-act { min-height:36px; padding:0 14px; margin:6px 0 2px; border:2px solid #1a73e8; border-radius:18px; background:none; color:#1a73e8; font-weight:600; font-size:14px; }
  body.dark #placesHub .ph-tabs button { background:#303134; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark #placesHub .ph-tabs button[aria-selected="true"] { background:#1f3a5f; color:#8ab4f8; }
  body.dark #placesHub .ph-list, body.dark #placesHub .ph-empty { border-color:#8ab4f8; }
  body.dark #placesHub .ph-act { border-color:#8ab4f8; color:#8ab4f8; }
  body.dark #placesHub .ph-row { border-bottom-color:#3c4043; }
  #menu #placesHubBtn svg { color:#d93025; } body.dark #menu #placesHubBtn svg { color:#f28b82; }`;
  document.head.appendChild(css);

  app.placesHub = { open, close, setTab, get tab() { return tab; }, TABS };
})();
