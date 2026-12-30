// MapTHis316 add-on: Search Border Outlines (Build 140, MJ's Build 10, plan Build A-2).
// Pick a search result that is an area (a town or city, county, state, ZIP code or park) and its border is drawn on the
// map, a thin line in the app's blue with a light fill, like the big map apps, and the map fits it. A street address, a
// shop or any other single spot gets no outline.
// - The border comes from OpenStreetMap's own search (Nominatim, no Google), asked once for that place's OpenStreetMap id
//   and kept for this visit, so picking it again is instant. A place the search only knows as a point is looked up at
//   that point (the town around it, checked by name). If neither works, the search's own box around the place is drawn.
// - Big borders (a state's coastline) are thinned out first, here and on the server, so they draw fast.
// - Nothing is sent while typing, only when you pick a place, and only the place's id or its own point (never yours).
// - The outline goes when the search box is cleared, another place is picked, or the picked pin is closed or deleted.
(() => {
  const app = window.mapthis316, L = window.L;
  if (!app || !app.map || !L) return;
  const map = app.map, BLUE = '#1a73e8', NOM = 'https://nominatim.openstreetmap.org/';
  const STYLE = { color: BLUE, weight: 2.2, opacity: 0.9, fillColor: BLUE, fillOpacity: 0.08, interactive: false, pmIgnore: true };
  const MAX_PTS = 3000, MAX_CACHE = 40;
  map.createPane('srchArea').style.zIndex = 345; map.getPane('srchArea').style.pointerEvents = 'none';
  const cache = new Map();   // place -> { gj } (a simplified GeoJSON geometry)
  const st = { layer: null, mk: null, seq: 0, key: '' };

  // ---------- is this result an area? ----------
  const AREA_TYPES = /^(city|town|village|hamlet|municipality|borough|suburb|district|county|state|postcode|park)$/;
  const PLACE_VALS = /^(city|town|village|hamlet|municipality|borough|suburb|county|state|province|postcode)$/;
  function isArea(h) {
    if (!h || !Array.isArray(h.ll)) return false;
    const typ = String(h.typ || '').toLowerCase(), k = String(h.key || '').toLowerCase(), v = String(h.val || '').toLowerCase();
    if (typ === 'country' || typ === 'house' || typ === 'street' || v === 'country') return false;
    if (k === 'leisure') return v === 'park' || v === 'nature_reserve';
    if (k === 'boundary') return /^(administrative|postal_code|national_park|protected_area)$/.test(v);
    if (k === 'place') return PLACE_VALS.test(v);
    return AREA_TYPES.test(typ);
  }
  const kindOf = h => { const t = `${h.typ || ''} ${h.val || ''}`.toLowerCase(); return /state|province/.test(t) ? 'state' : /county/.test(t) ? 'county' : /park|reserve|protected/.test(t) ? 'park' : /postcode|postal/.test(t) ? 'zip' : 'town'; };
  const THRESH = { state: 0.01, county: 0.002, park: 0.0003, zip: 0.0005, town: 0.0005 };   // degrees the server may thin the border by

  // ---------- fetching ----------
  async function getJSON(url) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl && setTimeout(() => ctl.abort(), 10000);
    try { const r = await fetch(url, { signal: ctl ? ctl.signal : undefined }); if (!r.ok) throw new Error('http ' + r.status); return await r.json(); }
    finally { if (t) clearTimeout(t); }
  }
  const polyOnly = g => g && (g.type === 'Polygon' || g.type === 'MultiPolygon') && Array.isArray(g.coordinates) ? g : null;
  const sameName = (a, b) => { const n = s => String(s || '').toLowerCase().replace(/^(city|town|village) of /, '').replace(/[^a-z0-9]/g, ''); return !!n(a) && n(a) === n(b); };
  async function fetchGeom(h) {
    const kind = kindOf(h), thr = THRESH[kind];
    if (/^[WR]\d+$/.test(h.osm || '')) {
      const j = await getJSON(`${NOM}lookup?format=json&polygon_geojson=1&polygon_threshold=${thr}&osm_ids=${h.osm}`);
      return polyOnly(Array.isArray(j) && j[0] && j[0].geojson);
    }
    if (kind === 'park' || kind === 'zip') return null;   // a park or ZIP known only as a point: the box is the best there is
    // a town known only as a point: the border around that point at the right size, if it's the same place by name
    const zoom = kind === 'state' ? 5 : kind === 'county' ? 8 : 10, [lat, lon] = h.ll;
    const j = await getJSON(`${NOM}reverse?format=json&polygon_geojson=1&polygon_threshold=${thr}&zoom=${zoom}&lat=${(+lat).toFixed(5)}&lon=${(+lon).toFixed(5)}`);
    return j && sameName(j.name, h.title) ? polyOnly(j.geojson) : null;
  }

  // ---------- thinning big borders (Douglas-Peucker on each ring) ----------
  function dp(pts, tol) {
    if (pts.length < 5) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]], t2 = tol * tol;
    while (stack.length) {
      const [a, b] = stack.pop(), [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      let best = -1, bi = -1;
      for (let i = a + 1; i < b; i++) {
        const [px, py] = pts[i]; let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
        const ex = ax + t * dx - px, ey = ay + t * dy - py, d = ex * ex + ey * ey;
        if (d > best) { best = d; bi = i; }
      }
      if (best > t2) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function simplify(g) {
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    let w = 180, s = 90, e = -180, n = -90, total = 0;
    polys.forEach(p => p.forEach(r => r.forEach(([x, y]) => { total++; if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; })));
    if (total <= MAX_PTS) return g;
    let tol = Math.max(e - w, n - s) / 3000, out = polys;
    for (let k = 0; k < 8; k++) {
      let cnt = 0;
      out = polys.map(p => p.map((r, i) => { const t = dp(r, tol); return t.length >= 4 ? t : i === 0 ? r : null; }).filter(Boolean));
      out.forEach(p => p.forEach(r => { cnt += r.length; }));
      if (cnt <= MAX_PTS) break;
      tol *= 2;
    }
    return { type: 'MultiPolygon', coordinates: out };
  }

  // ---------- drawing ----------
  function clear() {
    st.seq++; st.key = '';
    if (st.layer) { map.removeLayer(st.layer); st.layer = null; }
    if (st.mk) { st.mk.off('remove', onPinGone); st.mk = null; }
  }
  function onPinGone() { clear(); }
  function fit(b) {
    if (!b || !b.isValid()) return;
    const nv = app.nav; if (nv && nv.on) return;   // never move the camera while navigating
    map.fitBounds(b, { paddingTopLeft: [24, 140], paddingBottomRight: [24, 80], maxZoom: 16, animate: false });
    const mk = st.mk, pop = mk && mk.getPopup && mk.getPopup();
    if (pop && map.hasLayer(pop) && typeof app.fitCard === 'function') requestAnimationFrame(() => app.fitCard(pop));   // the picked place's card stays on screen
  }
  const boxBounds = ext => { const [w, n, e, s] = ext.map(Number); return [w, n, e, s].every(isFinite) && (e - w > 1e-5 || n - s > 1e-5) ? L.latLngBounds([s, w], [n, e]) : null; };
  function draw(r, ext) {
    if (st.layer) map.removeLayer(st.layer);
    st.layer = null;
    if (r && r.gj) st.layer = L.geoJSON(r.gj, { pane: 'srchArea', style: () => STYLE, pmIgnore: true, interactive: false });
    else { const b = ext && boxBounds(ext); if (b) st.layer = L.rectangle(b, Object.assign({ pane: 'srchArea' }, STYLE)); }
    if (!st.layer) return false;
    st.layer.addTo(map); fit(st.layer.getBounds()); return true;
  }
  function remember(key, v) { cache.delete(key); cache.set(key, v); while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value); }

  async function show(h, mk) {
    clear();
    if (!isArea(h) || !mk) return false;
    const seq = st.seq, key = h.osm || `${(+h.ll[0]).toFixed(4)},${(+h.ll[1]).toFixed(4)}|${String(h.title || '').toLowerCase()}`;
    st.mk = mk; st.key = key; mk.on('remove', onPinGone);
    if (cache.has(key)) { const r = cache.get(key); remember(key, r); draw(r, h.ext); return true; }
    { const b = h.ext && boxBounds(h.ext); if (b) fit(b); }   // fit the place's box straight away; the border follows
    let gj = null;
    try { gj = await fetchGeom(h); } catch { gj = null; }
    if (seq !== st.seq) return false;   // another place was picked, or the search cleared, meanwhile
    if (gj) { const r = { gj: simplify(gj) }; remember(key, r); return draw(r, h.ext); }
    return draw(null, h.ext);   // no border to be had: the search's own box (kept only while it's showing, so a later pick can try again)
  }

  // cleared search box: the outline goes too
  const q = document.getElementById('q');
  if (q) { const chk = () => { if (!q.value.trim() && (st.layer || st.mk)) clear(); }; q.addEventListener('input', chk); q.addEventListener('search', chk); }

  app.searchOutline = { show, clear, isArea, simplify, get layer() { return st.layer; }, get cached() { return cache.size; } };
})();
