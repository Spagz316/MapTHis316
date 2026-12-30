// MapTHis316 add-on: map grid, as a switch in the layers menu (Lines and areas).
// - One button cycles: Grid: off -> Grid: lat-long -> Grid: MGRS -> off. The choice stays on this phone (myMapGrid).
// - Lat-long: lines of latitude and longitude whose spacing follows the zoom (10 degrees down to 10 seconds),
//   with small labels along the left and bottom edges.
// - MGRS (the military grid, same as the US National Grid): grid zone lines (like 18T) when zoomed out, then the
//   100 km squares with their IDs (like 18T XN), then 10 km, 1 km and 100 m lines as you zoom in, labelled with the
//   digits you would write in a grid reference (1, 2 or 3 digits each way).
// - With Centre coordinates on, the readout under the crosshair also shows the MGRS reference while the MGRS grid is on.
// The UTM / MGRS maths is done right here (WGS84, no outside service). Lines redraw only when the map stops moving.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const KEY = 'myMapGrid';
  const MODES = ['off', 'll', 'mgrs'];
  const LABEL = { off: 'Grid: off', ll: 'Grid: lat-long', mgrs: 'Grid: MGRS' };
  const MAX_LINES = 140, MAX_LABELS = 90;

  // ======================= UTM / MGRS maths (WGS84) =======================
  const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996;
  const E2 = F * (2 - F), EP2 = E2 / (1 - E2);
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const M1 = 1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256, M2 = 3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 ** 3 / 1024,
    M3 = 15 * E2 * E2 / 256 + 45 * E2 ** 3 / 1024, M4 = 35 * E2 ** 3 / 3072;
  const merid = p => A * (M1 * p - M2 * Math.sin(2 * p) + M3 * Math.sin(4 * p) - M4 * Math.sin(6 * p));
  const zoneOf = lng => Math.min(60, Math.floor((((lng + 180) % 360 + 360) % 360) / 6) + 1);
  const cmOf = z => (z - 1) * 6 - 180 + 3;
  // easting and a signed northing (negative south of the equator, no false northing) in a given zone
  function fwd(lat, lng, zone) {
    const p = lat * D2R, l = (lng - cmOf(zone)) * D2R;
    const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
    const N = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, Aa = c * l;
    const E = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
    const Nn = K0 * (merid(p) + N * t * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
    return [E, Nn];
  }
  function inv(E, Nn, zone) {
    const x = E - 500000, mu = Nn / K0 / (A * M1);
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
    const C1 = EP2 * c * c, T1 = t * t, N1 = A / Math.sqrt(1 - E2 * s * s), R1 = A * (1 - E2) / (1 - E2 * s * s) ** 1.5, D = x / (N1 * K0);
    const lat = p1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
    const lng = (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / c;
    return [lat * R2D, cmOf(zone) + lng * R2D];
  }
  const BANDS = 'CDEFGHJKLMNPQRSTUVWXX';
  const bandOf = lat => lat < -80 || lat > 84 ? null : BANDS[Math.floor((lat + 80) / 8)];
  const COLS = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'], ROWS = 'ABCDEFGHJKLMNPQRSTUV';
  // the two letters of a 100 km square, from its zone and its corner
  function sqId(zone, E, Nn) {
    const set = (zone - 1) % 6, col = Math.floor(E / 100000), row = Math.floor((Nn < 0 ? Nn + 10000000 : Nn) / 100000);
    const cl = COLS[set % 3][col - 1];
    if (!cl) return null;
    return cl + ROWS[(row + (set % 2 ? 5 : 0)) % 20];
  }
  const pad = (v, n) => String(v).padStart(n, '0');
  // MGRS / USNG reference, e.g. "18S UJ 23478 06483" (digits: 5 = 1 m, 4 = 10 m, 3 = 100 m, 2 = 1 km, 1 = 10 km)
  function toMGRS(lat, lng, digits = 5) {
    if (!isFinite(lat) || !isFinite(lng)) return null;
    const band = bandOf(lat); if (!band) return null;
    const zone = zoneOf(lng), [E, Nn] = fwd(lat, lng, zone), id = sqId(zone, E, Nn);
    if (!id) return null;
    const NN = Nn < 0 ? Nn + 10000000 : Nn, div = 10 ** (5 - digits);
    const e = Math.floor((E % 100000) / div), n = Math.floor((NN % 100000) / div);
    return `${zone}${band} ${id}` + (digits ? ` ${pad(e, digits)} ${pad(n, digits)}` : '');
  }
  function toUTM(lat, lng) { const zone = zoneOf(lng), [E, Nn] = fwd(lat, lng, zone); return { zone, hemi: lat < 0 ? 'S' : 'N', easting: E, northing: Nn < 0 ? Nn + 10000000 : Nn }; }
  // back from an MGRS / USNG reference to latitude and longitude (the south-west corner of the cell it names)
  function fromMGRS(ref) {
    const m = String(ref).toUpperCase().replace(/\s+/g, '').match(/^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d*)$/);
    if (!m || m[5].length % 2) return null;
    const zone = +m[1], band = m[2], set = (zone - 1) % 6, dg = m[5].length / 2;
    const col = COLS[set % 3].indexOf(m[3]) + 1; if (col < 1) return null;
    let row = (ROWS.indexOf(m[4]) - (set % 2 ? 5 : 0) + 20) % 20;
    const div = 10 ** (5 - dg), E = col * 100000 + (dg ? +m[5].slice(0, dg) * div : 0), nIn = dg ? +m[5].slice(dg) * div : 0;
    // the band's lowest latitude fixes which 2,000 km cycle the row letter is in
    const bLat = -80 + BANDS.indexOf(band) * 8, base = fwd(bLat, cmOf(zone), zone)[1];
    let Nn = row * 100000 + nIn;
    const baseP = base < 0 ? base + 10000000 : base;
    while (Nn < baseP - 100000) Nn += 2000000;
    if (bLat < 0) Nn -= 10000000;
    const [lat, lng] = inv(E, Nn, zone);
    return { lat, lng };
  }

  // ======================= drawing =======================
  const PANE = 'mtGrid', LPANE = 'mtGridLbl';
  map.createPane(PANE).style.zIndex = 390; map.getPane(PANE).style.pointerEvents = 'none';
  map.createPane(LPANE).style.zIndex = 590; map.getPane(LPANE).style.pointerEvents = 'none';
  const lines = L.layerGroup([], { pmIgnore: true }), labels = L.layerGroup([], { pmIgnore: true });
  const st = { mode: MODES.includes(store.get(KEY)) ? store.get(KEY) : 'off', t: null, n: { lines: 0, labels: 0, step: '' } };
  const LOPT = { pane: PANE, interactive: false, pmIgnore: true, snapIgnore: true, bubblingMouseEvents: false, smoothFactor: 0, noClip: false };

  function line(pts, cls) {
    if (pts.length < 2) return;
    L.polyline(pts, { ...LOPT, className: 'mtg-l ' + cls }).addTo(lines); st.n.lines++;
  }
  // labels wait in a list and go up together: grid square IDs first, then the edge numbers, and any label that would
  // sit on top of one already placed is left out, so they never pile up
  let pending = [];
  function label(ll, text, cls) { pending.push({ ll: L.latLng(ll), text, cls }); }
  function flush() {
    const big = document.body.classList.contains('hivis'), cw = big ? 7.6 : 6.6, hh = big ? 16 : 14, placed = [];
    pending.sort((a, b) => (b.cls === 'mtg-sq') - (a.cls === 'mtg-sq'));
    for (const p of pending) {
      if (st.n.labels >= MAX_LABELS) break;
      const pt = map.latLngToContainerPoint(p.ll), w = p.text.length * cw * (p.cls === 'mtg-sq' ? 1.15 : 1) + 8;
      const r = p.cls === 'mtg-left' ? [pt.x, pt.y - hh / 2, pt.x + w, pt.y + hh / 2]
        : p.cls === 'mtg-bot' ? [pt.x - w / 2, pt.y - hh, pt.x + w / 2, pt.y] : [pt.x - w / 2, pt.y - hh / 2, pt.x + w / 2, pt.y + hh / 2];
      if (placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
      placed.push(r);
      L.marker(p.ll, { pane: LPANE, interactive: false, keyboard: false, pmIgnore: true, snapIgnore: true,
        icon: L.divIcon({ className: 'mtg-lb', html: `<span class="mtg-t ${p.cls || ''}">${p.text}</span>`, iconSize: [0, 0] }) }).addTo(labels);
      st.n.labels++;
    }
    pending = [];
  }
  // the part of the map that is actually on screen (in the 3D view the map element is much bigger than the screen)
  function viewBox() {
    const b = map.getBounds(), size = map.getSize();
    if (!document.body.classList.contains('mt3d')) {
      // left labels just in from the edge; bottom labels high enough to clear the scale bar and the map credits
      const inner = L.latLngBounds(map.containerPointToLatLng([4, size.y - 56]), map.containerPointToLatLng([size.x - 4, 4]));
      return { b, inner, wpx: size.x, hpx: size.y };
    }
    const c = map.latLngToContainerPoint(map.getCenter()), h = Math.min(innerWidth, innerHeight) / 2 * 0.85;
    const inner = L.latLngBounds(map.containerPointToLatLng([c.x - h, c.y + h]), map.containerPointToLatLng([c.x + h, c.y - h]));
    return { b, inner, wpx: innerWidth, hpx: innerHeight };
  }
  const clampLat = v => Math.max(-85, Math.min(85, v));

  // ---------- lat-long ----------
  const LL_STEPS = [10, 5, 2, 1, 30 / 60, 20 / 60, 10 / 60, 5 / 60, 2 / 60, 1 / 60, 30 / 3600, 20 / 3600, 10 / 3600, 5 / 3600, 2 / 3600, 1 / 3600];
  function fmtDeg(v, step, pos, neg) {
    const h = v < 0 ? neg : v > 0 ? pos : '';
    const tot = Math.round(Math.abs(v) * 3600), d = Math.floor(tot / 3600), m = Math.floor(tot % 3600 / 60), s = tot % 60;
    if (step >= 1 || (!m && !s)) return `${d}\u00b0${h}`;
    if (step >= 1 / 60 - 1e-9 || !s) return `${d}\u00b0${pad(m, 2)}\u2032${h}`;
    return `${d}\u00b0${pad(m, 2)}\u2032${pad(s, 2)}\u2033${h}`;
  }
  function drawLL() {
    const { b, inner } = viewBox();
    const ib = inner;
    const s0 = clampLat(b.getSouth()), n0 = clampLat(b.getNorth()), w0 = b.getWest(), e0 = b.getEast();
    // the finest step that keeps it to about 14 lines along the longer side of the screen (and never more than the cap)
    const across = s => Math.max((ib.getEast() - ib.getWest()) / s, (ib.getNorth() - ib.getSouth()) / s);
    let i = LL_STEPS.findLastIndex(s => across(s) <= 14); if (i < 0) i = 0;
    while (i > 0 && Math.ceil((e0 - w0) / LL_STEPS[i]) + Math.ceil((n0 - s0) / LL_STEPS[i]) > MAX_LINES) i--;
    const step = LL_STEPS[i];
    const eps = step * 1e-6;
    const major = step >= 1 ? (step >= 5 ? 10 : 5) : step >= 1 / 60 ? (step >= 10 / 60 ? 1 : step >= 2 / 60 ? 10 / 60 : 5 / 60) : step >= 10 / 3600 - 1e-9 ? 1 / 60 : 10 / 3600;
    const isMaj = v => Math.abs(v / major - Math.round(v / major)) < 1e-6;
    for (let x = Math.ceil(w0 / step - eps) * step; x <= e0 + eps; x += step) {
      const xv = Math.round(x / step) * step;
      line([[s0, xv], [n0, xv]], isMaj(xv) ? 'mtg-mid' : 'mtg-min');
      if (xv > ib.getWest() && xv < ib.getEast()) label([ib.getSouth(), xv], fmtDeg(((xv + 540) % 360) - 180, step, 'E', 'W'), 'mtg-bot');
    }
    for (let y = Math.ceil(s0 / step - eps) * step; y <= n0 + eps; y += step) {
      const yv = Math.round(y / step) * step;
      line([[yv, w0], [yv, e0]], Math.abs(yv) < eps ? 'mtg-maj' : isMaj(yv) ? 'mtg-mid' : 'mtg-min');
      if (yv > ib.getSouth() && yv < ib.getNorth()) label([yv, ib.getWest()], fmtDeg(yv, step, 'N', 'S'), 'mtg-left');
    }
    st.n.step = step >= 1 ? step + '\u00b0' : step >= 1 / 60 - 1e-9 ? Math.round(step * 60) + '\u2032' : Math.round(step * 3600) + '\u2033';
  }

  // ---------- MGRS / USNG ----------
  // keep the part of a line that lies between two longitudes (a zone's edges) and two latitudes
  function clipLng(pts, lo, hi) {
    const out = []; let cur = [];
    const inside = p => p[1] >= lo - 1e-9 && p[1] <= hi + 1e-9;
    const cut = (a, b, x) => { const t = (x - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, x]; };
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[i - 1];
      if (i && inside(p) !== inside(q)) {
        const x = inside(p) ? (q[1] < lo ? lo : hi) : (p[1] < lo ? lo : hi);
        cur.push(cut(q, p, x));
        if (!inside(p)) { out.push(cur); cur = []; }
      } else if (i && !inside(p) && !inside(q) && (q[1] - lo) * (p[1] - lo) < 0 && (q[1] - hi) * (p[1] - hi) < 0) {
        out.push([cut(q, p, lo), cut(q, p, hi)]);
      }
      if (inside(p)) cur.push(p);
    }
    out.push(cur);
    return out.filter(s => s.length > 1);
  }
  // where a line crosses a latitude (for labels on the bottom edge) or a longitude (left edge)
  function crossAt(pts, k, v) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if ((a[k] - v) * (b[k] - v) <= 0 && a[k] !== b[k]) { const t = (v - a[k]) / (b[k] - a[k]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    }
    return null;
  }
  const MG_STEPS = [100000, 10000, 1000, 100];
  function drawMGRS() {
    const { b, inner, wpx, hpx } = viewBox();
    const s0 = Math.max(-80, b.getSouth()), n0 = Math.min(84, b.getNorth()), w0 = Math.max(-180, b.getWest()), e0 = Math.min(180, b.getEast());
    if (s0 >= n0) { st.n.step = 'none'; return; }
    // metres across what you see
    const c = map.getCenter(), mpp = 40075016.686 * Math.cos(c.lat * D2R) / (256 * 2 ** map.getZoom());
    const across = Math.max(wpx, hpx) * mpp;
    // the finest level that keeps it to about 28 lines along the longer side (the 100 km squares only once they are few)
    let step = MG_STEPS.findLast(s => across / s <= (s === 100000 ? 9 : 28));
    // zone lines and band lines (the grid zone designations, like 18S)
    const z0 = zoneOf(w0 + 1e-9), z1 = zoneOf(e0 - 1e-9);
    const zonesSeen = w0 <= -180 + 1e-9 && e0 >= 180 - 1e-9 ? 60 : (z1 - z0 + 60) % 60 + 1;
    const bandsSeen = [];
    for (let y = Math.floor((s0 + 80) / 8) * 8 - 80; y < n0; y += 8) bandsSeen.push(y);
    for (let z = 0; z < zonesSeen; z++) { const zn = (z0 - 1 + z) % 60 + 1, x = (zn - 1) * 6 - 180; if (x > w0 && x < e0) line([[s0, x], [n0, x]], 'mtg-gzd'); }
    bandsSeen.forEach(y => { if (y > s0 && y < n0) line([[y, w0], [y, e0]], 'mtg-gzd'); });
    const cells = [];
    for (let z = 0; z < zonesSeen; z++) {
      const zn = (z0 - 1 + z) % 60 + 1, zw = (zn - 1) * 6 - 180, lo = Math.max(w0, zw), hi = Math.min(e0, zw + 6);
      if (hi > lo) bandsSeen.forEach(y => { const bs = Math.max(s0, y), bn = Math.min(n0, y === 72 ? 84 : y + 8); if (bn > bs) cells.push({ zn, lo, hi, bs, bn, band: bandOf(bs + 1e-9) }); });
    }
    if (!step) {   // too far out for 100 km squares: label the grid zones only
      st.n.step = 'GZD';
      if (cells.length <= MAX_LABELS) cells.forEach(k => {
        const s = Math.max(k.bs, inner.getSouth()), n = Math.min(k.bn, inner.getNorth()), w = Math.max(k.lo, inner.getWest()), e = Math.min(k.hi, inner.getEast());
        if (n > s && e > w) label([(s + n) / 2, (w + e) / 2], `${k.zn}${k.band}`, 'mtg-sq');
      });
      return;
    }
    // per zone: the range of eastings and northings on screen
    const zones = [];
    for (let z = 0; z < zonesSeen; z++) {
      const zn = (z0 - 1 + z) % 60 + 1, zw = (zn - 1) * 6 - 180, lo = Math.max(w0, zw), hi = Math.min(e0, zw + 6);
      if (hi <= lo) continue;
      let eMin = Infinity, eMax = -Infinity, nMin = Infinity, nMax = -Infinity;
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const [E, Nn] = fwd(s0 + (n0 - s0) * i / 6, lo + (hi - lo) * j / 6, zn);
        eMin = Math.min(eMin, E); eMax = Math.max(eMax, E); nMin = Math.min(nMin, Nn); nMax = Math.max(nMax, Nn);
      }
      const padE = (eMax - eMin) * 0.02 + 50, padN = (nMax - nMin) * 0.02 + 50;
      zones.push({ zn, lo, hi, eMin: eMin - padE, eMax: eMax + padE, nMin: nMin - padN, nMax: nMax + padN });
    }
    // never more lines than the cap: step up a level if needed
    const count = s => zones.reduce((n, k) => n + Math.ceil((k.eMax - k.eMin) / s) + Math.ceil((k.nMax - k.nMin) / s), 0);
    while (step < 100000 && count(step) > MAX_LINES) step *= 10;
    if (count(step) > MAX_LINES) { st.n.step = 'GZD'; return; }
    st.n.step = step >= 1000 ? step / 1000 + ' km' : step + ' m';
    const digits = 5 - Math.round(Math.log10(step));   // 100 km -> 0, 10 km -> 1, 1 km -> 2, 100 m -> 3
    const SEG = 20;
    // label every line, or every 2nd or 5th when they're close together, so the numbers never crowd
    const thin = px => px >= 46 ? 1 : px >= 23 ? 2 : 5;
    const pxPer = step / mpp, everyE = thin(pxPer), everyN = thin(pxPer * 0.75);
    const ibS = inner.getSouth(), ibW = inner.getWest();
    zones.forEach(k => {
      const lo = k.lo, hi = k.hi;
      for (let e = Math.ceil(k.eMin / step) * step; e <= k.eMax; e += step) {
        const pts = []; for (let i = 0; i <= SEG; i++) { const Nn = k.nMin + (k.nMax - k.nMin) * i / SEG; pts.push(inv(e, Nn, k.zn)); }
        const cls = e % 100000 === 0 ? 'mtg-maj' : e % (step * 10) === 0 ? 'mtg-mid' : 'mtg-min';
        clipLng(pts, lo, hi).forEach(seg => {
          line(seg, cls);
          if (!digits) return;
          const at = crossAt(seg, 0, ibS);
          if (at && inner.contains(at) && Math.round(e / step) % everyE === 0) label(at, pad(Math.floor((e % 100000) / step), digits), 'mtg-bot');
        });
      }
      for (let nn = Math.ceil(k.nMin / step) * step; nn <= k.nMax; nn += step) {
        const pts = []; for (let i = 0; i <= SEG; i++) { const E = k.eMin + (k.eMax - k.eMin) * i / SEG; pts.push(inv(E, nn, k.zn)); }
        const NN = nn < 0 ? nn + 10000000 : nn;
        const cls = NN % 100000 === 0 ? 'mtg-maj' : NN % (step * 10) === 0 ? 'mtg-mid' : 'mtg-min';
        clipLng(pts, lo, hi).forEach(seg => {
          line(seg, cls);
          if (!digits) return;
          const at = crossAt(seg, 1, Math.max(ibW, lo + (hi - lo) * 0.002));
          if (at && inner.contains(at) && Math.round(NN / step) % everyN === 0) label(at, pad(Math.floor((NN % 100000) / step), digits), 'mtg-left');
        });
      }
    });
    // 100 km square IDs (like 18S UJ): one per square, in the middle of the part you can see
    const sq = [];
    cells.forEach(cl => {
      const k = zones.find(z => z.zn === cl.zn); if (!k) return;
      const vis = L.latLngBounds([Math.max(cl.bs, inner.getSouth()), Math.max(cl.lo, inner.getWest())], [Math.min(cl.bn, inner.getNorth()), Math.min(cl.hi, inner.getEast())]);
      if (vis.getSouth() >= vis.getNorth() || vis.getWest() >= vis.getEast()) return;
      let eMin = Infinity, eMax = -Infinity, nMin = Infinity, nMax = -Infinity;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
        const [E, Nn] = fwd(vis.getSouth() + (vis.getNorth() - vis.getSouth()) * i / 4, vis.getWest() + (vis.getEast() - vis.getWest()) * j / 4, cl.zn);
        eMin = Math.min(eMin, E); eMax = Math.max(eMax, E); nMin = Math.min(nMin, Nn); nMax = Math.max(nMax, Nn);
      }
      for (let e = Math.floor(eMin / 1e5) * 1e5; e < eMax; e += 1e5) for (let nn = Math.floor(nMin / 1e5) * 1e5; nn < nMax; nn += 1e5) {
        const id = sqId(cl.zn, e + 1, nn + 1); if (!id) continue;
        const ce = (Math.max(e, eMin) + Math.min(e + 1e5, eMax)) / 2, cn = (Math.max(nn, nMin) + Math.min(nn + 1e5, nMax)) / 2;
        const ll = inv(ce, cn, cl.zn);
        if (ll[1] < cl.lo || ll[1] > cl.hi || ll[0] < cl.bs || ll[0] > cl.bn || !vis.contains(ll)) continue;
        if ((Math.min(e + 1e5, eMax) - Math.max(e, eMin)) / mpp < 70 || (Math.min(nn + 1e5, nMax) - Math.max(nn, nMin)) / mpp < 26) continue;   // too thin a sliver to label
        sq.push([ll, `${cl.zn}${cl.band} ${id}`]);
      }
    });
    sq.forEach(([ll, t]) => label(ll, t, 'mtg-sq'));
  }

  function redraw() {
    clearTimeout(st.t); st.t = null;
    lines.clearLayers(); labels.clearLayers(); st.n = { lines: 0, labels: 0, step: '' };
    if (st.mode === 'off') return;
    pending = [];
    try { if (st.mode === 'll') drawLL(); else drawMGRS(); flush(); } catch (e) { console.warn('grid', e); }
    centreRef();
  }
  const later = () => { clearTimeout(st.t); st.t = setTimeout(redraw, 60); };
  map.on('moveend zoomend resize', () => { if (st.mode !== 'off') later(); });

  // ---------- the switch ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'gridBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M3 8h18M3 16h18M8 3v18M16 3v18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span><span class="mtg-name"></span>';
  btn.addEventListener('click', e => { e.stopPropagation(); setMode(MODES[(MODES.indexOf(st.mode) + 1) % MODES.length], true); });
  function paint() {
    btn.querySelector('.mtg-name').textContent = LABEL[st.mode];
    btn.setAttribute('aria-pressed', String(st.mode !== 'off'));
    btn.title = 'Tap to switch the grid: off, latitude and longitude lines, or the military grid (MGRS / US National Grid)';
    btn.setAttribute('aria-label', `${LABEL[st.mode]}. Tap for ${LABEL[MODES[(MODES.indexOf(st.mode) + 1) % MODES.length]].replace('Grid: ', '')}.`);
  }
  function setMode(m, say) {
    st.mode = MODES.includes(m) ? m : 'off'; store.set(KEY, st.mode); paint();
    document.body.classList.toggle('mtg-on', st.mode !== 'off');
    if (st.mode === 'off') { map.removeLayer(lines); map.removeLayer(labels); }
    else { lines.addTo(map); labels.addTo(map); }
    redraw();
    if (say) toast(st.mode === 'off' ? 'Grid off' : st.mode === 'll' ? 'Grid: latitude and longitude lines' : 'Grid: MGRS / US National Grid. Zoom in for 10 km, 1 km and 100 m lines.', 2600);
  }
  function placeSwitch() {
    const menu = document.querySelector('.layers .lmenu');
    if (!menu || document.getElementById('gridBtn')) return;
    const near = menu.querySelector('#bndBtn');
    if (near && near.parentNode === menu) menu.insertBefore(btn, near.nextSibling); else menu.appendChild(btn);
  }

  // ---------- grid reference under the centre crosshair (only with the MGRS grid and Centre coordinates on) ----------
  function centreRef() {
    const el = document.getElementById('centerLL'); if (!el) return;
    let r = el.querySelector('.mtg-ref');
    if (st.mode !== 'mgrs' || el.hidden) { if (r) r.remove(); return; }
    const c = map.getCenter(), ref = toMGRS(c.lat, c.lng, 4);
    if (!ref) { if (r) r.remove(); return; }
    if (!r) { r = document.createElement('small'); r.className = 'mtg-ref'; }
    r.textContent = ref;
    if (r.parentNode !== el) el.appendChild(r);   // the crosshair readout rewrites its text as the map moves
  }
  map.on('move', () => { if (st.mode === 'mgrs') centreRef(); });

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  .leaflet-pane path.mtg-l { fill:none; stroke:#1f3f73; stroke-linecap:butt; }
  path.mtg-min { stroke-width:0.8px; stroke-opacity:.32; }
  path.mtg-mid { stroke-width:1.2px; stroke-opacity:.45; }
  path.mtg-maj { stroke-width:1.6px; stroke-opacity:.55; }
  path.mtg-gzd { stroke-width:2.2px; stroke-opacity:.6; stroke-dasharray:8 4; }
  .mtg-lb { pointer-events:none !important; }
  .mtg-t { position:absolute; left:0; top:0; white-space:nowrap; font:600 10.5px/1.1 system-ui, sans-serif; color:#1f3f73; letter-spacing:.2px;
    text-shadow:0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff; font-variant-numeric:tabular-nums; transform:translate(-50%, -100%); padding-bottom:2px; }
  .mtg-t.mtg-left { transform:translate(2px, -50%); padding:0; }
  .mtg-t.mtg-bot { transform:translate(-50%, -100%); }
  .mtg-t.mtg-sq { transform:translate(-50%, -50%); font-size:12px; font-weight:700; opacity:.8; }
  body.mt3d .mtg-t { transform:translate(-50%, -50%) rotate(var(--mt-h, 0deg)); }
  #centerLL .mtg-ref { display:block; font-size:11.5px; font-weight:700; opacity:.85; }
  /* satellite photos: light lines */
  body.mtg-sat path.mtg-l { stroke:#fff; }
  body.mtg-sat .mtg-t { color:#fff; text-shadow:0 0 2px #000, 0 0 2px #000, 0 0 3px #000; }
  /* night */
  body.dark path.mtg-l { stroke:#a8c7fa; }
  body.dark .mtg-t { color:#d2e3fc; text-shadow:0 0 2px #000, 0 0 2px #000, 0 0 3px #000; }
  /* high visibility: stronger lines, bigger labels */
  body.hivis path.mtg-l { stroke:#000; }
  body.hivis path.mtg-min { stroke-width:1.1px; stroke-opacity:.5; }
  body.hivis path.mtg-mid { stroke-width:1.7px; stroke-opacity:.68; }
  body.hivis path.mtg-maj, body.hivis path.mtg-gzd { stroke-width:2.4px; stroke-opacity:.85; }
  body.hivis .mtg-t { color:#000; font-size:12px; font-weight:800; text-shadow:0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff, 0 0 4px #fff; }
  body.hivis .mtg-t.mtg-sq { font-size:13.5px; opacity:1; }
  body.dark.hivis path.mtg-l, body.hivis.mtg-sat path.mtg-l { stroke:#ffeb3b; }
  body.dark.hivis .mtg-t, body.hivis.mtg-sat .mtg-t { color:#ffeb3b; text-shadow:0 0 2px #000, 0 0 2px #000, 0 0 3px #000, 0 0 4px #000; }`;
  document.head.appendChild(css);

  placeSwitch();
  if (document.readyState !== 'complete') addEventListener('load', placeSwitch);
  paint();
  if (st.mode !== 'off') setMode(st.mode, false);
  // the crosshair readout turns on and off from the menu: keep the grid reference with it
  const cel = document.getElementById('centerLL');
  if (cel) new MutationObserver(() => { if (st.mode === 'mgrs' && !cel.querySelector('.mtg-ref')) centreRef(); }).observe(cel, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  // base map changes (satellite gets light lines)
  const syncSat = () => { const s = /\bbase-(satellite|hybrid)\b/.test(document.body.className); if (s !== document.body.classList.contains('mtg-sat')) document.body.classList.toggle('mtg-sat', s); };
  syncSat(); new MutationObserver(syncSat).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  app.grid = { toMGRS, fromMGRS, toUTM, setMode, redraw, get mode() { return st.mode; }, get stats() { return { ...st.n }; } };
})();
