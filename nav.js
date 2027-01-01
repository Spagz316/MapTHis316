// MapTHis316 add-on: turn-by-turn navigation (MJ, Dec 18). Start in the directions bar: the map follows you (the
// 3D drive view for Car and Truck), a banner shows the next turn and how far it is, the phone's own voice calls the
// turns, and a new route is found when you leave this one. Mute silences the voice and is remembered. Works for
// Car, Truck, Walk and Bike. Nothing goes to Google: routes come from the OpenStreetMap route services the map
// already uses, and the voice is the phone's own.
(() => {
  const app = window.mapthis316;
  const bar = document.getElementById('dirbar');
  if (!app || !app.map || !bar || !window.L) return;
  const { map } = app;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const MUTE_KEY = 'myMapNavMute';
  const FT = 3.28084, MI = 1609.344;
  const nv = { on: false, watch: null, route: null, cum: null, stepAt: [], said: new Set(), off: 0, rerouting: false, last: null, wake: null, used3d: false, arrived: false, seq: 0, over: false, overWas3d: false, autoZ: true, zWant: null, zSeen: 0, selfZoom: false,
    fixAt: 0, lost: false, wrong: 0, grow: 0, lastLeft: null, uturn: false, band: null, toNext: null, k: 0, viaOff: 0, rrT: null, gpsT: null, rrSaid: 0, prevFix: null };
  let muted = store.get(MUTE_KEY) === '1';
  // Friday batch: the add-ons that ride along with navigation (lanes.js, faster-route.js, dead-reckon.js) hear about it here
  const hook = (t, x) => { const hs = window.MT_NAV_HOOKS; if (hs) hs.forEach(f => { try { f(t, x, nv); } catch { } }); };

  // ---------- which way you're heading (Friday build) ----------
  // Every GPS fix the map already gets passes through here (no GPS of its own), so new directions can start the way
  // you're driving, like the big GPS apps, instead of offering a route that turns you around.
  const gps = { last: null, head: null, headAt: 0 };
  const brg = (a, b) => { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return ((Math.atan2(y, x) / r) + 360) % 360; };
  const angDiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  function noteFix(pos) {
    const c = pos && pos.coords; if (!c) return;
    const p = { ll: L.latLng(c.latitude, c.longitude), acc: c.accuracy || 0, t: pos.timestamp || Date.now() };
    const fast = typeof c.speed === 'number' && c.speed > 2.2 && (c.accuracy || 0) <= 40;
    if (fast && typeof c.heading === 'number' && !isNaN(c.heading)) { gps.head = c.heading; gps.headAt = p.t; }
    else if (gps.last && p.acc <= 30 && gps.last.acc <= 30) {   // no heading from the phone: from two good fixes a clear move apart
      const d = gps.last.ll.distanceTo(p.ll), dt = (p.t - gps.last.t) / 1000;
      if (d >= 15 && dt > 0 && dt < 20 && d / dt > 2.2) { gps.head = brg(gps.last.ll, p.ll); gps.headAt = p.t; }
      else if (d < 15) return;   // keep the older fix as the anchor until you've clearly moved
    }
    gps.last = p;
  }
  try {
    const g = navigator.geolocation, wp = g && g.watchPosition && g.watchPosition.bind(g), gc = g && g.getCurrentPosition && g.getCurrentPosition.bind(g);
    const wrap = f => typeof f === 'function' ? function (pos) { try { noteFix(pos); } catch { } return f.apply(this, arguments); } : f;
    if (wp) g.watchPosition = (ok, err, o) => wp(wrap(ok), err, o);
    if (gc) g.getCurrentPosition = (ok, err, o) => gc(wrap(ok), err, o);
  } catch { }
  // the heading to start a route with: only when it's fresh and from where the route starts
  function headingNow(from) {
    if (nv.on && nv.last && nv.last.head != null && Date.now() - nv.last.at < 15000) return nv.last.head;
    if (gps.head == null || Date.now() - gps.headAt > 20000) return null;
    if (from && gps.last && L.latLng(from).distanceTo(gps.last.ll) > 300) return null;
    return gps.head;
  }

  // ---------- how far, in words a driver hears ----------
  function fmtDist(m, spoken) {
    if (window.MT_UNITS && MT_UNITS.metric()) {   // Units in the three dots menu: metres and kilometres
      if (m < 950) { const r = Math.max(50, Math.round(m / 50) * 50); return spoken ? `${r} meters` : `${r} m`; }
      const k = m / 1000, r = k < 10 ? Math.round(k * 10) / 10 : Math.round(k);
      return spoken ? `${r} ${r === 1 ? 'kilometer' : 'kilometers'}` : `${r} km`;
    }
    if (m < 160) { const ft = Math.max(50, Math.round(m * FT / 50) * 50); return spoken ? `${ft} feet` : `${ft} ft`; }
    const mi = m / MI;
    if (mi < 0.95) { const q = Math.max(0.1, Math.round(mi * 10) / 10); return spoken ? (q === 0.5 ? 'half a mile' : q === 0.25 ? 'a quarter mile' : `${q} miles`) : `${q} mi`; }
    const r = mi < 10 ? Math.round(mi * 10) / 10 : Math.round(mi);
    return spoken ? `${r} ${r === 1 ? 'mile' : 'miles'}` : `${r} mi`;
  }
  const fmtMin = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  // ---------- the voice ----------
  // Friday build: a line that's being spoken finishes before the next starts (the newest waiting line wins), and a line
  // that waited too long, or is about a turn you've already passed, is dropped instead of read out late.
  const vq = { next: null, t: null };
  // road numbers read the way a driver hears them: "I 93 N" as "Interstate 93 North"
  const sayable = t => String(t).replace(/\bI[- ](\d+)/g, 'Interstate $1').replace(/\bUS[- ](\d+)/g, 'U.S. $1')
    .replace(/\b(\d+[A-Z]?) ([NSEW])\b/g, (m, n, d) => `${n} ${{ N: 'North', S: 'South', E: 'East', W: 'West' }[d]}`);
  const fresh = it => Date.now() - it.at < 7000 && (it.k == null || !nv.on || it.k >= nv.k);
  function sayNow(it) {
    const u = new SpeechSynthesisUtterance(sayable(it.text)); u.rate = 1;
    const want = store.get('myMapNavVoice'), v = want && speechSynthesis.getVoices().find(x => x.name === want);
    if (v) u.voice = v;
    u.onend = u.onerror = () => setTimeout(flush, 120);
    speechSynthesis.speak(u);
  }
  function flush() {
    clearTimeout(vq.t); vq.t = null;
    if (!vq.next) return;
    if (speechSynthesis.speaking || speechSynthesis.pending) { if (!fresh(vq.next)) { vq.next = null; return; } vq.t = setTimeout(flush, 400); return; }   // some phones never say when a line ends
    const it = vq.next; vq.next = null;
    if (!muted && fresh(it)) sayNow(it);
  }
  function speak(text, k) {
    if (muted || !text) return;
    try {
      if (typeof app.speak === 'function' && app.speak !== speak) { app.speak(sayable(text)); return; }
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        const it = { text, k, at: Date.now() };
        if (speechSynthesis.speaking || speechSynthesis.pending) { vq.next = it; if (!vq.t) vq.t = setTimeout(flush, 400); return; }
        vq.next = null; sayNow(it);
      }
    } catch { }
  }
  function hush() { vq.next = null; clearTimeout(vq.t); vq.t = null; try { speechSynthesis.cancel(); } catch { } }

  // ---------- the route as distances along it ----------
  const ll = a => L.latLng(a[0], a[1]);
  function prep(r) {
    const c = r.coords.map(ll), cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + c[i - 1].distanceTo(c[i]));
    // where each turn sits along the route: OSRM gives the turn's spot; otherwise add up the step lengths
    let acc = 0; const at = r.steps.map((st, i) => {
      let d = null;
      const loc = st.maneuver && st.maneuver.location;
      if (loc) d = along(c, cum, L.latLng(loc[1], loc[0]), 0).d;
      if (d == null) d = acc;
      acc += st.distance || 0;
      return d;
    });
    return { c, cum, at };
  }
  // nearest point on the route to p, looking from segment `from` on (keeps a looped road from jumping back)
  function along(c, cum, p, from) {
    let best = { dist: Infinity, d: 0, i: 0 };
    const cosL = Math.cos(p.lat * Math.PI / 180), M = 111320;
    for (let i = Math.max(0, from); i < c.length - 1; i++) {
      const ax = (c[i].lng - p.lng) * M * cosL, ay = (c[i].lat - p.lat) * M, bx = (c[i + 1].lng - p.lng) * M * cosL, by = (c[i + 1].lat - p.lat) * M;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      let t = L2 ? -(ax * dx + ay * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const x = ax + t * dx, y = ay + t * dy, dist = Math.hypot(x, y);
      if (dist < best.dist) best = { dist, d: cum[i] + t * (cum[i + 1] - cum[i]), i };
    }
    return best;
  }

  // ---------- the screen while navigating: a banner on top, a slim bar at the bottom ----------
  const css = document.createElement('style');
  css.textContent = `
  #navTop { position:absolute; z-index:1003; left:8px; right:8px; top:calc(8px + env(safe-area-inset-top)); display:none; gap:10px; align-items:center;
    background:#0b6e3d; color:#fff; border-radius:14px; padding:10px 12px; box-shadow:var(--shadow); }
  /* MJ (Dec 23): the menus' pale panel colour (menu-fit.js) covered the green, leaving white words on a near-white box by day.
     The turn banner keeps its own green in day, night and High Visibility; the blue trim stays. */
  body #navTop, body.dark #navTop, body.hivis #navTop, body.hivis.dark #navTop { --bg:#0b6e3d; background-color:#0b6e3d !important; color:#fff; }
  #navTop .na { width:44px; height:44px; flex:none; display:grid; place-items:center; }
  #navTop .nd { font-size:24px; font-weight:700; line-height:1.1; } #navTop .nt { font-size:16px; line-height:1.25; }
  #navTop .nthen { font-size:13px; opacity:.85; margin-top:2px; }
  /* Driving panel, Look B (MJ, Dec 19): navy like the menus, blue trim, one clean row, red End Navigation bar */
  #navBot { position:absolute; z-index:1003; left:8px; right:8px; bottom:calc(8px + env(safe-area-inset-bottom)); display:none; flex-direction:column; gap:8px;
    background:#0c1f3a !important; --bg:#0c1f3a; color:#fff; border-radius:18px 18px 12px 12px; padding:6px 12px 10px; box-shadow:0 4px 18px rgba(0,0,0,.35); touch-action:none; }
  body #navBot, body.dark #navBot { --bg:#0c1f3a; background-color:#0c1f3a !important; }
  #navBot .nb-grip { display:flex; flex-direction:column; align-items:center; gap:2px; cursor:pointer; }
  #navBot .nb-grip i { display:block; width:38px; height:4px; border-radius:2px; background:#8ab4f8; opacity:.85; }
  #navBot .nb-grip span { font-size:11px; font-weight:700; color:#8ab4f8; letter-spacing:.02em; }
  #navBot .nb-grip span:empty { display:none; }
  #navBot .nb-row { display:flex; align-items:center; gap:10px; }
  #navBot .ne { flex:1; min-width:0; display:flex; align-items:center; gap:14px; cursor:pointer; }
  #navBot .nb-flag { width:14px; height:14px; vertical-align:-2px; margin-right:4px; }
  #navBot .nb-arr small { display:block; font-size:12px; font-weight:700; color:#c8d6ea; text-transform:none; }
  #navBot .nb-arr b { display:block; font-size:26px; font-weight:800; line-height:1.05; color:#fff; white-space:nowrap; }
  #navBot .nb-left b { display:block; font-size:17px; font-weight:800; color:#fff; white-space:nowrap; }
  #navBot .nb-left span { display:block; font-size:14px; font-weight:700; color:#8ab4f8; white-space:nowrap; }
  #navBot .nb-ic { flex:none; width:46px; height:46px; border-radius:50%; border:0; padding:0; display:grid; place-items:center; background:#1a73e8; color:#fff; }
  #navBot .nb-ic svg { width:24px; height:24px; }
  #navBot #navMute[aria-pressed="true"] { background:#5f6368; }
  #navBot #navEnd { width:100%; border:0; border-radius:10px; padding:11px; background:#d32f2f; color:#fff; font-size:16px; font-weight:800; letter-spacing:.01em; }
  body.hivis #navBot { outline-width:3px; } body.hivis #navBot .nb-arr b { font-size:28px; } body.hivis #navBot .nb-left span { color:#aecbfa; }
  #navBot #navOver { display:none !important; }
  @media (max-width: 380px) { #navBot .nb-arr b { font-size:22px; } #navBot .ne { gap:10px; } #navBot .nb-ic { width:42px; height:42px; } }
  body.navigating #navTop, body.navigating #navBot { display:flex; }
  body.navigating:not(.ds-navopen) #dirbar, body.navigating .dock, body.navigating #searchForm, body.navigating #results, body.navigating #mapPill { display:none !important; }
  #dirbar .ds-go { border:0; background:#0b6e3d; color:#fff; border-radius:16px; padding:5px 14px; font-weight:700; }
  #dirbar .ds-go[hidden] { display:none; }
  /* Friday build: GPS lost (tunnels): the line under the turn says so, in yellow, and the arrow dims until a fix comes back */
  #navTop.nav-lost .nthen { color:#ffe082; opacity:1; font-weight:700; } #navTop.nav-lost .na { opacity:.55; }
  #navTop.nav-wrong .nthen { color:#ffe082; opacity:1; font-weight:700; }
  #navTop.nav-delay .nthen { display:inline-block; background:#d32f2f; color:#fff; opacity:1; font-weight:700; border-radius:8px; padding:1px 8px; margin-top:4px; }`;
  document.head.appendChild(css);
  const top = document.createElement('div'); top.id = 'navTop'; top.setAttribute('role', 'status'); top.setAttribute('aria-live', 'polite');
  top.innerHTML = '<div class="na" aria-hidden="true"></div><div><div class="nd"></div><div class="nt"></div><div class="nthen"></div></div>';
  const bot = document.createElement('div'); bot.id = 'navBot';
  const IC_VOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  const IC_MUTED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  const IC_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>';
  bot.innerHTML = '<div class="nb-grip" aria-hidden="true"><i></i><span></span></div>'
    + '<div class="nb-row"><div class="ne"><div class="nb-arr"><small><svg class="nb-flag" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5v13" stroke="#c8d6ea" stroke-width="1.6" stroke-linecap="round"/><rect x="3.8" y="2" width="10" height="7" rx=".6" fill="#fff"/><path fill="#0c1f3a" d="M3.8 2h2.5v1.75H3.8zM8.8 2h2.5v1.75H8.8zM6.3 3.75h2.5V5.5H6.3zM11.3 3.75h2.5V5.5h-2.5zM3.8 5.5h2.5v1.75H3.8zM8.8 5.5h2.5v1.75H8.8zM6.3 7.25h2.5V9H6.3zM11.3 7.25h2.5V9h-2.5z"/></svg>Arrive</small><b></b></div><div class="nb-left"><b></b><span></span></div></div>'
    + '<button type="button" id="navMute" class="nb-ic"></button><button type="button" id="navVoice" class="nb-ic" aria-label="Pick the voice" title="Voice">' + IC_MIC + '</button></div>'
    + '<button type="button" id="navEnd">End Navigation</button>'
    + '<button type="button" id="navOver" hidden aria-label="Route menu">Route</button>';
  document.body.appendChild(top); document.body.appendChild(bot);
  [top, bot].forEach(el => { L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el); });
  function paintMute() { const b = bot.querySelector('#navMute'); b.innerHTML = muted ? IC_MUTED : IC_VOL; b.title = muted ? 'Unmute' : 'Mute'; b.setAttribute('aria-pressed', String(muted)); b.setAttribute('aria-label', muted ? 'Turn the voice back on' : 'Mute the voice'); }
  bot.querySelector('#navMute').onclick = () => { muted = !muted; store.set(MUTE_KEY, muted ? '1' : '0'); paintMute(); if (muted) hush(); else speak('Voice on'); };
  // MJ (Dec 23): leaving navigation took three taps (the Route menu's X, End Navigation, then the directions' X).
  // End Navigation now does all three: it closes the Route menu, ends navigation and closes the directions.
  bot.querySelector('#navEnd').onclick = () => {
    try { app.routeMenu && app.routeMenu.hide(); } catch { }
    stop(true);
    const dc = document.getElementById('dirClose'); if (dc && document.body.classList.contains('directions')) dc.click();
  };
  bot.querySelector('#navOver').onclick = () => nv.over ? resume() : app.routeMenu ? app.routeMenu.toggle() : overview();
  // MJ (Dec 19): the arrival panel is the one place for the route. Tap it or swipe it up and it opens into the route
  // sheet with the full turn list; during Route Overview a tap goes back to following you. The Route button is gone.
  const ne = bot.querySelector('.ne');
  ne.setAttribute('role', 'button'); ne.tabIndex = 0;
  const openRoute = () => { if (nv.over) { resume(); return; } const rm = app.routeMenu; if (!rm) { overview(); return; } if (rm.open) rm.hide(); else if (rm.openTurns) rm.openTurns(); else rm.toggle(); };
  let ny = null;
  bot.addEventListener('pointerdown', e => { if (!e.target.closest('button')) ny = e.clientY; });
  addEventListener('pointerup', e => { if (ny == null) return; const dy = e.clientY - ny; ny = null; // Jan 1: held sideways, a tap on the grip opens the drop menu instead (landscape.js), unless it says Tap to Resume
    const lsGrip = !nv.over && e.target.closest('.nb-grip') && matchMedia('(orientation: landscape) and (max-height: 500px)').matches;
    if (dy < -25 || (Math.abs(dy) < 8 && !lsGrip && e.target.closest('.ne, .nb-grip'))) openRoute(); });
  ne.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRoute(); } });

  // ---------- zoom: in close by itself when you start, wider as you speed up (MJ, Dec 19) ----------
  const posNow = () => (nv.last && nv.last.p) || (app.dir && app.dir.from) || null;
  // Friday build (MJ's plan): the distance to the next turn decides the zoom, not only the speed. A turn coming up within
  // about 20 seconds (at least 1,000 ft) brings the map in close at any speed, so the turn is in view; between turns the
  // speed sets it. The speed steps have a gap between going up and coming down, so it doesn't bounce near 25 or 54 mph.
  // Never closer than 17, so it's the driving view, not street level.
  function band(v) {
    if (v == null) return nv.band == null ? null : nv.band;
    let b = nv.band == null ? (v > 24.1 ? 2 : v > 11.2 ? 1 : 0) : nv.band;
    if (b === 0 && v > 12.5) b = 1;            // up past about 28 mph
    if (b === 1 && v < 9.4) b = 0;             // down below about 21 mph
    if (b === 1 && v > 25.5) b = 2;            // up past about 57 mph
    if (b === 2 && v < 21.5) b = 1;            // down below about 48 mph
    return b;
  }
  function zoomFor(speedMs, toNext) {
    if (slow()) return 17;
    const b = band(speedMs);
    let z = b == null ? 16 : [17, 16, 15][b];
    if (toNext != null) {
      const near = Math.max(300, Math.min(700, (speedMs || 0) * 20));
      if (toNext <= near) z = Math.max(z, toNext < 450 || (speedMs || 0) < 18 ? 17 : 16);   // the turn coming up, in view
      else if (toNext < 1500 && z < 16) z = 16;                                             // a turn within a mile at highway speed
    }
    return z;
  }
  function zoomTo(ll, z) {
    if (!ll) return;
    nv.selfZoom = true;
    // MapLibre stage 4: in the 3D drive view the drive camera (view-tools.js) zooms, in the same smooth move as it follows you
    const go = () => { if (!(app.view && app.view.camZoom && app.view.camZoom(z))) map.setView(ll, z, { animate: true }); };
    try { if (app.followMe) app.followMe.self(go); else go(); } finally { setTimeout(() => { nv.selfZoom = false; }, 700); }
  }
  // a pinch or zoom button by you stops the automatic zoom until Resume or the next Start
  let userAt = 0;   // only a zoom right after your own touch, wheel or zoom button counts as yours
  ['pointerdown', 'wheel', 'touchstart'].forEach(ev => document.addEventListener(ev, e => { if (e.target.closest && e.target.closest('.leaflet-container, .leaflet-control-zoom, #zoomBtns, .zoom-btns')) userAt = Date.now(); }, { capture: true, passive: true }));
  map.on('zoomstart', () => { if (nv.on && !nv.selfZoom && !nv.over && Date.now() - userAt < 1500 && !(app.view && app.view.camBusy)) nv.autoZ = false; });   // stage 4: the drive camera's own zoom isn't yours
  function autoZoom(ll, speedMs, toNext) {
    nv.band = band(speedMs);
    if (nv.over || needSnap() || (app.followMe && app.followMe.touching)) return;   // you've moved the map: leave it until it goes back
    const want = zoomFor(speedMs, toNext);
    if (want === map.getZoom()) { nv.zWant = null; return; }
    if (want !== nv.zWant) { nv.zWant = want; nv.zSeen = 0; }
    // in for a turn right away; out only after two fixes in a row agree, so it doesn't bounce
    if (++nv.zSeen >= (want > map.getZoom() && toNext != null ? 1 : 2)) { nv.zWant = null; zoomTo(ll, want); }
  }

  // ---------- Route Overview: the rest of the trip at a glance, then Resume to drive on ----------
  function overview() {
    if (!nv.on || !nv.c) return;
    nv.over = true; nv.overWas3d = !!(app.view && app.view.mode && app.view.mode() === '3d');
    if (nv.overWas3d) { try { app.view.setMode('2d'); } catch { } }
    const rest = nv.c.slice(Math.max(0, nv.seg));
    const pts = rest.length > 1 ? rest : nv.c;
    const tb = top.getBoundingClientRect(), bb = bot.getBoundingClientRect();
    nv.selfZoom = true;
    try { map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [24, Math.round(tb.bottom) + 16], paddingBottomRight: [24, Math.round(innerHeight - bb.top) + 16], maxZoom: 16 }); }
    finally { setTimeout(() => { nv.selfZoom = false; }, 700); }
    paintOver();
  }
  function resume() {
    nv.over = false; nv.autoZ = true;
    if (nv.overWas3d) { try { app.view.setMode('3d', true); } catch { } }
    nv.overWas3d = false;
    if (app.followMe && !app.followMe.following) app.followMe.follow();
    zoomTo(posNow(), zoomFor(nv.last && nv.last.speed, nv.toNext));
    paintOver();
  }
  function paintOver() {
    const g = bot.querySelector('.nb-grip span'); if (g) g.textContent = nv.over ? 'Tap to Resume' : '';
    bot.querySelector('.ne').setAttribute('aria-label', nv.over ? 'Resume: back to following you' : 'Open the route and the full turn list');
    const b = bot.querySelector('#navOver');
    b.textContent = nv.over ? 'Resume' : 'Route';
    b.setAttribute('aria-pressed', String(nv.over));
    b.setAttribute('aria-label', nv.over ? 'Resume: back to following you' : 'Route menu: overview, description, weather and more');
    b.title = nv.over ? 'Back to following you' : 'Route menu';
  }
  // ---------- snap back while driving (MJ, Dec 19) ----------
  // Like other map apps: if you move or zoom the map during turn-by-turn, it goes back to following you,
  // at the automatic zoom, after 10 seconds with no touch, counted from when
  // the last finger lifts (MJ, Dec 25; was 15). Closing a menu while driving snaps back at once.
  // Route Overview stays put until you tap Resume. Timers only, no extra GPS.
  const SNAP_MS = 10000; let snapT = null;
  const menuOpen = () => document.body.classList.contains('ds-navopen') || !!document.querySelector('dialog[open]');
  const needSnap = () => nv.on && !nv.over && (!nv.autoZ || (app.followMe && app.followMe.on && !app.followMe.following));
  function armSnap(ms) {
    clearTimeout(snapT);
    if (!nv.on) return;
    snapT = setTimeout(() => {
      snapT = null;
      if (!needSnap()) return;
      if (menuOpen() || (app.followMe && app.followMe.touching)) { armSnap(); return; }
      const left = SNAP_MS - (Date.now() - userAt); if (left > 100) { armSnap(left); return; }
      resume();
    }, ms || SNAP_MS);
  }
  document.addEventListener('pointerdown', e => { if (nv.on && e.target.closest && e.target.closest('.leaflet-container, .leaflet-control-zoom, #zoomBtns, .zoom-btns')) { armSnap(); lift = true; } }, { capture: true, passive: true });
  let lift = false;   // the 10 seconds start again when the finger lifts
  ['pointerup', 'pointercancel'].forEach(ev => addEventListener(ev, () => { if (!lift) return; lift = false; if (nv.on) { userAt = Date.now(); armSnap(); } }, { capture: true, passive: true }));
  map.on('moveend', () => { if (nv.on && !nv.selfZoom && Date.now() - userAt < 1500) armSnap(SNAP_MS - (Date.now() - userAt)); });
  function menuClosed() { if (needSnap() && !menuOpen()) { clearTimeout(snapT); snapT = null; resume(); } }
  document.addEventListener('close', e => { if (e.target && e.target.localName === 'dialog') setTimeout(menuClosed, 50); }, true);
  // the route sheet closing while driving (it is the directions panel, shown above the arrival panel)
  { let was = false; new MutationObserver(() => { const o = document.body.classList.contains('ds-navopen'); if (was && !o) setTimeout(menuClosed, 50); was = o; }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
  // pick which of the phone's own voices calls the turns
  bot.querySelector('#navVoice').onclick = async () => {
    // in the Android app the WebView lists no voices, so the app lists the phone's own (offline) ones and keeps the pick
    const nat = typeof app.voices === 'function' && typeof app.setVoice === 'function';
    let vs, cur;
    if (nat) { const r = await app.voices(); vs = r.list.map(v => ({ name: v.name, lang: v.lang || '' })); cur = r.chosen || store.get('myMapNavVoice') || ''; }
    else { vs = (window.speechSynthesis ? speechSynthesis.getVoices() : []).map(v => ({ name: v.name, lang: v.lang || '' })); cur = store.get('myMapNavVoice') || ''; }
    vs = vs.filter(v => v.name).sort((a, b) => (b.lang.startsWith('en') - a.lang.startsWith('en')) || a.name.localeCompare(b.name));
    if (!app.openDialog) return;
    if (!vs.length) toast(nat ? 'The phone\u2019s speech engine has no offline voices to pick from. You can add voices in the phone\u2019s Text-to-Speech settings.' : 'This phone has no other voices to pick from', 3600);
    const use = async name => { if (nat) await app.setVoice(name); store.set('myMapNavVoice', name); };
    const ko = keepOn(), web = !nat;
    const r = await app.openDialog(`<h2>Voice</h2><p>The phone's own voices. The one you pick calls the turns.</p>
      ${vs.length ? `<select id="fVoice"><option value="">Phone's Default</option>${vs.map(v => `<option value="${esc(v.name)}" ${v.name === cur ? 'selected' : ''}>${esc(v.name)}${v.lang ? ` (${esc(v.lang)})` : ''}</option>`).join('')}</select>` : ''}
      <label class="pgrow nv-keep"><input type="checkbox" id="fKeepOn"${ko ? ' checked' : ''}> <span>Keep Screen On</span></label>
      <p class="hint nv-keep-x">The screen stays on while a route runs, so the turn calls keep coming.${web ? ' On the website, turn calls stop while the screen is off or another app is open: the browser pauses the map. They start again when you come back.' : ''}</p>
      <div class="row"><button type="button" id="fVoiceTry">Try It</button><button value="cancel">Cancel</button><button value="ok" class="go">Use This Voice</button></div>`, () => {
      const kb = document.getElementById('fKeepOn'); if (kb) kb.onchange = () => { store.set('myMapNavWake', kb.checked ? '1' : '0'); if (!kb.checked) { try { nv.wake && nv.wake.release(); } catch { } nv.wake = null; } else if (nv.on && navigator.wakeLock && !nv.wake) { try { navigator.wakeLock.request('screen').then(w => { nv.wake = w; }).catch(() => { }); } catch { } } };
      document.getElementById('fVoiceTry').onclick = async () => { const sel = (document.getElementById('fVoice') || {}).value || ''; await use(sel); const m = muted; muted = false; speak('In half a mile, turn left'); muted = m; };
    });
    if (r === 'ok' && vs.length) { const sel = (document.getElementById('fVoice') || {}).value || ''; await use(sel); toast(sel ? 'Voice set' : 'Using the phone\u2019s default voice', 2000); }
    else if (vs.length) await use(cur);   // Try It may have switched it; put back the one you had
  };
  paintMute();

  // Start button up in the directions bar, beside Save and Share
  const go = document.createElement('button'); go.type = 'button'; go.id = 'navStart'; go.className = 'ds-go'; go.textContent = 'Start'; go.hidden = true;
  go.setAttribute('aria-label', 'Start turn-by-turn navigation');
  go.onclick = () => start();
  const dh = bar.querySelector('.dh'); dh.insertBefore(go, dh.querySelector('#dsSave') || dh.querySelector('#dirClose'));
  new MutationObserver(() => { const has = !!bar.querySelector('#routes [data-r]') && app.mode !== 'transit'; if (go.hidden === has) go.hidden = !has; })
    .observe(bar, { subtree: true, childList: true });

  // ---------- turn arrows ----------
  function arrow(st) {
    const m = (st && st.maneuver) || {}, mod = (m.modifier || '').toLowerCase(), t = (st && st.text || '').toLowerCase();
    const k = m.type === 'arrive' || (st && st.arrive) ? 'arrive' : /uturn/.test(mod) || /u-turn/.test(t) ? 'uturn'
      : /sharp left|slight left|left/.test(mod) || /\bleft\b/.test(t) ? 'left' : /sharp right|slight right|right/.test(mod) || /\bright\b/.test(t) ? 'right'
      : m.type === 'roundabout' || m.type === 'rotary' || /roundabout/.test(t) ? 'round' : 'straight';
    const P = { straight: 'M12 21V5M6 11l6-6 6 6', left: 'M17 21v-8a4 4 0 0 0-4-4H5m5-5L5 9l5 5', right: 'M7 21v-8a4 4 0 0 1 4-4h8m-5-5 5 5-5 5',
      uturn: 'M7 21V9a5 5 0 0 1 10 0v6m-4-3 4 4 4-4', round: 'M12 21v-6m0-6a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 0V3m-3 3 3-3 3 3', arrive: 'M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z' };
    return `<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${'<path d="' + P[k] + '"/>'}</svg>`;
  }
  // Build 135: a turn at a traffic light is called "At the light, turn left" (route-look.js marks those turns; Stop Lights switch)
  const text = st => {
    let t; try { t = app.stepText(st); } catch { t = (st && st.text) || 'Continue'; }
    try { if (st && st._light && window.MT_ROUTE_LOOK && MT_ROUTE_LOOK.lightsOn() && /^(turn|make a) /i.test(t)) t = 'At the light, ' + t[0].toLowerCase() + t.slice(1); } catch { }
    return t;
  };

  // ---------- following the route ----------
  const slow = () => app.mode === 'foot' || app.mode === 'bike';
  function load() {
    const d = app.dir; const r = d && d.routes && d.routes[d.pick]; if (!r) return false;
    nv.route = r; const p = prep(r); nv.c = p.c; nv.cum = p.cum; nv.stepAt = p.at; nv.seg = 0; nv.said = new Set(); nv.off = 0;
    nv.wrong = 0; nv.grow = 0; nv.lastLeft = null; nv.uturn = false; nv.k = 0; nv.toNext = null; nv.viaOff = 0; nv.wpSaid = new Set(); nv.hOff = 0; nv.offGrow = 0; nv.offD = null;
    return true;
  }
  // ---------- the map turns with the route line, not the phone (Friday build) ----------
  // While on a route, the 3D view's direction comes from the route itself at any speed: parked at the start it already
  // faces the way to go, and it starts turning as you reach a turn (it looks a few car lengths ahead along the line).
  function pointAt(d) {
    const c = nv.c, cum = nv.cum; if (!c || c.length < 2) return null;
    d = Math.max(0, Math.min(cum[cum.length - 1], d));
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const seg = cum[i] - cum[i - 1] || 1, t = Math.max(0, Math.min(1, (d - cum[i - 1]) / seg));
    return L.latLng(c[i - 1].lat + (c[i].lat - c[i - 1].lat) * t, c[i - 1].lng + (c[i].lng - c[i - 1].lng) * t);
  }
  function routeHead(d, speedMs) {
    const total = nv.cum[nv.cum.length - 1] || 0, look = Math.max(15, Math.min(45, (speedMs || 0) * 1.6));
    let a = pointAt(Math.max(0, d - 3)), b = pointAt(Math.min(total, d + look));
    if (a && b && a.distanceTo(b) < 2) { a = pointAt(Math.max(0, d - look)); b = pointAt(d); }
    return a && b && a.distanceTo(b) >= 2 ? brg(a, b) : null;
  }
  const setHead = h => { try { if (app.view && app.view.setRouteHead) app.view.setRouteHead(h); } catch { } };
  // ---------- "Searching for GPS" when the signal drops (tunnels, garages) ----------
  function paintLost() {
    const t = top.querySelector('.nthen');
    top.classList.toggle('nav-lost', nv.lost);
    if (nv.lost) t.textContent = 'Searching for GPS\u2026';
  }
  function gpsCheck() {
    if (!nv.on) return;
    // a parked phone may get few fixes, so only a gap while moving (or a long one) counts as a lost signal
    const gap = Date.now() - (nv.fixAt || nv.startAt), v = nv.last && nv.last.speed;
    const lost = !nv.arrived && (nv.timedOut || gap > (v != null && v < 1 ? 30000 : 7000));
    if (lost !== nv.lost) { nv.lost = lost; if (!lost && nv.lastK != null) render(nv.lastD || 0); paintLost(); }
  }
  function start() {
    if (!load()) { toast('Pick a route first'); return; }
    nv.on = true; nv.arrived = false; nv.seq++; nv.over = false; nv.overWas3d = false; nv.autoZ = true; nv.zWant = null; nv.band = null;
    nv.fixAt = 0; nv.startAt = Date.now(); nv.lost = false; nv.last = null; nv.prevFix = null; nv.lastK = null; nv.wpDone = 0; nv.wpBase = 0;
    document.body.classList.add('navigating'); paintOver();
    if (!slow() && app.view && app.view.mode && app.view.mode() !== '3d') { try { app.view.setMode('3d', true); nv.used3d = true; } catch { } }
    if (app.followMe && !app.followMe.following) app.followMe.follow();
    try { if (navigator.wakeLock && keepOn()) navigator.wakeLock.request('screen').then(w => { nv.wake = w; }).catch(() => { }); } catch { }
    nv.timedOut = false;
    try { nv.watch = navigator.geolocation.watchPosition(onPos, e => { if (e && e.code === 3 && nv.on) { nv.timedOut = true; gpsCheck(); } }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); } catch { }
    clearInterval(nv.gpsT); nv.gpsT = setInterval(gpsCheck, 2000);   // only while navigating
    // face the route from where you are, even before the first fix
    const from = posNow(), hit0 = from ? along(nv.c, nv.cum, L.latLng(from), 0) : { d: 0 };
    setHead(routeHead(hit0.dist < 80 ? hit0.d : 0, 0));
    render(hit0.dist < 80 ? hit0.d : 0);
    setTimeout(() => { if (nv.on && !nv.over) zoomTo(posNow() || (nv.c && nv.c[0]), zoomFor(null, nv.toNext)); }, 350);   // zoom in on where you are once the drive view has settled
    hook('start');
    const first = nv.route.steps[0];
    speak(first ? `Starting route to ${app.dir.name}. ${text(first)}` : `Starting route to ${app.dir.name}`);
  }
  function stop(say) {
    if (!nv.on) return;
    nv.on = false; nv.seq++; nv.over = false; nv.overWas3d = false; clearTimeout(snapT); snapT = null;
    clearInterval(nv.gpsT); nv.gpsT = null; clearTimeout(nv.rrT); nv.rrT = null; nv.rerouting = false; nv.lost = false; top.classList.remove('nav-lost', 'nav-wrong');
    document.body.classList.remove('navigating'); paintOver();
    if (nv.watch != null) { try { navigator.geolocation.clearWatch(nv.watch); } catch { } } nv.watch = null;
    setHead(null);
    if (nv.used3d && app.view) { try { app.view.setMode('2d'); } catch { } } nv.used3d = false;
    try { nv.wake && nv.wake.release(); } catch { } nv.wake = null;
    hush(); hook('stop');
    if (say) toast('Navigation ended', 1800);
  }
  function render(cur) {
    const r = nv.route, steps = r.steps, total = nv.cum[nv.cum.length - 1];
    let k = nv.stepAt.findIndex((d, i) => i > 0 && d > cur + 8); if (k < 0) k = steps.length - 1;
    const st = steps[k], toNext = Math.max(0, nv.stepAt[k] - cur), left = Math.max(0, total - cur);
    nv.k = k; nv.toNext = toNext; nv.lastK = k; nv.lastD = cur;
    top.classList.remove('nav-wrong');
    // only what changed is written (MJ, Dec 23: the panels over the map blinked; fewer redraws while the map moves)
    const na = top.querySelector('.na'), svg = arrow(st); if (na.dataset.svg !== svg) { na.dataset.svg = svg; na.innerHTML = svg; }
    const setT = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    setT(top.querySelector('.nd'), fmtDist(toNext));
    setT(top.querySelector('.nt'), text(st));
    // a delay coming up (511 crash, closure, roadwork...) in red in place of the "Then" line (Friday build)
    let dly = null; try { dly = window.MT_ROUTE_DELAYS ? (window.MT_ROUTE_DELAYS(r).events || []).find(e => e.d > cur && e.d - cur < 3000) : null; } catch { }
    top.classList.toggle('nav-delay', !!dly && !nv.lost);
    const nx = steps[k + 1]; setT(top.querySelector('.nthen'), nv.lost ? 'Searching for GPS\u2026' : dly ? `\u26a0 ${dly.kind} ahead, ${fmtDist(dly.d - cur)}` : nx ? 'Then ' + text(nx).replace(/^./, c => c.toLowerCase()) : '');
    const secLeft = r.time * (left / (total || 1));
    const tc = t => t.replace(/\b(min|h|mi|ft|km)\b/g, u => u === 'h' ? 'Hr' : u[0].toUpperCase() + u.slice(1));
    setT(bot.querySelector('.nb-arr b'), clock(Date.now() + secLeft * 1000));
    setT(bot.querySelector('.nb-left b'), tc(fmtMin(secLeft)));
    setT(bot.querySelector('.nb-left span'), tc(fmtDist(left)));
    hook('step', { k, st, toNext, left, route: r });
    return { k, st, toNext, left };
  }
  function callouts(k, st, toNext, speedMs) {
    const marks = slow() ? [250, 40] : [3200, 800, Math.max(120, (speedMs || 15) * 8)];
    marks.forEach((m, j) => {
      const key = k + ':' + j;
      if (nv.said.has(key) || toNext > m) return;
      // say each call once; a farther call is skipped when you're already past it
      if (j < marks.length - 1 && toNext < marks[j + 1]) { nv.said.add(key); return; }
      nv.said.add(key);
      const t = text(st);
      // Lane Guidance (Friday batch): the closer calls add the lanes to use, unless the lane words are muted (lanes.js)
      let lw = ''; try { lw = j > 0 && window.MT_LANES ? MT_LANES.words(st) : ''; } catch { }
      speak((j === marks.length - 1 ? t : `In ${fmtDist(toNext, true)}, ${t.replace(/^./, c => c.toLowerCase())}`) + (lw ? `, ${lw}` : ''), k);
    });
  }
  // the way you're actually moving: the phone's heading when it's moving at a decent clip, or from your last good fix
  function travelHead(c, p, speedMs) {
    if (speedMs != null && speedMs > 2.2 && typeof c.heading === 'number' && !isNaN(c.heading) && (c.accuracy || 0) <= 40) return c.heading;
    const q = nv.prevFix; if (!q || (c.accuracy || 0) > 30) return null;
    const d = q.p.distanceTo(p); return d >= 12 ? brg(q.p, p) : null;
  }
  // how far the way you're moving is from the route line right where you are (the nearer of the two pieces at a corner)
  function segDiff(hit, h) {
    const c = nv.c, i = hit.i; if (!c || i == null || i >= c.length - 1) return null;
    let best = null;
    const tryS = j => { if (j < 0 || j >= c.length - 1 || c[j].distanceTo(c[j + 1]) < 1) return; const d = angDiff(h, brg(c[j], c[j + 1])); if (best == null || d < best) best = d; };
    // past the corner of a turn you didn't take (beyond the end of this piece and before the start of the next): the
    // route goes the next piece's way, so only that one counts
    if (nv.cum[i + 1] - hit.d < 0.5 && i + 2 < c.length && nv.last) {
      const p = nv.last.p, kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110540;
      const t = (a, b) => { const ax = (p.lng - a.lng) * kx, ay = (p.lat - a.lat) * ky, dx = (b.lng - a.lng) * kx, dy = (b.lat - a.lat) * ky, l2 = dx * dx + dy * dy; return l2 ? (ax * dx + ay * dy) / l2 : 0; };
      if (t(c[i], c[i + 1]) > 1 && t(c[i + 1], c[i + 2]) <= 0) { tryS(i + 1); return best; }
    }
    tryS(i);
    if (nv.cum[i + 1] - hit.d < 4) tryS(i + 1);
    if (hit.d - nv.cum[i] < 4) tryS(i - 1);
    return best;
  }
  function onPos(pos) {
    if (!nv.on || nv.arrived) return;
    const c = pos.coords; if (!c) return;
    nv.fixAt = Date.now(); nv.timedOut = false; if (nv.lost) { nv.lost = false; paintLost(); }
    const acc = c.accuracy || 0;
    const p = L.latLng(c.latitude, c.longitude), at = pos.timestamp || Date.now();
    // a tiny speed from a poor fix is a parked phone, not a crawl
    let speedMs = typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null;
    if (speedMs != null && speedMs < 2.3 && acc > 15) speedMs = 0;
    const head = travelHead(c, p, speedMs);
    if (!nv.prevFix || nv.prevFix.p.distanceTo(p) >= 12) nv.prevFix = { p, at };
    nv.last = { p, at, speed: speedMs, head: head != null ? head : nv.last && nv.last.head, acc };
    const hit = along(nv.c, nv.cum, p, Math.max(0, nv.seg - 3));
    // Build I-1 (MJ, Dec 24): at a place with several entrances you've arrived once you're beside the place itself, by
    // whichever way in, not only at the end of the line (no stops left, and near the end of the trip)
    { const dd = app.dir; if (dd && dd.to && !(dd.vias || []).length && map.distance(p, dd.to) <= (slow() ? 25 : 45) + Math.min(20, acc) && nv.cum[nv.cum.length - 1] - hit.d < 600 && (slow() || (speedMs != null && speedMs < 7) || nv.cum[nv.cum.length - 1] - hit.d < 150)) { render(hit.d); arrive(); return; } }   // review fix: not while driving past at speed
    const tol = slow() ? 30 : 45;
    // Build 143 (MJ's drive, Dec 25: a wrong turn took about 8 seconds to notice). The way you're moving and the distance
    // from the line together say you've left the route in about half the time: heading more than 55 degrees off the line
    // for two good fixes while moving (over about 9 mph) with the distance growing past 25 m, or more than 50 m away and
    // still pulling away on a sharp fix (35 m when it's been pulling away at a slant for four fixes: a missed exit). A bend or curve (heading follows the line), a road or ramp right beside the route
    // (close by, heading alike), weak GPS (over 30 m: the slower rule below) and stopped or crawling don't count.
    const good = acc <= 30 && !slow(), quick = speedMs != null && speedMs > 4;
    const hd = head != null ? segDiff(hit, head) : null;
    nv.hOff = good && quick && hd != null && hd > 55 ? (nv.hOff || 0) + 1 : 0;
    const grew = good && nv.offD != null && hit.dist > nv.offD + 1.5;
    nv.offGrow = grew ? (nv.offGrow || 0) + 1 : 0; nv.offD = hit.dist;
    const early = good && quick && ((nv.hOff >= 2 && hit.dist >= 25 && grew) || (hit.dist > 50 && acc <= 20 && nv.offGrow >= 2)
      || (hit.dist > 35 && acc <= 20 && nv.offGrow >= 3 && hd != null && hd > 10));   // a missed exit: pulling steadily away at a slant
    const leaving = early || (good && quick && nv.hOff >= 2 && hit.dist >= 12 && grew);   // clearly off: the arrow comes off the line
    // review fix: a new route starts on the nearest road, so parked off it you'd stay 'off route'; after one new route,
    // ask again only once you've moved 50 m from where it was asked, or 30 s later
    const settled = !nv.rrFrom || map.distance(p, nv.rrFrom) > 50 || Date.now() - nv.rrAt > 30000;
    if (hit.dist > tol + Math.min(40, acc)) {
      if (acc > 80) return;   // one rough fix can't say you've left the route
      nv.off++;
      setHead(null);          // off the line: the view turns with your own movement until the new route comes
      // like the big GPS apps: a new route as soon as you leave this one (two fixes, or one clearly away on a good fix)
      if ((nv.off >= 2 || early || (hit.dist > 120 && acc <= 25)) && !nv.rerouting && settled) reroute(p);
      if (!nv.over && !needSnap()) autoZoom(p, speedMs, null);
      return;
    }
    nv.off = 0; nv.seg = hit.i;
    if (leaving) {
      nv.off = 1; setHead(null);   // the arrow leaves the line (route-look.js holds it only while nv.off is 0) and the view turns with you
      if (early && !nv.rerouting && settled) reroute(p);
      if (!nv.over && !needSnap()) autoZoom(p, speedMs, null);
      return;
    }
    const { k, st, toNext, left } = render(hit.d);
    if (left < (slow() ? 20 : 40)) { arrive(); return; }
    // wrong way: moving against the route (after turning back along the same road the distance left grows)
    const rb = routeHead(hit.d, speedMs);
    const against = head != null && rb != null && (speedMs == null || speedMs > 1.5) && angDiff(head, rb) > 120;
    nv.wrong = against ? nv.wrong + 1 : 0;
    const moving = (speedMs == null || speedMs > 1.5) && acc <= 30;   // GPS drift at a red light doesn't count
    nv.grow = moving && nv.lastLeft != null && left > nv.lastLeft + 4 ? nv.grow + 1 : nv.lastLeft != null && left < nv.lastLeft - 4 ? 0 : nv.grow;
    nv.lastLeft = left;
    if (nv.wrong >= 2 || nv.grow >= 3) {
      if (!nv.uturn) { nv.uturn = true; speak('Make a U-turn when possible'); }
      { const na = top.querySelector('.na'), svg = arrow({ maneuver: { modifier: 'uturn' } }); if (na.dataset.svg !== svg) { na.dataset.svg = svg; na.innerHTML = svg; } }
      top.querySelector('.nt').textContent = 'Make a U-Turn'; top.querySelector('.nthen').textContent = nv.lost ? 'Searching for GPS\u2026' : 'You\u2019re heading away from the route';
      top.classList.add('nav-wrong');
      setHead(head);
      // still going the wrong way: a new route from here, starting the way you're heading
      if ((nv.wrong >= 4 || nv.grow >= 5) && !nv.rerouting && (!nv.rrFrom || map.distance(p, nv.rrFrom) > 50 || Date.now() - nv.rrAt > 30000)) reroute(p);
      if (!nv.over && !needSnap()) autoZoom(p, speedMs, null);
      return;
    }
    nv.uturn = false;
    if (nv.rerouting) { clearTimeout(nv.rrT); nv.rrT = null; nv.rerouting = false; }   // back on the route before a new one came: keep this one
    setHead(rb);
    callouts(k, st, toNext, speedMs);
    autoZoom(p, speedMs, toNext);
    waypointCheck(hit.d);
  }
  // Waypoints (MJ, Dec 19): say each one as you reach it. Friday build: a stop you've reached drops off the trip, so a new
  // route never sends you back to it and the stops stay in order.
  function waypointCheck(cur) {
    const r = nv.route, vias = (app.dir && app.dir.vias) || [];
    if (!r || !r.legs || r.legs.length < 2) return;
    nv.wpSaid = nv.wpSaid || new Set();
    const scale = (nv.cum[nv.cum.length - 1] || 1) / (r.dist || 1);
    let acc = 0;
    for (let i = 0; i < r.legs.length - 1; i++) {
      acc += r.legs[i].dist * scale;
      if (!nv.wpSaid.has(i) && cur >= acc - (slow() ? 20 : 40) && cur <= acc + 400) {
        nv.wpSaid.add(i);
        const vi = i - nv.viaOff, w = vi >= 0 ? vias[vi] : null, name = w && w.name && !/^Waypoint \d+$/.test(w.name) ? `, ${w.name}` : '';
        const n = (nv.wpBase || 0) + i + 1;
        speak(`You have reached waypoint ${n}${name}`); toast(`Waypoint ${n} reached`, 2500);
        if (vi >= 0 && vi < vias.length) { vias.splice(0, vi + 1); nv.viaOff = i + 1; nv.wpDone = (nv.wpDone || 0) + vi + 1; try { app.waypoints && app.waypoints.paint && app.waypoints.paint(); } catch { } }
      }
    }
  }
  function arrive() {
    if (nv.arrived) return; nv.arrived = true; setHead(null); top.classList.remove('nav-lost', 'nav-wrong');
    speak(`You have arrived at ${app.dir.name}`);
    { const na = top.querySelector('.na'); na.innerHTML = arrow({ arrive: true }); delete na.dataset.svg; }
    top.querySelector('.nd').textContent = 'Arrived'; top.querySelector('.nt').textContent = app.dir.name || ''; top.querySelector('.nthen').textContent = '';
    hook('arrive', { to: app.dir && app.dir.to, name: app.dir && app.dir.name });   // Build 136: Parking Position offers to save the spot (truck routes)
    // Jan 1 (MJ, tweak 15): after arriving, the trip closes the way End Navigation does (route menu, navigation and the
    // directions), so no new route from where you stopped pops up with Start
    const s = nv.seq; setTimeout(() => { if (nv.seq !== s) return; try { app.routeMenu && app.routeMenu.hide(); } catch { }
      stop(false); const dc = document.getElementById('dirClose'); if (dc && document.body.classList.contains('directions')) dc.click(); }, 12000);
  }
  // off the route: one new route from where you are, the way you're heading, through the stops still ahead. The old line
  // stays on the map until it comes; if it fails, it tries again every 4 seconds for as long as you're off the route.
  function reroute(p) {
    if (nv.rerouting) return;
    nv.rerouting = true; const s = nv.seq, tok = nv.rrTok = (nv.rrTok || 0) + 1; let tries = 0;
    if (Date.now() - nv.rrSaid > 20000) { speak('Finding a new route'); nv.rrSaid = Date.now(); }
    top.querySelector('.nd').textContent = 'New Route'; top.querySelector('.nt').textContent = 'Finding a way from here\u2026'; top.querySelector('.nthen').textContent = nv.lost ? 'Searching for GPS\u2026' : '';
    const R = window.MT_ROUTING;
    const go = () => {
      nv.rrT = null;
      if (nv.seq !== s || !nv.on || !nv.rerouting || tok !== nv.rrTok) return;
      const from = (nv.last && nv.last.p) || p, head = nv.last && nv.last.head != null ? nv.last.head : null;
      const ask = R && R.quickRoute ? R.quickRoute(from, head) : legacy(from);
      Promise.resolve(ask).then(() => {
        nv.rrFrom = from; nv.rrAt = Date.now();
        if (nv.seq !== s || !nv.on || tok !== nv.rrTok || !nv.rerouting) return;   // back on the route, or a newer ask: keep what's showing
        const done = nv.wpDone || 0;
        nv.rerouting = false; load(); nv.wpBase = done;
        const hit = along(nv.c, nv.cum, (nv.last && nv.last.p) || from, 0);
        const { k, st, toNext } = render(hit.dist < 80 ? hit.d : 0);
        setHead(routeHead(hit.dist < 80 ? hit.d : 0, nv.last && nv.last.speed));
        // say what's next: the turn and how far, or how long to stay on this road
        if (st && !(st.maneuver && st.maneuver.type === 'arrive') && !st.arrive) {
          const t = text(st).replace(/^./, c => c.toLowerCase());
          speak(toNext > 3000 ? `Continue for ${fmtDist(toNext, true)}, then ${t}` : `In ${fmtDist(toNext, true)}, ${t}`, k);
          nv.said.add(k + ':0'); if (toNext <= 800) nv.said.add(k + ':1');
        }
      }).catch(e => {
        if (nv.seq !== s || !nv.on || tok !== nv.rrTok || !nv.rerouting) return;
        if (e && e.stale) { nv.rerouting = false; return; }
        // review fix: wait longer after each miss (4, 8, 16 ... 60 s) and give up after 10 until you've moved on
        tries++;
        if (tries >= 10) { nv.rerouting = false; nv.rrFrom = from; nv.rrAt = Date.now(); top.querySelector('.nt').textContent = 'No new route right now. It tries again as you drive on.'; return; }
        top.querySelector('.nt').textContent = 'No new route yet. Trying again\u2026';
        nv.rrT = setTimeout(go, Math.min(60000, 4000 * 2 ** (tries - 1)));
      });
    };
    go();
  }
  // a route picked for you while driving (Faster Route, Avoid This Road): follow it from where you are, like a new route
  function reload() {
    if (!nv.on) return false;
    const done = nv.wpDone || 0; clearTimeout(nv.rrT); nv.rrT = null; nv.rerouting = false;
    if (!load()) return false; nv.wpBase = done;
    const p = (nv.last && nv.last.p) || posNow(), hit = p ? along(nv.c, nv.cum, L.latLng(p), 0) : { d: 0, dist: 0 }, at = hit.dist < 80 ? hit.d : 0;
    nv.seg = hit.dist < 80 ? hit.i || 0 : 0;
    render(at); setHead(routeHead(at, nv.last && nv.last.speed));
    return true;
  }
  // an older page without the quick reroute: the directions search, watched until its routes change
  function legacy(from) {
    return new Promise((ok, no) => {
      const before = app.dir.routes; try { app.setStart(from, 'your location'); } catch (e) { no(e); return; }
      let n = 0; const t = setInterval(() => { n++; const d = app.dir; if (d.routes && d.routes.length && d.routes !== before) { clearInterval(t); ok(); } else if (n > 30) { clearInterval(t); no(new Error('slow')); } }, 500);
    });
  }
  // Build I-1 (MJ: turn calls with the screen off). A web page can't keep its GPS and voice going while the screen is off
  // or another app is in front: the browser pauses it. So Keep Screen On (on to start) holds the screen on while a route
  // runs; if the page goes to the background anyway, one line says the calls pause, and coming back says the next turn.
  document.addEventListener('visibilitychange', () => {
    if (!nv.on) return;
    if (document.visibilityState === 'hidden') { nv.hidAt = Date.now(); if (!muted && !nv.arrived) speak('Turn calls pause while the map is off screen'); return; }
    if (navigator.wakeLock && !nv.wake && keepOn()) { try { navigator.wakeLock.request('screen').then(w => { nv.wake = w; }).catch(() => { }); } catch { } }
    if (nv.hidAt && Date.now() - nv.hidAt > 4000 && !nv.arrived) { const r = render(nv.lastD || 0); if (r && r.st) speak((r.st.maneuver && r.st.maneuver.type === 'arrive') || r.st.arrive ? `${fmtDist(r.toNext, true)} to ${app.dir.name}` : `${fmtDist(r.toNext, true)}, then ${text(r.st).replace(/^./, c => c.toLowerCase())}`, r.k); }
    nv.hidAt = 0;
  });
  // the wake lock can drop by itself (low battery saver); ask again while the page shows
  function keepOn() { return store.get('myMapNavWake') !== '0'; }
  // closing directions ends navigation
  new MutationObserver(() => { if (bar.hidden && nv.on) stop(false); }).observe(bar, { attributes: true, attributeFilter: ['hidden'] });

  app.nav = { start, stop, onPos, overview, resume, reload, get on() { return nv.on; }, get muted() { return muted; }, speak, fmtDist, headingNow, zoomFor, state: nv };
})();
