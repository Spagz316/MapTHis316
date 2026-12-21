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
          startTracking: async () => { nat.calls.push('start'); if (nat.perm === 'prompt' && nat.grantOnStart) nat.perm = 'granted'; if (nat.perm !== 'granted') { const e = new Error('no'); e.code = 'NO_LOCATION'; throw e; } nat.running = true; return st(); },
          stopTracking: async () => { nat.calls.push('stop'); nat.running = false; return st(); },
          drain: async ({ after, limit }) => ({ points: nat.kept.filter(p => p.seq > after).slice(0, limit), lastSeq: nat.seq }),
          requestBatteryUnrestricted: async () => { nat.calls.push('battery'); return st(); },
          keepScreenOn: async ({ on }) => { nat.calls.push('screen:' + on); return { on }; },
          saveFile: async d => { nat.saved.push(d); return { name: d.name }; },
          shareText: async d => { nat.shared.push(d); },
          setBackground: async d => { nat.calls.push('bg:' + !!d.active); if (d.active) { nat.bgCfg = JSON.parse(JSON.stringify(d)); return { watching: true }; } const f = nat.fired || []; nat.fired = []; return { fired: f }; },
          speak: async ({ text }) => { (nat.spoken = nat.spoken || []).push(text); },
          voices: async () => ({ voices: [{ name: 'en-us-x-rhvoice-alan', lang: 'en-US' }, { name: 'en-gb-espeak', lang: 'en-GB' }], chosen: nat.voice || '' }),
          setVoice: async ({ name }) => { nat.voice = name; return { ok: true }; },
          stopSpeaking: async () => { nat.calls.push('stopSpeaking'); },
          clearTrack: async () => { nat.calls.push('clearTrack'); nat.kept = []; return st(); }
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
  { // every data file a map script fetches by path (cameras/all.json, trk/ne.json, ...) and every script index.html loads is inside the app
    const js = fs.readdirSync(ROOT).filter(f => /\.(js|html)$/.test(f)).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    const want = [...new Set([...js.matchAll(/fetch\(['`]([a-z0-9_-]+\/[a-z0-9_.-]+\.json)['`]/gi)].map(m => m[1]))].filter(f => fs.existsSync(path.join(ROOT, f)));
    const scripts = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<script src="([a-z0-9_-]+\.js)"/gi)].map(m => m[1]);
    const missing = [...want, ...scripts].filter(f => !fs.existsSync(path.join(WWW, f)));
    ok(want.includes('cameras/all.json') && missing.length === 0, `every data file and script the map loads is inside the app (${want.length} data files, ${scripts.length} scripts)${missing.length ? ', missing: ' + missing.join(', ') : ''}`);
  }
  if (fs.existsSync(path.join(ROOT, 'mm', 'index.json'))) ok(fs.existsSync(path.join(WWW, 'mm', 'index.json')) && fs.readdirSync(path.join(ROOT, 'mm')).every(f => fs.existsSync(path.join(WWW, 'mm', f))), 'interstate mile markers data is inside the app, so it works with no signal');
  for (const [dir, what] of [['img', 'the truck photo'], ['fonts', 'the Fredoka font'], ['trk', 'the built-in truck places'], ['stores', 'the store lists'], ['tz', 'the time zones']]) if (fs.existsSync(path.join(ROOT, dir))) ok(fs.readdirSync(path.join(ROOT, dir)).every(f => fs.existsSync(path.join(WWW, dir, f))), `${what} (${dir}/) is inside the app`);

  // ---------- page boots in app mode ----------
  const dom = run({ myMapCrumbs: '1', myMapSpeedo: '1', myMapBgTrack: '0' });   // you'd turned tracking off
  const w = dom.window, nat = w.__nat, d = w.document;
  await new Promise(r => w.addEventListener('load', r)); await wait(300);
  ok(w.mapthis316 && w.mapthis316.map, 'map starts');
  ok(d.documentElement.classList.contains('in-android-app'), 'page knows it is in the app');
  ok(w.__swReg === 0, 'service worker not registered in the app');
  const btn = d.getElementById('bgTrackBtn');
  ok(!!btn, 'Keep tracking with screen off switch is in the layers menu');
  ok(btn && d.getElementById('saverBtn') && btn.parentElement === d.getElementById('saverBtn').parentElement, 'switch sits with Battery Saver (Screen & Battery, A to Z since Dec 20)');
  ok(btn && btn.getAttribute('aria-pressed') === 'false', 'turned off by you: tracking stays off');
  ok(!nat.calls.includes('start'), 'turned off by you: it doesn\u2019t start on its own');

  // ---------- location comes on by itself, like a navigation app ----------
  ok(w.mapthis316.followMe && w.mapthis316.followMe.on, 'your location comes on by itself when the app opens, no Locate tap needed');
  ok(d.getElementById('locate').getAttribute('aria-pressed') === 'true', 'the Locate button shows it is on');

  // ---------- keep the screen on, like a navigation app ----------
  const scr = d.getElementById('screenOnBtn');
  ok(!!scr && scr.parentElement === btn.parentElement, 'Keep Screen On switch sits with the tracking switch (Screen & Battery)');
  ok(scr && scr.getAttribute('aria-pressed') === 'true', 'the screen stays on by default');
  ok(nat.calls.includes('screen:true'), 'the app asks the phone to keep the screen on at start');
  scr.click(); await wait(50);
  ok(scr.getAttribute('aria-pressed') === 'false' && nat.calls[nat.calls.length - 1] === 'screen:false', 'tapping it lets the screen sleep as usual');
  ok(w.localStorage.getItem('myMapScreenOn') === '0', 'the choice is kept on the phone');
  scr.click(); await wait(50);
  ok(scr.getAttribute('aria-pressed') === 'true' && nat.calls[nat.calls.length - 1] === 'screen:true', 'tapping again keeps it on');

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
  // what the phone was handed for while the screen is off
  const cfg = nat.bgCfg || {};
  ok(nat.calls.includes('bg:true') && cfg.active && Array.isArray(cfg.ahead) && Array.isArray(cfg.rings) && Array.isArray(cfg.timed), 'screen off: the phone is handed what to watch for');
  ok(cfg.states === true, 'state line alerts handed over on My map');
  // a feature listening in, to see which fixes come as catch-up
  const seen = []; w.navigator.geolocation.watchPosition(p => seen.push({ t: p.timestamp, replay: w.mapthis316.replaying === true }));
  // screen on again: catch up, even if a live fix arrives straight away
  nat.fired = ['hos:b:1', 'bridge:x', 'place:p1:in'];
  const firedSeen = []; d.addEventListener('mapthis316:bgfired', e => firedSeen.push(...e.detail.ids));
  w.__vis = 'visible'; d.dispatchEvent(new w.Event('visibilitychange'));
  await wait(20); lat += step; t += 1000; nat.push({ time: t, lat, lng: -71.0, acc: 8, speed: 25, heading: 0 }, true);
  await wait(1500);
  ok(nat.calls[nat.calls.lastIndexOf('bg:false')] && firedSeen.join() === 'hos:b:1,bridge:x,place:p1:in', 'screen on: the phone says which alerts it gave, and the map hears it');
  ok(w.mapthis316.hosMarkFired && JSON.parse(w.localStorage.getItem('myMapHos') || '{"warned":{}}').warned.b === true, 'an hours warning the phone gave is not repeated');
  const fromScreenOn = seen.slice(seen.findIndex(x => x.replay));   // (the first one is the last fix, handed over when it subscribed)
  ok(fromScreenOn.filter(x => x.replay).length > 100 && fromScreenOn.filter(x => !x.replay).every(x => x.t >= fromScreenOn.filter(y => y.replay).slice(-1)[0].t), 'catch-up fixes come first and are marked as catch-up, so no alerts for the past');
  ok(w.mapthis316.replaying === false, 'and back to normal after');
  const caught = (da.odo.wk - odoHidden) / 1609.344;
  ok(caught > 8.5 && caught < 9.8, 'odometer caught up on the 10 minutes with the screen off (' + caught.toFixed(2) + ' mi for about 9.3 mi)');
  if (trailHidden != null) { const tm = (crumbs.trailMiles() - trailHidden) / 1609.344; ok(tm > 8.5 && tm < 9.8, 'breadcrumb trail caught up too (' + tm.toFixed(2) + ' mi)'); }
  const api = w.mapthis316AndroidApp;
  ok(api.bg.lastSeq === nat.seq, 'caught up to the newest fix');
  w.mapthis316.speak('Low bridge in 2 miles'); await wait(10);
  ok((nat.spoken || []).includes('Low bridge in 2 miles'), 'the map speaks with the phone\u2019s own voice');
  { const v = await w.mapthis316.voices(); ok(v.list.length === 2 && v.list[0].name === 'en-us-x-rhvoice-alan', 'the turn-by-turn Voice picker gets the phone\u2019s own voices from the app'); }
  ok(await w.mapthis316.setVoice('en-gb-espeak') && nat.voice === 'en-gb-espeak', 'picking a voice tells the app, which keeps it');
  w.mapthis316.stopSpeaking(); await wait(5); ok(nat.calls.includes('stopSpeaking'), 'Weather Radio\u2019s Stop can cut the app\u2019s speech off');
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
  ok(dom3.window.localStorage.getItem('myMapBgTrack') === '1' && !dom3.window.__nat.running, 'location refused: not running, and your choice is kept');
  dom3.window.__nat.perm = 'granted'; await dom3.window.navigator.permissions.query({ name: 'geolocation' }); await wait(100);
  ok(dom3.window.__nat.running, 'once location is allowed, tracking starts by itself');
  dom3.window.close();

  // ---------- defaults in the app: tracking and breadcrumb trail on, unless you turned them off ----------
  const dom6 = run({});
  await new Promise(r => dom6.window.addEventListener('load', r)); await wait(400);
  ok(dom6.window.__nat.running && dom6.window.localStorage.getItem('myMapBgTrack') !== '0', 'fresh install: trip tracking is on');
  ok(dom6.window.localStorage.getItem('myMapCrumbs') === '1' && dom6.window.mapthis316.crumbs && dom6.window.mapthis316.crumbs.cr.on, 'fresh install: breadcrumb trail is on');
  ok(dom6.window.document.getElementById('bgTrackBtn').getAttribute('aria-pressed') === 'true', 'the tracking switch shows on');
  dom6.window.close();
  const dom7 = run({ myMapCrumbs: '0', myMapBgTrack: '0' });
  await new Promise(r => dom7.window.addEventListener('load', r)); await wait(400);
  ok(!dom7.window.__nat.running && dom7.window.localStorage.getItem('myMapCrumbs') === '0' && !(dom7.window.mapthis316.crumbs && dom7.window.mapthis316.crumbs.cr.on), 'turned off by you before: both stay off');
  dom7.window.close();

  // ---------- fresh install: location not allowed yet when the map opens, then allowed by turning tracking on ----------
  // (this is what happened on the first test drive: the speedometer, odometers and trail never started)
  const dom4 = run({ myMapCrumbs: '1', myMapSpeedo: '1' });
  const w4 = dom4.window, nat4 = w4.__nat; nat4.perm = 'prompt'; nat4.grantOnStart = true;
  await new Promise(r => w4.addEventListener('load', r)); await wait(400);
  const api4 = w4.mapthis316AndroidApp;
  ok(nat4.calls.indexOf('start') >= 0 && nat4.calls.indexOf('start') < nat4.calls.indexOf('battery') && nat4.running && api4.bg.running, 'fresh install: tracking asks for location first (then notifications, then battery) and starts the service');
  ok(w4.mapthis316.followMe.on && w4.__webWatch.size === 0, 'then your location dot comes on, fed by the same GPS');
  ok(nat4.calls.filter(c => c === 'battery').length === 1, 'asks about running in the background once');
  ok(api4.subs.size >= 2, 'the speedometer and trail start listening right away, no reopen needed (' + api4.subs.size + ')');
  const da4 = w4.mapthis316.driveAids; let lat4 = 42.0, t4 = Date.now();
  for (let i = 0; i < 20; i++) { lat4 += 25 / 111320; t4 += 1000; nat4.push({ time: t4, lat: lat4, lng: -71.0, acc: 8, speed: 25, heading: 0 }, true); }
  await wait(50);
  ok(da4.odo.wk > 300 && da4.speed.speed === 25, 'then the odometer and speedometer count the drive (' + (da4.odo.wk / 1609.344).toFixed(2) + ' mi)');
  // the service goes quiet: features fall back to the normal GPS, and go back to the service when it speaks up
  api4.bg.lastFixAt = Date.now() - 60000;
  ok(api4.checkQuiet() && w4.__webWatch.size >= 2, 'tracking on but no fixes coming: features use the normal GPS meanwhile');
  const before4 = da4.odo.wk;
  w4.__webWatch.forEach(f => f({ coords: { latitude: lat4 + 0.002, longitude: -71.0, accuracy: 8, speed: 20, heading: 0 }, timestamp: t4 + 10000 }));
  await wait(20);
  ok(da4.odo.wk > before4, 'the odometer keeps counting from the normal GPS');
  nat4.push({ time: t4 + 11000, lat: lat4 + 0.0022, lng: -71.0, acc: 8, speed: 20, heading: 0 }, true); await wait(20);
  ok(!api4.bg.fallback && w4.__webWatch.size === 0, 'service sends a fix again: back to one GPS');
  w4.close();

  // ---------- app reopened while tracking runs: kept fixes reach features that subscribe a moment late ----------
  const dom5 = run({ myMapSpeedo: '1', myMapBgTrack: '1' });
  const n5 = dom5.window.__nat; n5.running = true;
  let lat5 = 42.0, t5 = Date.now() - 600000;
  for (let i = 0; i < 300; i++) { lat5 += 25 / 111320 * 2; t5 += 2000; n5.push({ time: t5, lat: lat5, lng: -71.0, acc: 8, speed: 25, heading: 0 }, false); }
  await new Promise(r => dom5.window.addEventListener('load', r)); await wait(2200);
  const mi5 = dom5.window.mapthis316.driveAids.odo.wk / 1609.344;
  ok(mi5 > 8.5 && mi5 < 9.8, 'reopening the app counts the drive made while it was closed (' + mi5.toFixed(2) + ' mi for about 9.3 mi)');
  dom5.window.close();

  // ---------- GPS fix set (Dec 21) ----------
  const MI = 1609.344;
  { // fix 1: the page reloads while tracking runs, mid-trip: the phone's kept fixes are replayed, the trip counts none twice
    const now = Date.now(), N = 3600, stepMs = 2000, kept = [];
    for (let i = 0; i < N; i++) kept.push({ time: now - (N - 1 - i) * stepMs, lat: 41.0 + (i * 50) / 111195, lng: -72.0, acc: 5, speed: 25, heading: 0 });
    const tripStart = kept[1800].time, lastF = kept[N - 1], before = 1800 * 50;
    const L0 = { ll: [+lastF.lat.toFixed(6), lastF.lng], t: lastF.time };
    const domR = run({ myMapBgTrack: '1', myMapCrumbs: '1', myMapTrips: JSON.stringify({ active: { start: tripStart, miles: before, path: [[kept[1800].lat, -72]], last: L0, from: [kept[1800].lat, -72], to: L0.ll, map: 'trk' }, trips: [] }) });
    const nR = domR.window.__nat; nR.running = true; kept.forEach(f => nR.push(f, false));
    await new Promise(r => domR.window.addEventListener('load', r)); await wait(5000);
    const db = JSON.parse(domR.window.localStorage.getItem('myMapTrips') || '{}'), tm = db.active ? db.active.miles : -1;
    ok(Math.abs(tm - before) < 1, `app reopened mid-trip: the replay adds nothing to the trip (${(before / MI).toFixed(1)} mi before, ${(tm / MI).toFixed(1)} after; about double before the fix)`);
    domR.window.close();
  }
  { // fix 2: Panic Wipe erases the phone's kept fixes before the reload, so nothing rebuilds after it
    const domW = run({ myMapBgTrack: '1', myMapCrumbs: '1' });
    const nW = domW.window.__nat; nW.running = true;
    let la = 42.0, tt = Date.now() - 3600e3; for (let i = 0; i < 600; i++) { la += 50 / 111320; tt += 2000; nW.push({ time: tt, lat: la, lng: -71.0, acc: 6, speed: 25, heading: 0 }, false); }
    await new Promise(r => domW.window.addEventListener('load', r)); await wait(2500);
    ok(domW.window.mapthis316.driveAids.odo.wk > 10000, 'before the wipe the drive is counted (' + (domW.window.mapthis316.driveAids.odo.wk / MI).toFixed(1) + ' mi)');
    domW.window.mapthis316.privacy.panicWipe(); await wait(300);
    ok(nW.calls.includes('clearTrack') && nW.kept.length === 0, 'Panic Wipe tells the phone to erase its kept GPS fixes');
    domW.window.dispatchEvent(new domW.window.Event('pagehide'));
    ok(!domW.window.localStorage.getItem('myMapCrumbTrail') && !domW.window.localStorage.getItem('myMapOdometer'), 'nothing is written back as the page closes after the wipe');
    const keptAfter = nW.kept.slice(); domW.window.close();
    const domW2 = run({});   // the reload, with whatever the phone still keeps
    keptAfter.forEach(f => domW2.window.__nat.push(f, false)); domW2.window.__nat.running = true;
    await new Promise(r => domW2.window.addEventListener('load', r)); await wait(2500);
    const tr = domW2.window.mapthis316.crumbs.trailMiles(), om = domW2.window.mapthis316.driveAids.odo.wk;
    ok(tr === 0 && om === 0, `after the wipe's reload the trail and miles stay at zero (${(tr / MI).toFixed(1)} mi trail, ${(om / MI).toFixed(1)} mi; the whole drive came back before the fix)`);
    domW2.window.close();
  }
  { // fix 5: parked with the map open, the service sends a fix every 30 s: that isn't a stall, so the WebView GPS stays off
    const domP = run({ myMapBgTrack: '1', myMapSpeedo: '1', myMapCrumbs: '1' });
    await new Promise(r => domP.window.addEventListener('load', r)); await wait(400);
    const aP = domP.window.mapthis316AndroidApp, nP = domP.window.__nat;
    ok(aP.bg.running && domP.window.__webWatch.size === 0, 'tracking on: one GPS (the service)');
    let starts = 0, t = Date.now();
    for (let k = 0; k < 6; k++) {   // three minutes parked: a fix every 30 s, the map checks for quiet every 5 s in between
      for (let s5 = 5; s5 <= 30; s5 += 5) { aP.bg.lastFixAt = Date.now() - s5 * 1000; if (aP.checkQuiet()) starts++; }
      t += 30000; nP.push({ time: t, lat: 42.5, lng: -71.0, acc: 8, speed: 0, heading: 0 }, true); await wait(5);
    }
    ok(starts === 0 && domP.window.__webWatch.size === 0, `parked 3 minutes with a fix every 30 s: the WebView GPS never restarts (${starts} restarts; 6 before the fix)`);
    aP.bg.lastFixAt = Date.now() - 50000;
    ok(aP.checkQuiet() && domP.window.__webWatch.size >= 1, 'a real stall (no fix for 45 s or more) still falls back to the normal GPS');
    domP.window.close();
  }
  { // fixes 2 and 4: the phone side
    const SRC = path.join(ROOT, 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'spagz316', 'mapthis316');
    const ts = fs.readFileSync(path.join(SRC, 'TrackStore.java'), 'utf8'), mp = fs.readFileSync(path.join(SRC, 'MapAppPlugin.java'), 'utf8'), sv = fs.readFileSync(path.join(SRC, 'TrackerService.java'), 'utf8');
    ok(/static synchronized void clear\(\)\s*\{\s*kept\.clear\(\);\s*lastKept = null;/.test(ts) && /@PluginMethod\s+public void clearTrack\(PluginCall call\)\s*\{\s*TrackStore\.clear\(\);/.test(mp), 'the app has clearTrack, which empties the kept fixes');
    ok(/NO_FIX_MS = 2 \* 60000/.test(sv) && /SEARCH_MS = \{ 10000, 30000, 60000 \}/.test(sv) && /if \(ms > askedMs\)/.test(sv), 'no fix for 2 minutes: the tracker eases off to 10 s, 30 s, then 60 s');
    ok(/wasSearching && askedMs != normal\) request\(normal\)/.test(sv) && /onDestroy\(\)[\s\S]*handler\.removeCallbacks\(noFixCheck\)/.test(sv), 'the next fix puts it back to normal, and the check stops with the service');
    ok(!/stopSelf\(\);\s*\/\/ no fix|auto-?stop/i.test(sv), 'no auto-stop added (that is for Friday)');
  }

  // ---------- Auto Car/Truck Switch: the phone side (manifest and plugin) ----------
  {
    const AND = path.join(ROOT, 'android', 'app', 'src', 'main');
    const SRC = path.join(AND, 'java', 'io', 'github', 'spagz316', 'mapthis316');
    const man = fs.readFileSync(path.join(AND, 'AndroidManifest.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const perm = n => new RegExp('<uses-permission\\s+android:name="android\\.permission\\.' + n + '"').test(man);
    const feat = n => new RegExp('<uses-feature\\s+android:name="android\\.hardware\\.' + n.replace(/\./g, '\\.') + '"\\s+android:required="false"').test(man);
    ok(perm('BLUETOOTH_CONNECT') && perm('NFC') && perm('CAMERA'), 'manifest asks for Nearby devices (Bluetooth), NFC and the camera (QR codes)');
    ok(/android\.permission\.BLUETOOTH"\s+android:maxSdkVersion="30"/.test(man), 'the old Bluetooth permission stays for Android 11 and older');
    ok(['nfc', 'camera', 'camera.autofocus', 'bluetooth'].every(feat), 'NFC, camera and Bluetooth are optional, so phones without them can still install');
    const rec = (man.match(/<receiver[^>]*android:name="\.BtReceiver"[\s\S]*?<\/receiver>/) || [''])[0];
    ok(/android:enabled="false"/.test(rec) && /android:exported="true"/.test(rec), 'BtReceiver is off until a device is picked (exported for the Bluetooth system)');
    ok(/action\.ACL_CONNECTED"/.test(rec) && /action\.ACL_DISCONNECTED"/.test(rec), 'BtReceiver hears Bluetooth connect and disconnect');
    const act = (man.match(/<activity[\s\S]*?<\/activity>/) || [''])[0];
    const filters = act.match(/<intent-filter>[\s\S]*?<\/intent-filter>/g) || [];
    const link = /<data\s+android:scheme="mapthis316"\s+android:host="switch"\s*\/>/;
    ok(filters.some(f => /nfc\.action\.NDEF_DISCOVERED/.test(f) && /category\.DEFAULT/.test(f) && link.test(f)), 'an NFC sticker with mapthis316://switch/... opens the map');
    ok(filters.some(f => /intent\.action\.VIEW/.test(f) && /category\.DEFAULT/.test(f) && /category\.BROWSABLE/.test(f) && link.test(f)), 'a QR code or link with mapthis316://switch/... opens the map');
    const mainJava = fs.readFileSync(path.join(SRC, 'MainActivity.java'), 'utf8');
    ok(/registerPlugin\(AutoSwitchPlugin\.class\);[\s\S]*super\.onCreate\(/.test(mainJava), 'MainActivity registers the AutoSwitch plugin before the bridge starts');
    const pj = fs.readFileSync(path.join(SRC, 'AutoSwitchPlugin.java'), 'utf8');
    ok(/@CapacitorPlugin\(name = "AutoSwitch"/.test(pj) && /alias = "nearby"[^)]*BLUETOOTH_CONNECT/.test(pj), 'AutoSwitch plugin is named for the page and asks for Nearby devices');
    const methods = ['status', 'btPermission', 'btDevices', 'btWatch', 'nfcListen', 'nfcSetup', 'pending'];
    const missingM = methods.filter(m => !new RegExp('@PluginMethod\\s+public void ' + m + '\\(PluginCall call\\)').test(pj));
    ok(missingM.length === 0, 'AutoSwitch has every method the page calls' + (missingM.length ? ', missing: ' + missingM.join(', ') : ''));
    ok(/enableForegroundDispatch/.test(pj) && !/enableReaderMode/.test(pj), 'NFC uses foreground dispatch, not reader mode, so tap-to-pay keeps working');
    ok(/handleOnPause\(\)[\s\S]*?updateDispatch\(\)/.test(pj) && /handleOnResume\(\)[\s\S]*?updateDispatch\(\)/.test(pj), 'NFC listening stops when the map leaves the screen and comes back with it');
    ok(/setComponentEnabledSetting/.test(pj) && /COMPONENT_ENABLED_STATE_DISABLED/.test(pj), 'turning the switch off turns BtReceiver off too');
    ok(pj.includes('"^mapthis316://switch/(truck|car)/?$"'), 'only mapthis316://switch/truck and /car are accepted as links');
    const br = fs.readFileSync(path.join(SRC, 'BtReceiver.java'), 'utf8');
    ok(/ACTION_ACL_CONNECTED\.equals\(action\)/.test(br) && /ACTION_ACL_DISCONNECTED\.equals\(action\)/.test(br) && /catch \(Exception/.test(br), 'BtReceiver checks which message it got and never crashes');
  }

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  w.close();
  fs.rmSync(WWW, { recursive: true, force: true });
  console.log(out.join('\n'));
  console.log(failed ? `\n${failed} check(s) failed` : `\nall ${out.filter(l => l.startsWith('ok')).length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
