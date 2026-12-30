// MapTHis316 add-on: County Lines switch (Build 140, MJ's Build 10, plan Build A-2). Layers > Lines & Areas.
// Off to start. Switched on, every US county border is drawn in orange dots (the same look as the county lines inside
// Boundary Lines), and county names show once you zoom in. The county outlines are the US Census Bureau's cartographic
// boundaries (public domain). They load only when the switch is first turned on, never at start-up:
// - from us-counties.json in the app (a TopoJSON file with a "counties" object, each county's name in properties.name)
//   when that file is there,
// - otherwise from the same pinned us-atlas Census file Boundary Lines already uses (only plain JSON border data comes
//   from there; the code that reads it is kept in the repo).
// Drawn on one canvas so thousands of borders stay smooth. Names are put on the page as text, never as page code.
(() => {
  const app = window.mapthis316, L = window.L, menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !L || !menu) return;
  const map = app.map, store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const KEY = 'myMapCountyLines', LOCAL = 'us-counties.json', ATLAS = 'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/counties-10m.json', TOPO = 'lib/topojson-client-3.1.0.min.js';
  const COLOR = '#ef6c00', MIN_Z = 6, LABEL_Z = 9, MAX_LABELS = 250;
  const st = { on: false, p: null, lines: null, names: [], labels: L.layerGroup(), failed: false, src: '' };
  if (!map.getPane('bounds')) { map.createPane('bounds').style.zIndex = 350; }
  map.createPane('cntyLbl').style.zIndex = 420; map.getPane('cntyLbl').style.pointerEvents = 'none';
  const canvas = L.canvas({ pane: 'bounds', padding: 0.3 });

  const loadScript = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  async function getTopo() {
    try { const r = await fetch(LOCAL); if (r.ok) { const t = await r.json(); if (t && t.objects && t.objects.counties) { st.src = 'app'; return t; } } } catch { }
    const r = await fetch(ATLAS); if (!r.ok) throw new Error('http ' + r.status);
    st.src = 'us-atlas'; return r.json();
  }
  // a spot for a county's name: the middle of its biggest piece's box
  function spot(g) {
    if (!g) return null;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    let best = null;
    polys.forEach(p => { const r = p && p[0]; if (!r || !r.length) return; let w = 180, s = 90, e = -180, n = -90; r.forEach(([x, y]) => { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; });
      const a = (e - w) * (n - s); if (!best || a > best.a) best = { a, ll: L.latLng((s + n) / 2, (w + e) / 2) }; });
    return best && best.ll;
  }
  function load() {
    if (st.p) return st.p;
    st.p = (async () => {
      if (!window.topojson) await loadScript(TOPO);
      const t = await getTopo(), obj = t && t.objects && t.objects.counties;
      if (!obj || !window.topojson) throw new Error('no counties');
      const mesh = window.topojson.mesh(t, obj, (a, b) => a !== b);   // each shared border once
      const ll = (mesh.coordinates || []).map(line => line.map(c => [c[1], c[0]]));
      st.lines = L.layerGroup([
        L.polyline(ll, { renderer: canvas, color: '#fff', weight: 4.6, opacity: 0.5, interactive: false, pmIgnore: true }),
        L.polyline(ll, { renderer: canvas, color: COLOR, weight: 2.2, opacity: 1, dashArray: '1 6', lineCap: 'round', interactive: false, pmIgnore: true })]);
      st.names = window.topojson.feature(t, obj).features.map(f => ({ n: String((f.properties && f.properties.name) || '').trim(), ll: spot(f.geometry) })).filter(x => x.n && x.ll);
      st.failed = false;
    })().catch(e => { st.p = null; st.failed = true; throw e; });
    return st.p;
  }
  function labels() {
    st.labels.clearLayers();
    if (!st.on || !st.names.length || map.getZoom() < LABEL_Z) { map.removeLayer(st.labels); return; }
    const b = map.getBounds().pad(0.15); let n = 0;
    for (const c of st.names) {
      if (!b.contains(c.ll)) continue;
      const el = document.createElement('span'); el.textContent = c.n;   // fetched names go in as text
      st.labels.addLayer(L.marker(c.ll, { pane: 'cntyLbl', icon: L.divIcon({ className: 'cnty-lbl', html: el, iconSize: null }), interactive: false, keyboard: false, pmIgnore: true }));
      if (++n >= MAX_LABELS) break;
    }
    if (!map.hasLayer(st.labels)) st.labels.addTo(map);
  }
  function paint() {
    if (!st.on || !st.lines) { if (st.lines) map.removeLayer(st.lines); map.removeLayer(st.labels); return; }
    if (map.getZoom() >= MIN_Z) { if (!map.hasLayer(st.lines)) st.lines.addTo(map); } else map.removeLayer(st.lines);
    labels();
  }
  function set(on, quiet) {
    st.on = !!on; store.set(KEY, st.on ? '1' : '0'); btn.setAttribute('aria-pressed', String(st.on));
    if (!st.on) { paint(); return Promise.resolve(); }
    if (!quiet && map.getZoom() < MIN_Z && typeof app.toast === 'function') app.toast('Zoom in a bit to see county lines', 2600);
    return load().then(paint).catch(() => { if (st.on && !quiet && typeof app.toast === 'function') app.toast('County lines couldn\u2019t load just now. Check your connection.', 3000); });
  }
  map.on('zoomend moveend', () => { if (st.on) paint(); });

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'cntyBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 6h7v6h11" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/><path d="M3 6h7v6h11M10 12v8" fill="none" stroke="${COLOR}" stroke-width="2.6" stroke-dasharray="0.5 4" stroke-linecap="round"/></svg></span>County Lines`;
  btn.addEventListener('click', e => { e.stopPropagation(); set(!st.on); });
  { const a = menu.querySelector('#bndBtn'); const after = a && a.nextElementSibling && a.nextElementSibling.classList.contains('bnd-key') ? a.nextElementSibling : a; after ? after.after(btn) : menu.appendChild(btn); }

  const css = document.createElement('style');
  css.textContent = `.cnty-lbl span { display:inline-block; transform:translate(-50%, -50%); white-space:nowrap; font:700 11.5px/1.2 system-ui, sans-serif; color:#8a3b00; text-shadow:0 0 3px #fff, 0 0 3px #fff, 0 0 2px #fff; }
  body.dark .cnty-lbl span { color:#ffb74d; text-shadow:0 0 3px #000, 0 0 3px #000; }`;
  document.head.appendChild(css);

  // remembered from last time (off to start); loads only if it was left on
  if (store.get(KEY) === '1') setTimeout(() => set(true, true), 0);
  app.countyLines = { set, get on() { return st.on; }, get loaded() { return !!st.lines; }, get src() { return st.src; }, get labelCount() { return st.labels.getLayers().length; }, get failed() { return st.failed; } };
})();
