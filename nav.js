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
  const nv = { on: false, watch: null, route: null, cum: null, stepAt: [], said: new Set(), off: 0, rerouting: false, last: null, wake: null, used3d: false, arrived: false, seq: 0, over: false, overWas3d: false, autoZ: true, zWant: null, zSeen: 0, selfZoom: false };
  let muted = store.get(MUTE_KEY) === '1';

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
  function speak(text) {
    if (muted || !text) return;
    try {
      if (typeof app.speak === 'function' && app.speak !== speak) { app.speak(text); return; }
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        const u = new SpeechSynthesisUtterance(text); u.rate = 1;
        const want = store.get('myMapNavVoice'), v = want && speechSynthesis.getVoices().find(x => x.name === want);
        if (v) u.voice = v;
        speechSynthesis.cancel(); speechSynthesis.speak(u);
      }
    } catch { }
  }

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
  body.navigating #dirbar, body.navigating .dock, body.navigating #searchForm, body.navigating #results, body.navigating #mapPill { display:none !important; }
  #dirbar .ds-go { border:0; background:#0b6e3d; color:#fff; border-radius:16px; padding:5px 14px; font-weight:700; }
  #dirbar .ds-go[hidden] { display:none; }`;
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
  bot.querySelector('#navMute').onclick = () => { muted = !muted; store.set(MUTE_KEY, muted ? '1' : '0'); paintMute(); if (muted) { try { speechSynthesis.cancel(); } catch { } } else speak('Voice on'); };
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
  addEventListener('pointerup', e => { if (ny == null) return; const dy = e.clientY - ny; ny = null; if (dy < -25 || (Math.abs(dy) < 8 && e.target.closest('.ne, .nb-grip'))) openRoute(); });
  ne.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRoute(); } });

  // ---------- zoom: in close by itself when you start, wider as you speed up (MJ, Dec 19) ----------
  const posNow = () => (nv.last && nv.last.p) || (app.dir && app.dir.from) || null;
  function zoomFor(speedMs) {
    if (slow()) return 17;
    if (speedMs == null) return 16;
    return speedMs > 24 ? 15 : speedMs > 11 ? 16 : 17;     // over about 54 mph: 15; over about 25 mph: 16; slower: 17
  }
  function zoomTo(ll, z) {
    if (!ll) return;
    nv.selfZoom = true;
    const go = () => map.setView(ll, z, { animate: true });
    try { if (app.followMe) app.followMe.self(go); else go(); } finally { setTimeout(() => { nv.selfZoom = false; }, 700); }
  }
  // a pinch or zoom button by you stops the automatic zoom until Resume or the next Start
  let userAt = 0;   // only a zoom right after your own touch, wheel or zoom button counts as yours
  ['pointerdown', 'wheel', 'touchstart'].forEach(ev => document.addEventListener(ev, e => { if (e.target.closest && e.target.closest('.leaflet-container, .leaflet-control-zoom, #zoomBtns, .zoom-btns')) userAt = Date.now(); }, { capture: true, passive: true }));
  map.on('zoomstart', () => { if (nv.on && !nv.selfZoom && !nv.over && Date.now() - userAt < 1500) nv.autoZ = false; });
  function autoZoom(ll, speedMs) {
    if (nv.over || needSnap() || (app.followMe && app.followMe.touching)) return;   // you've moved the map: leave it until it goes back
    const want = zoomFor(speedMs);
    if (want === map.getZoom()) { nv.zWant = null; return; }
    if (want !== nv.zWant) { nv.zWant = want; nv.zSeen = 0; }
    if (++nv.zSeen >= 3) { nv.zWant = null; zoomTo(ll, want); }   // wait for three fixes in a row so it doesn't bounce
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
    zoomTo(posNow(), zoomFor(nv.last && nv.last.speed));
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
  const menuOpen = () => !!document.querySelector('#routeMenu:not([hidden]), dialog[open]');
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
  const rmWatch = () => { const rm = document.getElementById('routeMenu'); if (!rm) return false;
    new MutationObserver(() => { if (rm.hidden) setTimeout(menuClosed, 50); }).observe(rm, { attributes: true, attributeFilter: ['hidden'] }); return true; };
  if (!rmWatch()) addEventListener('load', rmWatch, { once: true });
  // pick which of the phone's own voices calls the turns
  bot.querySelector('#navVoice').onclick = async () => {
    // in the Android app the WebView lists no voices, so the app lists the phone's own (offline) ones and keeps the pick
    const nat = typeof app.voices === 'function' && typeof app.setVoice === 'function';
    let vs, cur;
    if (nat) { const r = await app.voices(); vs = r.list.map(v => ({ name: v.name, lang: v.lang || '' })); cur = r.chosen || store.get('myMapNavVoice') || ''; }
    else { vs = (window.speechSynthesis ? speechSynthesis.getVoices() : []).map(v => ({ name: v.name, lang: v.lang || '' })); cur = store.get('myMapNavVoice') || ''; }
    vs = vs.filter(v => v.name).sort((a, b) => (b.lang.startsWith('en') - a.lang.startsWith('en')) || a.name.localeCompare(b.name));
    if (!vs.length || !app.openDialog) { toast(nat ? 'The phone\u2019s speech engine has no offline voices to pick from. You can add voices in the phone\u2019s Text-to-Speech settings.' : 'This phone has no other voices to pick from', 3600); return; }
    const use = async name => { if (nat) await app.setVoice(name); store.set('myMapNavVoice', name); };
    const r = await app.openDialog(`<h2>Voice</h2><p>The phone's own voices. The one you pick calls the turns.</p>
      <select id="fVoice"><option value="">Phone's Default</option>${vs.map(v => `<option value="${esc(v.name)}" ${v.name === cur ? 'selected' : ''}>${esc(v.name)}${v.lang ? ` (${esc(v.lang)})` : ''}</option>`).join('')}</select>
      <div class="row"><button type="button" id="fVoiceTry">Try It</button><button value="cancel">Cancel</button><button value="ok" class="go">Use This Voice</button></div>`, () => {
      document.getElementById('fVoiceTry').onclick = async () => { const sel = document.getElementById('fVoice').value; await use(sel); const m = muted; muted = false; speak('In half a mile, turn left'); muted = m; };
    });
    if (r === 'ok') { const sel = (document.getElementById('fVoice') || {}).value || ''; await use(sel); toast(sel ? 'Voice set' : 'Using the phone\u2019s default voice', 2000); }
    else await use(cur);   // Try It may have switched it; put back the one you had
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
  const text = st => { try { return app.stepText(st); } catch { return st.text || 'Continue'; } };

  // ---------- following the route ----------
  const slow = () => app.mode === 'foot' || app.mode === 'bike';
  function load() {
    const d = app.dir; const r = d && d.routes && d.routes[d.pick]; if (!r) return false;
    nv.route = r; const p = prep(r); nv.c = p.c; nv.cum = p.cum; nv.stepAt = p.at; nv.seg = 0; nv.said = new Set(); nv.off = 0;
    return true;
  }
  function start() {
    if (!load()) { toast('Pick a route first'); return; }
    nv.on = true; nv.arrived = false; nv.seq++; nv.wpSaid = new Set(); nv.over = false; nv.overWas3d = false; nv.autoZ = true; nv.zWant = null;
    document.body.classList.add('navigating'); paintOver();
    if (!slow() && app.view && app.view.mode && app.view.mode() !== '3d') { try { app.view.setMode('3d', true); nv.used3d = true; } catch { } }
    if (app.followMe && !app.followMe.following) app.followMe.follow();
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { nv.wake = w; }).catch(() => { }); } catch { }
    try { nv.watch = navigator.geolocation.watchPosition(onPos, () => { }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); } catch { }
    render(0, null);
    setTimeout(() => { if (nv.on && !nv.over) zoomTo(posNow() || (nv.c && nv.c[0]), zoomFor(null)); }, 350);   // zoom in on where you are once the drive view has settled
    const first = nv.route.steps[0];
    speak(first ? `Starting route to ${app.dir.name}. ${text(first)}` : `Starting route to ${app.dir.name}`);
  }
  function stop(say) {
    if (!nv.on) return;
    nv.on = false; nv.seq++; nv.over = false; nv.overWas3d = false; clearTimeout(snapT); snapT = null;
    document.body.classList.remove('navigating'); paintOver();
    if (nv.watch != null) { try { navigator.geolocation.clearWatch(nv.watch); } catch { } } nv.watch = null;
    if (nv.used3d && app.view) { try { app.view.setMode('2d'); } catch { } } nv.used3d = false;
    try { nv.wake && nv.wake.release(); } catch { } nv.wake = null;
    try { speechSynthesis.cancel(); } catch { }
    if (say) toast('Navigation ended', 1800);
  }
  function render(cur, speedMs) {
    const r = nv.route, steps = r.steps, total = nv.cum[nv.cum.length - 1];
    let k = nv.stepAt.findIndex((d, i) => i > 0 && d > cur + 8); if (k < 0) k = steps.length - 1;
    const st = steps[k], toNext = Math.max(0, nv.stepAt[k] - cur), left = Math.max(0, total - cur);
    // only what changed is written (MJ, Dec 23: the panels over the map blinked; fewer redraws while the map moves)
    const na = top.querySelector('.na'), svg = arrow(st); if (na.dataset.svg !== svg) { na.dataset.svg = svg; na.innerHTML = svg; }
    const setT = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    setT(top.querySelector('.nd'), fmtDist(toNext));
    setT(top.querySelector('.nt'), text(st));
    const nx = steps[k + 1]; setT(top.querySelector('.nthen'), nx ? 'Then ' + text(nx).replace(/^./, c => c.toLowerCase()) : '');
    const secLeft = r.time * (left / (total || 1));
    const tc = t => t.replace(/\b(min|h|mi|ft|km)\b/g, u => u === 'h' ? 'Hr' : u[0].toUpperCase() + u.slice(1));
    setT(bot.querySelector('.nb-arr b'), clock(Date.now() + secLeft * 1000));
    setT(bot.querySelector('.nb-left b'), tc(fmtMin(secLeft)));
    setT(bot.querySelector('.nb-left span'), tc(fmtDist(left)));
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
      speak(j === marks.length - 1 ? t : `In ${fmtDist(toNext, true)}, ${t.replace(/^./, c => c.toLowerCase())}`);
    });
  }
  function onPos(pos) {
    if (!nv.on || nv.arrived) return;
    const c = pos.coords; if (!c) return;
    const p = L.latLng(c.latitude, c.longitude), at = pos.timestamp || Date.now();
    const hit = along(nv.c, nv.cum, p, Math.max(0, nv.seg - 3));
    const tol = slow() ? 35 : 60;
    if (hit.dist > tol + Math.min(60, c.accuracy || 0)) { nv.off++; if (nv.off >= 3 && !nv.rerouting) reroute(p); return; }
    nv.off = 0; nv.seg = hit.i;
    const speedMs = typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null;
    const { k, st, toNext, left } = render(hit.d, speedMs);
    if (left < (slow() ? 20 : 40)) { arrive(); return; }
    callouts(k, st, toNext, speedMs);
    nv.last = { p, at, speed: speedMs };
    autoZoom(p, speedMs);
    waypointCheck(hit.d);
  }
  // Waypoints (MJ, Dec 19): say each one as you reach it
  function waypointCheck(cur) {
    const r = nv.route, vias = (app.dir && app.dir.vias) || [];
    if (!r || !r.legs || r.legs.length < 2 || !vias.length) return;
    nv.wpSaid = nv.wpSaid || new Set();
    const scale = (nv.cum[nv.cum.length - 1] || 1) / (r.dist || 1);
    let acc = 0;
    for (let i = 0; i < r.legs.length - 1; i++) {
      acc += r.legs[i].dist * scale;
      if (!nv.wpSaid.has(i) && cur >= acc - (slow() ? 20 : 40) && cur <= acc + 400) {
        nv.wpSaid.add(i);
        const w = vias[i], name = w && w.name && !/^Waypoint \d+$/.test(w.name) ? `, ${w.name}` : '';
        speak(`You have reached waypoint ${i + 1}${name}`); toast(`Waypoint ${i + 1} reached`, 2500);
      }
    }
  }
  function arrive() {
    if (nv.arrived) return; nv.arrived = true;
    speak(`You have arrived at ${app.dir.name}`);
    { const na = top.querySelector('.na'); na.innerHTML = arrow({ arrive: true }); delete na.dataset.svg; }
    top.querySelector('.nd').textContent = 'Arrived'; top.querySelector('.nt').textContent = app.dir.name || ''; top.querySelector('.nthen').textContent = '';
    const s = nv.seq; setTimeout(() => { if (nv.seq === s) stop(false); }, 12000);
  }
  // off the route: find a new one from where you are, then carry on with it
  function reroute(p) {
    nv.rerouting = true; const s = nv.seq;
    speak('Finding a new route');
    top.querySelector('.nd').textContent = 'New Route'; top.querySelector('.nt').textContent = 'Finding a way from here\u2026'; top.querySelector('.nthen').textContent = '';
    const before = app.dir.routes;
    try { app.setStart(p, 'your location'); } catch { nv.rerouting = false; return; }
    let tries = 0;
    const wait = setInterval(() => {
      tries++;
      if (nv.seq !== s) { clearInterval(wait); nv.rerouting = false; return; }
      const d = app.dir;
      if (d.routes && d.routes.length && d.routes !== before) { clearInterval(wait); nv.rerouting = false; load(); render(0, null); const st = nv.route.steps[0]; if (st) speak(text(st)); return; }
      if (tries > 40) { clearInterval(wait); nv.rerouting = false; nv.off = 0; top.querySelector('.nt').textContent = 'No new route yet. Keep going, I\u2019ll try again.'; }
    }, 500);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && nv.on && navigator.wakeLock && !nv.wake) { try { navigator.wakeLock.request('screen').then(w => { nv.wake = w; }).catch(() => { }); } catch { } } });
  // closing directions ends navigation
  new MutationObserver(() => { if (bar.hidden && nv.on) stop(false); }).observe(bar, { attributes: true, attributeFilter: ['hidden'] });

  app.nav = { start, stop, onPos, overview, resume, get on() { return nv.on; }, get muted() { return muted; }, speak, fmtDist, state: nv };
})();
