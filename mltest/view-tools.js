// MapTHis316 add-on: compass, 2D / 3D drive view, and high-visibility colours for day and night.
// Lives in its own file and reaches the map through window.mapthis316, like bridges.js.
//
// About 3D: Leaflet draws a flat, north-up map and has no real tilt. The 3D view here is made with
// CSS: the whole map is turned so the way you're heading is up, then leaned back with perspective,
// and it follows your GPS position. Buildings and hills stay flat. A true 3D map would need a
// different map engine (for example MapLibre), which would mean rebuilding every layer.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  // MapLibre test (stage 1): the map really turns and tilts now. The compass follows the map's own bearing, a tap puts
  // north up, and 3D tilts the map (pitch about 60) instead of the old CSS lean. Two fingers turn and tilt it any time.
  const ML = !!map._ml, PITCH3D = 53;   // stage 4: the drive view's tilt (was 60)
  const store = app.store || { get: k => { try { return mltLS.getItem(k); } catch { return null; } }, set: (k, v) => { try { mltLS.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const body = document.body;
  const HIVIS_KEY = 'myMapHiVis', FACE_KEY = 'myMapFacing';
  const TILT = 35, PERSP = 1000, PIVOT_Y = 0.62;   // 3D lean in degrees, perspective in px, where you sit on screen (share of height)

  // ---------- state ----------
  const st = {
    mode: '2d',          // '2d' or '3d'
    headUp: true,        // in 3D: turn the map so your heading is up (false: north stays up)
    bearing: 0,          // how far the map is turned, degrees clockwise from north (unwrapped, so turns stay smooth)
    face: null,          // which way the phone points, degrees from north, or null when unknown
    faceOn: false,       // compass sensor in use
    gpsHead: null,       // direction of travel from GPS, when moving
    routeHead: null,     // while on a route: the direction of the route line where you are (nav.js), used at any speed
    lastHead: null, lastHeadAt: 0,   // the last direction you were moving, kept while you're stopped
    look: false,         // in 3D: you swiped the map to look around, so it stops following and turning until Recentre
    watch: null, lastFix: null, stage: null, tilt: null, ctlHost: null, saved: null, raf: 0
  };
  const norm = a => ((a % 360) + 360) % 360;
  // move the unwrapped bearing to the target by the shortest turn
  const turnTo = target => { const d = ((norm(target) - norm(st.bearing) + 540) % 360) - 180; st.bearing += d; };

  // ---------- phone compass (device orientation) ----------
  const screenAngle = () => (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (typeof window.orientation === 'number' ? window.orientation : 0);
  let smooth = null;   // low-pass on a unit vector so the needle doesn't jitter
  function gotHeading(h) {
    if (h == null || isNaN(h)) return;
    const r = h * Math.PI / 180, v = [Math.sin(r), Math.cos(r)];
    smooth = smooth ? [smooth[0] * 0.8 + v[0] * 0.2, smooth[1] * 0.8 + v[1] * 0.2] : v;
    st.face = norm(Math.atan2(smooth[0], smooth[1]) * 180 / Math.PI);
    schedule();
    if (faceUsers) { try { document.dispatchEvent(new CustomEvent('mapthis316:face', { detail: st.face })); } catch { } }   // Build 142: Azimuth (azimuth.js) reads the same heading
  }
  function onOrient(e) {
    if (typeof e.webkitCompassHeading === 'number') { gotHeading(e.webkitCompassHeading + screenAngle()); return; }   // iPhone and iPad
    if ((e.absolute || e.type === 'deviceorientationabsolute') && typeof e.alpha === 'number') gotHeading(360 - e.alpha + screenAngle());   // Android
  }
  let listening = false, faceUsers = 0;   // faceUsers: other tools (Azimuth) borrowing the compass while the cone is off
  function listen(on) {
    if (on === listening) return;
    listening = on;
    const f = on ? addEventListener : removeEventListener;
    if ('ondeviceorientationabsolute' in window) f('deviceorientationabsolute', onOrient, true);
    else f('deviceorientation', onOrient, true);
    if (!on) { st.face = null; smooth = null; }
  }
  // must run straight from a tap: iPhone asks permission here
  async function startFacing(quiet) {
    if (!('DeviceOrientationEvent' in window)) { if (!quiet) toast('This browser can\u2019t read the phone\u2019s compass, so only north is shown.', 3600); return false; }
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { if (!quiet) toast('Safari didn\u2019t allow motion and orientation, so only north is shown. Tap the compass to ask again.', 4500); return false; }
      }
    } catch { if (!quiet) toast('The phone\u2019s compass isn\u2019t available here, so only north is shown.', 3600); return false; }
    listen(true); st.faceOn = true; store.set(FACE_KEY, '1'); schedule();
    return true;
  }
  function stopFacing() { if (!faceUsers) listen(false); st.faceOn = false; store.set(FACE_KEY, '0'); schedule(); }
  // Build 142: another tool (Azimuth) borrows this same compass listener instead of adding a second one; on must run straight
  // from a tap (iPhone asks permission there). The compass cone's own switch (FACE_KEY) isn't changed. Give it back with false.
  async function borrowFace(on) {
    if (!on) { if (faceUsers > 0) faceUsers--; if (!faceUsers && !st.faceOn) { listen(false); schedule(); } return true; }
    if (!('DeviceOrientationEvent' in window)) return false;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') return false;
      }
    } catch { return false; }
    faceUsers++; listen(true); schedule();
    return true;
  }

  // ---------- compass and 2D / 3D buttons ----------
  const ViewCtl = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const box = L.DomUtil.create('div', 'leaflet-bar mt-view'); viewBox = box;
      // MJ (Dec 23): a classic compass: a needle in a circle with ticks and N E S W, red north and white south
      box.innerHTML = `<button type="button" id="mtCompass" title="Compass" aria-label="Compass. North is up.">
          <svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true"><circle cx="24" cy="24" r="22.5" class="mt-ring"/>
          <g id="mtFace" style="display:none"><path d="M24 24 15 5.5A20.5 20.5 0 0 1 33 5.5Z" class="mt-cone"/></g>
          <g id="mtNeedle"><path d="M39.9 8.1 36.4 11.6M39.9 39.9 36.4 36.4M8.1 39.9 11.6 36.4M8.1 8.1 11.6 11.6M33.3 3.3 32 6.4M44.7 14.7 41.6 16M44.7 33.3 41.6 32M33.3 44.7 32 41.6M14.7 44.7 16 41.6M3.3 33.3 6.4 32M3.3 14.7 6.4 16M14.7 3.3 16 6.4" class="mt-tick"/>
          <g class="mt-dirs" text-anchor="middle"><text x="24" y="10" class="mt-nl">N</text><text x="41" y="27">E</text><text x="24" y="44">S</text><text x="7" y="27">W</text></g>
          <path d="M24 12 28 24H20Z" class="mt-n"/><path d="M24 36 28 24H20Z" class="mt-s"/><circle cx="24" cy="24" r="1.8" class="mt-hub"/></g></svg></button>
        <button type="button" id="mt3d" title="Switch between a flat 2D map and a 3D drive view" aria-pressed="false">3D</button>`;
      L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
      box.querySelector('#mtCompass').addEventListener('click', compassTap);
      box.querySelector('#mt3d').addEventListener('click', () => setMode(st.mode === '3d' ? '2d' : '3d', true));
      return box;
    }
  });
  let viewBox = null;
  new ViewCtl().addTo(map);
  // MJ (Dec 23): the turn banner covered the compass. While it shows, the compass and 3D buttons (and anything under them)
  // move down to just below it, at whatever height it has (one to three lines), in 2D and in the 3D view.
  function clearBanner() {
    if (!viewBox) return;
    return clearBannerOf(viewBox.closest('.mt-pill') || viewBox);   // Layers, Compass and 3D are one pill now (screen-bar.js): it moves as one
  }
  function clearBannerOf(viewBox) {
    const nt = document.getElementById('navTop'), cur = parseFloat(viewBox.style.marginTop) || 0;
    const show = nt && getComputedStyle(nt).display !== 'none' && nt.offsetHeight > 0;
    if (!show) { if (cur) viewBox.style.marginTop = ''; return; }
    const r = viewBox.getBoundingClientRect(); if (!r.height || !viewBox.offsetHeight) return;   // hidden (Clean Screen while driving): nothing to move
    const k = (r.height / viewBox.offsetHeight) || 1;   // the 3D view scales its controls
    const want = nt.getBoundingClientRect().bottom + 8;
    // set, then measure again: the 3D view's scaled, leaned-back controls don't move one for one (up to 3 tries)
    let m = Math.max(0, Math.round((want - (r.top - cur * k)) / k));
    for (let i = 0; i < 3; i++) {
      viewBox.style.marginTop = m ? m + 'px' : '';
      const off = want - viewBox.getBoundingClientRect().top;
      if (off <= 0.5 && off > -3) break;
      m = Math.max(0, Math.round(m + off / k));
    }
  }
  let ntSeen = null;
  const watchBanner = () => { const nt = document.getElementById('navTop'); if (nt && nt !== ntSeen && typeof ResizeObserver === 'function') { ntSeen = nt; new ResizeObserver(() => requestAnimationFrame(clearBanner)).observe(nt); } requestAnimationFrame(clearBanner); setTimeout(clearBanner, 700); };   // again once the 3D view has settled
  new MutationObserver(watchBanner).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', () => requestAnimationFrame(clearBanner));

  function compassTap() {
    if (ML) {
      if (Math.abs(map.getBearing()) > 0.5) {   // turned by hand or by heading: north up again
        if (st.mode === '3d') { st.headUp = false; st.twist = false; }
        if (camOn()) camSoon(); else map._ml.easeTo({ bearing: 0, duration: 400 }); st.bearing = 0;
        toast(st.mode === '3d' ? '3D view: north is up. Tap the compass again to turn with you.' : 'North is up', 2600); schedule(); return;
      }
      if (st.mode === '3d') { st.headUp = true; st.look = false; st.twist = false; if (app.followMe && app.followMe.follow && !app.followMe.following) app.followMe.follow();
        schedule(); toast('3D view: the way you\u2019re heading is up', 2400); return; }
    }
    if (st.mode === '3d' && st.twist) {   // turned by hand: back to heading-up, following you
      st.twist = false; st.look = false; st.headUp = true; if (app.followMe && app.followMe.follow && !app.followMe.following) app.followMe.follow();
      schedule(); toast('3D view: the way you\u2019re heading is up again', 2400); return;
    }
    if (st.mode === '3d') {
      st.headUp = !st.headUp;
      if (!st.headUp) turnTo(0); else if (heading() != null) turnTo(heading());
      toast(st.headUp ? '3D view: the way you\u2019re heading is up' : '3D view: north is up. Tap the compass again to turn with you.', 3000);
      schedule(); return;
    }
    if (st.faceOn) { stopFacing(); toast('Compass: north only', 2000); return; }
    startFacing(false).then(ok => { if (ok) toast('The blue cone shows which way the phone is facing. Tap again to hide it.', 3400); });
  }

  // ---------- drawing: needle, cone, map turn ----------
  // Friday build (MJ's plan): on a route the view turns with the route line, not the phone, at any speed. Off a route it
  // turns with the way you're moving; stopped (a red light, parked) it keeps the last way you were moving instead of
  // swinging to the phone's compass. The compass is used only before you've moved, or 10 minutes after you stopped.
  function heading() {
    if (st.routeHead != null) return st.routeHead;
    if (st.gpsHead != null) return st.gpsHead;
    if (st.lastHead != null && Date.now() - st.lastHeadAt < 600000) return st.lastHead;
    return st.faceOn ? st.face : null;   // Build 142: a borrowed compass (Azimuth) never turns the 3D view
  }
  function setRouteHead(h) {
    st.routeHead = h == null || isNaN(h) ? null : norm(h);
    if (st.routeHead != null) { st.lastHead = st.routeHead; st.lastHeadAt = Date.now(); }
    schedule();
  }
  function schedule() { if (!st.raf) st.raf = requestAnimationFrame(draw); }
  function draw() {
    st.raf = 0;
    if (st.mode === '3d' && st.headUp && !st.look) { const h = heading(); if (h != null) turnTo(h); }
    if (ML && camOn()) camSoon();   // stage 4: the drive camera turns the map, smoothly (see below)
    const b = ML ? map.getBearing() : st.mode === '3d' ? st.bearing : 0;
    const needle = document.getElementById('mtNeedle'), face = document.getElementById('mtFace'), cbtn = document.getElementById('mtCompass');
    if (needle) needle.setAttribute('transform', `rotate(${(-b).toFixed(1)} 24 24)`);
    const fc = st.faceOn ? st.face : null;   // Build 142: the cone shows only when its own switch is on, not while Azimuth borrows the compass
    if (face) { face.style.display = fc != null ? '' : 'none'; if (fc != null) face.setAttribute('transform', `rotate(${(fc - b).toFixed(1)} 24 24)`); }
    if (cbtn) cbtn.setAttribute('aria-label', st.mode === '3d' && norm(b) > 1 && norm(b) < 359 ? `Compass. North is ${Math.round(norm(-b))} degrees from up. Tap for north up.` : 'Compass. North is up.');
    body.classList.toggle('mt-face', fc != null);
    body.style.setProperty('--mt-face', (fc || 0).toFixed(1) + 'deg');
    body.style.setProperty('--mt-h', (ML ? 0 : b).toFixed(1) + 'deg');   // MapLibre keeps pins and labels upright by itself
    if (st.mode === '3d' && !ML) place3d();
  }
  if (ML) {
    map.on('rotate', schedule);
    // a drag or a twist by hand in 3D: stop following and turning until Recenter or a compass tap
    map.on('dragstart', e => { if (st.mode === '3d' && e.originalEvent) { st.look = true; if (app.followMe && app.followMe.look) app.followMe.look(); } });
    map.on('rotatestart', e => { if (st.mode === '3d' && e.originalEvent) { st.twist = true; st.look = true; if (app.followMe && app.followMe.look) app.followMe.look(); } });
  }
  function enter3dML() {
    if (app.stopModes) { try { app.stopModes(); } catch { } }
    map.closePopup();
    body.classList.add('mt3d', 'mt3d-ml');
    st.look = false; if (app.followMe && app.followMe.on && !app.followMe.following) app.followMe.follow();
    const dot = app.meDot && app.meDot.get();
    cam.want = dot || st.lastFix || map.getCenter(); cam.zoom = Math.max(map.getZoom(), dot || st.lastFix ? 16 : 0); cam.userPitch = null;
    cam.recenter = true; camSoon();
    startFollow();
  }
  function exit3dML() {
    stopFollow(); camStop();
    body.classList.remove('mt3d', 'mt3d-ml');
    st.bearing = 0; st.look = false; st.twist = false;
    cam.want = null; cam.zoom = null; cam.userPitch = null;
    map._ml.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 500 });
    map._flatGoal = performance.now() + 600;   // a move asked for in the meantime carries the flattening on (ml-leaflet.js)
  }

  // ---------- the drive camera (MapLibre, stage 4) ----------
  // In the 3D view the map follows you with one smooth camera move per GPS fix: it glides at an even speed from where it is
  // to the new fix over about the time between fixes, so at one fix a second it never stops and starts, and it turns
  // toward the new heading over the same time instead of jumping. Your blue dot glides with it (index.html's showMe asks
  // here), sitting low on the screen (padding at the top) so more of the road ahead shows. Nothing runs between moves:
  // parked, with the same fix (or GPS wander of a few metres) coming in, the map doesn't move or redraw. A finger on the
  // map, a drag or a twist stops it until Recentre (or turn-by-turn's own snap back); a pinch or tilt by you is kept.
  const cam = { want: null, zoom: null, userPitch: null, recenter: false, fresh: false, raf: 0, lastAt: 0, dt: 1000, pad: null, padDirty: true,
    dotFrom: null, dotTo: null, t0: 0, dur: 0, issuing: false, easing: false, last: null };
  function camOn() { return ML && st.mode === '3d' && !st.look; }
  function camSoon() { if (ML && !cam.raf) cam.raf = requestAnimationFrame(camStep); }
  function camStop() { if (cam.raf) cancelAnimationFrame(cam.raf); cam.raf = 0; cam.dotTo = null; }
  // where you sit: lower on the screen while navigating (above the driving panel), the middle of the map part sideways
  function camPad() {
    const s = map.getSize(), W = s.x || innerWidth, H = s.y || innerHeight;
    const py = H * (body.classList.contains('navigating') ? 0.66 : PIVOT_Y), px = app.landscape && app.landscape.pivotX ? app.landscape.pivotX(W) : W / 2;
    return { top: Math.round(Math.max(0, 2 * py - H)), bottom: Math.round(Math.max(0, H - 2 * py)), left: Math.round(Math.max(0, 2 * px - W)), right: Math.round(Math.max(0, W - 2 * px)) };
  }
  // the dot's spot from showMe (already held to the route line while navigating): true when the camera moves the dot
  window.MT_DOTCAM = (ll, acc) => {
    if (!camOn() || !app.meDot || !app.meDot.get() || (app.followMe && app.followMe.touching)) return false;   // a finger on the map: the dot moves as usual
    ll = L.latLng(ll);
    if (cam.want) {
      const d = cam.want.distanceTo(ll);
      if (d < 0.5) return true;                                                          // the same fix through another listener
      if (st.speed != null && st.speed < 0.7 && d < Math.min(8, Math.max(3, (acc || 0) * 0.5))) return true;   // parked: GPS wander
    }
    const now = performance.now();
    if (cam.lastAt) { const g = now - cam.lastAt; cam.dt = g > 2500 ? 1000 : cam.dt * 0.6 + g * 0.4; }
    cam.lastAt = now; cam.want = ll; cam.fresh = true; camSoon();
    return true;
  };
  function camStep() {
    cam.raf = 0;
    if (!camOn() || (app.followMe && app.followMe.touching)) return;
    const m = map._ml, now = performance.now();
    const h = st.headUp ? heading() : 0, b0 = m.getBearing();
    const tgt = cam.want || map.getCenter();
    const L0 = cam.last, fresh = cam.fresh, rec = cam.recenter;
    // the padding is measured again on a new fix or a relayout only (this runs on every frame the map turns)
    if (!cam.pad || fresh || rec || cam.padDirty) { cam.pad = camPad(); cam.padDirty = false; }
    const want = { lat: tgt.lat, lng: tgt.lng, bearing: h != null ? norm(h) : L0 ? L0.bearing : norm(b0), zoom: cam.zoom != null ? map._mlZ(cam.zoom) : m.getZoom(),
      pitch: cam.userPitch != null ? cam.userPitch : PITCH3D, pad: cam.pad };
    cam.fresh = false; cam.recenter = false;
    const padKey = p => [p.top, p.bottom, p.left, p.right].join(',');
    const bd = L0 ? Math.abs(((want.bearing - L0.bearing + 540) % 360) - 180) : 999;
    const zCh = !L0 || Math.abs(want.zoom - L0.zoom) > 0.01, pCh = !L0 || Math.abs(want.pitch - L0.pitch) > 0.5 || padKey(want.pad) !== padKey(L0.pad);
    if (!fresh && !rec && L0 && bd < 1 && !zCh && !pCh && Math.abs(want.lat - L0.lat) < 1e-9 && Math.abs(want.lng - L0.lng) < 1e-9) return;   // nothing new
    // how long: about the time to the next fix when moving (a little longer, so it never waits), else a short settle
    const left = Math.max(0, cam.t0 + cam.dur - now);
    let dur = fresh ? Math.max(350, Math.min(1600, cam.dt * 1.15)) : Math.max(left, 300);
    if (rec) dur = 800;
    if (zCh && !fresh) dur = Math.max(dur, 700);
    if (pCh && (!L0 || L0.pitch !== want.pitch)) dur = Math.max(dur, 600);
    const lin = fresh && !rec;
    // the dot glides with the camera from where it shows now
    const dot = app.meDot && app.meDot.get();
    if (dot) { cam.dotFrom = L.latLng(dot); cam.dotTo = L.latLng(want.lat, want.lng); cam.t0 = now; cam.dur = dur; }
    cam.last = want;
    cam.issuing = true;
    const o = { center: [want.lng, want.lat], bearing: want.bearing, zoom: want.zoom, pitch: want.pitch, padding: want.pad, duration: dur };
    if (lin) o.easing = k => k;   // an even speed from fix to fix
    try { m.easeTo(o); }
    finally { cam.issuing = false; }
    cam.easing = true;
  }
  if (ML) {
    // the dot, on every frame of a camera move
    map._ml.on('move', () => {
      if (!cam.dotTo || !app.meDot) return;
      if (!camOn()) { cam.dotTo = null; return; }
      const k = Math.min(1, (performance.now() - cam.t0) / (cam.dur || 1)), a = cam.dotFrom, b = cam.dotTo;
      app.meDot.set(L.latLng(a.lat + (b.lat - a.lat) * k, a.lng + (b.lng - a.lng) * k));
      if (k >= 1) cam.dotTo = null;
    });
    map._ml.on('moveend', () => { if (!cam.issuing) { cam.easing = false; if (cam.dotTo && app.meDot && camOn() && performance.now() >= cam.t0 + cam.dur - 20) { app.meDot.set(cam.dotTo); cam.dotTo = null; } } });
    // a pinch or two-finger tilt by you stays (the drive camera keeps your zoom and tilt until turn-by-turn sets the zoom again)
    map._ml.on('zoomend', e => { if (e && e.originalEvent && st.mode === '3d') { cam.zoom = map.getZoom(); if (cam.last) cam.last.zoom = map._ml.getZoom(); } });
    map._ml.on('pitchend', e => { if (e && e.originalEvent && st.mode === '3d') { cam.userPitch = map._ml.getPitch(); if (cam.last) cam.last.pitch = cam.userPitch; } });
  }
  // turn-by-turn's zoom (nav.js): true when the drive camera takes it
  function camZoom(z) { if (!camOn()) return false; cam.zoom = z; camSoon(); return true; }

  // ---------- 3D drive view ----------
  // The map element is made into a big square, turned under a leaned-back frame. Map controls are lifted into a
  // flat layer on top so the buttons stay square and tappable.
  function geom() {
    const W = innerWidth, H = innerHeight, px = app.landscape && app.landscape.pivotX ? app.landscape.pivotX(W) : W / 2, py = H * PIVOT_Y;   // Build 132: sideways while navigating, the middle of the map part
    const c = Math.cos(TILT * Math.PI / 180), s = Math.sin(TILT * Math.PI / 180);
    const upScr = py, downScr = H - py;
    const up = Math.min(2400, upScr * PERSP / Math.max(80, PERSP * c - upScr * s) * 1.12);   // how far ahead the frame reaches, in map pixels
    const down = downScr * PERSP / (PERSP * c + downScr * s) * 1.25;
    const half = Math.max(px, W - px) * (PERSP + up * s) / PERSP * 1.1;
    const side = Math.min(3200, Math.ceil(2 * Math.hypot(half, Math.max(up, down))));
    return { W, H, px, py, up, down, half, side };
  }
  function enter3d() {
    if (ML) return enter3dML();
    const el = map.getContainer(), g = geom();
    if (app.stopModes) { try { app.stopModes(); } catch { } }
    map.closePopup();
    st.saved = { style: el.getAttribute('style'), parent: el.parentNode, next: el.nextSibling,
      drag: map.dragging.enabled(), box: map.boxZoom.enabled(), tz: map.options.touchZoom, sw: map.options.scrollWheelZoom, dc: map.options.doubleClickZoom, center: map.getCenter() };
    // flat layer for the controls
    const host = document.createElement('div');
    host.id = 'mtCtl';
    host.className = [...el.classList].filter(c => /^leaflet-(container|touch|retina|fade-anim|safari|touch-zoom)$/.test(c)).join(' ');
    st.saved.parent.insertBefore(host, el);
    host.appendChild(map._controlContainer);
    // the leaned-back stage
    const stage = document.createElement('div'); stage.id = 'mtStage';
    const tilt = document.createElement('div'); tilt.id = 'mtTilt';
    stage.appendChild(tilt); st.saved.parent.insertBefore(stage, host); tilt.appendChild(el);
    Object.assign(st, { stage, tilt, ctlHost: host });
    map.dragging.disable(); map.boxZoom.disable();
    map.options.touchZoom = 'center'; map.options.scrollWheelZoom = map.options.scrollWheelZoom ? 'center' : false; map.options.doubleClickZoom = map.options.doubleClickZoom ? 'center' : false;
    body.classList.add('mt3d');
    layout3d(g, true);
    st.look = false; if (app.followMe && app.followMe.on && !app.followMe.following) app.followMe.follow();   // the drive view starts on you
    if (st.lastFix) map.setView(st.lastFix, Math.max(map.getZoom(), 16), { animate: false });
    startFollow();
  }
  function layout3d(g, first) {
    g = g || geom();
    const el = map.getContainer(), big = body.classList.contains('bigmap') ? 1.2 : 1, size = g.side / big;
    Object.assign(st.stage.style, { perspective: PERSP + 'px', perspectiveOrigin: `${g.px}px ${g.py}px` });
    Object.assign(st.tilt.style, { left: (g.px - g.half) + 'px', top: (g.py - g.up) + 'px', width: (2 * g.half) + 'px', height: (g.up + g.down) + 'px',
      transformOrigin: `${g.half}px ${g.up}px`, transform: `rotateX(${TILT}deg)` });
    el.style.cssText = `position:absolute; inset:auto; left:${g.half - size / 2}px; top:${g.up - size / 2}px; width:${size}px; height:${size}px; transform-origin:50% 50%;`;
    const c = map.getCenter();
    map.invalidateSize({ pan: false, animate: false });
    map.setView(c, map.getZoom(), { animate: false });
    st.size = size; st.big = big;
    if (first) { el.style.transition = 'none'; place3d(); void el.offsetWidth; el.style.transition = ''; }
  }
  function place3d() {
    const el = map.getContainer();
    el.style.transform = `${st.big > 1 ? 'scale(1.2) ' : ''}rotate(${(-st.bearing).toFixed(2)}deg)`;
  }
  function exit3d() {
    if (ML) return exit3dML();
    const el = map.getContainer(), s = st.saved;
    stopFollow();
    const c = map.getCenter();
    body.classList.remove('mt3d');
    if (s.style == null) el.removeAttribute('style'); else el.setAttribute('style', s.style);
    s.parent.insertBefore(el, st.stage);
    el.appendChild(map._controlContainer);
    st.stage.remove(); st.ctlHost.remove();
    Object.assign(st, { stage: null, tilt: null, ctlHost: null });
    map.options.touchZoom = s.tz; map.options.scrollWheelZoom = s.sw; map.options.doubleClickZoom = s.dc;
    if (s.drag) map.dragging.enable(); if (s.box) map.boxZoom.enable();
    st.bearing = 0; st.look = false;
    map.invalidateSize({ pan: false, animate: false });
    // not a trip somewhere else: following carries on in 2D if it was on
    const go = () => map.setView(c, map.getZoom(), { animate: false });
    if (app.followMe) app.followMe.self(go); else go();
  }
  // ---------- swipe to look around in 3D (MJ, Dec 25) ----------
  // One finger moves the map under the leaned-back view, whichever way it's turned. It stops following and turning until
  // Recentre, or until turn-by-turn goes back by itself (nav.js). Listens for moves only while a finger is down.
  const sw = { id: null, x: 0, y: 0, dx: 0, dy: 0, on: false, raf: 0 };
  function swPan() {
    sw.raf = 0; if (!sw.dx && !sw.dy) return;
    const k = 1 / (st.big || 1), x = sw.dx * k, y = sw.dy * k / Math.cos(TILT * Math.PI / 180), r = st.bearing * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    sw.dx = sw.dy = 0;
    map._rawPanBy(L.point(-(x * c - y * s), -(x * s + y * c)).round()); map.fire('move');
  }
  function swMove(e) {
    if (e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.on) {
      if (Math.hypot(dx, dy) < 8) return;
      sw.on = true; st.look = true; map._stop(); map.fire('movestart'); if (app.followMe) app.followMe.look();
    }
    sw.dx += dx; sw.dy += dy; sw.x = e.clientX; sw.y = e.clientY;
    if (!sw.raf) sw.raf = requestAnimationFrame(swPan);
  }
  function swEnd(e) {
    if (e && e.pointerId !== sw.id) return;
    removeEventListener('pointermove', swMove, true); removeEventListener('pointerup', swEnd, true); removeEventListener('pointercancel', swEnd, true);
    if (sw.on) {
      cancelAnimationFrame(sw.raf); swPan(); map.fire('moveend');
      if (e && e.pointerType === 'mouse') { const eat = ev => ev.stopPropagation(); addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 50); }
    }
    sw.id = null; sw.on = false; sw.raf = 0;
  }
  map.getContainer().addEventListener('pointerdown', e => {
    if (ML) return;   // MapLibre drags, turns and tilts the map itself
    if (sw.id != null) { swEnd(); if (!e.isPrimary) return; }   // a second finger: that's a pinch
    if (st.mode !== '3d' || !e.isPrimary || e.button || e.target.closest('.leaflet-popup, .leaflet-control')) return;
    Object.assign(sw, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false });
    addEventListener('pointermove', swMove, true); addEventListener('pointerup', swEnd, true); addEventListener('pointercancel', swEnd, true);
  }, { capture: true, passive: true });
  // ---------- two-finger turn in the drive view (Build I-1, MJ: map rotation) ----------
  // Twist two fingers to turn the leaned-back map by hand; the compass needle keeps pointing north. Tap the compass to
  // go back to heading-up (and again for north up), or Recenter. Only in the 3D drive view, where the map is already
  // drawn turned: the flat 2D map stays north up (see the build report).
  const tw = new Map(); let twA = null, twOn = false;
  const twAng = () => { const [a, b] = [...tw.values()]; return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; };
  function twMove(e) {
    if (!tw.has(e.pointerId)) return;
    tw.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tw.size !== 2 || st.mode !== '3d') return;
    const a = twAng(); if (twA == null) { twA = a; return; }
    let d = a - twA; d = ((d + 540) % 360) - 180;
    if (!twOn && Math.abs(d) < 8) return;   // a pinch moves the angle a little: only a clear twist turns the map
    if (!twOn) { twOn = true; st.twist = true; st.look = true; if (app.followMe && app.followMe.look) app.followMe.look(); }
    st.bearing -= d; twA = a; schedule();
  }
  function twEnd(e) { tw.delete(e.pointerId); twA = null; if (!tw.size) { removeEventListener('pointermove', twMove, true); removeEventListener('pointerup', twEnd, true); removeEventListener('pointercancel', twEnd, true); } }
  map.getContainer().addEventListener('pointerdown', e => {
    if (ML) return;   // MapLibre drags, turns and tilts the map itself
    if (st.mode !== '3d' || e.pointerType === 'mouse' || e.target.closest('.leaflet-popup, .leaflet-control')) return;
    if (!tw.size) { twOn = false; addEventListener('pointermove', twMove, true); addEventListener('pointerup', twEnd, true); addEventListener('pointercancel', twEnd, true); }
    tw.set(e.pointerId, { x: e.clientX, y: e.clientY }); twA = null;
  }, { capture: true, passive: true });
  // Recentre, Locate or turn-by-turn following again
  document.addEventListener('mapthis316:follow', () => {
    if (!st.look || !app.followMe || !app.followMe.following) return;
    st.look = false; st.twist = false;
    if (st.mode === '3d' && ML) { const dot = app.meDot && app.meDot.get(); cam.want = dot || st.lastFix || cam.want; cam.recenter = true; camSoon(); schedule(); return; }
    if (st.mode === '3d') { if (st.lastFix) map.setView(st.lastFix, map.getZoom(), { animate: true, duration: 0.8 }); schedule(); }
  });
  function setMode(m, fromTap) {
    if (m === st.mode) return;
    const b = document.getElementById('mt3d');
    if (m === '3d') {
      st.mode = '3d'; st.headUp = true; enter3d();
      if (fromTap && !st.faceOn) startFacing(true);   // the tap lets iPhone ask for the compass
      toast('3D drive view: the map follows you, turned the way you\u2019re heading. Swipe to look around. Tap 2D for the flat map.', 3800);
    } else {
      st.mode = '2d'; exit3d();
      toast('2D map: north up. Drag and tap the map as usual.', 2600);
    }
    if (b) { b.textContent = st.mode === '3d' ? '2D' : '3D'; b.setAttribute('aria-pressed', st.mode === '3d'); b.title = st.mode === '3d' ? 'Back to the flat 2D map' : 'Switch to the 3D drive view'; }
    const db = document.getElementById('mtDrive3d'); if (db) db.textContent = st.mode === '3d' ? 'Back to 2D' : 'Drive View (3D)';
    schedule();
  }
  addEventListener('resize', () => { if (st.mode === '3d' && !ML) { layout3d(); schedule(); } });
  addEventListener('orientationchange', () => setTimeout(() => { if (st.mode === '3d' && !ML) { layout3d(); schedule(); } }, 300));

  // follow the GPS while in 3D
  function onFix(pos) {
    const c = pos.coords, ll = L.latLng(c.latitude, c.longitude);
    st.lastFix = ll; st.speed = typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null;
    if (app.showMe) { try { app.showMe(ll, c.accuracy); } catch { } }
    st.gpsHead = (typeof c.speed === 'number' && c.speed > 2 && typeof c.heading === 'number' && !isNaN(c.heading) && (c.accuracy == null || c.accuracy <= 40)) ? c.heading : null;
    if (st.gpsHead != null) { st.lastHead = st.gpsHead; st.lastHeadAt = Date.now(); }
    if (st.mode === '3d' && !st.look && !(app.followMe && app.followMe.touching)) {
      if (ML) camSoon();   // the drive camera (showMe above gave it the fix)
      else map.setView(ll, map.getZoom(), { animate: true, duration: 0.8 });
    }
    schedule();
  }
  function onFixErr(e) {
    if (e && e.code === 1) toast(app.inClaude ? 'Location can\u2019t be used inside Claude. The 3D view follows you at your GitHub Pages address.' : 'Location permission is off, so the 3D view can\u2019t follow you. It still turns with the compass.', 4500);
  }
  function startFollow() {
    if (!navigator.geolocation || st.watch != null) return;
    try { st.watch = navigator.geolocation.watchPosition(onFix, onFixErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); } catch { }
  }
  function stopFollow() { if (st.watch != null) { try { navigator.geolocation.clearWatch(st.watch); } catch { } } st.watch = null; st.gpsHead = null; }

  // "Drive View (3D)" in the directions panel: the panel hides in 3D and the picked route stays on the map
  function placeDriveBtn() {
    const da = document.querySelector('#dirbar .da');
    if (!da || document.getElementById('mtDrive3d')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'mtDrive3d'; b.textContent = 'Drive View (3D)';
    b.addEventListener('click', () => setMode(st.mode === '3d' ? '2d' : '3d', true));
    da.insertBefore(b, da.firstChild.nextSibling);
  }

  // ---------- high-visibility colours, at night only (MJ, Dec 18) ----------
  // The switch is remembered as before (myMapHiVis), but the stronger colours (body.hivis) show only while the map is
  // dark: after sunset with Night mode on auto, or with Night mode set to always dark. In daylight the normal colours show.
  let hvOn = false;
  const hv = document.createElement('button');
  hv.type = 'button'; hv.id = 'hivisBtn'; hv.setAttribute('aria-pressed', 'false');
  hv.title = 'Stronger colors and outlines, shown only at night when the map is dark';
  hv.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 15h18" stroke="#000" stroke-width="8" stroke-linecap="round"/><path d="M3 15h18" stroke="#00e5ff" stroke-width="4.5" stroke-linecap="round"/><path d="M12 3 19 10H5Z" fill="#ffea00" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg></span>High-Visibility Colors at Night';
  hv.addEventListener('click', e => { e.stopPropagation(); setHiVis(!hvOn, true); });
  function syncHiVis() { const want = hvOn && body.classList.contains('dark'); if (body.classList.contains('hivis') !== want) body.classList.toggle('hivis', want); }
  new MutationObserver(syncHiVis).observe(body, { attributes: true, attributeFilter: ['class'] });
  function setHiVis(on, say) {
    hvOn = on; store.set(HIVIS_KEY, on ? '1' : '0'); hv.setAttribute('aria-pressed', on); syncHiVis();
    if (say) toast(on ? (body.classList.contains('dark') ? 'High-visibility colors on for night' : 'High-visibility colors on. They show at night, when the map goes dark.') : 'High-visibility colors off', 2800);
  }
  function placeHiVis() {
    const night = document.getElementById('nightBtn');
    if (!night || document.getElementById('hivisBtn')) return;
    night.parentNode.insertBefore(hv, night.nextSibling);
  }
  // High-Visibility Strength (MJ, Friday build): a slider right under the switch. 100% is the old strength; it starts at 88%
  // (12% softer). It's a label, so the A to Z sort in Screen & Battery keeps it straight after the switch.
  const STR_KEY = 'myMapHiVisStr', STR_DEF = 88;
  let hvStr = (() => { const v = parseInt(store.get(STR_KEY), 10); return isFinite(v) ? Math.min(100, Math.max(0, v)) : STR_DEF; })();
  const str = document.createElement('label');
  str.id = 'hivisStr';
  str.innerHTML = '<span class="hv-t">High-Visibility Strength</span><output aria-hidden="true"></output><input type="range" min="0" max="100" step="2" aria-label="High-visibility strength">'
    + '<small class="mh">How strong the night high-visibility colors are. Slide left for softer colors that are easier on the eyes, right for colors that stand out more.</small>';
  const strIn = str.querySelector('input'), strOut = str.querySelector('output');
  ['click', 'pointerdown'].forEach(ev => str.addEventListener(ev, e => e.stopPropagation()));
  function setStr(v, save) {
    hvStr = Math.min(100, Math.max(0, Math.round(+v || 0)));
    body.style.setProperty('--hv', (hvStr / 100).toFixed(2));
    strIn.value = String(hvStr); strOut.textContent = hvStr + '%';
    if (save) store.set(STR_KEY, String(hvStr));
  }
  strIn.addEventListener('input', () => setStr(strIn.value, false));
  strIn.addEventListener('change', () => setStr(strIn.value, true));
  setStr(hvStr, false);
  function placeStr() { if (hv.parentNode && str.previousElementSibling !== hv) hv.after(str); str.hidden = hv.hidden; }
  { const mo = new MutationObserver(() => placeStr()); ['menu'].forEach(id => { const e = document.getElementById(id); if (e) mo.observe(e, { childList: true, subtree: true }); });
    const lm = document.querySelector('.layers .lmenu'); if (lm) mo.observe(lm, { childList: true, subtree: true }); }

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  .mt-view { display:flex; flex-direction:column; background:var(--bg, #fff); }
  .mt-view button { width:44px; height:44px; border:0; padding:0; background:var(--bg, #fff); color:var(--ink, #202124); display:grid; place-items:center; cursor:pointer; }
  .mt-view button + button { border-top:1px solid var(--line, #dadce0); font:800 14px/1 system-ui, sans-serif; letter-spacing:.3px; }
  .mt-view #mt3d[aria-pressed="true"] { color:var(--blue, #1a73e8); }
  .mt-view .mt-ring { fill:#fff; stroke:#6b7280; stroke-width:1.5; }
  .mt-view .mt-tick { stroke:#6b7280; stroke-width:1.5; fill:none; }
  .mt-view .mt-dirs { font:700 8px/1 system-ui, sans-serif; fill:#111; } .mt-view .mt-dirs .mt-nl { fill:#e0362c; }
  .mt-view .mt-n { fill:#e0362c; } .mt-view .mt-s { fill:#fff; stroke:#6b7280; stroke-width:1; } .mt-view .mt-hub { fill:#fff; stroke:#6b7280; stroke-width:1; }
  body.dark .mt-view .mt-dirs { fill:#e8eaed; } body.dark .mt-view .mt-dirs .mt-nl { fill:#ff6b5e; } body.dark .mt-view .mt-tick { stroke:#9aa0a6; }
  .mt-view .mt-cone { fill:rgba(26,115,232,.35); }
  #mtNeedle, #mtFace { transition:transform .3s; }
  body.dark .mt-view .mt-ring { fill:#303134; stroke:#9aa0a6; } body.dark .mt-view .mt-hub { fill:#303134; } body.dark .mt-view .mt-cone { fill:rgba(138,180,248,.4); }
  body.dark .mt-view button + button { border-top-color:#3c4043; }
  #dirbar #mtDrive3d { border:1px solid var(--line, #dadce0); border-radius:16px; background:var(--bg, #fff); color:var(--blue, #1a73e8); padding:6px 12px; font-size:14px; margin:0 6px 0 0; }
  /* which way the phone faces, on the blue location dot */
  body.mt-face .me-dot::before { content:''; position:absolute; left:calc(50% - 11px); bottom:50%; width:0; height:0; border-left:11px solid transparent; border-right:11px solid transparent;
    border-bottom:30px solid rgba(26,115,232,.42); transform-origin:50% 100%; transform:rotate(var(--mt-face, 0deg)); pointer-events:none; }
  /* 3D drive view */
  #mtStage { position:absolute; inset:0; overflow:hidden; background:linear-gradient(#cfe3f5, #eef2f6 45%); }
  body.dark #mtStage { background:linear-gradient(#0b1220, #1b1c1e 45%); }
  body.dark #mtTilt { background:#1b1c1e; }
  #mtTilt { position:absolute; overflow:hidden; }
  body.mt3d #map { transition:transform .6s linear; will-change:transform; touch-action:none; }
  #mtCtl { position:absolute; inset:0; pointer-events:none; background:transparent !important; outline:0; overflow:visible; }
  body.bigmap #mtCtl { right:auto; bottom:auto; width:calc(100% / 1.2); height:calc(100% / 1.2); transform:scale(1.2); transform-origin:0 0; }
  body.mt3d #dirbar { display:none; }
  /* keep labels and tags upright while the map turns */
  body.mt3d .leaflet-marker-icon .lbb, body.mt3d .leaflet-marker-icon .glbl, body.mt3d .leaflet-marker-icon .wtbadge, body.mt3d .leaflet-marker-icon .atpin, body.mt3d .leaflet-marker-icon .rchk,
  body.mt3d .rlabel span, body.mt3d .wxmk span, body.mt3d .scpin, body.mt3d .gpin, body.mt3d .tpn, body.mt3d .lcb-pin svg, body.mt3d .marker-cluster > div, body.mt3d .pin svg, body.mt3d .bpin svg { transform:rotate(var(--mt-h, 0deg)); }
  body.mt3d .gpin { display:inline-block; } body.mt3d .tpn { transform-origin:50% 50%; }
  body.mt3d .pin svg, body.mt3d .bpin svg { transform-origin:50% 100%; } body.mt3d .lcb-pin svg { transform-origin:50% 90%; }
  body.mt3d .leaflet-popup-content-wrapper { transform:rotate(var(--mt-h, 0deg)); transform-origin:50% 100%; } body.mt3d .leaflet-popup-tip-container { visibility:hidden; }

  /* ---- high-visibility colours: day ---- */
  body.hivis:not(.dark):not(.base-satellite) .leaflet-tile-pane { filter:contrast(1.12) saturate(1.35); }
  body.hivis path.mt-rt-case { stroke:#000; stroke-width:13px; stroke-opacity:.9; }
  body.hivis path.mt-rt-sel { stroke-width:8px; }
  body.hivis path.mt-rt-alt { stroke-opacity:.75; stroke-width:6px; }
  body.hivis .lbb, body.hivis .wtbadge, body.hivis .rchk { border-color:#fff; box-shadow:0 0 0 1.5px #000, 0 2px 5px rgba(0,0,0,.6); font-size:12.5px; }
  body.hivis .lbb.low, body.hivis .wtbadge { background:#e00000; }
  body.hivis .rchk { background:#e00000; } body.hivis .rchk.amber { background:#ffab00; color:#000; }
  body.hivis .atpin { box-shadow:0 0 0 1.5px #000, 0 1px 4px rgba(0,0,0,.55); }
  body.hivis .pin svg, body.hivis .bpin svg { filter:drop-shadow(0 0 1px #000) drop-shadow(0 1px 2px rgba(0,0,0,.55)); }
  body.hivis .lcb-pin svg { transform-origin:50% 90%; transform:scale(1.3); overflow:visible; }
  body.hivis.mt3d .lcb-pin svg { transform:rotate(var(--mt-h, 0deg)) scale(1.3); }
  body.hivis .lcb-pin svg path:first-child { stroke:#000; stroke-width:2.2px; }
  body.hivis .me-dot { box-shadow:0 0 0 2px #000, 0 0 0 8px rgba(26,115,232,.3); }
  body.hivis .marker-cluster.lcb-cluster div { box-shadow:0 0 0 2px #000; }

  /* ---- high-visibility colours: night ----
     MJ (Friday build): toned down for phones. Fewer, softer colors that don't clash (routes in soft blue, green and amber,
     warnings in one soft red and one amber), lighter glows, and a strength set by the High-Visibility Strength slider
     (--hv, 0 to 1; 1 is the old strength, and it starts 12% softer). Text stays dark on light tags or white on dark. */
  body.dark.hivis:not(.base-satellite):not(.base-truck) .leaflet-tile-pane { filter:invert(1) hue-rotate(180deg) brightness(calc(.92 + .1 * var(--hv, .88))) contrast(calc(.9 + .32 * var(--hv, .88))) saturate(calc(.55 + .75 * var(--hv, .88))); }
  body.dark.hivis.base-satellite .leaflet-tile-pane { filter:brightness(calc(.7 + .12 * var(--hv, .88))) contrast(calc(1 + .15 * var(--hv, .88))); }
  body.dark.hivis path.mt-rc0, body.dark.hivis path.mt-rc3 { stroke:#6fb3f2; } body.dark.hivis path.mt-rc1, body.dark.hivis path.mt-rc4 { stroke:#6cc79a; } body.dark.hivis path.mt-rc2 { stroke:#e5b567; }
  body.dark.hivis path.mt-rt-case { stroke:#000; stroke-opacity:calc(.55 + .45 * var(--hv, .88)); }
  body.dark.hivis .lbb { background:#6b7d87; }
  body.dark.hivis .lbb.low, body.dark.hivis .wtbadge, body.dark.hivis .rchk { background:#e2504f; }
  body.dark.hivis .rchk.amber { background:#e5b567; color:#000; }
  body.dark.hivis .lbb, body.dark.hivis .wtbadge, body.dark.hivis .rchk, body.dark.hivis .atpin { box-shadow:0 0 0 1.5px #000, 0 0 calc(6px * var(--hv, .88)) rgba(255,255,255,calc(.4 * var(--hv, .88))); }
  body.dark.hivis .pin svg, body.dark.hivis .bpin svg { filter:drop-shadow(0 0 1px #fff) drop-shadow(0 0 calc(3px * var(--hv, .88)) rgba(255,255,255,calc(.35 * var(--hv, .88)))); }
  body.dark.hivis .lcb-pin svg path:first-child { stroke:#fff; stroke-width:2px; }
  body.dark.hivis .lcb-pin svg { filter:drop-shadow(0 0 calc(2px * var(--hv, .88)) rgba(255,255,255,calc(.45 * var(--hv, .88)))); }
  body.dark.hivis .lcb-pin svg path[fill="#d50000"] { fill:#e2504f; } body.dark.hivis .lcb-pin svg path[fill="#ff6d00"] { fill:#e5894a; }
  body.dark.hivis .lcb-pin svg path[fill="#ffc400"] { fill:#e5b567; } body.dark.hivis .lcb-pin svg path[fill="#757575"] { fill:#b8c2c8; }
  body.dark.hivis .me-dot { background:#5aa6ef; box-shadow:0 0 0 2px #000, 0 0 0 7px rgba(90,166,239,.3), 0 0 calc(10px * var(--hv, .88)) rgba(90,166,239,calc(.6 * var(--hv, .88))); }
  body.dark.hivis .start-dot { background:#6cc79a; }
  body.dark.hivis .glbl { background:#262626; color:#fff; }
  /* High-Visibility Strength slider, right under its switch */
  #hivisStr { display:flex; flex-wrap:wrap; align-items:center; gap:4px 10px; padding:4px 10px 6px; font-size:14px; }
  #hivisStr .hv-t { flex:1; min-width:120px; }
  #hivisStr output { font:700 13px/1 system-ui, sans-serif; color:var(--blue, #1a73e8); min-width:38px; text-align:right; }
  #hivisStr input[type=range] { flex:1 1 100%; width:100%; min-height:32px; margin:0; accent-color:var(--blue, #1a73e8); }
  #hivisStr .mh { flex:1 1 100%; }
  #hivisStr[hidden] { display:none; }
  `;
  document.head.appendChild(css);

  // ---- neon blue water on the street map ----
  // An SVG filter finds the street map's light blue water (about #aad3df: bluer than it is red, and bright) and paints it a
  // neon blue (it also has to be bluer than it is green, so sports pitches stay green), leaving land, roads and labels alone. Each mode gets its own starting colour, picked so that it comes out
  // neon blue after that mode's own day or night colour change on the tile layer.
  const WATER = { mtWaterA: '#00a8ff', mtWaterB: '#2da5f5', mtWaterC: '#0096ff', mtWaterNA: '#00a8ff', mtWaterNC: '#0096ff' };
  // Night only (MJ, Dec 18): the street map's blue water labels (lake, pond, river and stream names, about #4d80b3) are
  // painted so they come out white with a thin dark edge round every letter after the night colour change, which turns
  // black into white and white into near black. Day labels are left as they are.
  const NIGHT_LABELS = `
    <feColorMatrix in="SourceGraphic" type="matrix" result="lb" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -14 0 14 0 -3.2"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="lg" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -14 0 0 9"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="lh" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 14 0 0 -3.6"/>
    <feComposite in="lb" in2="lg" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="l1"/>
    <feComposite in="l1" in2="lh" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="lmask"/>
    <feMorphology in="lmask" operator="dilate" radius="1.3" result="lhalo"/>
    <feFlood flood-color="#fff" result="white"/><feComposite in="white" in2="lhalo" operator="in" result="halo"/>
    <feFlood flood-color="#000" result="black"/><feComposite in="black" in2="lmask" operator="in" result="ltext"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="gr1" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -14 14 0 0 -2.1"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="gb1" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 14 -14 0 -2.1"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="gd1" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -14 0 0 9.1"/>
    <feComposite in="gr1" in2="gb1" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="g1"/>
    <feComposite in="g1" in2="gd1" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="gmask"/>
    <feMorphology in="gmask" operator="dilate" radius="0.8" result="ghalo0"/>
    <feComposite in="black" in2="ghalo0" operator="in" result="ghalo"/>
    <feComposite in="SourceGraphic" in2="gmask" operator="in" result="gtext"/>`;
  // ...and the green labels of wildlife refuges, conservation land, parks and nature reserves (about #008000) keep their
  // colour but get a white edge round every letter, at night only (painted black here, which the night change turns white)
  const wsvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  wsvg.setAttribute('aria-hidden', 'true'); wsvg.setAttribute('width', '0'); wsvg.setAttribute('height', '0');
  wsvg.style.cssText = 'position:absolute; width:0; height:0; overflow:hidden;';
  wsvg.innerHTML = '<defs>' + Object.entries(WATER).map(([id, c]) => `<filter id="${id}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
    <feColorMatrix in="SourceGraphic" type="matrix" result="br" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -12 0 12 0 -1.4"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="gr" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 12 0 0 -8.9"/>
    <feColorMatrix in="SourceGraphic" type="matrix" result="bg" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -12 12 0 0.8"/>
    <feComposite in="br" in2="gr" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="m1"/>
    <feComposite in="m1" in2="bg" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="mask"/>
    <feFlood flood-color="${c}" result="neon"/>
    <feComposite in="neon" in2="mask" operator="in" result="water"/>
    <feComposite in="water" in2="SourceGraphic" operator="in" result="wcut"/>${id.startsWith('mtWaterN') ? NIGHT_LABELS : ''}
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="wcut"/>${id.startsWith('mtWaterN') ? '<feMergeNode in="halo"/><feMergeNode in="ltext"/><feMergeNode in="ghalo"/><feMergeNode in="gtext"/>' : ''}</feMerge></filter>`).join('') + '</defs>';
  document.body.appendChild(wsvg);
  const wcss = document.createElement('style');
  wcss.textContent = `
  body:not(.base-satellite) .base-street { filter:url(#mtWaterA); }
  body.hivis:not(.dark):not(.base-satellite) .base-street { filter:url(#mtWaterB); }
  body.dark:not(.hivis):not(.base-satellite) .base-street { filter:url(#mtWaterNC); }
  body.dark.hivis:not(.base-satellite) .base-street { filter:url(#mtWaterNA); }
  body.mt-nowater .base-street { filter:none !important; }
  `;
  document.head.appendChild(wcss);

  // ---------- start ----------
  placeHiVis(); placeStr(); placeDriveBtn();
  // Dec 21 check (plan, Friday): High Visibility starts off on a new phone; a phone that used the map before keeps it as it was
  setHiVis(store.get(HIVIS_KEY) === '1' || (store.get(HIVIS_KEY) == null && !window.MT_NEW_PHONE), false);
  // Android lets the compass run without a tap; iPhone needs a tap on the compass first
  if (store.get(FACE_KEY) === '1' && typeof (window.DeviceOrientationEvent || {}).requestPermission !== 'function') startFacing(true);
  map.on('locationfound', e => { st.lastFix = e.latlng; });
  draw();

  if (ML) { addEventListener('resize', () => { cam.padDirty = true; schedule(); }); new MutationObserver(() => { const n = body.classList.contains('navigating'); if (n !== cam.navCls) { cam.navCls = n; cam.padDirty = true; schedule(); } }).observe(body, { attributes: true, attributeFilter: ['class'] }); }
  app.view = { relayout: () => { if (st.mode === '3d' && !ML) layout3d(); cam.padDirty = true; schedule(); }, setMode, mode: () => st.mode, setHiVis, setHiVisStrength: v => setStr(v, true), get hiVisStrength() { return hvStr; }, get hiVisOn() { return hvOn; }, compassTap, gotHeading, setRouteHead, heading, borrowFace, state: st,
    camZoom, camOn, get camBusy() { return cam.issuing || cam.easing; } };
})();
