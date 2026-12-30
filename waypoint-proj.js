// MapTHis316 add-on: Waypoint Projection (Build 142). On the Land Nav & Trails Map, in Layers > Land Nav & Trails >
// Land Nav Tools. Pick a start (My Location, Map Center or a spot you tap), type a bearing in degrees and a distance (feet
// or miles, or metres or kilometres with Metric in Units), and tap Project: a pin drops where that bearing and distance
// land, with its coordinates in the format you picked for Live Coordinates (MGRS, UTM, decimal and the rest, coords.js).
// - Bearings are True (from true north). There is no magnetic option here (Azimuth has its own Declination setting), so the panel says so and asks
//   you to take your declination off a compass bearing first.
// - Worked out on the phone on a round Earth (great-circle), so it holds over long distances. No network calls.
// - Each projection adds a numbered pin (WP 1, WP 2...) and a dashed line from its start. Clear (red) removes them all.
//   Pins are for this visit only and aren't saved.
// - Battery: nothing runs in the background; the map is only listened to while you're tapping a start point.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const $ = id => document.getElementById(id);
  const toast = app.toast || (() => { });
  const U = () => window.MT_UNITS;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const KEY = 'myMapWproj';
  const EARTH = 6371008.8, RAD = Math.PI / 180, FT = 0.3048, MI = 1609.344;
  const UNIT_M = { ft: FT, mi: MI, m: 1, km: 1000 };
  const saved = (() => { try { return JSON.parse(store.get(KEY) || '{}') || {}; } catch { return {}; } })();
  const st = { from: 'me', at: null, picking: false, n: 0, pins: [] };
  const onAt = () => (app.curMap || 'main') === 'at';
  const metric = () => { const u = U(); return !!(u && u.metric && u.metric()); };

  // where a bearing (degrees from true north) and a distance (metres) from a start point land, on the sphere
  function project(from, brg, m) {
    const p1 = from.lat * RAD, l1 = from.lng * RAD, t = brg * RAD, d = m / EARTH;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t));
    const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return L.latLng(p2 / RAD, ((l2 / RAD + 540) % 360) - 180);
  }
  // coordinates in the format chosen for Live Coordinates (coords.js), or decimal degrees
  function coordText(ll) {
    const lc = app.liveCoords;
    try { if (lc && typeof lc.fmt === 'function') { const r = lc.fmt(ll, lc.state && lc.state.fmt); const s = (r || []).filter(Boolean).join(', '); if (s) return s; } } catch { }
    return `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`;
  }

  // ---------- the button (Layers > Land Nav & Trails > Land Nav Tools; menu-groups.js files it) ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'wprojBtn'; btn.className = 'shset';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="5" cy="19" r="2.6" fill="#1a73e8"/><path d="M6.8 17.2 16 8" stroke="#1a73e8" stroke-width="2" stroke-dasharray="2.6 2" stroke-linecap="round"/><path d="M18 2.5c-2.2 0-4 1.8-4 4 0 3 4 7 4 7s4-4 4-7c0-2.2-1.8-4-4-4Z" fill="#2e7d32"/><circle cx="18" cy="6.5" r="1.5" fill="#fff"/></svg></span><span>Waypoint Projection</span>';
  btn.title = 'Drop a pin a set bearing and distance from a start point';
  btn.addEventListener('click', e => { e.stopPropagation(); open(); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }

  // ---------- the panel ----------
  const bar = document.createElement('div');
  bar.id = 'wpbar'; bar.className = 'mt-trim'; bar.hidden = true; bar.setAttribute('aria-label', 'Waypoint Projection');
  bar.innerHTML = `<div class="dh"><b>Waypoint Projection</b><button type="button" class="x" id="wpClose" aria-label="Close Waypoint Projection">&times;</button></div>
    <p class="wp-l">Start From</p><div class="chips" id="wpFrom" role="radiogroup" aria-label="Start From">
      <button type="button" role="radio" data-f="me">My Location</button><button type="button" role="radio" data-f="center">Map Center</button><button type="button" role="radio" data-f="tap">Tap the Map</button></div>
    <small class="mh">Where the bearing and distance are measured from. Tap the Map lets you pick any spot.</small>
    <div class="wp-row"><label class="wp-f"><span class="wp-l">Bearing (Degrees True)</span><input id="wpBrg" type="number" inputmode="decimal" min="0" max="360" step="any" placeholder="0 to 360"></label>
      <label class="wp-f"><span class="wp-l">Distance</span><span class="wp-d"><input id="wpDist" type="number" inputmode="decimal" min="0" step="any" placeholder="How Far"><select id="wpUnit" aria-label="Distance Unit"></select></span></label></div>
    <small class="mh">Degrees clockwise from true north (90 is east). True north only, so take your declination off a compass bearing first.</small>
    <p class="msg" id="wpMsg" hidden></p>
    <div class="wp-acts"><button type="button" id="wpClear" class="bad">Clear</button><button type="button" id="wpGo" class="go">Project</button></div>
    <small class="mh wipe-note">Clear removes every projected waypoint from the map. It can\u2019t be undone.</small>`;
  (document.querySelector('.map-wrap') || $('map')?.parentNode || document.body).appendChild(bar);
  L.DomEvent.disableClickPropagation(bar);
  const css = document.createElement('style');
  css.textContent = `
  #wpbar { position:absolute; z-index:1000; left:12px; top:calc(70px + env(safe-area-inset-top)); width:min(400px, calc(100% - 72px));
    background-color:var(--bg, #fff); border-radius:14px; box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3)); padding:8px 12px; max-height:min(56vh, calc(100% - 210px)); overflow:auto; color:var(--ink, #202124);
    background-image:var(--mt-topo) !important; background-repeat:repeat !important; background-size:160px 60px !important; }
  body.dark #wpbar { background-image:var(--mt-topo-n) !important; }
  body.hivis #wpbar { background-image:none !important; }
  #wpbar[hidden] { display:none; }
  body.recording #wpbar { top:calc(206px + env(safe-area-inset-top)); }
  body:has(#btBar:not([hidden])) #wpbar { top:calc(136px + env(safe-area-inset-top)); }   /* below the Backtrack panel when both are up */
  #wpbar .dh { display:flex; align-items:center; gap:8px; }
  #wpbar .dh b { flex:1; font-size:16px; }
  #wpbar .x { width:36px; height:36px; border:0; border-radius:50%; background:none; font-size:22px; color:var(--muted, #5f6368); }
  #wpbar .wp-l { display:block; margin:6px 0 2px; font-size:13px; font-weight:600; color:var(--muted, #5f6368); }
  #wpbar .chips { padding:4px 0 2px; display:flex; flex-wrap:wrap; gap:6px; }
  #wpbar .chips button { min-height:34px; padding:0 11px; border:1px solid var(--line, #dadce0); border-radius:18px; background:#fff; color:var(--ink, #202124); font-size:14px; outline:2px solid #1a73e8; outline-offset:-2px; }
  #wpbar .chips button[aria-checked="true"] { color:#0b57d0; background:#e8f0fe; font-weight:600; }
  #wpbar .mh { display:block; font-size:12px; color:var(--muted, #5f6368); margin-bottom:4px; }
  #wpbar .wp-row { display:flex; gap:10px; flex-wrap:wrap; }
  #wpbar .wp-f { flex:1 1 140px; min-width:0; }
  #wpbar .wp-d { display:flex; gap:6px; }
  #wpbar input, #wpbar select { min-height:38px; box-sizing:border-box; border:1px solid var(--line, #dadce0); border-radius:10px; padding:0 8px; font-size:16px; background:#fff; color:var(--ink, #202124); outline:2px solid #1a73e8; outline-offset:-2px; }
  #wpbar input { width:100%; min-width:0; }
  #wpbar select { flex:none; }
  #wpbar .msg { font-size:14px; margin:6px 0 2px; color:var(--ink, #202124); overflow-wrap:anywhere; }
  #wpbar .wp-acts { display:flex; justify-content:flex-end; gap:10px; margin-top:8px; }
  #wpGo { min-height:38px; padding:0 20px; border:0; border-radius:19px; background:#1a73e8; color:#fff; font-weight:600; font-size:15px; }
  #wpClear { min-height:38px; padding:0 18px; border:2px solid #c5221f; border-radius:19px; background:#fff; color:#c5221f; font-weight:600; font-size:15px; }
  #wpbar .wipe-note { text-align:right; }
  body.dark #wpbar .chips button, body.dark #wpbar input, body.dark #wpbar select { background:#303134; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark #wpbar .chips button[aria-checked="true"] { color:#8ab4f8; background:#1f3a5f; }
  body.dark #wpClear { background:#303134; color:#f28b82; border-color:#f28b82; }
  body.wp-picking #map { cursor:crosshair; }
  .wp-pin { background:none; border:0; }
  .wp-pin span { display:inline-block; transform:translate(-50%, -100%); white-space:nowrap; padding:2px 7px; border-radius:10px; background:#fff; color:#0b57d0; font:700 12px/1.3 system-ui, sans-serif; outline:2px solid #1a73e8; outline-offset:-2px; box-shadow:0 1px 4px rgba(0,0,0,.3); }
  .wp-pin span::after { content:''; position:absolute; left:50%; bottom:-7px; margin-left:-5px; width:10px; height:10px; border-radius:50%; background:#2e7d32; border:2px solid #fff; box-sizing:border-box; }
  body.dark .wp-pin span { background:#202124; color:#8ab4f8; outline-color:#8ab4f8; }`;
  document.head.appendChild(css);

  const layer = L.layerGroup();
  const msg = t => { const m = $('wpMsg'); m.textContent = t || ''; m.hidden = !t; };
  function units() { return metric() ? [['m', 'm'], ['km', 'km']] : [['ft', 'ft'], ['mi', 'mi']]; }
  function paintUnits() {
    const sel = $('wpUnit'), list = units(), want = list.some(u => u[0] === sel.value) ? sel.value : list.some(u => u[0] === saved.unit) ? saved.unit : list[1][0];
    sel.innerHTML = list.map(([v, w]) => `<option value="${v}">${w}</option>`).join('');
    sel.value = want;
  }
  function paint() {
    $('wpFrom').querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.f === st.from)));
  }
  if (saved.brg != null && isFinite(saved.brg)) $('wpBrg').value = saved.brg;
  if (saved.dist != null && isFinite(saved.dist)) $('wpDist').value = saved.dist;
  paintUnits(); paint();

  // ---------- start point ----------
  function startPoint() {
    if (st.from === 'me') { const ll = app.meLL; return ll ? { at: L.latLng(ll), where: 'My Location' } : null; }
    if (st.from === 'tap') return st.at ? { at: st.at, where: 'the spot you tapped' } : null;
    return { at: map.getCenter(), where: 'the map center' };
  }
  function stopPick() { if (!st.picking) return; st.picking = false; document.body.classList.remove('wp-picking'); map.off('click', onPick); }
  // one-menu.js closes the open panel on a map tap; it runs first and leaves this panel open while picking, so picking
  // only ends after this tap has been seen by everyone
  function onPick(e) { map.off('click', onPick); st.at = e.latlng; st.from = 'tap'; paint(); msg(`Start: ${coordText(st.at)}`); setTimeout(stopPick, 0); }

  // ---------- project and clear ----------
  function go() {
    const brg = parseFloat(String($('wpBrg').value).replace(',', '.')), dv = parseFloat(String($('wpDist').value).replace(',', '.')), unit = $('wpUnit').value;
    if (!isFinite(brg) || brg < 0 || brg > 360) { msg('Type a bearing from 0 to 360 degrees.'); return null; }
    if (!isFinite(dv) || dv <= 0) { msg('Type how far, more than 0.'); return null; }
    const m = dv * (UNIT_M[unit] || 1);
    if (m > 20000000) { msg('That\u2019s farther than halfway around the Earth. Try a shorter distance.'); return null; }
    const s = startPoint();
    if (!s) { msg(st.from === 'me' ? 'Your location isn\u2019t known yet. Tap Recenter, or pick Map Center or Tap the Map.' : 'Tap Tap the Map, then tap the map where you want to start.'); return null; }
    store.set(KEY, JSON.stringify({ brg, dist: dv, unit }));
    const to = project(s.at, brg % 360, m), n = ++st.n, txt = coordText(to);
    const icon = L.divIcon({ className: 'wp-pin', iconSize: [0, 0], html: `<span>WP ${n}</span>` });
    const mk = L.marker(to, { icon, keyboard: true, pmIgnore: true, title: `Projected Waypoint ${n}` });
    const pop = document.createElement('div');
    const h = document.createElement('b'); h.textContent = `Projected Waypoint ${n}`;
    const c = document.createElement('div'); c.className = 'wp-c'; c.textContent = txt;
    const w = document.createElement('small'); w.textContent = `${Math.round(brg * 10) / 10}\u00b0 True, ${dv} ${unit} from ${s.where}`;
    pop.append(h, c, w);
    mk.bindPopup(pop);
    const ln = L.polyline([s.at, to], { color: '#1a73e8', weight: 3, opacity: .85, dashArray: '6 7', interactive: false, pmIgnore: true });
    const dot = L.circleMarker(s.at, { radius: 5, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1, interactive: false, pmIgnore: true });
    layer.addLayer(ln); layer.addLayer(dot); layer.addLayer(mk);
    st.pins.push({ n, from: s.at, to, brg, m, txt });
    if (!map.hasLayer(layer)) layer.addTo(map);
    msg(`WP ${n}: ${txt}`);
    try { if (!map.getBounds().pad(-0.1).contains(to)) map.fitBounds(L.latLngBounds([s.at, to]), { padding: [40, 40], maxZoom: 16 }); } catch { }
    return to;
  }
  async function clear() {
    if (st.pins.length > 1 && typeof app.confirmBox === 'function' && !(await app.confirmBox(`Clear all ${st.pins.length} projected waypoints? This can\u2019t be undone.`, 'Clear'))) return;   // Build 142: wipe-all asks first
    stopPick();
    layer.clearLayers(); st.pins = []; st.n = 0; st.at = null; if (st.from === 'tap') { st.from = 'me'; paint(); }
    msg('Cleared. Projected waypoints are gone from the map.');
  }

  // ---------- open and close ----------
  function open() {
    if (!onAt()) { toast('Waypoint Projection is on the Land Nav & Trails Map', 2600); return; }
    if (typeof window.closePopups === 'function') { try { window.closePopups(); } catch { } }
    paintUnits(); paint(); bar.hidden = false;
    if (!map.hasLayer(layer)) layer.addTo(map);
  }
  function close() { stopPick(); bar.hidden = true; }
  $('wpClose').onclick = e => { e.stopPropagation(); close(); };
  $('wpGo').onclick = e => { e.stopPropagation(); go(); };
  $('wpClear').onclick = e => { e.stopPropagation(); clear(); };
  $('wpFrom').onclick = e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    stopPick();
    if (b.dataset.f === 'tap') {
      st.picking = true; document.body.classList.add('wp-picking');
      setTimeout(() => { if (st.picking) map.on('click', onPick); }, 0);
      msg('Tap the map where you want to start.'); return;
    }
    st.from = b.dataset.f; paint(); msg('');
  };
  bar.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); go(); } });
  // the units changed: feet and miles or metres and kilometres
  document.addEventListener('mapthis316:units', paintUnits);
  // the pins belong to the Land Nav & Trails Map: they step off the map elsewhere and come back with it
  document.addEventListener('mapthis316:map', () => setTimeout(() => {
    if (onAt()) { if (st.pins.length && !map.hasLayer(layer)) layer.addTo(map); }
    else { close(); if (map.hasLayer(layer)) map.removeLayer(layer); }
  }, 0));

  // one menu at a time (one-menu.js) closes it through here; a tap on the map that picks the start doesn't close it
  app.wproj = { open, close, closeFromMenu: () => { if (st.picking) return; close(); }, project, go, clear, coordText, get state() { return st; }, _layer: layer };
})();
