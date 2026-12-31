// MapTHis316 add-on (Friday batch tweak): the blue dot keeps moving through tunnels.
// While navigating on the route, when GPS stops (no good fix for about 5 seconds, while moving faster than about 11 mph, or the accuracy goes Lost, over 65 m), the
// dot moves on along the route line at the last known speed, for up to 3 minutes, and the line under the turn says it's
// estimating. The turn banner and turn calls carry on from the estimate. As soon as a real fix comes back the dot snaps
// to it. It never estimates off the route, while stopped, or past the last 60 m before the destination.
// Battery: one 1-second check, only while navigating. No GPS of its own.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const GAP = 5000, MAX = 180000, TICK = 1000, LOST = 65, MAXV = 45;   // ms, ms, ms, m accuracy, m/s (about 100 mph)
  const st = { realAt: 0, prev: null, v: null, est: null, t: null, note: false };

  // every real fix (the watches started after this file loads, navigation's own included) passes through here first
  function real(pos) {
    if (!pos || pos.mtEst || !pos.coords) return;
    const c = pos.coords, acc = c.accuracy || 0;
    if (acc > LOST) return;                                   // a Lost fix counts as no fix
    const now = Date.now(), ll = L.latLng(c.latitude, c.longitude);
    // the speed: the phone's own, or from the last two good fixes
    if (typeof c.speed === 'number' && c.speed >= 0) st.v = c.speed;
    else if (st.prev) { const dt = (now - st.prev.at) / 1000, d = st.prev.ll.distanceTo(ll); if (dt >= 0.5 && dt <= 30) { const v = d / dt; st.v = v <= 70 ? Math.min(MAXV, v) : null; } }
    if (!st.prev || st.prev.ll.distanceTo(ll) > 3 || now - st.prev.at > 30000) st.prev = { ll, at: now };
    st.realAt = now;
    if (st.est) {                                             // back from the tunnel: navigation looks for you again from where the estimate began
      const nv = app.nav && app.nav.state; if (nv && st.est.seg != null) nv.seg = st.est.seg;
      st.est = null; note(false);
    }
  }
  try {
    const g = navigator.geolocation, wp = g && g.watchPosition && g.watchPosition.bind(g);
    if (wp) g.watchPosition = (ok, err, o) => wp(typeof ok === 'function' ? function (pos) { try { real(pos); } catch { } if (st.est && pos && !pos.mtEst && pos.coords && (pos.coords.accuracy || 0) > LOST) return; return ok.apply(this, arguments); } : ok, err, o);
  } catch { }

  // ---------- a point along the route ----------
  function pointAt(nv, d) {
    const c = nv.c, cum = nv.cum; let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)));
    return L.latLng(c[i - 1].lat + (c[i].lat - c[i - 1].lat) * t, c[i - 1].lng + (c[i].lng - c[i - 1].lng) * t);
  }
  const brg = (a, b) => { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return ((Math.atan2(y, x) / r) + 360) % 360; };
  function note(on) {
    const nt = document.getElementById('navTop'); if (!nt) return;
    nt.classList.toggle('nav-est', on); st.note = on;
    if (on) { const t = nt.querySelector('.nthen'); if (t && t.textContent !== 'Estimating Your Position (No GPS)') t.textContent = 'Estimating Your Position (No GPS)'; }
  }

  function tick() {
    const n = app.nav, nv = n && n.state;
    if (!n || !n.on || !nv || nv.arrived || !nv.c || !nv.cum || nv.c.length < 2) return;
    const now = Date.now(), gap = now - Math.max(st.realAt, nv.startAt || 0);
    if (gap < GAP) return;
    if (!st.est) {
      if (st.realAt < (nv.startAt || 0) || gap > MAX) return;
      // only from a good fix on the route, while moving
      if (!st.v || st.v < 5 || nv.off || nv.rerouting || nv.uturn || nv.lastD == null) return;
      st.est = { d: nv.lastD, at: st.realAt, v: st.v, seg: nv.seg, c: nv.c };
    }
    if (st.est.c !== nv.c) { st.est = null; note(false); return; }   // review fix: a new route (Take It, Avoid, reroute): start again from real GPS
    if (now - st.est.at > MAX) { st.est = null; note(false); return; }   // 3 minutes: stop guessing; navigation says it's searching for GPS
    const total = nv.cum[nv.cum.length - 1], d = Math.min(total - 60, st.est.d + st.est.v * (now - st.est.at) / 1000);
    if (!(d > st.est.d)) return;
    const p = pointAt(nv, d), q = pointAt(nv, Math.min(total, d + 20)), head = p.distanceTo(q) > 1 ? brg(p, q) : null;
    try { n.onPos({ coords: { latitude: p.lat, longitude: p.lng, accuracy: 15, speed: st.est.v, heading: head, altitude: null, altitudeAccuracy: null }, timestamp: now, mtEst: true }); } catch { }
    try { app.showMe && app.showMe(p, 15); } catch { }
    const f = app.followMe;
    if ((!f || (f.following && !f.touching)) && !nv.over && !(app.view && app.view.camOn && app.view.camOn())) {   // stage 4: in the 3D drive view the drive camera follows the dot itself
      const go = () => map.panTo(p, { animate: true, duration: 0.8 }); if (f && f.self) f.self(go); else go(); }
    note(true);
  }
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push(t => {
    if (t === 'start') { clearInterval(st.t); st.est = null; st.t = setInterval(tick, TICK); }
    else if (t === 'stop') { clearInterval(st.t); st.t = null; st.est = null; note(false); }
    else if (t === 'step' && st.note && st.est) note(true);   // the banner was just redrawn: keep the estimate note on it
  });

  const css = document.createElement('style');
  css.textContent = `#navTop.nav-est .nthen { color:#ffe082; opacity:1; font-weight:700; } #navTop.nav-est .na { opacity:.8; }`;
  document.head.appendChild(css);
  app.deadReckon = { tick, get state() { return st; } };
})();
