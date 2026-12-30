// MapTHis316 add-on (Build 144, Build F-1): As the Crow Flies. On the Land Nav & Trails Map only, in Layers > Land Nav &
// Trails > Land Nav Tools. Off to start.
// - A straight line to any point, with waypoints. While the card is open, tap the map to add a point: points are numbered
//   1, 2, 3... and a straight line runs through them. The first leg starts at your location when location is on (where
//   you were when you added the first point), otherwise at the first point you tapped.
// - The card shows the distance and compass direction (degrees true, with N, NE, E...) from where you are to the next
//   point, the distance left to the end through the points, and the length of the whole line. They update as you walk.
//   When you're within about 15 m of the next point (or your GPS accuracy if that's rougher, up to 40 m) it steps on to
//   the one after it.
// - Undo Last Point takes the last point back. Clear (red) removes them all; it asks first when there's more than one.
//   Fold the card to move around the map without adding points (taps only add points while the card is open).
// - Pure math on a round Earth (great-circle), no network: it works with no signal. Distances follow Units (units.js).
// - Kept on this phone (myMapCrow): the points and where the line starts, so the line is still there after a reload.
// - Battery: no GPS of its own and no timers. It listens to the fixes the map already gets (mapthis316:fix). If location
//   was off it turns it on, and back off when this tool goes off, unless another Land Nav tool still uses it.
// - It doesn't take taps while Measure, Waypoint Projection's or Range Finder's pick, the corridor pick or drawing is on.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L || typeof app.lnDock !== 'function') return;
  const map = app.map, toast = app.toast || (() => { });
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const U = () => window.MT_UNITS;
  const KEY = 'myMapCrow', REACH = 15, REACH_MAX = 40, MAX_PTS = 50;
  const R = 6371008.8, RAD = Math.PI / 180;
  const onAt = () => (app.curMap || 'main') === 'at';
  const okNum = v => typeof v === 'number' && isFinite(v);
  const r6 = v => Math.round(v * 1e6) / 1e6;

  // ---------- the math (round Earth) ----------
  function dist(a, b) {
    const p1 = a.lat * RAD, p2 = b.lat * RAD, dp = p2 - p1, dl = (b.lng - a.lng) * RAD;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {   // initial great-circle bearing, degrees from true north
    const p1 = a.lat * RAD, p2 = b.lat * RAD, dl = (b.lng - a.lng) * RAD;
    const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return ((Math.atan2(y, x) / RAD) + 360) % 360;
  }
  const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = b => POINTS[Math.round(((b % 360) + 360) % 360 / 45) % 8];
  const deg3 = b => String(Math.round(b) % 360).padStart(3, '0') + '\u00b0';
  const dTxt = m => { const u = U(); return u && u.dist ? u.dist(m) : `${Math.round(m)} m`; };

  // ---------- saved points ----------
  const st = { on: false, pts: [], anchor: null, next: 0, me: null, acc: null, startedLoc: false, listening: false };
  try {
    const o = JSON.parse(store.get(KEY) || 'null');
    if (o && Array.isArray(o.pts)) st.pts = o.pts.filter(p => Array.isArray(p) && okNum(p[0]) && okNum(p[1])).slice(0, MAX_PTS).map(p => L.latLng(p[0], p[1]));
    if (o && Array.isArray(o.anchor) && okNum(o.anchor[0]) && okNum(o.anchor[1])) st.anchor = L.latLng(o.anchor[0], o.anchor[1]);
    if (o && okNum(o.next)) st.next = Math.max(0, Math.min(st.pts.length, o.next | 0));
  } catch { }
  const save = () => store.set(KEY, JSON.stringify({ pts: st.pts.map(p => [r6(p.lat), r6(p.lng)]), anchor: st.anchor ? [r6(st.anchor.lat), r6(st.anchor.lng)] : null, next: st.next }));
  const line = () => (st.anchor ? [st.anchor] : []).concat(st.pts);   // the whole line, first leg included
  const lenOf = pts => { let d = 0; for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]); return d; };

  // ---------- the map drawing ----------
  const layer = L.layerGroup();
  const ptIcon = (n, cls) => L.divIcon({ className: 'cf-pt' + (cls ? ' ' + cls : ''), iconSize: [24, 24], iconAnchor: [12, 12], html: `<span>${n}</span>` });
  // the live leg, from where you are to the next point: only its two ends move with each fix
  const leg = L.polyline([], { color: '#1a73e8', weight: 2, opacity: .9, dashArray: '4 6', interactive: false, pmIgnore: true });
  const moveLeg = () => leg.setLatLngs(st.me && st.next < st.pts.length ? [st.me, st.pts[st.next]] : []);
  function draw() {
    layer.clearLayers();
    const all = line();
    if (all.length > 1) {
      L.polyline(all, { color: '#fff', weight: 6, opacity: .8, interactive: false, pmIgnore: true }).addTo(layer);
      L.polyline(all, { color: '#1a73e8', weight: 3, opacity: .95, interactive: false, pmIgnore: true }).addTo(layer);
    }
    if (st.anchor) L.circleMarker(st.anchor, { radius: 5, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(layer);
    layer.addLayer(leg); moveLeg();
    st.pts.forEach((p, i) => L.marker(p, { icon: ptIcon(i + 1, i < st.next ? 'done' : i === st.next ? 'next' : ''), keyboard: false, interactive: false, pmIgnore: true, title: `Point ${i + 1}` }).addTo(layer));
    const show = st.on && onAt();
    if (show && !map.hasLayer(layer)) layer.addTo(map);
    if (!show && map.hasLayer(layer)) map.removeLayer(layer);
  }

  // ---------- the card ----------
  const ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="4.5" cy="19.5" r="2.5" fill="#1a73e8"/><path d="M6.3 17.7 18 6" stroke="#1a73e8" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="2" fill="#fff" stroke="#1a73e8" stroke-width="1.6"/><path d="M15 3.5h6v6" fill="none" stroke="#2e7d32" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const card = document.createElement('section');
  card.className = 'ln-card'; card.id = 'crowCard'; card.hidden = true; card.setAttribute('aria-label', 'As the Crow Flies');
  card.innerHTML = app.lnCardHead(ICO, 'As the Crow Flies', 'Turn As the Crow Flies Off') + `<div class="ln-bd">
    <div class="cf-big" aria-live="polite"></div>
    <dl><div><dt data-k="nl">To the Next Point</dt><dd data-k="nd">--</dd></div><div><dt>Direction (True)</dt><dd data-k="nb">--</dd></div>
      <div><dt>Left to the End</dt><dd data-k="left">--</dd></div><div><dt>Whole Line</dt><dd data-k="all">--</dd></div></dl>
    <div class="ln-btns"><button type="button" data-a="undo">Undo Last Point</button><button type="button" class="bad" data-a="clear">Clear</button></div>
    <small class="ln-note cf-warn">Clear removes every point. With more than one point it asks first.</small>
    <small class="ln-note cf-hint"></small></div>`;
  app.lnDock().appendChild(card);
  const q = s => card.querySelector(s);
  const fill = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  function paint() {
    if (!st.on) return;
    const n = st.pts.length, nx = st.next < n ? st.pts[st.next] : null;
    let big = '', mini = '';
    fill(q('[data-k="nl"]'), nx ? `To Point ${st.next + 1}` : 'To the Next Point');
    if (!n) { big = 'Tap the Map to Add a Point'; mini = 'No Points'; }
    else if (!nx) { big = 'You\u2019ve Reached the Last Point'; mini = 'Done'; }
    else if (st.me) { const d = dist(st.me, nx), b = bearing(st.me, nx); big = `Point ${st.next + 1}: ${dTxt(d)} ${cardinal(b)}`; mini = `${st.next + 1} \u00b7 ${dTxt(d)} \u00b7 ${deg3(b)} ${cardinal(b)}`; }
    else { big = 'Waiting for Your Location'; mini = `${n} Point${n === 1 ? '' : 's'}`; }
    fill(q('.cf-big'), big); fill(q('.ln-mini'), mini);
    if (nx && st.me) { const b = bearing(st.me, nx); fill(q('[data-k="nd"]'), dTxt(dist(st.me, nx))); fill(q('[data-k="nb"]'), `${deg3(b)} ${cardinal(b)}`); }
    else { fill(q('[data-k="nd"]'), '--'); fill(q('[data-k="nb"]'), '--'); }
    fill(q('[data-k="left"]'), nx && st.me ? dTxt(dist(st.me, nx) + lenOf(st.pts.slice(st.next))) : '--');
    fill(q('[data-k="all"]'), line().length > 1 ? dTxt(lenOf(line())) : '--');
    q('[data-a="undo"]').disabled = !n; q('[data-a="clear"]').disabled = !n;
    fill(q('.cf-hint'), card.classList.contains('folded') ? '' : !n ? 'Tap the map to add points. Fold the card to move the map without adding points.'
      : !st.me ? 'Distances to the next point show once your location is known.' : 'Tap the map to add more points. Works with no signal.');
  }

  // ---------- taps on the map add points (only while the card is open) ----------
  const busy = () => { const b = document.body;
    if (b.classList.contains('wp-picking') || b.classList.contains('rng-picking') || b.classList.contains('corr-pick')) return true;
    if (app.measure && app.measure.state && app.measure.state.on) return true;
    try { const pm = map.pm; if (pm && ((pm.globalDrawModeEnabled && pm.globalDrawModeEnabled()) || pm.globalEditModeEnabled() || pm.globalRemovalModeEnabled())) return true; } catch { }
    return false; };
  const taking = () => st.on && onAt() && !card.hidden && !card.classList.contains('folded');
  // a tap that closes a menu, panel or card (Layers, the tools column, a pin's card...) only closes it: one-menu.js and the
  // map shut those on the same tap before this sees it, so what was open is noted when the finger goes down
  const OPEN_SEL = '.layers .lmenu:not([hidden]), #menu:not([hidden]), #palette:not([hidden]), #helpBox:not([hidden]), #results:not([hidden]), #routeMenu:not([hidden]), #nearbar:not([hidden]), #corrbar:not([hidden]), #wpbar:not([hidden]), #rangebar:not([hidden]), #placesHub:not([hidden]), #wikiSheet:not([hidden]), #hosbar:not([hidden]), #goldbar:not([hidden])';
  let downOpen = false;
  const onDown = () => { const b = document.body; downOpen = !!(b.classList.contains('cs-open') || b.classList.contains('card-open') || (map._popup && map.hasLayer(map._popup)) || document.querySelector(OPEN_SEL)); };
  function onTap(e) { const was = downOpen; downOpen = false; if (was || !taking() || busy() || !e || !e.latlng) return; addPoint(e.latlng); }
  function addPoint(ll) {
    if (st.pts.length >= MAX_PTS) { toast(`Up to ${MAX_PTS} points. Clear or undo some first.`, 2600); return false; }
    ll = L.latLng(ll);
    if (!st.pts.length) { st.anchor = st.me ? L.latLng(st.me) : null; st.next = 0; }
    st.pts.push(ll); save(); draw(); paint();
    return true;
  }
  function undo() {
    if (!st.pts.length) return;
    st.pts.pop(); if (!st.pts.length) { st.anchor = null; st.next = 0; } else st.next = Math.min(st.next, st.pts.length);
    save(); draw(); paint();
  }
  async function clear(skipAsk) {
    if (!st.pts.length) return true;
    if (!skipAsk && st.pts.length > 1 && typeof app.confirmBox === 'function' && !(await app.confirmBox(`Clear all ${st.pts.length} points and the line? This can\u2019t be undone.`, 'Clear'))) return false;
    st.pts = []; st.anchor = null; st.next = 0; save(); draw(); paint();
    toast('Points cleared', 1800);
    return true;
  }

  // ---------- your location (the map's own fixes) ----------
  function onFix(e) {
    const c = e.detail && e.detail.coords; if (!c || !okNum(c.latitude) || !okNum(c.longitude)) return;
    if (c.accuracy != null && c.accuracy > 100) return;
    st.me = L.latLng(c.latitude, c.longitude); st.acc = okNum(c.accuracy) ? c.accuracy : null;
    const reach = Math.max(REACH, Math.min(REACH_MAX, st.acc || 0));
    let stepped = false;
    while (st.next < st.pts.length && dist(st.me, st.pts[st.next]) <= reach) { st.next++; stepped = true; }
    if (stepped) { save(); draw(); toast(st.next >= st.pts.length ? 'You\u2019ve reached the last point' : `Point ${st.next} reached. On to point ${st.next + 1}.`, 2600); }
    else moveLeg();
    paint();
  }

  // ---------- on and off ----------
  const othersUseLoc = () => (app.paceCounter && app.paceCounter.o && app.paceCounter.o.state === 'run') || (app.backtrack && app.backtrack.on) || (app.azimuth && app.azimuth.on) || (app.offTrail && app.offTrail.on);
  function setOn(v, say) {
    v = !!v && onAt();
    if (v === st.on) { paint(); return; }
    st.on = v; btn.setAttribute('aria-pressed', String(v)); card.hidden = !v;
    if (v) {
      app.lnFold(card, false);
      if (!st.listening) { document.addEventListener('mapthis316:fix', onFix); map.getContainer().addEventListener('pointerdown', onDown, true); map.on('click', onTap); st.listening = true; }
      const ll = app.meLL; if (ll) st.me = L.latLng(ll);
      const fm = app.followMe; if (fm && !fm.on) { try { fm.start(false); st.startedLoc = true; } catch { } }
      draw(); paint();
      if (say) toast(st.pts.length ? 'As the Crow Flies on' : 'As the Crow Flies on. Tap the map to add points.', 2600);
    } else {
      if (st.listening) { document.removeEventListener('mapthis316:fix', onFix); map.getContainer().removeEventListener('pointerdown', onDown, true); map.off('click', onTap); st.listening = false; }
      downOpen = false;
      st.me = null; draw();
      const fm = app.followMe; if (st.startedLoc && fm && fm.on && !othersUseLoc()) { try { fm.stop(true); } catch { } }
      st.startedLoc = false;
      if (say) toast('As the Crow Flies off', 1800);
    }
  }
  card.addEventListener('ln-fold', () => paint());
  card.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('ln-fold')) { app.lnFold(card, !card.classList.contains('folded')); return; }
    if (b.classList.contains('ln-x')) { setOn(false, true); return; }
    if (b.dataset.a === 'undo') undo(); else if (b.dataset.a === 'clear') clear();
  });

  // ---------- the switch: Layers > Land Nav & Trails > Land Nav Tools ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'crowBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICO.replace('<svg ', '<svg width="22" height="22" ')}</span>As the Crow Flies`;
  btn.title = 'A straight line to any point, with distance and direction';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }
  document.addEventListener('mapthis316:map', () => setTimeout(() => { if (st.on && !onAt()) setOn(false, false); }, 0));
  document.addEventListener('mapthis316:units', paint);

  const css = document.createElement('style');
  css.textContent = `
  #crowCard .cf-big { margin-top:2px; font-size:16px; font-weight:800; line-height:1.2; color:#1a73e8; }
  #crowCard .cf-hint:empty { display:none; }
  #crowCard .ln-btns button[data-a="clear"] { flex:0 0 auto; }
  #crowCard.folded .cf-warn { display:none; }
  .cf-pt { background:none; border:0; }
  .cf-pt span { display:grid; place-items:center; width:22px; height:22px; border-radius:50%; background:#fff; color:#0b57d0; border:2px solid #1a73e8; box-sizing:border-box; font:800 12px/1 system-ui, sans-serif; box-shadow:0 1px 4px rgba(0,0,0,.35); }
  .cf-pt.next span { background:#1a73e8; color:#fff; border-color:#fff; }
  .cf-pt.done span { opacity:.55; }
  body.dark #crowCard .cf-big { color:#8ab4f8; }
  body.dark .cf-pt span { background:#202124; color:#8ab4f8; border-color:#8ab4f8; }
  body.dark .cf-pt.next span { background:#8ab4f8; color:#202124; border-color:#202124; }`;
  document.head.appendChild(css);
  app.crowFlies = { setOn, addPoint, undo, clear, dist, bearing, cardinal, line, card, btn, layer,
    get on() { return st.on; }, get pts() { return st.pts.slice(); }, get next() { return st.next; }, get me() { return st.me; } };
})();
