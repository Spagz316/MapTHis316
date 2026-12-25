// MapTHis316 add-on: Configure Map (Build 141, the owner's Build 11 from plan Build A-2; MJ Dec 20: "Configure Map new
// bits: overlay + underlay maps with transparency sliders, cycle/hiking/MTB route layers, magnifier").
// A "Configure Map" drop-down inside Layers > Map Style, A to Z:
// - Overlay Map: a second map style drawn on top of the one you picked, with a Transparency slider (0% solid, 100% gone).
// - Underlay Map: a map style drawn underneath. Its Transparency slider makes your main style see-through so the
//   underlay shows through it (0% = main style solid, 100% = only the underlay).
// - Cycle Routes, Hiking Routes, MTB Routes: marked routes from Waymarked Trails (free, no key, nothing from Google;
//   CC BY-SA, data from OpenStreetMap). On My Map and the Land Nav & Trails Map only. Tiles are never kept for
//   offline use (their terms ask for normal map viewing, not bulk downloads). Hiking Routes uses the same tiles as
//   Land Nav's Hiking Trails, so while Hiking Trails is on it isn't drawn twice.
// - Map Magnifier: draws the map picture from one zoom level out at double size, so street names and small map
//   details are twice as big. Your pins, lines and buttons stay their normal size and the map keeps its place.
//   Bigger Map Text (Screen & Battery) is different: it blows up the whole map 1.2 times, pins and map buttons too.
//   Both can be on together.
// Every choice is remembered for each map on its own (myMapConfigure), so each map opens the way you left it, also
// after a reload; Back up / Restore carries it. Battery: everything starts off; overlays and route layers only load
// tiles while switched on, and only once the map stops moving.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !app.bases || !menu || !window.L) return;
  const { map, store } = app;
  const toast = app.toast || (() => { });
  const KEY = 'myMapConfigure';
  const DEF = { over: false, overStyle: 'hybrid', overT: 50, under: false, underStyle: 'satellite', underT: 50, cycle: false, hike: false, mtb: false, mag: false };
  const ROUTES = [
    { k: 'cycle', id: 'cfgCycleBtn', v: 'cycling', label: 'Cycle Routes', maps: ['main', 'at'], color: '#c2185b',
      say: 'Cycle routes on. Marked bike routes show in color; zoom in for more.' },
    { k: 'hike', id: 'cfgHikeBtn', v: 'hiking', label: 'Hiking Routes', maps: ['main', 'at'], color: '#d32f2f',
      say: 'Hiking routes on. Marked walking routes show in color; zoom in for more.' },
    { k: 'mtb', id: 'cfgMtbBtn', v: 'mtb', label: 'MTB Routes', maps: ['main', 'at'], color: '#6a1b9a',
      say: 'Mountain bike routes on. Marked MTB trails show in color; zoom in for more.' }];
  const ROUTE_URL = v => `https://tile.waymarkedtrails.org/${v}/{z}/{x}/{y}.png`;
  const ROUTE_ATTR = 'Routes &copy; <a href="https://waymarkedtrails.org">Waymarked Trails</a> (CC BY-SA), data &copy; OpenStreetMap contributors';
  const PHOTO = new Set(['satellite', 'hybrid']);
  const cur = () => app.curMap || 'main';

  // ---------- remembered choices, per map ----------
  let all = {}; try { all = JSON.parse(store.get(KEY) || '{}') || {}; } catch { all = {}; }
  if (typeof all !== 'object' || Array.isArray(all)) all = {};
  const styleOk = n => STYLES.includes(n);
  const pct = (v, d) => { v = Math.round(+v); return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : d; };
  function stateOf(id) {
    const s = Object.assign({}, DEF, all[id] && typeof all[id] === 'object' ? all[id] : {});
    ['over', 'under', 'cycle', 'hike', 'mtb', 'mag'].forEach(k => { s[k] = s[k] === true; });
    if (!styleOk(s.overStyle)) s.overStyle = DEF.overStyle;
    if (!styleOk(s.underStyle)) s.underStyle = DEF.underStyle;
    s.overT = pct(s.overT, DEF.overT); s.underT = pct(s.underT, DEF.underT);
    return s;
  }
  const save = () => { try { store.set(KEY, JSON.stringify(all)); } catch { } };

  // ---------- the map styles you can pick (Truck stays the trucking map's own style) ----------
  const STYLES = Object.keys(app.bases).filter(k => k !== 'truck' && app.bases[k].layer && (app.bases[k].layer._url || k === 'hybrid'))
    .sort((a, b) => app.bases[a].label.localeCompare(app.bases[b].label));

  // ---------- panes: underlay below the map style, overlay above it (under hill shading, names and your shapes) ----------
  const pane = (n, z) => { if (!map.getPane(n)) { const p = map.createPane(n); p.style.zIndex = z; p.style.pointerEvents = 'none'; } return map.getPane(n); };
  const underPane = pane('cfgUnder', 150), overPane = pane('cfgOver', 245); pane('cfgRoutes', 391);
  const tileOpts = (src, p) => ({ pane: p, maxZoom: src.options.maxZoom || 19, maxNativeZoom: src.options.maxNativeZoom, subdomains: src.options.subdomains,
    attribution: src.options.attribution, updateWhenIdle: true, keepBuffer: 1 });
  const made = {};
  function layerFor(style, p) {
    const k = p + ':' + style; if (made[k]) return made[k];
    const b = app.bases[style];
    let l;
    if (style === 'hybrid') {   // the photo with Esri's road and place names on it, all in the same pane
      const img = b.layer, R = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/';
      l = L.layerGroup([L.tileLayer(img._url, tileOpts(img, p)),
        L.tileLayer(R + 'World_Transportation/MapServer/tile/{z}/{y}/{x}', { pane: p, maxZoom: 19, updateWhenIdle: true, keepBuffer: 1 }),
        L.tileLayer(R + 'World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { pane: p, maxZoom: 19, updateWhenIdle: true, keepBuffer: 1 })]);
    } else l = L.tileLayer(b.layer._url, tileOpts(b.layer, p));
    return (made[k] = l);
  }
  const opac = (l, v) => { if (!l) return; if (typeof l.setOpacity === 'function') l.setOpacity(v); else if (l.eachLayer) l.eachLayer(x => opac(x, v)); };
  const routeLayers = {};
  ROUTES.forEach(r => { routeLayers[r.k] = L.tileLayer(ROUTE_URL(r.v), { pane: 'cfgRoutes', maxZoom: 19, maxNativeZoom: 18, opacity: .85,
    updateWhenIdle: true, keepBuffer: 1, attribution: ROUTE_ATTR, className: 'cfg-route cfg-route-' + r.v }); });

  // ---------- Map Magnifier: tiles from one zoom level out, drawn twice as big ----------
  // Only the map pictures (map styles, their names, overlay and underlay, topo and route lines); live feeds like traffic
  // and radar keep their own size.
  const MAG_PANES = new Set(['tilePane', 'labels', 'truckLabels', 'topo', 'trails', 'cfgOver', 'cfgUnder', 'cfgRoutes']);
  let magOn = false;
  const magged = l => magOn && l instanceof L.TileLayer && MAG_PANES.has(l.options.pane || 'tilePane') && (l._tileZoom == null || l._tileZoom >= 2);
  const GP = L.GridLayer.prototype, TP = L.TileLayer.prototype, origSize = GP.getTileSize, origZ = TP._getZoomForUrl;
  GP.getTileSize = function () { const s = origSize.call(this); return magged(this) ? s.multiplyBy(2) : s; };
  TP._getZoomForUrl = function () { const z = origZ.call(this); return magged(this) ? z - 1 : z; };
  function refreshMag() {
    map.eachLayer(l => {
      if (!(l instanceof L.TileLayer) || !MAG_PANES.has(l.options.pane || 'tilePane') || !l._map) return;
      try { if (typeof l._resetGrid === 'function') l._resetGrid(); l.redraw(); } catch { }
    });
  }
  function setMag(v) { if (magOn === v) return; magOn = v; document.body.classList.toggle('cfg-mag', v); refreshMag(); }

  // ---------- the switches and their pickers ----------
  const ICON = {
    over: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="8" width="14" height="13" rx="2" fill="#90caf9" stroke="#1565c0" stroke-width="1.6"/><rect x="7" y="3" width="14" height="13" rx="2" fill="#1a73e8" fill-opacity=".55" stroke="#0d47a1" stroke-width="1.6"/></svg>',
    under: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="7" y="3" width="14" height="13" rx="2" fill="#a5d6a7" stroke="#2e7d32" stroke-width="1.6"/><rect x="3" y="8" width="14" height="13" rx="2" fill="#fff" fill-opacity=".6" stroke="#1565c0" stroke-width="1.6" stroke-dasharray="3 2"/></svg>',
    mag: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="10" cy="10" r="6.5" fill="#e3f2fd" stroke="#1a73e8" stroke-width="2.2"/><path d="m15 15 6 6" stroke="#1a73e8" stroke-width="2.8" stroke-linecap="round"/><text x="10" y="13.2" text-anchor="middle" font-size="8.5" font-weight="800" font-family="system-ui,sans-serif" fill="#0d47a1">A</text></svg>',
    route: c => `<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 19c4-1 4-6 8-7s5-5 9-7" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-dasharray="4 2.5"/><circle cx="20" cy="5" r="2.2" fill="${c}"/></svg>` };
  const legend = menu.querySelector('#legend');
  const add = el => { legend ? menu.insertBefore(el, legend) : menu.appendChild(el); return el; };
  function mkBtn(id, label, icon, title) {
    const b = document.createElement('button');
    b.type = 'button'; b.id = id; b.setAttribute('aria-pressed', 'false'); b.title = title;
    b.innerHTML = `<span class="aa" aria-hidden="true">${icon}</span>${label}`;
    return b;
  }
  const opts = sel => STYLES.map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${app.esc ? app.esc(app.bases[k].label) : app.bases[k].label}</option>`).join('');
  function mkBox(id, after, which, help) {
    const d = document.createElement('div');
    d.id = id; d.className = 'cfg-box'; d.dataset.lgAfter = after; d.hidden = true;
    d.innerHTML = `<label class="cfg-row"><span class="cfg-l">Map Style</span><select id="${id}Style" aria-label="${which} Map Style">${opts(DEF[which.toLowerCase() + 'Style'])}</select></label>
      <label class="cfg-row"><span class="cfg-l">Transparency</span><input type="range" id="${id}T" min="0" max="100" step="5" aria-label="${which} Map Transparency"><output class="cfg-v" id="${id}V"></output></label>
      <small class="cfg-note">${help}</small>`;
    d.addEventListener('click', e => e.stopPropagation());
    return d;
  }
  const overBtn = add(mkBtn('cfgOverBtn', 'Overlay Map', ICON.over, 'Draw a second map style on top, see-through'));
  const overBox = add(mkBox('cfgOverBox', 'cfgOverBtn', 'Overlay', 'Transparency: 0% shows the overlay solid, 100% hides it.'));
  const underBtn = add(mkBtn('cfgUnderBtn', 'Underlay Map', ICON.under, 'Show a second map style underneath your map'));
  const underBox = add(mkBox('cfgUnderBox', 'cfgUnderBtn', 'Underlay', 'Transparency here makes your main map see-through, so the underlay shows: 0% main map solid, 100% only the underlay.'));
  const magBtn = add(mkBtn('cfgMagBtn', 'Map Magnifier', ICON.mag, 'Street names and map details twice as big'));
  const rBtns = {};
  ROUTES.forEach(r => { rBtns[r.k] = add(mkBtn(r.id, r.label, ICON.route(r.color), r.label + ' from Waymarked Trails')); });
  // A to Z is done by Map Style's sorting (menu-groups.js), inside its Configure Map drop-down
  const keep = app.perMap && app.perMap.keep;   // each map keeps its own Configure Map choices here, so the per-map pause leaves them alone
  if (keep) [overBtn.id, underBtn.id, magBtn.id, ...ROUTES.map(r => r.id)].forEach(id => keep.add(id));

  // ---------- drawing what the map you're on asked for ----------
  let st = stateOf(cur()), shownOver = null, shownUnder = null, baseFaded = null;
  const ld = () => app.landNav && app.landNav.on && map.hasLayer(app.landNav.layer);
  function show(l, on) { if (!l) return; if (on && !map.hasLayer(l)) l.addTo(map); if (!on && map.hasLayer(l)) map.removeLayer(l); }
  function fadeBase() {
    const want = st.under ? 1 - st.underT / 100 : 1, b = app.bases[app.baseName], l = b && b.layer;
    if (baseFaded && baseFaded !== l) opac(baseFaded, 1);
    opac(l, want); baseFaded = want < 1 ? l : null;
  }
  function draw() {
    const id = cur();
    // overlay
    const ol = st.over ? layerFor(st.overStyle, 'cfgOver') : null;
    if (shownOver && shownOver !== ol) show(shownOver, false);
    if (ol) { opac(ol, 1 - st.overT / 100); show(ol, true); }
    shownOver = ol; overPane.classList.toggle('cfg-photo', !!(ol && PHOTO.has(st.overStyle)));
    // underlay
    const ul = st.under ? layerFor(st.underStyle, 'cfgUnder') : null;
    if (shownUnder && shownUnder !== ul) show(shownUnder, false);
    if (ul) show(ul, true);
    shownUnder = ul; underPane.classList.toggle('cfg-photo', !!(ul && PHOTO.has(st.underStyle)));
    fadeBase();
    // route layers: only on their maps; Hiking Routes waits while Land Nav's Hiking Trails (same tiles) is on
    ROUTES.forEach(r => {
      const here = r.maps.includes(id), b = rBtns[r.k];
      if (b.hidden !== !here) b.hidden = !here;
      show(routeLayers[r.k], here && st[r.k] && !(r.k === 'hike' && ld()));
    });
    setMag(st.mag);
    paint();
  }
  function paint() {
    const set = (b, v) => { const s = String(!!v); if (b.getAttribute('aria-pressed') !== s) b.setAttribute('aria-pressed', s); };
    set(overBtn, st.over); set(underBtn, st.under); set(magBtn, st.mag); ROUTES.forEach(r => set(rBtns[r.k], st[r.k]));
    [[overBox, 'over'], [underBox, 'under']].forEach(([box, w]) => {
      if (box.hidden !== !st[w]) box.hidden = !st[w];
      const sel = box.querySelector('select'), rg = box.querySelector('input'), out = box.querySelector('output');
      if (sel.value !== st[w + 'Style']) sel.value = st[w + 'Style'];
      if (+rg.value !== st[w + 'T']) rg.value = st[w + 'T'];
      out.textContent = st[w + 'T'] + '%';
    });
  }
  function change(k, v, say) {
    st[k] = v; all[cur()] = Object.assign({}, st); save(); draw();
    if (say) toast(say, 2600);
  }
  overBtn.addEventListener('click', e => { e.stopPropagation(); change('over', !st.over, !st.over ? `Overlay Map on: ${app.bases[st.overStyle].label} on top` : 'Overlay Map off'); });
  underBtn.addEventListener('click', e => { e.stopPropagation(); change('under', !st.under, !st.under ? `Underlay Map on: ${app.bases[st.underStyle].label} underneath` : 'Underlay Map off'); });
  magBtn.addEventListener('click', e => { e.stopPropagation(); change('mag', !st.mag, !st.mag ? 'Map Magnifier on: street names and map details twice as big' : 'Map Magnifier off'); });
  ROUTES.forEach(r => rBtns[r.k].addEventListener('click', e => { e.stopPropagation(); change(r.k, !st[r.k], !st[r.k] ? r.say : r.label + ' off'); }));
  [[overBox, 'over'], [underBox, 'under']].forEach(([box, w]) => {
    box.querySelector('select').addEventListener('change', e => { if (styleOk(e.target.value)) change(w + 'Style', e.target.value); });
    const rg = box.querySelector('input');
    rg.addEventListener('input', () => { st[w + 'T'] = pct(rg.value, DEF[w + 'T']); draw(); });
    rg.addEventListener('change', () => change(w + 'T', pct(rg.value, DEF[w + 'T'])));
  });
  // a new map style keeps the underlay's see-through setting; the old style goes back to solid
  document.addEventListener('mapthis316:base', () => fadeBase());
  // each map brings back its own choices
  let lastMap = cur();
  const onMap = () => { const id = cur(); if (id === lastMap) return; lastMap = id; st = stateOf(id); draw(); };
  document.addEventListener('mapthis316:map', () => setTimeout(onMap, 0));
  // Hiking Trails (Land Nav) switched on or off: Hiking Routes steps aside or comes back
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#trailsBtn')) setTimeout(draw, 0); });

  const css = document.createElement('style');
  css.textContent = `
  .layers .lmenu .cfg-box { margin:0 6px 6px 16px; padding:6px 8px 8px; border:1.5px solid var(--blue, #1a73e8); border-radius:10px; background:rgba(26,115,232,.05); }
  .layers .lmenu .cfg-box[hidden] { display:none; }
  .layers .lmenu .cfg-row { display:flex; align-items:center; gap:8px; margin:4px 0; font-size:14px; }
  .layers .lmenu .cfg-l { flex:0 0 96px; font-weight:600; }
  .layers .lmenu .cfg-row select { flex:1; min-width:0; font:inherit; padding:4px 6px; border:1.5px solid var(--blue, #1a73e8); border-radius:8px; background:var(--bg, #fff); color:inherit; }
  .layers .lmenu .cfg-row input[type=range] { flex:1; min-width:0; accent-color:var(--blue, #1a73e8); }
  .layers .lmenu .cfg-v { flex:0 0 40px; text-align:right; font-variant-numeric:tabular-nums; }
  .layers .lmenu .cfg-note { display:block; margin-top:4px; font-size:12px; line-height:1.35; color:var(--muted, #5f6368); white-space:normal; }
  body.dark .layers .lmenu .cfg-box { border-color:#8ab4f8; background:rgba(138,180,248,.08); }
  body.dark .layers .lmenu .cfg-row select { border-color:#8ab4f8; background:#202124; }
  body.dark .leaflet-cfgOver-pane:not(.cfg-photo), body.dark .leaflet-cfgUnder-pane:not(.cfg-photo) { filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9) saturate(.55); }
  body.dark .leaflet-cfgOver-pane.cfg-photo, body.dark .leaflet-cfgUnder-pane.cfg-photo { filter:brightness(.7); }`;
  document.head.appendChild(css);

  draw();
  app.configureMap = { get state() { return Object.assign({}, st); }, get memory() { return all; }, routeLayers, layerFor, setMag, get magOn() { return magOn; }, STYLES, ROUTES, draw };
})();
