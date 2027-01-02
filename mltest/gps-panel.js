// MapTHis316 add-on: GPS Readout Panel (MJ, Dec 24; MJ named it). A panel, not a menu, on every map now and future.
// - Bottom left, directly across from the speed box and level with it (same top and bottom), no box around it. Four rows,
//   each a round white badge with blue trim and a coloured icon, a small label above a bold value, styled like the speed
//   box labels: Elevation, GPS (signal strength: Strong, Weak or Lost; iPhone web pages get no satellite count), Accuracy
//   and Road (the road you're on, from the speed box's own OpenStreetMap lookup; no extra lookups).
// - Units follow the app's Units setting (feet or metres).
// - Switch: More > Settings > Screen & Battery > GPS Readout Panel (on to start), kept on this phone (myMapGpsPanel).
// - Hidden while directions or a route are open (the directions sheet and driving bar use that space), and while a
//   place's card is open, like the buttons around it.
// - Night (red look) colours live in night-red.js.
// Battery: no GPS of its own and no lookups. It reads the fixes the map already gets (live location, the speedometer and
// the coordinates box), redraws only when a reading changes, and takes over the speed box's old 5-second GPS label check.
(() => {
  const app = window.mapthis316, U = window.MT_UNITS;
  if (!app || !app.map || !U) return;
  const store = app.store, body = document.body, KEY = 'myMapGpsPanel';
  const $ = id => document.getElementById(id);
  let on = store.get(KEY) !== '0';

  // ---------- the icons (drawn here, nothing downloaded) ----------
  const ICO = {
    elev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 19 9 7.5l3.4 5.2L15 9l6.5 10Z" fill="#2e7d32"/><path d="M9 7.5 7.2 10.7l1.8-.9 1.4 1.2Z" fill="#fff"/></svg>',
    gps: '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-45 12 12)"><rect x="9" y="8.5" width="6" height="7" rx="1.2" fill="#1a73e8"/><rect x="2.5" y="9.5" width="5.5" height="5" rx=".8" fill="#1a73e8"/><rect x="16" y="9.5" width="5.5" height="5" rx=".8" fill="#1a73e8"/><path d="M8 12h1M15 12h1" stroke="#1a73e8" stroke-width="1.4"/></g><path d="M4.5 16.5a5 5 0 0 0 3 3" fill="none" stroke="#1a73e8" stroke-width="1.6" stroke-linecap="round"/></svg>',
    acc: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#8b5cf6" stroke-width="2.2"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.4" fill="#8b5cf6"/></svg>',
    road: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 3h7l4 18h-15Z" fill="#00897b"/><path d="M12 5v3M12 10.5v3M12 16v3" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>'
  };
  const ROWS = [['elev', 'Elevation'], ['gps', 'GPS'], ['acc', 'Accuracy'], ['road', 'Road']];

  const panel = document.createElement('div');
  panel.id = 'gpsPanel'; panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', 'GPS Readout Panel');
  panel.innerHTML = ROWS.map(([k, n]) => `<div class="gp-row" data-k="${k}"><span class="gp-b">${ICO[k]}</span><span class="gp-t"><small>${n}</small><b>--</b></span></div>`).join('');
  body.appendChild(panel);
  const val = k => panel.querySelector(`.gp-row[data-k="${k}"] b`);

  // ---------- the readings ----------
  // the freshest fix the map already has: live location (follow-me.js), the speedometer (drive-aids.js), the coordinates box
  const last = { at: 0, acc: null, alt: null, altAt: 0 };
  function take(c, at) {
    if (!c) return; at = at || Date.now();
    if (at >= last.at) { last.at = at; last.acc = typeof c.accuracy === 'number' ? c.accuracy : last.acc; }
    if (typeof c.altitude === 'number' && isFinite(c.altitude)) { last.alt = c.altitude; last.altAt = at; }
  }
  document.addEventListener('mapthis316:fix', e => { const p = e.detail; if (p && p.coords) { take(p.coords, Date.now()); paint(); } });
  app.map.on('locationfound', e => { take({ accuracy: e.accuracy, altitude: e.altitude }, Date.now()); paint(); });
  // signal and accuracy: while the speedometer's GPS runs, its fixes decide (exactly as the old label on the speed box did);
  // otherwise the freshest fix from live location or the coordinates box
  function sources() {
    const sp = app.driveAids && app.driveAids.speed, lc = app.liveCoords && app.liveCoords.state;
    if (lc && lc.alt != null && lc.fixAt > last.altAt) { last.alt = lc.alt; last.altAt = lc.fixAt; }
    const watching = !!((sp && sp.watch != null) || (lc && lc.watch != null) || (app.followMe && app.followMe.on));
    if (sp && (sp.watch != null || (sp.fixAt && Date.now() - sp.fixAt < 15000))) return { watching, at: sp.fixAt || 0, acc: sp.acc };
    let at = last.at, acc = last.acc;
    if (lc && lc.fix && lc.fixAt > at) { at = lc.fixAt; acc = lc.acc; }
    return { watching, at, acc };
  }
  // the same Strong / Weak / Lost as the old label on the speed box
  function quality(s) {
    if (!s.at) return s.watching ? 'Lost' : '';
    const fresh = Date.now() - s.at < 15000, a = s.acc;
    return !fresh ? 'Lost' : a == null || a <= 20 ? 'Strong' : a <= 65 ? 'Weak' : 'Lost';
  }
  // the road's name: "I 93" reads Interstate 93, "US 3" stays US 3, a state route like "NH 9" reads Route 9, otherwise the street name
  const STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR SR'.split(' ');
  function roadName(raw) {
    const r = String(raw || '').split(';')[0].trim();
    if (!r) return '';
    let m = r.match(/^I[\s-]*(\d+[A-Z]?)$/i); if (m) return 'Interstate ' + m[1].toUpperCase();
    m = r.match(/^US[\s-]*(\d+[A-Z]?)$/i); if (m) return 'US ' + m[1].toUpperCase();
    m = r.match(/^([A-Z]{2})[\s-]*(\d+[A-Z]?)$/i); if (m && STATES.includes(m[1].toUpperCase())) return 'Route ' + m[2].toUpperCase();
    return r;
  }
  app.gpsRoadName = roadName;
  const setT = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function paint() {
    if (!on || panel.hidden) return;
    const src = sources(), q = quality(src), fresh = src.at && Date.now() - src.at < 15000;
    setT(val('elev'), last.alt != null && Date.now() - last.altAt < 120000 ? U.len(last.alt) : '--');
    const g = val('gps'); setT(g, q || '--'); if (g.dataset.q !== q.toLowerCase()) g.dataset.q = q.toLowerCase();
    setT(val('acc'), fresh && src.acc != null ? U.len(src.acc) : '--');
    const sp = app.driveAids && app.driveAids.speed;
    setT(val('road'), (sp && q !== 'Lost' && roadName(sp.road)) || '--');   // no stale road name once the GPS is lost
    const lab = ROWS.map(([k, n]) => `${n} ${val(k).textContent === '--' ? 'unknown' : val(k).textContent}`).join(', ');
    if (panel.getAttribute('aria-label') !== 'GPS Readout Panel: ' + lab) panel.setAttribute('aria-label', 'GPS Readout Panel: ' + lab);
  }

  // ---------- where it sits: across from the speed box, level with it ----------
  const vis = e => !!(e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none');
  let raf = 0;
  const place = () => { if (!raf) raf = requestAnimationFrame(doPlace); };
  function doPlace() {
    raf = 0;
    const tk = document.getElementById('tkBox');   // the open Walkie-Talkie panel needs this corner (Hold to Talk drops back down)
    const hide = !on || body.classList.contains('directions') || body.classList.contains('navigating') || body.classList.contains('card-open') || !!(tk && tk.classList.contains('open'));
    if (panel.hidden !== hide) { panel.hidden = hide; if (!hide) paint(); document.dispatchEvent(new CustomEvent('mapthis316:gpspanel', { detail: !hide })); }
    if (hide) return;
    const sp = $('spWrap');
    let bottom = '', h = '', maxW = '';
    if (vis(sp) && !sp.classList.contains('sp-h')) {
      const r = sp.getBoundingClientRect();
      bottom = Math.round(innerHeight - r.bottom) + 'px';
      h = Math.round(r.height) + 'px';
      maxW = Math.max(120, Math.round(r.left - 12 - 10)) + 'px';
    }
    if (panel.style.bottom !== bottom) panel.style.bottom = bottom;
    if (panel.style.getPropertyValue('--gp-h') !== h) panel.style.setProperty('--gp-h', h);
    if (panel.style.maxWidth !== maxW) panel.style.maxWidth = maxW;
    // Jan 2: held sideways on a short screen the panel came down over the Tools button (and the three-dots button);
    // it then steps right of them, still level with the speed box
    let left = '';
    if (panel.style.left) panel.style.left = '';
    if (app.landscape && app.landscape.on && app.landscape.on()) {
      const a = panel.getBoundingClientRect();
      ['csTools', 'csPeek'].map($).filter(vis).forEach(e => { const b = e.getBoundingClientRect();
        if (a.left < b.right + 6 && b.left < a.right + 6 && a.top < b.bottom + 6 && b.top < a.bottom + 6) left = Math.max(parseFloat(left) || 0, Math.round(b.right + 8)) + 'px'; });
    }
    if (panel.style.left !== left) panel.style.left = left;
    // and on the tallest speed box (the Trucking Map's two fuel prices) it stops just above the scale bar and search bar
    if (app.landscape && app.landscape.on && app.landscape.on() && h) {
      const a = panel.getBoundingClientRect(); let lim = innerHeight;
      [document.querySelector('.leaflet-control-scale'), document.querySelector('#mtBar #searchForm')].filter(e => e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden').forEach(e => { const b = e.getBoundingClientRect();
        if (b.width > 3 && a.left < b.right && b.left < a.right && b.top > a.top + 100) lim = Math.min(lim, b.top - 4); });
      if (a.bottom > lim) { const nh = Math.max(124, Math.round(lim - a.top)); panel.style.setProperty('--gp-h', nh + 'px'); panel.style.bottom = Math.round(innerHeight - a.top - nh) + 'px'; }
    }
  }
  new MutationObserver(place).observe(body, { attributes: true, attributeFilter: ['class'] });
  { const tk = document.getElementById('tkBox'); if (tk) new MutationObserver(place).observe(tk, { attributes: true, attributeFilter: ['class'] }); }
  addEventListener('resize', place);
  document.addEventListener('mapthis316:map', () => { place(); paint(); });
  { const sp = $('spWrap'); if (sp && typeof ResizeObserver === 'function') new ResizeObserver(place).observe(sp);
    if (sp) new MutationObserver(place).observe(sp, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] }); }
  // the speed box redraws when a fix comes in (and every 5 seconds when the fix goes stale): read the new values then
  { const so = $('speedo'); if (so) new MutationObserver(paint).observe(so, { subtree: true, childList: true, characterData: true }); }
  if (U.on) U.on(paint);
  // GPS can go Weak or Lost while nothing else changes: the 5-second check that was the speed box's GPS label (removed there)
  setInterval(() => { if (on && !document.hidden && !panel.hidden) paint(); }, 5000);

  // ---------- the switch, in Settings > Screen & Battery ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'gpsPanelBtn'; btn.setAttribute('role', 'switch'); btn.className = 'sw-pill';
  function paintBtn() {
    btn.setAttribute('aria-checked', String(on));
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="6" cy="5" r="3" fill="#2e7d32"/><circle cx="6" cy="12" r="3" fill="#1a73e8"/><circle cx="6" cy="19" r="3" fill="#8b5cf6"/><path d="M11 5h10M11 12h10M11 19h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>GPS Readout Panel`
      + '<small class="mh">Elevation, GPS signal, accuracy and the road you\u2019re on, bottom left across from the speed box.</small>';
  }
  function set(v, say) {
    on = v; store.set(KEY, v ? '1' : '0'); body.classList.toggle('gp-on', v); paintBtn();
    if (!v) panel.hidden = true;
    place(); paint();
    if (say && app.toast) app.toast(v ? 'GPS Readout Panel on' : 'GPS Readout Panel off', 2000);
  }
  btn.addEventListener('click', e => { e.stopPropagation(); set(!on, true); });
  set(on, false);
  { const sb = document.querySelector('#screenSub .mf-sb');
    if (sb) { sb.appendChild(btn); if (app.menuFit && app.menuFit.moveScreen) app.menuFit.moveScreen(); }
    else { const m = $('menu'); if (m) m.appendChild(btn); } }

  // ---------- look (day; night-red.js has the night look) ----------
  const css = document.createElement('style');
  css.textContent = `
  #gpsPanel { position:absolute; z-index:998; left:12px; bottom:calc(128px + var(--mt-sab, env(safe-area-inset-bottom, 0px))); height:var(--gp-h, auto); min-height:124px;
    display:flex; flex-direction:column; justify-content:space-between; gap:2px; pointer-events:none; max-width:calc(100% - 140px); box-sizing:border-box; }
  #gpsPanel[hidden] { display:none; }
  body:has(.layers .lmenu:not([hidden])) #gpsPanel { visibility:hidden; }   /* like the speed box, while the Layers menu is open */
  #gpsPanel .gp-row { display:flex; align-items:center; gap:6px; min-width:0; }
  #gpsPanel .gp-b { flex:none; width:28px; height:28px; border-radius:50%; background:#fff; border:2px solid #1a73e8; box-shadow:0 1px 3px rgba(0,0,0,.35); display:grid; place-items:center; box-sizing:border-box; }
  #gpsPanel .gp-b svg { width:17px; height:17px; display:block; }
  #gpsPanel .gp-t { display:flex; flex-direction:column; min-width:0; }
  #gpsPanel small { font:700 8.5px/1.05 system-ui, sans-serif; letter-spacing:.3px; text-transform:uppercase; color:#3c4043; white-space:nowrap;
    text-shadow:-1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff, 1px 1px 0 #fff; }
  #gpsPanel b { font:800 14px/1.15 system-ui, sans-serif; color:#202124; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-variant-numeric:tabular-nums;
    text-shadow:-1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff, 1px 1px 0 #fff, 0 0 3px #fff; padding:0 2px; margin:0 -2px; }
  #gpsPanel b[data-q="strong"] { color:#137333; } #gpsPanel b[data-q="weak"] { color:#b06000; } #gpsPanel b[data-q="lost"] { color:#c5221f; }
  body.dark #gpsPanel small { color:#e8eaed; text-shadow:-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000; }
  body.dark #gpsPanel b { color:#fff; text-shadow:-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 3px #000; }
  body.dark #gpsPanel .gp-b { background:#202124; border-color:#8ab4f8; }
  body.hivis #gpsPanel .gp-b { border-color:#000; }
  body.dark.hivis #gpsPanel .gp-b { border-color:#00e5ff; background:#262626; }`;
  document.head.appendChild(css);

  place(); paint();
  app.gpsPanel = { set, paint, place, roadName, get on() { return on; }, el: panel };
})();
