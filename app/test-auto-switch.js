// Headless checks for Auto Car/Truck Switch (auto-switch.js) inside the real map page, in the Android app build
// (fake Capacitor with a fake AutoSwitch plugin) and in the website build (no Capacitor).
// Timers set by auto-switch.js itself run on a fake clock (so the 60 s Bluetooth grace and the 4 s guard can be
// tested without waiting); everything else on the page runs on real time.
// Run: node app/test-auto-switch.js   (part of npm test)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { pathToFileURL } = require('url');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');
const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www-test-as');
execFileSync(process.execPath, [path.join(__dirname, 'build-www.mjs'), WWW], { stdio: 'inherit' });

const out = []; let failed = 0;
const ok = (cond, what) => { out.push((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
const section = t => out.push('\n-- ' + t);
const wait = ms => new Promise(r => setTimeout(r, ms));
let siteHtml = null;   // the website's own index.html, with Leaflet from the vendor copy (unpkg isn't reachable here)
const serve = url => {
  if (!url.startsWith('https://localhost/')) return null;
  const f = path.join(WWW, decodeURIComponent(new URL(url).pathname));
  if (!f.startsWith(WWW) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return null;
  return fs.readFileSync(f);
};
const interceptor = requestInterceptor(request => {
  const body = serve(request.url);
  if (body) return new Response(body, { headers: { 'Content-Type': /\.js$/.test(request.url) ? 'application/javascript' : /\.css$/.test(request.url) ? 'text/css' : 'application/octet-stream' } });
  return new Response('', { status: 404 });
});

const AS_FILE = /auto-switch\.js/;
// the file of the function that called fn (the first frame above it)
function callerOf(fn) {
  const o = {}, lim = Error.stackTraceLimit; Error.stackTraceLimit = 2;
  Error.captureStackTrace(o, fn); Error.stackTraceLimit = lim;
  return (String(o.stack || '').split('\n')[1] || '');
}

function run(prefs, opts = {}) {
  const app = opts.app !== false;
  const html = app ? fs.readFileSync(path.join(WWW, 'index.html'), 'utf8') : siteHtml;
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { const s = String(e && (e.stack || e.message) || e); if (!/Could not load (link|img|script)|navigation to another Document|Not implemented: (HTMLCanvasElement|window\.open)/.test(s)) errors.push(s); });
  const dom = new JSDOM(html, { url: opts.url || 'https://localhost/', runScripts: 'dangerously', resources: { interceptors: [interceptor] }, pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.__errors = errors;
      for (const [k, v] of Object.entries(prefs || {})) w.localStorage.setItem(k, v);
      if (!w.Response) w.Response = Response;
      w.__vis = 'visible';
      Object.defineProperty(w.document, 'visibilityState', { get: () => w.__vis, configurable: true });
      Object.defineProperty(w.document, 'hidden', { get: () => w.__vis !== 'visible', configurable: true });
      w.__blobs = new Map(); let bn = 0;
      w.URL.createObjectURL = b => { const u = 'blob:https://localhost/' + (++bn); w.__blobs.set(u, b); return u; }; w.URL.revokeObjectURL = () => { };
      w.__web = [];
      w.fetch = async (u) => {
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

      // ---- fake clock for auto-switch.js's own timers; Date.now moves with it for every script ----
      w.__off = 0;
      const realNow = w.Date.now.bind(w.Date);
      w.Date.now = () => realNow() + w.__off;
      const rST = w.setTimeout.bind(w), rCT = w.clearTimeout.bind(w), rSI = w.setInterval.bind(w);
      w.__vt = new Map(); let vid = 1e9;
      w.__tm = { asTimeouts: 0, asIntervals: 0 };
      w.setTimeout = function setTimeout(fn, ms, ...a) {
        if (AS_FILE.test(callerOf(setTimeout))) { w.__tm.asTimeouts++; const id = ++vid; w.__vt.set(id, { at: w.Date.now() + (+ms || 0), fn: () => fn(...a) }); return id; }
        return rST(fn, ms, ...a);
      };
      w.clearTimeout = function clearTimeout(id) { if (typeof id === 'number' && id > 1e9) { w.__vt.delete(id); return; } return rCT(id); };
      w.setInterval = function setInterval(fn, ms, ...a) { if (AS_FILE.test(callerOf(setInterval))) w.__tm.asIntervals++; return rSI(fn, ms, ...a); };

      // ---- the WebView's own GPS, with a spy at the very top that sees who asks (android-app.js wraps it in the app) ----
      w.__webWatch = new Map(); let n = 1;
      const base = {
        watch(okf) { const id = n++; w.__webWatch.set(id, okf); return id; }, clear(id) { w.__webWatch.delete(id); },
        get(okf, bad) { rST(() => bad && bad({ code: 2 }), 5); }
      };
      w.__geo = { asWatch: new Map(), asStarted: 0, asCleared: [] };
      let curW = base.watch, curC = base.clear, curG = base.get, depth = 0;
      const geo = {};
      function spyWatch(okf, err, o) {
        if (depth) return base.watch(okf, err, o);
        const from = callerOf(spyWatch);
        depth++; let id; try { id = curW.call(geo, okf, err, o); } finally { depth--; }
        if (AS_FILE.test(from)) { w.__geo.asStarted++; w.__geo.asWatch.set(id, okf); }
        return id;
      }
      function spyClear(id) {
        if (depth) return base.clear(id);
        if (w.__geo.asWatch.has(id)) { w.__geo.asWatch.delete(id); w.__geo.asCleared.push(id); }
        depth++; try { return curC.call(geo, id); } finally { depth--; }
      }
      function spyGet(a, b, c) { if (depth) return base.get(a, b, c); depth++; try { return curG.call(geo, a, b, c); } finally { depth--; } }
      Object.defineProperty(geo, 'watchPosition', { get: () => spyWatch, set: f => { curW = f; }, enumerable: true });
      Object.defineProperty(geo, 'clearWatch', { get: () => spyClear, set: f => { curC = f; }, enumerable: true });
      Object.defineProperty(geo, 'getCurrentPosition', { get: () => spyGet, set: f => { curG = f; }, enumerable: true });
      Object.defineProperty(w.navigator, 'geolocation', { value: geo });
      Object.defineProperty(w.navigator, 'permissions', { value: { query: async () => ({ state: 'prompt' }) } });
      Object.defineProperty(w.navigator, 'serviceWorker', { value: { register: async () => { }, getRegistrations: async () => [] } });
      if (!app) return;   // the website: no Capacitor at all

      // ---- the fake phone ----
      const nat = w.__nat = { running: false, seq: 0, kept: [], ls: {}, calls: [], perm: 'granted', saved: [], shared: [], http: [] };
      const st = () => ({ running: nat.running, lastSeq: nat.seq, batteryUnrestricted: false, gpsOn: true, location: nat.perm, notifications: 'granted' });
      const as = w.__as = { ls: {}, calls: [], pend: {}, added: 0 };
      as.emit = (ev, d) => (as.ls[ev] || []).forEach(f => f(d));
      const rec = (m, r) => async a => { as.calls.push([m, a]); return typeof r === 'function' ? r(a) : r; };
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
        MapApp: {
          addListener(ev, f) { (nat.ls[ev] = nat.ls[ev] || []).push(f); return Promise.resolve({ remove() { } }); },
          status: async () => st(),
          startTracking: async () => { nat.calls.push('start'); nat.running = true; return st(); },
          stopTracking: async () => { nat.calls.push('stop'); nat.running = false; return st(); },
          drain: async ({ after, limit }) => ({ points: nat.kept.filter(p => p.seq > after).slice(0, limit), lastSeq: nat.seq }),
          requestBatteryUnrestricted: async () => st(),
          keepScreenOn: async ({ on }) => ({ on }),
          saveFile: async d => { nat.saved.push(d); return { name: d.name }; },
          shareText: async d => { nat.shared.push(d); },
          setBackground: async d => d.active ? { watching: true } : { fired: [] },
          speak: async () => { }, voices: async () => ({ voices: [], chosen: '' }), setVoice: async () => ({ ok: true }), stopSpeaking: async () => { }
        },
        AutoSwitch: {
          addListener(ev, f) { as.added++; (as.ls[ev] = as.ls[ev] || []).push(f); return Promise.resolve({ remove() { } }); },
          status: rec('status', { nfc: 'on', bt: 'granted' }),
          btPermission: rec('btPermission', { bt: 'granted' }),
          btDevices: rec('btDevices', { devices: [{ name: 'Truck Radio', address: 'AA:BB:CC:DD:EE:FF' }] }),
          btWatch: rec('btWatch', {}),
          nfcListen: rec('nfcListen', {}),
          nfcSetup: rec('nfcSetup', { uid: '04A1B2', wrote: true }),
          pending: rec('pending', () => JSON.parse(JSON.stringify(as.pend)))
        },
        CapacitorHttp: { get: async ({ url }) => { nat.http.push(url); return { status: 200, data: {}, headers: {} }; } }
      } };
    } });
  return dom;
}

async function boot(prefs, opts) {
  const dom = run(Object.assign({ myMapSpeedo: '1', myMapBgTrack: '0' }, prefs || {}), opts);
  const w = dom.window;
  await new Promise(r => w.addEventListener('load', r)); await wait(300);
  return w;
}
// move the fake clock on, running auto-switch.js's timers that come due, in order
async function advance(w, ms) {
  const end = w.Date.now() + ms;
  for (;;) {
    let next = null;
    for (const [id, t] of w.__vt) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
    if (!next) break;
    w.__vt.delete(next[0]);
    const now = w.Date.now(); if (next[1].at > now) w.__off += next[1].at - now;
    try { next[1].fn(); } catch (e) { w.__errors.push(String(e && e.stack || e)); }
  }
  const now = w.Date.now(); if (end > now) w.__off += end - now;
  await wait(20);
}
const asApi = w => w.mapthis316.autoSwitch;
const miles = w => { const e = w.document.querySelector('#odo .od-u'); return e ? e.textContent : ''; };
const toastText = w => (w.document.getElementById('toast') || {}).textContent || '';
const dlgOpen = w => w.document.getElementById('dlg').hasAttribute('open');
const closeDlg = w => { const d = w.document.getElementById('dlg'); if (d.hasAttribute('open')) d.close('close'); };
const switches = w => { let n = 0; w.document.addEventListener('mapthis316:autoswitch', () => n++); return () => n; };
const N = 42.5, E = -71.5, north = m => N + m / 111320;
const fix = (lat, t, acc = 8) => ({ coords: { latitude: lat, longitude: E, accuracy: acc, speed: 0, heading: null }, timestamp: t });

async function offByDefault(w, label) {
  const d = w.document;
  ok(!d.getElementById('tScanCode'), `${label}: fresh load, no Scan Code tool in the Tools bar`);
  const item = d.getElementById('autoSwBtn');
  ok(!!item && !!item.closest('.mf-g[data-g="settings"]'), `${label}: Auto Car/Truck Switch sits in More \u203a Settings`);
  ok(item && item.childNodes && [...item.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() === 'Auto Car/Truck Switch', `${label}: its label is "Auto Car/Truck Switch" (Title Case)`);
  ok(item && item.dataset.on === '0' && /^Off/.test((item.querySelector('.mh') || {}).textContent || ''), `${label}: it shows Off`);
  ok(w.__geo.asStarted === 0 && w.__geo.asWatch.size === 0, `${label}: no GPS watch started by auto-switch`);
  ok(w.__tm.asIntervals === 0, `${label}: no setInterval from auto-switch`);
  ok(w.__tm.asTimeouts === 0 && w.__vt.size === 0, `${label}: no timers from auto-switch at all (${w.__tm.asTimeouts})`);
  ok(d.querySelectorAll('#autoSwBtn').length === 1, `${label}: one Settings item, not two`);
}

async function everyMap(w, label) {
  const api = asApi(w), d = w.document;
  for (const m of ['main', 'at', 'sup', 'trk']) {
    await advance(w, 4100);
    w.switchMap(m); await wait(30);
    ok(w.mapthis316.curMap === m, `${label}: on ${m}`);
    if (m === 'trk') {
      ok(api.apply('truck', 'qr') === false && w.mapthis316.curMap === 'trk', `${label}: on trk, apply('truck') is a no-op`);
    } else {
      const r = api.apply('truck', 'qr'); await wait(30);
      ok(r === true && w.mapthis316.curMap === 'trk' && w.mapthis316.mode === 'truck' && /Truck Miles/.test(miles(w)), `${label}: from ${m}, Truck lands on trk with Truck directions and Truck Miles (${w.mapthis316.curMap}, ${w.mapthis316.mode}, "${miles(w)}")`);
      await advance(w, 4100);
    }
    const r2 = api.apply('car', 'qr'); await wait(30);
    ok(r2 === true && w.mapthis316.curMap === 'main' && w.mapthis316.mode !== 'truck' && /Car Miles/.test(miles(w)), `${label}: then Car lands on main with Car Miles (${w.mapthis316.curMap}, ${w.mapthis316.mode}, "${miles(w)}")`);
    ok(api.apply('car', 'qr') === false, `${label}: apply('car') on main is a no-op`);
  }
  await advance(w, 4100);
  ok(api.apply('truck') === true && api.apply('car') === false && w.mapthis316.curMap === 'trk', `${label}: two switches within 4 s, the second is ignored`);
  await advance(w, 4100);
  ok(api.apply('car') === true && w.mapthis316.curMap === 'main', `${label}: after 4 s it switches again`);
  ok(api.apply('bus') === false && w.mapthis316.curMap === 'main', `${label}: an unknown kind does nothing`);
  // Undo (review, Dec 20): the note shows after a switch and puts back the map you were on
  await advance(w, 4100); w.switchMap('at'); await wait(20);
  api.apply('truck', 'qr'); await wait(10);
  const pill = d.getElementById('asUndo');
  ok(!!pill && !pill.hidden && /Switched to Truck/.test(pill.textContent) && w.mapthis316.curMap === 'trk', `${label}: a switch shows a note with Undo`);
  pill.querySelector('button').click(); await wait(20);
  ok(w.mapthis316.curMap === 'at' && pill.hidden, `${label}: Undo goes back to the map you were on (Land Nav & Trails Map)`);
  ok(d.querySelectorAll('#asUndo').length === 1, `${label}: only one Undo note`);
  await advance(w, 4100); w.switchMap('main'); await wait(20);
  ok(w.__errors.length === 0, `${label}: no page errors` + (w.__errors.length ? ': ' + w.__errors.slice(0, 3).join(' | ') : ''));
}

async function dialogRows(w, label, inApp) {
  const d = w.document, api = asApi(w);
  api.open(); await wait(30);
  const f = d.getElementById('dlgForm');
  const rows = [...f.querySelectorAll('.as-item')];
  const titles = rows.map(r => (r.querySelector('.as-top b') || {}).textContent);
  ok(dlgOpen(w) && titles.join('|') === 'Bluetooth Device|NFC Tag|QR Code|Truck Yard', `${label}: the box lists Bluetooth Device, NFC Tag, QR Code, Truck Yard (${titles.join(', ')})`);
  ok(titles.slice().sort((a, b) => a.localeCompare(b)).join('|') === titles.join('|'), `${label}: rows are A to Z`);
  ok(rows.every(r => { const b = r.querySelector('button.as-sw[role="switch"]'); return b && b.getAttribute('aria-checked') === 'false' && b.getAttribute('aria-label'); }), `${label}: each row has an off switch (role=switch, labelled)`);
  ok(rows.every(r => ((r.querySelector('.mh') || {}).textContent || '').trim().length > 15), `${label}: each row has its explanation`);
  const dis = k => f.querySelector(`.as-sw[data-sw="${k}"]`).disabled;
  if (inApp) ok(!dis('bt') && !dis('nfc') && !dis('qr') && !dis('yard'), `${label}: in the app, Bluetooth and NFC can be turned on`);
  else ok(dis('bt') && dis('nfc') && !dis('qr') && !dis('yard'), `${label}: on the website, Bluetooth and NFC are greyed out (app only), QR Code and Truck Yard are not`);
  ok([...f.querySelectorAll('.as-act button')].every(b => /^[A-Z][a-z]*( ([A-Z][a-z]*|to|of|and))*$/.test(b.textContent.trim())), `${label}: button labels are Title Case (${[...f.querySelectorAll('.as-act button')].map(b => b.textContent).join(', ')})`);
  closeDlg(w); await wait(20);
}

async function qrToggle(w, label) {
  const d = w.document, api = asApi(w);
  api.open(); await wait(30);
  d.querySelector('#dlgForm .as-sw[data-sw="qr"]').click(); await wait(40);
  const t = d.getElementById('tScanCode');
  ok(api.cfg.qr.on && !!t && t.parentElement === d.querySelector('.dock'), `${label}: turning QR Code on adds the Scan Code tool to the Tools bar`);
  ok(JSON.parse(w.localStorage.getItem('myMapAutoSw')).qr.on === true, `${label}: the choice is kept`);
  ok(d.querySelector('#dlgForm .as-sw[data-sw="qr"]').getAttribute('aria-checked') === 'true', `${label}: the switch shows on`);
  ok(d.getElementById('autoSwBtn').dataset.on === '1' && /On: QR Code/.test(d.querySelector('#autoSwBtn .mh').textContent), `${label}: the Settings item says On: QR Code`);
  d.querySelector('#dlgForm .as-sw[data-sw="qr"]').click(); await wait(40);
  ok(!api.cfg.qr.on && !d.getElementById('tScanCode'), `${label}: turning it off takes the tool away`);
  closeDlg(w); await wait(20);
}

(async () => {
  const { rewrite } = await import(pathToFileURL(path.join(__dirname, 'build-www.mjs')).href);
  siteHtml = rewrite(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  ok(!siteHtml.includes('android-app.js') && siteHtml.includes('src="auto-switch.js"'), 'website page loads auto-switch.js and no app add-on');
  const heap = {};

  // ================= Android app build =================
  section('1. Off by default (app)');
  let w = await boot({});
  ok(w.mapthis316 && w.mapthis316.autoSwitch, 'app: map starts and Auto Car/Truck Switch is there');
  await offByDefault(w, 'app');
  const methods = [...new Set(w.__as.calls.map(c => c[0]))];
  ok(methods.every(m => ['btWatch', 'nfcListen', 'pending'].includes(m)), 'app: at start auto-switch only tells the phone its settings and asks for missed events (' + methods.join(', ') + ')');
  ok(w.__as.calls.some(c => c[0] === 'btWatch' && c[1] && c[1].address === '') && !w.__as.calls.some(c => c[0] === 'btWatch' && c[1] && c[1].address), 'app: Bluetooth watch told: no device');
  ok(w.__as.calls.some(c => c[0] === 'nfcListen' && c[1] && c[1].on === false) && !w.__as.calls.some(c => c[0] === 'nfcListen' && c[1] && c[1].on), 'app: NFC told: not listening');
  ok(w.__as.added === 3, 'app: three listeners on the phone plugin (bt, tag, link): ' + w.__as.added);
  ok(w.mapthis316.curMap === 'main', 'app: starts on My Map');
  // with everything off, phone events do nothing
  w.__as.emit('bt', { connected: true, address: 'AA:BB:CC:DD:EE:FF', at: w.Date.now() });
  w.__as.emit('tag', { uid: 'X', uri: 'mapthis316://switch/truck' });
  await wait(20);
  ok(w.mapthis316.curMap === 'main', 'app: with everything off, a Bluetooth connect or a tag tap does nothing');

  section('2. Every map (app)');
  await everyMap(w, 'app');
  section('7. The box (app)');
  await dialogRows(w, 'app', true);
  section('5. QR switch and tool (app)');
  await qrToggle(w, 'app');
  { // links from the phone
    const api = asApi(w);
    await advance(w, 4100);
    w.__as.emit('link', { uri: 'mapthis316://switch/truck', via: 'qr', at: w.Date.now() }); await wait(20);
    ok(w.mapthis316.curMap === 'main' && /QR Code switching is off/.test(toastText(w)), 'app: a QR link with QR Code off only says how to turn it on');
    w.__as.emit('link', { uri: 'mapthis316://switch/truck', via: 'nfc', at: w.Date.now() + 1 }); await wait(20);
    ok(w.mapthis316.curMap === 'main' && /NFC Tag switching is off/.test(toastText(w)), 'app: an NFC link with NFC Tag off only says how to turn it on');
    api.cfg.qr.on = true;
    const L1 = { uri: 'mapthis316://switch/truck', via: 'qr', at: w.Date.now() + 2 };
    w.__as.emit('link', L1); await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'app: a QR link with QR Code on switches to Truck');
    await advance(w, 4100); w.switchMap('main'); await wait(20);
    w.__as.pend = { link: L1 }; w.__vis = 'hidden'; w.document.dispatchEvent(new w.Event('visibilitychange'));
    w.__vis = 'visible'; w.document.dispatchEvent(new w.Event('visibilitychange')); await wait(40);
    ok(w.mapthis316.curMap === 'main', 'app: the same link again from pending() doesn\u2019t switch a second time');
    w.__as.emit('link', { uri: 'javascript:alert(1)', via: 'qr', at: w.Date.now() + 3 });
    w.__as.emit('link', { uri: 'https://evil.example/MapTHis316/?switch=truck', via: 'qr', at: w.Date.now() + 4 }); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'app: other links are ignored');
    api.cfg.qr.on = false; w.__as.pend = {};
  }
  section('5. parseCode / codeFor');
  {
    const p = asApi(w).parseCode;
    const good = [['mapthis316://switch/truck', 'truck'], ['mapthis316://switch/car', 'car'], ['MAPTHIS316://switch/TRUCK', 'truck'], ['mapthis316://switch/car/', 'car'], ['  mapthis316://switch/truck\n', 'truck'],
      ['https://spagz316.github.io/MapTHis316/?switch=car', 'car'], ['https://spagz316.github.io/MapTHis316/?switch=truck', 'truck'], ['https://spagz316.github.io/MapTHis316/index.html?switch=truck', 'truck'], ['https://spagz316.github.io/MapTHis316/?x=1&switch=Car#a', 'car']];
    const bad = ['mapthis316://switch/bus', 'mapthis316://switch/truck/x', 'mapthis316://other/truck', 'xmapthis316://switch/truck', 'mapthis316://switch/truck?x=1',
      'https://evil.example/MapTHis316/?switch=truck', 'https://spagz316.github.io.evil.example/MapTHis316/?switch=truck', 'http://spagz316.github.io/MapTHis316/?switch=truck',
      'https://spagz316.github.io/Other/?switch=truck', 'https://spagz316.github.io/MapTHis316/x?switch=truck', 'https://spagz316.github.io/MapTHis316/?switch=bus', 'https://spagz316.github.io/MapTHis316/',
      'https://user@spagz316.github.io/MapTHis316/?switch=truck', 'javascript:alert(1)//mapthis316://switch/truck', 'data:text/html,mapthis316://switch/truck', '', null, undefined, 42, 'truck'];
    const gw = good.filter(([s, k]) => p(s) !== k), bw = bad.filter(s => p(s) !== null);
    ok(gw.length === 0, `parseCode accepts the app link and the website link (${good.length} cases)` + (gw.length ? ', wrong: ' + gw.map(x => x[0]).join(' ; ') : ''));
    ok(bw.length === 0, `parseCode rejects other hosts, paths, schemes and kinds (${bad.length} cases)` + (bw.length ? ', accepted: ' + bw.map(String).join(' ; ') : ''));
    ok(asApi(w).codeFor('truck') === 'mapthis316://switch/truck' && asApi(w).codeFor('car') === 'mapthis316://switch/car', 'app: codes made in the app are mapthis316:// links');
  }
  heap.appA = process.memoryUsage().heapUsed;
  w.close();

  section('3. Bluetooth (app)');
  {
    const ADDR = 'AA:BB:CC:DD:EE:FF';
    w = await boot({ myMapAutoSw: JSON.stringify({ bt: { on: true, address: ADDR, name: 'Truck Radio' } }) });
    const api = asApi(w), count = switches(w), as = w.__as;
    ok(as.calls.some(c => c[0] === 'btWatch' && c[1] && c[1].address === ADDR), 'Bluetooth on: the phone is told which device to watch');
    ok(w.__geo.asStarted === 0 && w.__tm.asIntervals === 0, 'Bluetooth on: still no GPS watch or interval of its own');
    as.emit('bt', { connected: true, address: ADDR.toLowerCase(), at: w.Date.now() }); await wait(20);
    ok(w.mapthis316.curMap === 'trk' && w.mapthis316.mode === 'truck' && /Truck Miles/.test(miles(w)), 'connected \u2192 Truck (address compared without case)');
    await advance(w, 5000);
    as.emit('bt', { connected: false, address: ADDR, at: w.Date.now() }); await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'just disconnected: still Truck');
    await advance(w, 30000);
    ok(w.mapthis316.curMap === 'trk', '30 s after the disconnect: still Truck');
    await advance(w, 29000);
    ok(w.mapthis316.curMap === 'trk', '59 s after the disconnect: still Truck');
    await advance(w, 1500);
    ok(w.mapthis316.curMap === 'main' && /Car Miles/.test(miles(w)), 'a minute after the disconnect \u2192 Car');
    // drop-out: disconnect then reconnect inside the minute
    await advance(w, 5000);
    as.emit('bt', { connected: true, address: ADDR, at: w.Date.now() }); await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'connected again \u2192 Truck');
    await advance(w, 5000);
    as.emit('bt', { connected: false, address: ADDR, at: w.Date.now() }); await advance(w, 20000);
    as.emit('bt', { connected: true, address: ADDR, at: w.Date.now() }); await advance(w, 90000);
    ok(w.mapthis316.curMap === 'trk' && w.__vt.size === 0, 'a drop-out shorter than a minute: stays Truck, and no timer left waiting');
    // another device
    as.emit('bt', { connected: false, address: '11:22:33:44:55:66', at: w.Date.now() }); await advance(w, 90000);
    ok(w.mapthis316.curMap === 'trk', 'another device disconnecting is ignored');
    await advance(w, 5000); w.switchMap('main'); await wait(20);
    as.emit('bt', { connected: true, address: '11:22:33:44:55:66', at: w.Date.now() }); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'another device connecting is ignored');
    // the same event live and again from pending(): counted once
    await advance(w, 5000);
    const before = count();
    const E1 = { connected: true, address: ADDR, at: w.Date.now() };
    as.pend = { bt: E1 };
    as.emit('bt', E1); await wait(20);
    ok(w.mapthis316.curMap === 'trk' && count() === before + 1, 'live connect \u2192 Truck');
    await advance(w, 5000); w.switchMap('main'); await wait(20);
    w.__vis = 'hidden'; w.document.dispatchEvent(new w.Event('visibilitychange'));
    w.__vis = 'visible'; w.document.dispatchEvent(new w.Event('visibilitychange')); await wait(40);
    ok(as.calls.filter(c => c[0] === 'pending').length >= 2, 'coming back on screen asks the phone for missed events');
    ok(w.mapthis316.curMap === 'main' && count() === before + 1, 'the same event again from pending() counts once');
    // an event kept while the map was closed: a disconnect 2 minutes ago switches to Car straight away
    await advance(w, 5000); w.switchMap('trk'); await wait(20);
    as.pend = { bt: { connected: false, address: ADDR, at: w.Date.now() - 120000 } };
    w.__vis = 'hidden'; w.document.dispatchEvent(new w.Event('visibilitychange'));
    w.__vis = 'visible'; w.document.dispatchEvent(new w.Event('visibilitychange')); await wait(40); await advance(w, 10);
    ok(w.mapthis316.curMap === 'main', 'a disconnect from while the map was closed (2 min ago) \u2192 Car on reopening');
    // a stale one (older than 12 h) is ignored
    await advance(w, 5000);
    as.pend = { bt: { connected: true, address: ADDR, at: w.Date.now() - 13 * 3600e3 } };
    w.__vis = 'hidden'; w.document.dispatchEvent(new w.Event('visibilitychange'));
    w.__vis = 'visible'; w.document.dispatchEvent(new w.Event('visibilitychange')); await wait(40);
    ok(w.mapthis316.curMap === 'main', 'an event older than 12 hours is ignored');
    // turned off: events ignored
    api.cfg.bt.on = false;
    as.emit('bt', { connected: true, address: ADDR, at: w.Date.now() + 7 }); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'Bluetooth off: a connect does nothing');
    ok(w.__errors.length === 0, 'Bluetooth: no page errors' + (w.__errors.length ? ': ' + w.__errors.slice(0, 3).join(' | ') : ''));
    w.close();
  }

  section('4. NFC (app)');
  {
    w = await boot({ myMapAutoSw: JSON.stringify({ nfc: { on: true, truck: '04TRUCK', car: '04CAR' } }) });
    const api = asApi(w), as = w.__as;
    ok(as.calls.some(c => c[0] === 'nfcListen' && c[1] && c[1].on === true), 'NFC on: the phone is told to listen');
    as.emit('tag', { uid: '04TRUCK', uri: '' }); await wait(20);
    ok(w.mapthis316.curMap === 'trk' && w.mapthis316.mode === 'truck', 'the learned Truck tag \u2192 Truck');
    await advance(w, 4100);
    as.emit('tag', { uid: 'ANY', uri: 'mapthis316://switch/car' }); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'a tag holding mapthis316://switch/car \u2192 Car');
    await advance(w, 4100);
    as.emit('tag', { uid: 'UNKNOWN', uri: '' }); as.emit('tag', { uid: 'UNKNOWN2', uri: 'https://example.org/' }); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'an unknown tag does nothing');
    as.emit('tag', { uid: '04CAR' }); await wait(20);
    ok(w.mapthis316.curMap === 'main' && /Already on Car/.test(toastText(w)), 'the Car tag while on Car: says so, no switch');
    as.emit('link', { uri: 'mapthis316://switch/truck', via: 'nfc', at: w.Date.now() }); await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'an NFC link (tag tapped with the map closed) \u2192 Truck');
    await advance(w, 4100);
    api.cfg.nfc.on = false;
    as.emit('tag', { uid: '04CAR' }); as.emit('tag', { uri: 'mapthis316://switch/car' }); await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'NFC off: tags do nothing');
    ok(w.__errors.length === 0, 'NFC: no page errors' + (w.__errors.length ? ': ' + w.__errors.slice(0, 3).join(' | ') : ''));
    w.close();
  }

  section('6. Truck Yard (app)');
  {
    const Y = { on: true, lat: N, lng: E, r: 200, name: 'Home Yard' };
    w = await boot({ myMapAutoSw: JSON.stringify({ yard: Y }) });
    const api = asApi(w), d = w.document;
    ok(w.__geo.asWatch.size === 1 && w.__geo.asStarted === 1, 'Truck Yard on: one GPS watch while the map is on screen');
    ok(w.__tm.asIntervals === 0, 'Truck Yard on: no interval');
    const feed = p => w.__geo.asWatch.forEach(f => f(p));
    let t = 1e12;
    // stay 4 minutes, then leave
    feed(fix(N, t)); ok(api._yard.inside === true, 'arrived in the yard');
    feed(fix(north(20), t += 120000)); feed(fix(N, t += 120000));
    feed(fix(north(240), t += 10000)); ok(api._yard.inside === true && w.mapthis316.curMap === 'main', 'inside the margin (240 m of 200 + 50): still in the yard');
    feed(fix(north(400), t += 10000)); await wait(20);
    ok(w.mapthis316.curMap === 'trk' && w.mapthis316.mode === 'truck' && api._yard.inside === false, 'stopped 4 min, then left \u2192 Truck');
    // and the other way round
    await advance(w, 5000);
    feed(fix(N, t += 60000)); feed(fix(N, t += 200000)); feed(fix(north(500), t += 20000)); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'came back in the truck, stopped, left \u2192 Car');
    // only 1 minute inside
    await advance(w, 5000);
    feed(fix(N, t += 60000)); feed(fix(N, t += 60000)); feed(fix(north(500), t += 10000)); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'inside only 1 min, then left: no switch');
    // drive-by
    feed(fix(north(-600), t += 60000)); feed(fix(north(-100), t += 20000)); feed(fix(N, t += 15000)); feed(fix(north(150), t += 15000)); feed(fix(north(600), t += 20000)); await wait(20);
    ok(w.mapthis316.curMap === 'main', 'driving past the yard: no switch');
    // rough fixes
    feed(fix(N, t += 60000, 150)); ok(api._yard.inside === false, 'a fix rougher than 100 m doesn\u2019t count as arriving');
    feed(fix(N, t += 1000)); feed(fix(N, t += 300000)); feed(fix(north(1500), t += 20000, 150)); await wait(20);
    ok(w.mapthis316.curMap === 'main' && api._yard.inside === true, 'a rough fix far away doesn\u2019t count as leaving');
    feed(fix(north(1500), t += 5000)); await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'the next good fix outside \u2192 Truck');
    // a replayed drive (screen was off): the switch waits a moment instead of firing mid-catch-up
    await advance(w, 5000);
    feed(fix(N, t += 60000)); feed(fix(N, t += 300000));
    w.mapthis316.replaying = true; feed(fix(north(800), t += 20000)); w.mapthis316.replaying = false; await wait(20);
    ok(w.mapthis316.curMap === 'trk', 'catching up on a drive: the switch waits');
    await advance(w, 1600);
    ok(w.mapthis316.curMap === 'main', '\u2026 then switches \u2192 Car');
    // only while visible
    const id0 = [...w.__geo.asWatch.keys()][0];
    w.__vis = 'hidden'; d.dispatchEvent(new w.Event('visibilitychange')); await wait(20);
    ok(w.__geo.asCleared.includes(id0) && w.__geo.asWatch.size === 0, 'screen off: the yard\u2019s GPS watch is cleared');
    w.__vis = 'visible'; d.dispatchEvent(new w.Event('visibilitychange')); await wait(20);
    ok(w.__geo.asWatch.size === 1, 'screen on: one watch again');
    d.dispatchEvent(new w.Event('visibilitychange')); await wait(20);
    ok(w.__geo.asWatch.size === 1, 'a second visible event doesn\u2019t add another watch');
    // turned off in the box: watch cleared
    api.open(); await wait(30);
    d.querySelector('#dlgForm .as-sw[data-sw="yard"]').click(); await wait(40);
    ok(!api.cfg.yard.on && w.__geo.asWatch.size === 0, 'Truck Yard turned off in the box: no GPS watch');
    w.__vis = 'hidden'; d.dispatchEvent(new w.Event('visibilitychange')); w.__vis = 'visible'; d.dispatchEvent(new w.Event('visibilitychange')); await wait(20);
    ok(w.__geo.asWatch.size === 0, 'and it stays off when the screen comes back');
    d.querySelector('#dlgForm .as-sw[data-sw="yard"]').click(); await wait(40);
    ok(api.cfg.yard.on && w.__geo.asWatch.size === 1, 'turned back on (spot already saved): one watch again');
    closeDlg(w);
    ok(w.__errors.length === 0, 'Truck Yard: no page errors' + (w.__errors.length ? ': ' + w.__errors.slice(0, 3).join(' | ') : ''));
    w.close();
  }

  section('8. Memory and battery (app)');
  {
    w = await boot({ myMapAutoSw: JSON.stringify({ bt: { on: true, address: 'AA:BB', name: 'R' }, nfc: { on: true, truck: 'T', car: 'C' }, qr: { on: true }, yard: { on: true, lat: N, lng: E, r: 200, name: '' } }) });
    const api = asApi(w), d = w.document;
    // warm up first: the first visit to each map loads its own data, which isn't auto-switch's memory
    for (const m of ['trk', 'at', 'sup', 'main']) { w.switchMap(m); await wait(30); }
    for (let i = 0; i < 4; i++) { await advance(w, 4100); api.apply(w.mapthis316.curMap === 'trk' ? 'car' : 'truck'); await wait(20); }
    await wait(200);
    if (global.gc) global.gc();
    heap.before = process.memoryUsage().heapUsed;
    const s0 = { watches: w.__geo.asWatch.size, listeners: w.__as.added, nodes: d.getElementsByTagName('*').length, styles: d.querySelectorAll('style').length, vt: w.__vt.size };
    const maps = ['main', 'at', 'sup', 'trk']; let switched = 0;
    for (let i = 0; i < 50; i++) {
      await advance(w, 4100);
      if (i % 3 === 0) { w.switchMap(maps[i % 4]); await wait(5); }
      if (api.apply(w.mapthis316.curMap === 'trk' ? 'car' : 'truck', ['bt', 'nfc', 'qr', 'yard'][i % 4])) switched++;
      if (i % 10 === 0) { w.__vis = 'hidden'; d.dispatchEvent(new w.Event('visibilitychange')); w.__vis = 'visible'; d.dispatchEvent(new w.Event('visibilitychange')); }
    }
    await wait(50);
    for (let i = 0; i < 5; i++) { api.open(); await wait(10); d.querySelector('#dlgForm .as-sw[data-sw="qr"]').click(); await wait(10); d.querySelector('#dlgForm .as-sw[data-sw="qr"]').click(); await wait(10); closeDlg(w); }
    if (global.gc) global.gc();
    heap.after = process.memoryUsage().heapUsed;
    // the same 50 map changes by hand, without auto-switch, to compare
    for (let i = 0; i < 50; i++) { w.switchMap(w.mapthis316.curMap === 'trk' ? 'main' : 'trk'); await wait(5); }
    await wait(50);
    if (global.gc) global.gc();
    heap.ctrl = process.memoryUsage().heapUsed;
    ok(switched === 50, `50 switches across the maps all went through (${switched})`);
    ok(w.__geo.asWatch.size === s0.watches && s0.watches === 1, `GPS watches from auto-switch: ${s0.watches} before, ${w.__geo.asWatch.size} after`);
    ok(w.__as.added === s0.listeners && s0.listeners === 3, `listeners on the phone plugin: ${s0.listeners} before, ${w.__as.added} after`);
    ok(d.querySelectorAll('#tScanCode').length === 1 && d.querySelectorAll('#asScan').length <= 1 && d.querySelectorAll('#autoSwBtn').length === 1, 'no duplicate Scan Code tool, scanner or Settings item');
    ok(d.querySelectorAll('style').length === s0.styles, `no extra style tags (${s0.styles} \u2192 ${d.querySelectorAll('style').length})`);
    ok(w.__vt.size <= s0.vt, `no auto-switch timers piling up (${s0.vt} \u2192 ${w.__vt.size})`);
    ok(w.__tm.asIntervals === 0, 'still no setInterval from auto-switch');
    out.push(`info DOM elements: ${s0.nodes} before, ${d.getElementsByTagName('*').length} after (the map itself adds markers and toasts)`);
    ok(w.__errors.length === 0, 'memory run: no page errors' + (w.__errors.length ? ': ' + w.__errors.slice(0, 3).join(' | ') : ''));
    w.close();
  }

  // ================= Website build (no Capacitor) =================
  section('1. Off by default (website)');
  w = await boot({}, { app: false });
  ok(!w.Capacitor && w.mapthis316 && w.mapthis316.autoSwitch, 'website: map starts with no Capacitor, Auto Car/Truck Switch is there');
  await offByDefault(w, 'website');
  section('2. Every map (website)');
  await everyMap(w, 'website');
  section('7. The box (website)');
  await dialogRows(w, 'website', false);
  { // Bluetooth/NFC forced off on the website even if saved on
    ok(asApi(w).codeFor('truck') === 'https://spagz316.github.io/MapTHis316/?switch=truck', 'website: codes made on the website open the website');
  }
  section('5. QR (website)');
  await qrToggle(w, 'website');
  w.close();
  {
    w = await boot({ myMapAutoSw: JSON.stringify({ bt: { on: true, address: 'AA' }, nfc: { on: true, truck: 'T' } }) }, { app: false });
    ok(!asApi(w).cfg.bt.on && !asApi(w).cfg.nfc.on, 'website: Bluetooth and NFC saved on are treated as off (app only)');
    w.close();
  }
  {
    w = await boot({ myMapAutoSw: JSON.stringify({ qr: { on: true } }) }, { app: false, url: 'https://localhost/?switch=truck#x' });
    ok(w.location.search === '' && w.location.hash === '#x', `website opened with ?switch=truck: the code is taken out of the address (${w.location.href})`);
    ok(!!w.document.getElementById('tScanCode'), 'website with QR Code on: Scan Code tool is in the Tools bar from the start');
    await advance(w, 700);
    ok(w.mapthis316.curMap === 'trk' && w.mapthis316.mode === 'truck' && /Truck Miles/.test(miles(w)), 'website opened with ?switch=truck and QR Code on \u2192 Truck');
    ok(w.__errors.length === 0, 'website ?switch: no page errors' + (w.__errors.length ? ': ' + w.__errors.slice(0, 3).join(' | ') : ''));
    w.close();
  }
  {
    w = await boot({}, { app: false, url: 'https://localhost/?a=1&switch=truck' });
    await advance(w, 700);
    ok(w.mapthis316.curMap === 'main' && /QR Code switching is off/.test(toastText(w)), 'website opened with ?switch=truck and QR Code off: no switch, says how to turn it on');
    ok(w.location.search === '?a=1', `\u2026 and only the switch part is taken out of the address (${w.location.search})`);
    w.close();
  }
  {
    w = await boot({ myMapAutoSw: JSON.stringify({ qr: { on: true } }) }, { app: false, url: 'https://localhost/?switch=javascript:alert(1)' });
    await advance(w, 700);
    ok(w.mapthis316.curMap === 'main' && w.location.search.includes('switch'), 'website with a bad ?switch value: ignored');
    w.close();
  }

  fs.rmSync(WWW, { recursive: true, force: true });
  out.push(`\ninfo JS heap (process.memoryUsage().heapUsed): start of the 50-switch run ${(heap.before / 1048576).toFixed(1)} MB, end ${(heap.after / 1048576).toFixed(1)} MB (${((heap.after - heap.before) / 1048576).toFixed(1)} MB${global.gc ? ', after gc' : ', no --expose-gc'}); then 50 map changes by hand without auto-switch, for comparison: ${(heap.ctrl / 1048576).toFixed(1)} MB (${((heap.ctrl - heap.after) / 1048576).toFixed(1)} MB)`);
  console.log(out.join('\n'));
  const passed = out.filter(l => l.startsWith('ok')).length;
  console.log(failed ? `\n${failed} check(s) failed, ${passed} passed` : `\nall ${passed} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); try { fs.rmSync(WWW, { recursive: true, force: true }); } catch { } process.exit(1); });
