// MapTHis316 add-on: the trip log (it was the Trip Log Itinerary map; since Dec 18 it lives on New England Trucking Map).
// The old Trip Log map's own panel (#tripTools) stays in the code but never shows, because that map is gone.
// Start a trip, drive, stop it, and tag it business or personal with an optional note. Miles come from GPS. Totals by
// month and year, and a CSV export through the phone's share sheet. Everything stays on this phone (localStorage) and
// nothing is sent anywhere. It has no truck tools.
// The New England Trucking Map has it too (MJ, Dec 18: combine the two): a Start trip button in the trucking panel,
// the live trip line on the map, and trips started there default to Business. Trips and totals open from the layers
// menu (Trip planning > Trip Log). One log for both maps.
(() => {
  const app = window.mapthis316;
  const openDialog = app.openDialog, confirmBox = app.confirmBox;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const MI = 1609.344, KEY = 'myMapTrips', TAG_KEY = 'myMapTripTag';
  const ID = 'trip', TRK = 'trk', NAME = 'Trip Log';
  const curMapNow = () => { return app.curMap || 'main'; };
  const U = window.MT_UNITS;   // Units in the three dots menu: shown in miles or km; trips stay stored in metres and the CSV in miles
  const mi = m => U.distN(m).toFixed(1), miCsv = m => (m / MI).toFixed(1);

  const db = (() => { try { const o = JSON.parse(store.get(KEY) || 'null'); if (o && Array.isArray(o.trips)) return o; } catch { } return { active: null, trips: [] }; })();
  const save = () => store.set(KEY, JSON.stringify(db));
  const t = { watch: null, layer: L.layerGroup(), line: null };

  // ---------- GPS ----------
  function onFix(pos) {
    const a = db.active; if (!a) return;
    const c = pos.coords, now = pos.timestamp || Date.now();
    if (c.accuracy && c.accuracy > 25) return;
    // Dec 21: in the app, reopening after a swipe-away replays the phone's kept fixes, some from before this trip
    // started. A trip only counts fixes after its own start and after the last fix it already counted.
    if (now < a.start || (a.last && now <= a.last.t)) return;
    const acc = c.accuracy;
    const ll = [+c.latitude.toFixed(6), +c.longitude.toFixed(6)];
    if (!a.from) a.from = ll;
    const L0 = a.last;
    // MJ (Dec 20): the same drift rule as the odometer (one gate per trip), so a parked phone adds nothing here either
    if (!t.gate || t.gateFor !== a) { t.gateFor = a; t.gate = app.makeDriftGate ? app.makeDriftGate({ bridge: true, last: L0 ? { ll: L.latLng(L0.ll[0], L0.ll[1]), at: L0.t } : null }) : null; }
    if (!L0) { a.last = { ll, t: now }; a.path.push(ll); if (t.gate) t.gate.feed(L.latLng(ll[0], ll[1]), acc, now, c.speed); save(); render(); return; }
    let m = 0;
    if (t.gate) m = t.gate.feed(L.latLng(ll[0], ll[1]), acc, now, c.speed);
    else {   // older page without the odometer add-on: the old rule
      const d = map.distance(L0.ll, ll), dt = Math.max(0.001, (now - L0.t) / 1000);
      if (d < Math.max(25, 2 * (acc || 10)) || d / dt > 60) return;
      m = dt > 600 && d > 5 * MI ? 0 : d;
    }
    a.last = { ll, t: now }; a.to = ll;   // where you are now, even rolling in slowly; saved with the next counted miles
    if (!(m > 0)) return;
    a.miles += m;
    if (map.distance(a.path[a.path.length - 1] || ll, ll) >= 50) { a.path.push(ll); if (a.path.length > 4000) a.path = a.path.filter((_, i) => i % 2 === 0); }
    save(); render();
  }
  function watchOn() {
    if (t.watch != null || !navigator.geolocation) return;
    try { t.watch = navigator.geolocation.watchPosition(onFix, e => { if (e && e.code === 1) { watchOff(); toast('Location isn\u2019t allowed, so the trip can\u2019t count miles', 4000); render(); } }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 }); } catch { t.watch = null; }
  }
  function watchOff() { if (t.watch != null) { try { navigator.geolocation.clearWatch(t.watch); } catch { } } t.watch = null; }

  // ---------- trips ----------
  function startTrip() {
    if (!navigator.geolocation) { toast('Location isn\u2019t available in this browser'); return; }
    db.active = { start: Date.now(), miles: 0, path: [], last: null, from: null, to: null, map: curMapNow() }; save();
    watchOn(); render();
    toast('Trip started. Keep this page open while you drive.', 3500);
  }
  async function stopTrip() {
    const a = db.active; if (!a) return;
    watchOff();
    const last = store.get(TAG_KEY) === 'personal' ? 'personal' : 'business';   // starts at Business, then remembers the last pick
    const r = typeof openDialog === 'function' ? await openDialog(`<h2>Save This Trip</h2><p>${mi(a.miles)} ${U.du}, ${new Date(a.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} to now.</p>
      <label>This Trip Was</label><div class="tl-tags"><label><input type="radio" name="tlTag" value="business" ${last === 'business' ? 'checked' : ''}> Business</label><label><input type="radio" name="tlTag" value="personal" ${last === 'personal' ? 'checked' : ''}> Personal</label></div>
      <label for="tlNote">Note (Optional)</label><input type="text" id="tlNote" autocomplete="off" placeholder="e.g. client visit, Portland">
      <div class="row"><button value="discard" class="bad">Discard</button><button value="keep">Keep Driving</button><button value="save" class="go">Save Trip</button></div>`) : 'save';
    if (r === 'keep' || r === '' || r == null) { watchOn(); render(); return; }
    if (r === 'discard') { if (typeof confirmBox !== 'function' || await confirmBox('Discard this trip?', 'Discard')) { db.active = null; save(); render(); toast('Trip discarded', 2000); } else { watchOn(); render(); } return; }
    const tagEl = document.querySelector('input[name="tlTag"]:checked'), tag = tagEl ? tagEl.value : last;
    const note = ((document.getElementById('tlNote') || {}).value || '').trim().slice(0, 200);
    store.set(TAG_KEY, tag);
    db.trips.unshift({ id: a.start, start: a.start, end: Date.now(), miles: a.miles, tag, note, from: a.from, to: a.to, path: a.path, ...(a.map === TRK ? { map: TRK } : {}) });
    db.trips = db.trips.slice(0, 2000); db.active = null; save(); render();
    toast(`Saved: ${mi(db.trips[0].miles)} ${U.du}, ${tag}`, 2500);
  }
  const ym = (ts, year) => { const d = new Date(ts); return year ? String(d.getFullYear()) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const monthName = k => { const [y, m] = k.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' }); };
  function totals(year) {
    const o = {};
    db.trips.forEach(tr => { const k = ym(tr.start, year); o[k] = o[k] || { business: 0, personal: 0, n: 0 }; o[k][tr.tag] += tr.miles; o[k].n++; });
    return Object.entries(o).sort((a, b) => b[0].localeCompare(a[0]));
  }
  const totTable = (rows, cap, year) => rows.length ? `<table class="ifta"><caption>${cap} (${U.du})</caption><tr><th>${year ? 'Year' : 'Month'}</th><th>Business</th><th>Personal</th></tr>${rows.map(([k, v]) => `<tr><td>${year ? k : esc(monthName(k))}</td><td>${mi(v.business)}</td><td>${mi(v.personal)}</td></tr>`).join('')}</table>` : '';
  function csv() {
    const q = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
    const ll = p => p ? `${p[0].toFixed(5)} ${p[1].toFixed(5)}` : '';
    const rows = ['Date,Start time,End time,Miles,Purpose,Note,Start (lat lng),End (lat lng)'];
    [...db.trips].sort((a, b) => a.start - b.start).forEach(tr => {
      const s = new Date(tr.start), e = new Date(tr.end);
      rows.push([s.toLocaleDateString('en-CA'), s.toTimeString().slice(0, 5), e.toTimeString().slice(0, 5), miCsv(tr.miles), tr.tag === 'business' ? 'Business' : 'Personal', q(tr.note), ll(tr.from), ll(tr.to)].join(','));
    });
    rows.push('', 'Monthly totals', 'Month,Business miles,Personal miles,Trips');
    totals(false).forEach(([k, v]) => rows.push(`${k},${miCsv(v.business)},${miCsv(v.personal)},${v.n}`));
    rows.push('', 'Yearly totals', 'Year,Business miles,Personal miles,Trips');
    totals(true).forEach(([k, v]) => rows.push(`${k},${miCsv(v.business)},${miCsv(v.personal)},${v.n}`));
    rows.push('', 'GPS estimates from the MapTHis316 trip log. Check against your odometer before using them for taxes or reimbursement.');
    return rows.join('\n');
  }
  async function exportCsv() {
    if (!db.trips.length) { toast('No trips saved yet', 2000); return; }
    const text = csv(), name = `trip-log-${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      const file = new File([text], name, { type: 'text/csv' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Trip log' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast('Trip log saved as ' + name, 3000);
    } catch { if (app.copyText) app.copyText(text, 'Trip log copied as CSV'); }
  }
  async function editTrip(tr) {
    const r = await openDialog(`<h2>Trip on ${esc(new Date(tr.start).toLocaleDateString([], { dateStyle: 'medium' }))}</h2><p>${mi(tr.miles)} ${U.du}, ${esc(new Date(tr.start).toLocaleTimeString([], { timeStyle: 'short' }))} to ${esc(new Date(tr.end).toLocaleTimeString([], { timeStyle: 'short' }))}</p>
      <div class="tl-tags"><label><input type="radio" name="tlTag" value="business" ${tr.tag === 'business' ? 'checked' : ''}> Business</label><label><input type="radio" name="tlTag" value="personal" ${tr.tag === 'personal' ? 'checked' : ''}> Personal</label></div>
      <label for="tlNote">Note</label><input type="text" id="tlNote" autocomplete="off" value="${esc(tr.note || '')}">
      <div class="row"><button value="del" class="bad">Delete</button><button value="show">Show on Map</button><button value="ok" class="go">Save</button></div>`);
    if (r === 'ok') { const tg = document.querySelector('input[name="tlTag"]:checked'); tr.tag = tg ? tg.value : tr.tag; tr.note = ((document.getElementById('tlNote') || {}).value || '').trim().slice(0, 200); save(); }
    else if (r === 'del') { if (typeof confirmBox !== 'function' || await confirmBox('Delete this trip?', 'Delete')) { db.trips = db.trips.filter(x => x !== tr); save(); toast('Trip deleted', 2000); } }
    else if (r === 'show') { showTrip(tr); return false; }
    return true;
  }
  function showTrip(tr) {
    t.layer.clearLayers();
    if (tr.path && tr.path.length > 1) { const l = L.polyline(tr.path, { color: '#1565c0', weight: 5, opacity: .9, interactive: false, pmIgnore: true, className: 'tl-path' }).addTo(t.layer); map.fitBounds(l.getBounds(), { padding: [30, 30] }); }
    else if (tr.from) map.setView(tr.from, 13);
    if (tr.from) L.circleMarker(tr.from, { radius: 6, color: '#000', weight: 2, fillColor: '#00c853', fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(t.layer);
    if (tr.to) L.circleMarker(tr.to, { radius: 6, color: '#000', weight: 2, fillColor: '#d93025', fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(t.layer);
    if (!map.hasLayer(t.layer)) t.layer.addTo(map);
  }
  async function listTrips() {
    if (typeof openDialog !== 'function') return;
    for (;;) {
      const recent = db.trips.slice(0, 30);
      const r = await openDialog(`<h2>${NAME}</h2>
        ${db.trips.length ? '' : '<p>No trips saved yet. Tap Start Trip when you set off.</p>'}
        ${totTable(totals(false).slice(0, 12), 'By month', false)}${totTable(totals(true), 'By year', true)}
        ${recent.length ? `<p class="gh"><b>Recent Trips</b></p><div class="tl-list">${recent.map((tr, i) => `<button type="button" value="t${i}"><b>${esc(new Date(tr.start).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</b> \u00b7 ${mi(tr.miles)} ${U.du} \u00b7 <span class="tl-${tr.tag}">${tr.tag === 'business' ? 'Business' : 'Personal'}</span>${tr.note ? ' \u00b7 ' + esc(tr.note) : ''}</button>`).join('')}</div>` : ''}
        <p class="hint">${U.metric() ? 'Kilometers' : 'Miles'} are GPS estimates, so check them against your odometer. Trips stay on this phone and aren\u2019t sent anywhere.</p>
        <div class="row"><button value="csv">Export CSV</button><button value="close" class="go">Done</button></div>`,
        () => { document.querySelectorAll('.tl-list button').forEach(b => b.onclick = () => { const d = document.getElementById('dlg'); d && d.close(b.value); }); });
      if (r && r[0] === 't' && db.trips[+r.slice(1)]) { const again = await editTrip(db.trips[+r.slice(1)]); if (again) continue; break; }
      if (r === 'csv') await exportCsv();
      break;
    }
  }

  // ---------- panel ----------
  const panel = document.createElement('div');
  panel.id = 'tripTools'; panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', NAME); panel.hidden = true;
  panel.innerHTML = `<p class="tt-h">${NAME}</p>
    <button type="button" id="tlGo"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#1565c0"/><path d="M10 8l6 4-6 4Z" fill="#fff"/></svg><span>Start Trip</span></button>
    <button type="button" id="tlList"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#1565c0" stroke-width="1.8"/></svg><span>Trips and Totals</span></button>`;
  document.body.appendChild(panel);
  L.DomEvent.disableClickPropagation(panel);
  panel.querySelector('#tlGo').addEventListener('click', () => db.active ? (t.watch == null ? (watchOn(), render(), toast('Trip resumed', 1800)) : stopTrip()) : startTrip());
  panel.querySelector('#tlList').addEventListener('click', listTrips);
  // the same Start / Stop trip button, in the New England Trucking Map panel
  const goTrk = document.createElement('button');
  goTrk.type = 'button'; goTrk.id = 'tlGoTrk'; goTrk.hidden = true;
  goTrk.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"></svg><span>Start Trip</span>';
  goTrk.addEventListener('click', () => panel.querySelector('#tlGo').click());
  function placeTrk() {
    const tp = document.getElementById('trkTools');
    if (tp && !tp.contains(goTrk)) { const f = tp.querySelector('#ttFuel'); f ? f.before(goTrk) : tp.appendChild(goTrk); }
  }
  function render() {
    const cur = curMapNow(), on = cur === ID, trk = cur === TRK; panel.hidden = !on;
    const go = panel.querySelector('#tlGo'), a = db.active;
    go.querySelector('span').textContent = !a ? 'Start Trip' : t.watch == null ? `Resume Trip (${mi(a.miles)} ${U.du})` : `Stop Trip: ${mi(a.miles)} ${U.du}`;
    go.classList.toggle('live', !!a && t.watch != null); go.setAttribute('aria-pressed', !!a);
    go.querySelector('svg').innerHTML = a && t.watch != null ? '<circle cx="12" cy="12" r="9" fill="#d93025"/><rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="#fff"/>' : '<circle cx="12" cy="12" r="9" fill="#1565c0"/><path d="M10 8l6 4-6 4Z" fill="#fff"/>';
    placeTrk(); goTrk.hidden = !trk;
    goTrk.querySelector('span').textContent = go.querySelector('span').textContent;
    goTrk.querySelector('svg').innerHTML = go.querySelector('svg').innerHTML;
    goTrk.classList.toggle('live', go.classList.contains('live')); goTrk.setAttribute('aria-pressed', go.getAttribute('aria-pressed'));
    if ((on || trk) && a && a.path.length > 1) {
      if (!t.line) t.line = L.polyline([], { color: '#1565c0', weight: 5, opacity: .9, interactive: false, pmIgnore: true, className: 'tl-path' });
      t.line.setLatLngs(a.path); if (!map.hasLayer(t.line)) t.line.addTo(map);
    } else if (t.line && map.hasLayer(t.line)) map.removeLayer(t.line);
    if (!on && !trk && map.hasLayer(t.layer)) map.removeLayer(t.layer);
  }
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = curMapNow(); if (m !== lastMap) { lastMap = m; render(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  U.on(() => render());
  // a trip left running keeps counting after a reload only if the phone already allows location; otherwise tap Resume
  // the trip keeps its last counted fix (and its time) across a reload, so fixes the app replays aren't counted twice
  if (db.active) { (async () => { try { if (navigator.permissions && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') watchOn(); else if (app.whenLocationAllowed) app.whenLocationAllowed(() => { if (db.active) { watchOn(); render(); } }); } catch { } render(); })(); }

  const css = document.createElement('style');
  css.textContent = `
  #tripTools { position:absolute; z-index:999; left:10px; bottom:calc(178px + env(safe-area-inset-bottom)); display:flex; flex-direction:column; gap:4px; padding:6px;
    border-radius:14px; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); max-width:200px; }
  #tripTools[hidden] { display:none; }
  #tripTools .tt-h { margin:0 2px 2px; font:800 11px/1.2 system-ui, sans-serif; color:#1565c0; text-transform:uppercase; letter-spacing:.3px; }
  #tripTools button { display:flex; align-items:center; gap:6px; border:0; border-radius:9px; padding:6px 8px; background:transparent; color:inherit; font:600 13.5px/1.2 system-ui, sans-serif; text-align:left; cursor:pointer; }
  #tripTools button.live, #trkTools #tlGoTrk.live { background:rgba(217,48,37,.12); font-weight:800; }
  .tl-tags { display:flex; gap:16px; margin:4px 0 8px; } .tl-tags label { display:flex; align-items:center; gap:6px; font-weight:600; }
  .tl-list { display:flex; flex-direction:column; max-height:40vh; overflow:auto; }
  .tl-list button { text-align:left; border:0; border-bottom:1px solid var(--line, #dadce0); background:none; padding:7px 2px; font-size:14px; color:inherit; }
  .tl-business { color:#1565c0; font-weight:700; } .tl-personal { color:#2e7d32; font-weight:700; }
  body.hivis #tripTools { border:2px solid #000; background:#fff; color:#000; }
  body.dark.hivis #tripTools { background:#262626; color:#fff; border-color:#00e5ff; }
  body.dark.hivis #tripTools .tt-h { color:#82b1ff; }
  body.dark.hivis path.tl-path { stroke:#00e5ff; }
  body.dark .tl-business { color:#82b1ff; } body.dark .tl-personal { color:#69f0ae; }
  body.dark .tl-list button { border-bottom-color:#3c4043; }
  `;
  document.head.appendChild(css);
  render();
  app.tripLog = { db, startTrip, stopTrip, onFix, csv, totals, render, listTrips, exportCsv };
})();
