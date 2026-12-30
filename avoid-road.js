// MapTHis316 add-on (Friday batch): Avoid This Road.
// Tap a step in the turn list, or the route line on the flat map, and pick Avoid This Road: routes are found again that keep
// off that road, for this trip only (the list clears when the directions close or the place changes).
// - Car and truck routes. A few small boxes (about 40 m across) are set along that stretch of road and the route service
//   is asked to keep out of them: Valhalla's exclude_polygons for the free routes (car routes switch from OSRM to Valhalla
//   while any road is avoided), HERE's avoid[areas] and Mapbox's exclude=point(...) for live-traffic routes.
// - A route that still runs through a box isn't used. If no route avoids the road, it says so and the old route stays.
// - "Avoided Roads (N)" shows in the directions panel, with a red Clear button and a warning beside it.
// - While navigating, the new route starts from where you are.
// Nothing is kept on the phone. Nothing runs until you tap.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const HALF = 20, MAXBOX = 40, NEAR = 12;   // box half-size (m), most boxes in all, how near a route may pass a box's middle (m)
  const st = { list: [], key: '', busy: false };
  const keyOf = d => d && d.to ? `${(+d.to.lat).toFixed(5)},${(+d.to.lng).toFixed(5)}` : '';
  // a new trip (another place) starts with nothing avoided
  function live() { const k = keyOf(app.dir); if (k !== st.key) { const had = st.list.length; st.key = k; st.list = []; if (had) paint(); } return st.list; }
  const count = () => live().reduce((n, r) => n + r.pts.length, 0);
  function boxes() {
    return live().flatMap(r => r.pts.map(([lat, lng]) => {
      const dy = HALF / 111320, dx = HALF / (111320 * Math.cos(lat * Math.PI / 180));
      return { lat, lng, s: lat - dy, n: lat + dy, w: lng - dx, e: lng + dx };
    }));
  }
  // Valhalla's rings: [lon, lat], closed
  const polys = () => boxes().map(b => [[b.w, b.s], [b.e, b.s], [b.e, b.n], [b.w, b.n], [b.w, b.s]]);
  // metres from point p to the route line (flat-earth, fine at this size)
  function distTo(coords, lat, lng) {
    const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540; let best = Infinity;
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1], b = coords[i];
      const ax = (a[1] - lng) * kx, ay = (a[0] - lat) * ky, bx = (b[1] - lng) * kx, by = (b[0] - lat) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) best = d;
    }
    return best;
  }
  // true when the route keeps clear of every avoided box
  const ok = r => !!(r && r.coords && r.coords.length > 1) && boxes().every(b => distTo(r.coords, b.lat, b.lng) > NEAR);

  // ---------- the stretch of road a step drives ----------
  const llOf = p => L.latLng(p[0], p[1]);
  function cumOf(c) { const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + llOf(c[i - 1]).distanceTo(llOf(c[i]))); return cum; }
  // where each step starts and ends along the route line, by the step lengths (scaled to the line)
  function stepSpans(r) {
    const cum = cumOf(r.coords), len = cum[cum.length - 1] || 0, sum = r.steps.reduce((a, s) => a + (s.distance || 0), 0) || 1, k = len / sum;
    let a = 0; return { cum, spans: r.steps.map(s => { const x = a; a += (s.distance || 0) * k; return [x, a]; }) };
  }
  function cut(c, cum, a, b) {
    const out = [], at = d => { let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1))); return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t]; };
    out.push(at(a)); for (let i = 0; i < c.length; i++) if (cum[i] > a && cum[i] < b) out.push(c[i]); out.push(at(b));
    return out;
  }
  const isRoad = s => !!s && !s.arrive && s.waypoint == null && !s.transit && !(s.maneuver && s.maneuver.type === 'arrive') && (s.distance || 0) > 15;
  function stretch(r, i) {
    const s = r.steps[i]; if (!isRoad(s)) return null;
    const g = s.geometry && s.geometry.coordinates;
    if (Array.isArray(g) && g.length > 1) return g.map(p => [p[1], p[0]]);
    const { cum, spans } = stepSpans(r); const [a, b] = spans[i];
    return b - a > 15 ? cut(r.coords, cum, a, b) : null;
  }
  // a few spots along the stretch, kept clear of the corners at each end (so the cross streets stay open)
  function spots(line) {
    const cum = cumOf(line), L0 = cum[cum.length - 1]; if (!(L0 > 15)) return [];
    const m = Math.min(40, L0 * 0.2), n = L0 < 80 ? 1 : Math.min(6, Math.max(2, Math.round(L0 / 400)));
    const want = n === 1 ? [L0 / 2] : Array.from({ length: n }, (_, j) => m + (L0 - 2 * m) * j / (n - 1));
    return want.map(d => cut(line, cum, d, d)[0]).map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]);
  }
  function nameOf(s) {
    const n = s.name || s.ref || (Array.isArray(s.roads) && s.roads[0]) || '';
    if (n) return String(n);
    const m = /\b(?:onto|on|to)\s+([^,.;]+?)(?:\s+toward\b|[,.;]|$)/i.exec(s.text || ''); return m ? m[1].trim() : 'This Road';
  }
  const carOrTruck = () => app.mode === 'car' || app.mode === 'truck';

  // ---------- asking ----------
  async function offer(i) {
    const d = app.dir, r = d && d.routes && d.routes[d.pick];
    if (!r || r.transit || !carOrTruck() || st.busy || !app.openDialog) return;
    const line = stretch(r, i); if (!line) return;
    const s = r.steps[i], name = nameOf(s), pts = spots(line); if (!pts.length) return;
    const ans = await app.openDialog(`<h2>Avoid This Road?</h2><p><b>${esc(name)}</b></p>
      <p class="hint">Finds the route again so it keeps off this road, for this trip only.</p>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Avoid This Road</button></div>`);
    if (ans !== 'ok') return;
    if (count() + pts.length > MAXBOX) { toast('That\u2019s as many roads as one trip can avoid. Clear the avoided roads to start again.', 4000); return; }
    live().push({ name, pts }); paint();
    const done = await again(`Finding a way around ${name}\u2026`);
    if (done === true) toast(`Avoiding ${name}`, 2400);
    else { live().pop(); paint(); if (done === false) toast(`No route avoids ${name}, so the route stays as it was.`, 4200); }
  }
  // routes again with the list as it is now; true when new routes are on the map, false when none avoids, null when it couldn't ask
  async function again(msg) {
    const R = window.MT_ROUTING; if (!R || !R.tryRoutes || !R.useRoutes) return null;
    const nav = app.nav && app.nav.on, nl = nav && app.nav.state && app.nav.state.last;
    const from = nav ? (nl && nl.p) || app.dir.from : null;
    st.busy = true; if (msg) toast(msg, 2500);
    try {
      let rs = await R.tryRoutes(from, nav && app.nav.headingNow ? app.nav.headingNow(from) : null);
      rs = rs.filter(ok);
      if (!rs.length) return false;
      R.useRoutes(rs, from); if (nav && app.nav.reload) app.nav.reload();
      return true;
    } catch (e) {
      if (e && e.stale) return null;
      return e && (e.answered || /no route/i.test(e.message || '')) ? false : (toast('Routes aren\u2019t reachable right now. Try again in a moment.', 3500), null);
    } finally { st.busy = false; }
  }
  async function clear() {
    if (!live().length) return;
    const was = st.list.slice(); st.list = []; paint();
    const done = await again('Finding routes with every road back in\u2026');
    if (done === true) { toast('Avoided roads cleared', 2000); return; }
    st.list = was; paint();   // the route on screen still keeps off them, so the list stays with it
    if (done === false) toast('No new route came back, so the route stays as it was.', 3500);
  }

  // ---------- taps: a step in the turn list, or the route line ----------
  document.addEventListener('click', e => {
    const li = e.target.closest && e.target.closest('#steps li[value]');
    if (!li || e.target.closest('button, a, input, select, summary, label')) return;
    const i = parseInt(li.getAttribute('value'), 10) - 1;
    if (i >= 0) offer(i);
  });
  map.on('click', e => {
    const d = app.dir, r = d && d.routes && d.routes[d.pick], oe = e.originalEvent;
    if (!r || r.transit || !carOrTruck() || document.body.classList.contains('mt3d') || !document.body.classList.contains('directions')) return;
    if (oe && oe.target && oe.target.closest && oe.target.closest('.mt-rt-alt, .leaflet-marker-icon, .leaflet-popup')) return;   // picking another route, or a pin
    if (oe && oe.target && oe.target.classList && oe.target.classList.contains('leaflet-interactive') && !oe.target.classList.contains('mt-rt-sel')) return;   // review fix: a tap on another layer opens only that layer
    if (document.querySelector('dialog[open]')) return;
    const cp = e.containerPoint, pts = r.coords.map(p => map.latLngToContainerPoint(p));
    let best = { d: Infinity, i: 0, t: 0 };
    for (let j = 1; j < pts.length; j++) {
      const a = pts[j - 1], b = pts[j], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((cp.x - a.x) * dx + (cp.y - a.y) * dy) / l2)) : 0, dd = Math.hypot(a.x + t * dx - cp.x, a.y + t * dy - cp.y);
      if (dd < best.d) best = { d: dd, i: j, t };
    }
    if (best.d > 16) return;
    const { cum, spans } = stepSpans(r), at = cum[best.i - 1] + best.t * (cum[best.i] - cum[best.i - 1]);
    let k = spans.findIndex(([a, b], j) => at >= a && at < b && isRoad(r.steps[j]));
    if (k < 0) k = spans.findIndex(([a, b]) => at >= a && at <= b);
    if (k >= 0) offer(k);
  });

  // ---------- "Avoided Roads (N)" in the directions panel ----------
  const box = document.createElement('div'); box.id = 'avRoads'; box.hidden = true;
  box.innerHTML = '<div class="avr-h"><b></b><button type="button" id="avClear">Clear</button></div><small class="avr-n"></small><small class="avr-w">\u26a0\ufe0f Clear puts every avoided road back and finds the route again.</small>';
  box.querySelector('#avClear').addEventListener('click', e => { e.stopPropagation(); clear(); });
  function placeBox() {
    if (box.parentNode) return;
    const av = document.querySelector('#dirbar .avoid'), at = document.getElementById('lrRow') || document.getElementById('dirAttr');
    if (av && av.parentNode) av.after(box); else if (at && at.parentNode) at.before(box);
  }
  function paint() {
    placeBox();
    const n = st.list.length, show = n > 0 && carOrTruck();
    if (box.hidden === show) box.hidden = !show;
    if (!show) return;
    box.querySelector('.avr-h b').textContent = `Avoided Roads (${n})`;
    box.querySelector('.avr-n').textContent = st.list.map(r => r.name).join(', ');
  }
  // closing the directions ends the trip's list
  { const bar = document.getElementById('dirbar'); if (bar) new MutationObserver(() => { if (bar.hidden && st.list.length) { st.list = []; paint(); } }).observe(bar, { attributes: true, attributeFilter: ['hidden'] }); }
  document.addEventListener('mapthis316:mode', () => setTimeout(paint, 0));
  paint();

  const css = document.createElement('style');
  css.textContent = `
  #avRoads { margin:0 0 8px; padding:6px 12px 8px; border-radius:14px; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--chip, rgba(127,127,127,.12)); }
  #avRoads[hidden] { display:none !important; }
  #avRoads .avr-h { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:36px; }
  #avRoads .avr-h b { font-size:15px; }
  #avRoads #avClear { border:0; border-radius:16px; min-height:34px; padding:0 16px; background:#d32f2f; color:#fff; font:700 14px/1 system-ui, sans-serif; }
  #avRoads small { display:block; font-size:12.5px; line-height:1.35; color:var(--muted, #5f6368); }
  #avRoads .avr-w { margin-top:3px; color:#b3261e; } body.dark #avRoads .avr-w { color:#f28b82; }
  body.dark #avRoads { outline-color:#8ab4f8; }
  #steps li[value] { cursor:pointer; }`;
  document.head.appendChild(css);
  window.MT_AVOID = { count, boxes, polys, ok, offer, clear, stretch, spots, get list() { return live().slice(); } };
})();
