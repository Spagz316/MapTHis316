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
// Friday build (MJ): two switches in Layers > My Travels. Record Breadcrumb Trail is on at first, so the trail records on
// every map; Show Breadcrumb Trail (off at first) only shows or hides the line. Recording uses the GPS the map already has
// running for your location dot (follow-me.js), so it adds no GPS of its own, and it pauses while Ghost Mode is on.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const ON_KEY = 'myMapCrumbs', TRAIL_KEY = 'myMapCrumbTrail', REC_KEY = 'myMapCrumbRec', SHOW_KEY = 'myMapCrumbShow';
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
  // Build 138 (Speed-Colored Tracks): version 2 keeps your speed at each point too (a third number, tenths of a metre a
  // second, -1 where it isn't known). Version 1 trails (no speed) still load; their points just have no speed.
  function encode(seg, v2) {
    let pl = 0, pg = 0; const out = [];
    for (const p of seg) { const a = Math.round(p[0] * 1e5), b = Math.round(p[1] * 1e5); out.push(a - pl, b - pg); if (v2) out.push(p[2] >= 0 ? Math.round(p[2] * 10) : -1); pl = a; pg = b; }
    return out.join(',');
  }
  function decode(str, v2) {
    const n = String(str || '').split(',').map(Number), seg = [], k = v2 ? 3 : 2; let a = 0, b = 0;
    for (let i = 0; i + k - 1 < n.length; i += k) {
      if (!isFinite(n[i]) || !isFinite(n[i + 1])) return []; a += n[i]; b += n[i + 1];
      if (v2 && isFinite(n[i + 2]) && n[i + 2] >= 0) seg.push([a / 1e5, b / 1e5, n[i + 2] / 10]); else seg.push([a / 1e5, b / 1e5]);
    }
    return seg;
  }
  function loadTrail() {
    try {
      const o = JSON.parse(store.get(TRAIL_KEY) || 'null');
      if (o && Array.isArray(o.segs)) return { segs: o.segs.map(s => decode(s, o.v === 2)).filter(s => s.length), since: o.since || null, keptAt: +o.at || 0 };
    } catch { }
    return { segs: [], since: null, keptAt: 0 };
  }

  // record: on unless turned off; show: off at first (a phone that had the old one switch on keeps seeing its trail)
  const cr = { on: store.get(REC_KEY) !== '0', show: store.get(SHOW_KEY) != null ? store.get(SHOW_KEY) === '1' : store.get(ON_KEY) === '1', watch: null, dirty: false, last: null, lastAt: 0, anchor: null, float: null, resume: false, saveT: null, path: null, ...loadTrail() };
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
    const body = JSON.stringify({ v: 2, since: cr.since, at: cr.lastAt || 0, segs: cr.segs.filter(s => s.length > 1).map(s => encode(s, true)) });
    try { localStorage.setItem(TRAIL_KEY, body); cr.dirty = false; }
    catch {   // storage full: drop the oldest quarter and try once more
      const drop = Math.ceil(cr.segs.length / 4); cr.segs.splice(0, drop);
      try { localStorage.setItem(TRAIL_KEY, JSON.stringify({ v: 2, since: cr.since, at: cr.lastAt || 0, segs: cr.segs.filter(s => s.length > 1).map(s => encode(s, true)) })); cr.dirty = false; toast('Phone storage is full, so the oldest part of your trail was dropped', 4000); } catch { }
    }
  }

  // ---------- drawing (one canvas line for the whole trail keeps it quick) ----------
  const canCanvas = (() => { try { return !!(L.canvas && document.createElement('canvas').getContext('2d')); } catch { return false; } })();
  const renderer = canCanvas ? L.canvas({ padding: 0.3 }) : undefined;
  const opts = (casing) => ({ renderer, interactive: false, pmIgnore: true, smoothFactor: 1.5, lineCap: 'round', lineJoin: 'round', ...(casing ? { color: '#000', weight: 5.4, opacity: 0.35 } : { color: lineColor(), weight: 2.7, opacity: 0.95 }) });
  function lineColor() { const b = document.body.classList; return b.contains('dark') ? '#ff4dff' : b.contains('hivis') ? '#d500f9' : '#aa00ff'; }
  const layer = L.layerGroup();
  const casing = L.polyline([], opts(true)).addTo(layer);
  const line = L.polyline([], opts(false)).addTo(layer);
  // MJ (Dec 21): the trail showed a shadow while pinch-zooming (its dark edge blurred as the picture scaled). The edge steps
  // out while a zoom is going on and comes back sharp when it ends.
  map.on('zoomstart', () => casing.setStyle({ opacity: 0 })); map.on('zoomend', () => casing.setStyle({ opacity: 0.35 }));
  // Build 138 (MJ's Build 8): Speed-Colored Tracks. The same trail, coloured by how fast you went: green slow, yellow
  // medium, red fast. Parts of an older trail kept before speeds were saved stay the usual purple. One canvas line per
  // colour, like the plain trail. Battery: the finished pieces are worked out once and kept; a new fix only redoes the
  // piece you're on now, and the map redraws it at most every few seconds (no timer runs while nothing new comes in).
  const SPD_KEY = 'myMapCrumbSpeed', SPD_COLORS = ['', '#00c853', '#ffd600', '#e53935'], SPD_EVERY = 3000;
  cr.spd = store.get(SPD_KEY) === '1';
  const spdLines = SPD_COLORS.map((c, i) => L.polyline([], { ...opts(false), color: i ? c : lineColor(), weight: 3.2 }).addTo(layer));
  // slow and fast in metres a second: on foot, by bike and on the Land Nav & Trails Map under 3 mph and over 10 mph;
  // driving under 30 mph and over 55 mph
  const bands = () => slow() ? [3 * 0.44704, 10 * 0.44704] : [30 * 0.44704, 55 * 0.44704];
  const bucket = (v, b) => !(v >= 0) ? 0 : v < b[0] ? 1 : v < b[1] ? 2 : 3;
  function spdParts(seg, b, out) {   // splits one piece into runs of one colour each; each run carries on from the last point
    let run = null, k = -1;
    for (let i = 1; i < seg.length; i++) {
      const kk = bucket(seg[i][2], b);
      if (kk !== k) { if (run && run.length > 1) out[k].push(roundCorners(run)); run = [seg[i - 1]]; k = kk; }
      run.push(seg[i]);
    }
    if (run && run.length > 1) out[k].push(roundCorners(run));
  }
  const spdCache = { key: '', first: null, parts: null };
  function spdDraw() {
    const segs = cr.segs.filter(s => s.length > 1), b = bands(), lastI = segs.length - 1;
    const key = `${segs.length}|${segs[0] ? segs[0].length : 0}|${b[0]}`;
    if (spdCache.key !== key || spdCache.first !== segs[0]) {   // something besides the piece you're on changed: work the rest out again
      spdCache.parts = [[], [], [], []];
      for (let i = 0; i < lastI; i++) spdParts(segs[i], b, spdCache.parts);
      spdCache.key = key; spdCache.first = segs[0];
    }
    spdCache.draws = (spdCache.draws || 0) + 1;
    const now = [[], [], [], []]; if (lastI >= 0) spdParts(segs[lastI], b, now);
    const all = spdCache.parts.map((p, i) => p.concat(now[i]));
    casing.setLatLngs(all.flat()); line.setLatLngs([]);
    spdLines.forEach((l, i) => l.setLatLngs(all[i]));
    spdLines[0].setStyle({ color: lineColor() });
  }
  let spdT = null, spdAt = 0;
  function redraw(force) {
    if (!cr.show) return;   // hidden: nothing to draw (the trail still grows)
    if (cr.spd) {
      if (force) { clearTimeout(spdT); spdT = null; spdCache.key = ''; }
      else if (Date.now() - spdAt < SPD_EVERY) { if (!spdT) spdT = setTimeout(() => { spdT = null; redraw(); }, SPD_EVERY - (Date.now() - spdAt)); return; }
      spdAt = Date.now(); spdDraw(); return;
    }
    spdLines.forEach(l => { if (l.getLatLngs().length) l.setLatLngs([]); });
    const segs = cr.segs.filter(s => s.length > 1);
    const drawn = segs.map(roundCorners);
    casing.setLatLngs(drawn); line.setLatLngs(drawn); line.setStyle({ color: lineColor() });
  }
  // MJ (Dec 24): smoother corners and a line 10% thinner (weights 3 and 6 went to 2.7 and 5.4). Only the drawing changes:
  // the kept points stay as they are. At a turn the line bends through a short curve that starts and ends at most 8 m
  // either side of the corner (a third of a short side at most), so it stays within the road and never cuts across a block.
  function roundCorners(seg) {
    if (seg.length < 3) return seg;
    const R = 8, k = 111320, out = [seg[0]];
    for (let i = 1; i < seg.length - 1; i++) {
      const a = seg[i - 1], b = seg[i], c = seg[i + 1], cos = Math.cos(b[0] * Math.PI / 180);
      const v1 = [(a[1] - b[1]) * k * cos, (a[0] - b[0]) * k], v2 = [(c[1] - b[1]) * k * cos, (c[0] - b[0]) * k];
      const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
      if (l1 < 1 || l2 < 1) { out.push(b); continue; }
      const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2))));
      if (turn < 0.5 || turn > 2.6) { out.push(b); continue; }   // gentle bends need nothing; a near U-turn keeps its point
      const r = Math.min(R, l1 / 3, l2 / 3), p = [b[0] + (a[0] - b[0]) * r / l1, b[1] + (a[1] - b[1]) * r / l1], q = [b[0] + (c[0] - b[0]) * r / l2, b[1] + (c[1] - b[1]) * r / l2];
      for (let t = 0; t <= 1.0001; t += 0.25) { const u = 1 - t; out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]); }
    }
    out.push(seg[seg.length - 1]);
    return out;
  }
  new MutationObserver(() => { if (cr.show) { line.setStyle({ color: lineColor() }); spdLines[0].setStyle({ color: lineColor() }); } if (cr.spd) keyText(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---------- adding points ----------
  const bearing = (a, b) => { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return (Math.atan2(y, x) / r + 360) % 360; };
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  // the last point of a piece "floats" with you until the road bends or you've gone STRAIGHT_STEP, then it's kept
  // a kept point: [lat, lng] and, since Build 138, your speed there in metres a second (from the move since the last fix)
  const P = (ll, v) => v != null && v >= 0 && isFinite(v) ? [+ll.lat.toFixed(5), +ll.lng.toFixed(5), Math.round(Math.min(v, MAX_SPEED) * 10) / 10] : [+ll.lat.toFixed(5), +ll.lng.toFixed(5)];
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
  const ghost = () => { try { const pv = app.privacy; return !!(pv && pv.ghost && pv.ghost()); } catch { return false; } };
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
    const d = cr.anchor.distanceTo(ll), v = moved / dt;   // your speed since the last fix
    if (d < MIN_STEP) { if (moved >= 5) { (cr.run = cr.run || []).push(ll); if (cr.run.length > 400) cr.run.shift(); } return false; }
    const b = bearing(cr.anchor, ll), run = cr.run || [];
    const bend = cr.float && cr.anchor.distanceTo(cr.float) >= MIN_STEP && (angDiff(b, bearing(cr.anchor, cr.float)) >= TURN || stray(cr.anchor, ll, run) > STRAY);
    if (bend) {
      cr.anchor = cr.float; seg.push(P(ll, v)); cr.float = ll; cr.run = [];  // the bend: keep where you were, float on
    } else {
      if (cr.float) seg[seg.length - 1] = P(ll, v); else seg.push(P(ll, v));
      if (d >= STRAIGHT_STEP) { cr.anchor = ll; cr.float = null; cr.run = []; } else { cr.float = ll; run.push(ll); if (run.length > 400) run.shift(); cr.run = run; }
    }
    cr.last = ll; cr.lastAt = at; cr.dirty = true;
    return true;
  }
  // through the drift rule first: only moves it counts are drawn (one rule for every trail on a map, slower on foot)
  const slow = () => ['foot', 'bike'].includes(app.mode) || app.curMap === 'at';
  function gated(lat, lng, acc, at, v) {
    if (!cr.on || !isFinite(lat) || !isFinite(lng)) return false;
    if (ghost()) { cr.path = null; cr.last = null; cr.anchor = null; cr.float = null; return false; }   // Ghost Mode: nothing recorded; a new piece starts after it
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
  function onPos(pos) { const c = pos && pos.coords; if (!c) return; if (gated(c.latitude, c.longitude, c.accuracy, pos.timestamp || Date.now(), c.speed)) { redraw(); saveSoon(); } }
  // saved about 20 seconds after it grows (no timer runs while nothing new comes in)
  function saveSoon() { if (cr.saveT || !cr.dirty) return; cr.saveT = setTimeout(() => { cr.saveT = null; save(); }, SAVE_EVERY); }

  // ---------- GPS: the fixes the map already gets for your location dot (follow-me.js), and Locate ----------
  document.addEventListener('mapthis316:fix', e => { if (cr.on) onPos(e.detail); });
  map.on('locationfound', e => { if (cr.on && gated(e.latlng.lat, e.latlng.lng, e.accuracy, Date.now(), null)) { redraw(); saveSoon(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('pagehide', save);
  const gpsLive = () => !!(app.followMe && app.followMe.on);

  function setOn(on, fromTap) {   // Record Breadcrumb Trail
    cr.on = on; store.set(REC_KEY, on ? '1' : '0');
    if (on) { cr.last = null; cr.anchor = null; cr.float = null; cr.path = null; }   // a new piece starts from wherever you are now
    else { clearTimeout(cr.saveT); cr.saveT = null; save(); }
    updBtn();
    if (fromTap) toast(on ? (ghost() ? 'Breadcrumb trail recording on. It waits while Ghost Mode is on.' : 'Breadcrumb trail recording on. It grows while the map is open.') : 'Breadcrumb trail recording off. Your trail is kept.', 3000);
  }
  function setShow(on, fromTap) {   // Show Breadcrumb Trail
    cr.show = on; store.set(SHOW_KEY, on ? '1' : '0');
    if (on) { redraw(true); if (!map.hasLayer(layer)) layer.addTo(map); } else { clearTimeout(spdT); spdT = null; map.removeLayer(layer); }
    updBtn();
    if (fromTap) toast(on ? 'Breadcrumb trail showing' : 'Breadcrumb trail hidden. It still records.', 2600);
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
    cr.segs = []; cr.since = null; cr.last = null; cr.anchor = null; cr.float = null; cr.path = null; cr.dirty = true; save(); redraw(true);
    toast('Breadcrumb trail cleared', 2500);
  }

  // ---------- layers menu: two switches and the options ----------
  const ICO = (dash) => `<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 19c3-.5 4-3 6-5s4-1.5 6-4 2-4 4-5" fill="none" stroke="#aa00ff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="${dash}"/><circle cx="4" cy="19" r="2.2" fill="${dash === '0' ? '#d93025' : '#aa00ff'}"/></svg></span>`;
  const btn = document.createElement('button');   // Show Breadcrumb Trail (kept the old id, so its place and help still find it)
  btn.type = 'button'; btn.id = 'crumbsBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = ICO('0.1 4.2') + '<span class="crl">Breadcrumb Trail Show</span><small class="mh">Shows or hides the purple line of where you\u2019ve been. Hiding it doesn\u2019t stop the recording.</small>';
  btn.addEventListener('click', e => { e.stopPropagation(); setShow(!cr.show, true); });
  const rec = document.createElement('button');   // Record Breadcrumb Trail
  rec.type = 'button'; rec.id = 'crumbsRecBtn'; rec.setAttribute('aria-pressed', 'false');
  rec.innerHTML = ICO('0') + '<span class="crl">Breadcrumb Trail Record</span><small class="mh"></small>';
  rec.addEventListener('click', e => { e.stopPropagation(); setOn(!cr.on, true); });
  const set = document.createElement('button');
  set.type = 'button'; set.id = 'crumbsSetBtn'; set.className = 'shset';
  set.innerHTML = '<span class="aa" aria-hidden="true">\u2699</span><span>Breadcrumb Trail Options</span>';
  set.addEventListener('click', e => { e.stopPropagation(); options(); });
  // Speed-Colored Tracks (Build 138): its explanation comes from switch-notes.js; the small key under it shows while it's on
  const spd = document.createElement('button');
  spd.type = 'button'; spd.id = 'crumbsSpdBtn'; spd.setAttribute('aria-pressed', 'false');
  spd.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 19c2-1 3-3 5-4" fill="none" stroke="#00c853" stroke-width="2.8" stroke-linecap="round"/><path d="M8 15c2-1 3-4 6-5" fill="none" stroke="#ffd600" stroke-width="2.8" stroke-linecap="round"/><path d="M14 10c2-1 4-3 7-5" fill="none" stroke="#e53935" stroke-width="2.8" stroke-linecap="round"/></svg></span><span class="crl">Speed-Colored Tracks</span>';
  spd.addEventListener('click', e => { e.stopPropagation(); setSpd(!cr.spd, true); });
  const spdKey = document.createElement('div');
  spdKey.id = 'crumbsSpdKey'; spdKey.className = 'spd-key'; spdKey.dataset.lgAfter = 'crumbsSpdBtn'; spdKey.hidden = true;
  spdKey.innerHTML = '<span class="sk-i"><i style="background:#00c853"></i><b></b></span><span class="sk-i"><i style="background:#ffd600"></i><b></b></span><span class="sk-i"><i style="background:#e53935"></i><b></b></span><span class="sk-i sk-old"><i></i><b>No Speed Kept (Older Trail)</b></span>';
  function keyText() {
    const b = bands(), su = (U && U.su) || 'mph', n = ms => U ? U.speedMs(ms) : Math.round(ms * 2.236936), t = spdKey.querySelectorAll('.sk-i b');
    const w = [`Slow: Under ${n(b[0])} ${su}`, `Medium: ${n(b[0])} to ${n(b[1])} ${su}`, `Fast: Over ${n(b[1])} ${su}`];
    w.forEach((x, i) => { if (t[i].textContent !== x) t[i].textContent = x; });
    spdKey.querySelector('.sk-old i').style.background = lineColor();
  }
  function setSpd(on, fromTap) {   // Speed-Colored Tracks: off at first
    cr.spd = on; store.set(SPD_KEY, on ? '1' : '0');
    if (on && !cr.show) setShow(true, false);   // the colours need the line on the map
    else redraw(true);
    updBtn();
    if (fromTap) toast(on ? 'Speed-Colored Tracks on: green slow, yellow medium, red fast' : 'Speed-Colored Tracks off', 2800);
  }
  const css = document.createElement('style');
  css.textContent = `.layers .lmenu .spd-key { display:flex; flex-wrap:wrap; gap:4px 10px; padding:4px 10px 8px 44px; font-size:12px; line-height:1.3; color:var(--muted, #5f6368); }
  .layers .lmenu .spd-key[hidden] { display:none; }
  .spd-key .sk-i { display:inline-flex; align-items:center; gap:5px; } .spd-key .sk-i i { display:inline-block; width:18px; height:5px; border-radius:3px; }
  .spd-key .sk-i b { font-weight:500; }`;
  document.head.appendChild(css);
  function updBtn() {
    spd.setAttribute('aria-pressed', cr.spd);
    if (spdKey.hidden !== !cr.spd) spdKey.hidden = !cr.spd;
    if (cr.spd) keyText();
    btn.setAttribute('aria-pressed', cr.show);
    rec.setAttribute('aria-pressed', cr.on);
    const mh = rec.querySelector('.mh'), t = !cr.on ? 'Off: nothing new is added. Your trail so far is kept.'
      : ghost() ? 'On, but waiting: Ghost Mode is on, so nothing is recorded until you turn it off.'
      : gpsLive() ? 'On: adds where you go on every map while the map is open, using the location the map already has. It stays on this phone.'
      : 'On: starts once your location is on (tap Recenter). It stays on this phone.';
    if (mh.textContent !== t) mh.textContent = t;
    set.hidden = !cr.on && !cr.show && count() < 2;
  }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) {
    const a = menu.querySelector('#pinGroupsBtn') || menu.querySelector('#ctrBtn');
    // Build I-1 (MJ, Dec 24): Record, Show and the options sit in one Breadcrumb Trail Options drop-down in My Travels;
    // Layers' sorter (menu-groups.js) puts them there, A to Z
    a ? a.after(btn) : menu.appendChild(btn); btn.after(rec); rec.after(set); set.after(spd); spd.after(spdKey);
  }
  document.addEventListener('mapthis316:follow', updBtn);   // location turned on or off
  // the slow and fast speeds follow the map and mode (on foot or driving) and the units
  const respd = () => { if (cr.spd) { updBtn(); redraw(true); } };
  document.addEventListener('mapthis316:map', () => setTimeout(respd, 0)); document.addEventListener('mapthis316:units', respd);
  document.addEventListener('mapthis316:mode', () => setTimeout(respd, 0));
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#ghostBtn')) setTimeout(updBtn, 0); });

  if (cr.show) setShow(true, false); else updBtn();
  setTimeout(updBtn, 1500);
  app.crumbs = { cr, setOn, setShow, setSpd, bands, bucket, redraw, _spd: spdLines, _spdCache: spdCache, addFix, gated, onPos, save, load: loadTrail, encode, decode, count, trailMiles, fitTrail, options, MAX_POINTS, roundCorners, _line: line };
})();
