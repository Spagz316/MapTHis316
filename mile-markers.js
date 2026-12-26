// MapTHis316 add-on: Interstate mile markers (MJ, Dec 18). A switchable layer that looks like the green mile marker
// signs, with the state's outline shape on top of the mile number. Data: built once into mm/ (one file per state, see
// tools/build-mile-markers.mjs on branch mm-data-build): each Interstate's miles measured along OpenStreetMap roads from
// where it starts in the state, lined up with the posted markers and mile-based exits OpenStreetMap has. Row:
// [lat, lng, mile, interstate, 1 if a posted marker]. State outlines from the US Census Bureau. Nothing from Google. Off by default; remembered in myMapMileMarkers. On My Map and the
// New England Trucking Map. Every fifth mile from zoom 10, every mile from zoom 12. Tap one for the interstate, mile and state.
// By day the trim, state outline and number are black; at night (map dark) they're white.
// Build 138 (MJ's Build 8, trips and tracks): Massachusetts uses MassDOT's own milepost file (MILEPOSTS_PT, Sept 2022),
// converted once into mm/MA-I.json (Interstates, every 0.2 mile) and mm/MA-R.json (US and state routes, every 0.5 mile);
// rows there are flagged 2. A second switch, US and State Mile Markers (off to start), shows US and state route markers:
// MassDOT's in Massachusetts, and elsewhere the mile markers mapped in OpenStreetMap (highway=milestone), asked of the
// map's own Overpass helper one 0.25° square at a time from zoom 11, at most 8 squares per move, kept on the phone.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapMileMarkers', MIN_Z = 10, ALL_Z = 12, MAX_SHOWN = 400, GREEN = '#00703c';
  const st = { on: store.get(KEY) === '1', index: null, rows: {}, loading: new Set(), failed: false, shown: new Map() };
  if (!map.getPane('mm')) { const p = map.createPane('mm'); p.style.zIndex = 590; }
  const layer = L.layerGroup();
  // Build 138: US and State Mile Markers. rows: [lat, lng, mile, road, 2 MassDOT | 3 OpenStreetMap]
  const RT_KEY = 'myMapRouteMileMarkers', RT_CACHE = 'myMapRouteMMCache', RT_MIN_Z = 11, RT_SQ = 0.25, RT_PER_PASS = 8, RT_MAX_SHOWN = 300, RT_KEEP = 150, RT_DAYS = 30;
  const rt = { on: store.get(RT_KEY) === '1', rows: [], done: new Set(), busy: false, failed: false, shown: new Map(), ma: null, layer: L.layerGroup() };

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
    return `<div class="pop"><b>I-${esc(r[3])} \u00b7 Mile ${esc(milesText(r[2]))}</b><br>${esc(name)}<br><small>${r[0].toFixed(5)}, ${r[1].toFixed(5)}</small><br><small>${r[4] === 2 ? 'Mile point from MassDOT\u2019s own road records.' : r[4] ? 'Posted marker mapped in OpenStreetMap.' : 'Worked out along the road from OpenStreetMap, so it can be off a little from the posted sign.'}</small></div>`;
  }
  const hit = (bb, b) => bb && !(bb[2] < b.getSouth() || bb[0] > b.getNorth() || bb[3] < b.getWest() || bb[1] > b.getEast());
  async function getIndex() {
    if (st.index) return st.index;
    const r = await fetch('mm/index.json'); if (!r.ok) throw new Error('index ' + r.status);
    st.index = await r.json(); return st.index;
  }
  // Build 138: MassDOT's Massachusetts files ({ r: { road: [lat, lng, mile, ...] } }) as rows [lat, lng, mile, road, 2]
  const maWait = {}, maRows = {};
  function maFile(k) {
    if (maRows[k]) return Promise.resolve(maRows[k]);
    return maWait[k] || (maWait[k] = (async () => {
      try {
        const r = await fetch('mm/MA-' + k + '.json'); if (!r.ok) throw new Error('MA-' + k + ' ' + r.status);
        const j = await r.json(), out = [];
        for (const [road, a] of Object.entries((j && j.r) || {})) if (Array.isArray(a)) for (let i = 0; i + 2 < a.length; i += 3) if (isFinite(a[i]) && isFinite(a[i + 1]) && isFinite(a[i + 2])) out.push([+a[i], +a[i + 1], +a[i + 2], String(road), 2]);
        return (maRows[k] = out);
      } finally { delete maWait[k]; }
    })());
  }
  const pending = {};   // Build 137: a second ask for a state that's loading waits for it (the SOS card needs the rows)
  function loadState(code) {
    if (st.rows[code]) return Promise.resolve();
    if (pending[code]) return pending[code];
    st.loading.add(code);
    return (pending[code] = (async () => {
      try {
        if (code === 'MA') { try { st.rows.MA = (await maFile('I')).map(r => [r[0], r[1], r[2], r[3].replace(/^I-/, ''), 2]); return; } catch { } }   // Build 138: MassDOT, else the older file
        const r = await fetch('mm/' + code + '.json'); if (!r.ok) throw new Error(code + ' ' + r.status); st.rows[code] = await r.json();
      }
      finally { st.loading.delete(code); delete pending[code]; }
    })());
  }
  // Build 137 (SOS card): the nearest Interstate mile marker to a spot, within about a mile, whether or not the layer is on.
  // Reads the same files kept with the map (so it works offline once they've been opened, or from the phone's copy).
  // Build 138: in Massachusetts it reads MassDOT's files, US and state routes too (src 'MassDOT'), and anywhere else the
  // US and state route markers already loaded from OpenStreetMap count as well. label is the road as it's said: I-90, US 20, Route 2.
  async function nearest(lat, lng, maxM = 1600) {
    const idx = await getIndex(), d = 0.03;
    const codes = Object.keys(idx.states).filter(c => { const bb = idx.states[c].bbox; return idx.states[c].n && bb && lat >= bb[0] - d && lat <= bb[2] + d && lng >= bb[1] - d && lng <= bb[3] + d; });
    await Promise.all(codes.map(c => loadState(c).catch(() => { })));
    const lists = codes.map(c => [c, st.rows[c] || [], true]);   // [state, rows, Interstate?]
    if (codes.includes('MA')) { try { lists.push(['MA', await maFile('R'), false]); } catch { } }
    lists.push(['', rt.rows, false]);
    const here = L.latLng(lat, lng); let best = null;
    for (const [c, rows, inter] of lists) for (const r of rows) {
      if (Math.abs(r[0] - lat) > 0.03 || Math.abs(r[1] - lng) > 0.04) continue;
      const m = map.distance(here, [r[0], r[1]]); if (!best || m < best.m) best = { m, r, c, inter };
    }
    if (!best || best.m > maxM) return null;
    const U = window.MT_UNITS, r = best.r, inter = best.inter;
    const name = best.c ? (idx.states[best.c] && idx.states[best.c].name) || best.c : (r[5] || '');
    const road = String(r[3] || '');
    return { road, label: inter ? 'I-' + road : (road || 'Mile Marker'),   // review: never call a roadless marker an Interstate
      interstate: inter, mile: milesText(r[2]), state: name, posted: !!r[4], src: r[4] === 2 ? 'MassDOT' : 'OpenStreetMap', m: best.m, far: best.m > 400 && U ? `${U.dist(best.m)}` : '' };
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
    const b = map.getBounds().pad(0.1), z = map.getZoom(), every = z >= ALL_Z ? 0 : 5, keep = new Set();
    let count = 0;
    for (const code of Object.keys(st.rows)) {
      const bb = st.index && st.index.states[code] && st.index.states[code].bbox; if (!hit(bb, b)) continue;
      for (const r of st.rows[code]) {
        if (count >= MAX_SHOWN) break;
        if (every && (r[2] % every !== 0)) continue;
        if (r[4] === 2 && z < 14 && r[2] % 1 !== 0) continue;   // Build 138: MassDOT's 0.2-mile points only from zoom 14, whole miles before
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
  .mm-long .mm-n { font-size:10.5px; }
  /* Build 138: US and state route markers carry the road's short name on top instead of the state's shape */
  .mm-rd { font:800 8.5px/15px system-ui, sans-serif; letter-spacing:-.2px; white-space:nowrap; max-width:28px; overflow:hidden; }`;
  document.head.appendChild(css);
  apply();
  // ---------- Build 138: US and State Mile Markers ----------
  const rtBtn = document.createElement('button');
  rtBtn.type = 'button'; rtBtn.id = 'mmRtBtn'; rtBtn.setAttribute('aria-pressed', 'false');
  rtBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="6" y="2" width="12" height="20" rx="2" fill="' + GREEN + '" stroke="#fff" stroke-width="1.5"/><path d="M8.5 6.5h7M8.5 9.5h7" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M9.5 15h5M9.5 18h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg></span>';
  rtBtn.appendChild(document.createTextNode('US and State Mile Markers'));
  rtBtn.title = 'Mile markers on US and state highways: MassDOT\u2019s in Massachusetts, OpenStreetMap\u2019s elsewhere';
  rtBtn.addEventListener('click', e => { e.stopPropagation(); rtSetOn(!rt.on, true); });
  btn.after(rtBtn);
  const MA_BOX = [41.2, -73.55, 42.9, -69.9];   // MassDOT's file covers this box (it takes in Rhode Island too; only rows from the file are MassDOT's)
  const inBox = (bb, b) => !(bb[2] < b.getSouth() || bb[0] > b.getNorth() || bb[3] < b.getWest() || bb[1] > b.getEast());
  // the short road name on top of the sign: US 20 -> US20, Route 2 -> RT2, NH 101 -> NH101
  const shortRoad = road => String(road || '').replace(/^Route\s*/i, 'RT').replace(/\s+/g, '').slice(0, 6);
  function rtIcon(r) {
    const d = document.createElement('div'); d.className = 'mm-sign mm-rt';
    const top = document.createElement('b'); top.className = 'mm-rd'; top.textContent = shortRoad(r[3]) || 'MM';
    const n = document.createElement('b'); n.className = 'mm-n'; const t = milesText(r[2]); n.textContent = t; if (t.length > 3) d.classList.add('mm-long');
    d.append(top, n);
    return L.divIcon({ className: 'mm-ic', html: d, iconSize: [30, 42], iconAnchor: [15, 42], popupAnchor: [0, -40] });
  }
  function rtPopup(r) {
    const w = document.createElement('div'); w.className = 'pop';
    const h = document.createElement('b'); h.textContent = (r[3] ? r[3] + ' \u00b7 ' : '') + 'Mile ' + milesText(r[2]);
    const ll = document.createElement('small'); ll.textContent = r[0].toFixed(5) + ', ' + r[1].toFixed(5);
    const src = document.createElement('small'); src.textContent = r[4] === 2 ? 'Mile point from MassDOT\u2019s own road records (Massachusetts).' : 'Mile marker mapped in OpenStreetMap.';
    w.append(h, document.createElement('br'));
    if (r[4] === 2) { const s = document.createElement('span'); s.textContent = 'Massachusetts'; w.append(s, document.createElement('br')); }
    w.append(ll, document.createElement('br'), src);
    return w;
  }
  // kept on this phone: the squares already asked, so a drive back the same way asks nothing (30 days, the newest 150)
  function rtCacheRead() {
    let c = {}; try { c = JSON.parse(store.get(RT_CACHE) || '{}') || {}; } catch { c = {}; }
    const old = Date.now() - RT_DAYS * 864e5;
    for (const [k, v] of Object.entries(c)) {
      if (!Array.isArray(v) || !(v[0] > old) || !Array.isArray(v[1])) continue;
      rt.done.add(k); v[1].forEach(r => { if (Array.isArray(r) && isFinite(r[0]) && isFinite(r[1]) && isFinite(r[2])) rt.rows.push([+r[0], +r[1], +r[2], String(r[3] || ''), 3]); });
    }
    return c;
  }
  const rtCache = rtCacheRead();
  function rtCacheSave(k, rows) {
    rtCache[k] = [Date.now(), rows.map(r => [r[0], r[1], r[2], r[3]])];
    const keys = Object.keys(rtCache).sort((a, b) => rtCache[b][0] - rtCache[a][0]); keys.slice(RT_KEEP).forEach(x => delete rtCache[x]);
    if (!store.set(RT_CACHE, JSON.stringify(rtCache))) { keys.slice(RT_KEEP / 2).forEach(x => delete rtCache[x]); store.set(RT_CACHE, JSON.stringify(rtCache)); }
  }
  const sqKey = (i, j) => i + '/' + j;
  function rtSquares() {
    const b = map.getBounds(), out = [];
    for (let i = Math.floor(b.getSouth() / RT_SQ); i <= Math.floor(b.getNorth() / RT_SQ); i++)
      for (let j = Math.floor(b.getWest() / RT_SQ); j <= Math.floor(b.getEast() / RT_SQ); j++) out.push([i, j]);
    const c = map.getCenter();
    return out.sort((p, q) => Math.hypot(p[0] + 0.5 - c.lat / RT_SQ, p[1] + 0.5 - c.lng / RT_SQ) - Math.hypot(q[0] + 0.5 - c.lat / RT_SQ, q[1] + 0.5 - c.lng / RT_SQ));
  }
  // a mile number from the marker's tags: distance=12.4 (or "12.4 mi"); kilometre posts are left out
  function mileOf(t) {
    const v = String(t.distance || '').trim(); if (!v || /km/i.test(v)) return null;
    const m = v.match(/^(\d+(?:\.\d+)?)/); return m ? Math.round(+m[1] * 10) / 10 : null;
  }
  // a marker the Interstate switch (or MassDOT's file) already has close by is left out, so nothing shows twice
  function dupe(lat, lng, mile) {
    const near = (rows, metres, sameMile) => rows.some(r => Math.abs(r[0] - lat) < 0.01 && Math.abs(r[1] - lng) < 0.013 && (!sameMile || Math.abs(r[2] - mile) < 1) && map.distance([lat, lng], [r[0], r[1]]) < metres);
    if (rt.ma && near(rt.ma, 300, false)) return true;
    for (const rows of Object.values(st.rows)) if (near(rows, 400, true)) return true;
    return false;
  }
  function rtParse(els) {
    const out = [];
    for (const el of els || []) {
      if (!el || el.type !== 'node' || !isFinite(el.lat) || !isFinite(el.lon)) continue;
      const t = el.tags || {}; if (t.highway !== 'milestone') continue;
      const mile = mileOf(t); if (mile == null) continue;
      const road = String(t.ref || t['highway:ref'] || t['route_ref'] || '').split(';')[0].trim().slice(0, 12);
      if (/^I[- ]?\d/i.test(road)) continue;   // Interstates are the other switch's
      if (dupe(el.lat, el.lon, mile)) continue;
      out.push([Math.round(el.lat * 1e5) / 1e5, Math.round(el.lon * 1e5) / 1e5, mile, road, 3]);
    }
    return out;
  }
  async function rtLoad() {
    if (!rt.on || !allowed() || rt.busy || document.hidden || map.getZoom() < RT_MIN_Z) return;
    rt.busy = true;
    try {
      const b = map.getBounds().pad(0.2);
      if (inBox(MA_BOX, b) && !rt.ma) { try { rt.ma = await maFile('R'); } catch { rt.ma = null; } }
      // the Interstate rows for the states in view, so their markers aren't drawn twice
      try { const idx = await getIndex(); await Promise.all(Object.keys(idx.states).filter(c => idx.states[c].n && hit(idx.states[c].bbox, b)).map(c => loadState(c).catch(() => { }))); } catch { }
      rtDraw();
      if (typeof app.overpassJSON === 'function' && navigator.onLine !== false) {
        const todo = rtSquares().filter(([i, j]) => !rt.done.has(sqKey(i, j))).slice(0, RT_PER_PASS);
        for (const [i, j] of todo) {
          if (!rt.on || !allowed() || document.hidden) break;
          const bb = [i * RT_SQ, j * RT_SQ, (i + 1) * RT_SQ, (j + 1) * RT_SQ].map(v => +v.toFixed(4)).join(',');
          const jn = await app.overpassJSON(`[out:json][timeout:25];node["highway"="milestone"](${bb});out;`);
          const rows = rtParse(jn && jn.elements);
          rt.rows.push(...rows); rt.done.add(sqKey(i, j)); rtCacheSave(sqKey(i, j), rows);
          rtDraw();
        }
      }
      rt.failed = false;
    } catch { if (!rt.failed) toast('US and State Mile Markers couldn\u2019t load just now. Move the map to try again.', 3000); rt.failed = true; }
    rt.busy = false;
    rtDraw();
  }
  function rtDraw() {
    const z = map.getZoom(), show = rt.on && allowed() && z >= RT_MIN_Z;
    if (!show) { rt.layer.clearLayers(); rt.shown.clear(); map.removeLayer(rt.layer); return; }
    if (!map.hasLayer(rt.layer)) rt.layer.addTo(map);
    // zoom 11: every fifth mile; 12 and 13: every mile; 14 and closer: every marker. Signs closer than about 36 px to one already drawn wait for a closer zoom.
    const b = map.getBounds().pad(0.1), every = z >= 14 ? 0 : z >= 12 ? 1 : 5, keep = new Set(), cells = new Set();
    let count = 0;
    for (const rows of [rt.ma && inBox(MA_BOX, b) ? rt.ma : [], rt.rows]) for (const r of rows) {
      if (count >= RT_MAX_SHOWN) break;
      if (every && Math.abs(r[2] / every - Math.round(r[2] / every)) > 1e-6) continue;
      if (!b.contains([r[0], r[1]])) continue;
      const p = map.latLngToContainerPoint([r[0], r[1]]), cell = Math.round(p.x / 36) + ',' + Math.round(p.y / 36);
      if (cells.has(cell)) continue; cells.add(cell);
      const k = r.slice(0, 4).join('|'); if (keep.has(k)) continue; keep.add(k); count++;
      if (!rt.shown.has(k)) rt.shown.set(k, L.marker([r[0], r[1]], { icon: rtIcon(r), pane: 'mm', keyboard: false, title: `${r[3] ? r[3] + ' ' : ''}mile ${milesText(r[2])}` }).bindPopup(() => rtPopup(r)).addTo(rt.layer));
    }
    for (const [k, m] of rt.shown) if (!keep.has(k)) { rt.layer.removeLayer(m); rt.shown.delete(k); }
  }
  function rtApply() {
    rtBtn.hidden = !allowed(); rtBtn.setAttribute('aria-pressed', String(rt.on));
    rtDraw(); if (rt.on) rtLoad();
  }
  function rtSetOn(on, say) {
    rt.on = on; store.set(RT_KEY, on ? '1' : '0'); rtApply();
    if (say) toast(on ? (map.getZoom() < RT_MIN_Z ? 'US and State Mile Markers on. Zoom in on a highway to see them.' : 'US and State Mile Markers on.') : 'US and State Mile Markers off', 2800);
  }
  map.on('moveend', rtApply);
  document.addEventListener('mapthis316:map', () => setTimeout(rtApply, 0));
  rtApply();
  app.mileMarkers = { setOn, load, layer, nearest, rtSetOn, rtLoad, routeLayer: rt.layer, get routeOn() { return rt.on; }, get routeRows() { return rt.rows; }, get on() { return st.on; }, get index() { return st.index; }, get rows() { return st.rows; } };
})();
