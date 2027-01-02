// MapTHis316 add-on: clean screen.
// Everyday: the drawing tools, the coordinates bar and Fuel range tuck behind one Tools button at the bottom, and the
// + / - zoom buttons stay off touch screens (pinch to zoom). Tap Tools to bring them all back; tap the X or the map to put
// them away again. They stay out while you're drawing, recording or using one of their menus.
// Driving: once you've been moving faster than about 12 mph for a few seconds (or the 3D drive view is on), only the map,
// the speedometer box and the compass stay on screen. A small round button shows everything again for 20 seconds.
// After about a minute parked the buttons come back by themselves. Alerts (toasts and pop-ups) still show while driving.
// The switch "Clean screen while driving" in the layers menu turns the driving part off and on (key myMapCleanDrive).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return mltLS.getItem(k); } catch { return null; } }, set: (k, v) => { try { mltLS.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const body = document.body;
  const $ = id => document.getElementById(id);
  const DRIVE_KEY = 'myMapCleanDrive', TIP_KEY = 'myMapCleanDriveTips';
  const MPH = 0.44704;
  const GO_SPEED = 12 * MPH, GO_MS = 8000;      // moving this fast for this long: tuck everything away
  const STOP_SPEED = 3 * MPH, STOP_MS = 60000;  // slower than this for this long: bring the buttons back
  const PEEK_MS = 20000;

  const css = document.createElement('style');
  css.textContent = `
  /* everyday: the dock shows only the Tools button until it's opened */
  body.cs-tidy:not(.cs-open):not(.cs-busy) .dock > :not(#csTools) { display:none !important; }
  body.cs-tidy:not(.cs-open):not(.cs-busy) #trkTools { display:none !important; }   /* live coordinates show whenever their switch is on (Friday build) */
  body.cs-open #csTools, body.cs-busy #csTools { display:none !important; }
  body.cs-tidy:not(.cs-open):not(.cs-busy) #csClose { display:none !important; }
  #csTools svg { width:22px; height:22px; }
  #csClose { position:absolute; top:-12px; left:-12px; width:30px !important; height:30px !important; border-radius:50% !important;
    background:#fff !important; color:#3c4043 !important; box-shadow:0 1px 4px rgba(0,0,0,.35); display:grid !important; place-items:center; padding:0; z-index:2; }
  #csClose svg { width:16px; height:16px; }
  #csClose { touch-action:none; }   /* a tap on the X is never a scroll */
  @media (pointer: coarse) { body.cs-tidy .leaflet-control-zoom { display:none !important; } }
  /* driving: only the map, the speedometer box and the compass */
  body.cs-drive:not(.cs-peek) .top,
  body.cs-drive:not(.cs-peek) .dock,
  body.cs-drive:not(.cs-peek) #liveLL,
  body.cs-drive:not(.cs-peek) #trkTools,
  body.cs-drive:not(.cs-peek) #tripTools,
  body.cs-drive:not(.cs-peek) #note,
  body.cs-drive:not(.cs-peek) #centerLL,
  body.cs-drive:not(.cs-peek) #cross,
  body.cs-drive:not(.cs-peek) .leaflet-control-zoom,
  body.cs-drive:not(.cs-peek) .leaflet-bar.layers,
  body.cs-drive:not(.cs-peek):not(.navigating) .leaflet-control-scale { display:none !important; }   /* Jan 2 (MJ): while a route runs the scale bar stays, tucked in the corner */
  #csPeek { position:absolute; z-index:1002; left:12px; bottom:calc(52px + env(safe-area-inset-bottom)); width:48px; height:48px; border:0; border-radius:50%;
    background:rgba(32,33,36,.78); color:#fff; display:none; place-items:center; box-shadow:0 1px 6px rgba(0,0,0,.35); }
  #csPeek svg { width:24px; height:24px; }
  body.cs-drive:not(.cs-peek) #csPeek { display:grid; }
  body.directions:not(.navigating) #csPeek { display:none !important; }   /* MJ (Dec 23): it covered Start while the directions were open */
  `;
  document.head.appendChild(css);

  // ---------- everyday: one Tools button ----------
  const dock = document.querySelector('.dock');
  const icon = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  let toolsBtn = null, closeBtn = null;
  if (dock) {
    toolsBtn = document.createElement('button');
    toolsBtn.type = 'button'; toolsBtn.id = 'csTools'; toolsBtn.setAttribute('aria-expanded', 'false');
    toolsBtn.title = 'Drawing tools, coordinates, Fuel range and more';
    toolsBtn.innerHTML = icon('M4 6h16M4 12h16M4 18h16') + 'Tools';
    closeBtn = document.createElement('button');
    closeBtn.type = 'button'; closeBtn.id = 'csClose'; closeBtn.setAttribute('aria-label', 'Put the tools away'); closeBtn.title = 'Put the tools away';
    closeBtn.innerHTML = icon('M6 6l12 12M18 6 6 18', 2.4);
    dock.prepend(closeBtn); dock.prepend(toolsBtn);
    toolsBtn.addEventListener('click', e => { e.stopPropagation(); setOpen(true); });
    // MJ (Dec 20): the X has to put the tools away on the first tap. It also ends a drawing, editing, deleting or
    // measuring mode left on (that kept the column out, so the X looked broken), but never a track that's recording.
    // A tap that slides a little (easy in a moving truck) still counts, instead of being taken as a scroll.
    const putAway = () => {
      dock.querySelectorAll('button[aria-pressed="true"]').forEach(b => { if (b !== closeBtn && b !== toolsBtn && !b.classList.contains('rec') && b.id !== 'tTrack') b.click(); });
      setOpen(false);
    };
    // MJ (Dec 20, 2nd report): the X still missed on My Map on the phone. It now closes as the finger lifts (or the
    // phone cancels the touch), instead of waiting for a click the phone may never send, and the click that follows
    // is swallowed so it can't land on the Tools button that appears in the same spot and open the bar again.
    let downOnX = false, guardUntil = 0;
    const closeNow = () => { guardUntil = Date.now() + 600; if (body.classList.contains('cs-open')) putAway(); };
    closeBtn.addEventListener('pointerdown', e => { downOnX = true; e.stopPropagation(); });
    closeBtn.addEventListener('pointerup', e => { if (!downOnX) return; downOnX = false; e.stopPropagation(); closeNow(); });
    closeBtn.addEventListener('pointercancel', () => { if (!downOnX) return; downOnX = false; closeNow(); });
    closeBtn.addEventListener('click', e => { e.stopPropagation(); if (Date.now() < guardUntil) return; closeNow(); });   // keyboard and mouse
    document.addEventListener('click', e => { if (Date.now() < guardUntil && e.target.closest && e.target.closest('#csTools, #csClose, .mt-pill')) { e.stopPropagation(); e.preventDefault(); } }, true);   // Build I-1 fix: the top pill can sit under the X on Land Nav & Trails, so the trailing click can't press 3D either
  }
  body.classList.add('cs-tidy');
  function setOpen(on) {
    body.classList.toggle('cs-open', on);
    if (toolsBtn) toolsBtn.setAttribute('aria-expanded', on);
    if (!on) {
      const m = $('menu'), p = $('palette'); if (m) m.hidden = true; if (p) p.hidden = true;
      ['colorBtn', 'moreBtn'].forEach(id => { const b = $(id); if (b) b.setAttribute('aria-expanded', 'false'); });
      refreshBusy();
    }
  }
  const shown = id => { const e = $(id); return !!(e && !e.hidden && e.offsetParent !== null); };
  // the dock stays out while a tool or one of its menus is in use, or a track is recording
  function toolsBusy() {
    if (dock && dock.querySelector('button[aria-pressed="true"], button.rec, button[aria-expanded="true"]:not(#csTools)')) return true;
    return shown('drawbar') || shown('menu') || shown('palette') || shown('trackbar');
  }
  // anything that means someone is using the screen: don't tuck buttons away then
  function inUse() {
    if (toolsBusy()) return true;
    const dlg = $('dlg'); if (dlg && dlg.open) return true;
    const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    const lm = document.querySelector('.layers .lmenu'); if (lm && !lm.hidden) return true;
    const res = $('results'); if (res && !res.hidden) return true;
    return false;
  }
  function refreshBusy() { body.classList.toggle('cs-busy', toolsBusy()); }
  map.on('click', () => { if (body.classList.contains('cs-open') && !toolsBusy()) setOpen(false); });

  // ---------- driving ----------
  let driveOn = store.get(DRIVE_KEY) !== '0';
  const peekBtn = document.createElement('button');
  peekBtn.type = 'button'; peekBtn.id = 'csPeek'; peekBtn.setAttribute('aria-label', 'Show all buttons'); peekBtn.title = 'Show all buttons';
  peekBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="19" cy="12" r="2.2" fill="currentColor"/></svg>';
  body.appendChild(peekBtn);
  let peekT = null;
  function peek() {
    body.classList.add('cs-peek'); clearTimeout(peekT);
    peekT = setTimeout(function end() { if (inUse()) { peekT = setTimeout(end, 3000); return; } body.classList.remove('cs-peek'); }, PEEK_MS);
  }
  peekBtn.addEventListener('click', e => { e.stopPropagation(); peek(); });
  // while peeking, any touch keeps the buttons up a little longer
  document.addEventListener('pointerdown', e => { if (body.classList.contains('cs-peek') && e.target !== peekBtn) peek(); }, true);

  let allowed = false;
  const st = { speed: 0, fastSince: 0, slowSince: 0, last: null, watch: null, driving: false, was3d: false };
  function setDriving(on) {
    if (st.driving === on) return;
    st.driving = on;
    body.classList.toggle('cs-drive', on);
    if (on) {
      body.classList.remove('cs-peek'); clearTimeout(peekT);
      if (!toolsBusy()) setOpen(false);
      const n = +(store.get(TIP_KEY) || 0);
      if (n < 3) { store.set(TIP_KEY, String(n + 1)); toast('Driving: buttons tucked away. Tap the round \u2026 button to show them.', 3600); }
    } else { body.classList.remove('cs-peek'); clearTimeout(peekT); }
    updSwitch();
  }
  function decide(now) {
    const want3d = body.classList.contains('mt3d');
    if (!driveOn) { setDriving(false); return; }
    if (st.driving) {
      if (want3d) { st.was3d = true; return; }
      // leaving the 3D view while not moving brings the buttons straight back
      if (st.was3d) { st.was3d = false; if (st.speed < GO_SPEED) { setDriving(false); return; } }
      if (st.speed < STOP_SPEED) { if (!st.slowSince) st.slowSince = now; if (now - st.slowSince >= STOP_MS) setDriving(false); }
      else st.slowSince = 0;
    } else {
      if (inUse()) return;
      if (want3d || (st.fastSince && now - st.fastSince >= GO_MS)) { st.was3d = want3d; setDriving(true); }
    }
  }
  function dist(a, b) {
    const R = 6371000, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function onFix(p) {
    const c = p.coords, now = p.timestamp || Date.now();
    if (c.accuracy > 80) return;
    const here = { lat: c.latitude, lng: c.longitude, t: now };
    let v = typeof c.speed === 'number' && isFinite(c.speed) && c.speed >= 0 ? c.speed : null;
    if (v === null && st.last && now > st.last.t) v = dist(st.last, here) / ((now - st.last.t) / 1000);
    st.last = here;
    if (v === null || v > 75) return;
    st.speed = v;
    if (v >= GO_SPEED) { if (!st.fastSince) st.fastSince = now; st.slowSince = 0; } else st.fastSince = 0;
    decide(now);
  }
  function startGps() {
    if (st.watch != null || !navigator.geolocation || !driveOn || !allowed) return;
    try { st.watch = navigator.geolocation.watchPosition(onFix, () => { }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 }); } catch { st.watch = null; }
  }
  function stopGps() { if (st.watch != null) { try { navigator.geolocation.clearWatch(st.watch); } catch { } st.watch = null; } st.fastSince = 0; }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stopGps(); else startGps(); });
  // 3D drive view and the parked timer don't need a new GPS fix to be noticed
  setInterval(() => { if (document.hidden) return; refreshBusy(); decide(Date.now()); }, 1000);
  if (dock) new MutationObserver(refreshBusy).observe(dock, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'class', 'aria-expanded'] });
  ['drawbar', 'menu', 'palette', 'trackbar'].forEach(id => { const e = $(id); if (e) new MutationObserver(refreshBusy).observe(e, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] }); });
  refreshBusy();

  // ---------- the switch in the layers menu ----------
  const sw = document.createElement('button');
  sw.type = 'button'; sw.id = 'cleanDriveBtn';
  sw.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="2"/><path d="M8 15a4 4 0 0 1 8 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m12 15 2-3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span><span class="csl">Clean Screen While Driving</span>';
  function updSwitch() {
    sw.setAttribute('aria-pressed', driveOn);
    sw.querySelector('.csl').textContent = !driveOn ? 'Clean Screen While Driving' : st.driving ? 'Clean Screen While Driving: On, Driving' : 'Clean Screen While Driving: On';
  }
  sw.addEventListener('click', e => {
    e.stopPropagation();
    driveOn = !driveOn; store.set(DRIVE_KEY, driveOn ? '1' : '0');
    if (driveOn) startGps(); else { stopGps(); setDriving(false); }
    updSwitch();
    toast(driveOn ? 'Clean screen while driving on: only the map, speedometer and compass show once you\u2019re moving' : 'Clean screen while driving off: all buttons stay on screen', 3200);
  });
  const anchor = $('saverBtn') || $('nightBtn');
  if (anchor) anchor.after(sw); else { const menu = document.querySelector('.layers .lmenu'); if (menu) menu.appendChild(sw); }
  updSwitch();
  // like the speedometer: use GPS only once location is already allowed, so opening the map never asks by itself
  (async () => {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return;
      const p = await navigator.permissions.query({ name: 'geolocation' });
      const upd = () => { allowed = p.state === 'granted'; if (allowed && document.visibilityState !== 'hidden') startGps(); else if (!allowed) stopGps(); };
      upd(); try { p.addEventListener('change', upd); } catch { }
    } catch { }
  })();

  app.cleanScreen = { setOpen, peek, isDriving: () => st.driving, isOn: () => driveOn, _fix: onFix, _decide: decide };
})();
