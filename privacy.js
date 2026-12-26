// MapTHis316 add-on: Privacy (MJ, Dec 19). A Privacy section in the More menu, everything on the phone only:
// - Ghost Mode: one tap and the map won't share your location with anyone (Share My Location, Share My Spot and any
//   sharing feature added later all ask app.privacy first).
// - Home Zones: places you mark (home, work) where your location is never shared, even with Ghost Mode off.
// - Trip History Auto-Wipe: trips, recordings, place visits and the breadcrumb trail older than the days you pick are
//   erased by themselves. The breadcrumb trail keeps no dates per point, so it starts fresh once it's older than that.
// - App Lock: a PIN when the map opens and after a few minutes away. Only a scrambled copy of the PIN is kept.
//   (Fingerprint needs the Android app's own fingerprint prompt; it comes with an app update.)
// - Panic Wipe: press and hold for 3 seconds to erase everything this map keeps on the phone.
// - Encrypted Backups live in Back Up My Map Data (backup.js) and use app.privacy.seal / open.
(() => {
  const app = window.mapthis316; if (!app) return;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const K = { ghost: 'myMapGhost', zones: 'myMapHomeZones', wipe: 'myMapAutoWipeDays', lock: 'myMapLockPin', away: 'myMapLockAway' };
  const get = k => { try { return store.get(k); } catch { return null; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : store.set(k, v); } catch { } };
  const json = (k, d) => { try { const v = JSON.parse(get(k) || 'null'); return v == null ? d : v; } catch { return d; } };

  // ---------- crypto helpers (WebCrypto, nothing leaves the phone) ----------
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function keyFrom(pass, salt, use) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey', 'deriveBits']);
    if (use === 'bits') return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, 256));
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, use);
  }
  async function seal(text, pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFrom(pass, salt, ['encrypt']);
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
    return { cipher: 'AES-GCM-256/PBKDF2-SHA256-250000', salt: b64(salt), iv: b64(iv), data: b64(data) };
  }
  async function open(box, pass) {
    const key = await keyFrom(pass, unb64(box.salt), ['decrypt']);
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data)));
  }

  // ---------- Ghost Mode and Home Zones ----------
  const ghost = () => get(K.ghost) === '1';
  const zones = () => json(K.zones, []).filter(z => z && typeof z.lat === 'number' && typeof z.lng === 'number');
  const metres = (a, b) => app.map ? app.map.distance([a.lat, a.lng], [b.lat, b.lng]) : Infinity;
  const zoneAt = ll => ll ? zones().find(z => metres(ll, z) <= (z.r || 300)) : null;
  // true when the share should not happen; says why in a toast
  function blocked(ll) {
    if (ghost()) { toast('Ghost Mode is on, so your location wasn\u2019t shared. Turn it off in More, then Privacy.', 4500); return true; }
    const z = zoneAt(ll);
    if (z) { toast(`You\u2019re in your ${z.name || 'Home Zone'}, so your location wasn\u2019t shared.`, 4500); return true; }
    return false;
  }

  // ---------- Trip History Auto-Wipe ----------
  function autoWipe() {
    const days = +get(K.wipe) || 0; if (!days) return 0;
    const cut = Date.now() - days * 864e5; let n = 0;
    const tl = app.tripLog;
    if (tl && tl.db && Array.isArray(tl.db.trips)) { const before = tl.db.trips.length; tl.db.trips = tl.db.trips.filter(t => (t.end || t.start || 0) >= cut); if (tl.db.trips.length !== before) { n += before - tl.db.trips.length; try { store.set('myMapTrips', JSON.stringify(tl.db)); } catch { } tl.render && tl.render(); } }
    else { const db = json('myMapTrips', null); if (db && Array.isArray(db.trips)) { const b = db.trips.length; db.trips = db.trips.filter(t => (t.end || t.start || 0) >= cut); if (db.trips.length !== b) { n += b - db.trips.length; put('myMapTrips', JSON.stringify(db)); } } }
    { const rr = json('myMapRecentRoutes', null); if (Array.isArray(rr)) { const keep = rr.filter(e => e && (+e.at || 0) >= cut); if (keep.length !== rr.length) { n += rr.length - keep.length; put('myMapRecentRoutes', JSON.stringify(keep)); } } }   // Build I-1: recent routes and a kept trip are trip history too
    { const tp = json('myMapTrip', null); if (tp && (+tp.at || 0) < cut) { try { localStorage.removeItem('myMapTrip'); } catch { } n++; } }
    const vs = json('myMapPlaceVisits', null);
    if (Array.isArray(vs)) { const keep = vs.filter(v => (v.leave || v.arrive || 0) >= cut); if (keep.length !== vs.length) { n += vs.length - keep.length; put('myMapPlaceVisits', JSON.stringify(keep)); } }
    const cr = app.crumbs && app.crumbs.cr;
    if (cr && cr.since && cr.since < cut && cr.segs.length) { cr.segs = []; cr.since = null; cr.last = null; cr.anchor = null; cr.float = null; cr.dirty = true; try { app.crumbs.save(); } catch { } n++; }
    const drawn = app.drawn;
    if (drawn && drawn.eachLayer) {
      const old = []; drawn.eachLayer(l => { const a = l.feature && l.feature.properties && l.feature.properties.activity; if (a && a.at && a.at < cut) old.push(l); });
      if (old.length) { old.forEach(l => drawn.removeLayer(l)); n += old.length; try { app.save && app.save(); } catch { } }
    }
    return n;
  }

  // ---------- App Lock ----------
  let lockedNow = false, hiddenAt = 0;
  const AWAY_MS = () => (+get(K.away) || 2) * 60000;
  async function pinHash(pin, saltB64) { const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16)); return { salt: b64(salt), hash: b64(await keyFrom(pin, salt, 'bits')) }; }
  const lockSet = () => !!json(K.lock, null);
  const css = document.createElement('style');
  css.textContent = `
  .mapchoice button.aw-red { border-color:#c5221f; color:#c5221f; } .mapchoice button.aw-red[aria-current=true] { background:#fce8e6; border-color:#c5221f; }
  body.dark .mapchoice button.aw-red { border-color:#f28b82; color:#f28b82; } body.dark .mapchoice button.aw-red[aria-current=true] { background:#3c1f1d; }
  #mtLock { position:fixed; inset:0; z-index:100000; background:#0f1830; color:#fff; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; padding:24px; }
  #mtLock[hidden] { display:none; }
  #mtLock h2 { margin:0; font-size:22px; } #mtLock p { margin:0; color:#c5cfe6; text-align:center; max-width:320px; }
  #mtLock input { width:200px; font-size:28px; letter-spacing:8px; text-align:center; padding:10px; border-radius:12px; border:2px solid #1a73e8; background:#172238; color:#fff; }
  #mtLock button { min-width:200px; min-height:48px; border-radius:24px; border:0; background:#1a73e8; color:#fff; font-size:17px; font-weight:700; }
  #mtLock .lk-forgot { background:none; min-height:36px; font-size:14px; font-weight:500; color:#c5cfe6; text-decoration:underline; }
  .pv-hold { position:relative; overflow:hidden; }
  .pv-hold .pv-fill { position:absolute; left:0; top:0; bottom:0; width:0; background:rgba(217,48,37,.25); pointer-events:none; }
  .pv-zones li { display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid var(--line, #dadce0); } .pv-zones li span { flex:1; }`;
  document.head.appendChild(css);
  const lock = document.createElement('div'); lock.id = 'mtLock'; lock.hidden = true; lock.setAttribute('role', 'dialog'); lock.setAttribute('aria-label', 'App Lock');
  lock.innerHTML = `<h2>MapTHis316 Is Locked</h2><p>Enter your PIN to open the map.</p><input type="password" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="PIN"><button type="button" class="lk-go">Unlock</button><p class="lk-msg" aria-live="polite"></p><button type="button" class="lk-forgot">Forgot PIN</button>`;
  document.body.appendChild(lock);
  let tries = 0, waitUntil = 0;
  async function tryUnlock() {
    const inp = lock.querySelector('input'), msg = lock.querySelector('.lk-msg');
    if (Date.now() < waitUntil) { msg.textContent = `Too many tries. Wait ${Math.ceil((waitUntil - Date.now()) / 1000)} seconds.`; return; }
    const saved = json(K.lock, null); if (!saved) { unlockNow(); return; }
    const h = await pinHash(inp.value, saved.salt);
    if (h.hash === saved.hash) { tries = 0; unlockNow(); return; }
    tries++; inp.value = ''; msg.textContent = tries >= 5 ? 'Too many tries. Wait 30 seconds.' : 'That PIN isn\u2019t right.';
    if (tries >= 5) { waitUntil = Date.now() + 30000; tries = 0; }
  }
  function lockNow() { if (!lockSet()) return; lockedNow = true; lock.hidden = false; lock.querySelector('.lk-msg').textContent = ''; const i = lock.querySelector('input'); i.value = ''; setTimeout(() => i.focus(), 50); }
  function unlockNow() { lockedNow = false; lock.hidden = true; }
  lock.querySelector('.lk-go').onclick = tryUnlock;
  lock.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(); });
  lock.querySelector('.lk-forgot').onclick = () => {
    lock.querySelector('.lk-msg').textContent = 'Without the PIN, the only way in is Panic Wipe, which erases everything this map keeps on the phone. Press and hold the button below for 3 seconds to do that.';
    const b = lock.querySelector('.lk-forgot'); b.textContent = 'Hold to Erase Everything'; b.classList.add('pv-hold'); holdToWipe(b);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > AWAY_MS()) lockNow();
    autoWipe();
  });

  // ---------- Panic Wipe ----------
  async function panicWipe() {
    // Dec 21: in the Android app the phone also keeps the last couple of days of GPS fixes for the screen-off catch-up;
    // erase those first, or the trail and miles would rebuild from them after the reload. (The website has none.)
    try { const aa = window.mapthis316AndroidApp; if (aa && typeof aa.clearTrack === 'function') await Promise.race([aa.clearTrack(), new Promise(r => setTimeout(r, 1500))]); } catch { }
    try { const keys = []; for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); keys.forEach(k => localStorage.removeItem(k)); } catch { }
    try { sessionStorage.clear(); } catch { }
    try { if (indexedDB.databases) (await indexedDB.databases()).forEach(d => d.name && indexedDB.deleteDatabase(d.name)); } catch { }
    try { if (window.caches) (await caches.keys()).filter(k => !/shell/.test(k)).forEach(k => caches.delete(k)); } catch { }   // saved map tiles show where you've been
    // nothing on this page may write again before the reload (the trail and Explored Map save as the page closes)
    try { Storage.prototype.setItem = function () { }; } catch { }
    toast('Everything this map kept on the phone is erased. Reloading\u2026', 2500);
    setTimeout(() => { try { location.reload(); } catch { } }, 1200);
  }
  function holdToWipe(btn) {
    let t = null, start = 0, raf = 0; const fill = btn.querySelector('.pv-fill') || btn.appendChild(Object.assign(document.createElement('span'), { className: 'pv-fill' }));
    const stop = () => { clearTimeout(t); cancelAnimationFrame(raf); fill.style.width = '0'; };
    const step = () => { fill.style.width = Math.min(100, (Date.now() - start) / 30) + '%'; raf = requestAnimationFrame(step); };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); start = Date.now(); step(); t = setTimeout(() => { stop(); panicWipe(); }, 3000); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
    btn.addEventListener('click', e => { e.stopPropagation(); if (!t || Date.now() - start < 3000) toast('Press and hold for 3 seconds to erase everything', 2500); });
  }

  // ---------- the Privacy section in the More menu ----------
  const menu = document.getElementById('menu'); if (!menu) return;
  const closeMenu = () => { menu.hidden = true; const mb = document.getElementById('moreBtn'); if (mb) mb.setAttribute('aria-expanded', 'false'); };
  const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  function item(id, icon, name, note, onClick, sw) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id; if (sw) b.setAttribute('role', 'switch');
    b.addEventListener('click', e => { if (b.classList.contains('pv-hold')) return; onClick(e); });
    b._paint = () => { const n = typeof note === 'function' ? note() : note; b.innerHTML = icon + esc(name) + `<small class="mh">${esc(n)}</small>`; if (sw) b.setAttribute('aria-checked', String(!!sw())); };
    b._paint(); menu.appendChild(b); return b;
  }
  const gBtn = item('ghostBtn', ico('<path d="M6 20V10a6 6 0 0 1 12 0v10l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5Z"/><circle cx="10" cy="10" r=".8" fill="currentColor"/><circle cx="14" cy="10" r=".8" fill="currentColor"/>'), 'Ghost Mode',
    () => ghost() ? 'On: the map won\u2019t share your location with anyone, except SOS Share Location.' : 'Off: one tap stops the map sharing your location with anyone, except SOS Share Location.',
    () => { put(K.ghost, ghost() ? '0' : '1'); gBtn._paint(); toast(ghost() ? 'Ghost Mode on. Your location won\u2019t be shared.' : 'Ghost Mode off', 2600); }, ghost);
  const zBtn = item('homeZonesBtn', ico('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><circle cx="12" cy="14" r="2.2"/>'), 'Home Zones',
    () => { const n = zones().length; return n ? `${n} place${n === 1 ? '' : 's'} where your location isn\u2019t shared, except by SOS.` : 'Mark places like home or work where your location isn\u2019t shared, except by SOS.'; },
    () => { closeMenu(); zonesBox(); });
  const wBtn = item('autoWipeBtn', ico('<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/><path d="M12 11v5M10 14l2 2 2-2"/>'), 'Trip History Auto-Wipe',
    () => { const d = +get(K.wipe) || 0; return d ? `On: trips, recordings, place visits and the breadcrumb trail are erased after ${d} days.` : 'Off: your trip history stays until you delete it.'; },
    () => { closeMenu(); wipeBox(); });
  const lBtn = item('appLockBtn', ico('<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'), 'App Lock',
    () => lockSet() ? `On: asks for your PIN when the map opens and after ${(+get(K.away) || 2)} minutes away.` : 'Off: set a PIN to lock the map.',
    () => { closeMenu(); lockBox(); });
  const pBtn = item('panicBtn', ico('<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.5"/>'), 'Panic Wipe', 'Press and hold for 3 seconds to erase everything this map keeps on the phone.', () => { });
  pBtn.classList.add('pv-hold'); pBtn.style.color = '#c5221f'; holdToWipe(pBtn);
  const repaint = () => [gBtn, zBtn, wBtn, lBtn].forEach(b => b._paint());

  async function zonesBox() {
    const list = zones();
    const rows = list.map((z, i) => `<li><span>${esc(z.name)} <small>(${Math.round(z.r || 300)} m)</small></span><button type="button" value="del${i}" class="bad">Remove</button></li>`).join('');
    const v = await app.openDialog(`<h2>Home Zones</h2><p class="hint">Your location isn\u2019t shared inside these, even with Ghost Mode off. SOS Share Location still works. They stay on this phone.</p>
      ${rows ? `<ul class="pv-zones">${rows}</ul>` : '<p>No Home Zones yet.</p>'}
      <label>Name <input type="text" id="pvZName" maxlength="30" placeholder="Home"></label>
      <label>Size <select id="pvZR"><option value="150">Small, About 500 ft</option><option value="300" selected>Medium, About 1,000 ft</option><option value="800">Large, About Half a Mile</option></select></label>
      <div class="row"><button value="close">Close</button><button value="here">Add My Spot</button><button value="centre" class="go">Add Map Center</button></div>`);
    if (!v || v === 'close') return;
    if (/^del\d+$/.test(v)) { list.splice(+v.slice(3), 1); put(K.zones, JSON.stringify(list)); repaint(); return zonesBox(); }
    const name = (document.getElementById('pvZName') || {}).value || 'Home', r = +((document.getElementById('pvZR') || {}).value || 300);
    let ll = null;
    if (v === 'centre') ll = app.map.getCenter();
    else { const lc = app.liveCoords && app.liveCoords.state; ll = lc && lc.fix ? lc.fix : await new Promise(ok => { try { navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => ok(null), { timeout: 12000 }); } catch { ok(null); } }); }
    if (!ll) { toast('No GPS fix yet. Try Add Map Center instead.', 3500); return; }
    list.push({ name: name.trim().slice(0, 30) || 'Home', lat: +ll.lat.toFixed(5), lng: +ll.lng.toFixed(5), r }); put(K.zones, JSON.stringify(list)); repaint();
    toast(`${name} added to your Home Zones`, 2500);
  }
  async function wipeBox() {
    const cur = +get(K.wipe) || 0;
    const opt = (d, t) => `<button value="${d}"${d ? ' class="aw-red"' : ''}${cur === d ? ' aria-current="true"' : ''}><b>${t}</b></button>`;   // MJ (Dec 23): the day choices erase, so they're red
    const v = await app.openDialog(`<h2>Trip History Auto-Wipe</h2><p class="hint">Erases trips, recordings, place visits and the breadcrumb trail older than this, by itself. The breadcrumb trail starts fresh once it\u2019s older than that.</p>
      <div class="mapchoice">${opt(0, 'Off')}${opt(7, 'After 7 Days')}${opt(30, 'After 30 Days')}${opt(90, 'After 90 Days')}</div><p class="wipe-note" role="note">\u26a0\ufe0f Picking a number of days erases everything older than that right away. It can\u2019t be undone.</p><div class="row"><button value="close">Close</button></div>`);
    if (v == null || v === 'close') return;
    put(K.wipe, String(+v)); repaint();
    const n = autoWipe(); toast(+v ? `Trip history older than ${v} days will be erased${n ? `. ${n} old item${n === 1 ? '' : 's'} erased now.` : '.'}` : 'Auto-wipe off', 3500);
  }
  async function lockBox() {
    const on = lockSet();
    const v = await app.openDialog(`<h2>App Lock</h2><p class="hint">${on ? 'The map asks for your PIN when it opens and after you\u2019ve been away.' : 'Pick a PIN of 4 to 12 digits. Only a scrambled copy is kept on this phone, so if you forget it, the only way in is Panic Wipe.'}</p>
      ${on ? '' : '<label>PIN <input type="password" id="pvPin1" inputmode="numeric" maxlength="12" autocomplete="new-password"></label><label>PIN Again <input type="password" id="pvPin2" inputmode="numeric" maxlength="12" autocomplete="new-password"></label>'}
      <label>Lock After <select id="pvAway"><option value="1">1 Minute Away</option><option value="2">2 Minutes Away</option><option value="5">5 Minutes Away</option><option value="15">15 Minutes Away</option></select></label>
      <div class="row"><button value="close">Close</button>${on ? '<button value="off" class="bad">Turn Off App Lock</button><button value="save" class="go">Save</button>' : '<button value="set" class="go">Turn On App Lock</button>'}</div>`, () => { const s = document.getElementById('pvAway'); if (s) s.value = String(+get(K.away) || 2); });
    const away = (document.getElementById('pvAway') || {}).value;
    if (v === 'set') {
      const a = (document.getElementById('pvPin1') || {}).value || '', b = (document.getElementById('pvPin2') || {}).value || '';
      if (!/^\d{4,12}$/.test(a)) { toast('A PIN needs 4 to 12 digits', 3000); return; }
      if (a !== b) { toast('The two PINs don\u2019t match', 3000); return; }
      put(K.lock, JSON.stringify(await pinHash(a))); if (away) put(K.away, away); repaint(); toast('App Lock on', 2500);
    } else if (v === 'off') { put(K.lock, null); repaint(); toast('App Lock off', 2500); }
    else if (v === 'save' && away) { put(K.away, away); repaint(); toast('Saved', 1800); }
  }

  app.privacy = { ghost, zones, blocked, autoWipe, seal, open, lockNow, panicWipe, get locked() { return lockedNow; } };
  autoWipe(); setTimeout(autoWipe, 4000);   // once the trip log and trail have loaded
  if (lockSet()) lockNow();
})();
