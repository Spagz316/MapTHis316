// MapTHis316 add-on: Auto Car/Truck Switch (MJ, Dec 20). Four ways to switch between Car and Truck without touching
// the map, each with a short explanation, each off until you turn it on, all in Tools › More › Settings ›
// Auto Car/Truck Switch:
// - Bluetooth Device (Android app only): connecting to the device you pick (the truck's radio or a headset you only
//   use in the truck) switches to Truck; when it has been disconnected for a minute, back to Car. A short drop-out
//   doesn't count.
// - NFC Tag (Android app only): tap your Truck tag or your Car tag on the back of the phone. Setting a tag up writes a
//   small link onto it (when the tag allows), so tapping works even with the map closed; any other tag is
//   remembered by its number and works while the map is open.
// - QR Code: print a Truck code and a Car code (made here, nothing leaves the phone). Scan one with the Scan Code tool
//   (it shows in the Tools bar while this is on) or the phone's own camera.
// - Truck Yard: save your yard's spot. When you leave the yard after stopping there a few minutes, the map switches
//   over: you came in the car and leave in the truck, or the other way round. Driving past doesn't count.
// Switching to Truck opens the New England Trucking Map with Truck directions; switching to Car goes back to My Map.
// The miles follow, because Truck Miles count on the trucking map and Car Miles on the others (drive-aids.js).
// Battery (MJ's rule): nothing runs while everything is off. Bluetooth and NFC are Android's own listeners, only on
// while their switch is on. Truck Yard has no GPS of its own worth counting: it listens only while the map is on
// screen and the phone already shares one GPS between all of the map's features. The QR scanner and the camera run
// only while the scanner is open, and close after a minute. No Google services (the QR reader and maker are small
// open-source files kept in lib/: jsQR, Apache-2.0, and qrcode-generator, MIT).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || typeof window.switchMap !== 'function') return;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const C = window.Capacitor, inApp = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
  const Nat = inApp && C.Plugins ? C.Plugins.AutoSwitch : null;
  const KEY = 'myMapAutoSw', LAST = 'myMapAutoSwLast', YARD = 'myMapAutoSwYard';
  const SITE = 'https://spagz316.github.io/MapTHis316/';
  const BT_GRACE = 60000;          // a Bluetooth drop-out shorter than this doesn't switch back to Car
  const YARD_STAY = 3 * 60000;     // stopped in the yard at least this long before leaving it counts
  const PENDING_MAX = 12 * 3600e3; // a Bluetooth event from while the map was closed counts if it's newer than this
  const LINK_MAX = 2 * 60000;      // a tag or code that opened the map counts only if it's this fresh (review, Dec 20)

  const DEF = { bt: { on: false, address: '', name: '' }, nfc: { on: false, truck: '', car: '' }, qr: { on: false }, yard: { on: false, lat: null, lng: null, r: 200, name: '' } };
  function load() {
    let s = {}; try { s = JSON.parse(store.get(KEY) || '{}') || {}; } catch { }
    const o = {}; Object.keys(DEF).forEach(k => { o[k] = { ...DEF[k], ...(s[k] && typeof s[k] === 'object' ? s[k] : {}) }; });
    if (!inApp) { o.bt.on = false; o.nfc.on = false; }   // these two need the phone's own Bluetooth and NFC
    return o;
  }
  let cfg = load();
  const saveCfg = () => { store.set(KEY, JSON.stringify(cfg)); paintItem(); };
  const anyOn = () => cfg.bt.on || cfg.nfc.on || cfg.qr.on || cfg.yard.on;

  // ---------- the switch itself ----------
  const kindNow = () => app.curMap === 'trk' ? 'truck' : 'car';
  const BY = { bt: 'Bluetooth', nfc: 'NFC tag', qr: 'QR code', yard: 'Truck Yard', link: 'link', undo: 'Undo' };
  let lastAt = 0;
  function apply(to, by, why) {
    if (to !== 'truck' && to !== 'car') return false;
    if (to === kindNow()) { if (by === 'nfc' || by === 'qr') toast(`Already on ${to === 'truck' ? 'Truck' : 'Car'}`, 1800); return false; }
    if (Date.now() - lastAt < 4000) return false;   // two tags or scans in a row: the first one counts
    lastAt = Date.now();
    const back = { map: app.curMap, mode: app.mode };
    if (to === 'truck') {
      window.switchMap('trk');
      // Truck directions on the trucking map (the trucking map can also keep Car directions if you pick them by hand)
      const b = document.querySelector('#dirbar [data-mode="truck"]');
      if (b && app.mode !== 'truck') b.click();
    } else window.switchMap('main');
    if (app.nav && app.nav.on && typeof app.nav.resume === 'function') { try { app.nav.resume(); } catch { } }
    store.set(LAST, JSON.stringify({ to, by, at: Date.now() }));
    undoPill(`Switched to ${to === 'truck' ? 'Truck' : 'Car'}${why ? ': ' + why : ''}`, back);
    paintItem();
    document.dispatchEvent(new CustomEvent('mapthis316:autoswitch', { detail: { to, by } }));
    return true;
  }

  // a short note with Undo, like the big GPS apps, so a switch you didn't want is one tap to put back
  let pill = null, pillT = null;
  function undoPill(text, back) {
    if (!pill) {
      pill = document.createElement('div'); pill.id = 'asUndo'; pill.className = 'mt-trim'; pill.setAttribute('role', 'status');
      pill.innerHTML = '<span></span><button type="button">Undo</button>';
      document.body.appendChild(pill);
    }
    pill.querySelector('span').textContent = text;
    pill.querySelector('button').onclick = e => {
      e.stopPropagation(); clearTimeout(pillT); pill.hidden = true;
      if (back.map && back.map !== app.curMap) window.switchMap(back.map);
      const b = back.mode && document.querySelector(`#dirbar [data-mode="${back.mode}"]`);
      if (b && !b.hidden && app.mode !== back.mode) b.click();
      store.set(LAST, JSON.stringify({ to: kindNow(), by: 'undo', at: Date.now() }));
      lastAt = Date.now(); paintItem();
    };
    pill.hidden = false; clearTimeout(pillT); pillT = setTimeout(() => { pill.hidden = true; }, 7000);
  }

  // a link or code: mapthis316://switch/truck, or the website with ?switch=truck
  function parseCode(text) {
    const t = String(text || '').trim();
    let m = /^mapthis316:\/\/switch\/(truck|car)\/?$/i.exec(t);
    if (m) return m[1].toLowerCase();
    try {
      const u = new URL(t);   // the site itself, with no user@ part (a look-alike trick)
      if (!u.username && !u.password && u.origin + u.pathname.replace(/index\.html$/, '') === SITE) { const s = (u.searchParams.get('switch') || '').toLowerCase(); if (s === 'truck' || s === 'car') return s; }
    } catch { }
    return null;
  }
  const codeFor = kind => inApp ? `mapthis316://switch/${kind}` : `${SITE}?switch=${kind}`;

  // ---------- Truck Yard (geofence) ----------
  const yard = (() => { try { return JSON.parse(store.get(YARD) || 'null'); } catch { return null; } })() || { inside: false, since: 0 };
  let watch = null;
  const pend = { side: '', n: 0, t: 0 };   // a change waiting for more fixes to agree
  const metres = (a, b) => app.map.distance([a.lat, a.lng], [b.lat, b.lng]);
  function onYardFix(pos) {
    if (!cfg.yard.on || cfg.yard.lat == null) return;
    const c = pos && pos.coords; if (!c) return;
    const acc = typeof c.accuracy === 'number' ? c.accuracy : 50;
    if (acc > 100) return;   // a rough fix can't tell inside from outside a yard
    const d = metres({ lat: c.latitude, lng: c.longitude }, cfg.yard), r = +cfg.yard.r || 200, t = pos.timestamp || Date.now();
    // Friday build: one rough fix must not flip inside and outside. A change counts only after three fixes in a row agree.
    const side = !yard.inside && d <= r ? 'in' : yard.inside && d > r + Math.max(50, acc) ? 'out' : '';
    if (!side) { pend.side = ''; pend.n = 0; return; }
    if (pend.side !== side) { pend.side = side; pend.n = 0; pend.t = t; }
    if (++pend.n < 3) return;
    pend.side = ''; pend.n = 0;
    if (side === 'in') { yard.inside = true; yard.since = pend.t; store.set(YARD, JSON.stringify(yard)); return; }
    {
      const stayed = t - yard.since;
      yard.inside = false; yard.since = 0; store.set(YARD, JSON.stringify(yard));
      if (stayed >= YARD_STAY) {
        const to = kindNow() === 'truck' ? 'car' : 'truck';
        const go = () => apply(to, 'yard', `left ${cfg.yard.name || 'your truck yard'}`);
        if (app.replaying) setTimeout(go, 1500); else go();   // catching up on a drive made with the screen off
      }
    }
  }
  function yardWatch() {
    const want = cfg.yard.on && cfg.yard.lat != null && document.visibilityState === 'visible' && navigator.geolocation;
    if (want && watch == null) { try { watch = navigator.geolocation.watchPosition(onYardFix, () => { }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }); } catch { watch = null; } }
    else if (!want && watch != null) { try { navigator.geolocation.clearWatch(watch); } catch { } watch = null; }
  }
  document.addEventListener('visibilitychange', yardWatch);

  // ---------- Bluetooth and NFC (the Android app's own listeners) ----------
  let btTimer = null;
  const heard = new Set();   // the app sends an event live and keeps it for later too: each one counts once
  const fresh = (k, e) => { if (!e || !e.at) return true; const id = k + e.at; if (heard.has(id)) return false; heard.add(id); return true; };
  function onBt(e) {
    if (!cfg.bt.on || !e || (cfg.bt.address && e.address && String(e.address).toUpperCase() !== String(cfg.bt.address).toUpperCase()) || !fresh('bt', e)) return;
    const name = cfg.bt.name || 'your Bluetooth device';
    if (e.connected) { clearTimeout(btTimer); btTimer = null; apply('truck', 'bt', `connected to ${name}`); return; }
    const left = BT_GRACE - (Date.now() - (e.at || Date.now()));
    clearTimeout(btTimer);
    btTimer = setTimeout(() => { btTimer = null; apply('car', 'bt', `${name} disconnected`); }, Math.max(0, left));
  }
  function onTag(e) {
    if (!cfg.nfc.on || !e) return;
    let to = parseCode(e.uri);
    if (!to && e.uid) to = e.uid === cfg.nfc.truck ? 'truck' : e.uid === cfg.nfc.car ? 'car' : null;
    if (to) apply(to, 'nfc', `${to === 'truck' ? 'Truck' : 'Car'} tag`);
  }
  function onLink(e) {
    const to = e && parseCode(e.uri); if (!to || !fresh('link', e)) return;
    if (e.via === 'nfc') { if (cfg.nfc.on) apply(to, 'nfc', `${to === 'truck' ? 'Truck' : 'Car'} tag`); else toast('NFC Tag switching is off. Turn it on in More \u203a Settings \u203a Auto Car/Truck Switch.', 4200); }
    else if (cfg.qr.on) apply(to, 'qr', `${to === 'truck' ? 'Truck' : 'Car'} code`);
    else toast('QR Code switching is off. Turn it on in More \u203a Settings \u203a Auto Car/Truck Switch.', 4200);
  }
  const natCall = async (fn, arg) => { if (!Nat || typeof Nat[fn] !== 'function') return null; try { return await Nat[fn](arg || {}); } catch (err) { return { error: (err && err.message) || 'failed' }; } };
  function natSync() {
    if (!Nat) return;
    natCall('btWatch', { address: cfg.bt.on ? cfg.bt.address : '' });
    natCall('nfcListen', { on: cfg.nfc.on });
  }
  async function natPending() {
    const p = await natCall('pending'); if (!p || p.error) return;
    if (p.bt && cfg.bt.on && Date.now() - p.bt.at < PENDING_MAX) onBt(p.bt);
    if (p.link && Date.now() - p.link.at < LINK_MAX) onLink(p.link);
  }
  if (Nat) {
    try { Nat.addListener('bt', onBt); Nat.addListener('tag', onTag); Nat.addListener('link', onLink); } catch { }
    natSync();
    natPending();
    // Nearby Devices taken away in the phone's settings: say so, rather than a Bluetooth switch that quietly does nothing
    if (cfg.bt.on) natCall('btPermission').then(r => { if (r && r.bt && r.bt !== 'granted') setTimeout(() => toast('Bluetooth switching needs the Nearby Devices permission again. Allow it in the phone\u2019s settings for MapTHis316.', 5000), 2500); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') natPending(); });
  }

  // ---------- a code in the website's address (the phone's camera opened it) ----------
  (() => {
    let q; try { q = new URLSearchParams(location.search); } catch { return; }
    const s = (q.get('switch') || '').toLowerCase(); if (s !== 'truck' && s !== 'car') return;
    q.delete('switch');
    try { history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch { }
    setTimeout(() => onLink({ uri: `${SITE}?switch=${s}`, via: 'qr' }), 600);
  })();

  // ---------- QR codes: scanner and maker ----------
  const libs = {};
  function lib(src, name) {
    if (window[name]) return Promise.resolve(window[name]);
    return libs[src] || (libs[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => window[name] ? ok(window[name]) : no(new Error(name)); s.onerror = () => { delete libs[src]; no(new Error(name)); }; document.head.appendChild(s); }));
  }
  const css = document.createElement('style');
  css.textContent = `
  #asScan { position:fixed; inset:0; z-index:3000; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.55); }
  #asScan[hidden], #asUndo[hidden] { display:none; }
  #asUndo { position:fixed; z-index:2500; left:50%; transform:translateX(-50%); top:calc(70px + env(safe-area-inset-top)); display:flex; align-items:center; gap:12px; max-width:92vw;
    background:var(--bg, #fff); color:var(--ink, #202124); border:2px solid #1a73e8; border-radius:22px; padding:6px 6px 6px 14px; box-shadow:0 2px 10px rgba(0,0,0,.25); font:600 14px/1.3 system-ui, sans-serif; }
  #asUndo button { border:0; border-radius:16px; padding:7px 14px; background:#1a73e8; color:#fff; font-weight:700; cursor:pointer; flex:none; }
  body.dark #asUndo { background:#202124; border-color:#8ab4f8; } body.dark #asUndo button { background:#8ab4f8; color:#202124; }
  body.hivis #asUndo { border-color:#000; } body.hivis #asUndo button { background:#000; color:#ffeb3b; }
  #asScan .as-box { width:min(92vw, 380px); background:var(--bg, #fff); color:var(--ink, #202124); border:2px solid #1a73e8; border-radius:16px; padding:16px; box-shadow:0 8px 32px rgba(0,0,0,.35); }
  #asScan h2 { margin:0 0 8px; font-size:18px; }
  #asScan p { margin:0 0 12px; font-size:14px; color:var(--muted, #5f6368); }
  #asScan video { width:100%; aspect-ratio:1; object-fit:cover; border-radius:12px; background:#000; display:block; }
  #asScan .row { display:flex; justify-content:flex-end; margin-top:14px; }
  #asScan .row button { min-height:42px; padding:0 16px; border-radius:21px; border:1px solid var(--line, #dadce0); background:none; color:inherit; }
  body.dark #asScan .as-box { background:#202124; border-color:#8ab4f8; }
  body.hivis #asScan .as-box { border-color:#000; }
  .as-list { list-style:none; margin:4px 0 0; padding:0; }
  .as-item { border:1.5px solid var(--line, #dadce0); border-radius:12px; padding:10px 12px; margin:0 0 10px; }
  .as-top { display:flex; align-items:center; gap:10px; }
  .as-top svg { width:24px; height:24px; flex:none; }
  .as-top b { flex:1; font-size:15px; }
  .as-item .mh { display:block; font-size:12.5px; color:var(--muted, #5f6368); }
  .as-sw { width:46px; height:26px; border-radius:13px; border:0; background:#9aa0a6; position:relative; flex:none; padding:0; cursor:pointer; }
  .as-sw::after { content:''; position:absolute; top:3px; left:3px; width:20px; height:20px; border-radius:50%; background:#fff; transition:left .15s; }
  .as-sw[aria-checked="true"] { background:#1a73e8; } .as-sw[aria-checked="true"]::after { left:23px; }
  .as-sw:disabled { opacity:.45; cursor:default; }
  .as-act { display:flex; flex-wrap:wrap; gap:8px; margin-top:4px; }
  .as-act button { min-height:36px; padding:0 14px; border-radius:18px; border:1px solid #1765cc; background:none; color:#1765cc; font-weight:600; }
  body.dark .as-act button { border-color:#8ab4f8; color:#8ab4f8; } body.dark .as-sw[aria-checked="true"] { background:#8ab4f8; }
  body.hivis .as-sw[aria-checked="true"] { background:#000; }
  .as-codes { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:8px 0; }
  .as-codes figure { margin:0; text-align:center; } .as-codes img { width:100%; background:#fff; border-radius:8px; image-rendering:pixelated; }
  .as-codes figcaption { font-weight:700; margin-top:4px; }
  .as-last { font-size:12.5px; color:var(--muted, #5f6368); margin:2px 0 8px; }`;
  document.head.appendChild(css);

  const scan = { el: null, stream: null, timer: null, raf: 0, opening: false, back: null };
  function closeScan() {
    if (scan.stream) { scan.stream.getTracks().forEach(t => { try { t.stop(); } catch { } }); scan.stream = null; }
    clearTimeout(scan.timer); scan.timer = null; cancelAnimationFrame(scan.raf); scan.raf = 0;
    if (scan.el && !scan.el.hidden) {
      const v = scan.el.querySelector('video'); if (v) v.srcObject = null; scan.el.hidden = true;
      const b = scan.back; scan.back = null; if (b && b.isConnected && b.offsetParent) b.focus({ preventScroll: true });
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') closeScan(); });
  async function openScan() {
    if (scan.stream || scan.opening) return;   // already open or opening: one camera at a time
    scan.opening = true;
    try { await openScan2(); } finally { scan.opening = false; }
  }
  async function openScan2() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('This browser can\u2019t use the camera for scanning.', 3500); return; }
    if (!scan.el) {
      scan.el = document.createElement('div'); scan.el.id = 'asScan'; scan.el.hidden = true; scan.el.setAttribute('role', 'dialog'); scan.el.setAttribute('aria-label', 'Scan Code'); scan.el.setAttribute('aria-modal', 'true');
      scan.el.innerHTML = '<div class="as-box"><h2>Scan Code</h2><p>Point the camera at your Truck or Car code.</p><video playsinline muted></video><div class="row"><button type="button" id="asScanClose">Close</button></div></div>';
      document.body.appendChild(scan.el);
      scan.el.querySelector('#asScanClose').onclick = closeScan;
      scan.el.addEventListener('click', e => { if (e.target === scan.el) closeScan(); });
      // keyboard: Escape closes, Tab stays on the Close button (the only control in the box)
      scan.el.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); closeScan(); }
        else if (e.key === 'Tab') { e.preventDefault(); scan.el.querySelector('#asScanClose').focus(); }
      });
    }
    let jsQR;
    try { jsQR = await lib('lib/jsQR-1.4.0.js', 'jsQR'); } catch { toast('Couldn\u2019t load the code reader. Try again with signal once, then it\u2019s kept.', 4000); return; }
    try { scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 960 } }, audio: false }); }
    catch (err) { toast(err && err.name === 'NotAllowedError' ? 'The camera isn\u2019t allowed. Allow it for MapTHis316 in the phone\u2019s settings to scan codes.' : 'Couldn\u2019t start the camera.', 4500); return; }
    const v = scan.el.querySelector('video'); v.srcObject = scan.stream;
    scan.back = document.activeElement; scan.el.hidden = false; scan.el.querySelector('#asScanClose').focus({ preventScroll: true });
    try { await v.play(); } catch { }
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    let next = 0;
    const tick = now => {
      if (!scan.stream) return;
      scan.raf = requestAnimationFrame(tick);
      if (now < next || !v.videoWidth) return;
      next = now + 250;   // four looks a second is plenty, and easy on the battery
      const k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
      cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
      cx.drawImage(v, 0, 0, cv.width, cv.height);
      const r = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
      if (!r || !r.data) return;
      const to = parseCode(r.data);
      if (!to) { toast('That isn\u2019t a MapTHis316 Truck or Car code.', 2200); next = now + 2000; return; }
      closeScan();
      if (!apply(to, 'qr', `${to === 'truck' ? 'Truck' : 'Car'} code`) && to !== kindNow()) toast('Scanned. Try again in a few seconds.', 2200);
    };
    scan.raf = requestAnimationFrame(tick);
    scan.timer = setTimeout(() => { closeScan(); toast('Scanner closed after a minute to save battery.', 2600); }, 60000);
  }
  async function qrImg(text) {
    const qrcode = await lib('lib/qrcode-generator-1.4.4.js', 'qrcode');
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createDataURL(8, 4);
  }
  async function codesBox() {
    let t, c;
    try { [t, c] = await Promise.all([qrImg(codeFor('truck')), qrImg(codeFor('car'))]); } catch { toast('Couldn\u2019t load the code maker. Try again with signal once, then it\u2019s kept.', 4000); return; }
    const v = await app.openDialog(`<h2>Truck and Car Codes</h2>
      <p>Print these or save them, and stick each one where you get in: the Truck code in the truck, the Car code in the car.</p>
      <div class="as-codes"><figure><img src="${t}" alt="Truck code"><figcaption>Truck</figcaption></figure><figure><img src="${c}" alt="Car code"><figcaption>Car</figcaption></figure></div>
      <p class="hint">${inApp ? 'Scan one with the Scan Code tool, or with the phone\u2019s own camera, which opens the app.' : 'Scan one with the Scan Code tool, or with the phone\u2019s own camera, which opens this map.'} The codes hold no location or personal details.</p>
      <div class="row"><button value="close">Close</button><button value="print" class="go">Print or Save</button></div>`);
    if (v !== 'print') return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>MapTHis316 Truck and Car Codes</title><style>body{font-family:system-ui,sans-serif;text-align:center}figure{display:inline-block;margin:24px}img{width:6cm;height:6cm;image-rendering:pixelated}figcaption{font-size:28px;font-weight:700}</style></head><body><figure><img src="${t}" alt="Truck code"><figcaption>Truck</figcaption></figure><figure><img src="${c}" alt="Car code"><figcaption>Car</figcaption></figure></body></html>`;
    const w = inApp ? null : window.open('', '_blank');
    if (w && w.document) { w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch { } }, 300); return; }
    // in the app (or with pop-ups blocked) the page goes to Downloads, ready to print from the phone's Files app
    const a = document.createElement('a'); a.download = 'mapthis316-truck-car-codes.html';
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    if (!inApp) toast('Saved the codes as a page you can open and print', 3000);
  }

  // ---------- the Scan Code tool (only while QR Code is on) ----------
  const dock = document.querySelector('.dock');
  let tool = null;
  function paintTool() {
    if (!dock) return;
    if (cfg.qr.on && !tool) {
      tool = document.createElement('button'); tool.type = 'button'; tool.id = 'tScanCode'; tool.title = 'Scan your Truck or Car code';
      tool.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8 8h3v3H8zM13 13h3v3h-3zM13 8h3v3M8 13v3h3" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>Scan Code';
      tool.addEventListener('click', e => { e.stopPropagation(); openScan(); });
      const tail = dock.querySelector(':scope > #tDelete') || dock.querySelector(':scope > #moreBtn');
      dock.insertBefore(tool, tail);   // the Tools bar sorts itself A to Z (menu-fit.js)
    } else if (!cfg.qr.on && tool) { tool.remove(); tool = null; }
  }

  // ---------- the item in More › Settings and its box ----------
  const ICO = {
    item: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 15V9h8v6M11 11h3l2 2v2h-5" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="6" cy="16" r="1.6" stroke="currentColor" stroke-width="1.6"/><circle cx="14" cy="16" r="1.6" stroke="currentColor" stroke-width="1.6"/><path d="M15 4.5h5m0 0-2-2m2 2-2 2M20 20.5h-5m0 0 2-2m-2 2 2 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bt: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1e88e5"/><path d="m8 8 8 8-4 3.5v-15L16 8l-8 8" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>',
    nfc: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#8e24aa"/><path d="M8 7.5c1.6 2.8 1.6 6.2 0 9M11.2 6c2.3 3.7 2.3 8.3 0 12M14.4 4.5c3 4.6 3 10.4 0 15" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>',
    qr: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" fill="#00897b"/><path d="M6 6h4v4H6zM14 6h4v4h-4zM6 14h4v4H6zM14 14h2v2h-2zM16 16h2v2h-2z" fill="#fff"/></svg>',
    yard: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.6 7.5 13.5 7.5 13.5s7.5-7.9 7.5-13.5A7.5 7.5 0 0 0 12 1.5Z" fill="#e65100"/><path d="M7.5 11V7.5h5.5V11M13 8.8h1.8l1.4 1.4V11H13" fill="#fff"/></svg>'
  };
  const item = document.createElement('button');
  item.type = 'button'; item.id = 'autoSwBtn';
  function summary() {
    const on = [cfg.bt.on && 'Bluetooth', cfg.nfc.on && 'NFC Tag', cfg.qr.on && 'QR Code', cfg.yard.on && 'Truck Yard'].filter(Boolean);
    return on.length ? 'On: ' + on.join(', ') + '.' : 'Off: switch between Car and Truck by Bluetooth, NFC tag, QR code or your truck yard.';
  }
  function paintItem() {
    item.innerHTML = ICO.item + 'Auto Car/Truck Switch' + `<small class="mh">${esc(summary())}</small>`;
    item.dataset.on = anyOn() ? '1' : '0';
    paintTool(); yardWatch();
  }
  item.addEventListener('click', e => { e.stopPropagation(); box(); });
  const menu = document.getElementById('menu'); if (menu) menu.appendChild(item);

  function lastLine() {
    let l = null; try { l = JSON.parse(store.get(LAST) || 'null'); } catch { }
    if (!l || !l.at) return '';
    const t = new Date(l.at), fmt = app.fmtClock || (d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    const day = new Date().toDateString() === t.toDateString() ? 'today' : t.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `<p class="as-last">Last switch: ${l.to === 'truck' ? 'Truck' : 'Car'}, by ${esc(BY[l.by] || 'hand')}, ${day} at ${esc(fmt(t))}.</p>`;
  }
  function row(k, title, text, actions, disabled) {
    const on = !!cfg[k].on;
    return `<li class="as-item" data-k="${k}"><div class="as-top">${ICO[k]}<b>${title}</b><button type="button" class="as-sw" role="switch" aria-checked="${on}" aria-label="${title}" data-sw="${k}"${disabled ? ' disabled' : ''}></button></div>
      <small class="mh">${text}</small>${actions ? `<div class="as-act">${actions}</div>` : ''}</li>`;
  }
  async function box() {
    if (typeof app.openDialog !== 'function') return;
    const btText = !inApp ? 'In the Android app only.' : cfg.bt.address ? `Connecting to ${esc(cfg.bt.name || 'your device')} switches to Truck; a minute after it disconnects, back to Car. A short drop-out doesn\u2019t count.` : 'Pick the truck\u2019s radio or a headset you only use in the truck. Connecting switches to Truck; a minute after it disconnects, back to Car.';
    const nfcState = cfg.nfc.truck || cfg.nfc.car ? ` Set up: ${[cfg.nfc.truck && 'Truck tag', cfg.nfc.car && 'Car tag'].filter(Boolean).join(' and ')}.` : '';
    const nfcText = !inApp ? 'In the Android app only.' : 'Tap your Truck tag or your Car tag on the back of the phone. Set up each tag once here; it works even with the map closed.' + nfcState;
    const qrText = 'Print a Truck code and a Car code, then scan one with the Scan Code tool (in the Tools bar while this is on) or the phone\u2019s camera.';
    const yardText = cfg.yard.lat != null ? `When you leave ${esc(cfg.yard.name || 'your yard')} after stopping there 3 minutes or more, the map switches over: came in the car, leave in the truck, and the other way round. Driving past doesn\u2019t count.` : 'Save your truck yard\u2019s spot. When you leave it after stopping there a few minutes, the map switches between Car and Truck. Driving past doesn\u2019t count.';
    const v = await app.openDialog(`<h2>Auto Car/Truck Switch</h2>
      <p>Truck opens the New England Trucking Map with Truck directions, and Truck Miles count. Car goes back to My Map, and Car Miles count. Each way is off until you turn it on.</p>
      ${lastLine()}
      <ul class="as-list">
        ${row('bt', 'Bluetooth Device', btText, inApp ? `<button type="button" value="bt-pick">${cfg.bt.address ? 'Change Device' : 'Pick Device'}</button>` : '', !inApp)}
        ${row('nfc', 'NFC Tag', nfcText, inApp ? '<button type="button" value="nfc-truck">Set Up Truck Tag</button><button type="button" value="nfc-car">Set Up Car Tag</button>' : '', !inApp)}
        ${row('qr', 'QR Code', qrText, '<button type="button" value="qr-make">Make Codes</button><button type="button" value="qr-scan">Scan Now</button>')}
        ${row('yard', 'Truck Yard', yardText, `<button type="button" value="yard-here">${cfg.yard.lat != null ? 'Move to My Spot' : 'Save My Spot'}</button><button type="button" value="yard-centre">Use Map Center</button>`)}
      </ul>
      <div class="row"><button value="close" class="go">Done</button></div>`, () => {
      const f = document.querySelector('dialog form') || document;
      f.querySelectorAll('.as-act button').forEach(b => { b.type = 'submit'; });   // these close the box and open their step
      f.querySelectorAll('.as-sw').forEach(b => b.addEventListener('click', ev => { ev.preventDefault(); toggle(b.dataset.sw, b); }));
    });
    if (!v || v === 'close') return;
    const again = await step(v);
    if (again !== false) box();
  }
  // a switch in the box: turning one on that needs setting up first starts that step
  async function toggle(k, b) {
    const want = !cfg[k].on;
    if (want && k === 'bt' && !cfg.bt.address) { b.closest('dialog').close('bt-pick'); return; }
    if (want && k === 'nfc' && !cfg.nfc.truck && !cfg.nfc.car) { b.closest('dialog').close('nfc-truck'); return; }
    if (want && k === 'yard' && cfg.yard.lat == null) { b.closest('dialog').close('yard-here'); return; }
    if (want && k === 'nfc') { const s = await natCall('status'); if (s && s.nfc === 'none') { toast('This phone has no NFC.', 3000); return; } if (s && s.nfc === 'off') toast('NFC is off on this phone. Turn it on in the phone\u2019s settings for tags to work.', 4500); }
    if (want && k === 'bt') { const s = await natCall('btPermission'); if (s && s.bt !== 'granted') { toast('Bluetooth needs the Nearby Devices permission to see your device connect.', 4500); return; } }
    cfg[k].on = want; saveCfg(); natSync();
    if (k === 'yard') { yard.inside = false; yard.since = 0; store.set(YARD, JSON.stringify(yard)); }
    b.setAttribute('aria-checked', String(want));
    toast(`${{ bt: 'Bluetooth', nfc: 'NFC Tag', qr: 'QR Code', yard: 'Truck Yard' }[k]} switching ${want ? 'on' : 'off'}`, 1800);
  }
  async function step(v) {
    if (v === 'bt-pick') {
      const perm = await natCall('btPermission', { ask: true });
      if (!perm || perm.bt !== 'granted') { toast('Bluetooth needs the Nearby Devices permission. You can allow it in the phone\u2019s settings for MapTHis316.', 5000); return; }
      const r = await natCall('btDevices');
      const list = (r && r.devices) || [];
      if (r && r.denied) { toast('Bluetooth needs the Nearby Devices permission. You can allow it in the phone\u2019s settings for MapTHis316.', 5000); return; }
      if (!list.length) { toast(r && r.off ? 'Bluetooth is off. Turn it on and pair your device first.' : 'No paired Bluetooth devices yet. Pair it in the phone\u2019s settings first.', 4500); return; }
      list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      const pick = await app.openDialog(`<h2>Pick Device</h2><p>The one that only connects in the truck.</p><div class="mapchoice">${list.map((d, i) => `<button value="d${i}"${d.address === cfg.bt.address ? ' aria-current="true"' : ''}><b>${esc(d.name || 'Unnamed Device')}</b></button>`).join('')}</div><div class="row"><button value="cancel">Cancel</button></div>`);
      const d = /^d\d+$/.test(pick || '') ? list[+pick.slice(1)] : null;
      if (!d) return;
      cfg.bt = { on: true, address: d.address, name: String(d.name || 'your device').slice(0, 40) }; saveCfg(); natSync();
      toast(`Bluetooth switching on: ${cfg.bt.name}`, 2600); return;
    }
    if (v === 'nfc-truck' || v === 'nfc-car') {
      const kind = v.slice(4), s = await natCall('status');
      if (s && s.nfc === 'none') { toast('This phone has no NFC.', 3000); return; }
      if (s && s.nfc === 'off') { toast('NFC is off on this phone. Turn it on in the phone\u2019s settings, then try again.', 4500); return; }
      toast(`Hold your ${kind === 'truck' ? 'Truck' : 'Car'} tag to the back of the phone. Setting it up replaces anything already stored on the tag.`, 20000);
      const r = await natCall('nfcSetup', { uri: `mapthis316://switch/${kind}` });
      if (r && /no nfc/i.test(r.error || '')) { toast('This phone has no NFC.', 3000); return; }
      if (r && r.error === 'canceled') return;
      if (!r || r.error || !r.uid) { toast(r && r.error === 'timeout' ? 'No tag found. Try again and hold it still for a second.' : 'Couldn\u2019t read that tag. Try again.', 3500); return; }
      cfg.nfc[kind] = String(r.uid); if (cfg.nfc[kind === 'truck' ? 'car' : 'truck'] === cfg.nfc[kind]) cfg.nfc[kind === 'truck' ? 'car' : 'truck'] = '';
      cfg.nfc.on = true; saveCfg(); natSync();
      toast(r.wrote ? `${kind === 'truck' ? 'Truck' : 'Car'} tag ready. It works even with the map closed.` : `${kind === 'truck' ? 'Truck' : 'Car'} tag remembered. This tag can\u2019t be written, so it works while the map is open.`, 4500);
      return;
    }
    if (v === 'qr-make') { await codesBox(); return; }
    if (v === 'qr-scan') { openScan(); return false; }
    if (v === 'yard-here' || v === 'yard-centre') {
      let ll = null;
      if (v === 'yard-centre') ll = app.map.getCenter();
      else ll = await new Promise(ok => { try { navigator.geolocation.getCurrentPosition(p => ok(p.coords.accuracy <= 100 ? { lat: p.coords.latitude, lng: p.coords.longitude } : null), () => ok(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }); } catch { ok(null); } });
      if (!ll) { toast('No good GPS fix yet. Try again outside, or move the map onto the yard and use Map Center.', 4500); return; }
      const name = await app.openDialog(`<h2>Truck Yard</h2><label for="asYardName">Name</label><input type="text" id="asYardName" maxlength="30" placeholder="Truck Yard" value="${esc(cfg.yard.name || '')}">
        <label for="asYardR">Size</label><select id="asYardR"><option value="120">Small, About 400 ft</option><option value="200">Medium, About 650 ft</option><option value="400">Large, About a Quarter Mile</option></select>
        <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => { const s = document.getElementById('asYardR'); if (s) s.value = String(cfg.yard.r || 200); });
      if (name !== 'ok') return;
      const nm = ((document.getElementById('asYardName') || {}).value || '').trim().slice(0, 30), r = +((document.getElementById('asYardR') || {}).value) || 200;
      cfg.yard = { on: true, lat: +ll.lat.toFixed(5), lng: +ll.lng.toFixed(5), r: [120, 200, 400].includes(r) ? r : 200, name: nm };
      yard.inside = false; yard.since = 0; store.set(YARD, JSON.stringify(yard)); saveCfg();
      toast(`${nm || 'Truck Yard'} saved. Truck Yard switching on.`, 2800);
      return;
    }
  }

  paintItem();
  app.autoSwitch = { apply, parseCode, codeFor, get cfg() { return cfg; }, openScan, open: box, _yardFix: onYardFix, _bt: onBt, _tag: onTag, _link: onLink, _yard: yard };
})();
