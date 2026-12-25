// MapTHis316 add-on: Interstate mile markers (MJ, Dec 18). A switchable layer that looks like the green mile marker
// signs, with the state's outline shape on top of the mile number. Data: built once into mm/ (one file per state, see
// tools/build-mile-markers.mjs on branch mm-data-build): each Interstate's miles measured along OpenStreetMap roads from
// where it starts in the state, lined up with the posted markers and mile-based exits OpenStreetMap has. Row:
// [lat, lng, mile, interstate, 1 if a posted marker]. State outlines from the US Census Bureau. Nothing from Google. Off by default; remembered in myMapMileMarkers. On My Map and the
// New England Trucking Map. Every fifth mile from zoom 10, every mile from zoom 12. Tap one for the interstate, mile and state.
// By day the trim, state outline and number are black; at night (map dark) they're white.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapMileMarkers', MIN_Z = 10, ALL_Z = 12, MAX_SHOWN = 400, GREEN = '#00703c';
  const st = { on: store.get(KEY) === '1', index: null, rows: {}, loading: new Set(), failed: false, shown: new Map() };
  if (!map.getPane('mm')) { const p = map.createPane('mm'); p.style.zIndex = 590; }
  const layer = L.layerGroup();

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'mmBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="6" y="2" width="12" height="20" rx="2" fill="' + GREEN + '" stroke="#fff" stroke-width="1.5"/><path d="M9 5h6l-1 4h-5z" fill="#fff"/><path d="M9.5 13h5M9.5 17h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg></span>Interstate Mile Markers';
  btn.title = 'A mile marker every mile along each Interstate, shown like the green signs with the state\u2019s shape';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);

  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');
  const milesText = m => (Math.round(m * 10) / 10).toString();
  const iconCache = new Map();
  function icon(code, mile) {
    const k = code + '|' + mile; if (iconCache.has(k)) return iconCache.get(k);
    const s = st.index && st.index.states[code], shape = s && s.shape ? `<svg class="mm-st" viewBox="0 0 100 100" aria-hidden="true"><path d="${s.shape}"/></svg>` : `<b class="mm-cd">${esc(code)}</b>`;
    const t = milesText(mile), ic = L.divIcon({ className: 'mm-ic', html: `<div class="mm-sign${t.length > 3 ? ' mm-long' : ''}">${shape}<b class="mm-n">${esc(t)}</b></div>`, iconSize: [30, 42], iconAnchor: [15, 42], popupAnchor: [0, -40] });
    iconCache.set(k, ic); return ic;
  }
  function popup(r, code) {
    const name = (st.index && st.index.states[code] && st.index.states[code].name) || code;
    return `<div class="pop"><b>I-${esc(r[3])} \u00b7 Mile ${esc(milesText(r[2]))}</b><br>${esc(name)}<br><small>${r[0].toFixed(5)}, ${r[1].toFixed(5)}</small><br><small>${r[4] ? 'Posted marker mapped in OpenStreetMap.' : 'Worked out along the road from OpenStreetMap, so it can be off a little from the posted sign.'}</small></div>`;
  }
  const hit = (bb, b) => bb && !(bb[2] < b.getSouth() || bb[0] > b.getNorth() || bb[3] < b.getWest() || bb[1] > b.getEast());
  async function getIndex() {
    if (st.index) return st.index;
    const r = await fetch('mm/index.json'); if (!r.ok) throw new Error('index ' + r.status);
    st.index = await r.json(); return st.index;
  }
  const pending = {};   // Build 137: a second ask for a state that's loading waits for it (the SOS card needs the rows)
  function loadState(code) {
    if (st.rows[code]) return Promise.resolve();
    if (pending[code]) return pending[code];
    st.loading.add(code);
    return (pending[code] = (async () => {
      try { const r = await fetch('mm/' + code + '.json'); if (!r.ok) throw new Error(code + ' ' + r.status); st.rows[code] = await r.json(); }
      finally { st.loading.delete(code); delete pending[code]; }
    })());
  }
  // Build 137 (SOS card): the nearest Interstate mile marker to a spot, within about a mile, whether or not the layer is on.
  // Reads the same files kept with the map (so it works offline once they've been opened, or from the phone's copy).
  async function nearest(lat, lng, maxM = 1600) {
    const idx = await getIndex(), d = 0.03;
    const codes = Object.keys(idx.states).filter(c => { const bb = idx.states[c].bbox; return idx.states[c].n && bb && lat >= bb[0] - d && lat <= bb[2] + d && lng >= bb[1] - d && lng <= bb[3] + d; });
    await Promise.all(codes.map(c => loadState(c).catch(() => { })));
    const here = L.latLng(lat, lng); let best = null;
    for (const c of codes) for (const r of st.rows[c] || []) {
      if (Math.abs(r[0] - lat) > 0.03 || Math.abs(r[1] - lng) > 0.04) continue;
      const m = map.distance(here, [r[0], r[1]]); if (!best || m < best.m) best = { m, r, c };
    }
    if (!best || best.m > maxM) return null;
    const U = window.MT_UNITS, name = (idx.states[best.c] && idx.states[best.c].name) || best.c;
    return { road: String(best.r[3]), mile: milesText(best.r[2]), state: name, posted: !!best.r[4], m: best.m, far: best.m > 400 && U ? `${U.dist(best.m)}` : '' };
  }
  async function load() {
    if (!st.on || !allowed() || map.getZoom() < MIN_Z) return;
    try {
      const idx = await getIndex(), b = map.getBounds().pad(0.2);
      const want = Object.keys(idx.states).filter(c => idx.states[c].n && hit(idx.states[c].bbox, b) && !st.rows[c]);
      await Promise.all(want.map(loadState));
      st.failed = false;
    } catch { if (!st.failed) toast('Mile markers couldn\u2019t load just now. Move the map to try again.', 3000); st.failed = true; }
    draw();
  }
  function draw() {
    const show = st.on && allowed() && map.getZoom() >= MIN_Z;
    if (!show) { layer.clearLayers(); st.shown.clear(); map.removeLayer(layer); return; }
    if (!map.hasLayer(layer)) layer.addTo(map);
    const b = map.getBounds().pad(0.1), every = map.getZoom() >= ALL_Z ? 0 : 5, keep = new Set();
    let count = 0;
    for (const code of Object.keys(st.rows)) {
      const bb = st.index && st.index.states[code] && st.index.states[code].bbox; if (!hit(bb, b)) continue;
      for (const r of st.rows[code]) {
        if (count >= MAX_SHOWN) break;
        if (every && (r[2] % every !== 0)) continue;
        if (!b.contains([r[0], r[1]])) continue;
        const k = code + r.join('|'); keep.add(k); count++;
        if (!st.shown.has(k)) st.shown.set(k, L.marker([r[0], r[1]], { icon: icon(code, r[2]), pane: 'mm', keyboard: false, title: `I-${r[3]} mile ${milesText(r[2])}` }).bindPopup(popup(r, code)).addTo(layer));
      }
    }
    for (const [k, m] of st.shown) if (!keep.has(k)) { layer.removeLayer(m); st.shown.delete(k); }
  }
  function apply() {
    btn.hidden = !allowed(); btn.setAttribute('aria-pressed', String(st.on));
    draw(); if (st.on) load();
  }
  function setOn(on, say) {
    st.on = on; store.set(KEY, on ? '1' : '0'); apply();
    if (say) toast(on ? (map.getZoom() < MIN_Z ? 'Interstate Mile Markers on. Zoom in on an interstate to see them.' : 'Interstate Mile Markers on.') : 'Interstate Mile Markers off', 2800);
  }
  map.on('moveend', apply);
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; apply(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  const css = document.createElement('style');
  css.textContent = `
  .mm-ic { background:none; border:0; }
  .mm-sign { box-sizing:border-box; width:30px; height:42px; background:${GREEN}; border:2px solid #000; border-radius:4px; box-shadow:0 1px 3px rgba(0,0,0,.45);
    display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:3px 1px 2px; color:#000; }
  .mm-st { width:22px; height:17px; fill:#000; }
  /* MJ: black trim and numbers by day, white at night (when the map is dark) */
  body.dark .mm-sign { border-color:#fff; color:#fff; box-shadow:0 1px 3px rgba(0,0,0,.6); }
  body.dark .mm-st { fill:#fff; }
  .mm-cd { font:800 10px/17px system-ui, sans-serif; }
  .mm-n { font:800 13px/1 system-ui, sans-serif; letter-spacing:-.3px; }
  .mm-long .mm-n { font-size:10.5px; }`;
  document.head.appendChild(css);
  apply();
  app.mileMarkers = { setOn, load, layer, nearest, get on() { return st.on; }, get index() { return st.index; }, get rows() { return st.rows; } };
})();
