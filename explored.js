// MapTHis316 add-on: Explored Map (MJ, Dec 18). The map is greyed over, and everywhere you've been, walking, biking
// or driving, clears for good, a bit like a game. It works on every saved map.
// Build I-1 (MJ, Dec 22 and 24): it always records where you go, on every map, whether its switch is on or off; the switch
// only shows or hides the gray. It uses the location the map already gets (follow-me.js, Locate; and the Android app can
// pass its own fixes in through onPos), so it adds no GPS of its own. Nothing is recorded while Ghost Mode is on or
// while you're inside one of your Home Zones (More > Privacy). Everything is kept only on this phone (localStorage, key myMapExplored, so Back up / Restore includes it).
// The options box shows how much you've uncovered, imports GPX files (for example from World Uncovered) and your
// breadcrumb trail, and exports everything you've uncovered as GPX, so it's never locked in.
// How it's kept: the world is cut into squares about 33 m (110 ft) on a side; a square is uncovered when you pass
// within about 12 m of it, so a drive clears a band about 60 m (200 ft) wide along the road.
// MJ (Dec 21): the cleared area was "a little on the big side". It was 100 m squares cleared within 80 m (a band
// about 200 to 300 m wide). Squares saved the old way are kept: each old square becomes the nine to twelve small
// squares over it.
// Zoomed far out (where a small square is under a pixel and 100 m is a couple of pixels) the cover is drawn from the
// old 100 m squares, worked out as you go, so drawing stays as quick as before.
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

  // ---------- the squares ----------
  const rows = new Map();   // row -> Set of columns
  const big = new Map();    // the same, as 100 m squares, for drawing zoomed far out
  let count = 0, dirty = false;
  const rowLatS = (r, st) => (r + 0.5) * st;
  const lngStepS = (r, st) => st / Math.max(0.05, Math.cos(rowLatS(r, st) * Math.PI / 180));
  const rowLat = r => rowLatS(r, STEP), lngStep = r => lngStepS(r, STEP);
  const rowOf = lat => Math.floor(lat / STEP);
  function addBig(r, c) {
    const lat = rowLat(r), lng = (c + 0.5) * lngStep(r), br = Math.floor(lat / OLD_STEP), bc = Math.floor(lng / lngStepS(br, OLD_STEP));
    let s = big.get(br); if (!s) big.set(br, s = new Set()); s.add(bc);
  }
  function addCell(r, c) { let s = rows.get(r); if (!s) rows.set(r, s = new Set()); if (!s.has(c)) { s.add(c); count++; dirty = true; addBig(r, c); return true; } return false; }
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
  function encode() {
    const out = []; let pr = null, pf = 0;
    [...rows.keys()].sort((a, b) => a - b).forEach(r => {
      const cs = [...rows.get(r)].sort((a, b) => a - b); if (!cs.length) return;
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
  function decode(str) {
    let pr = null, pf = 0;
    for (const row of String(str || '').split(';')) {
      const k = row.indexOf(':'); if (k < 1) continue;
      const dr = parseInt(row.slice(0, k), 36); if (!isFinite(dr)) continue;
      const r = pr == null ? dr : pr + dr; pr = r; let end = null;
      for (const t of row.slice(k + 1).split(',')) {
        const [a, b] = t.split('.'), st = parseInt(a, 36), n = b ? parseInt(b, 36) : 0; if (!isFinite(st) || !isFinite(n) || n > 100000) continue;
        const c0 = end == null ? pf + st : end + st; if (end == null) pf = c0;
        for (let c = c0; c <= c0 + n; c++) addCell(r, c);
        end = c0 + n + 1;
      }
    }
  }
  function save() {
    if (!dirty) return; dirty = false;
    try { localStorage.setItem(DATA_KEY, JSON.stringify({ v: 2, step: STEP, d: encode() })); }
    catch { dirty = true; toast('The phone is out of room for the Explored Map', 4000); }
  }
  function load() {
    rows.clear(); big.clear(); count = 0;
    let moved = false;
    try {
      const o = JSON.parse(store.get(DATA_KEY) || 'null');
      if (o && o.v === 2 && o.step === STEP) decode(o.d);
      else if (o && o.step === OLD_STEP && o.rows) {   // saved before Dec 21 (or a backup from then): 100 m squares, each into the small ones over it
        for (const [rk, list] of Object.entries(o.rows)) {
          const r = parseInt(rk, 36); if (!isFinite(r)) continue; let p = 0;
          for (const d of String(list).split(',')) { const v = parseInt(d, 36); if (!isFinite(v)) continue; p += v; addOld(r, p); }
        }
        moved = count > 0;
      }
    } catch { }
    dirty = moved;
    if (moved) save();   // kept the new way from now on
  }
  load();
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
  function draw() {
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
      for (const c of s) {
        if (c < cMin || c > cMax) continue;
        const x0 = map.latLngToContainerPoint([r * st, c * ls]).x, x1 = map.latLngToContainerPoint([r * st, (c + 1) * ls]).x;
        g.fillRect(x0 - pad, top - pad, Math.max(1.2, x1 - x0) + 2 * pad, h + 2 * pad);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  map.on('moveend zoomend resize viewreset', draw);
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
    if (hushed(p[0], p[1])) { gps.last = null; return; }   // a new piece starts after it, so nothing is filled in across it
    let n;
    if (gps.last) {
      const d = dist(gps.last, p), dt = Math.max(1, (at - gps.lastAt) / 1000);
      if (d / dt > MAX_SPEED && d > 200) return;
      n = path(gps.last, p);
    } else n = mark(p[0], p[1]);
    gps.last = p; gps.lastAt = at;
    if (n) { saveSoon(); if (on) drawSoon(); updBtn(); }
  }
  document.addEventListener('mapthis316:fix', e => onPos(e.detail));
  map.on('locationfound', e => onPos({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy }, timestamp: Date.now() }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('pagehide', () => save());

  // ---------- switches in the layers menu ----------
  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="2.5" y="3.5" width="19" height="17" rx="3" fill="#5f6368"/><path d="M6 17c2-4 4-2 6-6s4-4 6-5v14H6Z" fill="#fff"/><circle cx="8" cy="8" r="1.6" fill="#fff"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'exploredBtn';
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICON}</span><span class="xp-l">Explored Map</span><small class="mh">Grays the map over; everywhere you go clears for good. It always records where you go on every map, on or off; this switch only shows or hides the gray. Nothing is recorded with Ghost Mode on or inside a Home Zone.</small>`;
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
    const segs = (app.crumbs && app.crumbs.cr && app.crumbs.cr.segs) || []; const before = count;
    segs.forEach(seg => addLine(seg));
    save(); draw(); updBtn();
    if (say) toast(segs.length ? `Breadcrumb trail added: ${fmtArea(count - before)} sq mi more` : 'The breadcrumb trail is empty', 3200);
    return count - before;
  }
  function parseGpx(text) {
    // Code scanner flagged this parse: an XML document runs no scripts, and only numbers (lat/lon) are read from it.
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('bad');
    const pt = el => { const la = parseFloat(el.getAttribute('lat')), lo = parseFloat(el.getAttribute('lon')); return isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null; };
    const lines = [];
    for (const seg of doc.getElementsByTagName('trkseg')) lines.push([...seg.getElementsByTagName('trkpt')].map(pt).filter(Boolean));
    for (const rte of doc.getElementsByTagName('rte')) lines.push([...rte.getElementsByTagName('rtept')].map(pt).filter(Boolean));
    const singles = [...doc.getElementsByTagName('wpt')].map(pt).filter(Boolean);
    return { lines: lines.filter(l => l.length), singles };
  }
  async function importFiles(files) {
    const before = count; let ok = 0, bad = 0, pts = 0;
    for (const f of files) {
      try {
        const { lines, singles } = parseGpx(await f.text());
        lines.forEach(l => { addLine(l); pts += l.length; }); singles.forEach(p => mark(p[0], p[1])); pts += singles.length;
        if (lines.length || singles.length) ok++; else bad++;
      } catch { bad++; }
    }
    save(); draw(); updBtn();
    const added = count - before;
    toast(ok ? `${ok === 1 ? 'GPX file' : ok + ' GPX files'} added: ${fmtArea(added)} sq mi more uncovered${bad ? `. ${bad} file${bad === 1 ? '' : 's'} had no tracks` : ''}` : 'No tracks found in that file', 4200);
    return { ok, bad, added, pts };
  }
  // everything uncovered, as GPX: each run of squares along a row is a short track piece, so it imports back as it was
  function toGpx() {
    const f = v => v.toFixed(6); let segs = '';
    [...rows.keys()].sort((a, b) => a - b).forEach(r => {
      const cs = [...rows.get(r)].sort((a, b) => a - b), ls = lngStep(r), lat = f(rowLat(r));
      for (let i = 0; i < cs.length; i++) {
        let j = i; while (j + 1 < cs.length && cs[j + 1] === cs[j] + 1) j++;
        segs += `<trkseg><trkpt lat="${lat}" lon="${f((cs[i] + 0.5) * ls)}"/><trkpt lat="${lat}" lon="${f((cs[j] + 0.5) * ls)}"/></trkseg>\n`;
        i = j;
      }
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MapTHis316" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>MapTHis316 Explored Map</name><desc>${esc(fmtArea(count))} sq mi uncovered</desc></metadata>\n<trk><name>Explored Map</name>\n${segs}</trk>\n</gpx>\n`;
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
        if (!yes) return; rows.clear(); big.clear(); count = 0; dirty = true; save(); draw(); updBtn(); toast('Explored Map cleared');
      };
    });
    return r;
  }

  updBtn(); draw();
  app.explored = { setOn, mark, addLine, importFiles, parseGpx, toGpx, exportGpx, addCrumbs, save, load, draw, optionsBox, onPos,
    get count() { return count; }, get on() { return on; }, sqmi: () => sqmi(count), rows, big, STEP, R, encode };
})();
