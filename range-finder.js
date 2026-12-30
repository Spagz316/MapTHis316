// MapTHis316 add-on: Range Finder (Build 139, MJ's Build 9 from plan Build A-2). MJ (Dec 18): "distance or drive time,
// area reachable on real roads; merges Nearby + Corridor; no Google". It sits in More > Places, where Nearby Places used to be.
// - Pick where to start (My Location, Map Center, a spot you tap, or the last search result), By Time (5 to 60 minutes) or
//   By Distance (in miles or km, per Units), and how you're going (Car, Truck on the trucking map, Bike, Walk).
// - The area you can reach on real roads is shaded on the map. It comes from Valhalla's isochrone on the free FOSSGIS
//   servers the truck routes already use (no key, no Google). By Distance asks Valhalla for road-distance contours; when the
//   service is busy or can't answer, a plain circle shows instead, clearly labeled Straight-Line Radius.
// - Then search the Nearby kinds inside that area (the same kinds, icons and OpenStreetMap search as Nearby); only places
//   inside the shape are listed, nearest first.
// - Battery and data: nothing polls. One request per change; a newer change aborts the older request.
// - Text from the services goes on screen with textContent only.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const $ = id => document.getElementById(id);
  const toast = app.toast || (() => { });
  const U = () => window.MT_UNITS;
  const ISO_URL = 'https://valhalla1.openstreetmap.de/isochrone';
  const KEY = 'myMapRange';
  const TIMES = [5, 10, 15, 20, 30, 45, 60];
  const DISTS = [1, 2, 5, 10, 25];   // in miles or km, per Units
  const MODES = [['auto', 'Car'], ['bicycle', 'Bike'], ['pedestrian', 'Walk'], ['truck', 'Truck']];
  const MPH = { auto: 30, truck: 25, bicycle: 10, pedestrian: 3 };   // for the straight-line estimate when the service can't answer
  const MI_M = 1609.344;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const saved = (() => { try { return JSON.parse(store.get(KEY) || '{}') || {}; } catch { return {}; } })();
  const st = {
    by: saved.by === 'dist' ? 'dist' : 'time', min: TIMES.includes(saved.min) ? saved.min : 15, dist: DISTS.includes(saved.dist) ? saved.dist : 5,
    mode: ['auto', 'bicycle', 'pedestrian', 'truck'].includes(saved.mode) ? saved.mode : null,
    from: 'me', at: null, picking: false, ctl: null, seq: 0, nearSeq: 0,
    polys: null, circle: null, straight: false, cat: '', items: []
  };
  const remember = () => store.set(KEY, JSON.stringify({ by: st.by, min: st.min, dist: st.dist, mode: st.mode }));
  const curMap = () => app.curMap || 'main';
  const modeNow = () => { const m = st.mode || (curMap() === 'trk' ? 'truck' : 'auto'); return m === 'truck' && curMap() !== 'trk' ? 'auto' : m; };

  // ---------- the panel ----------
  map.createPane('rangeArea').style.zIndex = 344;
  const layer = L.layerGroup().addTo(map), pins = L.layerGroup().addTo(map);
  const bar = document.createElement('div'); bar.id = 'rangebar'; bar.className = 'mt-trim'; bar.hidden = true; bar.setAttribute('aria-label', 'Range Finder');
  bar.innerHTML = `<div class="dh"><b id="rngTitle">Range Finder</b><button type="button" class="x" id="rngClose" aria-label="Close the Range Finder">&times;</button></div>
    <p class="rng-l">Start From</p><div class="chips" id="rngFrom" role="radiogroup" aria-label="Start From">
      <button type="button" data-f="me">My Location</button><button type="button" data-f="center">Map Center</button><button type="button" data-f="tap">Tap the Map</button><button type="button" data-f="pin">Search Result</button></div>
    <small class="mh">Where the area is measured from. Tap the Map lets you pick any spot.</small>
    <p class="rng-l">Measure</p><div class="chips" id="rngBy" role="radiogroup" aria-label="Measure">
      <button type="button" data-b="time">By Time</button><button type="button" data-b="dist">By Distance</button></div>
    <small class="mh">By Time shades how far you get in that many minutes; By Distance, that far along the roads.</small>
    <div class="chips" id="rngAmt" role="radiogroup" aria-label="How Far"></div>
    <p class="rng-l">Going By</p><div class="chips" id="rngMode" role="radiogroup" aria-label="Going By"></div>
    <small class="mh">How you\u2019re traveling. Truck keeps to roads your truck fits (trucking map only).</small>
    <p class="msg" id="rngMsg" hidden></p>
    <div id="rngNear" hidden><p class="rng-l">Find Inside the Area</p><div class="chips" id="rngCats"></div>
      <small class="mh">Shows only the places inside the shaded area, nearest first.</small>
      <p class="msg" id="rngNearMsg" hidden></p><ul id="rngList"></ul></div>
    <div class="rng-acts"><button type="button" id="rngClear">Clear</button></div>
    <small class="mh">Clear removes the shaded area and its places from the map.</small>
    <p class="attr">Reachable areas by Valhalla on FOSSGIS servers \u00b7 Places from OpenStreetMap contributors, via the Overpass API</p>`;
  (document.querySelector('.map-wrap') || $('map')?.parentNode || document.body).appendChild(bar);
  const css = document.createElement('style');
  css.textContent = `
  #rangebar { position:absolute; z-index:1000; left:12px; top:calc(70px + env(safe-area-inset-top)); width:min(400px, calc(100% - 72px));
    background:var(--bg); border-radius:14px; box-shadow:var(--shadow); padding:8px 12px; max-height:min(48vh, calc(100% - 210px)); overflow:auto; color:var(--ink); }
  /* kept to about half the screen, so the shaded area shows below it; the rest scrolls inside */
  #rangebar[hidden] { display:none; }
  body.recording #rangebar { top:calc(206px + env(safe-area-inset-top)); }
  #rangebar .dh { display:flex; align-items:center; gap:8px; }
  #rangebar .dh b { flex:1; font-size:16px; }
  #rangebar .x { width:36px; height:36px; border:0; border-radius:50%; background:none; font-size:22px; color:var(--muted); }
  #rangebar .rng-l { margin:6px 0 0; font-size:13px; font-weight:600; color:var(--muted); }
  #rangebar .chips { padding:4px 0 2px; }
  #rangebar .chips button { min-height:34px; padding:0 11px; border:1px solid var(--line); border-radius:18px; background:#fff; color:var(--ink); font-size:14px; outline:2px solid #1a73e8; outline-offset:-2px; }
  #rangebar .chips button[aria-pressed="true"], #rangebar .chips button[aria-checked="true"] { color:#0b57d0; background:#e8f0fe; font-weight:600; }
  #rangebar .chips button:disabled { opacity:.45; }
  #rangebar #rngCats button { display:inline-flex; align-items:center; gap:6px; padding-left:6px; }
  #rangebar .mh { display:block; font-size:12px; color:var(--muted); }
  #rangebar .msg { font-size:14px; color:var(--muted); margin:6px 0 2px; }
  #rangebar .attr { margin:8px 0 0; font-size:11px; color:var(--muted); }
  #rngList { list-style:none; margin:0; padding:0; }
  #rngList button { width:100%; display:flex; align-items:center; gap:10px; min-height:46px; padding:6px 4px; border:0; border-bottom:1px solid #f1f3f4; background:none; text-align:left; color:var(--ink); }
  #rngList .nm { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #rngList .ds { color:var(--muted); font-size:14px; }
  #rngList .dot { width:12px; height:12px; border-radius:50%; flex:none; }
  #rangebar .rng-acts { display:flex; justify-content:flex-end; margin-top:10px; }
  #rngClear { min-height:38px; padding:0 18px; border:2px solid #c5221f; border-radius:19px; background:#fff; color:#c5221f; font-weight:600; font-size:15px; }
  body.dark #rangebar .chips button { background:#303134; }
  body.dark #rangebar .chips button[aria-pressed="true"], body.dark #rangebar .chips button[aria-checked="true"] { color:#8ab4f8; background:#1f3a5f; }
  body.dark #rangebar .chips button { outline-color:#8ab4f8; }
  body.dark #rngClear { background:#303134; color:#f28b82; border-color:#f28b82; }
  body.dark #rngList button { border-bottom-color:#3c4043; }
  #menu #rangeBtn svg { color:#1a73e8; } body.dark #menu #rangeBtn svg { color:#8ab4f8; }
  .rng-lbl { background:none; border:0; }
  .rng-lbl span { display:inline-block; transform:translate(-50%, -50%); white-space:nowrap; padding:3px 8px; border-radius:10px; background:#fff; color:#0b57d0; font:600 13px/1.2 system-ui, sans-serif; outline:2px solid #1a73e8; outline-offset:-2px; box-shadow:0 1px 4px rgba(0,0,0,.25); }
  body.dark .rng-lbl span { background:#202124; color:#8ab4f8; outline-color:#8ab4f8; }
  body.rng-picking #map { cursor:crosshair; }`;
  document.head.appendChild(css);

  const msg = t => { const m = $('rngMsg'); m.textContent = t || ''; m.hidden = !t; };
  const nearMsg = t => { const m = $('rngNearMsg'); m.textContent = t || ''; m.hidden = !t; };
  const amtLabel = v => st.by === 'time' ? `${v} min` : `${v} ${U().du}`;
  const amtText = () => st.by === 'time' ? `${st.min} min` : `${st.dist} ${U().du}`;
  const modeWord = m => (MODES.find(x => x[0] === m) || [0, 'Car'])[1];
  const distKm = () => U().metric() ? st.dist : st.dist * MI_M / 1000;
  function paint() {
    $('rngFrom').querySelectorAll('[data-f]').forEach(b => { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(b.dataset.f === st.from)); if (b.dataset.f === 'pin') b.hidden = !app.tempLL && st.from !== 'pin'; });
    $('rngBy').querySelectorAll('[data-b]').forEach(b => { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(b.dataset.b === st.by)); });
    const vals = st.by === 'time' ? TIMES : DISTS, cur = st.by === 'time' ? st.min : st.dist;
    $('rngAmt').innerHTML = vals.map(v => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === cur}">${amtLabel(v)}</button>`).join('');
    const m = modeNow();
    $('rngMode').innerHTML = MODES.filter(([k]) => k !== 'truck' || curMap() === 'trk').map(([k, w]) => `<button type="button" role="radio" data-m="${k}" aria-checked="${k === m}">${w}</button>`).join('');
    const kinds = typeof app.nearKinds === 'function' ? app.nearKinds() : [], CATS = app.nearCats || {};
    $('rngCats').innerHTML = kinds.filter(k => CATS[k]).sort((a, b) => CATS[a].label.localeCompare(CATS[b].label))
      .map(k => `<button type="button" data-cat="${k}" aria-pressed="${k === st.cat}">${typeof app.nearIcon === 'function' ? app.nearIcon(k) : ''}<span>${CATS[k].label}</span></button>`).join('');
  }

  // ---------- where to start ----------
  // review: a map-center start is read once and kept, so fitting the view doesn't move it on the next pick
  const ctr = () => st.ctr || (st.ctr = map.getCenter());
  function startPoint() {
    if (st.from === 'me') { const ll = app.meLL; if (ll) return { at: L.latLng(ll), where: 'your location' }; return { at: ctr(), where: 'the map center', noMe: true }; }
    if (st.from === 'pin') { const ll = app.tempLL; if (ll) return { at: L.latLng(ll), where: 'the search result' }; return { at: ctr(), where: 'the map center' }; }
    if (st.from === 'tap' && st.at) return { at: st.at, where: 'the spot you tapped' };
    return { at: ctr(), where: 'the map center' };
  }

  // ---------- drawing ----------
  function clearShape() { layer.clearLayers(); st.polys = null; st.circle = null; st.straight = false; }
  function clearNear() { st.nearSeq++; pins.clearLayers(); st.items = []; st.cat = ''; $('rngList').innerHTML = ''; nearMsg(''); }
  function originDot(at) {
    L.circleMarker(at, { radius: 7, color: '#fff', weight: 3, fillColor: '#0b57d0', fillOpacity: 1, interactive: false, pmIgnore: true, pane: 'rangeArea' }).addTo(layer);
  }
  function drawPolys(fc, at) {
    clearShape();
    const polys = [];
    (fc.features || []).forEach(f => { const g = f && f.geometry; if (!g) return;
      if (g.type === 'Polygon') polys.push(g.coordinates);
      else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => polys.push(p)); });
    if (!polys.length) return false;
    st.polys = polys;
    const lls = polys.map(p => p.map(r => r.map(([x, y]) => [y, x])));
    L.polygon(lls, { pane: 'rangeArea', color: '#1a73e8', weight: 3, opacity: .9, fillColor: '#1a73e8', fillOpacity: .16, interactive: false, pmIgnore: true, className: 'rng-area' }).addTo(layer);
    originDot(at);
    return true;
  }
  function drawCircle(at, r) {
    clearShape();
    st.circle = { at, r }; st.straight = true;
    L.circle(at, { radius: r, pane: 'rangeArea', color: '#1a73e8', weight: 3, opacity: .9, dashArray: '10 8', fillColor: '#1a73e8', fillOpacity: .1, interactive: false, pmIgnore: true, className: 'rng-area rng-circle' }).addTo(layer);
    originDot(at);
    // the label sits on the ring's top edge
    const top = L.latLng(at.lat + r / 111320, at.lng);
    const icon = L.divIcon({ className: 'rng-lbl', iconSize: [0, 0], html: '<span>Straight-Line Radius</span>' });
    L.marker(top, { icon, interactive: false, keyboard: false, pmIgnore: true }).addTo(layer);
  }
  const bounds = () => layer.getLayers().find(l => l.getBounds)?.getBounds();
  // the area fits in the part of the map below the panel
  function fit() {
    const b = bounds(); if (!b || !b.isValid()) return;
    const mr = map.getContainer().getBoundingClientRect(), top = bar.hidden ? 80 : Math.max(80, Math.min(mr.height * 0.6, bar.getBoundingClientRect().bottom - mr.top + 12));
    try { map.fitBounds(b, { paddingTopLeft: [20, top], paddingBottomRight: [20, 110], maxZoom: 15 }); } catch { }
  }

  // ---------- inside the shape ----------
  function inRing(x, y, ring) {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi)) c = !c;
    }
    return c;
  }
  function inside(ll) {
    if (st.circle) return st.circle.at.distanceTo(ll) <= st.circle.r;
    if (!st.polys) return false;
    return st.polys.some(p => inRing(ll.lng, ll.lat, p[0]) && !p.slice(1).some(h => inRing(ll.lng, ll.lat, h)));
  }

  // ---------- the reachable area ----------
  function costing(m) {
    if (m !== 'truck') return { costing: m };
    const v = typeof app.veh === 'function' ? app.veh() : null;
    if (!v) return { costing: 'truck' };
    return { costing: 'truck', costing_options: { truck: { height: +(+v.h).toFixed(2), width: +(+v.w).toFixed(2), length: +(+v.l).toFixed(1), weight: +(+v.wt).toFixed(2), axle_load: +(+v.ax).toFixed(2), hazmat: !!v.hz } } };
  }
  async function run() {
    if (st.ctl) { try { st.ctl.abort(); } catch { } }
    const seq = ++st.seq, m = modeNow(), { at, where, noMe } = startPoint();
    clearNear(); $('rngNear').hidden = true;
    const what = `${amtText()} by ${modeWord(m)}`;
    $('rngTitle').textContent = `Range Finder: ${what}`;
    msg(`Working out what you can reach from ${where}\u2026`);
    const contour = st.by === 'time' ? { time: st.min } : { distance: +distKm().toFixed(2) };
    const body = Object.assign({ locations: [{ lat: +at.lat.toFixed(6), lon: +at.lng.toFixed(6) }], contours: [contour], polygons: true, denoise: 0.3, generalize: 60 }, costing(m));
    const ctl = typeof AbortController === 'function' ? new AbortController() : null; st.ctl = ctl;
    const tm = ctl && setTimeout(() => ctl.abort(), 20000);
    let fc = null, why = 'busy';
    try {
      const r = await fetch(ISO_URL + '?json=' + encodeURIComponent(JSON.stringify(body)), { signal: ctl ? ctl.signal : undefined });
      let j = null; try { j = await r.json(); } catch { }
      if (r.ok && j && Array.isArray(j.features) && j.features.length) fc = j; else why = j && j.error_code ? 'cant' : 'busy';
    } catch (e) {
      if (seq !== st.seq) return;   // a newer change took over
      why = navigator.onLine === false ? 'offline' : 'busy';
    } finally { if (tm) clearTimeout(tm); }
    if (seq !== st.seq) return;
    st.ctl = null;
    if (fc && drawPolys(fc, at)) {
      $('rngTitle').textContent = `Range Finder: ${what}`;
      msg(`Shaded: where you can get ${st.by === 'time' ? 'within' : 'up to'} ${amtText()} by ${modeWord(m).toLowerCase()} on real roads from ${where}.${noMe ? ' Your location isn\u2019t known yet, so this starts at the map center.' : ''}`);
    } else {
      // the plain circle: By Distance uses the distance itself; By Time an estimate from a typical speed
      const r = st.by === 'dist' ? distKm() * 1000 : st.min / 60 * MPH[m] * MI_M;
      drawCircle(at, r);
      $('rngTitle').textContent = `Straight-Line Radius: ${st.by === 'dist' ? amtText() : `about ${U().dist ? U().dist(r) : Math.round(r) + ' m'}`}`;
      const head = why === 'offline' ? 'No signal right now, so' : why === 'cant' ? 'The free road-area service couldn\u2019t work this one out, so' : 'The free road-area service is busy right now, so';
      msg(`${head} this is a straight-line radius, not road ${st.by === 'time' ? 'time' : 'distance'}${st.by === 'time' ? ` (about ${U().speed(MPH[m])} ${U().su})` : ''}. Try again in a few minutes for the real area.`);
    }
    $('rngNear').hidden = false; paint();
    fit();
  }

  // ---------- Nearby inside the area ----------
  async function findInside(cat) {
    const CATS = app.nearCats || {}, c = CATS[cat]; if (!c || (!st.polys && !st.circle)) return;
    const seq = ++st.nearSeq; st.cat = cat; paint();
    pins.clearLayers(); st.items = []; $('rngList').innerHTML = '';
    const b = bounds(); if (!b) return;
    const { at } = st.circle ? { at: st.circle.at } : startPoint();
    const box = `(${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)});`;
    const query = `[out:json][timeout:25];(${(c.qs || [c.q]).map(q => q + box).join('')});out center 300;`;
    nearMsg(`Looking for ${c.label.toLowerCase()} inside the area\u2026`);
    let els = null;
    try { els = (await app.overpassJSON(query)).elements || []; }
    catch (e) {
      if (seq !== st.nearSeq) return;
      nearMsg(app.inClaude ? 'Nearby places work at your GitHub Pages address.' : 'The free map-data servers are busy right now. Try again in a few minutes.');
      return;
    }
    if (seq !== st.nearSeq) return;
    st.items = els.map(e => {
      const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon; if (lat == null || lng == null) return null;
      const t = e.tags || {}, ll = L.latLng(lat, lng);
      return { ll, name: String(t.name || t.brand || t.operator || c.label), addr: [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', '), d: at.distanceTo(ll) };
    }).filter(it => it && inside(it.ll)).sort((a, z) => a.d - z.d).slice(0, 60);
    if (!st.items.length) { nearMsg(`No ${c.label.toLowerCase()} places found inside the area.`); return; }
    nearMsg(`${st.items.length} inside the area, nearest first.`);
    const list = $('rngList'), fmt = app.fmtMi || (m => `${(m / MI_M).toFixed(1)} mi`);
    st.items.forEach((it, i) => {
      L.circleMarker(it.ll, { radius: 8, color: '#fff', weight: 2, fillColor: c.color, fillOpacity: 1, pmIgnore: true, className: 'rng-pin' }).on('click', () => pick(i)).addTo(pins);
      const li = document.createElement('li'), bt = document.createElement('button'); bt.type = 'button'; bt.dataset.n = i;
      const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = c.color;
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = it.name;
      const ds = document.createElement('span'); ds.className = 'ds'; ds.textContent = fmt(it.d);
      bt.append(dot, nm, ds); li.appendChild(bt); list.appendChild(li);
    });
  }
  function pick(i) { const it = st.items[i]; if (it && typeof app.tempPin === 'function') app.tempPin(it.ll, it.name, it.addr, Math.max(map.getZoom(), 16), it.addr); }

  // ---------- open, close, clear ----------
  function open() {
    if (typeof window.closePopups === 'function') { try { window.closePopups(); } catch { } } else { const m = $('menu'); if (m) m.hidden = true; }
    if (st.from === 'pin' && !app.tempLL) st.from = 'me';
    if (st.from === 'tap') st.from = 'me';
    bar.hidden = false; paint(); run();
  }
  function stopPick() { if (!st.picking) return; st.picking = false; document.body.classList.remove('rng-picking'); map.off('click', onPick); }
  function close() {
    stopPick();
    if (st.ctl) { try { st.ctl.abort(); } catch { } st.ctl = null; }
    st.seq++; clearNear(); clearShape(); bar.hidden = true; msg('');
  }
  function onPick(e) { stopPick(); st.at = e.latlng; st.from = 'tap'; paint(); run(); }
  $('rangeBtn').addEventListener('click', open);
  $('rngClose').onclick = close;
  $('rngClear').onclick = () => {
    st.ctr = null;
    stopPick(); if (st.ctl) { try { st.ctl.abort(); } catch { } st.ctl = null; }
    st.seq++; clearNear(); clearShape(); $('rngNear').hidden = true;
    $('rngTitle').textContent = 'Range Finder'; msg('Cleared. Pick a time or distance to shade a new area.'); paint();
  };
  $('rngFrom').onclick = e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    if (b.dataset.f === 'tap') {
      stopPick(); st.picking = true; document.body.classList.add('rng-picking');
      setTimeout(() => { if (st.picking) map.on('click', onPick); }, 0);
      msg('Tap the map where you want to start.'); return;
    }
    stopPick(); st.from = b.dataset.f; st.ctr = null; paint(); run();
  };
  $('rngBy').onclick = e => { const b = e.target.closest('[data-b]'); if (!b || b.dataset.b === st.by) return; st.by = b.dataset.b; remember(); paint(); run(); };
  $('rngAmt').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; const v = +b.dataset.v; if (st.by === 'time') st.min = v; else st.dist = v; remember(); paint(); run(); };
  $('rngMode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; st.mode = b.dataset.m; remember(); paint(); run(); };
  $('rngCats').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) findInside(b.dataset.cat); };
  $('rngList').onclick = e => { const b = e.target.closest('[data-n]'); if (b) pick(+b.dataset.n); };
  // another map: its own Nearby kinds and modes; the area stays until cleared
  document.addEventListener('mapthis316:map', () => { if (!bar.hidden) { clearNear(); paint(); } });
  if (U() && typeof U().on === 'function') U().on(() => { if (!bar.hidden) paint(); });

  // one menu at a time (one-menu.js) closes it through here; while you're picking a spot, the tap on the map that picks
  // it doesn't close the panel
  app.rangeFinder = { open, close, closeFromMenu: () => { if (st.picking) return; close(); }, inside, get state() { return st; } };
})();
