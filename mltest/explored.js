// MapTHis316 add-on: Explored Map (MJ, Dec 18). The map is greyed over, and everywhere you've been, walking, biking
// or driving, clears for good, a bit like a game. It works on every saved map.
// Build I-1 (MJ, Dec 22 and 24): it always records where you go, on every map, whether its switch is on or off; the switch
// only shows or hides the gray. It uses the location the map already gets (follow-me.js, Locate; and the Android app can
// pass its own fixes in through onPos), so it adds no GPS of its own. Nothing is recorded while Ghost Mode is on or
// while you're inside one of your Home Zones (More > Privacy). Everything is kept only on this phone (mltLS, key myMapExplored, so Back up / Restore includes it).
// The options box shows how much you've uncovered, imports GPX files (for example from World Uncovered) and your
// breadcrumb trail, and exports everything you've uncovered as GPX, so it's never locked in.
// How it's kept: the world is cut into squares about 33 m (110 ft) on a side; a square is uncovered when you pass
// within about 12 m of it, so a drive clears a band about 60 m (200 ft) wide along the road.
// MJ (Dec 21): the cleared area was "a little on the big side". It was 100 m squares cleared within 80 m (a band
// about 200 to 300 m wide). Squares saved the old way are kept: each old square becomes the nine to twelve small
// squares over it.
// Zoomed far out (where a small square is under a pixel and 100 m is a couple of pixels) the cover is drawn from the
// old 100 m squares, worked out as you go, so drawing stays as quick as before.
// Build 130 (MJ, Dec 24): the squares looked blotchy. Every square already saved is kept and drawn as before, but from
// now on the path you travel is kept too (thinned to a point every few metres where the road bends, key
// myMapExploredPath, size-capped) and the gray is cleared along it as one smooth band about 60 m (200 ft) wide with
// round ends and corners, no blotches. The squares are still counted for the area uncovered; the squares that only the
// traced path cleared aren't drawn, so the band's edge stays smooth. GPX import and export and Back up / Restore carry
// the path too.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const { map } = app;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const ON_KEY = 'myMapExploredOn', DATA_KEY = 'myMapExplored';
  const STEP = 0.0003;                 // degrees of latitude per square (about 33 m)
  const R = 12;                        // metres: how close you pass to uncover a square
  const SAMPLE = 10;                   // metres between points filled in along a path
  const OLD_STEP = 0.0009;             // the squares before Dec 21 (about 100 m): read and turned into small ones; also the far-out drawing
  const JOIN = 3000;                   // metres: a gap this long isn't filled in (tunnel, bad fix, new trip)
  const MAX_ACC = 60, MAX_SPEED = 75;  // skip rough fixes and impossible jumps
  const M_LAT = 111320, SQMI_PER_KM2 = 0.386102;
  const PATH_KEY = 'myMapExploredPath';
  const BAND = 60;                     // metres: the width of the smooth cleared band (the same as the squares' band)
  const DP_TOL = 5;                    // metres: the path is thinned so it stays within this of where you went
  const MIN_STEP = 3;                  // metres: closer fixes than this (standing still) aren't kept
  const PATH_CAP = 250000;             // characters kept for the path (about 0.5 MB; keeps room for pins and logs); past it the oldest pieces go (their squares come back)

  // ---------- the squares ----------
  const rows = new Map();   // row -> Set of columns
  const big = new Map();    // the drawn squares, as 100 m squares, for drawing zoomed far out
  const pathCells = new Map();   // the squares only the traced path cleared (counted, not drawn: the band covers them)
  const segs = [];          // the traced path: pieces of [lat, lng] points, each with its box
  let live = null;          // the piece being recorded now
  let count = 0, dirty = false, pathDirty = false, tracing = false;
  const rowLatS = (r, st) => (r + 0.5) * st;
  const lngStepS = (r, st) => st / Math.max(0.05, Math.cos(rowLatS(r, st) * Math.PI / 180));
  const rowLat = r => rowLatS(r, STEP), lngStep = r => lngStepS(r, STEP);
  const rowOf = lat => Math.floor(lat / STEP);
  function addBig(r, c) {
    const lat = rowLat(r), lng = (c + 0.5) * lngStep(r), br = Math.floor(lat / OLD_STEP), bc = Math.floor(lng / lngStepS(br, OLD_STEP));
    let s = big.get(br); if (!s) big.set(br, s = new Set()); s.add(bc);
  }
  const inMap = (m, r, c) => { const s = m.get(r); return !!(s && s.has(c)); };
  const toMap = (m, r, c) => { let s = m.get(r); if (!s) m.set(r, s = new Set()); s.add(c); };
  function addCell(r, c) {
    let s = rows.get(r); if (!s) rows.set(r, s = new Set());
    if (!s.has(c)) { s.add(c); count++; dirty = true; if (tracing) { toMap(pathCells, r, c); pathDirty = true; } else addBig(r, c); return true; }
    return false;
  }
  // an old 100 m square becomes every small square that overlaps it, so nothing that was clear goes grey again
  function addOld(br, bc) {
    const bl = lngStepS(br, OLD_STEP), w = bc * bl, e = w + bl, k = Math.round(OLD_STEP / STEP);
    for (let r = br * k - 1; r <= br * k + k; r++) {
      if (Math.floor(rowLat(r) / OLD_STEP) !== br) continue;
      const ls = lngStep(r);
      for (let c = Math.floor(w / ls) - 1; c <= Math.floor(e / ls) + 1; c++) if ((c + 1) * ls - w > ls * 0.01 && e - c * ls > ls * 0.01) addCell(r, c);
    }
  }
  // uncover every square within R metres of a point
  function mark(lat, lng) {
    const r0 = rowOf(lat); let n = 0;
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      const ls = lngStep(r), c0 = Math.floor(lng / ls), cosL = Math.cos(lat * Math.PI / 180);
      const south = r * STEP, north = south + STEP;
      const dy = lat < south ? (south - lat) * M_LAT : lat > north ? (lat - north) * M_LAT : 0;
      if (dy > R) continue;
      for (let c = c0 - 1; c <= c0 + 1; c++) {
        const west = c * ls, east = west + ls;
        const dx = lng < west ? (west - lng) * M_LAT * cosL : lng > east ? (lng - east) * M_LAT * cosL : 0;
        if (dx * dx + dy * dy <= R * R && addCell(r, c)) n++;
      }
    }
    return n;
  }
  const dist = (a, b) => { const dy = (b[0] - a[0]) * M_LAT, dx = (b[1] - a[1]) * M_LAT * Math.cos(a[0] * Math.PI / 180); return Math.hypot(dx, dy); };
  // uncover along a line between two points, filled in every SAMPLE metres
  function path(a, b) {
    const d = dist(a, b); let n = 0;
    if (d > JOIN) return mark(b[0], b[1]);
    const k = Math.max(1, Math.ceil(d / SAMPLE));
    for (let i = 1; i <= k; i++) n += mark(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k);
    return n;
  }
  function addLine(pts) { if (!pts.length) return 0; let n = mark(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) n += path(pts[i - 1], pts[i]); return n; }
  const sqmi = n => n * Math.pow(STEP * M_LAT / 1000, 2) * SQMI_PER_KM2;
  const fmtArea = n => { const a = sqmi(n); return a < 10 ? a.toFixed(2) : a < 100 ? a.toFixed(1) : Math.round(a).toLocaleString(); };

  // ---------- kept on the phone (v2): rows in order, each as runs of squares side by side, all in base 36 ----------
  // "rowStep:run,run;rowStep:run..." where a run is "start" or "start.extra" (extra = how many more squares follow).
  // The first run starts from the row before's first run, the others from the end of the run before, so a road
  // costs a few characters a row.
  function encode(m = rows) {
    const out = []; let pr = null, pf = 0;
    [...m.keys()].sort((a, b) => a - b).forEach(r => {
      const cs = [...m.get(r)].sort((a, b) => a - b); if (!cs.length) return;
      const runs = []; let end = null;
      for (let i = 0; i < cs.length; i++) {
        let j = i; while (j + 1 < cs.length && cs[j + 1] === cs[j] + 1) j++;
        const st = end == null ? cs[i] - pf : cs[i] - end;
        if (end == null) pf = cs[i];
        runs.push(st.toString(36) + (j > i ? '.' + (j - i).toString(36) : ''));
        end = cs[j] + 1; i = j;
      }
      out.push((pr == null ? r : r - pr).toString(36) + ':' + runs.join(',')); pr = r;
    });
    return out.join(';');
  }
  function decode(str, add = addCell) {
    let pr = null, pf = 0;
    for (const row of String(str || '').split(';')) {
      const k = row.indexOf(':'); if (k < 1) continue;
      const dr = parseInt(row.slice(0, k), 36); if (!isFinite(dr)) continue;
      const r = pr == null ? dr : pr + dr; pr = r; let end = null;
      for (const t of row.slice(k + 1).split(',')) {
        const [a, b] = t.split('.'), st = parseInt(a, 36), n = b ? parseInt(b, 36) : 0; if (!isFinite(st) || !isFinite(n) || n > 100000) continue;
        const c0 = end == null ? pf + st : end + st; if (end == null) pf = c0;
        for (let c = c0; c <= c0 + n; c++) add(r, c);
        end = c0 + n + 1;
      }
    }
  }
  // ---------- the traced path (Build 130) ----------
  const box = pts => { let s = 90, n = -90, w = 180, e = -180; for (const p of pts) { if (p[0] < s) s = p[0]; if (p[0] > n) n = p[0]; if (p[1] < w) w = p[1]; if (p[1] > e) e = p[1]; } return { s, w, n, e }; };
  const grow = (b, p) => { if (p[0] < b.s) b.s = p[0]; if (p[0] > b.n) b.n = p[0]; if (p[1] < b.w) b.w = p[1]; if (p[1] > b.e) b.e = p[1]; };
  // Douglas-Peucker in metres: keeps the bends, drops the points in between that add nothing
  function simplify(pts, tol = DP_TOL) {
    if (pts.length < 3) return pts.slice();
    const lat0 = pts[0][0] * Math.PI / 180, kx = M_LAT * Math.cos(lat0), xy = pts.map(p => [p[1] * kx, p[0] * M_LAT]);
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); let far = -1, fd = tol;
      const [ax, ay] = xy[a], [bx, by] = xy[b], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      for (let i = a + 1; i < b; i++) {
        const [px, py] = xy[i]; let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(px - ax - t * dx, py - ay - t * dy); if (d > fd) { fd = d; far = i; }
      }
      if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  const rnd = v => Math.round(v * 1e5);
  const b36 = n => (n < 0 ? '-' : '') + Math.abs(n).toString(36);
  // pieces "|"-separated; in a piece the first point whole and the rest as steps from the one before, all in base 36
  const encSeg = sg => { let la = 0, lo = 0; return sg.pts.map((p, i) => { const a = rnd(p[0]), o = rnd(p[1]), t = i ? b36(a - la) + ':' + b36(o - lo) : b36(a) + ':' + b36(o); la = a; lo = o; return t; }).join(','); };
  function encodePath() { return segs.map(encSeg).join('|'); }
  function decodePath(str) {
    const out = [];
    for (const piece of String(str || '').split('|')) {
      let la = 0, lo = 0; const pts = [];
      piece.split(',').forEach((t, i) => { const [a, o] = t.split(':').map(v => parseInt(v, 36)); if (!isFinite(a) || !isFinite(o)) return; la = i ? la + a : a; lo = i ? lo + o : o; const p = [la / 1e5, lo / 1e5]; if (Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180) pts.push(p); });
      if (pts.length) out.push({ pts, b: box(pts) });
    }
    return out;
  }
  // every square a line passes within R of (the same reach as uncovering)
  function cellsNear(lat, lng, fn) {
    const r0 = rowOf(lat), cosL = Math.cos(lat * Math.PI / 180);
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      const ls = lngStep(r), c0 = Math.floor(lng / ls), south = r * STEP, north = south + STEP;
      const dy = lat < south ? (south - lat) * M_LAT : lat > north ? (lat - north) * M_LAT : 0; if (dy > R) continue;
      for (let c = c0 - 1; c <= c0 + 1; c++) { const west = c * ls, east = west + ls, dx = lng < west ? (west - lng) * M_LAT * cosL : lng > east ? (lng - east) * M_LAT * cosL : 0; if (dx * dx + dy * dy <= R * R) fn(r, c); }
    }
  }
  function cellsOfLine(pts, fn) {
    if (!pts.length) return; cellsNear(pts[0][0], pts[0][1], fn);
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = dist(a, b); if (d > JOIN) { cellsNear(b[0], b[1], fn); continue; } const k = Math.max(1, Math.ceil(d / SAMPLE)); for (let j = 1; j <= k; j++) cellsNear(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k, fn); }
  }
  // a GPX track, the breadcrumb trail or a drive: kept as smooth pieces (split at big gaps) and uncovered
  function addTrace(pts) {
    pts = (pts || []).filter(p => p && isFinite(p[0]) && isFinite(p[1])); if (!pts.length) return 0;
    let piece = [pts[0]];
    const flush = () => { if (piece.length) { const sp = simplify(piece); segs.push({ pts: sp, b: box(sp) }); } };
    for (let i = 1; i < pts.length; i++) { if (dist(pts[i - 1], pts[i]) > JOIN) { flush(); piece = []; } piece.push(pts[i]); }
    flush(); pathDirty = true;
    tracing = true; let n = 0; try { n = addLine(pts); } finally { tracing = false; }
    return n;
  }
  // past the size cap the oldest pieces go; the squares only they cleared are drawn again, so nothing goes gray
  function capPath(str) {
    // each piece is encoded on its own, so dropping the oldest takes its own length off; no re-encoding of the rest (review fix)
    let len = str.length;
    while (len > PATH_CAP && segs.length > 1) {
      const old = segs.shift(); if (old === live) live = null;
      len -= encSeg(old).length + 1;
      cellsOfLine(old.pts, (r, c) => { const s = pathCells.get(r); if (s && s.has(c)) { s.delete(c); if (!s.size) pathCells.delete(r); if (inMap(rows, r, c)) addBig(r, c); } });
    }
    return len === str.length ? str : encodePath();
  }
  // MapLibre test (Jan 1): the browser's small settings store (about 5 MB, shared by every page of the site) can fill up
  // long before the phone does; then the Explored Map is kept in Cache Storage instead, and read back from there at start
  const XC = 'mapthis316-explored', xUrl = k => new URL('./explored/' + k, location.href).href;
  function keep(k, str) {
    try { mltLS.setItem(k, str); if (typeof caches !== 'undefined') caches.open(XC).then(c => c.delete(xUrl(k))).catch(() => { }); return true; }
    catch {
      if (typeof caches === 'undefined') return false;
      try { mltLS.removeItem(k); } catch { }
      caches.open(XC).then(c => c.put(xUrl(k), new Response(str))).catch(() => toast('The Explored Map couldn\u2019t be saved: this browser\u2019s storage for the map is full', 4000));
      return true;
    }
  }
  function savePath() {
    if (!pathDirty) return; pathDirty = false;
    if (live && live.pts.length > 2) { live.pts = simplify(live.pts); live.b = box(live.pts); }
    let str = capPath(encodePath());
    if (!keep(PATH_KEY, JSON.stringify({ v: 1, s: str, c: encode(pathCells) }))) { pathDirty = true; toast('The Explored Map couldn\u2019t be saved: this browser\u2019s storage for the map is full', 4000); }
  }
  function save() {
    savePath();
    if (!dirty) return; dirty = false;
    if (!keep(DATA_KEY, JSON.stringify({ v: 2, step: STEP, d: encode() }))) { dirty = true; toast('The Explored Map couldn\u2019t be saved: this browser\u2019s storage for the map is full', 4000); }
  }
  function load(get = k => store.get(k)) {
    rows.clear(); big.clear(); pathCells.clear(); segs.length = 0; live = null; count = 0;
    let moved = false;
    // the traced path and the squares only it cleared (read first, so those squares aren't drawn)
    try {
      const p = JSON.parse(get(PATH_KEY) || 'null');
      if (p && p.v === 1) { decodePath(p.s).forEach(sg => segs.push(sg)); decode(p.c, (r, c) => toMap(pathCells, r, c)); }
    } catch { }
    try {
      const o = JSON.parse(get(DATA_KEY) || 'null');
      if (o && o.v === 2 && o.step === STEP) decode(o.d);
      else if (o && o.step === OLD_STEP && o.rows) {   // saved before Dec 21 (or a backup from then): 100 m squares, each into the small ones over it
        for (const [rk, list] of Object.entries(o.rows)) {
          const r = parseInt(rk, 36); if (!isFinite(r)) continue; let p = 0;
          for (const d of String(list).split(',')) { const v = parseInt(d, 36); if (!isFinite(v)) continue; p += v; addOld(r, p); }
        }
        moved = count > 0;
      }
    } catch { }
    // the far-out drawing leaves out the squares the band covers
    if (pathCells.size) { big.clear(); rows.forEach((s, r) => s.forEach(c => { if (!inMap(pathCells, r, c)) addBig(r, c); })); }
    dirty = moved; pathDirty = false;
    if (moved) save();   // kept the new way from now on
  }
  load();
  // a copy kept in Cache Storage (the settings store was full) is the newer one: read it back and redraw
  if (typeof caches !== 'undefined') caches.open(XC).then(async c => {
    const got = {}; for (const k of [PATH_KEY, DATA_KEY]) { const r = await c.match(xUrl(k)); if (r) got[k] = await r.text(); }
    if (!Object.keys(got).length) return;
    load(k => k in got ? got[k] : store.get(k)); try { draw(); updBtn(); } catch { }
  }).catch(() => { });
  let saveT = null; const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 15000); };
  window.addEventListener('pagehide', save);

  // ---------- the grey cover, drawn on one canvas over the map, below its labels and lines ----------
  map.createPane('explored').style.zIndex = 330;
  const pane = map.getPane('explored'); pane.style.pointerEvents = 'none';
  const cv = L.DomUtil.create('canvas', 'leaflet-zoom-hide explored-fog', pane);
  const css = document.createElement('style');
  css.textContent = `.explored-fog { position:absolute; left:0; top:0; }
  .xp-stats { font-size:15px; margin:6px 0 10px; } .xp-stats b { font-size:22px; }
  .xp-acts { display:grid; gap:8px; margin:8px 0; } .xp-acts button { padding:10px; border-radius:10px; border:1px solid var(--line, #dadce0); background:var(--bg); text-align:left; }
  .xp-acts button.danger { color:#c62828; }`;
  document.head.appendChild(css);
  let on = store.get(ON_KEY) === '1';
  // MapLibre test: the grey is one map layer (ml-leaflet's fog layer): a picture of the area in view and a margin, drawn
  // on a canvas with the cleared paths cut out, and a plain grey everywhere past it, both drawn together on every frame
  // (MapLibre turns and tilts them with the map). It sits in the explored pane, under labels, lines and pins, as before.
  // Phone fix (Dec 30): before, the picture and the grey past it were two map layers that moved at different moments, so a
  // pinch or zoom broke the cover into dark and bare blocks; and while a pinch, zoom or pan ran, nothing was redrawn until it
  // ended. Now the picture is redrawn during the move too, at most once a frame and only when the view has left its box
  // or the zoom has changed by more than about half a step.
  const ML = !!(L.maplibre && L.mlFogLayer);
  const mx = { cv: null, fog: null, q: 0, z: null, box: null, at: 0, t: 0 };
  const MERC = lat => { const sn = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI); };
  const UNMERC = y => (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) * 180 / Math.PI;
  function drawML() {
    if (!on) { if (mx.fog && map.hasLayer(mx.fog)) map.removeLayer(mx.fog); mx.box = null; return; }
    const dark = document.body.classList.contains('dark'), size = map.getSize(), z = map.getZoom(), W = 256 * Math.pow(2, z);
    // the box: the screen's corners (right while turned and tilted), padded by half, at most 4 screens across
    const cs = [[0, 0], [size.x, 0], [size.x, size.y], [0, size.y], [size.x / 2, 0]].map(p => map.containerPointToLatLng(p));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const ll of cs) { const x = (ll.lng + 180) / 360, y = MERC(ll.lat); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const c = map.getCenter(), cx = (c.lng + 180) / 360, cy = MERC(c.lat), cap = 2 * Math.hypot(size.x, size.y) / W;
    const pw = (x1 - x0) * 0.5, ph = (y1 - y0) * 0.5;
    x0 = Math.max(cx - cap, x0 - pw); x1 = Math.min(cx + cap, x1 + pw); y0 = Math.max(Math.max(cy - cap, 0.0005), y0 - ph); y1 = Math.min(Math.min(cy + cap, 0.9995), y1 + ph);
    const k = Math.min(1, 2048 / Math.max(1, (x1 - x0) * W, (y1 - y0) * W)), cw = Math.max(2, Math.round((x1 - x0) * W * k)), ch = Math.max(2, Math.round((y1 - y0) * W * k));
    if (!mx.cv) mx.cv = document.createElement('canvas');
    const cv2 = mx.cv; if (cv2.width !== cw || cv2.height !== ch) { cv2.width = cw; cv2.height = ch; }
    const g = cv2.getContext('2d'), X = lng => ((lng + 180) / 360 - x0) * W * k, Y = lat => (MERC(lat) - y0) * W * k;
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cw, ch);
    g.fillStyle = dark ? 'rgba(10,12,16,0.62)' : 'rgba(70,74,82,0.5)'; g.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    const S = UNMERC(y1), N = UNMERC(y0), Wl = x0 * 360 - 180, El = x1 * 360 - 180;
    const smallPx = (MERC(c.lat) - MERC(c.lat + STEP)) * W;
    const st = smallPx < 1.5 ? OLD_STEP : STEP, set = st === STEP ? rows : big, pad = (z >= 15 ? 1 : 0.6) * k;
    for (let r = Math.floor(S / st) - 1; r <= Math.floor(N / st) + 1; r++) {
      const sr = set.get(r); if (!sr) continue;
      const ls = lngStepS(r, st), cMin = Math.floor(Wl / ls) - 1, cMax = Math.floor(El / ls) + 1, top = Y((r + 1) * st), h = Math.max(1.2 * k, Y(r * st) - top);
      const ps = st === STEP ? pathCells.get(r) : null;
      for (const cc of sr) { if (cc < cMin || cc > cMax || (ps && ps.has(cc))) continue; const a = X(cc * ls), b = X((cc + 1) * ls); g.fillRect(a - pad, top - pad, Math.max(1.2 * k, b - a) + 2 * pad, h + 2 * pad); }
    }
    if (segs.length) {
      const mpp = 40075016.686 * Math.cos(c.lat * Math.PI / 180) / W;
      g.lineWidth = Math.max(1.5 * k, BAND / mpp * k); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#000'; g.beginPath();
      for (const sg of segs) {
        if (sg.b.n < S || sg.b.s > N || sg.b.e < Wl || sg.b.w > El) continue;
        let last = null;
        for (const p of sg.pts) { const qx = X(p[1]), qy = Y(p[0]); if (!last) { g.moveTo(qx, qy); g.lineTo(qx + 0.01, qy); last = [qx, qy]; } else if (Math.abs(qx - last[0]) + Math.abs(qy - last[1]) >= 0.75) { g.lineTo(qx, qy); last = [qx, qy]; } }
      }
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    if (!mx.fog) mx.fog = L.mlFogLayer({ pane: 'explored' });
    mx.fog.update(cv2, [x0, y0, x1, y1], dark ? [10 / 255, 12 / 255, 16 / 255, 0.62] : [70 / 255, 74 / 255, 82 / 255, 0.5]);
    if (!map.hasLayer(mx.fog)) mx.fog.addTo(map);
    mx.z = z; mx.box = [x0, y0, x1, y1];
  }
  // during a pinch, zoom or pan: redraw once the view leaves the drawn box or the zoom drifts (at most once a frame, and not
  // more than about eight times a second, so a long drive history can't slow the gesture down)
  function moveML() {
    if (!on || !mx.box || mx.q) return;
    const z = map.getZoom(), size = map.getSize(), b = mx.box;
    let out = Math.abs(z - mx.z) > 0.6;
    // (past the cap drawML uses, two screen diagonals from the middle, a tilted view's far corners never fit: not a reason to redraw)
    const c = map.getCenter(), cx = (c.lng + 180) / 360, cy = MERC(c.lat), cap = 2 * Math.hypot(size.x, size.y) / (256 * Math.pow(2, z)) * 0.98;
    if (!out) for (const p of [[0, 0], [size.x, 0], [size.x, size.y], [0, size.y]]) {
      const ll = map.containerPointToLatLng(p); let x = (ll.lng + 180) / 360, y = MERC(ll.lat);
      x = Math.max(cx - cap, Math.min(cx + cap, x)); y = Math.max(cy - cap, Math.min(cy + cap, y));
      const xs = x - Math.round(x - (b[0] + b[2]) / 2);
      if (xs < b[0] || xs > b[2] || y < b[1] || y > b[3]) { out = true; break; }
    }
    if (!out) return;
    const wait = mx.at + 120 - performance.now();
    if (wait > 0) { if (!mx.t) mx.t = setTimeout(() => { mx.t = 0; moveML(); }, wait); return; }
    mx.q = requestAnimationFrame(() => { mx.q = 0; mx.at = performance.now(); drawML(); });
  }
  function draw() {
    if (ML) { cv.hidden = true; if (!mx.q) mx.q = requestAnimationFrame(() => { mx.q = 0; drawML(); }); return; }
    if (!on) { cv.hidden = true; return; }
    cv.hidden = false;
    const size = map.getSize(), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== size.x * dpr || cv.height !== size.y * dpr) { cv.width = size.x * dpr; cv.height = size.y * dpr; cv.style.width = size.x + 'px'; cv.style.height = size.y + 'px'; }
    L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, size.x, size.y);
    const dark = document.body.classList.contains('dark');
    g.fillStyle = dark ? 'rgba(10,12,16,0.62)' : 'rgba(70,74,82,0.5)'; g.fillRect(0, 0, size.x, size.y);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    const b = map.getBounds(), c0 = map.getCenter();
    // a small square under about a pixel and a half: draw the 100 m squares instead (same look that far out, far fewer)
    const smallPx = map.latLngToContainerPoint([c0.lat, c0.lng]).y - map.latLngToContainerPoint([c0.lat + STEP, c0.lng]).y;
    const st = smallPx < 1.5 ? OLD_STEP : STEP, set = st === STEP ? rows : big;
    const rMin = Math.floor(b.getSouth() / st) - 1, rMax = Math.floor(b.getNorth() / st) + 1;
    const pad = map.getZoom() >= 15 ? 1 : 0.6;
    for (let r = rMin; r <= rMax; r++) {
      const s = set.get(r); if (!s) continue;
      const ls = lngStepS(r, st), cMin = Math.floor(b.getWest() / ls) - 1, cMax = Math.floor(b.getEast() / ls) + 1;
      const top = map.latLngToContainerPoint([(r + 1) * st, b.getWest()]).y, bot = map.latLngToContainerPoint([r * st, b.getWest()]).y;
      const h = Math.max(1.2, bot - top);
      const ps = st === STEP ? pathCells.get(r) : null;
      for (const c of s) {
        if (c < cMin || c > cMax || (ps && ps.has(c))) continue;
        const x0 = map.latLngToContainerPoint([r * st, c * ls]).x, x1 = map.latLngToContainerPoint([r * st, (c + 1) * ls]).x;
        g.fillRect(x0 - pad, top - pad, Math.max(1.2, x1 - x0) + 2 * pad, h + 2 * pad);
      }
    }
    // the traced path: one smooth band, round ends and corners (Build 130)
    if (segs.length) {
      const mpp = 40075016.686 * Math.cos(c0.lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom()));
      const w = Math.max(1.5, BAND / mpp), vb = b.pad(0.1), S = vb.getSouth(), N = vb.getNorth(), W = vb.getWest(), E = vb.getEast();
      g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#000';
      g.beginPath();
      for (const sg of segs) {
        if (sg.b.n < S || sg.b.s > N || sg.b.e < W || sg.b.w > E) continue;
        let last = null;
        for (const p of sg.pts) {
          const q = map.latLngToContainerPoint(p);
          if (!last) { g.moveTo(q.x, q.y); g.lineTo(q.x + 0.01, q.y); last = q; }
          else if (Math.abs(q.x - last.x) + Math.abs(q.y - last.y) >= 0.75) { g.lineTo(q.x, q.y); last = q; }
        }
      }
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }
  map.on('moveend zoomend resize viewreset', draw);
  if (ML) map.on('move', moveML);
  // MJ (Dec 21): the grey outline showed a shadow while pinch-zooming (the old picture stayed while the map scaled under it).
  // It steps out while a zoom is going on and is drawn fresh, sharp, when the zoom ends.
  map.on('zoomstart', () => { cv.style.visibility = 'hidden'; }); map.on('zoomend', () => { cv.style.visibility = ''; });
  new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  let drawT = null; const drawSoon = () => { if (!drawT) drawT = setTimeout(() => { drawT = null; draw(); }, 400); };

  // ---------- where you go, always (Build I-1): the fixes the map already has ----------
  const gps = { last: null, lastAt: 0 };
  // Ghost Mode and Home Zones (privacy.js) still apply: nothing is recorded while either holds
  const hushed = (lat, lng) => { try { const pv = app.privacy; if (!pv) return false; if (pv.ghost && pv.ghost()) return true;
    const zs = pv.zones ? pv.zones() : []; return zs.some(z => map.distance([lat, lng], [z.lat, z.lng]) <= (z.r || 300)); } catch { return false; } };
  function onPos(pos) {
    const c = pos && pos.coords, at = pos.timestamp || Date.now();
    if (!c || (c.accuracy && c.accuracy > MAX_ACC)) return;
    const p = [c.latitude, c.longitude];
    if (!isFinite(p[0]) || !isFinite(p[1])) return;
    if (hushed(p[0], p[1])) { gps.last = null; live = null; return; }   // a new piece starts after it, so nothing is filled in across it
    let n, moved = false;
    tracing = true;
    try {
      if (gps.last) {
        const d = dist(gps.last, p), dt = Math.max(1, (at - gps.lastAt) / 1000);
        if (d / dt > MAX_SPEED && d > 200) return;
        if (d > JOIN) live = null;   // a long gap (tunnel, bad fix, new trip): a new piece
        n = path(gps.last, p);
      } else { live = null; n = mark(p[0], p[1]); }
    } finally { tracing = false; }
    // the path itself, thinned as it grows
    if (!live) { live = { pts: [p], b: box([p]) }; segs.push(live); moved = true; }
    else if (dist(live.pts[live.pts.length - 1], p) >= MIN_STEP) {
      live.pts.push(p); grow(live.b, p); moved = true;
      // thin again only once the piece has doubled since the last thinning, so a long drive doesn't redo it on every fix (review fix)
      if (live.pts.length > Math.max(400, 2 * (live.dpAt || 0))) { live.pts = simplify(live.pts); live.dpAt = live.pts.length; }
    }
    if (moved) pathDirty = true;
    gps.last = p; gps.lastAt = at;
    if (n || moved) { saveSoon(); if (on) drawSoon(); if (n) updBtn(); }
  }
  document.addEventListener('mapthis316:fix', e => onPos(e.detail));
  map.on('locationfound', e => onPos({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy }, timestamp: Date.now() }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('pagehide', () => save());

  // ---------- switches in the layers menu ----------
  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="2.5" y="3.5" width="19" height="17" rx="3" fill="#5f6368"/><path d="M6 17c2-4 4-2 6-6s4-4 6-5v14H6Z" fill="#fff"/><circle cx="8" cy="8" r="1.6" fill="#fff"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'exploredBtn';
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICON}</span><span class="xp-l crl">Explored Map</span><small class="mh">Grays the map; where you go clears for good. It always records on every map; this switch only shows or hides the gray. Not with Ghost Mode on or in a Home Zone.</small>`;
  btn.title = 'Greys over the map, and everywhere you go clears for good';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!on, true); });
  const setBtn = document.createElement('button');
  setBtn.type = 'button'; setBtn.id = 'exploredSetBtn';
  setBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg></span>Explored Map Options';
  setBtn.addEventListener('click', e => { e.stopPropagation(); const m = document.querySelector('.layers .lmenu'); if (m) m.hidden = true; optionsBox(); });
  const anchor = menu.querySelector('#crumbsSetBtn') || menu.querySelector('#crumbsBtn');
  if (anchor) { anchor.after(btn); btn.after(setBtn); } else { const lg = menu.querySelector('#legend'); lg ? (menu.insertBefore(btn, lg), menu.insertBefore(setBtn, lg)) : (menu.appendChild(btn), menu.appendChild(setBtn)); }
  function updBtn() {
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('.xp-l').textContent = on && count ? `Explored Map: ${fmtArea(count)} sq mi` : 'Explored Map';
  }
  function setOn(v, say) {
    on = v; store.set(ON_KEY, v ? '1' : '0'); updBtn(); draw();
    if (v) { if (!count && app.crumbs) addCrumbs(false); if (say) toast(count ? `Explored Map on: ${fmtArea(count)} sq mi uncovered so far` : 'Explored Map on. Everywhere you go clears the gray.', 3200); }
    else { save(); if (say) toast('Explored Map hidden. It still records where you go.', 2800); }
  }

  // ---------- bring in tracks: GPX files and the breadcrumb trail ----------
  function addCrumbs(say) {
    const crumbSegs = (app.crumbs && app.crumbs.cr && app.crumbs.cr.segs) || []; const before = count;
    crumbSegs.forEach(seg => addTrace(seg));
    save(); draw(); updBtn();
    if (say) toast(crumbSegs.length ? `Breadcrumb trail added: ${fmtArea(count - before)} sq mi more` : 'The breadcrumb trail is empty', 3200);
    return count - before;
  }
  function parseGpx(text) {
    // Code scanner flagged this parse: an XML document runs no scripts, and only numbers (lat/lon) are read from it.
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('bad');
    const pt = el => { const la = parseFloat(el.getAttribute('lat')), lo = parseFloat(el.getAttribute('lon')); return isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null; };
    const lines = [], squares = [];
    // Build 130: this map's own export keeps its squares in a track named "Explored Map" (they go back in as squares);
    // every other track, like the traced path or another app's drive, comes in as a smooth traced line
    for (const trk of doc.getElementsByTagName('trk')) {
      const nm = [...trk.children].find(c => c.localName === 'name'), sq = !!nm && nm.textContent.trim() === 'Explored Map';
      for (const seg of trk.getElementsByTagName('trkseg')) (sq ? squares : lines).push([...seg.getElementsByTagName('trkpt')].map(pt).filter(Boolean));
    }
    for (const rte of doc.getElementsByTagName('rte')) lines.push([...rte.getElementsByTagName('rtept')].map(pt).filter(Boolean));
    const singles = [...doc.getElementsByTagName('wpt')].map(pt).filter(Boolean);
    const traced = lines.filter(l => l.length), sqs = squares.filter(l => l.length);
    return { lines: [...sqs, ...traced], traced, squares: sqs, singles };   // lines: every line, as before
  }
  async function importFiles(files) {
    const before = count; let ok = 0, bad = 0, pts = 0;
    for (const f of files) {
      try {
        const { traced, squares, singles } = parseGpx(await f.text());
        traced.forEach(l => { addTrace(l); pts += l.length; }); squares.forEach(l => { addLine(l); pts += l.length; }); singles.forEach(p => mark(p[0], p[1])); pts += singles.length;
        if (traced.length || squares.length || singles.length) ok++; else bad++;
      } catch { bad++; }
    }
    save(); draw(); updBtn();
    const added = count - before;
    toast(ok ? `${ok === 1 ? 'GPX file' : ok + ' GPX files'} added: ${fmtArea(added)} sq mi more uncovered${bad ? `. ${bad} file${bad === 1 ? '' : 's'} had no tracks` : ''}` : 'No tracks found in that file', 4200);
    return { ok, bad, added, pts };
  }
  // everything uncovered, as GPX: each run of squares along a row is a short track piece, so it imports back as it was
  function toGpx() {
    const f = v => v.toFixed(6); let sq = '';
    [...rows.keys()].sort((a, b) => a - b).forEach(r => {
      const cs = [...rows.get(r)].sort((a, b) => a - b), ls = lngStep(r), lat = f(rowLat(r));
      for (let i = 0; i < cs.length; i++) {
        let j = i; while (j + 1 < cs.length && cs[j + 1] === cs[j] + 1) j++;
        sq += `<trkseg><trkpt lat="${lat}" lon="${f((cs[i] + 0.5) * ls)}"/><trkpt lat="${lat}" lon="${f((cs[j] + 0.5) * ls)}"/></trkseg>\n`;
        i = j;
      }
    });
    // Build 130: the traced path as its own track, so it imports back as the smooth band
    const path = segs.length ? `<trk><name>Explored Map Path</name>\n${segs.map(sg => `<trkseg>${sg.pts.map(p => `<trkpt lat="${f(p[0])}" lon="${f(p[1])}"/>`).join('')}</trkseg>\n`).join('')}</trk>\n` : '';
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MapTHis316" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>MapTHis316 Explored Map</name><desc>${esc(fmtArea(count))} sq mi uncovered</desc></metadata>\n<trk><name>Explored Map</name>\n${sq}</trk>\n${path}</gpx>\n`;
  }
  function exportGpx() {
    if (!count) { toast('Nothing uncovered yet'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toGpx()], { type: 'application/gpx+xml' }));
    a.download = `mapthis316-explored-${new Date().toISOString().slice(0, 10)}.gpx`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Explored Map saved as a GPX file', 2600);
  }
  // how much of each state you've uncovered, where the state outlines are on hand
  function byState() {
    const sl = app.stateLines; if (!sl || typeof sl.stateAt !== 'function') return [];
    const n = new Map(), memo = new Map(), B = 0.02;   // look each state up once per small block, which is quick
    rows.forEach((s, r) => { const ls = lngStep(r), lat = rowLat(r); s.forEach(c => {
      const lng = (c + 0.5) * ls, k = Math.floor(lat / B) + ':' + Math.floor(lng / B);
      let st = memo.get(k); if (st === undefined) { const o = sl.stateAt(lat, lng); st = o ? (o.n || o.name || o.a || '') : ''; memo.set(k, st); }
      if (st) n.set(st, (n.get(st) || 0) + 1); }); });
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }
  async function optionsBox() {
    const open = app.openDialog; if (!open) return;
    const st = byState();
    const r = await open(`<h2>Explored Map</h2>
      <p class="xp-stats"><b>${esc(fmtArea(count))} sq mi</b> uncovered${count ? `, ${count.toLocaleString()} squares about 110 ft across` : ''}</p>
      ${st.length ? `<p>${st.slice(0, 6).map(([k, v]) => `${esc(k)}: ${esc(fmtArea(v))} sq mi`).join(' \u00b7 ')}</p>` : ''}
      <div class="xp-acts">
        <button type="button" id="xpImport">Import GPX Files</button>
        <button type="button" id="xpCrumbs">Add My Breadcrumb Trail</button>
        <button type="button" id="xpExport">Export as GPX</button>
        <button type="button" id="xpClear" class="danger">Clear Everything Uncovered</button>
        <p class="wipe-note">Clear Everything Uncovered turns the whole Explored Map back to gray. It can\u2019t be undone.</p>
      </div>
      <input type="file" id="xpFile" accept=".gpx,application/gpx+xml,application/xml,text/xml" multiple hidden>
      <p class="attr">Kept only on this phone. GPX from other apps, like World Uncovered, adds to what you've uncovered here.</p>
      <div class="row"><button value="close" class="go">Done</button></div>`, () => {
      const fi = document.getElementById('xpFile');
      document.getElementById('xpImport').onclick = () => fi.click();
      fi.onchange = async () => { if (fi.files && fi.files.length) { await importFiles([...fi.files]); const s = document.querySelector('.xp-stats b'); if (s) s.textContent = fmtArea(count) + ' sq mi'; } fi.value = ''; };
      document.getElementById('xpCrumbs').onclick = () => { addCrumbs(true); const s = document.querySelector('.xp-stats b'); if (s) s.textContent = fmtArea(count) + ' sq mi'; };
      document.getElementById('xpExport').onclick = exportGpx;
      document.getElementById('xpClear').onclick = async e => {
        e.preventDefault();
        const yes = app.confirmBox ? await app.confirmBox('Clear the Explored Map? Everything you\u2019ve uncovered goes back to gray. Export it as GPX first if you might want it back.', 'Clear') : confirm('Clear everything uncovered?');
        if (!yes) return; rows.clear(); big.clear(); pathCells.clear(); segs.length = 0; live = null; count = 0; dirty = true; pathDirty = true; save(); draw(); updBtn(); toast('Explored Map cleared');
      };
    });
    return r;
  }

  updBtn(); draw();
  app.explored = { setOn, mark, addLine, addTrace, importFiles, parseGpx, toGpx, exportGpx, addCrumbs, save, load, draw, optionsBox, onPos,
    get count() { return count; }, get on() { return on; }, sqmi: () => sqmi(count), rows, big, STEP, R, encode, segs, pathCells, simplify, BAND, PATH_KEY };
})();
