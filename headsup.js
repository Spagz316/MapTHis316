// MapTHis316 add-on: heads-up alerts for a low bridge or a weigh station about 2 miles ahead.
// - Where it works: the New England Trucking Map, and the main map while it's set to Truck (the bridge list covers the
//   whole US, and a low bridge is just as low on the main map). Other maps, and the main map in Car mode, stay quiet.
// - Low bridges: from the Low Clearance Bridges list (low-clearance-bridges.json, loaded only once alerts are on). Only
//   bridges lower than your vehicle height plus 3 inches (the same red band as the clearance layer) alert. A bridge with
//   no listed clearance doesn't.
// - Weigh stations: from OpenStreetMap through the free Overpass servers (no keys, nothing from Google), for about 80 km
//   around you, kept on the phone for a day so a weak signal still works, plus the ones the trucking map already loaded.
//   Asked for at most once every 5 minutes.
// - "Ahead": following a route, things on the route in the next 2 miles. Without one, things within about 25 degrees of
//   the way you're driving and close to that line. Each one alerts once, and again only after you've been 5+ miles away.
// - The alert: a small banner that hides itself, a chime and a buzz, and a spoken line (the Android app's own voice when
//   it has one). Nothing at all while the Android app replays fixes kept while the screen was off.
// Switch and voice choice are kept on the phone (myMapHeadsUp, myMapHeadsUpVoice). Signs on the road always win.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;   // Units in the three dots menu: miles and feet, or km and metres (spoken too)
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const K = { on: 'myMapHeadsUp', voice: 'myMapHeadsUpVoice', weigh: 'myMapHeadsUpWeigh', veh: 'myMapVehicle' };
  const MI = 1609.344, IN_M = 39.3701;
  const WARN = 2 * MI;            // alert about 2 miles out
  const REARM = 5 * MI;           // ready again once you're this far from it
  const CONE = 25;                // degrees either side of the way you're driving
  const XT = { bridge: 300, weigh: 500 };   // how far beside your line of travel still counts (metres)
  const MARGIN_IN = 3;            // same 3-inch margin as the clearance layer's red band
  const MIN_SPEED = 2.24;         // about 5 mph: slower than this there's no reliable direction
  const BOX_KM = 80, WEIGH_FRESH = 864e5, WEIGH_EDGE_KM = 30, OV_GAP = 5 * 60e3, BOXES = 8;
  const BG_RADIUS = 400000, BG_CAP = 6000;   // what the phone watches with the screen off: about 250 miles around you
  const DEFAULT_H = 4.11;         // metres, the map's default 53 ft semi (13' 6")

  const s = {
    on: store.get(K.on) !== '0', voice: store.get(K.voice) !== '0',
    bridges: null, bLoading: null, low: null, lowFor: null,
    weighBoxes: null, ovBusy: false,
    fix: null, hist: [], heading: null, watch: null, resume: false,
    alerted: new Map(),           // id -> {lat, lng}
    banner: null, hideT: null, last: null
  };

  // ---------- where it applies ----------
  const curMap = () => app.curMap || 'main';
  const applies = () => curMap() === 'trk' || (curMap() === 'main' && app.mode === 'truck');
  const active = () => s.on && applies();
  const replaying = () => !!(window.mapthis316 && window.mapthis316.replaying === true);

  // ---------- vehicle height (inches), as set in the map's vehicle box ----------
  function vehIn() {
    let h = DEFAULT_H;
    try { const v = JSON.parse(store.get(K.veh) || '{}'); if (v && +v.h > 0) h = +v.h; } catch { }
    return h * IN_M;
  }
  const ftIn = inches => { inches = Math.round(inches); return { f: Math.floor(inches / 12), i: inches % 12 }; };
  const ftInText = inches => { if (U.metric()) return `${(inches * 0.0254).toFixed(2)} m`; const x = ftIn(inches); return `${x.f}\u2032 ${x.i}\u2033`; };
  const ftInSay = inches => { if (U.metric()) return `${(inches * 0.0254).toFixed(1)} metres`; const x = ftIn(inches); return x.i ? `${x.f} feet ${x.i}` : `${x.f} feet`; };
  const aheadWord = () => U.metric() ? 'about 3 km ahead' : 'about 2 miles ahead';

  // ---------- low bridges ----------
  function loadBridges() {
    if (s.bridges) return Promise.resolve(s.bridges);
    if (!s.bLoading) {
      const get = app.bridges && typeof app.bridges.load === 'function' ? app.bridges.load()
        : fetch('low-clearance-bridges.json').then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).then(j => j && j.rows);
      s.bLoading = Promise.resolve(get).then(rows => {
        if (!Array.isArray(rows)) throw new Error('bad data');
        s.bridges = rows.map((r, k) => ({ id: 'bridge:' + k, kind: 'bridge', lat: +r[0], lng: +r[1], inches: r[2] == null ? null : +r[2], name: r[3] || '', state: r[4] || '' }))
          .filter(b => isFinite(b.lat) && isFinite(b.lng));
        s.low = null; return s.bridges;
      }).catch(e => { s.bLoading = null; throw e; });
    }
    return s.bLoading;
  }
  // bridges that would alert for this vehicle: a listed clearance lower than the vehicle plus the margin
  function lowBridges() {
    if (!s.bridges) return [];
    const lim = vehIn() + MARGIN_IN;
    if (!s.low || s.lowFor !== lim) { s.low = s.bridges.filter(b => b.inches != null && b.inches < lim); s.lowFor = lim; }
    return s.low;
  }

  // ---------- weigh stations (OpenStreetMap via Overpass) ----------
  function weighKind(t) {
    if (!t || t.disused === 'yes' || t.abandoned === 'yes' || t['disused:amenity'] || t['disused:highway']) return false;
    if (t.shop || t.amenity === 'vehicle_inspection' || t.amenity === 'fuel' || t.aeroway) return false;
    const n = `${t.name || ''} ${t.operator || ''}`.toLowerCase();
    if (/cat scale|certified|truck stop|travel (cent|plaza)|public scale|recycl|landfill|transfer station|quarry|scrap|grain|farm|feed/.test(n)) return false;
    if (t.highway === 'weigh_station') return true;
    if (/weigh station|weigh and inspection|weigh & inspection|weigh-in-motion|weigh in motion/.test(n)) return true;
    const trucky = t.amenity === 'weighbridge' || !!t.hgv || !!t.highway;
    if (/inspection station|inspection facility|port of entry/.test(n) && trucky) return true;
    if (t.amenity === 'weighbridge' && /^(designated|mandatory)$/.test(t.hgv || '') && /state|dept|department|\bdot\b|police|patrol|highway|transport|motor carrier/.test(n)) return true;
    return false;
  }
  function weighBuild(els) {
    const out = [];
    (els || []).forEach(el => {
      const t = el.tags || {}, lat = el.lat != null ? el.lat : el.center && el.center.lat, lng = el.lon != null ? el.lon : el.center && el.center.lon;
      if (lat == null || lng == null || !weighKind(t)) return;
      out.push({ id: `weigh:${(el.type || 'n')[0]}${el.id}`, kind: 'weigh', lat: +(+lat).toFixed(6), lng: +(+lng).toFixed(6), name: t.name || '', ref: t.ref || '' });
    });
    return out;
  }
  function weighStore() {
    if (s.weighBoxes) return s.weighBoxes;
    try { const o = JSON.parse(store.get(K.weigh) || 'null'); if (o && Array.isArray(o.boxes)) { s.weighBoxes = o; return o; } } catch { }
    s.weighBoxes = { qAt: 0, boxes: [] }; return s.weighBoxes;
  }
  const weighSave = () => { try { store.set(K.weigh, JSON.stringify(weighStore())); } catch { } };
  function boxAround(ll, km) {
    const dLat = km / 111.32, dLng = km / (111.32 * Math.max(0.2, Math.cos(ll.lat * Math.PI / 180)));
    const f = x => +x.toFixed(4);
    return { s: f(ll.lat - dLat), w: f(ll.lng - dLng), n: f(ll.lat + dLat), e: f(ll.lng + dLng) };
  }
  // is the point inside this box, at least `km` from its edge?
  function covers(b, ll, km) {
    const dLat = km / 111.32, dLng = km / (111.32 * Math.max(0.2, Math.cos(ll.lat * Math.PI / 180)));
    return ll.lat >= b.s + dLat && ll.lat <= b.n - dLat && ll.lng >= b.w + dLng && ll.lng <= b.e - dLng;
  }
  async function weighRefresh(ll) {
    const w = weighStore(), now = Date.now();
    if (w.boxes.some(b => now - b.at < WEIGH_FRESH && covers(b, ll, WEIGH_EDGE_KM))) return;   // fresh data around here
    if (s.ovBusy || now - (w.qAt || 0) < OV_GAP || typeof app.overpassJSON !== 'function') return;   // gentle with the free servers
    if (navigator.onLine === false) return;
    s.ovBusy = true; w.qAt = now; weighSave();
    const b = boxAround(ll, BOX_KM), bb = `${b.s},${b.w},${b.n},${b.e}`;
    const q = `[out:json][timeout:25];(nwr["highway"="weigh_station"](${bb});nwr["amenity"="weighbridge"](${bb});nwr["name"~"weigh station|inspection station|weigh and inspection|port of entry",i](${bb}););out center tags;`;
    try {
      const j = await app.overpassJSON(q);
      const items = weighBuild(j && j.elements);
      w.boxes = w.boxes.filter(x => !(x.s >= b.s && x.n <= b.n && x.w >= b.w && x.e <= b.e));   // the new box replaces older ones inside it
      w.boxes.unshift({ ...b, at: Date.now(), items });
      w.boxes = w.boxes.slice(0, BOXES);
      weighSave();
    } catch { /* keep what's kept; try again after the wait */ }
    s.ovBusy = false;
  }
  // every weigh station we know: kept boxes (old ones too, they still help with no signal) and the trucking map's own
  function weighs() {
    const out = [], seen = new Set();
    weighStore().boxes.forEach(b => (b.items || []).forEach(it => { if (!seen.has(it.id)) { seen.add(it.id); out.push(it); } }));
    let trk = [];
    try { trk = typeof tkm !== 'undefined' && tkm && Array.isArray(tkm.pois) ? tkm.pois.filter(p => p.kind === 'weigh') : []; } catch { trk = []; }
    trk.forEach(p => {
      if (out.some(o => Math.abs(o.lat - p.lat) < 0.004 && Math.abs(o.lng - p.lng) < 0.005 && dist(o, p) < 300)) return;
      out.push({ id: `weigh:trk${p.lat.toFixed(5)},${p.lng.toFixed(5)}`, kind: 'weigh', lat: p.lat, lng: p.lng, name: p.name && p.name !== 'Weigh station' ? p.name : '', ref: '' });
    });
    return out;
  }

  // ---------- geometry ----------
  const R = Math.PI / 180;
  function dist(a, b) {   // metres, fine for these short hops
    const x = (b.lng - a.lng) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R;
    return Math.sqrt(x * x + y * y) * 6371008;
  }
  function bearing(a, b) {
    const y = Math.sin((b.lng - a.lng) * R) * Math.cos(b.lat * R), x = Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos((b.lng - a.lng) * R);
    return (Math.atan2(y, x) / R + 360) % 360;
  }
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  // nearest point on segment a-b to p, in a flat local frame: { d: metres, t: 0..1 }
  function segNear(p, a, b) {
    const k = Math.cos(p.lat * R) * 111320, ax = (a.lng - p.lng) * k, ay = (a.lat - p.lat) * 111320, bx = (b.lng - p.lng) * k, by = (b.lat - p.lat) * 111320;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? -(ax * dx + ay * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
    const x = ax + dx * t, y = ay + dy * t;
    return { d: Math.sqrt(x * x + y * y), t };
  }

  // the route being followed, if any (drive-aids.js keeps it)
  function route() {
    const gr = app.driveAids && app.driveAids.grades;
    if (!gr || !Array.isArray(gr.route) || gr.route.length < 2) return null;
    if (!gr.cum || gr.cum.length !== gr.route.length) { const c = [0]; for (let i = 1; i < gr.route.length; i++) c.push(c[i - 1] + dist(gr.route[i - 1], gr.route[i])); gr.cum = c; }
    return gr;
  }
  // where you are on the route: nearest segment start index and route distance there, or null when off the route
  function onRoute(gr, ll) {
    let bi = 0, bd = Infinity;
    const n = gr.route.length, step = Math.max(1, Math.floor(n / 4000));
    for (let i = 0; i < n; i += step) { const d = dist(gr.route[i], ll); if (d < bd) { bd = d; bi = i; } }
    let best = null;
    for (let i = Math.max(0, bi - step - 1); i < Math.min(n - 1, bi + step + 1); i++) {
      const sn = segNear(ll, gr.route[i], gr.route[i + 1]);
      if (!best || sn.d < best.d) best = { i, d: sn.d, at: gr.cum[i] + (gr.cum[i + 1] - gr.cum[i]) * sn.t };
    }
    return best && best.d <= 300 ? best : null;
  }
  // distance along the route from you to the point, if it sits beside the route in the next stretch
  function alongRoute(gr, pos, p, xt) {
    let best = null;
    for (let i = pos.i; i < gr.route.length - 1 && gr.cum[i] - pos.at <= WARN + 400; i++) {
      const sn = segNear(p, gr.route[i], gr.route[i + 1]);
      if (sn.d <= xt && (!best || sn.d < best.xt)) best = { xt: sn.d, d: gr.cum[i] + (gr.cum[i + 1] - gr.cum[i]) * sn.t - pos.at };
    }
    return best && best.d > -30 ? best : null;
  }

  // ---------- what's ahead ----------
  function candidates(ll, reach) {
    const dLat = reach / 111320, dLng = reach / (111320 * Math.max(0.2, Math.cos(ll.lat * R)));
    const near = p => Math.abs(p.lat - ll.lat) <= dLat && Math.abs(p.lng - ll.lng) <= dLng;
    return lowBridges().filter(near).concat(weighs().filter(near));
  }
  function aheadNow(ll, heading) {
    const out = [], gr = route(), pos = gr && onRoute(gr, ll);
    candidates(ll, WARN + 800).forEach(p => {
      const xt = XT[p.kind];
      if (pos) {   // following a route: only what's on the route ahead
        const a = alongRoute(gr, pos, p, xt);
        if (a && a.d <= WARN) out.push({ p, d: Math.max(0, a.d), xt: a.xt });
        return;
      }
      if (heading == null) return;
      const d = dist(ll, p); if (d > WARN) return;
      const diff = angDiff(bearing(ll, p), heading);
      if (d > 60 && diff > CONE) return;
      const cross = d * Math.sin(diff * R), along = d * Math.cos(diff * R);
      if (along < 0 || cross > xt) return;
      out.push({ p, d, xt: cross });
    });
    return out.sort((a, b) => a.d - b.d);
  }

  // ---------- wording ----------
  function farSay(d) {
    const m = d / MI;
    if (U.metric()) { const k = d / 1000; return k >= 2.75 ? 'in 3 kilometres' : k >= 1.75 ? 'in 2 kilometres' : k >= 0.75 ? 'in 1 kilometre' : k >= 0.35 ? 'in 500 metres' : 'just ahead'; }
    if (m >= 1.75) return 'in 2 miles';
    if (m >= 1.25) return 'in a mile and a half';
    if (m >= 0.75) return 'in 1 mile';
    if (m >= 0.35) return 'in half a mile';
    return 'just ahead';
  }
  function farText(d) {
    const m = d / MI;
    if (U.metric()) { const k = d / 1000; return k >= 2.75 ? 'about 3 km ahead' : m < 0.2 ? 'just ahead' : `about ${k.toFixed(1)} km ahead`; }
    if (m >= 1.75) return 'about 2 miles ahead';
    if (m < 0.2) return 'just ahead';
    return `about ${m.toFixed(1)} mi ahead`;
  }
  function words(p, d) {
    if (p.kind === 'bridge') {
      const v = vehIn(), lower = p.inches < v;
      return { kind: 'bridge', title: 'Low bridge ahead', say: `Low bridge ${farSay(d)}, ${ftInSay(p.inches)}.`,
        text: `${ftInText(p.inches)} clearance, ${farText(d)}`, note: `${lower ? 'Lower than' : 'Close to'} your ${ftInText(v)}${p.name ? ' \u00b7 ' + p.name : ''}` };
    }
    return { kind: 'weigh', title: 'Weigh station ahead', say: `Weigh station ${farSay(d)}.`,
      text: `${p.name ? p.name + ', ' : ''}${farText(d)}`, note: 'Watch for the open or closed sign' };
  }

  // ---------- the alert: banner, chime, buzz, voice ----------
  let actx = null;
  function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { } }
  document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  function chime(kind) {
    try {
      unlockAudio(); if (!actx) return;
      (kind === 'bridge' ? [[988, 0], [740, 0.16], [988, 0.32]] : [[660, 0], [880, 0.18]]).forEach(([f, t]) => {
        const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.35, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.3);
        o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.35);
      });
    } catch { }
    try { navigator.vibrate && navigator.vibrate(kind === 'bridge' ? [250, 100, 250, 100, 250] : [200, 100, 200]); } catch { }
  }
  function say(text) {
    if (!s.voice) return;
    const sp = window.mapthis316 && window.mapthis316.speak;
    try {
      if (typeof sp === 'function') { sp(text); return; }
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) { const u = new SpeechSynthesisUtterance(text); u.rate = 1; window.speechSynthesis.speak(u); }
    } catch { }
  }
  const ICON = {
    bridge: '<svg viewBox="0 0 22 20" width="26" height="24" aria-hidden="true"><path d="M11 1.5 21 18.5H1Z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/><path d="M11 7v5.5" stroke="#000" stroke-width="2.2" stroke-linecap="round"/><circle cx="11" cy="15.4" r="1.3"/></svg>',
    weigh: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" fill="#fff" stroke="#000" stroke-width="1.6"/><text x="12" y="17" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui,sans-serif" fill="#000">W</text></svg>'
  };
  function showBanner(w) {
    if (!s.banner) {
      s.banner = document.createElement('div'); s.banner.id = 'headsBanner'; s.banner.setAttribute('role', 'alert');
      document.body.appendChild(s.banner);
      s.banner.addEventListener('click', () => { s.banner.hidden = true; });
      L.DomEvent.disableClickPropagation(s.banner);
    }
    s.banner.className = 'hu-' + w.kind;
    s.banner.innerHTML = `<span class="hu-i">${ICON[w.kind]}</span><span class="hu-t"><b>${esc(w.title)}</b><small>${esc(w.text)}</small>${w.note ? `<small class="hu-n">${esc(w.note)}</small>` : ''}</span>`;
    s.banner.hidden = false; clearTimeout(s.hideT); s.hideT = setTimeout(() => { if (s.banner) s.banner.hidden = true; }, 12000);
  }
  function hideBanner() { clearTimeout(s.hideT); if (s.banner) s.banner.hidden = true; }
  function fire(list) {
    // one fix can bring more than one: the lowest bridge first, then a weigh station
    const br = list.filter(x => x.p.kind === 'bridge').sort((a, b) => a.p.inches - b.p.inches)[0];
    const wg = list.find(x => x.p.kind === 'weigh');
    const lead = br || wg, other = br && wg;
    const w = words(lead.p, lead.d);
    s.last = { at: Date.now(), ids: list.map(x => x.p.id), say: w.say };
    if (replaying()) return;   // the Android app is catching up on fixes from while the screen was off: stay quiet
    showBanner(w); chime(w.kind);
    const line = other ? `${w.say} ${words(wg.p, wg.d).say}` : w.say;
    s.last.spoken = s.voice ? line : null;
    setTimeout(() => { if (!replaying()) say(line); }, 350);
  }

  // ---------- each GPS fix ----------
  function onFix(pos) {
    const c = pos && pos.coords; if (!c || c.latitude == null) return;
    if (c.accuracy != null && c.accuracy > 200) return;
    const ll = { lat: +c.latitude, lng: +c.longitude }, at = pos.timestamp || Date.now();
    s.fix = { ...ll, at };
    // re-arm anything you're now well away from
    s.alerted.forEach((p, id) => { if (p && p.lat != null && dist(ll, p) > REARM) s.alerted.delete(id); });
    if (!active()) return;
    if (!s.bridges) loadBridges().catch(() => { });
    weighRefresh(ll);
    // direction: the phone's heading when moving, or worked out from the last few fixes
    const prev = s.hist[s.hist.length - 1];
    if (prev && (at <= prev.at || dist(prev, ll) / ((at - prev.at) / 1000) > 70)) s.hist.length = 0;   // a jump or a clock step: start over
    s.hist.push({ ...ll, at }); while (s.hist.length > 12 || (s.hist.length && at - s.hist[0].at > 30000)) s.hist.shift();
    let heading = null;
    const spd = typeof c.speed === 'number' && !isNaN(c.speed) ? c.speed : null;
    if (typeof c.heading === 'number' && !isNaN(c.heading) && (spd == null || spd >= MIN_SPEED)) heading = c.heading;
    else {
      const old = s.hist.find(h => dist(h, ll) >= 25);
      if (old && at > old.at) { const v = dist(old, ll) / ((at - old.at) / 1000); if (v >= MIN_SPEED && (spd == null || spd >= MIN_SPEED)) heading = bearing(old, ll); }
    }
    if (spd != null && spd < MIN_SPEED) heading = null;
    s.heading = heading;
    const due = aheadNow(ll, heading).filter(x => !s.alerted.has(x.p.id));
    if (!due.length) return;
    due.forEach(x => s.alerted.set(x.p.id, { lat: x.p.lat, lng: x.p.lng }));
    fire(due);
  }

  // ---------- GPS (starts without a tap only when the phone already allows location) ----------
  function watchOn() {
    if (s.watch != null || !navigator.geolocation) return;
    try { s.watch = navigator.geolocation.watchPosition(onFix, e => { if (e && e.code === 1) watchOff(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); } catch { s.watch = null; }
  }
  function watchOff() { if (s.watch != null) { try { navigator.geolocation.clearWatch(s.watch); } catch { } } s.watch = null; }
  async function watchIfAllowed() {
    if (!active()) { watchOff(); return; }
    try { if (navigator.permissions && navigator.permissions.query && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') watchOn(); else if (app.whenLocationAllowed) app.whenLocationAllowed(watchIfAllowed); } catch { }
  }
  map.on('locationfound', e => onFix({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy, speed: e.speed, heading: e.heading }, timestamp: Date.now() }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { s.resume = s.watch != null; watchOff(); }
    else if (s.resume) { s.resume = false; if (active()) watchOn(); }
  });

  // ---------- for the Android app while the screen is off ----------
  // ahead(): the points it should watch, near the last fix, with the words to use. The app fires them itself, then tells
  // the page which ones it did (mapthis316:bgfired) so they don't alert twice.
  function bgAhead() {
    if (!active() || !s.fix) return [];
    const ll = s.fix, dLat = BG_RADIUS / 111320, dLng = BG_RADIUS / (111320 * Math.max(0.2, Math.cos(ll.lat * R)));
    const out = [];
    lowBridges().concat(weighs()).forEach(p => {
      if (Math.abs(p.lat - ll.lat) > dLat || Math.abs(p.lng - ll.lng) > dLng || s.alerted.has(p.id)) return;
      const d = dist(ll, p); if (d > BG_RADIUS) return;
      const w = words(p, WARN);
      out.push({ id: p.id, lat: p.lat, lng: p.lng, say: w.say, title: w.title, text: w.text, kind: p.kind, xt: XT[p.kind], _d: d });
    });
    out.sort((a, b) => a._d - b._d);
    return out.slice(0, BG_CAP).map(({ _d, ...x }) => x);
  }
  const bgSource = { id: 'headsup', name: 'Heads-up alerts', ahead: bgAhead, voice: () => s.voice, reach: WARN, cone: CONE, rearm: REARM };
  try { const a = window.mapthis316; (a.bgSources || (a.bgSources = [])).push(bgSource); } catch { }
  function findPoint(id) {
    if (/^bridge:/.test(id)) { const k = +id.slice(7); if (s.bridges && s.bridges[k] && s.bridges[k].id === id) return s.bridges[k]; return (s.bridges || []).find(b => b.id === id) || null; }
    return weighs().find(w => w.id === id) || null;
  }
  document.addEventListener('mapthis316:bgfired', e => {
    const ids = e && e.detail && e.detail.ids; if (!Array.isArray(ids)) return;
    ids.forEach(id => { if (typeof id !== 'string') return; const p = findPoint(id); s.alerted.set(id, p ? { lat: p.lat, lng: p.lng } : (s.fix ? { lat: s.fix.lat, lng: s.fix.lng } : null)); });
  });

  // ---------- switches in the layers menu ----------
  function sw(id, label, icon, onClick) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="aa" aria-hidden="true">${icon}</span><span class="hu-l">${label}</span>`;
    b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
    return b;
  }
  const onBtn = sw('headsUpBtn', 'Heads-up alerts', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2.5 22.5 20.5h-21Z" fill="#ffd600" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 8.5v6" stroke="#000" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.4"/></svg>', () => setOn(!s.on, true));
  const voiceBtn = sw('headsUpVoiceBtn', 'Speak heads-up alerts', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M4 9h4l5-4v14l-5-4H4Z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>', () => setVoice(!s.voice, true));
  onBtn.title = 'A banner, a chime and a spoken warning about 2 miles before a low bridge (lower than your truck) or a weigh station';
  function placeSwitches() {
    const menu = document.querySelector('.layers .lmenu'); if (!menu) return;
    const before = menu.querySelector('#legend');
    menu.insertBefore(onBtn, before); menu.insertBefore(voiceBtn, before);
  }
  function paint() {
    const ap = applies();
    onBtn.hidden = !ap; voiceBtn.hidden = !ap || !s.on;
    onBtn.setAttribute('aria-pressed', String(s.on)); voiceBtn.setAttribute('aria-pressed', String(s.voice));
  }
  function setOn(on, tell) {
    s.on = on; store.set(K.on, on ? '1' : '0'); paint();
    if (!on) hideBanner(); else loadBridges().catch(() => { });
    watchIfAllowed();
    if (tell) toast(on ? `Heads-up alerts on: low bridges under your ${ftInText(vehIn())} plus ${U.inches(3)}, and weigh stations, ${aheadWord()}` : 'Heads-up alerts off', 3600);
  }
  function setVoice(on, tell) {
    s.voice = on; store.set(K.voice, on ? '1' : '0'); paint();
    if (!on) { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch { } }
    if (tell) toast(on ? 'Heads-up alerts will be spoken' : 'Heads-up alerts: banner and chime only, no voice', 2600);
  }
  // follow map switches and Car / Truck
  let lastCtx = null;
  function follow() {
    const c = `${curMap()}|${app.mode}`; if (c === lastCtx) return; lastCtx = c;
    paint(); if (!applies()) hideBanner(); else if (s.on) loadBridges().catch(() => { });
    watchIfAllowed();
  }
  document.addEventListener('mapthis316:mode', () => setTimeout(follow, 0));
  document.addEventListener('mapthis316:map', () => setTimeout(follow, 0));
  setInterval(() => { if (!document.hidden) follow(); }, 15000);   // map and Car / Truck switches announce themselves; safety net only

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  #headsBanner { position:absolute; z-index:1004; left:50%; transform:translateX(-50%); top:calc(66px + env(safe-area-inset-top)); width:min(calc(100% - 110px), 360px); box-sizing:border-box;
    display:flex; align-items:center; gap:10px; padding:8px 12px; border-radius:14px; border:2px solid #000; box-shadow:0 3px 12px rgba(0,0,0,.5); cursor:pointer; text-align:left; }
  #headsBanner[hidden] { display:none; }
  #headsBanner.hu-bridge { background:#c62828; color:#fff; }
  #headsBanner.hu-weigh { background:#4a148c; color:#fff; }
  #headsBanner .hu-i { flex:none; display:flex; }
  #headsBanner .hu-t { min-width:0; }
  #headsBanner b { display:block; font:800 18px/1.2 system-ui, sans-serif; }
  #headsBanner small { display:block; font:700 14px/1.3 system-ui, sans-serif; margin-top:2px; }
  #headsBanner small.hu-n { font-weight:600; font-size:12.5px; opacity:.92; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  body.hivis #headsBanner { background:#ffea00; color:#000; border-width:3px; }
  body.hivis #headsBanner b { font-size:20px; }
  body.hivis:not(.dark) #headsBanner.hu-bridge { border-color:#d50000; box-shadow:0 0 0 2px #000, 0 3px 12px rgba(0,0,0,.5); }
  body.dark.hivis #headsBanner { background:#262626; color:#fff; border-color:#ffea00; box-shadow:0 0 0 2px #ffea00, 0 0 14px rgba(255,234,0,.6); }
  body.dark.hivis #headsBanner.hu-bridge { border-color:#ff5252; box-shadow:0 0 0 2px #ff5252, 0 0 14px rgba(255,82,82,.6); }
  body.dark:not(.hivis) #headsBanner { box-shadow:0 0 0 1px rgba(255,255,255,.35), 0 3px 12px rgba(0,0,0,.7); }
  `;
  document.head.appendChild(css);

  placeSwitches(); paint(); follow();
  if (active()) loadBridges().catch(() => { });
  app.headsUp = { state: s, onFix, setOn, setVoice, aheadNow, bgAhead, bgSource, weighBuild, weighKind, weighRefresh, weighs, lowBridges, loadBridges, vehIn, words, paint, follow };
})();
