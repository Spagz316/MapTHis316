// MapTHis316 add-on (Build 135, MJ Dec 24-25, from the Magic Earth drive they recorded): how the route looks, before and
// while driving.
//   Stop Lights  - small stop-light tiles at the traffic signals on the picked route (car and truck), MJ's approved look:
//                  a light grey tile with a dark signal (red, yellow, green), blue trim and a thin white edge, the same
//                  by day and night. Hidden when zoomed far out. A turn at a signal is called "At the light, turn left".
//                  No red/green timing. The Stop Lights switch is on the Car and Truck Settings pages (myMapStopLights).
//   Route Bubbles - each route line gets a bubble with its time, miles and a $ toll mark; the picked one is bold in its
//                  colour, the others pale. Tap a bubble to pick that route.
//   While driving - the blue arrow is held to the route line (within about 30 m; real GPS otherwise), the driven part
//                  turns grey, a white turn arrow sits on the line at the next turn, and a road name pill sits under
//                  the arrow, just above the driving panel.
// Data: OpenStreetMap highway=traffic_signals through the map's own Overpass helper (busy servers rested), one lookup
// per route in a few boxes along the line, kept for the route. Nothing runs while idle: it works on route draws, GPS
// fixes navigation already gets, and zoom changes.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store, $ = id => document.getElementById(id), body = document.body;
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapStopLights';
  const lightsOn = () => store.get(KEY) !== '0';
  const SL_NEAR = 15, SL_ZOOM = 13, SNAP_M = 30, PART_M = 250000;   // m from the line, lowest zoom that shows them, snap distance, length per lookup

  // ---------- the route line as metres along it ----------
  const geo = new WeakMap();
  function lineOf(r) {
    let g = geo.get(r); if (g) return g;
    const c = r.coords || [], cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + L.latLng(c[i - 1]).distanceTo(c[i]));
    g = { c, cum, total: cum[cum.length - 1] || 0 }; geo.set(r, g); return g;
  }
  function pointAt(g, d) {
    const c = g.c, cum = g.cum; if (!c.length) return null; if (c.length < 2) return L.latLng(c[0]);
    d = Math.max(0, Math.min(g.total, d));
    let lo = 1, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m; }
    const i = lo, seg = cum[i] - cum[i - 1] || 1, t = Math.max(0, Math.min(1, (d - cum[i - 1]) / seg));
    return L.latLng(c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t);
  }
  // nearest point of segments lo..hi of a line ([lat,lng] or L.LatLng points) to p: { off, d, i, ll }
  function nearest(c, cum, p, lo, hi) {
    const kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110540, la = q => q.lat != null ? q.lat : q[0], ln = q => q.lng != null ? q.lng : q[1];
    let best = { off: Infinity, d: 0, i: 0, t: 0 };
    for (let i = Math.max(1, lo); i <= Math.min(c.length - 1, hi); i++) {
      const ax = (ln(c[i - 1]) - p.lng) * kx, ay = (la(c[i - 1]) - p.lat) * ky, bx = (ln(c[i]) - p.lng) * kx, by = (la(c[i]) - p.lat) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, off = Math.hypot(ax + t * dx, ay + t * dy);
      if (off < best.off) best = { off, d: cum ? cum[i - 1] + t * (cum[i] - cum[i - 1]) : 0, i: i - 1, t };
    }
    if (best.off < Infinity) { const a = c[best.i], b = c[best.i + 1]; best.ll = L.latLng(la(a) + (la(b) - la(a)) * best.t, ln(a) + (ln(b) - ln(a)) * best.t); }
    return best;
  }
  // where each step starts along the line: OSRM's turn spot where it has one, otherwise the step lengths added up
  function stepsAlong(r) {
    const g = lineOf(r), sum = (r.steps || []).reduce((a, s) => a + (s.distance || 0), 0) || 1, k = g.total / sum; let run = 0;
    return (r.steps || []).map(s => {
      const loc = s.maneuver && s.maneuver.location, at = run; run += (s.distance || 0) * k;
      if (loc && isFinite(loc[0]) && isFinite(loc[1])) { const h = nearest(g.c, g.cum, L.latLng(loc[1], loc[0]), 1, g.c.length - 1); if (h.off < 60) return h.d; }
      return at;
    });
  }
  const turnKind = st => {
    const m = (st && st.maneuver) || {}, mod = (m.modifier || '').toLowerCase(), t = (st && st.text || '').toLowerCase();
    if (m.type === 'arrive' || m.type === 'depart' || (st && (st.arrive || st._depart))) return '';
    if (/uturn/.test(mod) || /u-turn/.test(t)) return 'uturn';
    if (/left/.test(mod) || /\bleft\b/.test(t)) return 'left';
    if (/right/.test(mod) || /\bright\b/.test(t)) return 'right';
    if (m.type === 'roundabout' || m.type === 'rotary' || /roundabout/.test(t)) return 'round';
    return '';
  };

  // ---------- Stop Lights ----------
  const SL_SVG = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><rect x=".75" y=".75" width="26.5" height="26.5" rx="7" fill="#fff"/>'
    + '<rect x="2.5" y="2.5" width="23" height="23" rx="5.5" fill="#e8eaed" stroke="#1a73e8" stroke-width="2.2"/><rect x="9.5" y="5.3" width="9" height="17.4" rx="2.8" fill="#202124"/>'
    + '<circle cx="14" cy="9.2" r="2.25" fill="#ff1744"/><circle cx="14" cy="14" r="2.25" fill="#ffc400"/><circle cx="14" cy="18.8" r="2.25" fill="#00e676"/></svg>';
  const slIcon = L.divIcon({ className: 'mt-sl', html: SL_SVG, iconSize: [28, 28], iconAnchor: [14, 14] });
  const lights = new WeakMap();   // route -> { parts: [{ from, to, st: 'wait'|'ok'|'fail', at }], pts: [{ ll, d }] }
  const memo = new Map();         // the same line asked again (a pick switch, a redraw): answers kept by line, last 12
  const lineKey = (r, from, to) => { const g = lineOf(r), a = pointAt(g, from), b = pointAt(g, to); return `${g.c.length}:${Math.round(g.total)}:${a.lat.toFixed(5)},${a.lng.toFixed(5)}:${b.lat.toFixed(5)},${b.lng.toFixed(5)}`; };
  // boxes along part of the line (from..to metres), small enough that each covers a few towns, at most 12
  function boxes(g, from, to) {
    for (let span = 0.1; ; span *= 1.6) {
      const out = []; let cur = null;
      for (let i = 0; i < g.c.length; i++) {
        if (g.cum[i] < from && !(i + 1 < g.c.length && g.cum[i + 1] >= from)) continue;
        if (i > 0 && g.cum[i - 1] > to) break;
        const [la, ln] = g.c[i];
        if (!cur) cur = { s: la, n: la, w: ln, e: ln };
        else {
          const s = Math.min(cur.s, la), n = Math.max(cur.n, la), w = Math.min(cur.w, ln), e = Math.max(cur.e, ln);
          if (n - s > span || e - w > span) { out.push(cur); const p = g.c[i - 1]; cur = { s: Math.min(p[0], la), n: Math.max(p[0], la), w: Math.min(p[1], ln), e: Math.max(p[1], ln) }; }
          else cur = { s, n, w, e };
        }
      }
      if (cur) out.push(cur);
      if (out.length <= 12) return out.map(b => [b.s - 0.0004, b.w - 0.0004, b.n + 0.0004, b.e + 0.0004].map(v => v.toFixed(5)).join(','));
    }
  }
  // signals within 15 m of the line, one per crossing (several signal nodes at one junction count once)
  function fit(g, els, from, to) {
    const CELL = 0.002, cells = new Map(), key = (y, x) => y + ':' + x;
    for (let i = 1; i < g.c.length; i++) {
      if (g.cum[i] < from - 50 || g.cum[i - 1] > to + 50) continue;
      const a = g.c[i - 1], b = g.c[i], k = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / CELL));
      for (let j = 0; j <= k; j++) {
        const y = Math.floor((a[0] + (b[0] - a[0]) * j / k) / CELL), x = Math.floor((a[1] + (b[1] - a[1]) * j / k) / CELL);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const kk = key(y + dy, x + dx); let s = cells.get(kk); if (!s) cells.set(kk, s = new Set()); s.add(i); }
      }
    }
    const hits = [];
    for (const e of els || []) {
      if (!e || !isFinite(e.lat) || !isFinite(e.lon)) continue;
      const segs = cells.get(key(Math.floor(e.lat / CELL), Math.floor(e.lon / CELL))); if (!segs) continue;
      const p = L.latLng(e.lat, e.lon); let best = null;
      for (const i of segs) { const h = nearest(g.c, g.cum, p, i, i); if (!best || h.off < best.off) best = h; }
      if (best && best.off <= SL_NEAR) hits.push({ ll: p, d: best.d });
    }
    hits.sort((a, b) => a.d - b.d);
    const out = []; for (const h of hits) { const last = out[out.length - 1]; if (last && h.d - last.d < 35) continue; out.push(h); }
    return out;
  }
  // the turns that happen at a light: "At the light, turn left" (nav.js reads st._light)
  function markTurns(r, L0) {
    const at = stepsAlong(r);
    (r.steps || []).forEach((st, i) => {
      if (!i || !st) return;
      const k = turnKind(st); if (!k || k === 'round') { st._light = false; return; }
      st._light = L0.pts.some(p => Math.abs(p.d - at[i]) <= 30);
    });
  }
  const drivingRoute = r => r && !r.transit && (app.mode === 'car' || app.mode === 'truck') && app.curMap !== 'at';
  async function lookUp(r, part) {
    const g = lineOf(r), L0 = lights.get(r), k = lineKey(r, part.from, part.to);
    part.st = 'wait'; part.at = Date.now();
    try {
      let els = memo.get(k);
      if (!els) {
        if (typeof app.overpassJSON !== 'function' || navigator.onLine === false) throw new Error('offline');
        const q = `[out:json][timeout:25];(${boxes(g, part.from, part.to).map(b => `node["highway"="traffic_signals"](${b});`).join('')});out skel;`;
        els = ((await app.overpassJSON(q)) || {}).elements || [];
        memo.set(k, els); if (memo.size > 12) memo.delete(memo.keys().next().value);
      }
      const got = fit(g, els, part.from, part.to);
      const seen = new Set(L0.pts.map(p => Math.round(p.d)));
      got.forEach(p => { if (!seen.has(Math.round(p.d))) L0.pts.push(p); });
      L0.pts.sort((a, b) => a.d - b.d);
      part.st = 'ok';
      markTurns(r, L0);
    } catch { part.st = 'fail'; part.at = Date.now(); }
    paintLights();
  }
  // look up the part of the route that's coming (the first 250 km; the next part once you're driving near its end)
  function wantLights(r, cur) {
    if (!r || !lightsOn() || !drivingRoute(r)) return;
    const g = lineOf(r); if (g.c.length < 2) return;
    let L0 = lights.get(r); if (!L0) lights.set(r, L0 = { parts: [], pts: [] });
    const at = Math.max(0, cur || 0);
    let from = 0;
    for (const p of L0.parts) from = Math.max(from, p.to);
    const need = L0.parts.length === 0 || (from < g.total && at > from - 50000);
    const failed = L0.parts.find(p => p.st === 'fail' && Date.now() - p.at > 120000 && p.from <= at + 50000);
    if (failed) { lookUp(r, failed); return; }
    if (!need) return;
    const part = { from, to: Math.min(g.total, from + PART_M), st: 'wait', at: Date.now() };
    L0.parts.push(part); lookUp(r, part);
  }
  let slLayer = null;
  function paintLights() {
    const d = app.dir; if (!d || !slLayer || !d.layers.hasLayer(slLayer)) return;
    slLayer.clearLayers();
    const r = d.routes && d.routes[d.pick], L0 = r && lights.get(r);
    if (!r || !L0 || !lightsOn() || !drivingRoute(r)) return;
    L0.pts.forEach(p => L.marker(p.ll, { icon: slIcon, interactive: false, keyboard: false, pmIgnore: true, zIndexOffset: -200 }).addTo(slLayer));
  }
  const farOut = () => map.getContainer().classList.toggle('mt-sl-far', map.getZoom() < SL_ZOOM);
  map.on('zoomend', farOut); farOut();

  // ---------- Route Bubbles ----------
  const spots = new WeakMap();   // routes list -> [latlng per route]
  function bubbleSpots(rs) {
    let s = spots.get(rs); if (s) return s;
    const lines = rs.map(r => lineOf(r)), thin = lines.map(g => { const n = g.c.length, step = Math.max(1, Math.floor(n / 300)), c = []; for (let i = 0; i < n; i += step) c.push(g.c[i]); if (n && c[c.length - 1] !== g.c[n - 1]) c.push(g.c[n - 1]); return c; });
    s = lines.map((g, i) => {
      if (rs.length < 2) return pointAt(g, g.total * 0.5);
      let best = null, bestS = -1;
      for (let f = 0.2; f <= 0.801; f += 0.03) {
        const p = pointAt(g, g.total * f); if (!p) continue;
        let m = Infinity; thin.forEach((c, j) => { if (j !== i && c.length > 1) m = Math.min(m, nearest(c, null, p, 1, c.length - 1).off); });
        const sc = m - Math.abs(f - 0.5) * 50;   // apart from the other lines, near the middle when it's a tie
        if (sc > bestS) { bestS = sc; best = p; }
      }
      return best || pointAt(g, g.total * 0.5);
    });
    s.f = s.map((p, i) => { const g = lines[i]; return p && g.total ? nearest(g.c, g.cum, p, 1, g.c.length - 1).d / g.total : 0.5; });   // where along its line each one sits
    spots.set(rs, s); return s;
  }
  const tollOf = r => !!(r && (r.toll || (r.steps || []).some(st => st && (st.toll || (st.intersections || []).some(x => (x.classes || []).includes('toll'))))));
  function bubbles(ctx) {
    const d = app.dir, rs = d.routes || []; if (!rs.length) return;
    const where = bubbleSpots(rs), fmtMin = app.fmtMin || (s => Math.round(s / 60) + ' min'), fmtMi = app.fmtMi || (m => (m / 1609.344).toFixed(1) + ' mi');
    rs.forEach((r, i) => {
      if (!where[i] || !isFinite(r.time)) return;
      const sel = i === d.pick, col = (ctx.colors || [])[i] || '#1a73e8', toll = tollOf(r);
      const html = `<div class="mt-rb${sel ? ' sel' : ''}" style="--rc:${col}">${toll ? '<span class="mt-rb-toll" aria-label="Toll road">$</span>' : ''}<span class="mt-rb-t"><b>${esc(fmtMin(r.time))}</b><small>${esc(fmtMi(r.dist))}</small></span></div>`;
      const m = L.marker(where[i], { icon: L.divIcon({ className: 'mt-rb-wrap', html, iconSize: [0, 0], iconAnchor: [0, 0] }), keyboard: false, pmIgnore: true, zIndexOffset: sel ? 300 : 200,
        title: `${sel ? 'Picked route' : 'Pick this route'}: ${fmtMin(r.time)}, ${fmtMi(r.dist)}${toll ? ', toll road' : ''}` });
      m.on('click', e => { if (e && e.originalEvent) L.DomEvent.stop(e.originalEvent); if (i !== d.pick && ctx.pick) ctx.pick(i); });
      m.addTo(d.layers);
      bubs.push({ m, g: lineOf(r), f0: where.f ? where.f[i] : 0.5, sel });
    });
    fitBubbles();
  }
  // Build 143 (MJ, Dec 25): a bubble never hangs off the screen or hides under the top chips or the directions panel.
  // Each one takes the spot along its own line nearest its usual one where it fits whole on the visible map, flipping to
  // the left of, or below, its point near an edge. A route that's off the screen shows no bubble (pick it in the panel).
  let bubs = [];
  const BLOCK = ['sosChip', 'mapPill', 'note', 'dirbar', 'spWrap', 'navLim', 'locate', 'zoomPill', 'navTop', 'navBot', 'fastCard'];
  const shown = e => !!(e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
  function fitBubbles() {
    bubs = bubs.filter(b => app.dir && app.dir.layers && app.dir.layers.hasLayer(b.m));
    if (!bubs.length || body.classList.contains('navigating')) return;
    const mc = map.getContainer(), box = mc.getBoundingClientRect(), M = 6;
    const k = box.width / (mc.offsetWidth || box.width) || 1;   // Bigger Map Text draws the map at 120%
    const lim = { l: Math.max(0, box.left) + M, t: Math.max(0, box.top) + M, r: Math.min(innerWidth, box.right) - M, b: Math.min(innerHeight, box.bottom) - M };
    const obs = [];
    BLOCK.concat(['.mt-pill', '.top:not(.mt-sbar)', '.leaflet-control-scale']).forEach(k => {
      const e = k[0] === '.' ? document.querySelector(k) : $(k); if (!shown(e)) return;
      const r = e.getBoundingClientRect(); if (r.width > 1 && r.height > 1) obs.push(r);
    });
    const clear = (q, list) => q.l >= lim.l && q.t >= lim.t && q.r <= lim.r && q.b <= lim.b && !list.some(o => q.l < o.right + 3 && o.left < q.r + 3 && q.t < o.bottom + 3 && o.top < q.b + 3);
    const FL = [[0, 0], [1, 0], [0, 1], [1, 1]];   // [left of the point, below it]
    const placed = [];
    [...bubs].sort((a, c) => c.sel - a.sel).forEach(b => {
      const el = b.m.getElement(), rb = el && el.querySelector('.mt-rb'); if (!rb) return;
      el.classList.remove('mt-rb-off');
      const w = rb.offsetWidth * k + 4, h = rb.offsetHeight * k + 4;
      const fs = []; for (let f = 0.04; f <= 0.961; f += 0.02) fs.push(f);
      fs.sort((x, y) => Math.abs(x - b.f0) - Math.abs(y - b.f0));
      fs.unshift(b.f0);
      let got = null;
      for (const list of [obs.concat(placed), obs]) {   // apart from the other bubbles if it can, else just on screen
        for (const f of fs) {
          const ll = pointAt(b.g, b.g.total * f); if (!ll) continue;
          const p = map.latLngToContainerPoint(ll), x = p.x * k + box.left, y = p.y * k + box.top;
          for (const [lf, dn] of FL) {
            const l = lf ? x + 16 * k + 2 - w : x - 16 * k - 2, t = dn ? y + 12 * k - 2 : y - 12 * k + 2 - h;
            const q = { l, t, r: l + w, b: t + h };
            if (clear(q, list)) { got = { ll, lf, dn, q }; break; }
          }
          if (got) break;
        }
        if (got) break;
      }
      if (!got) { el.classList.add('mt-rb-off'); return; }
      placed.push({ left: got.q.l, top: got.q.t, right: got.q.r, bottom: got.q.b });
      if (!b.m.getLatLng().equals(got.ll)) b.m.setLatLng(got.ll);
      rb.classList.toggle('rb-l', !!got.lf); rb.classList.toggle('rb-d', !!got.dn);
    });
  }
  let fitT = 0; const fitSoon = () => { clearTimeout(fitT); fitT = setTimeout(fitBubbles, 60); };
  map.on('moveend zoomend resize', fitSoon);
  addEventListener('resize', fitSoon);
  new MutationObserver(fitSoon).observe(body, { attributes: true, attributeFilter: ['class'] });
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(fitSoon); ['dirbar', 'spWrap', 'navLim'].forEach(id => { const e = $(id); if (e) ro.observe(e); }); }

  // ---------- while driving: grey driven part, white turn arrow, road name pill ----------
  const nvx = { done: null, arrow: [], lastD: -1, lastC: null, k: -1, z: -1 };
  const navOn = () => !!(app.nav && app.nav.on && app.nav.state && app.nav.state.c);
  function navLayers() {
    const d = app.dir; if (!d) return;
    if (!nvx.done || !d.layers.hasLayer(nvx.done)) { nvx.done = L.polyline([], { color: '#9aa0a6', weight: 7, opacity: 1, pmIgnore: true, interactive: false, lineCap: 'round', className: 'mt-rt-done' }).addTo(d.layers); nvx.lastD = -1; }
    if (nvx.arrow.some(l => !d.layers.hasLayer(l))) { nvx.arrow.forEach(l => d.layers.removeLayer(l)); nvx.arrow = []; nvx.k = -1; }
  }
  function paintDone(nv) {
    if (!nvx.done) return;
    const cur = nv.lastD || 0;
    if (nvx.lastC === nv.c && (Math.abs(cur - nvx.lastD) < 1 || (nv.last && nv.last.speed != null && nv.last.speed < 1 && Math.abs(cur - nvx.lastD) < 10) || (Math.abs(cur - nvx.lastD) < 25 && Date.now() - (nvx.lastT || 0) < 2000))) return;   // MapLibre stage 4: parked, nothing to redraw
    nvx.lastT = Date.now();
    nvx.lastC = nv.c; nvx.lastD = cur;
    const c = nv.c, cum = nv.cum, pts = [];
    if (cur > 1 && c && c.length > 1) {
      let i = 0; while (i < c.length - 1 && cum[i + 1] <= cur) { pts.push(c[i]); i++; }
      pts.push(c[i]);
      const seg = cum[i + 1] - cum[i] || 1, t = Math.max(0, Math.min(1, (cur - cum[i]) / seg));
      if (c[i + 1]) pts.push(L.latLng(c[i].lat + (c[i + 1].lat - c[i].lat) * t, c[i].lng + (c[i + 1].lng - c[i].lng) * t));
    }
    nvx.done.setLatLngs(pts);
  }
  // the white arrow on the line at the next turn: a short run up to the turn, round it, and an arrowhead
  function paintArrow(nv, force) {
    const d = app.dir; if (!d) return;
    const k = nv.k, z = map.getZoom();
    if (!force && k === nvx.k && z === nvx.z && nvx.arrowC === nv.c) return;
    nvx.k = k; nvx.z = z; nvx.arrowC = nv.c;
    nvx.arrow.forEach(l => d.layers.removeLayer(l)); nvx.arrow = [];
    const st = nv.route && nv.route.steps && nv.route.steps[k], at = nv.stepAt && nv.stepAt[k];
    if (!st || at == null || !turnKind(st) || nv.uturn) return;
    const g = { c: nv.c.map(p => [p.lat, p.lng]), cum: nv.cum, total: nv.cum[nv.cum.length - 1] || 0 };
    const p0 = pointAt(g, at); if (!p0) return;
    const mpp = 40075016.686 * Math.cos(p0.lat * Math.PI / 180) / Math.pow(2, z + 8);
    const before = 52 * mpp, after = 26 * mpp, head = 15 * mpp, half = 10 * mpp;
    const shaft = []; for (let s = Math.max(0, at - before), n = 0; n <= 16; n++) shaft.push(pointAt(g, s + (Math.min(g.total, at + after) - s) * n / 16));
    const base = pointAt(g, at + after), tipRaw = pointAt(g, at + after + head);
    if (!base || !tipRaw) return;
    const kx = 111320 * Math.cos(base.lat * Math.PI / 180), ky = 110540;
    let ux = (tipRaw.lng - base.lng) * kx, uy = (tipRaw.lat - base.lat) * ky, ul = Math.hypot(ux, uy);
    if (ul < 0.5) { const pr = shaft[shaft.length - 2] || p0; ux = (base.lng - pr.lng) * kx; uy = (base.lat - pr.lat) * ky; ul = Math.hypot(ux, uy) || 1; }
    ux /= ul; uy /= ul;
    const at2 = (x, y) => L.latLng(base.lat + y / ky, base.lng + x / kx);
    const tip = at2(ux * head, uy * head), lft = at2(-uy * half, ux * half), rgt = at2(uy * half, -ux * half);
    const o = { pmIgnore: true, interactive: false, lineCap: 'round', lineJoin: 'round' };
    nvx.arrow = [
      L.polyline(shaft, { ...o, color: '#0d47a1', weight: 10, opacity: .55, className: 'mt-ta-case' }),
      L.polygon([lft, tip, rgt], { ...o, color: '#0d47a1', weight: 2.5, opacity: .55, fillColor: '#0d47a1', fillOpacity: .55, className: 'mt-ta-case' }),
      L.polyline(shaft, { ...o, color: '#fff', weight: 5.5, opacity: 1, className: 'mt-ta' }),
      L.polygon([lft, tip, rgt], { ...o, color: '#fff', weight: 1, opacity: 1, fillColor: '#fff', fillOpacity: 1, className: 'mt-ta' })
    ];
    nvx.arrow.forEach(l => l.addTo(d.layers));
  }
  // the road name pill, under the arrow, just above the driving panel
  const pill = document.createElement('div'); pill.id = 'navRoad'; pill.hidden = true; pill.setAttribute('aria-live', 'off');
  document.body.appendChild(pill);
  function roadNow(nv) {
    const rn = app.gpsRoadName || (s => String(s || '').split(';')[0].trim()), sp = app.driveAids && app.driveAids.speed;
    let t = sp && sp.road && sp.fixAt && Date.now() - sp.fixAt < 30000 ? rn(sp.road) : '';
    if (!t && nv.route && nv.route.steps) {
      const st = nv.route.steps[Math.max(0, (nv.k || 0) - 1)];
      t = st ? rn(st.ref || st.name || (st.roads || [])[0] || '') : '';
    }
    return t;
  }
  function placePill() {
    const bot = $('navBot'); if (!bot || pill.hidden) return;
    const b = bot.getBoundingClientRect(), wide = b.width < innerWidth * 0.6;   // landscape: the driving panel sits in a column on the left
    const bottom = wide ? 16 : Math.round(innerHeight - b.top + 10);
    // Jan 2 (MJ, held sideways: the scale bar hid behind the street name): the pill keeps to the open map between
    // whatever sits level with it on either side (the driving panel, the scale bar, the round buttons, the speed box),
    // centred in that gap and no wider than it, so everything stays readable; upright too
    const ph = pill.offsetHeight || 40, top = innerHeight - bottom - ph;
    let lo = wide ? b.right + 8 : 8, hi = innerWidth - 8;
    const mid = wide ? (b.right + innerWidth) / 2 : innerWidth / 2;
    ['.leaflet-control-scale', '#csPeek', '#locate', '#zoomPill', '#spWrap', '#navLim'].forEach(q => { const e = document.querySelector(q); if (!e || e.hidden) return;
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = e.getBoundingClientRect(); if (r.width < 4 || r.bottom < top - 4 || r.top > top + ph + 4) return;
      if ((r.left + r.right) / 2 < mid) lo = Math.max(lo, r.right + 8); else hi = Math.min(hi, r.left - 8); });
    const room = Math.max(120, hi - lo), left = Math.round(lo + room / 2), maxW = Math.round(Math.min(room, 320)) + 'px';
    pill.style.left = left + 'px'; pill.style.bottom = bottom + 'px'; if (pill.style.maxWidth !== maxW) pill.style.maxWidth = maxW;
  }
  function paintPill(nv) {
    const t = navOn() && !nv.arrived ? roadNow(nv) : '';
    if (pill.textContent !== t) pill.textContent = t;
    const hide = !t; if (pill.hidden !== hide) pill.hidden = hide;
    if (!hide) placePill();
  }
  addEventListener('resize', () => { if (!pill.hidden) placePill(); });
  function navPaint(force) {
    if (!navOn()) return;
    const nv = app.nav.state;
    navLayers(); paintDone(nv); paintArrow(nv, force); paintPill(nv);
  }
  function navClear() {
    const d = app.dir;
    if (d) { if (nvx.done) d.layers.removeLayer(nvx.done); nvx.arrow.forEach(l => d.layers.removeLayer(l)); }
    nvx.done = null; nvx.arrow = []; nvx.k = -1; nvx.lastD = -1; nvx.lastC = null;
    pill.hidden = true; pill.textContent = '';
  }
  map.on('zoomend', () => { if (navOn()) paintArrow(app.nav.state, false); });
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push((t, x, nv) => {
    if (t === 'start') { navPaint(true); }
    else if (t === 'stop') navClear();
    else if (t === 'step') {
      navPaint(false);
      const d = app.dir, r = d && d.routes && d.routes[d.pick];
      if (r && r === nv.route) wantLights(r, nv.lastD);   // the next part of a long trip, once you're near its end
    }
  });

  // ---------- the arrow held to the route line (showMe in index.html asks here) ----------
  window.MT_SNAP = ll => {
    const n = app.nav, nv = n && n.state;
    if (!n || !n.on || !nv || !nv.c || nv.c.length < 2 || nv.off || nv.uturn || nv.rerouting || nv.arrived || nv.lost) return ll;
    const p = L.latLng(ll), h = nearest(nv.c, nv.cum, p, Math.max(1, (nv.seg || 0) - 5), (nv.seg || 0) + 400);
    return h.off <= SNAP_M && h.ll ? h.ll : ll;
  };

  // ---------- drawRoutes (index.html) calls this after it draws the lines ----------
  function drawn(ctx) {
    const d = app.dir; if (!d) return;
    ctx = ctx || {};
    slLayer = L.layerGroup().addTo(d.layers);
    bubs = [];
    bubbles(ctx);
    const r = d.routes && d.routes[d.pick];
    paintLights(); wantLights(r, navOn() ? app.nav.state.lastD : 0);
    if (navOn()) { nvx.done = null; nvx.arrow = []; navPaint(true); }
  }

  // ---------- the switch, on the Car and Truck Settings pages (mode-settings.js) ----------
  function addSwitch() {
    const pg = $('msPage'), b = pg && pg.querySelector('.ms-b'), lab = pg && pg.getAttribute('aria-label');
    if (!b || !/^(Car|Truck) Settings$/.test(lab || '') || b.querySelector('#slSw')) return;
    const w = document.createElement('div'); w.className = 'sl-set';
    w.innerHTML = '<label class="ms-sw"><span>Stop Lights</span><input type="checkbox" role="switch" id="slSw"></label><p class="ms-ex">Shows the traffic lights on your route, and the voice says \u201cAt the light, turn left.\u201d From OpenStreetMap, so a few may be missing.</p>';
    const i = w.querySelector('#slSw'); i.checked = lightsOn();
    i.addEventListener('change', e => {
      e.stopPropagation(); store.set(KEY, i.checked ? '1' : '0');
      const d = app.dir, r = d && d.routes && d.routes[d.pick];
      paintLights(); if (i.checked) wantLights(r, navOn() ? app.nav.state.lastD : 0);
    });
    b.appendChild(w);
  }
  { const pg = $('msPage'); if (pg) new MutationObserver(addSwitch).observe(pg, { childList: true, attributes: true, attributeFilter: ['hidden', 'aria-label'] }); }

  const css = document.createElement('style');
  css.textContent = `
  .mt-sl { background:none; border:0; filter:drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
  .mt-sl svg { display:block; }
  .mt-sl-far .mt-sl { display:none; }
  .mt-rb-wrap { background:none; border:0; }
  .mt-rb { position:absolute; left:-16px; bottom:12px; display:flex; align-items:center; gap:6px; padding:4px 10px 5px; white-space:nowrap; cursor:pointer;
    background:#fff; color:var(--rc); border:2px solid var(--rc); border-radius:12px; box-shadow:0 2px 6px rgba(0,0,0,.28); opacity:.9; font-family:system-ui, sans-serif; }
  .mt-rb::after { content:''; position:absolute; left:10px; bottom:-10px; border-left:6px solid transparent; border-right:6px solid transparent; border-top:10px solid var(--rc); }
  .mt-rb-t b { display:block; font-size:14px; font-weight:800; line-height:1.1; } .mt-rb-t small { display:block; font-size:12px; font-weight:700; line-height:1.15; }
  .mt-rb.sel { background:var(--rc); color:#fff; opacity:1; padding:6px 13px 7px; outline:2px solid #fff; outline-offset:0; box-shadow:0 3px 10px rgba(0,0,0,.4); }
  .mt-rb.sel .mt-rb-t b { font-size:17px; } .mt-rb.sel .mt-rb-t small { font-size:13.5px; }
  .mt-rb-toll { flex:none; width:22px; height:22px; border-radius:50%; display:grid; place-items:center; background:#f9ab00; color:#fff; font-size:14px; font-weight:900; }
  body.dark .mt-rb:not(.sel) { background:#202124; color:#e8eaed; }
  body.dark .mt-rb:not(.sel) .mt-rb-t b { color:var(--rc); filter:brightness(1.45); }
  body.navigating .mt-rb-wrap, .mt-rb-wrap.mt-rb-off { display:none; }
  .mt-rb.rb-l { left:auto; right:-16px; } .mt-rb.rb-l::after { left:auto; right:10px; }   /* near the right edge: the bubble sits left of its point */
  .mt-rb.rb-d { bottom:auto; top:12px; } .mt-rb.rb-d::after { bottom:auto; top:-10px; border-top:0; border-bottom:10px solid var(--rc); }   /* near the top: below it */
  #navRoad { position:absolute; z-index:1002; transform:translateX(-50%); max-width:min(60vw, 320px); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; pointer-events:none;
    background:#fff; color:#202124; border:2px solid #1a73e8; border-radius:16px; padding:3px 14px 4px; font:700 15px/1.25 system-ui, sans-serif; box-shadow:0 2px 6px rgba(0,0,0,.3); }
  #navRoad[hidden], body:not(.navigating) #navRoad { display:none !important; }
  body.dark #navRoad { background:#202124; color:#e8eaed; border-color:#8ab4f8; }`;
  document.head.appendChild(css);

  window.MT_ROUTE_LOOK = { drawn, lightsOn, wantLights, paintLights, get lights() { return lights; }, bubbleSpots, fitBubbles, roadNow, pill };
})();
