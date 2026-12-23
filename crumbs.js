// MapTHis316 add-on: breadcrumb trail.
// A switch in the layers menu that can stay on. While it's on and the map is open, every place you drive is added to a
// thin lasting line, so you can see where you've been and pick a different road next time. It shows on every map
// (My Map, New England Trucking Map and the rest).
// The trail is kept only on this phone (localStorage, key myMapCrumbTrail, so Back up / Restore includes it) and is never
// sent anywhere. Points are thinned (about every 300 m on straight roads, closer on bends) and the oldest are dropped
// past a limit, so the map stays quick. A web page can't use GPS while the phone is locked or the map is in the
// background, so the trail only grows while the map is open on screen.
// Dec 21 (MJ: the trail is "all over the place"): points go through the same drift rule as the odometer
// (app.makeDriftPath), so a parked phone adds nothing and a drive draws a clean line. The time of the last point is
// kept with the trail, so fixes the Android app replays after a reload aren't drawn a second time.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const ON_KEY = 'myMapCrumbs', TRAIL_KEY = 'myMapCrumbTrail';
  const MI = 1609.344;
  const U = window.MT_UNITS;   // Units in the three dots menu: miles or km
  const MIN_STEP = 25;        // metres: ignore smaller moves (GPS jitter)
  const STRAIGHT_STEP = 300;  // metres: on a straight road keep a point this often
  const TURN = 12;            // degrees: a bend this sharp keeps a point sooner
  const STRAY = 8;            // metres: keep a point whenever the straight line would stray this far from where you drove (MJ, Dec 22)
  const MAX_ACC = 60;         // metres: skip fixes rougher than this
  const GAP_MS = 5 * 60000;   // a pause this long starts a new piece of line
  const JUMP = 3000;          // metres: a jump this far (tunnel, bad fix) starts a new piece instead of drawing across
  const MAX_SPEED = 75;       // m/s (~170 mph): faster than this between fixes is a bad fix
  const MAX_POINTS = 120000;  // the oldest points go past this
  const SAVE_EVERY = 20000;

  // ---------- stored trail: pieces of line, each as delta-coded integers (1e5 degrees), which is small ----------
  function encode(seg) {
    let pl = 0, pg = 0; const out = [];
    for (const [la, lg] of seg) { const a = Math.round(la * 1e5), b = Math.round(lg * 1e5); out.push(a - pl, b - pg); pl = a; pg = b; }
    return out.join(',');
  }
  function decode(str) {
    const n = String(str || '').split(',').map(Number), seg = []; let a = 0, b = 0;
    for (let i = 0; i + 1 < n.length; i += 2) { if (!isFinite(n[i]) || !isFinite(n[i + 1])) return []; a += n[i]; b += n[i + 1]; seg.push([a / 1e5, b / 1e5]); }
    return seg;
  }
  function loadTrail() {
    try {
      const o = JSON.parse(store.get(TRAIL_KEY) || 'null');
      if (o && Array.isArray(o.segs)) return { segs: o.segs.map(decode).filter(s => s.length), since: o.since || null, keptAt: +o.at || 0 };
    } catch { }
    return { segs: [], since: null, keptAt: 0 };
  }

  const cr = { on: store.get(ON_KEY) === '1', watch: null, dirty: false, last: null, lastAt: 0, anchor: null, float: null, resume: false, saveT: null, path: null, ...loadTrail() };
  if (cr.keptAt) cr.lastAt = cr.keptAt;
  const count = () => cr.segs.reduce((n, s) => n + s.length, 0);
  function trim() {
    let n = count();
    while (n > MAX_POINTS && cr.segs.length) {
      const s = cr.segs[0], cut = Math.min(s.length, n - MAX_POINTS);
      if (cut >= s.length - 1) { cr.segs.shift(); n -= s.length; } else { s.splice(0, cut); n -= cut; }
    }
  }
  function save() {
    if (!cr.dirty) return;
    trim();
    const body = JSON.stringify({ v: 1, since: cr.since, at: cr.lastAt || 0, segs: cr.segs.filter(s => s.length > 1).map(encode) });
    try { localStorage.setItem(TRAIL_KEY, body); cr.dirty = false; }
    catch {   // storage full: drop the oldest quarter and try once more
      const drop = Math.ceil(cr.segs.length / 4); cr.segs.splice(0, drop);
      try { localStorage.setItem(TRAIL_KEY, JSON.stringify({ v: 1, since: cr.since, at: cr.lastAt || 0, segs: cr.segs.filter(s => s.length > 1).map(encode) })); cr.dirty = false; toast('Phone storage is full, so the oldest part of your trail was dropped', 4000); } catch { }
    }
  }

  // ---------- drawing (one canvas line for the whole trail keeps it quick) ----------
  const canCanvas = (() => { try { return !!(L.canvas && document.createElement('canvas').getContext('2d')); } catch { return false; } })();
  const renderer = canCanvas ? L.canvas({ padding: 0.3 }) : undefined;
  const opts = (casing) => ({ renderer, interactive: false, pmIgnore: true, smoothFactor: 1.5, lineCap: 'round', lineJoin: 'round', ...(casing ? { color: '#000', weight: 6, opacity: 0.35 } : { color: lineColor(), weight: 3, opacity: 0.95 }) });
  function lineColor() { const b = document.body.classList; return b.contains('dark') ? '#ff4dff' : b.contains('hivis') ? '#d500f9' : '#aa00ff'; }
  const layer = L.layerGroup();
  const casing = L.polyline([], opts(true)).addTo(layer);
  const line = L.polyline([], opts(false)).addTo(layer);
  // MJ (Dec 21): the trail showed a shadow while pinch-zooming (its dark edge blurred as the picture scaled). The edge steps
  // out while a zoom is going on and comes back sharp when it ends.
  map.on('zoomstart', () => casing.setStyle({ opacity: 0 })); map.on('zoomend', () => casing.setStyle({ opacity: 0.35 }));
  function redraw() {
    const segs = cr.segs.filter(s => s.length > 1);
    casing.setLatLngs(segs); line.setLatLngs(segs); line.setStyle({ color: lineColor() });
  }
  new MutationObserver(() => { if (cr.on) line.setStyle({ color: lineColor() }); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---------- adding points ----------
  const bearing = (a, b) => { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return (Math.atan2(y, x) / r + 360) % 360; };
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  // the last point of a piece "floats" with you until the road bends or you've gone STRAIGHT_STEP, then it's kept
  const P = ll => [+ll.lat.toFixed(5), +ll.lng.toFixed(5)];
  function newPiece(ll, at) { cr.segs.push([P(ll)]); cr.anchor = ll; cr.float = null; cr.last = ll; cr.lastAt = at; cr.run = []; }
  // how far (metres) the fixes since the last kept point lie from a straight line drawn from that point to here
  function stray(a, b, pts) {
    const k = Math.cos(a.lat * Math.PI / 180) * 111320, m = 110540;
    const bx = (b.lng - a.lng) * k, by = (b.lat - a.lat) * m, L2 = bx * bx + by * by;
    let worst = 0;
    for (const p of pts) {
      const px = (p.lng - a.lng) * k, py = (p.lat - a.lat) * m;
      const t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
      const dx = px - t * bx, dy = py - t * by; worst = Math.max(worst, Math.sqrt(dx * dx + dy * dy));
    }
    return worst;
  }
  function addFix(lat, lng, acc, at) {
    if (!cr.on || !isFinite(lat) || !isFinite(lng)) return false;
    if (acc != null && acc > MAX_ACC) return false;
    at = at || Date.now();
    const ll = L.latLng(lat, lng);
    if (!cr.since) cr.since = at;
    const seg = cr.segs[cr.segs.length - 1];
    if (!cr.last || !cr.anchor || !seg) { newPiece(ll, at); cr.dirty = true; return true; }
    const moved = cr.last.distanceTo(ll), dt = Math.max(1, (at - cr.lastAt) / 1000);
    if (moved / dt > MAX_SPEED && at - cr.lastAt <= GAP_MS) return false;   // a bad fix
    if (at - cr.lastAt > GAP_MS || moved > JUMP) { newPiece(ll, at); cr.dirty = true; return true; }
    const d = cr.anchor.distanceTo(ll);
    if (d < MIN_STEP) { if (moved >= 5) { (cr.run = cr.run || []).push(ll); if (cr.run.length > 400) cr.run.shift(); } return false; }
    const b = bearing(cr.anchor, ll), run = cr.run || [];
    const bend = cr.float && cr.anchor.distanceTo(cr.float) >= MIN_STEP && (angDiff(b, bearing(cr.anchor, cr.float)) >= TURN || stray(cr.anchor, ll, run) > STRAY);
    if (bend) {
      cr.anchor = cr.float; seg.push(P(ll)); cr.float = ll; cr.run = [];  // the bend: keep where you were, float on
    } else {
      if (cr.float) seg[seg.length - 1] = P(ll); else seg.push(P(ll));
      if (d >= STRAIGHT_STEP) { cr.anchor = ll; cr.float = null; cr.run = []; } else { cr.float = ll; run.push(ll); if (run.length > 400) run.shift(); cr.run = run; }
    }
    cr.last = ll; cr.lastAt = at; cr.dirty = true;
    return true;
  }
  // through the drift rule first: only moves it counts are drawn (one rule for every trail on a map, slower on foot)
  const slow = () => ['foot', 'bike'].includes(app.mode) || app.curMap === 'at';
  function gated(lat, lng, acc, at, v) {
    if (!cr.on || !isFinite(lat) || !isFinite(lng)) return false;
    at = at || Date.now();
    if (cr.lastAt && at <= cr.lastAt) return false;                         // already drawn up to here (a replay after a reload)
    if (!app.makeDriftPath) return addFix(lat, lng, acc, at);               // older page without the drift rule
    if (!cr.path) {
      const seg = cr.segs[cr.segs.length - 1], end = seg && seg[seg.length - 1];
      cr.path = app.makeDriftPath({ minV: () => slow() ? 1.0 : 0, last: end && cr.lastAt ? { ll: L.latLng(end[0], end[1]), at: cr.lastAt } : null });
    }
    const r = cr.path.feed(L.latLng(lat, lng), acc, at, v);
    let any = false;
    r.pts.forEach(p => { if (addFix(p.ll.lat, p.ll.lng, null, p.at)) any = true; });
    return any;
  }
  function onPos(pos) { const c = pos.coords; if (gated(c.latitude, c.longitude, c.accuracy, pos.timestamp || Date.now(), c.speed)) redraw(); }

  // ---------- GPS ----------
  function gpsOn() {
    if (!navigator.geolocation || cr.watch != null) return;
    try {
      cr.watch = navigator.geolocation.watchPosition(onPos, e => {
        if (e && e.code === 1) { gpsOff(); toast('Location isn\u2019t allowed, so the breadcrumb trail can\u2019t grow', 4000); updBtn(); }
      }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
    } catch { cr.watch = null; }
  }
  function gpsOff() { if (cr.watch != null) { try { navigator.geolocation.clearWatch(cr.watch); } catch { } } cr.watch = null; }
  // when the trail was left on, start again on open only if the phone already allows location (no surprise prompt)
  async function gpsIfAllowed() {
    try { if (navigator.permissions && navigator.permissions.query && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') gpsOn(); else if (app.whenLocationAllowed) app.whenLocationAllowed(() => { if (cr.on) gpsIfAllowed(); }); } catch { }
  }
  map.on('locationfound', e => { if (cr.on && gated(e.latlng.lat, e.latlng.lng, e.accuracy, Date.now(), null)) redraw(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { save(); cr.resume = cr.watch != null; gpsOff(); }
    else if (cr.resume && cr.on) { cr.resume = false; gpsOn(); }
  });
  window.addEventListener('pagehide', save);

  function setOn(on, fromTap) {
    cr.on = on; store.set(ON_KEY, on ? '1' : '0');
    clearInterval(cr.saveT); cr.saveT = null;
    if (on) {
      redraw(); if (!map.hasLayer(layer)) layer.addTo(map);
      cr.last = null; cr.anchor = null; cr.float = null; cr.path = null;   // a new piece starts from wherever you are now
      if (fromTap) gpsOn(); else gpsIfAllowed();
      cr.saveT = setInterval(save, SAVE_EVERY);
    } else { save(); gpsOff(); map.removeLayer(layer); }
    updBtn();
    if (fromTap) toast(on ? 'Breadcrumb trail on. It grows while the map is open.' : 'Breadcrumb trail off. Your trail is kept.', 3000);
  }

  // ---------- trail options ----------
  function trailMiles() { let m = 0; cr.segs.forEach(s => { for (let i = 1; i < s.length; i++) m += L.latLng(s[i - 1]).distanceTo(L.latLng(s[i])); }); return m; }
  function fitTrail() { const segs = cr.segs.filter(s => s.length > 1); if (!segs.length) return false; map.fitBounds(L.latLngBounds(segs.flat()), { padding: [30, 30] }); return true; }
  async function options() {
    const openDialog = app.openDialog, confirmBox = app.confirmBox;
    if (typeof openDialog !== 'function') return;
    save();
    const n = count(), m = trailMiles();
    const since = cr.since ? new Date(cr.since).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
    const r = await openDialog(`<h2>Breadcrumb Trail</h2>
      <p>${n > 1 ? `About ${Math.round(U.distN(m)).toLocaleString()} ${U.duWord} of trail${since ? ` since ${since}` : ''}.` : 'No trail yet. It starts once you drive with the map open.'}</p>
      <p class="hint">It only grows while the map is open on screen, because phones don\u2019t give web pages GPS when they\u2019re locked or in the background. It stays on this phone, and Back up in the More menu saves it too.</p>
      <div class="row"><button value="cancel">Close</button>${n > 1 ? '<button value="show">Show Whole Trail</button><button value="clear" class="bad">Clear Trail</button>' : ''}</div>${n > 1 ? '<p class="wipe-note">Clear Trail erases your whole breadcrumb trail. It can\u2019t be undone.</p>' : ''}`);
    if (r === 'show') { fitTrail(); return; }
    if (r !== 'clear') return;
    if (typeof confirmBox === 'function' && !(await confirmBox('Clear your whole breadcrumb trail? This can\u2019t be undone unless you have a backup.', 'Clear Trail'))) return;
    cr.segs = []; cr.since = null; cr.last = null; cr.anchor = null; cr.float = null; cr.path = null; cr.dirty = true; save(); redraw();
    toast('Breadcrumb trail cleared', 2500);
  }

  // ---------- layers menu: the switch and its options ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'crumbsBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 19c3-.5 4-3 6-5s4-1.5 6-4 2-4 4-5" fill="none" stroke="#aa00ff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="0.1 4.2"/><circle cx="4" cy="19" r="2.2" fill="#aa00ff"/></svg></span><span class="crl">Breadcrumb Trail</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!cr.on, true); });
  const set = document.createElement('button');
  set.type = 'button'; set.id = 'crumbsSetBtn'; set.className = 'shset';
  set.innerHTML = '<span class="aa" aria-hidden="true">\u2699</span><span>Breadcrumb Trail Options</span>';
  set.addEventListener('click', e => { e.stopPropagation(); options(); });
  function updBtn() {
    btn.setAttribute('aria-pressed', cr.on);
    btn.querySelector('.crl').textContent = cr.on ? (cr.watch != null || !navigator.geolocation ? 'Breadcrumb Trail: On' : 'Breadcrumb Trail: Tap Locate to Start') : 'Breadcrumb Trail';
    set.hidden = !cr.on && count() < 2;
  }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) {
    const a = menu.querySelector('#pinGroupsBtn') || menu.querySelector('#ctrBtn');
    a ? a.after(btn) : menu.appendChild(btn); btn.after(set);
  }
  // the Locate button is a tap, so it can start GPS for the trail when the phone hasn't allowed it yet
  const loc = document.getElementById('locate');
  if (loc) loc.addEventListener('click', () => { if (cr.on && cr.watch == null) { gpsOn(); setTimeout(updBtn, 50); } });

  if (cr.on) setOn(true, false); else updBtn();
  setTimeout(updBtn, 1500);
  app.crumbs = { cr, setOn, addFix, gated, onPos, save, load: loadTrail, encode, decode, count, trailMiles, fitTrail, options, MAX_POINTS };
})();
