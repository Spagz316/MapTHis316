// Headless checks for the Android app add-on (app/android-app.js) inside the real map page, built by app/build-www.mjs.
// A fake Capacitor stands in for the phone: its MapApp plugin keeps fixes the way the app's GPS service does.
// Run: npm test   (needs npm ci first)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');
const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www-test');
execFileSync(process.execPath, [path.join(__dirname, 'build-www.mjs'), WWW], { stdio: 'inherit' });

const out = []; let failed = 0;
const ok = (cond, what) => { out.push((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const serve = url => {
  if (!url.startsWith('https://localhost/')) return null;
  const f = path.join(WWW, decodeURIComponent(new URL(url).pathname));
  if (!f.startsWith(WWW) || !fs.existsSync(f)) return null;
  return fs.readFileSync(f);
};
const interceptor = requestInterceptor(request => {
  const body = serve(request.url);
  if (body) return new Response(body, { headers: { 'Content-Type': /\.js$/.test(request.url) ? 'application/javascript' : /\.css$/.test(request.url) ? 'text/css' : 'application/octet-stream' } });
  out.push('note: not served ' + request.url);
  return new Response('', { status: 404 });
});
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { const s = String(e && (e.stack || e.message) || e); if (!/Could not load (link|img)|navigation to another Document|Not implemented: HTMLCanvasElement/.test(s)) errors.push(s); });

function run(prefs) {
  const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://localhost/', runScripts: 'dangerously', resources: { interceptors: [interceptor] }, pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      for (const [k, v] of Object.entries(prefs || {})) w.localStorage.setItem(k, v);
      if (!w.Response) w.Response = Response;
      w.__vis = 'visible';
      Object.defineProperty(w.document, 'visibilityState', { get: () => w.__vis, configurable: true });
      Object.defineProperty(w.document, 'hidden', { get: () => w.__vis !== 'visible', configurable: true });
      w.__blobs = new Map(); let bn = 0;
      w.URL.createObjectURL = b => { const u = 'blob:https://localhost/' + (++bn); w.__blobs.set(u, b); return u; }; w.URL.revokeObjectURL = () => { };
      w.__web = [];
      w.fetch = async (u, opt) => {
        const url = new URL(typeof u === 'string' ? u : u.url, w.location.href).href;
        if (url.startsWith('blob:')) { const b = w.__blobs.get(url); return { ok: true, status: 200, blob: async () => b }; }
        const body = serve(url);
        if (body) return new w.Response(body, { status: 200 });
        w.__web.push(url);
        throw new TypeError('Failed to fetch');
      };
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() { }, removeListener() { }, addEventListener() { }, removeEventListener() { } }));
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.scrollTo = () => { };
      w.HTMLElement.prototype.showModal = function () { this.setAttribute('open', ''); };
      w.HTMLElement.prototype.close = function (v) { this.returnValue = v == null ? '' : v; this.removeAttribute('open'); this.onclose && this.onclose(); };
      w.WebSocket = class { constructor() { this.readyState = 0; } send() { } close() { } };
      // the WebView's own GPS (used while trip tracking is off)
      w.__webWatch = new Map(); let n = 1;
      Object.defineProperty(w.navigator, 'geolocation', { value: {
        watchPosition(okf) { const id = n++; w.__webWatch.set(id, okf); return id; }, clearWatch(id) { w.__webWatch.delete(id); },
        getCurrentPosition(okf, bad) { setTimeout(() => bad && bad({ code: 2 }), 5); } } });
      Object.defineProperty(w.navigator, 'permissions', { value: { query: async () => ({ state: 'prompt' }) } });
      w.__swReg = 0;
      Object.defineProperty(w.navigator, 'serviceWorker', { value: { register: async () => { w.__swReg++; }, getRegistrations: async () => [] } });
      // the fake phone
      const nat = w.__nat = { running: false, seq: 0, kept: [], ls: {}, calls: [], perm: 'granted', saved: [], shared: [], http: [] };
      const emit = (ev, d) => (nat.ls[ev] || []).forEach(f => f(d));
      nat.push = (f, live) => { f.seq = ++nat.seq; nat.kept.push(f); if (live) emit('fix', f); return f; };
      nat.emit = emit;
      const st = () => ({ running: nat.running, lastSeq: nat.seq, batteryUnrestricted: false, gpsOn: true, location: nat.perm, notifications: 'granted' });
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
        MapApp: {
          addListener(ev, f) { (nat.ls[ev] = nat.ls[ev] || []).push(f); return Promise.resolve({ remove() { } }); },
          status: async () => st(),
          startTracking: async () => { nat.calls.push('start'); if (nat.perm !== 'granted') { const e = new Error('no'); e.code = 'NO_LOCATION'; throw e; } nat.running = true; return st(); },
          stopTracking: async () => { nat.calls.push('stop'); nat.running = false; return st(); },
          drain: async ({ after, limit }) => ({ points: nat.kept.filter(p => p.seq > after).slice(0, limit), lastSeq: nat.seq }),
          requestBatteryUnrestricted: async () => { nat.calls.push('battery'); return st(); },
          saveFile: async d => { nat.saved.push(d); return { name: d.name }; },
          shareText: async d => { nat.shared.push(d); }
        },
        CapacitorHttp: { get: async ({ url }) => { nat.http.push(url); return { status: 200, data: { ac: [] }, headers: {} }; } }
      } };
    } });
  return dom;
}

