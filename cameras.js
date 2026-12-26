// MapTHis316 add-on: Speed Cameras (MJ, Dec 18). A switch in the Driving section, off by default, on My map and the
// New England Trucking Map. Speed, red-light and average-speed cameras from OpenStreetMap are saved inside the map
// (cameras/), so they show with no signal. While it's on and your location is live, a heads-up warns as you come up
// on one: a sound, a short banner and, unless Mute is on in turn-by-turn navigation, a spoken warning.
// Volunteers map these, and many US cameras (school zones, work zones, red lights) aren't in OpenStreetMap yet.
// Battery: the pins only draw for the area on screen from zoom 9 (at most 300 at once), the location watch runs only
// while the switch is on, you're on My Map or the trucking map, and the screen is on; a map switch tells it right away.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const { map } = app;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapCameras', MIN_Z = 9, MAX_SHOWN = 300;
  const NAME = { s: 'Speed camera', r: 'Red-light camera', a: 'Average-speed camera' };
  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');
  const cam = { on: store.get(KEY) === '1', rows: null, group: L.layerGroup(), shown: new Map(), loading: null, watch: null, warned: new Map(), last: null, failed: false };
  const ICON = k => `<svg viewBox="0 0 26 26" width="24" height="24" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="${k === 'r' ? '#c62828' : '#1a237e'}" stroke="#fff" stroke-width="2"/><rect x="6" y="9" width="11" height="8" rx="1.5" fill="#fff"/><path d="M17 11l4-2v8l-4-2z" fill="#fff"/><circle cx="11.5" cy="13" r="2" fill="${k === 'r' ? '#c62828' : '#1a237e'}"/></svg>`;

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'camerasBtn';
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICON('s')}</span>Speed Cameras`;
  btn.title = 'Speed and red-light cameras from OpenStreetMap, with a warning as you come up on one';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!cam.on, true); });
  const anchor = menu.querySelector('#mmBtn') || menu.querySelector('#stateAlertBtn');
  if (anchor) anchor.after(btn); else { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }

  async function load() {
    if (cam.rows) return cam.rows;
    if (!cam.loading) cam.loading = (async () => {
      const r = await fetch('cameras/all.json'); if (!r.ok) throw new Error(String(r.status));
      cam.rows = await r.json(); return cam.rows;
    })().catch(e => { cam.loading = null; throw e; });
    return cam.loading;
  }
  const popup = ([, , k, max, , , name]) => `<div class="pop"><b>${esc(NAME[k])}</b>${name ? `<p>${esc(name)}</p>` : ''}${max ? `<p>Limit ${esc(max)} mph</p>` : ''}<p class="attr">Mapped in OpenStreetMap by volunteers, so it may be gone or missing.</p></div>`;
  function draw() {
    const show = cam.on && allowed() && cam.rows && map.getZoom() >= MIN_Z;
    if (!show) { cam.group.clearLayers(); cam.shown.clear(); map.removeLayer(cam.group); return; }
    if (!map.hasLayer(cam.group)) cam.group.addTo(map);
    const b = map.getBounds().pad(0.1), keep = new Set(); let n = 0;
    for (const row of cam.rows) {
      if (n >= MAX_SHOWN) break;
      if (!b.contains([row[0], row[1]])) continue;
      const key = row[0] + ',' + row[1] + row[2]; keep.add(key); n++;
      if (!cam.shown.has(key)) cam.shown.set(key, L.marker([row[0], row[1]], { icon: L.divIcon({ className: 'cam-pin', html: ICON(row[2]), iconSize: [24, 24], iconAnchor: [12, 12] }), keyboard: false, pmIgnore: true, title: NAME[row[2]] }).bindPopup(popup(row)).addTo(cam.group));
    }
    for (const [k, m] of cam.shown) if (!keep.has(k)) { cam.group.removeLayer(m); cam.shown.delete(k); }
  }
  async function apply() {
    btn.hidden = !allowed(); btn.setAttribute('aria-pressed', String(cam.on));
    const show = cam.on && allowed();
    if (!show) { draw(); gpsOff(); return; }
    try { await load(); cam.failed = false; draw(); if (cam.on && allowed() && document.visibilityState !== 'hidden') gpsOn(); }
    catch { if (!cam.failed) toast(app.inClaude ? 'Speed cameras load at your GitHub Pages address.' : 'Speed cameras couldn\u2019t load just now. Try again in a moment.', 3500); cam.failed = true; }
  }
  function setOn(v, say) {
    cam.on = v; store.set(KEY, v ? '1' : '0'); apply();
    if (say) toast(v ? `Speed Cameras on. You\u2019ll get a warning as you come up on one.${map.getZoom() < MIN_Z ? ' Zoom in to see the pins.' : ''} Coverage in the US is thin.` : 'Speed Cameras off', 3200);
  }

  // ---------- warning as you come up on one ----------
  const css = document.createElement('style');
  css.textContent = `.cam-pin { background:none; border:0; }
  #camWarn { position:absolute; z-index:1004; left:50%; transform:translateX(-50%); top:calc(120px + env(safe-area-inset-top)); display:flex; align-items:center; gap:8px;
    background:#1a237e; color:#fff; border-radius:14px; padding:8px 14px; font-weight:700; box-shadow:var(--shadow); }
  #camWarn.red { background:#c62828; } #camWarn[hidden] { display:none; }`;
  document.head.appendChild(css);
  const warnEl = document.createElement('div'); warnEl.id = 'camWarn'; warnEl.setAttribute('role', 'alert'); warnEl.hidden = true;
  document.body.appendChild(warnEl);
  let hideT = null;
  function beep() {
    try { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const a = beep.ctx || (beep.ctx = new A()); const o = a.createOscillator(), g = a.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(0.3, a.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.4);
      o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.45); } catch { }
  }
  function say(t) {
    const nav = app.nav;
    if (nav && nav.on) { if (!nav.muted) nav.speak(t); return; }
    if (store.get('myMapNavMute') === '1') return;
    try { if (typeof app.speak === 'function') { app.speak(t); return; } if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } catch { }
  }
  function warn(row, d) {
    const [, , k, max] = row;
    const ft = Math.round(d * 3.28084 / 50) * 50, dist = d < 300 ? `${ft} ft` : `${(d / 1609.344).toFixed(1)} mi`;
    warnEl.className = k === 'r' ? 'red' : ''; warnEl.innerHTML = `${ICON(k)}<span>${esc(NAME[k])} ahead, ${esc(dist)}${max ? ` \u00b7 ${esc(max)} mph` : ''}</span>`;
    warnEl.hidden = false; clearTimeout(hideT); hideT = setTimeout(() => { warnEl.hidden = true; }, 9000);
    beep(); say(`${NAME[k]} ahead${max ? `, limit ${max}` : ''}`);
  }
  function onPos(pos) {
    if (!cam.rows || !cam.on || !allowed()) return;
    const c = pos.coords, p = L.latLng(c.latitude, c.longitude), now = pos.timestamp || Date.now();
    const speed = typeof c.speed === 'number' && c.speed > 0 ? c.speed : null;
    const reach = Math.max(300, Math.min(900, (speed || 15) * 25));   // about 25 seconds ahead
    const prev = cam.last; cam.last = { p, now };
    if (!prev || prev.p.distanceTo(p) < 3) return;
    const box = reach / 111320 * 1.2;
    for (const row of cam.rows) {
      if (Math.abs(row[0] - p.lat) > box || Math.abs(row[1] - p.lng) > box * 1.5) continue;
      const q = L.latLng(row[0], row[1]), d = p.distanceTo(q);
      if (d > reach || d >= prev.p.distanceTo(q)) continue;              // only ones you're getting closer to
      const key = row[0] + ',' + row[1], t = cam.warned.get(key);
      if (t && now - t < 10 * 60000) continue;
      cam.warned.set(key, now); warn(row, d); break;
    }
  }
  function gpsOn() {
    if (cam.watch != null || !navigator.geolocation) return;
    try { cam.watch = navigator.geolocation.watchPosition(onPos, () => { }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 }); } catch { cam.watch = null; }
  }
  function gpsOff() { if (cam.watch != null) { try { navigator.geolocation.clearWatch(cam.watch); } catch { } } cam.watch = null; }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gpsOff(); else if (cam.on && allowed()) gpsOn(); });
  map.on('moveend', () => { if (cam.on && allowed()) draw(); });
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; apply(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  mapCheck();
  app.cameras = { setOn, onPos, load, draw, get on() { return cam.on; }, state: cam };
})();
