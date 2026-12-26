// MapTHis316 add-on: the location dot follows you live on the regular map.
// - Tap the locate button: your dot appears and keeps moving with you, and the map keeps you in view (the button turns blue).
// - Drag the map to look around: the dot keeps moving, the map stops chasing it and stays where you put it, until you
//   tap Recentre or this button. Nothing here moves the map while a finger is on it.
// - Tap it while it's following to turn live location off.
// - It pauses while the map is off screen. Every time the map opens it finds you and follows you (MJ, Dec 19).
// The 3D drive view moves the map itself while 3D is on, and goes by the same following / looking around state as this. Nothing leaves the phone.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const map = app.map, btn = document.getElementById('locate');
  const geo = navigator.geolocation;
  if (!btn || !geo) return;
  const KEY = 'myMapFollowMe';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const st = { on: false, follow: false, watch: null, first: true, moving: false, lastErr: 0, held: false, last: null };
  const in3d = () => document.body.classList.contains('mt3d');

  function paint() {
    btn.setAttribute('aria-pressed', String(st.on));
    btn.classList.toggle('fm-on', st.on);
    btn.classList.toggle('fm-follow', st.on && st.follow);
    const t = !st.on ? 'Show my location' : st.follow ? 'Following you: tap to turn live location off' : 'Tap to follow you again';
    btn.title = t; btn.setAttribute('aria-label', t);
    zoomAbout();
    document.dispatchEvent(new CustomEvent('mapthis316:follow'));   // the Recentre button shows or hides straight away
  }
  // while it follows you, a pinch, double tap or wheel zooms around your dot, so there is nothing to jump back from
  const zoom0 = { touchZoom: map.options.touchZoom, scrollWheelZoom: map.options.scrollWheelZoom, doubleClickZoom: map.options.doubleClickZoom };
  function zoomAbout() {
    if (in3d()) return;   // the 3D view sets its own
    for (const k in zoom0) if (zoom0[k]) map.options[k] = st.on && st.follow ? 'center' : zoom0[k];
  }
  // fingers (or the mouse button) on the map right now
  const down = new Set(); let downAt = 0;
  const touching = () => down.size > 0 && Date.now() - downAt < 60000;   // a lost "finger up" can't stop the following for good
  map.getContainer().addEventListener('pointerdown', e => { if (e.isPrimary) down.clear(); down.add(e.pointerId); downAt = Date.now(); zoomAbout(); }, { capture: true, passive: true });
  ['pointerup', 'pointercancel'].forEach(ev => addEventListener(ev, e => down.delete(e.pointerId), { capture: true, passive: true }));
  function onFix(p) {
    const c = p && p.coords; if (!c) return;
    const ll = L.latLng(c.latitude, c.longitude); st.last = ll;
    try { app.showMe(ll, c.accuracy); } catch { }
    // the same fix for anything else that records where you go (the breadcrumb trail), so it needs no GPS of its own
    try { document.dispatchEvent(new CustomEvent('mapthis316:fix', { detail: p })); } catch { }
    if (app.locationAllowed) { try { app.locationAllowed(); } catch { } }
    if (!st.follow || in3d() || touching()) return;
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
    st.on = true; st.follow = follow; st.first = true; if (follow) st.held = false; ls.set(KEY, '1');
    watchOn(); paint();
  }
  function stop(quiet) {
    st.on = false; st.follow = false; watchOff(); ls.set(KEY, '0'); paint();
    if (!quiet && app.toast) app.toast('Live location off', 1800);
  }
  btn.onclick = () => {
    if (!st.on) { start(true); return; }
    if (!st.follow) { follow(); return; }
    stop(false);
  };
  // follow again and go back to the dot right away: Locate, Recentre and turn-by-turn all come through here.
  // Safe to call at any time; it never turns live location off.
  function follow() {
    if (!st.on) { start(true); return; }
    st.follow = true; st.held = false; paint();
    if (!st.last || in3d()) return;
    st.moving = true; setTimeout(() => { st.moving = false; }, 900);
    self(() => map.panTo(st.last, { animate: true }));
  }
  // a move made for the following itself (turn-by-turn zooming to you), so it isn't taken for a trip somewhere else
  function self(f) { const was = st.self; st.self = true; try { return f(); } finally { st.self = was; } }
  // the map was sent somewhere else (a search result, a saved place, a route, a pin): stop chasing the dot, so the map
  // stays on what you picked until you tap the locate button again. Zooming in or out where you are keeps following.
  function pause() { if (st.on && st.follow) { st.follow = false; paint(); } }
  const away = center => {
    if (st.self || !st.on || !st.follow || in3d() || !center) return false;
    try { const a = map.latLngToContainerPoint(L.latLng(center)), b = map.latLngToContainerPoint(map.getCenter()); return a.distanceTo(b) > 40; } catch { return false; }
  };
  const setView0 = map.setView, flyTo0 = map.flyTo;
  map.setView = function (center, zoom, o) { if (away(center)) pause(); return setView0.call(this, center, zoom, o); };
  map.flyTo = function (center, zoom, o) { if (away(center)) pause(); return flyTo0.call(this, center, zoom, o); };
  // you moved the map yourself: keep the dot live but stop chasing it
  // (always, even right after a GPS update: until Dec 25 a drag within 0.9 s of one was missed, and the map jumped back)
  const moved = () => { st.held = true; pause(); };
  map.on('dragstart', moved);
  map.on('keydown', e => { if (e.originalEvent && /^Arrow/.test(e.originalEvent.key)) moved(); });
  // back on screen after a while away: find you again (unless directions are open, or you had dragged the map somewhere)
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { watchOff(); hiddenAt = Date.now(); return; }
    if (st.on) {
      if (!st.held && hiddenAt && Date.now() - hiddenAt > 5 * 60000 && !document.body.classList.contains('directions')) { st.follow = true; st.first = true; paint(); }
      watchOn();
    }
  });
  // MJ (Dec 19): every time the map or the app opens, it finds you and follows you, without tapping Locate.
  // A link that opens a shared spot or route shows that instead, with your dot live but not chased.
  (async () => {
    const shared = /(^|[#&])(r|p)=/.test(location.hash);
    let state = 'prompt';
    try { if (navigator.permissions && navigator.permissions.query) state = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { }
    if (state === 'denied') { if (app.whenLocationAllowed) app.whenLocationAllowed(() => { if (!st.on) start(!shared && !st.held); }); return; }
    start(!shared && !st.held);
  })();
  const css = document.createElement('style');
  css.textContent = '#locate.fm-on { color:var(--blue, #1a73e8); } #locate.fm-follow { background:var(--blue, #1a73e8); color:#fff; }';
  document.head.appendChild(css);
  paint();
  app.followMe = { start, stop, follow, pause, self, look: moved, get on() { return st.on; }, get following() { return st.on && st.follow; }, get held() { return st.held; }, get touching() { return touching(); } };
})();
