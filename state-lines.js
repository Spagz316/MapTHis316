// MapTHis316 add-on: state line alert and a state mileage log for IFTA.
// - State line alert (main map and New England Trucking Map, switchable): a short sound, a buzz and a banner when your
//   GPS position crosses into another state, with a reminder that truck rules can change there.
// - State miles (New England Trucking Map): counts GPS miles in each state while it's running, by trip and by quarter,
//   and exports a CSV through the phone's share sheet. It stays on this phone and sends nothing anywhere.
// State shapes are bundled (us-states.json, the 48 states and DC from the US Census 1:10m outlines via us-atlas), so
// this works offline. Near a border the outline can be off by a few hundred metres.
(() => {
  const app = window.mapthis316;
  const openDialog = app.openDialog, confirmBox = app.confirmBox;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;   // Units in the three dots menu: the tables show miles or km; the log and the CSV stay in miles (IFTA)
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const MI = 1609.344;
  const ALERT_KEY = 'myMapStateAlert', LOG_KEY = 'myMapIfta';
  const curMapNow = () => { return app.curMap || 'main'; };

  // ---------- state shapes and lookup ----------
  const st = { list: null, loading: null };
  function loadStates() {
    if (st.list) return Promise.resolve(st.list);
    if (!st.loading) st.loading = fetch('us-states.json').then(r => { if (!r.ok) throw new Error('states ' + r.status); return r.json(); }).then(arr => {
      st.list = arr.map(s => {
        let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
        s.p.forEach(poly => { const o = poly[0]; for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); y0 = Math.min(y0, o[i + 1]); y1 = Math.max(y1, o[i + 1]); } });
        return { n: s.n, a: s.a, p: s.p, bb: [x0, y0, x1, y1] };
      });
      return st.list;
    }).catch(e => { st.loading = null; throw e; });
    return st.loading;
  }
  function inRing(x, y, r) {
    let c = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function stateAt(lat, lng) {
    if (!st.list) return null;
    for (const s of st.list) {
      const b = s.bb; if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
      for (const poly of s.p) { if (inRing(lng, lat, poly[0]) && !poly.slice(1).some(h => inRing(lng, lat, h))) return s; }
    }
    return null;
  }

  // ---------- sound ----------
  let actx = null;
  function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { } }
  document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  function chime() {
    try {
      unlockAudio(); if (!actx) return;
      [[880, 0], [1175, 0.18]].forEach(([f, t]) => {
        const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.35, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.35);
        o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.4);
      });
    } catch { }
    try { navigator.vibrate && navigator.vibrate([150, 80, 150]); } catch { }
  }

  // ---------- GPS (one watch for both features; starts without a tap only if location is already allowed) ----------
  const g = { watch: null, cur: null, pending: null, pendingN: 0, banner: null, hideT: null };
  const al = { on: store.get(ALERT_KEY) ? store.get(ALERT_KEY) !== '0' : !window.MT_NEW_PHONE };   // Build I-1 (MJ, Dec 24): off to start on a new phone
  if (!store.get(ALERT_KEY)) store.set(ALERT_KEY, al.on ? '1' : '0');   // the first choice sticks
  const needWatch = () => (al.on && ['main', 'trk'].includes(curMapNow())) || log.running;
  function watchOn() {
    if (g.watch != null || !navigator.geolocation) return;
    loadStates().catch(() => { });
    try { g.watch = navigator.geolocation.watchPosition(onFix, e => { if (e && e.code === 1) { watchOff(); if (log.running) toast('Location isn\u2019t allowed, so state miles can\u2019t count', 4000); } }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 }); } catch { g.watch = null; }
  }
  function watchOff() { if (g.watch != null) { try { navigator.geolocation.clearWatch(g.watch); } catch { } } g.watch = null; }
  async function watchIfAllowed() {
    if (!needWatch()) { watchOff(); return; }
    if (log.running) { watchOn(); return; }
    try { if (navigator.permissions && navigator.permissions.query && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') watchOn(); else if (app.whenLocationAllowed) app.whenLocationAllowed(watchIfAllowed); } catch { }
  }
  map.on('locationfound', e => onFix({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy, speed: e.speed }, timestamp: Date.now() }));
  // keep counting while the page is open in the background only as far as the phone allows; nothing runs once it's closed

  function onFix(pos) {
    const c = pos.coords; if (!st.list) { loadStates().then(() => onFix(pos)).catch(() => { }); return; }
    if (c.accuracy && c.accuracy > 250) return;
    const s = stateAt(c.latitude, c.longitude), code = s ? s.a : null;
    // state line alert: need two fixes in a row in the new state, so GPS wobble on a border road doesn't chime back and forth
    if (code !== g.cur) {
      if (g.pending === code) g.pendingN++; else { g.pending = code; g.pendingN = 1; }
      if (g.pendingN >= 2 || g.cur === undefined) {
        const was = g.cur; g.cur = code; g.pending = null;
        if (was && code && al.on && ['main', 'trk'].includes(curMapNow()) && !(window.mapthis316 && window.mapthis316.replaying === true)) announce(s, was);   // catching up on fixes from while the screen was off: the phone already told you
      }
    } else g.pending = null;
    if (g.cur === null && code === null) g.cur = null;
    logFix(c.latitude, c.longitude, code, pos.timestamp || Date.now(), c.accuracy, c.speed);
  }
  g.cur = undefined;
  function announce(s, fromCode) {
    chime();
    if (!g.banner) { g.banner = document.createElement('div'); g.banner.id = 'stateBanner'; g.banner.setAttribute('role', 'alert'); document.body.appendChild(g.banner); g.banner.addEventListener('click', () => { g.banner.hidden = true; }); }
    g.banner.innerHTML = `<b>Entering ${esc(s.n)}</b><small>Truck rules can change here: weight and length limits, speed limits, tolls and permits.</small>`;
    g.banner.hidden = false; clearTimeout(g.hideT); g.hideT = setTimeout(() => { g.banner.hidden = true; }, 15000);
    toast(`Welcome to ${s.n}`, 2500);
    al.last = { from: fromCode, to: s.a, at: Date.now() };
  }

  // ---------- state miles log ----------
  const qOf = t => { const d = new Date(t); return `${d.getFullYear()} Q${Math.floor(d.getMonth() / 3) + 1}`; };
  const log = (() => { try { const o = JSON.parse(store.get(LOG_KEY) || 'null'); if (o && o.quarters) return o; } catch { } return { running: false, trip: null, trips: [], quarters: {}, last: null }; })();
  const saveLog = () => store.set(LOG_KEY, JSON.stringify(log));
  function add(code, m, t) {
    if (!code || m <= 0) code = code || 'Unknown';
    if (m <= 0) return;
    const q = qOf(t); log.quarters[q] = log.quarters[q] || {}; log.quarters[q][code] = (log.quarters[q][code] || 0) + m;
    if (log.trip) log.trip.miles[code] = (log.trip.miles[code] || 0) + m;
  }
  function logFix(lat, lng, code, t, acc, v) {
    if (!log.running) return;
    if (acc && acc > 25) return;
    const L0 = log.last;
    // MJ (Dec 20): the same drift rule as the odometer, so a parked phone adds no state miles
    if (!st.gate) st.gate = app.makeDriftGate ? app.makeDriftGate({ bridge: true, last: L0 ? { ll: L.latLng(L0.lat, L0.lng), at: L0.t } : null }) : null;
    if (!L0) { log.last = { lat, lng, t, code }; if (st.gate) st.gate.feed(L.latLng(lat, lng), acc, t, v); saveLog(); return; }
    let d = 0;
    if (st.gate) d = st.gate.feed(L.latLng(lat, lng), acc, t, v);
    else { d = map.distance([L0.lat, L0.lng], [lat, lng]); const dt = Math.max(0.001, (t - L0.t) / 1000); if (d < Math.max(25, 2 * (acc || 10)) || d / dt > 45 || (dt > 600 && d > 5 * MI)) d = 0; }
    if (!(d > 0)) { log.last = { ...L0, lat, lng, t, code: L0.code }; return; }   // nothing counted yet: keep which state the last counted miles were in
    const was = L0.code;
    if (was === code) add(code, d, t);
    else { add(was, d / 2, t); add(code, d / 2, t); }  // crossed a line since the last counted miles: split it
    log.last = { lat, lng, t, code }; saveLog(); renderOpen();
  }
  function start() {
    unlockAudio();
    if (!navigator.geolocation) { toast('Location isn\u2019t available in this browser'); return; }
    log.running = true; log.last = null; st.gate = null;
    if (!log.trip) log.trip = { start: Date.now(), miles: {} };
    saveLog(); watchOn(); updBtn();
    toast('Counting state miles. Keep this page open while you drive.', 4000);
  }
  function stop() { log.running = false; log.last = null; saveLog(); watchIfAllowed(); updBtn(); toast('State miles paused', 2000); }
  function endTrip() {
    if (log.trip && Object.keys(log.trip.miles).length) { log.trip.end = Date.now(); log.trips.unshift(log.trip); log.trips = log.trips.slice(0, 50); }
    log.trip = log.running ? { start: Date.now(), miles: {} } : null; saveLog();
  }
  const mi = m => (m / MI).toFixed(1);
  const shown = m => U.distN(m).toFixed(1);
  const total = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const table = (o, cap) => {
    const rows = Object.entries(o || {}).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return `<p class="hint">No ${U.duWord} yet.</p>`;
    return `<table class="ifta"><caption>${esc(cap)}</caption><tr><th>State</th><th>${U.metric() ? 'Kilometers' : 'Miles'}</th></tr>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${shown(v)}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td>${shown(total(o))}</td></tr></table>`;
  };
  function csv() {
    const out = ['Period,State,Miles'];
    Object.keys(log.quarters).sort().forEach(q => Object.entries(log.quarters[q]).sort().forEach(([k, v]) => out.push(`${q},${k},${mi(v)}`)));
    const day = t => new Date(t).toISOString().slice(0, 10);
    [...(log.trip && Object.keys(log.trip.miles).length ? [log.trip] : []), ...log.trips].forEach(tr => Object.entries(tr.miles).sort().forEach(([k, v]) => out.push(`Trip ${day(tr.start)}${tr.end ? ' to ' + day(tr.end) : ' (current)'},${k},${mi(v)}`)));
    out.push('', 'GPS estimates from MapTHis316. Check against your odometer and trip records before filing IFTA.');
    return out.join('\n');
  }
  async function exportCsv() {
    const text = csv(), name = `state-miles-${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      const file = new File([text], name, { type: 'text/csv' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'State miles' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast('State miles saved as ' + name, 3000);
    } catch { if (app.copyText) app.copyText(text, 'State miles copied as CSV'); }
  }
  let dlgOpen = false;
  function renderOpen() { if (dlgOpen) { const el = document.getElementById('iftaLive'); if (el) el.innerHTML = body(); } }
  function body() {
    const q = qOf(Date.now());
    return `${table(log.trip ? log.trip.miles : {}, log.trip ? `This trip, since ${new Date(log.trip.start).toLocaleDateString()}` : 'This trip')}${table(log.quarters[q], q)}`;
  }
  async function openLog() {
    if (typeof openDialog !== 'function') return;
    unlockAudio(); loadStates().catch(() => toast('State outlines couldn\u2019t load', 3000));
    for (;;) {
      dlgOpen = true;
      const others = Object.keys(log.quarters).filter(k => k !== qOf(Date.now())).sort().reverse();
      const r = await openDialog(`<h2>State Miles</h2><p>${log.running ? '<b>Counting now.</b> Keep this page open while you drive.' : 'Paused. Tap Start when you set off.'}</p>
        <div id="iftaLive">${body()}</div>
        ${others.length ? `<details><summary>Earlier Quarters</summary>${others.map(k => table(log.quarters[k], k)).join('')}</details>` : ''}
        <p class="hint">GPS estimates, so check them against your odometer. They stay on this phone and aren\u2019t sent anywhere. You still file IFTA yourself. Canadian provinces aren\u2019t outlined, so ${U.duWord} there show as Unknown.${U.metric() ? ' Export CSV stays in miles, for IFTA.' : ''}</p>
        <div class="row">${log.running ? '<button value="stop">Pause</button>' : '<button value="start" class="go">Start</button>'}<button value="csv">Export CSV</button></div>
        <div class="row"><button value="trip">End Trip</button><button value="clear" class="bad">Clear All</button><button value="close">Done</button></div>
        <p class="wipe-note">Clear All erases every trip and quarter of state miles on this phone. It can\u2019t be undone.</p>`);
      dlgOpen = false;
      if (r === 'start') start();
      else if (r === 'stop') stop();
      else if (r === 'csv') { await exportCsv(); }
      else if (r === 'trip') { endTrip(); toast('Trip saved. A new one starts now.', 2500); }
      else if (r === 'clear') {
        const sure = typeof confirmBox === 'function' ? await confirmBox('Clear all state miles on this phone? This can\u2019t be undone.', 'Clear All') : true;
        if (sure) { const run = log.running; Object.assign(log, { trip: run ? { start: Date.now(), miles: {} } : null, trips: [], quarters: {}, last: null }); saveLog(); toast('State miles cleared', 2000); }
      } else break;
      if (r === 'csv') break;
    }
  }

  // ---------- buttons ----------
  const alertBtn = document.createElement('button');
  alertBtn.type = 'button'; alertBtn.id = 'stateAlertBtn'; alertBtn.setAttribute('aria-pressed', 'false');
  alertBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M12 3v18" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5"/><path d="M4 9l4 3-4 3M20 9l-4 3 4 3" stroke="#e65100" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>State Line Alert';
  alertBtn.addEventListener('click', e => { e.stopPropagation(); setAlert(!al.on, true); });
  function placeAlertBtn() {
    const menu = document.querySelector('.layers .lmenu'); if (!menu) return;
    const anchor = menu.querySelector('#speedoBtn') || menu.querySelector('#liveLLBtn') || menu.querySelector('#ctrBtn');
    if (anchor) anchor.parentNode.insertBefore(alertBtn, anchor.nextSibling); else menu.appendChild(alertBtn);
  }
  function setAlert(on, say) {
    al.on = on; store.set(ALERT_KEY, on ? '1' : '0'); alertBtn.setAttribute('aria-pressed', on);
    if (on) { if (say) { unlockAudio(); watchOn(); } else watchIfAllowed(); } else watchIfAllowed();
    if (say) toast(on ? 'State line alert on: a chime and a banner when you cross into another state' : 'State line alert off', 3000);
  }
  const logBtn = document.createElement('button');
  logBtn.type = 'button'; logBtn.id = 'ttMiles';
  logBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#e65100" stroke-width="1.8"/></svg><span>State Miles</span>';
  logBtn.addEventListener('click', openLog);
  function updBtn() {
    const panel = document.getElementById('trkTools');
    if (panel && !panel.contains(logBtn)) panel.appendChild(logBtn);
    logBtn.hidden = curMapNow() !== 'trk';
    logBtn.querySelector('span').textContent = log.running ? 'State Miles: Counting' : 'State Miles';
    logBtn.setAttribute('aria-pressed', log.running);
  }
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = curMapNow(); if (m !== lastMap) { lastMap = m; updBtn(); watchIfAllowed(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);

  const css = document.createElement('style');
  css.textContent = `
  #stateBanner { position:absolute; z-index:1003; left:50%; transform:translateX(-50%); top:calc(66px + env(safe-area-inset-top)); width:min(92%, 420px);
    padding:10px 14px; border-radius:14px; background:#1a237e; color:#fff; border:2px solid #000; box-shadow:0 3px 12px rgba(0,0,0,.5); text-align:center; cursor:pointer; }
  #stateBanner[hidden] { display:none; }
  #stateBanner b { display:block; font:800 20px/1.2 system-ui, sans-serif; }
  #stateBanner small { display:block; font:600 13px/1.3 system-ui, sans-serif; margin-top:3px; }
  body.hivis #stateBanner { background:#ffea00; color:#000; }
  body.dark.hivis #stateBanner { background:#262626; color:#fff; border-color:#ffea00; box-shadow:0 0 0 2px #ffea00, 0 0 14px rgba(255,234,0,.6); }
  table.ifta { width:100%; border-collapse:collapse; margin:6px 0 10px; font-size:14px; }
  table.ifta caption { text-align:left; font-weight:700; padding-bottom:2px; }
  table.ifta th, table.ifta td { padding:4px 6px; border-bottom:1px solid var(--line, #dadce0); text-align:left; }
  table.ifta td:last-child, table.ifta th:last-child { text-align:right; font-variant-numeric:tabular-nums; }
  table.ifta tr.tot td { font-weight:700; border-bottom:0; }
  body.dark table.ifta th, body.dark table.ifta td { border-bottom-color:#3c4043; }
  `;
  document.head.appendChild(css);

  placeAlertBtn(); setAlert(al.on, false); updBtn();
  if (log.running) watchOn(); else watchIfAllowed();
  app.stateLines = { stateAt, loadStates, onFix, log, csv, start, stop, endTrip, setAlert, alert: al, gps: g, openLog, exportCsv, qOf };
})();