(async () => {
  // ---------- build ----------
  const idx = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  ok(!/https:\/\/unpkg\.com\//.test(idx), 'app copy loads Leaflet, Geoman and MarkerCluster from inside the app, not unpkg.com');
  ok(idx.indexOf('src="android-app.js"') > 0 && idx.indexOf('src="android-app.js"') < idx.indexOf('leaflet.js'), 'android-app.js loads before the map\u2019s own scripts');
  ok(!fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('android-app.js'), 'the website\u2019s index.html is untouched');
  ok(!fs.existsSync(path.join(WWW, 'sw.js')), 'no service worker file in the app');

  // ---------- page boots in app mode ----------
  const dom = run({ myMapCrumbs: '1', myMapSpeedo: '1' });
  const w = dom.window, nat = w.__nat, d = w.document;
  await new Promise(r => w.addEventListener('load', r)); await wait(300);
  ok(w.mapthis316 && w.mapthis316.map, 'map starts');
  ok(d.documentElement.classList.contains('in-android-app'), 'page knows it is in the app');
  ok(w.__swReg === 0, 'service worker not registered in the app');
  const btn = d.getElementById('bgTrackBtn');
  ok(!!btn, 'Keep tracking with screen off switch is in the layers menu');
  ok(btn && btn.previousElementSibling && btn.previousElementSibling.id === 'saverBtn', 'switch sits right under Battery saver');
  ok(btn && btn.getAttribute('aria-pressed') === 'false', 'tracking is off until you turn it on');
  ok(!nat.calls.includes('start'), 'nothing starts on its own the first time');

  // permissions as Android sees them
  ok((await w.navigator.permissions.query({ name: 'geolocation' })).state === 'granted', 'location permission read from Android');

  // ---------- planes through the phone ----------
  const r = await w.fetch('https://api.adsb.lol/v2/point/42.3/-71.0/40');
  ok(nat.http.length === 1 && r.status === 200 && Array.isArray((await r.json()).ac), 'plane feed fetched by the phone (no website block)');
  await w.fetch('https://example.org/x').catch(() => { });
  ok(nat.http.length === 1 && w.__web.includes('https://example.org/x'), 'other web requests unchanged');

  // ---------- files to Downloads ----------
  w.localStorage.setItem('myMapTestPin', 'hello');
  w.mapthis316.backup.backup(); await wait(100);
  const sv = nat.saved[0];
  ok(sv && /^mapthis316-backup-.*\.json$/.test(sv.name), 'Back up saves its file to Downloads');
  let parsed = null; try { parsed = JSON.parse(Buffer.from(sv.data, 'base64').toString('utf8')); } catch { }
  ok(parsed && JSON.stringify(parsed).includes('myMapTestPin'), 'saved backup holds the map\u2019s data');
  await w.navigator.share({ title: 'My location', text: 'Here', url: 'https://example.org' });
  ok(nat.shared.length === 1 && nat.shared[0].text.includes('Here'), 'Share opens Android\u2019s share sheet');
  ok(w.navigator.canShare({ files: [1] }) === false, 'file sharing falls back to Downloads');

  // ---------- GPS while tracking is off: the WebView's own ----------
  const t0 = Date.now();
  const webFix = (lat, lng, t) => w.__webWatch.forEach(f => f({ coords: { latitude: lat, longitude: lng, accuracy: 8, speed: 20, heading: 0 }, timestamp: t }));
  ok(w.__webWatch.size >= 1, 'with tracking off, features use the normal GPS (' + w.__webWatch.size + ' watch)');
  webFix(42.0, -71.0, t0);

  // ---------- turn tracking on ----------
  btn.click(); await wait(100);
  ok(nat.calls.includes('start') && nat.running, 'switch starts the app\u2019s GPS service');
  ok(w.localStorage.getItem('myMapBgTrack') === '1', 'choice kept on the phone');
  ok(w.__webWatch.size === 0, 'normal GPS watches handed over to the service');
  ok(nat.calls.includes('battery'), 'asks Android once to let tracking run unrestricted');
  ok(/: on$/.test(btn.textContent), 'switch shows on');

  const crumbs = w.mapthis316.crumbs, da = w.mapthis316.driveAids;
  const ptsBefore = crumbs.count ? crumbs.count() : 0;
  // live fixes while on screen: drive north at 25 m/s
  const step = 25 / 111320; let lat = 42.0, t = t0;
  for (let i = 0; i < 20; i++) { lat += step; t += 1000; nat.push({ time: t, lat, lng: -71.0, acc: 8, speed: 25, heading: 0 }, true); }
  await wait(50);
  const liveMiles = da.odo.wk / 1609.344;
  ok(liveMiles > 0.2 && liveMiles < 0.4, 'live fixes reach the odometer (' + liveMiles.toFixed(2) + ' mi for 500 m)');
  ok((crumbs.count ? crumbs.count() : 1) >= ptsBefore, 'live fixes reach the breadcrumb trail');
  ok(da.speed.speed === 25, 'speedometer reads the service\u2019s speed');

  // ---------- screen off: the features stop listening, the service keeps counting ----------
  w.__vis = 'hidden'; d.dispatchEvent(new w.Event('visibilitychange')); await wait(50);
  const odoHidden = da.odo.wk, trailHidden = crumbs.trailMiles ? crumbs.trailMiles() : null;
  for (let i = 0; i < 600; i++) { lat += step; t += 1000; nat.push({ time: t, lat, lng: -71.0 + Math.sin(i / 60) * 0.002, acc: 8, speed: 25, heading: 0 }, true); }
  await wait(50);
  ok(da.odo.wk === odoHidden, 'nothing is counted twice while the screen is off');
  // screen on again: catch up
  w.__vis = 'visible'; d.dispatchEvent(new w.Event('visibilitychange')); await wait(1500);
  const caught = (da.odo.wk - odoHidden) / 1609.344;
  ok(caught > 8.5 && caught < 9.8, 'odometer caught up on the 10 minutes with the screen off (' + caught.toFixed(2) + ' mi for about 9.3 mi)');
  if (trailHidden != null) { const tm = (crumbs.trailMiles() - trailHidden) / 1609.344; ok(tm > 8.5 && tm < 9.8, 'breadcrumb trail caught up too (' + tm.toFixed(2) + ' mi)'); }
  const api = w.mapthis316AndroidApp;
  ok(api.bg.lastSeq === nat.seq, 'caught up to the newest fix');
  const again = da.odo.wk; d.dispatchEvent(new w.Event('visibilitychange')); await wait(600);
  ok(da.odo.wk === again, 'a second look adds nothing');

  // ---------- Stop tracking from the notification ----------
  w.__vis = 'hidden'; d.dispatchEvent(new w.Event('visibilitychange'));
  for (let i = 0; i < 60; i++) { lat += step; t += 1000; nat.push({ time: t, lat, lng: -71.0, acc: 8, speed: 25, heading: 0 }, true); }
  nat.running = false; nat.emit('stopped', {});
  await wait(50);
  ok(api.bg.running, 'stopped while the screen is off: waits for the map before closing out');
  const odoBefore = da.odo.wk;
  w.__vis = 'visible'; d.dispatchEvent(new w.Event('visibilitychange')); await wait(1200);
  ok(da.odo.wk > odoBefore, 'the last stretch before Stop still counts');
  ok(!api.bg.running && btn.getAttribute('aria-pressed') === 'false' && w.localStorage.getItem('myMapBgTrack') === '0', 'switch shows off after Stop in the notification');
  ok(w.__webWatch.size >= 1, 'features back on the normal GPS');

  // ---------- left on: starts again when the app opens; location refused ----------
  const dom2 = run({ myMapBgTrack: '1' });
  await new Promise(r => dom2.window.addEventListener('load', r)); await wait(300);
  ok(dom2.window.__nat.calls.includes('start') && dom2.window.__nat.running, 'left on last time: tracking starts again when the app opens');
  dom2.window.close();
  const dom3 = run({ myMapBgTrack: '1' });
  dom3.window.__nat.perm = 'denied';
  await new Promise(r => dom3.window.addEventListener('load', r)); await wait(300);
  ok(dom3.window.localStorage.getItem('myMapBgTrack') === '0' && !dom3.window.__nat.running, 'location refused: switch turns itself off');
  dom3.window.close();

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  w.close();
  fs.rmSync(WWW, { recursive: true, force: true });
  console.log(out.join('\n'));
  console.log(failed ? `\n${failed} check(s) failed` : `\nall ${out.filter(l => l.startsWith('ok')).length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
