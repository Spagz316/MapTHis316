// MapTHis316 add-on (Build 142, Land Nav tools): Azimuth. On the Land Nav & Trails Map only (Layers > Land Nav & Trails >
// Land Nav Tools > Azimuth). Off to start.
// - Point the top of the phone where you want to go and tap Lock Bearing: the heading is kept as your azimuth. Or tap
//   Type Bearing and type it in degrees (0 to 359), like shooting it off a map with a protractor.
// - The small card then guides you: your azimuth, the way the phone points now, and how many degrees to turn left or
//   right ("On Bearing" within 3 degrees). A thin blue line runs from your location dot along the bearing.
// - Declination (in Type Bearing): the difference between magnetic north and true north, East plus, West minus. The phone
//   compass reads magnetic like a lensatic compass, so turn directions never need it; it only lines the map line up with
//   the map's true north. 0 leaves it out.
// - Clear (red) drops the bearing and the line. Turning the switch off, or leaving the map, puts everything away.
// Compass: it borrows the map's own compass listener (view-tools.js, app.view.borrowFace) instead of adding a second one;
// iPhone asks permission on the tap. With no compass (a computer, or permission refused) it uses the GPS direction of
// travel while you walk. Kept on this phone: only the bearing and declination numbers (myMapAzimuth), never a place.
// Battery: nothing runs while off. While on: the compass events the map already handles, the map's own GPS fixes (no GPS
// of its own), and the card redraws at most about 6 times a second.
(() => {
  const app = window.mapthis316;
  let startedLoc = false;   // Build 142: Azimuth turned location on itself
  if (!app || !app.map || !window.L) return;
  const map = app.map, toast = app.toast || (() => { });
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const KEY = 'myMapAzimuth', ON_BEARING = 3, LINE_M = 10000, PAINT_MS = 160;
  const norm = a => ((a % 360) + 360) % 360;
  const okNum = v => typeof v === 'number' && isFinite(v);
  const deg3 = a => String(Math.round(norm(a)) % 360).padStart(3, '0') + '\u00b0';
  const onAt = () => (app.curMap || 'main') === 'at';

  // ---------- the Land Nav card dock (shared with pace-counter.js): top left, under the pill, folds away ----------
  function lnDock() {
    let d = document.getElementById('lnDock');
    if (!d) {
      d = document.createElement('div'); d.id = 'lnDock'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Land Nav Tools');
      document.body.appendChild(d);
      ['click', 'dblclick', 'pointerdown', 'touchstart', 'wheel', 'contextmenu'].forEach(ev => d.addEventListener(ev, e => e.stopPropagation(), { passive: ev !== 'click' && ev !== 'contextmenu' }));
    }
    if (!document.getElementById('lnDockCss')) {
      const c = document.createElement('style'); c.id = 'lnDockCss';
      c.textContent = `
  #lnDock { position:absolute; z-index:997; left:10px; top:calc(140px + env(safe-area-inset-top, 0px)); width:min(230px, calc(100% - 96px)); display:flex; flex-direction:column; gap:8px; pointer-events:none; }
  body:not(.mt-on-at) #lnDock, #lnDock:not(:has(> .ln-card:not([hidden]))) { display:none; }
  body:has(.layers .lmenu:not([hidden])) #lnDock, body.card-open #lnDock { visibility:hidden; }
  .ln-card { pointer-events:auto; box-sizing:border-box; padding:4px 8px 8px; border-radius:14px; outline:2px solid #1a73e8; outline-offset:-2px; box-shadow:0 2px 8px rgba(0,0,0,.3);
    background-color:#fff; background-image:var(--mt-topo); background-repeat:repeat; background-size:160px 60px; font:14px/1.25 system-ui, sans-serif; color:#202124; }
  .ln-card[hidden], .ln-card [hidden] { display:none !important; }
  .ln-hd { display:flex; align-items:center; gap:6px; min-height:32px; }
  .ln-hd .ln-ico svg { width:20px; height:20px; display:block; }
  .ln-hd .ln-t { font-size:14px; font-weight:800; white-space:nowrap; }
  .ln-mini { flex:1; min-width:0; text-align:right; font-weight:700; color:#1a73e8; font-variant-numeric:tabular-nums; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .ln-card:not(.folded) .ln-mini { visibility:hidden; } .ln-card.folded .ln-t { display:none; }   /* folded: the picture and one line of numbers */
  .ln-hd button { flex:none; width:32px; height:32px; margin:0 -4px 0 0; padding:0; border:0; border-radius:50%; background:none; color:inherit; display:grid; place-items:center; cursor:pointer; }
  .ln-hd button:focus-visible, .ln-card .ln-btns button:focus-visible { outline:2px solid #1a73e8; outline-offset:1px; }
  .ln-fold svg { transition:transform .15s; } .ln-card.folded .ln-fold svg { transform:rotate(180deg); }
  .ln-card.folded .ln-bd { display:none; }
  .ln-card dl { display:grid; grid-template-columns:1fr 1fr; gap:4px 10px; margin:4px 0 0; }
  .ln-card dl div { min-width:0; } .ln-card dt { font-size:11px; color:#5f6368; } .ln-card dd { margin:0; font-size:17px; font-weight:800; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
  .ln-card .ln-btns { display:flex; flex-wrap:wrap; gap:5px; margin-top:6px; }
  .ln-card .ln-btns button { flex:1 1 auto; min-height:32px; padding:0 8px; border-radius:16px; border:1.5px solid #1a73e8; background:#fff; color:#1a73e8; font:700 13px/1 system-ui, sans-serif; cursor:pointer; }
  .ln-card .ln-btns button.go { background:#1a73e8; color:#fff; }
  .ln-card .ln-btns button.bad { background:#e00000; border-color:#e00000; color:#fff; }   /* MJ: Delete, Clear and Reset are red */
  .ln-card .ln-btns button:disabled { opacity:.5; }
  .ln-card .ln-note { display:block; margin-top:4px; font-size:11px; line-height:1.3; color:#5f6368; }
  body.dark .ln-card { background-color:#172238; background-image:var(--mt-topo-n); color:#e8eaed; outline-color:#8ab4f8; }
  body.dark .ln-mini { color:#8ab4f8; } body.dark .ln-card dt, body.dark .ln-card .ln-note { color:#bdc1c6; }
  body.dark .ln-card .ln-btns button { background:#202124; color:#8ab4f8; border-color:#8ab4f8; }
  body.dark .ln-card .ln-btns button.go { background:#8ab4f8; color:#202124; }
  body.dark .ln-card .ln-btns button.bad { background:#e00000; border-color:#e00000; color:#fff; }
  body.hivis .ln-card { background-image:none; }`;
      document.head.appendChild(c);
    }
    return d;
  }
  app.lnDock = lnDock;
  // one card open at a time (MJ's rule: one menu open at a time): opening one folds the others
  app.lnFold = (card, fold) => {
    const b = card.querySelector('.ln-fold'), name = card.getAttribute('aria-label') || '';
    card.classList.toggle('folded', fold);
    if (b) { b.setAttribute('aria-expanded', String(!fold)); b.setAttribute('aria-label', (fold ? 'Open ' : 'Fold ') + name); }
    if (!fold) document.querySelectorAll('#lnDock > .ln-card:not([hidden])').forEach(c => { if (c !== card && !c.classList.contains('folded')) app.lnFold(c, true); });
    card.dispatchEvent(new CustomEvent('ln-fold'));
  };
  const FOLD_ICO = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m8 14 4-4 4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const X_ICO = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  app.lnCardHead = (ico, title, closeLabel) => `<div class="ln-hd"><span class="ln-ico" aria-hidden="true">${ico}</span><b class="ln-t">${title}</b><span class="ln-mini"></span>`
    + `<button type="button" class="ln-fold" aria-expanded="true" aria-label="Fold ${title}" title="Fold">${FOLD_ICO}</button>`
    + `<button type="button" class="ln-x" aria-label="${closeLabel}" title="${closeLabel}">${X_ICO}</button></div>`;

  // ---------- saved numbers ----------
  const st = (() => {
    const s = { az: null, decl: 0 };
    try { const o = JSON.parse(store.get(KEY) || 'null'); if (o && typeof o === 'object') { if (okNum(o.az)) s.az = norm(o.az); if (okNum(o.decl) && Math.abs(o.decl) <= 90) s.decl = o.decl; } } catch { }
    return s;
  })();
  const save = () => store.set(KEY, JSON.stringify({ az: st.az, decl: st.decl }));
  let on = false, borrowed = false, here = null, paintT = null, lastPaint = 0, lineAt = null;

  // ---------- heading: the phone compass (magnetic, like a lensatic compass), else the GPS direction of travel ----------
  function cur() {
    const v = app.view;
    if (v && v.state && okNum(v.state.face)) return { h: norm(v.state.face), src: 'compass' };
    const g = v && v.state && okNum(v.state.gpsHead) ? v.state.gpsHead : null;
    if (g != null) return { h: norm(g - st.decl), src: 'gps' };   // GPS is true north: back to magnetic, to match the bearing
    return null;
  }
  const turnOf = h => ((norm(st.az) - norm(h) + 540) % 360) - 180;   // + is right, - is left

  // ---------- the bearing line on the map ----------
  const line = L.layerGroup();
  const casing = L.polyline([], { color: '#fff', weight: 5, opacity: .75, interactive: false, pmIgnore: true });
  const blue = L.polyline([], { color: '#1a73e8', weight: 2, opacity: .95, dashArray: '10 6', interactive: false, pmIgnore: true });
  line.addLayer(casing); line.addLayer(blue);
  function drawLine() {
    const show = on && st.az != null && onAt();
    if (!show) { if (map.hasLayer(line)) map.removeLayer(line); lineAt = null; return; }
    const from = here || map.getCenter();
    const b = norm(st.az + st.decl) * Math.PI / 180, R = 6371008.8, lat = from.lat * Math.PI / 180;
    const to = L.latLng(from.lat + (LINE_M * Math.cos(b) / R) * 180 / Math.PI, from.lng + (LINE_M * Math.sin(b) / (R * Math.max(.05, Math.cos(lat)))) * 180 / Math.PI);
    casing.setLatLngs([from, to]); blue.setLatLngs([from, to]); lineAt = from;
    if (!map.hasLayer(line)) line.addTo(map);
  }
  function onFix(e) {
    const c = e.detail && e.detail.coords; if (!c || !okNum(c.latitude) || !okNum(c.longitude)) return;
    if (c.accuracy != null && c.accuracy > 100) return;
    const ll = L.latLng(c.latitude, c.longitude);
    const moved = !lineAt || lineAt.distanceTo(ll) > 2;
    here = ll;
    if (moved) drawLine();
    if (!(okNum(app.view && app.view.state && app.view.state.face))) paintSoon();   // GPS heading may have changed
  }

  // ---------- the card ----------
  const ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="#1a73e8" stroke-width="2"/><path d="M12 4.5 14.6 12h-5.2Z" fill="#d93025"/><path d="M12 19.5 14.6 12h-5.2Z" fill="#5f6368"/><circle cx="12" cy="12" r="1.4" fill="#fff"/></svg>';
  const card = document.createElement('section');
  card.className = 'ln-card'; card.id = 'aziCard'; card.hidden = true; card.setAttribute('aria-label', 'Azimuth');
  card.innerHTML = app.lnCardHead(ICO, 'Azimuth', 'Turn Azimuth Off') + `<div class="ln-bd">
    <div class="az-turn" aria-live="polite"></div>
    <dl><div><dt>Azimuth</dt><dd data-k="az">--</dd></div><div><dt data-k="hdl">Heading</dt><dd data-k="hd">--</dd></div></dl>
    <div class="ln-btns"><button type="button" class="go" data-a="lock">Lock Bearing</button><button type="button" data-a="type">Type Bearing</button><button type="button" class="bad" data-a="clear">Clear</button></div>
    <div class="ln-btns az-allow" hidden><button type="button" data-a="allow">Allow Compass</button></div>
    <small class="ln-note az-hint"></small></div>`;
  lnDock().prepend(card);
  const q = s => card.querySelector(s);
  const fill = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  function paint() {
    paintT = null; lastPaint = Date.now();
    if (!on) return;
    const c = cur(), turnEl = q('.az-turn');
    fill(q('[data-k="az"]'), st.az == null ? '--' : deg3(st.az));
    fill(q('[data-k="hd"]'), c ? deg3(c.h) : '--');
    fill(q('[data-k="hdl"]'), c && c.src === 'gps' ? 'Heading (GPS)' : 'Heading');
    let big = '', mini = '', cls = '';
    if (st.az == null) { big = 'Point the Phone, Then Lock Bearing'; mini = c ? deg3(c.h) : '--'; cls = 'none'; }
    else if (!c) { big = 'Waiting for a Heading'; mini = deg3(st.az); cls = 'none'; }
    else {
      const t = turnOf(c.h), n = Math.round(Math.abs(t));
      if (n <= ON_BEARING) { big = 'On Bearing'; mini = `${deg3(st.az)} \u00b7 On`; cls = 'on'; }
      else if (t > 0) { big = `Turn Right ${n}\u00b0`; mini = `${deg3(st.az)} \u00b7 R ${n}\u00b0`; cls = 'r'; }
      else { big = `Turn Left ${n}\u00b0`; mini = `${deg3(st.az)} \u00b7 L ${n}\u00b0`; cls = 'l'; }
    }
    fill(turnEl, big); if (turnEl.dataset.s !== cls) turnEl.dataset.s = cls;
    fill(q('.ln-mini'), mini);
    q('[data-a="clear"]').disabled = st.az == null;
    q('[data-a="lock"]').disabled = !c;
    fill(q('.az-hint'), !c ? (borrowed ? 'Hold the phone flat and still for a moment.' : 'No compass here: the heading comes from GPS once you\u2019re walking.')
      : st.az != null && !here ? 'The line starts at the map center until your location dot shows.' : '');
    const al = q('.az-allow'); if (al.hidden !== (borrowed || !needsTap())) al.hidden = borrowed || !needsTap();
  }
  const needsTap = () => typeof (window.DeviceOrientationEvent || {}).requestPermission === 'function';
  function paintSoon() { if (!on || paintT) return; paintT = setTimeout(paint, Math.max(0, PAINT_MS - (Date.now() - lastPaint))); }
  const onFace = () => paintSoon();

  // ---------- on and off ----------
  let asking = null;   // one ask at a time, so a quick off-and-on can't borrow the compass twice
  function borrow() {
    if (borrowed || !app.view || typeof app.view.borrowFace !== 'function') return Promise.resolve(borrowed);
    if (asking) return asking;
    asking = app.view.borrowFace(true).then(ok => {   // straight from the tap: iPhone asks here
      asking = null;
      if (!ok) return false;
      if (!on || borrowed) { app.view.borrowFace(false); return borrowed; }   // turned off while it asked
      borrowed = true; paint(); return true;
    }, () => { asking = null; return false; });
    return asking;
  }
  function setOn(v, say) {
    v = !!v && onAt();
    if (v === on) { paint(); return; }
    on = v; btn.setAttribute('aria-pressed', String(on)); card.hidden = !on;
    if (on) {
      app.lnFold(card, false);
      document.addEventListener('mapthis316:face', onFace);
      document.addEventListener('mapthis316:fix', onFix);
      borrow().then(ok => { if (!ok && on && say && needsTap()) toast('Safari didn\u2019t allow the compass. Tap Allow Compass to ask again.', 3600); });
      if (app.followMe && !app.followMe.on) { try { app.followMe.start(false); startedLoc = true; } catch { } }   // the line starts at your location dot
      drawLine(); paint();
      if (say) toast(st.az == null ? 'Azimuth on. Point the top of the phone and tap Lock Bearing.' : `Azimuth on: ${deg3(st.az)}`, 3000);
    } else {
      document.removeEventListener('mapthis316:face', onFace);
      document.removeEventListener('mapthis316:fix', onFix);
      if (borrowed && app.view && app.view.borrowFace) app.view.borrowFace(false);
      borrowed = false; clearTimeout(paintT); paintT = null; drawLine();
      { const fm = app.followMe, others = (app.paceCounter && app.paceCounter.o && app.paceCounter.o.state === 'run') || (app.backtrack && app.backtrack.on) || (app.crowFlies && app.crowFlies.on) || (app.offTrail && app.offTrail.on);   // Build 144: As the Crow Flies and Off Trail Alert too   // Build 142: location Azimuth turned on goes off with it (battery), unless another tool still uses it
        if (startedLoc && fm && fm.on && !others) { try { fm.stop(true); } catch { } } startedLoc = false; }
      if (say) toast('Azimuth off', 1800);
    }
  }
  function lock() {
    const c = cur();
    if (!c) { toast('No heading yet. Point the phone and hold it still, or tap Type Bearing.', 3200); return false; }
    st.az = Math.round(c.h) % 360; save(); drawLine(); paint();
    toast(`Bearing locked: ${deg3(st.az)}`, 2200);
    return true;
  }
  function setBearing(a, decl) {
    if (okNum(a)) st.az = Math.round(norm(a) * 10) / 10;
    if (okNum(decl) && Math.abs(decl) <= 90) st.decl = decl;
    save(); drawLine(); paint();
  }
  function clear() { st.az = null; save(); drawLine(); paint(); toast('Bearing cleared', 1800); }
  async function typeBearing() {
    if (typeof app.openDialog !== 'function') return;
    const r = await app.openDialog(`<h2>Type Bearing</h2>
      <label for="azDeg">Bearing in Degrees</label><input type="number" id="azDeg" class="full" inputmode="decimal" min="0" max="359" step="any" placeholder="0 to 359" value="${st.az == null ? '' : st.az}">
      <small class="mh az-ex">Like a compass: 0 is north, 90 east, 180 south, 270 west.</small>
      <label for="azDecl">Declination (East +, West \u2212)</label><input type="number" id="azDecl" class="full" inputmode="decimal" min="-90" max="90" step="any" value="${st.decl}">
      <small class="mh az-ex">Magnetic to true north, from your map\u2019s margin. It only lines the map line up; 0 leaves it out.</small>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => { const i = document.getElementById('azDeg'); if (i) i.focus(); });
    if (r !== 'ok') return;
    const f = document.getElementById('dlgForm');
    const a = parseFloat(f && f.querySelector('#azDeg') ? f.querySelector('#azDeg').value : ''), d = parseFloat(f && f.querySelector('#azDecl') ? f.querySelector('#azDecl').value : '');
    if (isFinite(a) && (a < 0 || a >= 360)) { toast('A bearing is 0 to 359 degrees.', 2600); return; }
    setBearing(isFinite(a) ? a : null, isFinite(d) ? Math.max(-90, Math.min(90, d)) : null);
    if (isFinite(a)) toast(`Bearing set: ${deg3(st.az)}`, 2200);
  }
  card.addEventListener('ln-fold', () => paint());
  card.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('ln-fold')) { app.lnFold(card, !card.classList.contains('folded')); return; }
    if (b.classList.contains('ln-x')) { setOn(false, true); return; }
    const a = b.dataset.a;
    if (a === 'lock') lock(); else if (a === 'type') typeBearing(); else if (a === 'clear') clear();
    else if (a === 'allow') borrow().then(ok => { if (!ok) toast('Safari didn\u2019t allow the compass. Check Settings > Safari > Motion & Orientation Access.', 4200); });
  });

  // ---------- the switch: Layers > Land Nav & Trails > Land Nav Tools ----------
  const menu = document.querySelector('.layers .lmenu');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'aziBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICO.replace('<svg ', '<svg width="22" height="22" ')}</span>Azimuth`;
  btn.title = 'Lock a compass bearing and follow it';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!on, true); });
  if (menu) { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }
  // leaving the Land Nav & Trails Map puts it away (menu-groups.js turns it back on when you come back)
  document.addEventListener('mapthis316:map', () => setTimeout(() => { if (on && !onAt()) setOn(false, false); }, 0));

  const css = document.createElement('style');
  css.textContent = `
  #aziCard .az-turn { margin-top:2px; font-size:19px; font-weight:800; line-height:1.2; color:#1a73e8; }
  #aziCard .az-turn[data-s="on"] { color:#137333; }
  #aziCard .az-turn[data-s="none"] { font-size:14px; color:#3c4043; }
  #aziCard .az-turn[data-s="r"]::after { content:' \\2192'; } #aziCard .az-turn[data-s="l"]::before { content:'\\2190 '; }
  #aziCard .az-hint:empty { display:none; }
  #aziCard .ln-btns button[data-a="clear"] { flex:0 0 auto; }
  .az-ex { display:block; margin:2px 0 8px; font-size:12px; color:var(--muted, #5f6368); }
  body.dark #aziCard .az-turn { color:#8ab4f8; } body.dark #aziCard .az-turn[data-s="on"] { color:#81c995; } body.dark #aziCard .az-turn[data-s="none"] { color:#e8eaed; }`;
  document.head.appendChild(css);
  app.azimuth = { setOn, lock, setBearing, clear, typeBearing, turnOf, get on() { return on; }, get az() { return st.az; }, get decl() { return st.decl; }, get borrowed() { return borrowed; }, get line() { return line; }, card, btn };
})();
