// MapTHis316 add-on: battery saver.
// One switch (layers menu, under Night mode). While it's on:
// - GPS: every feature that follows your location shares one GPS watch instead of each running its own. When you've
//   been parked for 2 minutes, GPS is switched off and your spot is checked about once a minute instead. Driving off
//   switches it straight back on. The breadcrumb trail, speedometer, state line alert and the rest keep working.
// - Live layers: planes update every 36 seconds instead of 12, traffic and radar refresh every 15 minutes instead of 5,
//   and a radar loop stops by itself after half a minute. Ships already pause when the map isn't on screen.
// - Night: the map goes dark after sunset even if Night mode is set to always light.
// When it's off, nothing here changes how the map works. The choice is kept on this phone (myMapSaver).
// This file must load before the other add-ons, so it can share their GPS watches.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const KEY = 'myMapSaver';
  const PARK_MS = 2 * 60000;   // still this long counts as parked
  const PARK_M = 40;           // moving less than this (metres) counts as still
  const POLL_MS = 60000;       // while parked, check your spot this often
  const sv = { on: store.get(KEY) === '1', mode: 'live', real: null, pollT: null, still: null, last: null, listeners: new Set() };

  // ---------- shared GPS ----------
  const geo = navigator.geolocation;
  const subs = new Map(); let nextId = 900001;
  const R = Math.PI / 180;
  const dist = (a, b) => { const x = (b.lng - a.lng) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.sqrt(x * x + y * y) * 6371000; };
  const llOf = p => ({ lat: p.coords.latitude, lng: p.coords.longitude });
  let orig = null;
  if (geo && typeof geo.watchPosition === 'function') {
    orig = { watch: geo.watchPosition.bind(geo), clear: geo.clearWatch.bind(geo), get: geo.getCurrentPosition.bind(geo) };
    const direct = s => { s.real = orig.watch(p => s.ok && s.ok(p), e => s.err && s.err(e), s.opts); };
    geo.watchPosition = function (ok, err, opts) {
      const id = nextId++, s = { ok, err, opts: opts || {}, real: null };
      subs.set(id, s);
      if (sv.on) sync(); else direct(s);
      return id;
    };
    geo.clearWatch = function (id) {
      const s = subs.get(id);
      if (!s) { try { orig.clear(id); } catch { } return; }
      subs.delete(id);
      if (s.real != null) { try { orig.clear(s.real); } catch { } s.real = null; }
      if (sv.on) sync();
    };
    // switching the saver moves every open watch between "its own" and "shared"
    sv.share = on => {
      subs.forEach(s => { if (on && s.real != null) { try { orig.clear(s.real); } catch { } s.real = null; } });
      if (on) sync();
      else { stopShared(); subs.forEach(s => { if (s.real == null) direct(s); }); }
    };
  }
  const fan = p => subs.forEach(s => { try { s.ok && s.ok(p); } catch { } });
  const fanErr = e => subs.forEach(s => { try { s.err && s.err(e); } catch { } });
  function stopShared() {
    if (sv.real != null) { try { orig.clear(sv.real); } catch { } sv.real = null; }
    clearInterval(sv.pollT); sv.pollT = null; sv.mode = 'live'; sv.still = null; tell();
  }
  function sync() {
    if (!orig) return;
    if (!sv.on || !subs.size) { stopShared(); return; }
    if (sv.mode === 'live' && sv.real == null) sv.real = orig.watch(onShared, e => { fanErr(e); if (e && e.code === 1) stopShared(); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
    if (sv.mode === 'parked' && !sv.pollT) sv.pollT = setInterval(poll, POLL_MS);
  }
  function onShared(p) {
    const ll = llOf(p), at = p.timestamp || Date.now();
    let v = typeof p.coords.speed === 'number' && isFinite(p.coords.speed) ? p.coords.speed : null;
    if (v == null && sv.last) { const dt = (at - sv.last.at) / 1000; if (dt > 0.5) v = dist(sv.last.ll, ll) / dt; }
    sv.last = { ll, at };
    fan(p);
    if (v != null && v > 1.5) { sv.still = null; return; }
    if (!sv.still || dist(sv.still.ll, ll) > PARK_M) { sv.still = { ll, at }; return; }
    if (at - sv.still.at >= PARK_MS) park();
  }
  function park() {
    if (sv.mode === 'parked') return;
    if (sv.real != null) { try { orig.clear(sv.real); } catch { } sv.real = null; }
    sv.mode = 'parked'; sync(); tell();
  }
  function wake() {
    if (sv.mode === 'live') return;
    clearInterval(sv.pollT); sv.pollT = null; sv.mode = 'live'; sv.still = null; sync(); tell();
  }
  function poll() {
    if (!orig || sv.mode !== 'parked') return;
    orig.get(p => {
      if (sv.mode !== 'parked') return;
      fan(p);
      const ll = llOf(p), acc = p.coords.accuracy || 50;
      const v = typeof p.coords.speed === 'number' && isFinite(p.coords.speed) ? p.coords.speed : 0;
      if (v > 2 || (sv.still && dist(sv.still.ll, ll) > Math.max(100, acc * 1.5))) wake();
    }, () => { }, { enableHighAccuracy: false, maximumAge: 30000, timeout: 20000 });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && sv.on && sv.mode === 'parked') poll(); });

  // ---------- the switch ----------
  function tell() { sv.listeners.forEach(f => { try { f(sv); } catch { } }); updBtn(); }
  function setOn(on, say) {
    sv.on = on; store.set(KEY, on ? '1' : '0');
    if (sv.share) sv.share(on);
    try { if (typeof window.applyNight === 'function') window.applyNight(); } catch { }
    tell();
    if (say) toast(on ? 'Battery saver on: GPS rests when you\u2019re parked and live layers update less often' : 'Battery saver off', 3200);
  }
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'saverBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><rect x="3" y="7" width="16" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="19.5" y="10" width="2" height="4" rx="1" fill="currentColor"/><path d="M11.5 8.5 8.5 12.5h3l-1 3 3-4h-3z" fill="#2e7d32"/></svg></span><span class="svl">Battery Saver</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!sv.on, true); });
  function updBtn() {
    btn.setAttribute('aria-pressed', sv.on);
    btn.querySelector('.svl').textContent = !sv.on ? 'Battery saver' : sv.mode === 'parked' ? 'Battery saver: on, GPS resting' : 'Battery saver: on';
  }
  const place = () => {
    const night = document.getElementById('nightBtn');
    if (night) { night.after(btn); return; }
    const menu = document.querySelector('.layers .lmenu'); if (menu) menu.appendChild(btn);
  };
  place();

  Object.assign(sv, { setOn, park, wake, poll, subs, isOn: () => sv.on });
  app.saver = sv;
  if (sv.on) setOn(true, false); else updBtn();
})();
