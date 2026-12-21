// MapTHis316 Android app add-on. Only the Android app loads this file; the website never does.
// It makes the map feel at home on the phone:
// - Trip tracking with the screen off: one switch in the layers menu. While it's on, the app's own GPS service
//   (Android's GPS, no Google Play services) feeds every feature that follows your location, and keeps going with the
//   screen off, with a notification the whole time. When you look at the map again, the breadcrumb trail, odometers
//   and state miles catch up on the drive you made meanwhile. On unless you turn it off; the choice is kept on this
//   phone (myMapBgTrack). The breadcrumb trail is on by default in the app too (myMapCrumbs), with its own switch.
// - Alerts with the screen off: heads-up alerts (low bridges, weigh stations), arriving at and leaving your places,
//   state lines and the hours-of-service clock keep working, as a notification and, where the map speaks, out loud.
// - Live planes come straight from the free feeds (the app isn't a website, so the feeds' website block doesn't apply).
// - Files the map makes (Back up, CSVs, exports) go to the phone's Downloads folder; Share opens Android's share sheet.
// - No service worker: the map's files are already inside the app.
// This file must load before the map's own script and before saver.js.
(() => {
  const C = window.Capacitor;
  if (!C || !(typeof C.isNativePlatform === 'function' && C.isNativePlatform())) return;
  const P = C.Plugins || {};
  const Nat = P.MapApp, Http = P.CapacitorHttp;
  document.documentElement.classList.add('in-android-app');
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const say = (msg, ms) => { const app = window.mapthis316; if (app && app.toast) app.toast(msg, ms); };
  // In the app the breadcrumb trail is on unless you've turned it off (set before crumbs.js reads it)
  if (ls.get('myMapCrumbs') == null) ls.set('myMapCrumbs', '1');

  // ---------- no service worker in the app ----------
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.reject(new Error('Not used in the Android app'));
      // in case an older copy ever registered one, let it go
      if (navigator.serviceWorker.getRegistrations) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => { });
    }
  } catch { }

  // ---------- live plane feeds through the phone, not the web page ----------
  const NATIVE_HOSTS = /^(api\.adsb\.lol|opendata\.adsb\.fi|api\.adsb\.fi|api\.airplanes\.live)$/;
  const webFetch = window.fetch ? window.fetch.bind(window) : null;
  if (webFetch && Http) {
    window.fetch = function (input, init) {
      try {
        const url = typeof input === 'string' ? input : input && input.url;
        const method = ((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
        const u = new URL(url, location.href);
        if (u.protocol === 'https:' && NATIVE_HOSTS.test(u.hostname) && method === 'GET') {
          return Http.get({ url: u.href, headers: { Accept: 'application/json' } }).then(r => {
            const body = typeof r.data === 'string' ? r.data : JSON.stringify(r.data == null ? null : r.data);
            return new Response(body, { status: r.status >= 200 && r.status <= 599 ? r.status : 502, headers: { 'Content-Type': 'application/json' } });
          }, e => { throw new TypeError('Failed to fetch' + (e && e.message ? ': ' + e.message : '')); });
        }
      } catch { }
      return webFetch(input, init);
    };
  }

  // ---------- downloads go to the phone's Downloads folder ----------
  const toB64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  async function saveLink(a) {
    const name = a.download || 'mapthis316-file';
    try {
      const blob = await (await webFetch(a.href)).blob();
      const r = await Nat.saveFile({ name, mime: blob.type || 'application/octet-stream', data: toB64(await blob.arrayBuffer()) });
      say(`Saved to Downloads: ${(r && r.name) || name}`, 3000);
    } catch { say(`Couldn\u2019t save ${name} to Downloads`, 4000); }
  }
  if (Nat && window.HTMLAnchorElement) {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download') && /^(blob|data):/.test(this.href || '')) { saveLink(this); return; }
      return click.call(this);
    };
  }

  // ---------- share text with Android's share sheet (files go to Downloads instead) ----------
  if (Nat && !navigator.share) {
    try {
      navigator.share = d => {
        if (d && d.files && d.files.length) return Promise.reject(new DOMException('Sharing files isn\u2019t supported here', 'NotAllowedError'));
        const text = [d && d.text, d && d.url].filter(Boolean).join('\n');
        return Nat.shareText({ title: (d && d.title) || '', text }).then(() => undefined);
      };
      navigator.canShare = d => !(d && d.files && d.files.length);
    } catch { }
  }

  // ---------- location permission, as Android sees it ----------
  // One status object that tells the map when it changes, so features waiting for location (speedometer, trail,
  // odometers) start the moment it's allowed, not the next time the app opens.
  const perm = { name: 'geolocation', state: 'prompt', onchange: null, _ls: new Set(),
    addEventListener(t, f) { if (t === 'change' && f) this._ls.add(f); }, removeEventListener(t, f) { this._ls.delete(f); } };
  const permOf = s => s && s.location === 'granted' ? 'granted' : s && s.location === 'denied' ? 'denied' : 'prompt';
  function setPerm(state) {
    if (state === perm.state) { if (state === 'granted') nudge(); return; }
    perm.state = state;
    const ev = { type: 'change', target: perm };
    perm._ls.forEach(f => { try { f.call(perm, ev); } catch { } });
    try { perm.onchange && perm.onchange(ev); } catch { }
    if (state === 'granted') { nudge(); retryTracking(); }
  }
  let retryTracking = () => { };
  function nudge() { const app = window.mapthis316; if (app && app.locationAllowed) { try { app.locationAllowed(); } catch { } } }
  async function refreshPerm() { try { setPerm(permOf(await Nat.status())); } catch { } }
  if (Nat && navigator.permissions && navigator.permissions.query) {
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = d => {
      if (!d || d.name !== 'geolocation') return query(d);
      return Nat.status().then(s => { const st = permOf(s); if (st !== perm.state) setPerm(st); return perm; }, () => query(d));
    };
  }

  // ---------- one GPS for everything, and trip tracking with the screen off ----------
  const geo = navigator.geolocation;
  if (!Nat || !geo || typeof geo.watchPosition !== 'function') return;
  const KEY = 'myMapBgTrack', ASKED = 'myMapBgBatteryAsked';
  const bg = { want: ls.get(KEY) !== '0', pending: false, running: false, lastSeq: 0, last: null, busy: false, listeners: new Set(), lastFixAt: 0, fallback: false, quietMs: 45000 };
  // quietMs: the service parked asks for a fix only every 30 s, so 20 s of quiet (before Dec 21) restarted the
  // WebView's GPS about every 30 s at a truck stop. Now only longer than the parked interval counts as gone quiet.
  const orig = { watch: geo.watchPosition.bind(geo), clear: geo.clearWatch.bind(geo), get: geo.getCurrentPosition.bind(geo) };
  const subs = new Map(); let nextId = 700001;
  const R = Math.PI / 180;
  const metres = (a, b) => { const x = (b.lng - a.lng) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.sqrt(x * x + y * y) * 6371000; };
  const posOf = f => {
    const coords = { latitude: f.lat, longitude: f.lng, accuracy: f.acc != null ? f.acc : 30, altitude: f.alt != null ? f.alt : null, altitudeAccuracy: null, heading: f.heading != null ? f.heading : null, speed: f.speed != null ? f.speed : null };
    coords.toJSON = () => ({ ...coords, toJSON: undefined });
    return { coords, timestamp: f.time, toJSON: () => ({ coords: coords.toJSON(), timestamp: f.time }) };
  };
  const fan = p => subs.forEach(s => { if (s.real == null) { try { s.ok && s.ok(p); } catch { } } });
  const direct = s => { try { s.real = orig.watch(p => s.ok && s.ok(p), e => s.err && s.err(e), s.opts); } catch { s.real = null; } };

  geo.watchPosition = function (ok, err, opts) {
    const id = nextId++, s = { ok, err, opts: opts || {}, real: null };
    subs.set(id, s);
    if (bg.running) { if (bg.last && Date.now() - bg.last.timestamp < 5000) setTimeout(() => { if (subs.get(id) === s && s.real == null) try { ok && ok(bg.last); } catch { } }, 0); }
    else direct(s);
    return id;
  };
  geo.clearWatch = function (id) {
    const s = subs.get(id);
    if (!s) { try { orig.clear(id); } catch { } return; }
    subs.delete(id);
    if (s.real != null) { try { orig.clear(s.real); } catch { } s.real = null; }
  };
  geo.getCurrentPosition = function (ok, err, opts) {
    const age = Math.max((opts && opts.maximumAge) || 0, 3000);
    if (bg.running && bg.last && Date.now() - bg.last.timestamp <= age) { setTimeout(() => { try { ok && ok(bg.last); } catch { } }, 0); return; }
    return orig.get(ok, err, opts);
  };
  const toNative = () => subs.forEach(s => { if (s.real != null) { try { orig.clear(s.real); } catch { } s.real = null; } });
  const toWeb = () => subs.forEach(s => { if (s.real == null) direct(s); });

  // live fixes while the map is on screen
  Nat.addListener('fix', f => {
    if (!bg.running || bg.busy || bg.pending || document.visibilityState !== 'visible' || f.seq <= bg.lastSeq) return;
    bg.lastFixAt = Date.now();
    if (bg.fallback) { bg.fallback = false; toNative(); }   // the service is talking again: back to one GPS
    bg.lastSeq = f.seq; bg.last = posOf(f); fan(bg.last);
  });
  // safety net: tracking is on and the map is on screen, but the service has sent nothing for a while. Rather than
  // leave the dot and speedometer frozen, let the features use the phone's normal GPS until the service speaks up.
  function checkQuiet() {
    if (!bg.running || bg.fallback || bg.busy || bg.pending || document.visibilityState !== 'visible') return false;
    if (Date.now() - bg.lastFixAt < bg.quietMs) return false;
    bg.fallback = true; toWeb();
    return true;
  }
  setInterval(checkQuiet, 5000);
  // tracking ended outside the map (Stop tracking in the notification, or Android stopped it): catch up first,
  // but only while the map is on screen, because its features don't listen while the screen is off
  Nat.addListener('stopped', () => { if (bg.running && document.visibilityState === 'visible') catchUp().then(() => finish(true)); });
  function finish(sayIt) {
    if (!bg.running) return;
    bg.running = false; bg.want = false; bg.fallback = false; ls.set(KEY, '0'); toWeb(); tell();
    if (sayIt) say('Trip tracking stopped. Turn it back on in the layers menu.', 3500);
  }

  // catching up on the drive made while the screen was off: every fix 5 s or 40 m apart, oldest first, in small
  // batches so the map stays smooth. The trail, odometers and state miles count it as if they'd been watching.
  const pause = () => new Promise(r => setTimeout(r, 0));
  async function catchUp() {
    if (bg.busy || !bg.running) return 0;
    bg.busy = true; let fed = 0;
    const app = window.mapthis316; if (app) app.replaying = true;   // the map's features record these quietly: no alerts for the past
    try {
      for (let round = 0; round < 50; round++) {
        const r = await Nat.drain({ after: bg.lastSeq, limit: 2000 });
        const pts = (r && r.points) || [];
        if (!pts.length) break;
        let kept = null, n = 0;
        for (let i = 0; i < pts.length; i++) {
          const f = pts[i], end = i === pts.length - 1;
          if (end || !kept || f.time - kept.time >= 5000 || metres(kept, f) >= 40) {
            kept = f; const p = posOf(f); bg.last = p; fan(p); fed++;
            if (++n % 100 === 0) await pause();
          }
          bg.lastSeq = f.seq;
        }
        if (pts.length < 2000) break;
      }
    } catch { }
    if (app) app.replaying = false;
    bg.busy = false;
    return fed;
  }
  // the map's features stop their GPS when the screen goes off and start it again when it comes back; let them
  // start first, then hand them what they missed
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { toBackground(); return; }
    bg.lastFixAt = Date.now();   // the service doesn't send live fixes while the screen is off; give it a moment
    // hold live fixes until the catch-up has run, or a new fix would jump ahead and the screen-off drive would be skipped
    if (bg.running) bg.pending = true;
    refreshPerm();
    const back = fromBackground();
    setTimeout(async () => {
      try {
        await back;
        if (!bg.running) return;
        await catchUp();
        let alive = true; try { alive = !!(await Nat.status()).running; } catch { }
        if (!alive) finish(true);
      } finally { bg.pending = false; }
    }, 400);
  });

  // ---------- alerts while the screen is off ----------
  // The map's own features go quiet when it's in the background, so it hands the phone what they'd watch for: points
  // ahead (heads-up alerts), place rings, state lines and the hours clock's coming warnings. The phone says them as a
  // notification (and out loud where the map would), then tells the map which ones it gave, so they're not repeated.
  function bgConfig() {
    const app = window.mapthis316; if (!app) return null;
    const cfg = { active: true, ahead: [], rings: [], states: false, timed: [] };
    (app.bgSources || []).forEach(src => {
      try {
        if (typeof src.ahead === 'function') {
          const voice = typeof src.voice === 'function' ? !!src.voice() : true;
          (src.ahead() || []).forEach(p => cfg.ahead.push({ ...p, reach: src.reach, cone: src.cone, rearm: src.rearm, voice }));
        }
        if (typeof src.rings === 'function') (src.rings() || []).forEach(r => cfg.rings.push(r));
      } catch { }
    });
    try { cfg.states = ls.get('myMapStateAlert') !== '0' && ['main', 'trk'].includes(app.curMap); } catch { }
    try { if (typeof app.hosPlan === 'function') cfg.timed = app.hosPlan(Date.now()); } catch { }
    return cfg;
  }
  async function toBackground() {
    if (!Nat.setBackground) return;
    const cfg = bgConfig();
    if (!cfg || (!cfg.ahead.length && !cfg.rings.length && !cfg.states && !cfg.timed.length)) return;
    try { await Nat.setBackground(cfg); } catch { }
  }
  async function fromBackground() {
    if (!Nat.setBackground) return;
    let ids = [];
    try { const r = await Nat.setBackground({ active: false }); ids = (r && r.fired) || []; } catch { }
    if (!ids.length) return;
    const app = window.mapthis316;
    try { if (app && app.hosMarkFired) app.hosMarkFired(ids.filter(i => /^hos:/.test(i))); } catch { }
    try { document.dispatchEvent(new CustomEvent('mapthis316:bgfired', { detail: { ids } })); } catch { }
  }

  function start(sayIt) {
    if (bg.starting) return bg.starting;   // already asking: wait for that one
    bg.starting = startNow(sayIt).finally(() => { bg.starting = null; });
    return bg.starting;
  }
  async function startNow(sayIt) {
    let s;
    try { s = await Nat.startTracking(); }
    catch (e) {
      // not switched off for good: it starts by itself once location is allowed. Only say so if you tapped the switch.
      bg.want = false; tell();
      if (sayIt) say(e && e.code === 'NO_LOCATION' ? 'Location isn\u2019t allowed, so trip tracking can\u2019t start. You can allow it in the app\u2019s settings.' : 'Android wouldn\u2019t start trip tracking', 5000);
      return;
    }
    bg.running = !!(s && s.running);
    setPerm(permOf(s));   // starting tracking may have just asked for location: tell the waiting features
    if (!bg.running) { tell(); return; }
    bg.lastFixAt = Date.now(); bg.fallback = false;
    if (s.lastSeq > bg.lastSeq) bg.lastSeq = s.lastSeq;   // fixes from before this start were already counted
    toNative(); tell();
    if (sayIt) say('Trip tracking on: your trail, odometers and alerts keep going with the screen off', 3500);
    if (!s.gpsOn) say('Location is turned off on the phone. Turn it on in quick settings so tracking can count.', 5000);
    else if (!s.batteryUnrestricted && ls.get(ASKED) !== '1') { ls.set(ASKED, '1'); try { await Nat.requestBatteryUnrestricted(); } catch { } }
  }
  async function stop(sayIt) {
    try { await Nat.stopTracking(); } catch { }
    if (bg.running) await catchUp();
    bg.running = false; bg.fallback = false; toWeb(); tell();
    if (sayIt) say('Trip tracking off', 2000);
  }
  function setOn(on, sayIt) { bg.want = on; ls.set(KEY, on ? '1' : '0'); tell(); return on ? start(sayIt) : stop(sayIt); }

  // ---------- keep the screen on while the map is open, like a navigation app (on unless you turn it off) ----------
  const SCREEN = 'myMapScreenOn';
  const scr = { on: ls.get(SCREEN) !== '0', btn: null };
  function screenTell() {
    if (!scr.btn) return;
    scr.btn.setAttribute('aria-pressed', String(scr.on));
    scr.btn.querySelector('.bgl').textContent = scr.on ? 'Keep screen on: on' : 'Keep screen on';
  }
  function screenSet(on, sayIt) {
    scr.on = on; ls.set(SCREEN, on ? '1' : '0'); screenTell();
    Promise.resolve(Nat.keepScreenOn ? Nat.keepScreenOn({ on }) : null).catch(() => { });
    if (sayIt) say(on ? 'The screen stays on while the map is open' : 'The screen goes to sleep as usual', 2500);
  }

  // ---------- the switch (layers menu, under Battery saver) ----------
  let btn = null;
  function tell() {
    bg.listeners.forEach(f => { try { f(bg); } catch { } });
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(bg.want));
    btn.querySelector('.bgl').textContent = !bg.want ? 'Keep tracking with screen off' : bg.running ? 'Keep tracking with screen off: on' : 'Keep tracking with screen off: starting';
  }
  function ui() {
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'bgTrackBtn'; btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="9" r="2.5" fill="#1e88e5"/></svg></span><span class="bgl">Keep tracking with screen off</span>';
    btn.addEventListener('click', e => { e.stopPropagation(); setOn(!bg.want, true); });
    const after = document.getElementById('saverBtn') || document.getElementById('nightBtn');
    if (after) after.after(btn); else { const menu = document.querySelector('.layers .lmenu'); if (menu) menu.appendChild(btn); }
    tell();
    // Keep screen on, right under the tracking switch
    scr.btn = document.createElement('button');
    scr.btn.type = 'button'; scr.btn.id = 'screenOnBtn';
    scr.btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><rect x="6" y="2" width="12" height="20" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="11" r="3" fill="#f9a825"/></svg></span><span class="bgl">Keep screen on</span>';
    scr.btn.addEventListener('click', e => { e.stopPropagation(); screenSet(!scr.on, true); });
    btn.after(scr.btn);
    screenSet(scr.on, false);
    const app = window.mapthis316;
    if (app) {
      app.androidApp = api; if (Nat.speak) app.speak = text => { try { Nat.speak({ text: String(text || '') }); } catch { } };
      // the WebView can't list the phone's voices, so the turn-by-turn Voice picker asks the app (offline voices only)
      if (Nat.voices) app.voices = async () => { try { const r = await Nat.voices(); return { list: (r && r.voices) || [], chosen: (r && r.chosen) || '' }; } catch { return { list: [], chosen: '' }; } };
      if (Nat.setVoice) app.setVoice = async name => { try { const r = await Nat.setVoice({ name: String(name || '') }); return !!(r && r.ok); } catch { return false; } };
      if (Nat.stopSpeaking) app.stopSpeaking = () => { try { Nat.stopSpeaking(); } catch { } };
    }
    // Like a navigation app, your location comes on by itself whenever the app opens and stays on while you use it:
    // no Locate tap needed. Tapping Locate while it follows still turns it off, until the next time the app opens.
    const follow = () => { const fm = window.mapthis316 && window.mapthis316.followMe; if (fm && !fm.on) fm.start(true); };
    // tracking that's on (the default) but couldn't start, because location wasn't allowed yet: start it once it is
    retryTracking = () => { if (ls.get(KEY) !== '0' && !bg.running && !bg.starting) { bg.want = true; start(false); } };
    // pick up where things were: tracking may still be running (the page reloaded), or it's on (by default or by you).
    // On a first run this asks once, in order: location, then notifications, then running in the background.
    Nat.status().then(async s => {
      setPerm(permOf(s));
      // the map's features subscribe a moment after the page loads, so hand them the kept fixes once they're listening
      if (s && s.running) { bg.running = true; bg.want = true; bg.lastFixAt = Date.now(); ls.set(KEY, '1'); toNative(); tell(); setTimeout(catchUp, 1500); }
      else if (bg.want) await start(false);
      follow();
    }).catch(follow);
  }
  // Panic Wipe (privacy.js, Dec 21): the phone forgets the fixes it kept for the catch-up, and this page feeds no more
  // of them before it reloads, so the trail and miles can't rebuild after the wipe
  async function clearTrack() {
    bg.busy = true;
    try { if (Nat.clearTrack) await Nat.clearTrack(); } catch { }
  }
  const api = { bg, setOn, catchUp, checkQuiet, refreshPerm, clearTrack, isOn: () => bg.running, subs, screen: scr, screenSet };
  window.mapthis316AndroidApp = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ui); else ui();
})();
