// MapTHis316 add-on: Indoor Maps (Build 130, MJ Dec 24). Floor plans inside the buildings OpenStreetMap has mapped
// inside (some malls, airports and hospitals): rooms, corridors and areas with their names, and shops and other places
// tagged with a floor, one floor at a time with a small floor picker. Nothing from Google.
// A switch in Layers > Land Areas, off to start (myMapIndoor), on every map but Land Nav & Trails (outdoors only).
// Only while it's on and you're zoomed in to 17 or closer: the area in view is asked for once through the map's own
// Overpass servers (at most one ask at a time, a few seconds apart) and kept for the visit. Nothing runs while it's off.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L || !app.overpassJSON) return;
  const { map, store } = app, toast = app.toast || (() => { });
  const KEY = 'myMapIndoor', LVL_KEY = 'myMapIndoorLevel', MIN_Z = 17, CELL = 0.004, GAP = 3000, MAX_CELLS = 80;
  const st = { on: store.get(KEY) === '1', cells: new Map(), feats: new Map(), busy: false, lastAsk: 0, level: store.get(LVL_KEY) || null, told: false, failed: false, waitT: null };
  const allowed = () => (app.curMap || 'main') !== 'at';
  const active = () => st.on && allowed();
  if (!map.getPane('indoor')) { map.createPane('indoor').style.zIndex = 380; }
  const layer = L.layerGroup();

  // ---------- the switch ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'indoorBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="2.5" y="3.5" width="19" height="17" rx="2" fill="#fff8e1" stroke="#6d4c41" stroke-width="1.8"/><path d="M11 3.5v7H2.5M11 14v6.5M15 10.5h6.5M15 10.5V14" fill="none" stroke="#6d4c41" stroke-width="1.8"/><circle cx="17.5" cy="16.5" r="1.8" fill="#1a73e8"/></svg></span>Indoor Maps<small class="mh">Floor plans inside some malls, airports and hospitals, where mapped. Zoom in close and pick a floor.</small>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);

  // ---------- the floor picker ----------
  const picker = document.createElement('div');
  picker.id = 'indoorFloors'; picker.className = 'mt-trim'; picker.hidden = true; picker.setAttribute('role', 'radiogroup'); picker.setAttribute('aria-label', 'Floor');
  document.body.appendChild(picker);
  L.DomEvent.disableClickPropagation(picker);
  picker.addEventListener('click', e => { const b = e.target.closest('button[data-lv]'); if (!b) return; st.level = b.dataset.lv; store.set(LVL_KEY, st.level); draw(); });

  // ---------- levels: "0", "1;2", "-1", "0-2", "0.5" ----------
  function levels(v) {
    const out = new Set();
    String(v || '').split(';').forEach(p => {
      p = p.trim(); if (!p) return;
      const r = p.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
      if (r) { const a = +r[1], b = +r[2]; if (Number.isInteger(a) && Number.isInteger(b) && Math.abs(b - a) <= 20) for (let k = Math.min(a, b); k <= Math.max(a, b); k++) out.add(String(k)); return; }
      if (/^-?\d+(?:\.\d+)?$/.test(p)) out.add(String(+p));
    });
    return [...out];
  }
  const lvName = l => l === '0' ? 'G' : l;   // the ground floor shows as G

  // ---------- asking OpenStreetMap ----------
  const cellOf = (lat, lng) => Math.floor(lat / CELL) + ':' + Math.floor(lng / CELL);
  function wantCells() {
    const b = map.getBounds().pad(0.1), out = [];
    for (let y = Math.floor(b.getSouth() / CELL); y <= Math.floor(b.getNorth() / CELL); y++) for (let x = Math.floor(b.getWest() / CELL); x <= Math.floor(b.getEast() / CELL); x++) out.push([y, x]);
    return out;
  }
  async function load() {
    if (!active() || map.getZoom() < MIN_Z || document.hidden) return;
    if (st.busy) { st.again = true; return; }   // a pan during a request is picked up after it
    const wait = st.lastAsk + GAP - Date.now();
    if (wait > 0) { clearTimeout(st.waitT); st.waitT = setTimeout(() => { st.waitT = null; load(); }, wait); return; }   // one ask a few seconds apart (stops when off)
    const miss = wantCells().filter(([y, x]) => !st.cells.has(y + ':' + x));
    if (!miss.length) { draw(); return; }
    const s = Math.min(...miss.map(c => c[0])) * CELL, n = (Math.max(...miss.map(c => c[0])) + 1) * CELL, w = Math.min(...miss.map(c => c[1])) * CELL, e = (Math.max(...miss.map(c => c[1])) + 1) * CELL;
    const bb = [s, w, n, e].map(v => v.toFixed(5)).join(',');
    st.busy = true; st.lastAsk = Date.now();
    try {
      const j = await app.overpassJSON(`[out:json][timeout:25];(nwr["indoor"~"^(room|area|corridor|level)$"](${bb});nwr["level"]["shop"](${bb});nwr["level"]["amenity"](${bb}););out geom;`);
      if (st.cells.size > MAX_CELLS) { st.cells.clear(); st.feats.clear(); }
      miss.forEach(([y, x]) => st.cells.set(y + ':' + x, 1));
      (j.elements || []).forEach(add);
      st.failed = false; st.failTold = false;
    } catch { st.failed = true; if (active() && !st.failTold) { st.failTold = true; toast('Indoor maps couldn\u2019t load just now. Move the map to try again.', 3000); } }
    finally { st.busy = false; }
    draw();
    if (active() && !st.failed && !st.told && !inView().length) { st.told = true; toast('No indoor maps here. Only some malls, airports and hospitals are mapped inside.', 3600); }
    if (st.again) { st.again = false; load(); }
  }
  function add(el) {
    const k = el.type + el.id; if (st.feats.has(k)) return;
    const t = el.tags || {}, lv = levels(t.level || t['level:ref'] || t['repeat_on']);
    let geo = null, center = null;
    if (el.type === 'node' && isFinite(el.lat)) center = [el.lat, el.lon];
    else if (el.type === 'way' && el.geometry && el.geometry.length > 2) geo = [el.geometry.filter(Boolean).map(g => [g.lat, g.lon])];
    else if (el.type === 'relation' && el.members) geo = el.members.filter(m => m.role !== 'inner' && m.geometry && m.geometry.length > 2).map(m => m.geometry.filter(Boolean).map(g => [g.lat, g.lon]));
    if (geo && !geo.length) geo = null;
    if (!geo && !center && el.bounds) center = [(el.bounds.minlat + el.bounds.maxlat) / 2, (el.bounds.minlon + el.bounds.maxlon) / 2];
    if (!geo && !center) return;
    const kind = t.indoor || (t.shop ? 'shop' : t.amenity ? 'amenity' : 'area');
    const bounds = geo ? L.latLngBounds(geo.flat()) : L.latLngBounds([center, center]);
    st.feats.set(k, { kind, lv, name: t.name || t.ref || '', geo, center: center || bounds.getCenter(), bounds, area: !!geo });
  }
  const inView = () => { const b = map.getBounds(); return [...st.feats.values()].filter(f => b.intersects(f.bounds)); };

  // ---------- drawing ----------
  const STYLE = {
    level: { color: '#5d4037', weight: 2.5, fill: false },
    room: { color: '#8d6e63', weight: 1.4, fillColor: '#fff3e0', fillOpacity: .92 },
    corridor: { color: '#b0bec5', weight: 1, fillColor: '#eceff1', fillOpacity: .9 },
    area: { color: '#90a4ae', weight: 1, fillColor: '#e3f2fd', fillOpacity: .85 },
    shop: { color: '#8d6e63', weight: 1.4, fillColor: '#ffe0b2', fillOpacity: .92 },
    amenity: { color: '#8d6e63', weight: 1.4, fillColor: '#e8f5e9', fillOpacity: .92 } };
  const NIGHT = { level: { color: '#bcaaa4' }, room: { color: '#a1887f', fillColor: '#3e2f2a' }, corridor: { color: '#546e7a', fillColor: '#263238' },
    area: { color: '#546e7a', fillColor: '#1c2a38' }, shop: { color: '#a1887f', fillColor: '#4e342e' }, amenity: { color: '#81c784', fillColor: '#1b3a24' } };
  function draw() {
    layer.clearLayers();
    const show = active() && map.getZoom() >= MIN_Z;
    if (!show) { map.removeLayer(layer); picker.hidden = true; return; }
    layer.addTo(map);
    const feats = inView(), lvs = [...new Set(feats.flatMap(f => f.lv))].sort((a, b) => +b - +a);
    if (!lvs.length) { picker.hidden = true; return; }
    if (!lvs.includes(st.level)) st.level = lvs.includes('0') ? '0' : lvs[lvs.length - 1];
    picker.innerHTML = lvs.map(l => `<button type="button" role="radio" data-lv="${app.esc ? app.esc(l) : l}" aria-checked="${l === st.level}" aria-label="Floor ${app.esc ? app.esc(lvName(l)) : lvName(l)}">${app.esc ? app.esc(lvName(l)) : lvName(l)}</button>`).join('');
    picker.hidden = false;
    const night = document.body.classList.contains('dark'), labels = map.getZoom() >= 18 ? 160 : 60;
    let nLab = 0;
    // a feature with no floor of its own (like a building's outline marked as a level) shows on every floor
    feats.filter(f => !f.lv.length || f.lv.includes(st.level))
      .sort((a, b) => (a.kind === 'level' ? 0 : a.kind === 'corridor' ? 1 : a.kind === 'area' ? 2 : 3) - (b.kind === 'level' ? 0 : b.kind === 'corridor' ? 1 : b.kind === 'area' ? 2 : 3))
      .forEach(f => {
        const s = Object.assign({}, STYLE[f.kind] || STYLE.area, night ? NIGHT[f.kind] || NIGHT.area : {}, { pane: 'indoor', interactive: false, pmIgnore: true });
        if (f.geo) L.polygon(f.geo, s).addTo(layer);
        else L.circleMarker(f.center, { pane: 'indoor', radius: 4, color: '#fff', weight: 1.5, fillColor: f.kind === 'shop' ? '#e65100' : '#1a73e8', fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(layer);
        if (f.name && f.kind !== 'level' && f.kind !== 'corridor' && nLab < labels) {
          nLab++;
          L.marker(f.center, { pane: 'indoor', interactive: false, keyboard: false, pmIgnore: true, icon: L.divIcon({ className: f.area ? 'in-lbl' : 'in-lbl in-pt', iconSize: [0, 0], html: `<span>${app.esc ? app.esc(f.name) : f.name}</span>` }) }).addTo(layer);
        }
      });
  }

  // ---------- on and off ----------
  function onMove() { if (!active()) return; if (map.getZoom() >= MIN_Z) load(); draw(); }
  let hooked = false;
  function apply() {
    btn.hidden = !allowed(); btn.setAttribute('aria-pressed', String(st.on));
    const want = active();
    if (want && !hooked) { map.on('moveend', onMove); hooked = true; }
    if (!want && hooked) { map.off('moveend', onMove); hooked = false; clearTimeout(st.waitT); st.waitT = null; }
    draw(); if (want) load();
  }
  function setOn(v, say) {
    st.on = v; store.set(KEY, v ? '1' : '0'); if (v) st.told = false; apply();
    if (say) toast(v ? (map.getZoom() < MIN_Z ? 'Indoor Maps on. Zoom in close on a mall, airport or hospital to see its floors.' : 'Indoor Maps on.') : 'Indoor Maps off', 3000);
  }
  document.addEventListener('mapthis316:map', () => setTimeout(apply, 0));
  let wasDark = document.body.classList.contains('dark');   // night colours: redrawn only when Night Mode flips
  new MutationObserver(() => { const d = document.body.classList.contains('dark'); if (d === wasDark) return; wasDark = d; if (active() && !picker.hidden) draw(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  apply();

  const css = document.createElement('style');
  css.textContent = `
  #indoorFloors { position:absolute; z-index:1000; right:10px; top:calc(170px + env(safe-area-inset-top)); display:flex; flex-direction:column; gap:2px; padding:4px;
    background:var(--bg, #fff); border-radius:12px; box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); max-height:46vh; overflow:auto; }
  #indoorFloors[hidden] { display:none; }
  #indoorFloors button { min-width:38px; height:34px; border:0; border-radius:8px; background:transparent; color:var(--ink, #202124); font:700 14px/1 system-ui, sans-serif; }
  #indoorFloors button[aria-checked="true"] { background:#1a73e8; color:#fff; }
  body.dark #indoorFloors button[aria-checked="true"] { background:#8ab4f8 !important; color:#0b1a33 !important; }
  .in-lbl { background:none; border:0; }
  .in-lbl span { position:absolute; transform:translate(-50%, -50%); white-space:nowrap; font:600 11px/1.2 system-ui, sans-serif; color:#3e2723; text-shadow:0 0 2px #fff, 0 0 2px #fff; pointer-events:none; }
  .in-lbl.in-pt span { transform:translate(-50%, 5px); }   /* a shop's name sits just under its dot */
  body.dark .in-lbl span { color:#f5e9e2; text-shadow:0 0 2px #000, 0 0 2px #000; }`;
  document.head.appendChild(css);

  app.indoor = { setOn, load, draw, levels, get on() { return st.on; }, get level() { return st.level; }, state: st };
})();
