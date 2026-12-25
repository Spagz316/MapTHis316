// MapTHis316 add-on: steep downhill warnings and a speedometer with the speed limit.
// No keys: elevation comes from Open-Meteo (Copernicus 90 m terrain model) and speed limits from OpenStreetMap
// via the Overpass API.
//
// Steep downhills: when you pick a route, its height is looked up about every 200 m and long downhill stretches
// are marked on the map and listed in the directions panel. While GPS is on, a banner warns you about 2 miles
// before each one. The terrain model is coarse: short steep pitches can be missed, and a bridge high over a
// valley can look like a dip. Signs on the road always win.
// Speedometer: GPS speed in mph, with the posted limit of the nearest road from OpenStreetMap where it's listed.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;   // Units in the three dots menu: mph or km/h, miles or km, feet or metres
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const GRADE_KEY = 'myMapGrades', SPEED_KEY = 'myMapSpeedo', ODO_KEY = 'myMapOdometer', TRUCK_KEY = 'myMapTruckMiles', CAR_KEY = 'myMapCarMiles';
  const ELEV_URL = 'https://api.open-meteo.com/v1/elevation';
  const OVERPASS = 'https://overpass-api.de/api/interpreter';
  const MI = 1609.344, MPH = 2.236936;
  // a downhill counts when it drops at least 4% on average over a mile or more, or 6% over 0.4 mile or more
  const RULES = [{ grade: 0.04, len: 1 * MI }, { grade: 0.06, len: 0.4 * MI }];
  const WARN_AHEAD = 2 * MI;

  const gr = { on: store.get(GRADE_KEY) ? store.get(GRADE_KEY) !== '0' : !window.MT_NEW_PHONE,   // Build I-1 (MJ, Dec 24): off to start on a new phone
    route: null, cum: null, hills: [], layer: L.layerGroup(), seq: 0, warned: new Set(), banner: null };
  if (!store.get(GRADE_KEY)) store.set(GRADE_KEY, gr.on ? '1' : '0');   // the first choice sticks, so a second visit doesn't flip it
  // MJ (Dec 24, replaces Dec 23's hide-when-parked): the speed box stays on in its own spot, parked or driving; its fold tab
  // (dir-tidy.js) folds it down to just the speed. body.sp-parked still marks 2 minutes without movement.
  const PARK_MS = 120000, PARK_V = 2.7;   // 2.7 m/s is about 6 mph
  const sp = { movedAt: Date.now(), on: store.get(SPEED_KEY) !== '0', limit: null, hgv: null, road: '', qAt: 0, qLL: null, busy: false, lastFix: null, fixAt: 0, watch: null, speed: null };

  // ---------- shared GPS (only starts without a tap when the phone already allows location) ----------
  function onFix(pos) {
    const c = pos.coords, ll = L.latLng(c.latitude, c.longitude);
    let v = typeof c.speed === 'number' && !isNaN(c.speed) ? c.speed : null;
    const vDev = v;   // the phone's own speed; a speed worked out from two fixes is fine for the dial but drift fools it
    if (v == null && sp.lastFix && pos.timestamp && sp.fixAt) { const dt = (pos.timestamp - sp.fixAt) / 1000; if (dt > 0.5 && dt < 10) v = map.distance(sp.lastFix, ll) / dt; }
    // Friday build: parked, the phone's GPS can report 1 to 5 mph from drift. A tiny speed from a poor fix shows as 0.
    if (v != null && ((v < 2.3 && (c.accuracy == null || c.accuracy > 12)) || (vDev == null && v < 4 && (c.accuracy == null || c.accuracy > 20)) || v < 0.45)) v = 0;
    sp.lastFix = ll; sp.fixAt = pos.timestamp || Date.now(); sp.speed = v; sp.acc = c.accuracy;   // accuracy: the GPS label (speed-box.js)
    // rolling: the phone's own speed over about 6 mph, or a worked-out speed over about 9 mph from a good fix (parked drift stays under)
    if ((vDev != null && vDev > PARK_V) || (vDev == null && v != null && v > PARK_V * 1.6 && (c.accuracy == null || c.accuracy <= 20))) sp.movedAt = Date.now();
    odoAdd(ll, c.accuracy, sp.fixAt, vDev); limitFor(ll, c); renderSpeed(); checkAhead(ll);
  }
  function startGps() {
    if (!navigator.geolocation || sp.watch != null) return;
    try { sp.watch = navigator.geolocation.watchPosition(onFix, e => { if (e && e.code === 1) { stopGps(); renderSpeed(); } }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); } catch { sp.watch = null; }
  }
  function stopGps() { if (sp.watch != null) { try { navigator.geolocation.clearWatch(sp.watch); } catch { } } sp.watch = null; }
  const needGps = () => sp.on || !!gr.route || (gr.on && gr.hills.length);
  async function gpsIfAllowed() {
    if (!needGps()) { stopGps(); return; }
    try { if (navigator.permissions && navigator.permissions.query && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') startGps(); else if (app.whenLocationAllowed) app.whenLocationAllowed(gpsIfAllowed); } catch { }
  }
  map.on('locationfound', e => onFix({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, speed: e.speed, accuracy: e.accuracy }, timestamp: Date.now() }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { sp.resume = sp.watch != null; stopGps(); }
    else if (sp.resume) { sp.resume = false; startGps(); }
  });

  // ---------- steep downhills along the picked route ----------
  function cumDist(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + pts[i - 1].distanceTo(pts[i])); return c; }
  // points about every `step` metres along the line (at most `max`), each with its index on the route
  function sample(pts, cum, step, max) {
    const total = cum[cum.length - 1]; step = Math.max(step, total / max);
    const out = []; let j = 0;
    for (let d = 0; d <= total; d += step) {
      while (j < cum.length - 2 && cum[j + 1] < d) j++;
      const seg = cum[j + 1] - cum[j] || 1, t = Math.min(1, Math.max(0, (d - cum[j]) / seg));
      out.push({ ll: L.latLng(pts[j].lat + (pts[j + 1].lat - pts[j].lat) * t, pts[j].lng + (pts[j + 1].lng - pts[j].lng) * t), d, i: j });
    }
    return out;
  }
  async function heights(samples) {
    const out = [];
    for (let k = 0; k < samples.length; k += 100) {
      const part = samples.slice(k, k + 100);
      const r = await fetch(`${ELEV_URL}?latitude=${part.map(s => s.ll.lat.toFixed(5)).join(',')}&longitude=${part.map(s => s.ll.lng.toFixed(5)).join(',')}`);
      if (!r.ok) throw new Error('elevation ' + r.status);
      const j = await r.json(); if (!j || !Array.isArray(j.elevation) || j.elevation.length !== part.length) throw new Error('bad elevation');
      out.push(...j.elevation);
    }
    return out;
  }
  // find long downhill stretches; heights are smoothed first so single odd points (bridges, cuttings) count less
  function findHills(s, h) {
    const z = h.map((_, i) => { const w = h.slice(Math.max(0, i - 1), i + 2).sort((a, b) => a - b); return w[Math.floor(w.length / 2)]; });
    const hills = [];
    let i = 0;
    while (i < z.length - 1) {
      if (z[i + 1] >= z[i]) { i++; continue; }
      // walk downhill, allowing small rises (under 6 m) before the stretch ends
      let j = i, low = i;
      while (j < z.length - 1 && z[j + 1] <= z[low] + 6) { j++; if (z[j] < z[low]) low = j; }
      const len = s[low].d - s[i].d, drop = z[i] - z[low];
      if (len > 0) {
        const g = drop / len;
        if (RULES.some(r => g >= r.grade && len >= r.len)) {
          // steepest 0.25 mile inside the stretch
          let steep = g;
          for (let a = i; a < low; a++) for (let b = a + 1; b <= low; b++) { const L2 = s[b].d - s[a].d; if (L2 >= 400) { steep = Math.max(steep, (z[a] - z[b]) / L2); break; } }
          hills.push({ from: s[i], to: s[low], len, drop, grade: g, steep });
        }
      }
      i = Math.max(low, i + 1);
    }
    return hills;
  }
  const pct = g => `${Math.round(g * 100)}%`;
  const miles = m => U.distTxt(m);   // miles or km, no unit
  function drawHills() {
    gr.layer.clearLayers();
    if (!gr.on) return;
    gr.hills.forEach(hl => {
      const seg = gr.route.slice(hl.from.i, hl.to.i + 2);
      if (seg.length > 1) {
        L.polyline(seg, { color: '#000', weight: 12, opacity: .55, interactive: false, pmIgnore: true, className: 'gd-case' }).addTo(gr.layer);
        L.polyline(seg, { color: '#ffd600', weight: 6, opacity: 1, dashArray: '10 8', interactive: false, pmIgnore: true, className: 'gd-line' }).addTo(gr.layer);
      }
      L.marker(hl.from.ll, { icon: L.divIcon({ className: '', iconSize: [64, 24], iconAnchor: [32, 26], html: `<span class="gdtag">\u2198 ${pct(hl.grade)}</span>` }), pmIgnore: true, keyboard: false, zIndexOffset: 500,
        title: `Steep downhill: ${miles(hl.len)} ${U.du} at ${pct(hl.grade)}` })
        .bindPopup(() => { const d = document.createElement('div'); d.className = 'pop'; d.innerHTML = `<b>Steep Downhill</b><p>${miles(hl.len)} ${U.du} at about ${pct(hl.grade)} down, dropping ${U.len(hl.drop)}${hl.steep > hl.grade + 0.01 ? `, steepest part about ${pct(hl.steep)}` : ''}. Starts at ${U.duOne.toLowerCase()} ${miles(hl.from.d)} of the route.</p><p class="n">Worked out from a terrain model, so it\u2019s approximate. Posted signs always win.</p>`; return d; })
        .addTo(gr.layer);
    });
    if (!map.hasLayer(gr.layer)) gr.layer.addTo(map);
  }
  function renderList(msg) {
    const box = document.getElementById('gradeBox'); if (!box) return;
    box.hidden = !gr.on || !gr.route;
    const p = box.querySelector('.msg'), ol = box.querySelector('ol');
    if (msg != null) { p.textContent = msg; p.hidden = !msg; ol.innerHTML = ''; return; }
    if (!gr.hills.length) { p.textContent = 'No long steep downhills found on this route.'; p.hidden = false; ol.innerHTML = ''; return; }
    p.textContent = `${gr.hills.length === 1 ? 'One steep downhill' : gr.hills.length + ' steep downhills'} on this route. Approximate, from a terrain model.`; p.hidden = false;
    ol.innerHTML = gr.hills.map((hl, k) => `<li><button type="button" data-h="${k}"><b>${U.duOne} ${miles(hl.from.d)}</b> \u00b7 ${miles(hl.len)} ${U.du} at ${pct(hl.grade)} down${hl.steep > hl.grade + 0.01 ? ` (steepest ${pct(hl.steep)})` : ''}</button></li>`).join('');
  }
  async function newRoute(latlngs) {
    const seq = ++gr.seq;
    gr.route = latlngs.map(p => L.latLng(p)); gr.cum = cumDist(gr.route); gr.hills = []; gr.warned.clear(); hideBanner(); renderSpeed(); gpsIfAllowed();
    drawHills();
    if (!gr.on || gr.route.length < 2) { renderList(); return; }
    renderList('Checking this route for steep downhills\u2026');
    try {
      const s = sample(gr.route, gr.cum, 200, 1500);
      const h = await heights(s);
      if (seq !== gr.seq) return;
      gr.hills = findHills(s, h);
      drawHills(); renderList(); gpsIfAllowed();
    } catch {
      if (seq !== gr.seq) return;
      renderList(app.inClaude ? 'Steep downhill warnings work at your GitHub Pages address.' : 'Couldn\u2019t check this route for steep downhills just now.');
    }
  }
  function clearRoute() { gr.seq++; gr.route = null; gr.hills = []; gr.layer.clearLayers(); hideBanner(); renderList(); renderSpeed(); gpsIfAllowed(); }
  // the picked route line is drawn with the class mt-rt-sel (see drawRoutes in index.html)
  map.on('layeradd', e => {
    const l = e.layer;
    if (l instanceof L.Polyline && l.options && /\bmt-rt-sel\b/.test(l.options.className || '')) {
      const ll = l.getLatLngs(); const flat = Array.isArray(ll[0]) ? ll.flat() : ll;
      if (!gr.route || flat.length !== gr.route.length || !flat[0].equals(gr.route[0]) || !flat[flat.length - 1].equals(gr.route[gr.route.length - 1])) newRoute(flat);
    }
  });
  map.on('layerremove', e => {
    const l = e.layer;
    if (l instanceof L.Polyline && l.options && /\bmt-rt-sel\b/.test(l.options.className || '')) setTimeout(() => {
      let still = false; map.eachLayer(x => { if (x instanceof L.Polyline && /\bmt-rt-sel\b/.test((x.options && x.options.className) || '')) still = true; });
      if (!still) clearRoute();
    }, 0);
  });

  // heads-up while driving
  function nearestIndex(ll) {
    let best = 0, bd = Infinity;
    const step = Math.max(1, Math.floor(gr.route.length / 4000));
    for (let i = 0; i < gr.route.length; i += step) { const d = gr.route[i].distanceTo(ll); if (d < bd) { bd = d; best = i; } }
    return { i: best, off: bd };
  }
  function checkAhead(ll) {
    if (!gr.on || !gr.route || !gr.hills.length) { hideBanner(); return; }
    const { i, off } = nearestIndex(ll);
    if (off > 300) { hideBanner(); return; }   // not on the route
    const here = gr.cum[i];
    const next = gr.hills.find(hl => gr.cum[hl.from.i] >= here - 50 && gr.cum[hl.from.i] - here <= WARN_AHEAD);
    const inside = gr.hills.find(hl => here > gr.cum[hl.from.i] && here < gr.cum[Math.min(hl.to.i + 1, gr.cum.length - 1)]);
    if (inside) { showBanner(`On a steep downhill: about ${pct(inside.grade)} for ${miles(gr.cum[Math.min(inside.to.i + 1, gr.cum.length - 1)] - here)} more ${U.du}`); return; }
    if (!next) { hideBanner(); return; }
    const away = Math.max(0, gr.cum[next.from.i] - here);
    showBanner(`Steep downhill in ${miles(away)} ${U.du}: ${miles(next.len)} ${U.du} at ${pct(next.grade)}`);
    const k = gr.hills.indexOf(next);
    if (!gr.warned.has(k)) { gr.warned.add(k); toast(`Steep downhill ahead: ${miles(next.len)} ${U.du} at ${pct(next.grade)}. Gear down before the top.`, 5000); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch { } }
  }
  function showBanner(text) {
    if (!gr.banner) { gr.banner = document.createElement('div'); gr.banner.id = 'gradeBanner'; gr.banner.setAttribute('role', 'status'); document.body.appendChild(gr.banner); }
    gr.banner.textContent = '\u2198 ' + text; gr.banner.hidden = false;
  }
  function hideBanner() { if (gr.banner) gr.banner.hidden = true; }

  // the list in the directions panel
  function placeGradeBox() {
    const after = document.getElementById('rchkBox'); if (!after || document.getElementById('gradeBox')) return;
    const box = document.createElement('div'); box.id = 'gradeBox'; box.hidden = true;
    box.innerHTML = '<p class="gh">Steep Downhills</p><p class="msg" hidden></p><ol></ol>';
    after.parentNode.insertBefore(box, after.nextSibling);
    box.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b) return; const hl = gr.hills[+b.dataset.h]; if (hl) map.setView(hl.from.ll, Math.max(map.getZoom(), 14)); });
  }

  // ---------- speedometer ----------
  const speedo = document.createElement('button');
  speedo.type = 'button'; speedo.id = 'speedo'; speedo.title = 'Speed and speed limit';
  speedo.innerHTML = `<span class="sp-now"><b>--</b><small>${U.su}</small></span><span class="sp-lim" hidden><small>SPEED<br>LIMIT</small><b></b><i class="sp-hgv" hidden></i></span>`;
  // one box: speed and limit on the left, this week's and this month's miles on the right
  const spWrap = document.createElement('div'); spWrap.id = 'spWrap';
  const odoEl = document.createElement('button');
  odoEl.type = 'button'; odoEl.id = 'odo'; odoEl.title = 'Weekly, Monthly and Yearly Miles';
  odoEl.innerHTML = `<span class="od-row"><small>WEEK</small><b class="od-wk">0.0</b></span><span class="od-row"><small>MONTH</small><b class="od-mo">0.0</b></span><span class="od-row"><small>YEAR</small><b class="od-yr">0.0</b></span><span class="od-u">${U.duWord}</span>`;
  spWrap.appendChild(speedo); spWrap.appendChild(odoEl);
  document.body.appendChild(spWrap);
  // while you're following a route: its own speed limit sign for the road you're on, above the speedometer
  const navLim = document.createElement('div');
  navLim.id = 'navLim'; navLim.hidden = true; navLim.setAttribute('role', 'status');
  navLim.innerHTML = '<small>SPEED<br>LIMIT</small><b>--</b><i class="nl-hgv" hidden></i>';
  document.body.appendChild(navLim);
  navLim.addEventListener('click', e => { e.stopPropagation(); toast(sp.limit != null ? `Posted limit ${U.limit(sp.limit)} ${U.su}${sp.road ? ' on ' + sp.road : ''}, from OpenStreetMap. It updates as you drive. Signs always win.` : 'No speed limit is listed in OpenStreetMap for this road yet. Signs always win.', 3800); });
  L.DomEvent.disableClickPropagation(spWrap);
  speedo.addEventListener('click', () => {
    if (sp.watch == null) { if (!navigator.geolocation) { toast('Location isn\u2019t available in this browser'); return; } startGps(); toast('Speedometer: using GPS', 1800); return; }
    toast(sp.limit != null ? `Posted limit ${U.limit(sp.limit)} ${U.su}${sp.road ? ' on ' + sp.road : ''}, from OpenStreetMap. Signs always win.${sp.hgv != null ? ` Trucks: ${U.limit(sp.hgv)} ${U.su}.` : ''}` : 'No speed limit listed in OpenStreetMap for this road.', 3800);
  });
  function parseMax(v) {
    if (!v) return null;
    v = String(v).trim().toLowerCase().split(';')[0].trim();
    let m = v.match(/^(\d+(?:\.\d+)?)\s*mph$/); if (m) return Math.round(+m[1]);
    m = v.match(/^(\d+(?:\.\d+)?)\s*(km\/h|kmh|kph)?$/); if (m) return Math.round(+m[1] / 1.609344 / 5) * 5;   // km/h, rounded to the nearest 5 mph
    return null;   // "none", "signals", "US:urban" and the like: no number to show
  }
  // ---------- Build 143 (MJ's drive, Dec 25): the speed limit sign showed "--" all the time ----------
  // Why: each look-up took the single nearest piece of road within 30 m, whatever its direction. A driveway, parking
  // aisle or side street meets the road you're on at its centre line, so it was often as near as your own road, and
  // those have no limit listed, so the sign read "--". It also read only the plain maxspeed tag (not the one for your
  // direction of travel), and a failed or slow look-up (the free servers are shared with the map's other layers) left it
  // at "--" too. Now the roads nearby are kept for a while and matched on every fix: the road going your way (heading),
  // main roads before driveways, and the road your route says you're on. While you follow a route, the roads along the
  // next 3 km of it come in one look-up, so a turn or a new road needs no wait, and far fewer look-ups go out than the
  // old one every 10 seconds. Where no limit is truly known the sign hides instead of showing "--".
  const ROADS = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|living_street|service)$';
  const wc = { ways: [], areas: [], fail: 0, nextAt: 0, roadKey: '' };
  const brg = (a, b) => { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return ((Math.atan2(y, x) / r) + 360) % 360; };
  const angDiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  // metres from p to the piece a-b, and where along it (flat-earth: fine over a few hundred metres)
  function segNear(p, a, b) {
    const kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110540;
    const ax = (a.lng - p.lng) * kx, ay = (a.lat - p.lat) * ky, bx = (b.lng - p.lng) * kx, by = (b.lat - p.lat) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }
  const navNow = () => { const n = app.nav; return n && n.on && n.state && n.state.c && n.state.route ? n.state : null; };
  const onRoute = nv => nv && !nv.off && !nv.rerouting && !nv.uturn && !nv.arrived && !nv.lost;
  // the road the route says you're on: the step you've turned onto (its name, or the road in its words)
  function stepRoad(nv) {
    if (!onRoute(nv)) return '';
    const steps = nv.route.steps || [];
    for (let i = Math.max(0, Math.min(steps.length - 1, (nv.k || 0) - 1)); i >= 0; i--) {
      const st = steps[i]; if (!st || st.waypoint) continue;
      const r = st.ref || st.name || (st.roads || [])[0] || ((/\b(?:onto|on)\s+(.+?)(?:\.|,|\s+toward\b|\s+for\b|\s+and\b|$)/i.exec(st.text || '') || [])[1]) || '';
      return String(r).trim();
    }
    return '';
  }
  const sameRoad = (t, road) => { if (!road || !t) return false; const r = road.split(';')[0].trim().toLowerCase(); return [t.name, t.ref].some(x => x && String(x).split(';').some(y => y.trim().toLowerCase() === r)); };
  function headNow(c) {
    const nv = navNow();
    if (nv && nv.last && nv.last.head != null && Date.now() - nv.last.at < 5000) return nv.last.head;
    return c && typeof c.heading === 'number' && !isNaN(c.heading) && (c.speed || 0) > 2.2 ? c.heading : null;
  }
  // the kept road that fits where you are and the way you're going
  function matchWay(ll, head, acc, road) {
    const near = 20 + Math.min(15, (acc || 0) / 2);
    let best = null, bs = Infinity;
    for (const w of wc.ways) {
      if (ll.lat < w.s - 0.0006 || ll.lat > w.n + 0.0006 || ll.lng < w.w - 0.0008 || ll.lng > w.e + 0.0008) continue;
      for (let i = 0; i < w.g.length - 1; i++) {
        const d = segNear(ll, w.g[i], w.g[i + 1]); if (d > near) continue;
        const sb = brg(w.g[i], w.g[i + 1]), ad = head == null ? 0 : angDiff(head, sb), along = Math.min(ad, 180 - ad);
        const t = w.tags, minor = /^(service|living_street)$/.test(t.highway || '') || t.service ? 12 : 0;
        const score = d + (head != null && along > 35 ? 30 : along * 0.15) + minor - (sameRoad(t, road) ? 8 : 0);
        if (score < bs) { bs = score; best = { w, fwd: head == null ? null : ad < 90 }; }
      }
    }
    return best;
  }
  // the limit for your direction: maxspeed, or maxspeed:forward / :backward by which way you're going along the road
  function limitOf(t, fwd, key) {
    const k = key ? 'maxspeed:' + key : 'maxspeed', all = parseMax(t[k]);
    if (all != null) return all;
    const f = parseMax(t[k + ':forward']), b = parseMax(t[k + ':backward']);
    if (fwd === true) return f; if (fwd === false) return b;
    return f != null && f === b ? f : null;
  }
  function covered(ll) {
    const now = Date.now();
    wc.areas = wc.areas.filter(a => now - a.at < 30 * 60000);
    return wc.areas.some(a => a.pts ? a.pts.some((p, i) => i < a.pts.length - 1 && segNear(ll, p, a.pts[i + 1]) <= a.r - 6) : map.distance(a.ll, ll) <= a.r - 25);
  }
  // the next 3 km of the route from where you are, a point every 40 m
  function routeAhead(nv) {
    const c = nv.c, cum = nv.cum, from = nv.lastD || 0, to = Math.min(cum[cum.length - 1], from + 3000), pts = [];
    let i = 0; while (i < c.length - 2 && cum[i + 1] < from) i++;
    for (let d = from; ; d += 40) {
      const x = Math.min(d, to); while (i < c.length - 2 && cum[i + 1] < x) i++;
      const seg = cum[i + 1] - cum[i] || 1, t = Math.max(0, Math.min(1, (x - cum[i]) / seg));
      pts.push(L.latLng(c[i].lat + (c[i + 1].lat - c[i].lat) * t, c[i].lng + (c[i + 1].lng - c[i].lng) * t));
      if (x >= to) break;
    }
    return { pts, until: to, c };
  }
  async function askRoads(ll, head) {
    const nv = navNow(), now = Date.now();
    if (sp.busy || now < wc.nextAt || navigator.onLine === false) return;
    let area, where;
    if (onRoute(nv) && nv.c.length > 1) {
      const ah = routeAhead(nv); if (ah.pts.length < 2) return;
      area = { pts: ah.pts, r: 25, at: now, c: ah.c, until: ah.until };
      where = `around:25,${ah.pts.map(p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(',')}`;
    } else {
      // around you, reaching further the way you're going
      let cen = ll; if (head != null && (sp.speed || 0) > 4) { const r = Math.PI / 180, dm = 90; cen = L.latLng(ll.lat + dm * Math.cos(head * r) / 110540, ll.lng + dm * Math.sin(head * r) / (111320 * Math.cos(ll.lat * r))); }
      area = { ll: cen, r: 150, at: now };
      where = `around:150,${cen.lat.toFixed(6)},${cen.lng.toFixed(6)}`;
    }
    sp.busy = true; sp.qAt = now; sp.qLL = ll; wc.nextAt = now + 4000;   // never more than one ask every 4 seconds
    try {
      const q = `[out:json][timeout:15];way(${where})["highway"~"${ROADS}"];out tags geom;`;
      let j;
      const ask = app.overpassJSON ? app.overpassJSON(q) : fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then(r => { if (!r.ok) throw new Error('overpass ' + r.status); return r.json(); });
      j = await Promise.race([ask, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 40000))]);
      const seen = new Set(wc.ways.map(w => w.id));
      (j.elements || []).forEach(w => {
        if (!w.geometry || w.geometry.length < 2 || seen.has(w.id)) return;
        const g = w.geometry.map(p => L.latLng(p.lat, p.lon));
        let s = 90, n = -90, ww = 180, e = -180; g.forEach(p => { s = Math.min(s, p.lat); n = Math.max(n, p.lat); ww = Math.min(ww, p.lng); e = Math.max(e, p.lng); });
        wc.ways.push({ id: w.id, tags: w.tags || {}, g, s, n, w: ww, e });
      });
      wc.areas.push(area); wc.fail = 0;
      // keep it small: drop roads more than 5 km away once there are many
      if (wc.ways.length > 1500) { const far = w => map.distance(ll, w.g[0]) > 5000; wc.ways = wc.ways.filter(w => !far(w)); wc.areas = wc.areas.filter(a => map.distance(ll, a.ll || a.pts[0]) < 5000); }
    } catch {
      wc.fail++; wc.nextAt = Date.now() + Math.min(60000, 10000 * 2 ** (wc.fail - 1));   // busy or offline: wait longer each time
    }
    sp.busy = false;
    if (sp.lastFix) pickLimit(sp.lastFix, headNow(null), sp.acc);
    renderSpeed();
  }
  // on every fix: the limit and road from the kept roads, and a look-up only when they don't cover where you are
  function pickLimit(ll, head, acc) {
    const nv = navNow(), road = stepRoad(nv);
    if (covered(ll)) {
      const m = matchWay(ll, head, acc, road), t = m ? m.w.tags : null;
      sp.limit = t ? limitOf(t, m.fwd) : null; sp.hgv = t ? limitOf(t, m.fwd, 'hgv') : null;
      sp.road = road || (t ? t.ref || t.name || '' : '');
      wc.roadKey = road; wc.limAt = Date.now(); wc.limLL = ll;
      return true;
    }
    // not looked up here yet: on a new road (a turn, a new route), or long after the last match (look-ups failing), the
    // last limit may be for another road, so it goes
    if ((road && road !== wc.roadKey) || (wc.limLL && (Date.now() - wc.limAt > 90000 || map.distance(wc.limLL, ll) > 1500))) { sp.limit = null; sp.hgv = null; }
    if (road) { sp.road = road; wc.roadKey = road; }
    return false;
  }
  function limitFor(ll, c) {
    if (!sp.on && !gr.route) return;
    const head = headNow(c), nv = navNow();
    const has = pickLimit(ll, head, c ? c.accuracy : sp.acc);
    // while on a route, the next stretch is asked for before you reach the end of what's kept
    const area = wc.areas.find(a => a.pts && nv && a.c === nv.c && (a.until > (nv.lastD || 0) + 800 || a.until >= nv.cum[nv.cum.length - 1] - 1));
    if (!has || (onRoute(nv) && !area)) askRoads(ll, head);
  }
  // Build 143: on a turn or a new route, the road name and limit change straight away (the road name pill and the GPS
  // Readout Panel read sp.road), instead of waiting for the next look-up
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push((t, x, nv) => {
    if (t !== 'step' && t !== 'start') return;
    if (wc.navK === nv.k && wc.navC === nv.c) return;
    wc.navK = nv.k; wc.navC = nv.c;
    if (sp.lastFix && sp.fixAt && Date.now() - sp.fixAt < 30000) limitFor(sp.lastFix, null);
    else { const r = stepRoad(nv); if (r) sp.road = r; }
    renderSpeed();
  });
  // ---------- weekly and monthly odometer ----------
  // Counts GPS miles while the map is open. Week starts Monday 00:00, month on the 1st (phone's own time). Kept on this
  // phone (myMapOdometer), so Back up / Restore includes it. Parked GPS drift and bad jumps aren't counted.
  const weekStart = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
  const monthStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const yearStart = (d = new Date()) => new Date(d.getFullYear(), 0, 1).getTime();
  const odo = (() => { try { const o = JSON.parse(store.get(ODO_KEY) || 'null'); if (o && typeof o.wk === 'number' && typeof o.mo === 'number') { if (typeof o.yr !== 'number') { o.yr = o.mo; o.yrStart = yearStart(); o.lastYr = null; } return o; } } catch { } return { wk: 0, mo: 0, yr: 0, wkStart: weekStart(), moStart: monthStart(), yrStart: yearStart(), lastWk: null, lastMo: null, lastYr: null }; })();   // a store from before the yearly row starts the year at this month's miles
  // truck miles: a separate tracker that only counts while the map is in Truck mode (myMapTruckMiles). The regular
  // odometer above keeps counting every mile, truck or car.
  const truck = (() => { try { const o = JSON.parse(store.get(TRUCK_KEY) || 'null'); if (o && typeof o.wk === 'number' && typeof o.mo === 'number' && typeof o.yr === 'number') return o; } catch { } return { wk: 0, mo: 0, yr: 0, wkStart: weekStart(), moStart: monthStart(), yrStart: yearStart(), lastWk: null, lastMo: null, lastYr: null }; })();
  // car miles (MJ, Dec 20): their own tracker, counted on every map but the trucking map (myMapCarMiles). The first time,
  // it starts from all driving less truck miles, so nothing already driven is lost.
  const car = (() => { try { const o = JSON.parse(store.get(CAR_KEY) || 'null'); if (o && typeof o.wk === 'number' && typeof o.mo === 'number' && typeof o.yr === 'number') return o; } catch { }
    const k = x => Math.max(0, (odo[x] || 0) - (truck[x] || 0));
    return { wk: k('wk'), mo: k('mo'), yr: k('yr'), wkStart: odo.wkStart || weekStart(), moStart: odo.moStart || monthStart(), yrStart: odo.yrStart || yearStart(), lastWk: null, lastMo: null, lastYr: null }; })();
  let carDirty = !store.get(CAR_KEY);
  // MJ (Dec 20): the miles go by the map: Truck Miles while the New England Trucking Map is open, Car Miles on the others
  const truckMode = () => app.curMap === 'trk';
  // where the odometer last counted from, kept on the phone so a closed map or a GPS dropout doesn't lose the miles between
  let odoLast = (() => { const l = odo.last; return l && typeof l.lat === 'number' && typeof l.at === 'number' ? { ll: L.latLng(l.lat, l.lng), at: l.at } : null; })(), odoDirty = false, truckDirty = false;
  const BRIDGE_MS = 30 * 60000, BRIDGE_MAX_V = 40;   // a gap of up to 30 min at up to about 90 mph counts as driven
  function odoMark(ll, at) { odoLast = { ll, at }; odo.last = { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), at }; odoDirty = true; }
  function rollOne(o, now) {
    const ws = weekStart(now), ms = monthStart(now), ys = yearStart(now); let ch = false;
    if (o.wkStart !== ws) { if (o.wkStart < ws) o.lastWk = o.wk; o.wk = 0; o.wkStart = ws; ch = true; }
    if (o.moStart !== ms) { if (o.moStart < ms) o.lastMo = o.mo; o.mo = 0; o.moStart = ms; ch = true; }
    if (o.yrStart !== ys) { if (o.yrStart < ys) o.lastYr = o.yr; o.yr = 0; o.yrStart = ys; ch = true; }
    return ch;
  }
  // ---------- miles safety copy (MJ, Dec 23: truck miles went to zero and no one could say why) ----------
  // myMapMilesKept holds the highest count seen this week, month and year for each of the three trackers. It follows the
  // miles up as you drive and never down, so whatever lowers them (Take Off, a reset, a restored backup, anything else)
  // can be undone from the miles box with Bring Back Miles. No timers: it's written along with the miles.
  const KEPT_KEY = 'myMapMilesKept', PER = ['wk', 'mo', 'yr'], LAST = { wk: 'lastWk', mo: 'lastMo', yr: 'lastYr' };
  const trk3 = () => ({ odo, truck, car });
  const copy3 = () => JSON.parse(JSON.stringify({ odo, truck, car }));
  let kept = (() => { try { const k = JSON.parse(store.get(KEPT_KEY) || 'null'); if (k && ['odo', 'truck', 'car'].every(n => k[n] && PER.every(f => typeof k[n][f] === 'number'))) return k; } catch { } return null; })();
  let keptDirty = !kept; if (!kept) kept = copy3();
  const DROP = 80;   // metres: less than this is rounding, not a drop
  // what went down: [{ name, f, from, to }]
  function drops() {
    const out = []; const t = trk3();
    for (const n of ['truck', 'car', 'odo']) for (const f of PER) { const a = kept[n][f], b = t[n][f]; if (a - b > DROP) out.push({ n, f, from: a, to: b }); }
    return out;
  }
  // follow the miles up, never down (only when nothing has dropped, so a drop stays undoable until you choose)
  function keptUp() {
    const t = trk3(); let ch = false;
    for (const n in t) for (const f of PER) if (t[n][f] > kept[n][f]) {
      if (!drops().length) { kept[n][f] = t[n][f]; ch = true; }
      else if (t[n][f] - kept[n][f] > 0) { kept[n][f] = Math.max(kept[n][f], t[n][f]); ch = true; }
    }
    if (ch) { kept.at = Date.now(); keptDirty = true; }
  }
  function bringBack() {
    const t = trk3();
    for (const n in t) { for (const f of PER) { t[n][f] = Math.max(t[n][f], kept[n][f]); const l = LAST[f]; if (kept[n][l] != null) t[n][l] = Math.max(t[n][l] || 0, kept[n][l]); } }
    odoDirty = truckDirty = carDirty = true;
  }
  function keepAsIs() { kept = copy3(); kept.at = Date.now(); keptDirty = true; }
  function odoRoll(now = new Date()) {
    if (rollOne(odo, now)) odoDirty = true; if (rollOne(truck, now)) truckDirty = true; if (rollOne(car, now)) carDirty = true;
    for (const n of ['odo', 'truck', 'car']) if (rollOne(kept[n], now)) keptDirty = true;
  }
  function odoCount(d) {
    odo.wk += d; odo.mo += d; odo.yr += d;
    if (truckMode()) { truck.wk += d; truck.mo += d; truck.yr += d; truckDirty = true; }
    else { car.wk += d; car.mo += d; car.yr += d; carDirty = true; }
    // other add-ons (fuel economy) count the same miles
    const truckTank = truckMode() || app.mode === 'truck';   // fuel log: the truck's tank on the trucking map or in Truck mode
    (app.mileHooks || []).forEach(f => { try { f(d, truckTank); } catch { } });
  }
  function odoSave() {
    if (odoDirty) { odoDirty = false; store.set(ODO_KEY, JSON.stringify(odo)); }
    if (truckDirty) { truckDirty = false; store.set(TRUCK_KEY, JSON.stringify(truck)); }
    if (carDirty) { carDirty = false; store.set(CAR_KEY, JSON.stringify(car)); }
    keptUp();
    if (keptDirty) { keptDirty = false; store.set(KEPT_KEY, JSON.stringify(kept)); }
  }
  // MJ (Dec 20): the miles went up while the car sat parked. GPS wanders 5 to 50 m when you stand still (more indoors),
  // and every wobble was counted. Now, like the big GPS apps: only good fixes count (25 m or better), a move has to be
  // bigger than the fix's own error, the phone's own speed has to say you're rolling (about 5 mph or more), and it has
  // to hold for three fixes in a row before any of it is counted. Drift that jumps out and back never reaches the miles.
  // Tightened Dec 20 (MJ: "Still getting GPS drift" on app 1.0.17): Android's GPS can report a few metres a second of
  // speed while parked (signals bouncing off buildings), so the floor is now about 7 mph, fixes must be 20 m or better,
  // each move has to beat one and a half times the fix's error, and the first five moves must head one way: drift
  // zigzags around the parked spot, a real drive goes somewhere.
  const ODO_ACC = 20, ODO_V = 3.0;   // metres; metres a second (about 7 mph)
  // One drift rule for every mile counter (odometer, trip log, state miles): feed it each fix and it answers how many
  // metres to count now (usually 0, then a batch once five moves in a row look like a real drive). Each counter keeps
  // its own gate. Returns { m, ll } where ll is the spot counted to.
  // o.minV (metres a second, a number or a function): a lower "you're moving" speed for walking and biking (Track
  // recording on foot); every mile counter leaves it out and keeps ODO_V.
  function makeDriftGate(o = {}) {
    const minV = () => { const v = typeof o.minV === 'function' ? o.minV() : o.minV; return v > 0 ? v : ODO_V; };
    const g = { last: o.last || null, pend: 0, streak: 0, from: null, seen: o.last ? o.last.at : 0, vs: [], bad: 0 };
    // stop-and-go: the phone's speed held steadily at walking pace or more for 8 seconds (parked phones only spike now and then)
    const creeping = at => { const w = g.vs.filter(x => at - x.at <= 10000); return w.length >= 4 && at - w[0].at >= 8000 && w.every(x => x.v >= 1.5) && w.reduce((t, x) => t + x.v, 0) / w.length >= 2; };
    const mark = (ll, at) => { g.last = { ll, at }; o.onMark && o.onMark(ll, at); };
    const back = () => { if (g.from) mark(g.from, g.last.at); g.pend = 0; g.streak = 0; g.from = null; };   // drift went out: the anchor goes back where it was
    g.feed = (ll, acc, at, v) => {
      at = at || Date.now();
      if (acc != null && acc > ODO_ACC) return 0;                                     // a rough fix: don't count from it
      if (!g.last) { mark(ll, at); return 0; }                                        // very first fix
      if (at <= g.last.at || at <= g.seen) return 0;                                  // an older fix arriving late: already past it
      const quiet = at - g.seen; g.seen = at;
      if (v != null) { g.vs.push({ at, v }); if (g.vs.length > 30) g.vs.shift(); }
      const V = minV(), a = acc || 15, gap = at - g.last.at, d = map.distance(g.last.ll, ll), dt = Math.max(0.5, gap / 1000);
      if (quiet > 120000) {
        // a gap: the GPS dropped out (tunnel, garage), the screen went off, or the map was closed. Only a clear trip
        // counts (well past any drift), as the straight line between, a little short of the road miles.
        const m = o.bridge && gap <= BRIDGE_MS && d / dt <= BRIDGE_MAX_V && d > Math.max(400, 6 * a) ? d : 0;
        g.pend = 0; g.streak = 0; g.from = null; mark(ll, at); return m;
      }
      if (d / dt > 75) {                                                              // impossible jump: a bad fix
        if (++g.bad >= 5) { g.bad = 0; g.pend = 0; g.streak = 0; g.from = null; mark(ll, at); }   // five in a row: the anchor itself was the bad one
        return 0;
      }
      g.bad = 0;
      const vNow = v != null ? v : d / dt;
      const fits = v == null || d <= v * dt * 1.5 + a / 2 + 5;                        // the move matches the phone's speed (drift jumps don't)
      const moving = v != null && (v >= V || creeping(at));
      const rolling = moving && d >= Math.max(15, 1.5 * a) && fits;                     // the phone says you're moving, and you moved well past its error
      const farOff = v == null && d > Math.max(60, 4 * a);                            // no speed from the phone: only a clear move counts
      if (!rolling && !farOff) {
        if (vNow < V && !moving) { if (g.streak < 5) back(); else { g.pend = 0; g.streak = 0; g.from = null; } }   // stopped
        else if (!fits && g.streak < 5) back();                                       // a drift jump before it looked like a drive
        return 0;                                                                     // rolling slowly: wait until the move is bigger than the error
      }
      if (!g.streak) g.from = g.last.ll;
      g.streak++; g.pend += d; mark(ll, at);
      if (g.streak < 5) return 0;                                                     // a few odd fixes aren't a drive yet
      if (g.streak === 5 && g.from && map.distance(g.from, ll) < 0.7 * g.pend) { back(); return 0; }   // out and back: drift, not a drive
      const m = g.pend; g.pend = 0; return m;
    };
    return g;
  }
  app.makeDriftGate = makeDriftGate;
  // For lines drawn from GPS (Track recording, the breadcrumb trail), MJ Dec 21: "all over the place" while parked.
  // Feed it each fix; it answers { m, pts }: the metres the drift rule counts now and the points to draw (oldest
  // first, each { ll, at }). A point is drawn only once the rule has counted the move to it, so drift draws nothing.
  function makeDriftPath(o = {}) {
    let held = [], mk = null;
    const g = makeDriftGate({ ...o, onMark: (ll, at) => { mk = { ll, at }; } });
    return { gate: g, feed(ll, acc, at, v) {
      const prev = g.last; mk = null;
      const m = g.feed(ll, acc, at, v);
      if (m > 0) {
        const pts = g.streak ? held.concat(mk ? [mk] : []) : (mk ? [mk] : []);   // no streak: across a gap, the new spot only
        held = []; return { m, pts };
      }
      if (!g.streak) held = [];                                                  // drift went back, or you stopped
      else if (mk) { if (g.streak === 1 && prev) held = [prev]; held.push(mk); } // a drive may be starting: hold it
      return { m: 0, pts: [] };
    } };
  }
  app.makeDriftPath = makeDriftPath;
  const odoGate = makeDriftGate({ bridge: true, last: odoLast, onMark: (ll, at) => odoMark(ll, at) });
  function odoAdd(ll, acc, at, v) {
    at = at || Date.now();
    if (acc != null && acc > ODO_ACC) return;
    odoRoll(new Date(at));
    const was = odoGate.seen, m = odoGate.feed(ll, acc, at, v);
    if (m > 0) odoCount(m);
    if (was && at - was > 120000) { odo.savedAt = at; odoSave(); return; }   // back after a gap: keep it
    if (!m) return;
    if (at - (odo.savedAt || 0) > 15000) { odo.savedAt = at; odoSave(); }
  }
  const odoFmt = m => U.odo(m);   // miles or km
  // the box shows truck miles while the map is in Truck mode and every mile otherwise, so nothing extra goes on screen
  // MJ (Dec 23, screen blinks in the drive view): write to the speed box and the limit sign only when something changed,
  // so the panels over the map are redrawn as little as possible while the map moves and turns
  function setT(el, v) { v = String(v); if (el.textContent !== v) el.textContent = v; }
  function setH(el, v) { v = !!v; if (el.hidden !== v) el.hidden = v; }
  function renderOdo() {
    odoRoll();
    // MJ (Dec 20): Truck Miles on the trucking map, Car Miles everywhere else
    const tk = truckMode(), o = tk ? truck : car;
    odoEl.classList.toggle('truck', tk);
    setT(odoEl.querySelector('.od-wk'), odoFmt(o.wk));
    setT(odoEl.querySelector('.od-mo'), odoFmt(o.mo));
    setT(odoEl.querySelector('.od-yr'), odoFmt(o.yr));
    const w = U.duWord, W = w.charAt(0).toUpperCase() + w.slice(1), kind = tk ? 'Truck' : 'Car';
    setT(odoEl.querySelector('.od-u'), `${kind} ${W}`);   // Title Case (MJ's rule)
    odoEl.title = `Weekly, monthly and yearly ${kind.toLowerCase()} ${w}`;
    odoEl.setAttribute('aria-label', `${kind} ${w}: this week ${odoFmt(o.wk)} ${w}, this month ${odoFmt(o.mo)} ${w}, this year ${odoFmt(o.yr)} ${w}. Tap for resets.`);
  }
  // MJ (Dec 20): parked GPS drift added miles before the fix. Take a number off this week, month and year at once,
  // instead of a reset that would also wipe the real driving.
  async function odoFix(DW) {
    const openDialog = app.openDialog;
    const r = await openDialog(`<h2>Take Off ${DW}</h2>
      <p>Takes ${U.duWord} off this week, this month and this year together. Use it when ${U.duWord} were counted that you didn\u2019t drive.</p>
      <label for="odoFixN">${DW} to Take Off</label><input type="number" id="odoFixN" inputmode="decimal" min="0" step="any" placeholder="e.g. 2.5">
      <p class="hint">Both takes them off ${truckMode() ? 'truck' : 'car'} ${U.duWord} (the box you see) and all driving. Never goes below zero. Cancel changes nothing. If you take off too many, Bring Back ${DW} in the miles box puts them back.</p>
      <div class="row"><button value="cancel">Cancel</button><button value="all">All Driving Only</button><button value="both" class="go">Both</button></div>`,
      () => { const i = document.getElementById('odoFixN'); i && i.focus(); });
    if (r !== 'all' && r !== 'both') return;
    const x = parseFloat((document.getElementById('odoFixN') || {}).value);
    if (!(x > 0)) { toast(`Enter the ${U.duWord} to take off`, 3000); return; }
    const m = U.toMi(x) * MI;
    const off = o => { o.wk = Math.max(0, o.wk - m); o.mo = Math.max(0, o.mo - m); o.yr = Math.max(0, o.yr - m); };
    off(odo); odoDirty = true;
    const kind = truckMode() ? 'truck' : 'car';
    if (r === 'both') { if (kind === 'truck') { off(truck); truckDirty = true; } else { off(car); carDirty = true; } }
    odoSave(); renderOdo(); toast(`Took ${x} ${U.duWord} off${r === 'both' ? ` ${kind} and all-driving` : ' all-driving'} ${U.duWord}`, 3000);
  }
  async function odoDialog() {
    const openDialog = app.openDialog, confirmBox = app.confirmBox;
    if (typeof openDialog !== 'function') return;
    odoRoll();
    const day = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const u = U.du, rows = o => `<p><b>This week:</b> ${odoFmt(o.wk)} ${u}, since ${day(o.wkStart)}${o.lastWk != null ? `<br>Last week: ${odoFmt(o.lastWk)} ${u}` : ''}</p>
      <p><b>This month:</b> ${odoFmt(o.mo)} ${u}, since ${day(o.moStart)}${o.lastMo != null ? `<br>Last month: ${odoFmt(o.lastMo)} ${u}` : ''}</p>
      <p><b>This year:</b> ${odoFmt(o.yr)} ${u}, since ${day(o.yrStart)}${o.lastYr != null ? `<br>Last year: ${odoFmt(o.lastYr)} ${u}` : ''}</p>`;
    const tk = truckMode(), DW = U.duWord.charAt(0).toUpperCase() + U.duWord.slice(1);   // Title Case (MJ's rule)
    const dr = drops(), NM = { truck: 'Truck', car: 'Car', odo: 'All driving' }, PW = { wk: 'this week', mo: 'this month', yr: 'this year' };
    const back = dr.length ? `<div class="od-back"><p><b>${DW} went down.</b> ${dr.filter(d => d.f === 'yr' || !dr.some(x => x.n === d.n && x.f === 'yr')).slice(0, 3).map(d => `${NM[d.n]} ${PW[d.f]}: ${odoFmt(d.from)} \u2192 ${odoFmt(d.to)}`).join('; ')}.</p>
      <div class="row"><button value="keep">Keep as Is</button><button value="back" class="go">Bring Back ${DW}</button></div>
      <p class="hint">Bring Back ${DW} puts back the higher count saved before they went down, plus anything driven since. Use it if ${U.duWord} dropped that you didn\u2019t take off. Keep as Is clears this note.</p></div>` : '';
    const r = await openDialog(`<h2>Weekly, Monthly and Yearly ${DW}</h2>${back}
      <h3>Car ${DW}${tk ? '' : ' (counting now)'}</h3>${rows(car)}
      <h3>Truck ${DW}${tk ? ' (counting now)' : ''}</h3>${rows(truck)}
      <h3>All Driving</h3>${rows(odo)}
      <p class="hint">Truck ${DW.toLowerCase()} count while the New England Trucking Map is open, and car ${DW.toLowerCase()} on every other map. The box shows the one that\u2019s counting. All driving counts every mile, truck or car. The week starts again each Monday, the month on the 1st and the year on January 1. Miles count from GPS while the map is open on screen, because phones don’t give web pages GPS when they’re locked or in the background.</p>
      <div class="row"><button value="cancel">Close</button><button value="fix">Take Off ${DW}</button><button value="all" class="bad">Reset All-Driving ${DW}</button><button value="car" class="bad">Reset Car ${DW}</button><button value="truck" class="bad">Reset Truck ${DW}</button></div>`);
    if (r === 'back') { bringBack(); odoSave(); renderOdo(); toast(`${DW} brought back`, 2500); return; }
    if (r === 'keep') { keepAsIs(); odoSave(); toast('Kept as is', 2000); return; }
    if (r === 'fix') { await odoFix(DW); return; }
    if (r !== 'truck' && r !== 'all' && r !== 'car') return;
    const o = r === 'truck' ? truck : r === 'car' ? car : odo, set = r === 'truck' ? `truck ${U.duWord}` : r === 'car' ? `car ${U.duWord}` : `all-driving ${U.duWord}`;
    const p = await openDialog(`<h2>Reset ${r === 'truck' ? 'Truck' : r === 'car' ? 'Car' : 'All-Driving'} ${DW}</h2><p>Which one goes back to zero?</p>
      <div class="row"><button value="cancel">Cancel</button><button value="wk" class="bad">This Week</button><button value="mo" class="bad">This Month</button><button value="yr" class="bad">This Year</button></div>`);
    if (p !== 'wk' && p !== 'mo' && p !== 'yr') return;
    const which = p === 'wk' ? 'week' : p === 'mo' ? 'month' : 'year';
    if (typeof confirmBox === 'function' && !(await confirmBox(`Reset this ${which}\u2019s ${set} to zero?`, `Reset ${which.charAt(0).toUpperCase() + which.slice(1)}`))) return;
    o[p] = 0;
    if (o === truck) truckDirty = true; else if (o === car) carDirty = true; else odoDirty = true;
    odoSave(); renderOdo(); toast(`This ${which}\u2019s ${set} reset to zero`, 2500);
  }
  document.addEventListener('mapthis316:mode', () => { odoSave(); renderOdo(); });
  document.addEventListener('mapthis316:map', () => { odoSave(); renderOdo(); });
  odoEl.addEventListener('click', e => { e.stopPropagation(); odoDialog(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') odoSave(); });
  window.addEventListener('pagehide', odoSave);

  // Friday batch: your own top speed (my-limit.js) warns too; the lower of it and the posted limit counts
  const topOf = l => { let c = null; try { c = window.MT_MYLIMIT ? window.MT_MYLIMIT.mph(app.mode) : null; } catch { } return c != null && (l == null || c < l) ? c : l; };
  function renderNavLim() {
    // Build 143: the sign shows only when a limit is known for the road you're on (or your truck's); no more "--"
    const known = sp.fixAt && Date.now() - sp.fixAt < 15000 && (sp.limit != null || (app.mode === 'truck' && sp.hgv != null));
    const show = !!gr.route && sp.watch != null && !!known;
    // a new route while navigating (a reroute) clears the old one for a moment: wait 1.5 s before hiding, so the sign doesn't blink;
    // closing directions or ending navigation hides it at once
    if (!show && !navLim.hidden && app.nav && app.nav.on && !(gr.route && sp.watch != null)) { if (!renderNavLim.t) renderNavLim.t = setTimeout(() => { renderNavLim.t = 0; if (!(gr.route && sp.watch != null)) { setH(navLim, true); document.body.classList.remove('navlim'); } }, 1500); return; }
    if (renderNavLim.t) { clearTimeout(renderNavLim.t); renderNavLim.t = 0; }
    setH(navLim, !show); document.body.classList.toggle('navlim', show);
    if (!show) return;
    const fresh = sp.fixAt && Date.now() - sp.fixAt < 15000;
    const lim = fresh ? sp.limit : null, tk = app.mode === 'truck' && fresh && sp.hgv != null;
    setT(navLim.querySelector('b'), lim != null ? U.limit(lim) : '--');
    const h = navLim.querySelector('.nl-hgv'); setH(h, !tk); setT(h, tk ? `Trucks ${U.limit(sp.hgv)}` : '');
    const mph = fresh && sp.speed != null ? Math.round(sp.speed * MPH) : null;
    const top = topOf(tk ? sp.hgv : lim);
    navLim.classList.toggle('over', mph != null && top != null && mph > top);
    navLim.classList.toggle('none', lim == null);
    navLim.setAttribute('aria-label', lim != null ? `Speed limit ${U.limit(lim)} ${U.su}${tk ? `, trucks ${U.limit(sp.hgv)}` : ''}${sp.road ? ' on ' + sp.road : ''}` : 'Speed limit not listed for this road');
  }
  function renderSpeed() {
    renderNavLim();
    const parked = sp.on && Date.now() - sp.movedAt > PARK_MS;
    setH(speedo, !sp.on); setH(odoEl, !sp.on); setH(spWrap, !sp.on); document.body.classList.toggle('sp-parked', parked);
    if (sp.on) renderOdo();
    if (!sp.on) return;
    const fresh = sp.fixAt && Date.now() - sp.fixAt < 15000;
    const mph = fresh && sp.speed != null ? Math.max(0, Math.round(sp.speed * MPH)) : null;
    const shown = fresh && sp.speed != null ? Math.max(0, U.speedMs(sp.speed)) : null;   // mph or km/h on screen; the limit check stays in mph
    setT(speedo.querySelector('.sp-now b'), shown == null ? '--' : shown);
    setT(speedo.querySelector('.sp-now small'), U.su);
    const lim = speedo.querySelector('.sp-lim'), hg = speedo.querySelector('.sp-hgv');
    setH(lim, sp.limit == null || !fresh); setT(lim.querySelector('b'), sp.limit != null ? U.limit(sp.limit) : '');
    setH(hg, sp.hgv == null); setT(hg, sp.hgv != null ? `Trucks ${U.limit(sp.hgv)}` : '');
    const top = topOf(sp.limit), over = mph != null && top != null && mph > top;
    speedo.classList.toggle('over', over); spWrap.classList.toggle('over', over); speedo.classList.toggle('nogps', sp.watch == null);
    speedo.setAttribute('aria-label', mph == null ? 'Speedometer: no GPS speed yet. Tap to use GPS.' : `Speed ${shown} ${U.su}${sp.limit != null ? `, limit ${U.limit(sp.limit)}` : ', limit not listed'}${over ? ', over the limit' : ''}`);
  }
  setInterval(() => { if (!document.hidden) renderSpeed(); }, 5000);
  U.on(() => { renderSpeed(); if (gr.on && gr.route) { drawHills(); renderList(); } });

  // ---------- the miles from the More menu, any time ----------
  { const mb = document.createElement('button'); mb.type = 'button'; mb.id = 'milesBtn';
    mb.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true"><path d="M4 19h16M6 16V9M10 16V5M14 16v-6M18 16V7" stroke="#1a73e8" stroke-width="2.2" stroke-linecap="round"/></svg>Weekly, Monthly and Yearly Miles<small class="mh">Your truck, car and all-driving miles. The fold tab on the speed box folds it down to just the speed; the miles are always here.</small>';
    mb.addEventListener('click', e => { e.stopPropagation(); odoDialog(); });
    const menu = document.getElementById('menu'); if (menu) menu.appendChild(mb); }

  // ---------- switches in the layers menu ----------
  function sw(id, label, icon, onClick) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="aa" aria-hidden="true">${icon}</span>${label}`;
    b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
    return b;
  }
  const gBtn = sw('gradeBtn', 'Steep downhill warnings', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 6 22 18H2Z" fill="#ffd600" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 13h5" stroke="#000" stroke-width="1.6"/></svg>', () => setGrades(!gr.on, true));
  const sBtn = sw('speedoBtn', 'Speedometer', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M3.5 17a9 9 0 1 1 17 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m12 15 4.5-5.5" stroke="#d93025" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="15" r="1.8" fill="currentColor"/></svg>', () => setSpeedo(!sp.on, true));
  function placeSwitches() {
    const menu = document.querySelector('.layers .lmenu'); if (!menu) return;
    const anchor = menu.querySelector('#liveLLBtn') || menu.querySelector('#ctrBtn');
    if (anchor) { anchor.parentNode.insertBefore(sBtn, anchor.nextSibling); anchor.parentNode.insertBefore(gBtn, anchor.nextSibling); }
    else { menu.appendChild(gBtn); menu.appendChild(sBtn); }
  }
  function setGrades(on, say) {
    gr.on = on; store.set(GRADE_KEY, on ? '1' : '0'); gBtn.setAttribute('aria-pressed', on);
    if (!on) { gr.layer.clearLayers(); hideBanner(); renderList(); gpsIfAllowed(); }
    else if (gr.route) newRoute(gr.route); else renderList();
    if (say) toast(on ? 'Steep downhill warnings on. Pick a route to see them.' : 'Steep downhill warnings off', 2600);
  }
  function setSpeedo(on, say) {
    sp.on = on; store.set(SPEED_KEY, on ? '1' : '0'); sBtn.setAttribute('aria-pressed', on); document.body.classList.toggle('speedo', on);
    renderSpeed(); gpsIfAllowed();
    if (say) toast(on ? 'Speedometer on. Speed limits come from OpenStreetMap and many roads have none listed.' : 'Speedometer off', 3200);
  }

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  #spWrap { position:absolute; z-index:999; right:10px; bottom:calc(30px + env(safe-area-inset-bottom)); display:flex; align-items:stretch;
    border-radius:14px; overflow:hidden; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); }
  #spWrap[hidden] { display:none; }
  #navLim { position:absolute; z-index:999; right:10px; bottom:calc(30px + 92px + env(safe-area-inset-bottom)); width:64px; padding:5px 4px 6px;
    display:flex; flex-direction:column; align-items:center; gap:2px; background:#fff; color:#000; border:3px solid #000; border-radius:8px;
    box-shadow:0 0 0 2px #fff, var(--shadow, 0 1px 4px rgba(0,0,0,.3)); cursor:pointer; text-align:center; }
  #navLim[hidden] { display:none; }
  #navLim small { font:800 9.5px/1.05 system-ui, sans-serif; letter-spacing:.3px; }
  #navLim b { font:800 30px/1 system-ui, sans-serif; font-variant-numeric:tabular-nums; }
  #navLim.none b { color:#5f6368; }
  #navLim .nl-hgv { font:800 9.5px/1 system-ui, sans-serif; font-style:normal; background:#000; color:#fff; border-radius:3px; padding:2px 4px; }
  #navLim .nl-hgv[hidden] { display:none; }
  #navLim.over { border-color:#d50000; box-shadow:0 0 0 3px #d50000, var(--shadow, 0 1px 4px rgba(0,0,0,.3)); }
  body.navlim #speedo .sp-lim { display:none; }
  body:has(.layers .lmenu:not([hidden])) #navLim { visibility:hidden; }
  #spWrap.over { box-shadow:0 0 0 3px #d50000, var(--shadow, 0 1px 4px rgba(0,0,0,.3)); }
  #odo { display:flex; flex-direction:column; justify-content:center; gap:1px; padding:4px 9px 4px 8px; margin:5px 0; border:0; border-left:1px solid var(--line, #dadce0); border-radius:0;
    background:var(--bg, #fff); color:inherit; cursor:pointer; font-variant-numeric:tabular-nums; text-align:right; }
  #odo[hidden] { display:none; }
  .od-back { border:2px solid #1a73e8; border-radius:12px; padding:6px 10px; margin:6px 0 10px; } .od-back p { margin:4px 0; } body.dark .od-back { border-color:#8ab4f8; }
  #odo .od-row { display:flex; align-items:baseline; justify-content:space-between; gap:6px; }
  #odo small { font:700 8.5px/1 system-ui, sans-serif; letter-spacing:.3px; color:var(--muted, #5f6368); }
  #odo b { font:800 13.5px/1.1 system-ui, sans-serif; }
  #odo .od-u { font:600 9px/1 system-ui, sans-serif; color:var(--muted, #5f6368); }
  body.hivis #spWrap { border:2px solid #000; background:#fff; color:#000; }
  body.hivis #odo { background:#fff; border-left-color:#000; }
  body.hivis #odo small, body.hivis #odo .od-u { color:#000; }
  body.dark #odo { border-left-color:#3c4043; }
  body.dark.hivis #spWrap { background:#262626; color:#fff; border-color:#00e5ff; }
  body.dark.hivis #odo { background:#262626; border-left-color:#00e5ff; }
  body.dark.hivis #odo small, body.dark.hivis #odo .od-u { color:#b0bec5; }
  body.dark #odo small, body.dark #odo .od-u { color:#9aa0a6; }
  body #odo.truck .od-u { color:#bf360c; font-weight:800; }
  body.dark #odo.truck .od-u { color:#ffab40; }
  #speedo { position:relative; display:flex; align-items:stretch; gap:6px; padding:5px 6px; border:0; border-radius:0; box-shadow:none; background:var(--bg, #fff); color:inherit; cursor:pointer; }
  #speedo[hidden] { display:none; }
  #speedo .sp-now { display:flex; flex-direction:column; align-items:center; justify-content:center; min-width:46px; }
  #speedo .sp-now b { font:800 26px/1 system-ui, sans-serif; font-variant-numeric:tabular-nums; }
  #speedo .sp-now small { font:600 10px/1.2 system-ui, sans-serif; color:var(--muted, #5f6368); }
  #speedo .sp-lim { display:flex; flex-direction:column; align-items:center; justify-content:center; min-width:42px; padding:3px 4px; border:2.5px solid #000; border-radius:6px; background:#fff; color:#000; }
  #speedo .sp-lim[hidden] { display:none; }
  #speedo .sp-lim small { font:700 7.5px/1 system-ui, sans-serif; text-align:center; letter-spacing:.2px; }
  #speedo .sp-lim b { font:800 20px/1.05 system-ui, sans-serif; }
  #speedo .sp-hgv { font:700 8px/1 system-ui, sans-serif; font-style:normal; margin-top:1px; }
  #speedo.nogps .sp-now b { color:var(--muted, #5f6368); }
  #speedo.over .sp-now b { color:#d50000; }
  .gdtag { display:inline-block; padding:2px 6px; border-radius:5px; background:#ffd600; color:#000; border:2px solid #000; font:800 12px/1.1 system-ui, sans-serif; white-space:nowrap; box-shadow:0 1px 3px rgba(0,0,0,.5); }
  #gradeBanner { position:absolute; z-index:1001; left:50%; transform:translateX(-50%); top:calc(66px + env(safe-area-inset-top)); max-width:calc(100% - 120px);
    padding:8px 14px; border-radius:12px; background:#ffd600; color:#000; border:2px solid #000; font:800 15px/1.25 system-ui, sans-serif; box-shadow:0 2px 8px rgba(0,0,0,.45); text-align:center; }
  #gradeBanner[hidden] { display:none; }
  #gradeBox { margin:8px 0; } #gradeBox[hidden] { display:none; }
  #gradeBox .gh { margin:0 0 2px; font-weight:700; font-size:14px; }
  #gradeBox .msg { font-size:13px; color:var(--muted, #5f6368); margin:2px 0; }
  #gradeBox ol { margin:4px 0 0; padding:0; list-style:none; }
  #gradeBox li button { width:100%; text-align:left; border:0; border-bottom:1px solid var(--line, #dadce0); background:none; padding:6px 2px; font-size:13.5px; color:inherit; }
  body.mt3d .gdtag { display:inline-block; transform:rotate(var(--mt-h, 0deg)); }
  /* high-visibility */
  body.hivis #speedo { background:#fff; color:#000; }
  body.hivis #speedo .sp-now b { font-size:30px; }
  body.dark #speedo .sp-lim { background:#fff; color:#000; }
  body.dark.hivis #speedo { background:#262626; color:#fff; }
  body.dark.hivis #speedo.over .sp-now b { color:#ff1744; }
  body.dark.hivis #spWrap.over { box-shadow:0 0 0 3px #ff1744, 0 0 12px rgba(255,23,68,.7); }
  body.dark.hivis .gdtag { background:#ffab00; box-shadow:0 0 0 1.5px #000, 0 0 9px rgba(255,255,255,.55); }
  body.dark.hivis path.gd-line { stroke:#ffab00; }
  body.dark #gradeBox li button { border-bottom-color:#3c4043; }
  `;
  document.head.appendChild(css);

  map.on('zoomend', () => { if (gr.hills.length) drawHills(); });
  placeGradeBox(); placeSwitches();
  setGrades(gr.on, false); setSpeedo(sp.on, false);
  app.driveAids = { odo, truck, car, odoAdd, odoRoll, odoDialog, renderOdo, weekStart, monthStart, yearStart, grades: gr, speed: sp, findHills, sample, cumDist, parseMax, setGrades, setSpeedo, onFix, newRoute };
})();
