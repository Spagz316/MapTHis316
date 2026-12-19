// MapTHis316 add-on: the location dot follows you live on the regular map.
// - Tap the locate button: your dot appears and keeps moving with you, and the map keeps you in view (the button turns blue).
// - Drag the map to look around: the dot keeps moving, the map stops chasing it. Tap the button again to follow again.
// - Tap it while it's following to turn live location off.
// - It pauses while the map is off screen. Every time the map opens it finds you and follows you (MJ, Dec 19).
// The 3D drive view keeps its own following; this one stands back while 3D is on. Nothing leaves the phone.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const map = app.map, btn = document.getElementById('locate');
  const geo = navigator.geolocation;
  if (!btn || !geo) return;
  const KEY = 'myMapFollowMe';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const st = { on: false, follow: false, watch: null, first: true, moving: false, lastErr: 0 };

  function paint() {
    btn.setAttribute('aria-pressed', String(st.on));
    btn.classList.toggle('fm-on', st.on);
    btn.classList.toggle('fm-follow', st.on && st.follow);
    const t = !st.on ? 'Show my location' : st.follow ? 'Following you: tap to turn live location off' : 'Tap to follow you again';
    btn.title = t; btn.setAttribute('aria-label', t);
  }
  function onFix(p) {
    const c = p && p.coords; if (!c) return;
    const ll = L.latLng(c.latitude, c.longitude);
    try { app.showMe(ll, c.accuracy); } catch { }
    if (app.locationAllowed) { try { app.locationAllowed(); } catch { } }
    if (!st.follow || document.body.classList.contains('mt3d')) return;
    if (st.moving) return;   // a move is still under way: a second pan now lands in the wrong place
    st.moving = true;
    st.self = true;
    try {
      if (st.first) { st.first = false; map.setView(ll, Math.max(map.getZoom(), 16), { animate: true }); }
      else if (!map.getBounds().pad(-0.25).contains(ll) || map.getCenter().distanceTo(ll) > 8) map.panTo(ll, { animate: true, duration: 0.6 });
    } finally { st.self = false; }
    setTimeout(() => { st.moving = false; }, 900);
  }
  function onErr(e) {
    if (e && e.code === 1) { stop(true); app.toast && app.toast('Location isn\u2019t allowed for this map, so your dot can\u2019t follow you', 4000); return; }
    if (Date.now() - st.lastErr > 60000) { st.lastErr = Date.now(); app.toast && app.toast('Waiting for a GPS fix\u2026', 2500); }
  }
  function watchOn() {
    if (st.watch != null) return;
    try { st.watch = geo.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); } catch { st.watch = null; }
    // put the dot up right away from the phone's latest fix; the live watch takes over from there
    try { geo.getCurrentPosition(p => { if (st.watch != null) onFix(p); }, () => { }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 }); } catch { }
  }
  function watchOff() { if (st.watch != null) { try { geo.clearWatch(st.watch); } catch { } } st.watch = null; }
  function start(follow) {
    st.on = true; st.follow = follow; st.first = true; ls.set(KEY, '1');
    watchOn(); paint();
  }
  function stop(quiet) {
    st.on = false; st.follow = false; watchOff(); ls.set(KEY, '0'); paint();
    if (!quiet && app.toast) app.toast('Live location off', 1800);
  }
  btn.onclick = () => {
    if (!st.on) { start(true); return; }
    if (!st.follow) {
      st.follow = true; paint();
      // jump back to the dot right away if we have one
      st.moving = true; setTimeout(() => { st.moving = false; }, 900);
      st.self = true; try { map.eachLayer(l => { if (l instanceof L.Marker && l.options && l.options.title === 'My location') map.panTo(l.getLatLng(), { animate: true }); }); } finally { st.self = false; }
      return;
    }
    stop(false);
  };
  // the map was sent somewhere else (a search result, a saved place, a route, a pin): stop chasing the dot, so the map
  // stays on what you picked until you tap the locate button again. Zooming in or out where you are keeps following.
  function pause() { if (st.on && st.follow) { st.follow = false; paint(); } }
  const away = center => {
    if (st.self || !st.on || !st.follow || document.body.classList.contains('mt3d') || !center) return false;
    try { const a = map.latLngToContainerPoint(L.latLng(center)), b = map.latLngToContainerPoint(map.getCenter()); return a.distanceTo(b) > 40; } catch { return false; }
  };
  const setView0 = map.setView, flyTo0 = map.flyTo;
  map.setView = function (center, zoom, o) { if (away(center)) pause(); return setView0.call(this, center, zoom, o); };
  map.flyTo = function (center, zoom, o) { if (away(center)) pause(); return flyTo0.call(this, center, zoom, o); };
  // you moved the map yourself: keep the dot live but stop chasing it
  map.on('dragstart', () => { if (st.on && st.follow && !st.moving) { st.follow = false; paint(); } });
  // back on screen after a while away: find you again (unless directions are open)
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { watchOff(); hiddenAt = Date.now(); return; }
    if (st.on) {
      if (hiddenAt && Date.now() - hiddenAt > 5 * 60000 && !document.body.classList.contains('directions')) { st.follow = true; st.first = true; paint(); }
      watchOn();
    }
  });
  // MJ (Dec 19): every time the map or the app opens, it finds you and follows you, without tapping Locate.
  // A link that opens a shared spot or route shows that instead, with your dot live but not chased.
  (async () => {
    const shared = /(^|[#&])(r|p)=/.test(location.hash);
    let state = 'prompt';
    try { if (navigator.permissions && navigator.permissions.query) state = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { }
    if (state === 'denied') { if (app.whenLocationAllowed) app.whenLocationAllowed(() => { if (!st.on) start(!shared); }); return; }
    start(!shared);
  })();
  app.followMe = { pause, get following() { return st.on && st.follow; }, get on() { return st.on; } };
  const css = document.createElement('style');
  css.textContent = '#locate.fm-on { color:var(--blue, #1a73e8); } #locate.fm-follow { background:var(--blue, #1a73e8); color:#fff; }';
  document.head.appendChild(css);
  paint();
  app.followMe = { start, stop, get on() { return st.on; }, get following() { return st.follow; } };
})();
