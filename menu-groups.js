// MapTHis316 add-on: sorts the layers menu (the stacked-squares button) into short groups that open one at a time.
// - Map Style (Satellite, Satellite + Labels, Street, Terrain) is a section in its A to Z place (MJ Dec 19), folded like the rest (MJ Dec 19:
//   "everything needs to be foldable collapsible"); its heading shows the style in use.
// - Every other switch goes into a group with a heading. Tap a heading to open it; the one you opened last stays open
//   next time (myMapMenuGroup). A heading shows how many of its switches are on, so nothing is lost when it's closed.
// - Switches that add-ons put in later land in their group too; anything new and unknown goes under "More".
// - MJ's rules (Dec 18-19): sections and the switches in them are A to Z (More last), labels in Title Case, each
//   heading has a small picture, and Land Nav & Trails shows only on the Land Nav & Trails Map.
// Nothing about what a switch does changes: only where it sits.
(() => {
  const menu = document.querySelector('.layers .lmenu');
  if (!menu) return;
  const KEY = 'myMapMenuGroup';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const GROUPS = [
    { id: 'style', name: 'Map Style', ids: ['hillBtn'] },
    { id: 'trip', name: 'Trip Planning', ids: ['tpRouteBtn', 'tpTripBtn', 'geofBtn', 'fuelEcoBtn', 'tpFuelBtn', 'tpStopsBtn', 'tpExitBtn', 'hosBtn', 'tpAheadBtn'] },
    { id: 'drive', name: 'Driving', ids: ['speedoBtn', 'gradeBtn', 'stateAlertBtn', 'mmBtn', 'camerasBtn'] },
    // MJ (Dec 19): Land Nav & Trails shows on the Land Nav & Trails Map only; the breadcrumb trail and the Explored Map
    // stay on every map, in My Travels
    { id: 'landnav', name: 'Land Nav & Trails', only: 'at', ids: ['gridBtn', 'liveLLBtn', 'ctrBtn', 'trailsBtn', 'elevBtn', 'grnBtn', 'atLineBtn', 'atStopsBtn', 'atHeadsBtn', 'atWaterBtn'] },
    { id: 'travels', name: 'My Travels', ids: ['crumbsBtn', 'crumbsRecBtn', 'crumbsSetBtn', 'exploredBtn', 'exploredSetBtn', 'heatBtn'] },
    { id: 'truck', name: 'Trucking', ids: ['hgvBtn', 'wtBtn', 'lowbBtn', 'lcbBtn', 'headsUpBtn', 'headsUpVoiceBtn', 'notrBtn', 'tparkBtn', 'dieselBtn', 'vehLyrBtn', 'talkBtn'] },
    { id: 'traffic', name: 'Traffic & Weather', ids: ['trafBtn', 'trafKeyBtn', 'b511Btn', 'radarBtn', 'goldBtn'] },
    { id: 'stores', name: 'Store Pins by State', ids: ['storeDunkinBtn', 'storeHomeDepotBtn'] },
    { id: 'places', name: 'Places', ids: ['openBtn', 'open24Btn', 'hospBtn', 'pinGroupsBtn', 'wikiBtn', 'radioBtn', 'funBtn', 'savedPinsBtn'] },
    { id: 'lines', name: 'Lines & Areas', ids: ['bndBtn', 'latBtn', 'railBtn', 'powerBtn', 'areaBtn', 'waterBtn'] },
    { id: 'live', name: 'Live Planes & Ships', ids: ['planesBtn', 'planesSetBtn', 'keySrvBtn', 'talkRelayBtn', 'shipsBtn', 'shipsSetBtn', 'liveTimerBtn'] },
    { id: 'more', name: 'More', ids: [] }];
  // a small picture for each section heading
  const SICON = {
    style: '<rect x="3" y="3" width="8" height="8" rx="2" fill="#43a047"/><rect x="13" y="3" width="8" height="8" rx="2" fill="#1e88e5"/><rect x="3" y="13" width="8" height="8" rx="2" fill="#fdd835"/><rect x="13" y="13" width="8" height="8" rx="2" fill="#8d6e63"/>',
    drive: '<path d="M5 17h14l-1.6-6.2A2 2 0 0 0 15.5 9h-7a2 2 0 0 0-1.9 1.8Z" fill="#1a73e8"/><circle cx="8" cy="17.5" r="2" fill="#263238"/><circle cx="16" cy="17.5" r="2" fill="#263238"/>',
    landnav: '<path d="M3 19 9 8l4 6 3-4 5 9Z" fill="#2e7d32"/><circle cx="17" cy="6" r="2" fill="#f9a825"/>',
    live: '<path d="M2 13l8-2 4-7h2l-2 7 6 1v2l-6 1 2 7h-2l-4-7-8-2Z" fill="#455a64"/>',
    lines: '<path d="M3 18 9 6l5 9 3-5 4 8" fill="none" stroke="#6a1b9a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>',
    more: '<circle cx="6" cy="12" r="2" fill="#5f6368"/><circle cx="12" cy="12" r="2" fill="#5f6368"/><circle cx="18" cy="12" r="2" fill="#5f6368"/>',
    places: '<path d="M12 2.5a7 7 0 0 0-7 7c0 5.2 7 12 7 12s7-6.8 7-12a7 7 0 0 0-7-7Z" fill="#d93025"/><circle cx="12" cy="9.5" r="2.6" fill="#fff"/>',
    screen: '<rect x="6" y="2.5" width="12" height="19" rx="2.5" fill="#37474f"/><rect x="8" y="5" width="8" height="12" rx="1" fill="#80cbc4"/>',
    stores: '<path d="M4 9h16l-1 11H5Z" fill="#f57c00"/><path d="M8 9V7a4 4 0 0 1 8 0v2" fill="none" stroke="#f57c00" stroke-width="2"/>',
    traffic: '<rect x="8" y="2.5" width="8" height="19" rx="3" fill="#263238"/><circle cx="12" cy="7" r="1.8" fill="#e53935"/><circle cx="12" cy="12" r="1.8" fill="#fdd835"/><circle cx="12" cy="17" r="1.8" fill="#43a047"/>',
    travels: '<path d="M5 19c3-1 3-5 6-6s4-4 3-7" fill="none" stroke="#00897b" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="2.5 3"/><circle cx="17.5" cy="5" r="2.5" fill="#00897b"/>',
    trip: '<rect x="4" y="3" width="16" height="18" rx="2" fill="#5e35b1"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
    truck: '<path d="M2 16V7h11v9M13 10h4l3 3v3h-7" fill="#e65100"/><circle cx="6" cy="17" r="2" fill="#263238"/><circle cx="17" cy="17" r="2" fill="#263238"/>' };
  // MJ's rule: labels in Title Case (small joining words and units stay small)
  // standard title case (MJ, Dec 19): first and last words capitalised, small joining words in between lowercase
  const UNITS = new Set(['mi', 'ft', 'km', 'm', 'sq', 'mph', 'min', 'h']);
  const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'with']);
  const title = t => t.replace(/[A-Za-z][A-Za-z']*/g, (w, i) => {
    const lw = w.toLowerCase(), last = !/[A-Za-z]/.test(t.slice(i + w.length));
    if (i > 0 && UNITS.has(lw)) return w;
    if (i > 0 && !last && SMALL.has(lw)) return lw;
    return w[0].toUpperCase() + w.slice(1);
  });
  function titleLabel(el) {
    if (el.tagName !== 'BUTTON') return; el.dataset.tc = '1';
    const fix = n => { const t = title(n.textContent); if (t !== n.textContent) n.textContent = t; };
    [...el.childNodes].forEach(n => { if (n.nodeType === 3 && /[a-z]/.test(n.textContent)) fix(n); });
    el.querySelectorAll(':scope > span:not(.aa)').forEach(sp => { if (!sp.children.length && /[a-z]/.test(sp.textContent)) fix(sp); });
  }
  const home = new Map(); GROUPS.forEach(g => g.ids.forEach((id, k) => home.set(id, { g, k })));
  // MJ (Dec 23): Trip Planning in three small groups, each with its own color: Plan, Logs and Trucking
  const TSUB = [{ n: '1', name: 'Plan', color: '#1a73e8', ids: ['tpRouteBtn', 'tpFuelBtn'] }, { n: '2', name: 'Logs', color: '#188038', ids: ['tpTripBtn', 'fuelEcoBtn', 'geofBtn'] },
    { n: '3', name: 'Trucking', color: '#e65100', ids: ['tpAheadBtn', 'hosBtn', 'tpStopsBtn', 'tpExitBtn'] }];
  const tsubOf = id => TSUB.find(t => t.ids.includes(id));
  // MJ (Dec 23): drop-down sub-groups inside Land Nav & Trails, so it isn't cluttered: the four Appalachian Trail
  // switches together, and Center and Live Coordinates together; each folds open with a tap and remembers it
  // MJ (Dec 23): Explored Map in My Travels, Grid with the coordinates, a Terrain drop-down, and one Traffic drop-down
  const LSUB = [{ g: 'landnav', n: 'appalachian trail', name: 'Appalachian Trail', ids: ['atLineBtn', 'atStopsBtn', 'atHeadsBtn', 'atWaterBtn'] },
    { g: 'landnav', n: 'coordinates', name: 'Coordinates', ids: ['ctrBtn', 'gridBtn', 'liveLLBtn'] }, { g: 'landnav', n: 'terrain', name: 'Terrain', ids: ['elevBtn', 'grnBtn'] },
    { g: 'travels', n: 'explored map', name: 'Explored Map', ids: ['exploredBtn', 'exploredSetBtn'] }, { g: 'traffic', n: 'traffic', name: 'Traffic', ids: ['b511Btn', 'trafBtn', 'trafKeyBtn'] }];
  const lsubOf = (g, id) => LSUB.find(t => t.g === g && t.ids.includes(id));
  const SUB_KEY = 'myMapSubOpen'; let subOpen = []; try { subOpen = JSON.parse(ls.get(SUB_KEY) || '[]'); } catch { }
  const legend = menu.querySelector('#legend');
  const box = {};
  let open = ls.get(KEY) || '';

  [...GROUPS].sort((a, b) => a.id === 'more' ? 1 : b.id === 'more' ? -1 : a.name.localeCompare(b.name)).forEach(g => {
    const w = document.createElement('div'); w.className = 'lgrp'; w.dataset.g = g.id;
    w.innerHTML = `<button type="button" class="lg-h" aria-expanded="false"><svg class="lg-i" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"></svg><span class="lg-t"></span><span class="lg-n" hidden></span><svg class="lg-c" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m8 10 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="lg-b" hidden></div>`;
    w.querySelector('.lg-t').textContent = g.name;
    w.querySelector('.lg-i').innerHTML = SICON[g.id] || SICON.more;
    w.querySelector('.lg-h').addEventListener('click', e => { e.stopPropagation(); setOpen(open === g.id ? '' : g.id); });
    box[g.id] = { w, body: w.querySelector('.lg-b'), head: w.querySelector('.lg-h'), g };
    if (legend) menu.insertBefore(w, legend); else menu.appendChild(w);
  });
  LSUB.forEach(t => { const h = document.createElement('button'); h.type = 'button'; h.className = 'lg-fold'; h.dataset.lgr = t.n; h.dataset.lsubH = t.n;
    h.innerHTML = `<span class="lf-t"></span><span class="lg-n" hidden></span><svg class="lg-c" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m8 10 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    h.querySelector('.lf-t').textContent = t.name;
    h.addEventListener('click', e => { e.stopPropagation(); subOpen = subOpen.includes(t.n) ? subOpen.filter(x => x !== t.n) : [...subOpen, t.n]; ls.set(SUB_KEY, JSON.stringify(subOpen)); paint(); });
    h.dataset.subg = t.g; box[t.g].body.appendChild(h); });
  TSUB.forEach(t => { const h = document.createElement('div'); h.className = 'lg-sub'; h.dataset.lgr = t.n; h.dataset.tsub = t.n; h.textContent = t.name; h.style.setProperty('--sc', t.color); box.trip.body.appendChild(h); });

  // where an item sits inside its group: in the order above; a block that follows a switch (like the clearance key
  // under Low Clearance Bridges) stays right after it
  // a switch's place is its label, A to Z (the little picture in front of it doesn't count)
  const label = el => [...el.childNodes].filter(n => !(n.classList && (n.classList.contains('aa') || n.tagName === 'svg'))).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim().toLowerCase();
  function rank(el) {
    if (el.dataset.lgr != null) return el.dataset.lgr;
    return label(el);
  }
  function place(el) {
    if (!el || el.parentNode !== menu || el.classList.contains('lgrp') || el.classList.contains('lm-note') || el === legend) return;
    if (el.tagName === 'HR') { if (!el.hidden) el.hidden = true; return; }   // the line under the map styles isn't needed now they have a section
    let h = el.tagName === 'BUTTON' && el.dataset.base ? { g: GROUPS[0] } : home.get(el.id), target, r;
    if (!h && el.tagName !== 'BUTTON') {
      // a key or note that belongs to the switch just above it
      const prev = el._lgPrev || el.previousElementSibling, ph = prev && (prev.dataset.lgr != null || home.get(prev.id)) ? prev : null;
      if (ph && ph.parentNode === menu) place(ph);
      const host = ph && ph.closest('.lg-b');
      target = host ? host : box.more.body; r = (ph ? rank(ph) : '\uffff') + '\u0001';
      if (ph && ph.dataset.lsub) el.dataset.lsub = ph.dataset.lsub;
    } else { titleLabel(el); target = h ? box[h.g.id].body : box.more.body; r = el.dataset.lgPin || label(el);
      const lsb = h && lsubOf(h.g.id, el.id); if (lsb) { r = lsb.n + '\u0001' + r; el.dataset.lsub = lsb.n; }
      const ts = h && h.g.id === 'trip' && tsubOf(el.id); if (ts) { r = ts.n + r; el.dataset.tsub = ts.n; el.style.setProperty('--sc', ts.color); } }   // lgPin: a row that sits paired under another
    el.dataset.lgr = r;
    const after = [...target.children].find(c => rank(c) > r);
    target.insertBefore(el, after || null);
  }
  function sweep() {
    const kids = [...menu.children];
    kids.forEach(el => { if (el.tagName !== 'BUTTON' && el.tagName !== 'HR' && !el.id && !el.classList.contains('lgrp')) el._lgPrev = el.previousElementSibling; });
    kids.forEach(place); paint();
  }
  const setHidden = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  const setAttr = (el, k, v) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
  function paint() {
    GROUPS.forEach(g => {
      const b = box[g.id];
      b.body.querySelectorAll(':scope > .lg-fold').forEach(h => { const k = h.dataset.lsubH, open = subOpen.includes(k), sw = [...b.body.querySelectorAll(`:scope > button[data-lsub="${k}"]:not([hidden])`)];
        setHidden(h, !sw.length); b.body.querySelectorAll(`:scope > [data-lsub="${k}"]`).forEach(x => { if (x.classList.contains('sub-shut') === open) x.classList.toggle('sub-shut', !open); });
        setAttr(h, 'aria-expanded', String(open)); if (h.classList.contains('open') !== open) h.classList.toggle('open', open); const on = sw.filter(x => x.getAttribute('aria-pressed') === 'true').length, ne = h.querySelector('.lg-n'), t = on ? `${on} on` : '';
        setHidden(ne, !t); if (ne.textContent !== t) ne.textContent = t; });
      if (g.id === 'trip') b.body.querySelectorAll('.lg-sub').forEach(h => setHidden(h, !b.body.querySelector(`button[data-tsub="${h.dataset.tsub}"]:not([hidden])`)));
      const items = [...b.body.children].filter(c => !c.hidden && !c.classList.contains('lg-sub') && !c.classList.contains('lg-fold'));
      setHidden(b.w, !items.length || (g.only && g.only !== ((window.mapthis316 && window.mapthis316.curMap) || 'main')));
      const n = g.id === 'style' ? 0 : b.body.querySelectorAll('button[aria-pressed="true"]:not([hidden])').length;
      const cur = g.id === 'style' ? b.body.querySelector('[data-base][aria-checked="true"]') : null;
      const ne = b.head.querySelector('.lg-n'), t = cur ? label(cur).replace(/\b[a-z]/g, c => c.toUpperCase()) : n ? `${n} on` : '';
      setHidden(ne, !t); if (ne.textContent !== t) ne.textContent = t;
      const isOpen = open === g.id && items.length > 0;
      setHidden(b.body, !isOpen); setAttr(b.head, 'aria-expanded', String(isOpen));
      if (b.w.classList.contains('open') !== isOpen) b.w.classList.toggle('open', isOpen);
      setAttr(b.head, 'aria-label', `${g.name}${n ? `, ${n} on` : ''}, ${isOpen ? 'open' : 'closed'}`);
    });
  }
  function setOpen(id) { open = id; ls.set(KEY, id); paint(); }

  // add-ons add their switches as they load, and some switches show or hide with the map you're on
  new MutationObserver(ms => {
    let move = false;
    let look = false;
    ms.forEach(m => {
      if (m.type === 'childList' && m.target === menu && m.addedNodes.length) move = true;
      else if (m.type === 'attributes' && !m.target.classList.contains('lgrp') && !m.target.classList.contains('lg-b') && !m.target.classList.contains('lg-n') && !m.target.classList.contains('lg-h')) look = true;
    });
    if (move) sweep(); else if (look) paint();
  }).observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-checked', 'hidden'] });
  sweep();
  // a switch that rewrites its own words later (Grid: lat-long, Fuel Range: 120 mi) stays in Title Case
  let tcQ = false;
  new MutationObserver(ms => {
    if (tcQ) return;
    if (!ms.some(m => { const n = m.target.nodeType === 3 ? m.target.parentElement : m.target; return n && n.closest && n.closest('.lg-b > button[data-tc]'); })) return;
    tcQ = true; queueMicrotask(() => { tcQ = false; menu.querySelectorAll('.lg-b > button[data-tc]').forEach(titleLabel); });
  }).observe(menu, { childList: true, subtree: true, characterData: true });
  // switching saved maps shows or hides sections that belong to one map
  // A section that belongs to one map takes its switches with it: leaving that map turns them off quietly and keeps a
  // note of which were on; coming back turns those on again.
  const ONLY_KEY = 'myMapOnlyOn';
  function carry(m) {
    const app = window.mapthis316 || {}, toast0 = app.toast;
    let kept = {}; try { kept = JSON.parse(ls.get(ONLY_KEY) || '{}'); } catch { }
    if (app.toast) app.toast = () => { };
    try {
      GROUPS.filter(g => g.only).forEach(g => {
        const btns = g.ids.map(id => document.getElementById(id)).filter(b => b && !b.hidden);
        if (m !== g.only) {
          const on = btns.filter(b => b.getAttribute('aria-pressed') === 'true');
          if (on.length) {
            kept[g.id] = on.map(b => b.id === 'gridBtn' && app.grid ? 'gridBtn:' + app.grid.mode : b.id);
            on.forEach(b => { if (b.id === 'gridBtn' && app.grid) app.grid.setMode('off', false); else b.click(); });
          }
        } else if (kept[g.id]) {
          kept[g.id].forEach(k => {
            const [id, mode] = k.split(':'), b = document.getElementById(id);
            if (id === 'gridBtn' && app.grid) { if (app.grid.mode === 'off') app.grid.setMode(mode || 'll', false); return; }
            if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
          });
          delete kept[g.id];
        }
      });
    } finally { if (app.toast) app.toast = toast0; }
    ls.set(ONLY_KEY, JSON.stringify(kept));
  }
  let lastMap = null; const mgCheck = () => { const m = (window.mapthis316 && window.mapthis316.curMap) || 'main'; document.body.classList.toggle('mt-on-at', m === 'at'); if (m !== lastMap) { lastMap = m; carry(m); paint(); } };
  document.body.classList.toggle('mt-on-at', ((window.mapthis316 && window.mapthis316.curMap) || 'main') === 'at');
  document.addEventListener('mapthis316:map', () => setTimeout(mgCheck, 0)); setInterval(() => { if (!document.hidden) mgCheck(); }, 15000);   // map switches announce themselves; this is a safety net
  if (document.readyState !== 'complete') addEventListener('load', () => setTimeout(sweep, 0));

  const css = document.createElement('style');
  css.textContent = `
  .layers .lmenu .lgrp { border-top:1px solid var(--line, #dadce0); }
  .layers .lmenu .lgrp[hidden] { display:none; }
  .layers .lmenu .lg-h { font-weight:700; justify-content:space-between; min-height:40px; }
  .layers .lmenu .lg-h .lg-t { flex:1; }
  .layers .lmenu .lg-h .lg-i { flex:none; margin-right:10px; }
  .layers .lmenu .lg-n { font:700 11px/1 system-ui, sans-serif; color:var(--blue, #1a73e8); background:rgba(26,115,232,.12); border-radius:9px; padding:3px 7px; }
  .layers .lmenu .lg-n[hidden] { display:none; }
  .layers .lmenu .lg-c { flex:none; transition:transform .15s; }
  .layers .lmenu .lgrp.open .lg-c { transform:rotate(180deg); }
  .layers .lmenu .lg-b { padding:0 0 4px 6px; }
  .layers .lmenu .lg-sub { font-size:12px; font-weight:800; letter-spacing:.04em; text-transform:uppercase; color:var(--sc); margin:8px 0 2px 4px; }
  .layers .lmenu .lg-b > button[data-tsub] { border-left:3px solid var(--sc) !important; }
  .layers .lmenu .lg-b[hidden] { display:none; }
  .layers .lmenu .lg-fold { font-weight:700; justify-content:space-between; color:var(--blue, #1a73e8); }
  .layers .lmenu .lg-fold .lf-t { flex:1; } .layers .lmenu .lg-fold .lg-c { flex:none; transition:transform .15s; } .layers .lmenu .lg-fold.open .lg-c { transform:rotate(180deg); }
  .layers .lmenu .lg-fold[hidden] { display:none; }
  .layers .lmenu .lg-b > [data-lsub] { margin-left:10px; }
  .layers .lmenu .lg-b > .sub-shut { display:none !important; }
  .layers .lmenu button > .crl { flex:0 0 38%; white-space:normal; }
  .layers .lmenu button > .crl + .mh { flex:1 1 0; min-width:0; white-space:normal; }
  body.dark .layers .lmenu .lg-fold { color:#8ab4f8; }
  /* MJ (Dec 23): faint themed backgrounds, day and night, none in High Visibility: highway lines for Traffic & Weather,
     a dotted trail with a backpacker (316 on the pack lid, compass on the hip belt) for My Travels, tiny planes and ships
     for Live Planes & Ships, and contour lines in every part of Land Nav & Trails */
  .layers .lmenu .lgrp[data-g="traffic"] .lg-b { background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='420' viewBox='0 0 300 420' fill='none' stroke-linecap='round'%3E%3Cg stroke='%231a73e8' stroke-opacity='0.1'%3E%3Cpath d='M-10 70c60-20 120-25 170 0s100 50 150 45' stroke-width='14'/%3E%3Cpath d='M40 -10c20 80 60 140 70 220s-10 150 10 220' stroke-width='12'/%3E%3Cpath d='M-10 170c70 20 130 0 180-40s90-70 140-90' stroke-width='10'/%3E%3Cpath d='M-10 330c60-30 120-20 170-50s90-60 150-60' stroke-width='12'/%3E%3C/g%3E%3Cg stroke='%231a73e8' stroke-opacity='0.16' stroke-width='1.6' stroke-dasharray='8 8'%3E%3Cpath d='M-10 70c60-20 120-25 170 0s100 50 150 45'/%3E%3Cpath d='M40 -10c20 80 60 140 70 220s-10 150 10 220'/%3E%3Cpath d='M-10 170c70 20 130 0 180-40s90-70 140-90'/%3E%3Cpath d='M-10 330c60-30 120-20 170-50s90-60 150-60'/%3E%3C/g%3E%3C/svg%3E") repeat-y center top / 100% auto; }
  body.dark .layers .lmenu .lgrp[data-g="traffic"] .lg-b { background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='420' viewBox='0 0 300 420' fill='none' stroke-linecap='round'%3E%3Cg stroke='%238ab4f8' stroke-opacity='0.1'%3E%3Cpath d='M-10 70c60-20 120-25 170 0s100 50 150 45' stroke-width='14'/%3E%3Cpath d='M40 -10c20 80 60 140 70 220s-10 150 10 220' stroke-width='12'/%3E%3Cpath d='M-10 170c70 20 130 0 180-40s90-70 140-90' stroke-width='10'/%3E%3Cpath d='M-10 330c60-30 120-20 170-50s90-60 150-60' stroke-width='12'/%3E%3C/g%3E%3Cg stroke='%238ab4f8' stroke-opacity='0.16' stroke-width='1.6' stroke-dasharray='8 8'%3E%3Cpath d='M-10 70c60-20 120-25 170 0s100 50 150 45'/%3E%3Cpath d='M40 -10c20 80 60 140 70 220s-10 150 10 220'/%3E%3Cpath d='M-10 170c70 20 130 0 180-40s90-70 140-90'/%3E%3Cpath d='M-10 330c60-30 120-20 170-50s90-60 150-60'/%3E%3C/g%3E%3C/svg%3E"); }
  .layers .lmenu .lgrp[data-g="travels"] .lg-b { background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='130' viewBox='0 0 120 130'%3E%3Cg opacity='.4'%3E%3Cg fill='%23a4c2f4'%3E%3Cpath d='M38 12c10-8 26-8 36 0h-36Z'/%3E%3Ccircle cx='56' cy='22' r='10'/%3E%3Crect x='14' y='34' width='26' height='38' rx='9'/%3E%3Crect x='16' y='24' width='26' height='12' rx='6'/%3E%3Cpath d='M40 34l22-1 2 40-22 1Z'/%3E%3Cpath d='M62 40l12 13 8 5-3 4-9-5-10-11Z'/%3E%3Cpath d='M46 74l-8 26-10 18 7 3 11-19 7-24Z'/%3E%3Cpath d='M56 74l10 18 4 26h8l-4-28-10-18Z'/%3E%3C/g%3E%3Cpath d='M80 50l5 66' stroke='%23a4c2f4' stroke-width='3' stroke-linecap='round'/%3E%3Crect x='42' y='68' width='22' height='4' rx='2' fill='%232c3e5c'/%3E%3Cpath d='M47 72l-1 6' stroke='%232c3e5c' stroke-width='1.4'/%3E%3Ccircle cx='46' cy='82' r='5' fill='%23fff' stroke='%23c45100' stroke-width='1.8'/%3E%3Cpath d='M46 78.5l1.4 3.5h-2.8Z' fill='%23d32f2f'/%3E%3Cpath d='M46 85.5l1.4-3.5h-2.8Z' fill='%231a237e'/%3E%3Ctext x='29' y='33.5' font-family='Arial,sans-serif' font-size='9' font-weight='800' text-anchor='middle' fill='%23c45100'%3E316%3C/text%3E%3C/g%3E%3C/svg%3E") no-repeat right 4px bottom 4px / 84px auto, url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='260' height='300' viewBox='0 0 260 300' fill='none'%3E%3Cpath d='M-10 40c50 10 90 50 120 90s60 70 110 70 60 40 50 110' stroke='%231a73e8' stroke-opacity='0.25' stroke-width='3' stroke-dasharray='2 9' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat left top / 100% 100%; padding-bottom:90px; }
  body.dark .layers .lmenu .lgrp[data-g="travels"] .lg-b { background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='130' viewBox='0 0 120 130'%3E%3Cg opacity='.4'%3E%3Cg fill='%234e6a9a'%3E%3Cpath d='M38 12c10-8 26-8 36 0h-36Z'/%3E%3Ccircle cx='56' cy='22' r='10'/%3E%3Crect x='14' y='34' width='26' height='38' rx='9'/%3E%3Crect x='16' y='24' width='26' height='12' rx='6'/%3E%3Cpath d='M40 34l22-1 2 40-22 1Z'/%3E%3Cpath d='M62 40l12 13 8 5-3 4-9-5-10-11Z'/%3E%3Cpath d='M46 74l-8 26-10 18 7 3 11-19 7-24Z'/%3E%3Cpath d='M56 74l10 18 4 26h8l-4-28-10-18Z'/%3E%3C/g%3E%3Cpath d='M80 50l5 66' stroke='%234e6a9a' stroke-width='3' stroke-linecap='round'/%3E%3Crect x='42' y='68' width='22' height='4' rx='2' fill='%23d0dbef'/%3E%3Cpath d='M47 72l-1 6' stroke='%23d0dbef' stroke-width='1.4'/%3E%3Ccircle cx='46' cy='82' r='5' fill='%23e8eef9' stroke='%23fdd663' stroke-width='1.8'/%3E%3Cpath d='M46 78.5l1.4 3.5h-2.8Z' fill='%23d32f2f'/%3E%3Cpath d='M46 85.5l1.4-3.5h-2.8Z' fill='%231a237e'/%3E%3Ctext x='29' y='33.5' font-family='Arial,sans-serif' font-size='9' font-weight='800' text-anchor='middle' fill='%23fdd663'%3E316%3C/text%3E%3C/g%3E%3C/svg%3E"), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='260' height='300' viewBox='0 0 260 300' fill='none'%3E%3Cpath d='M-10 40c50 10 90 50 120 90s60 70 110 70 60 40 50 110' stroke='%238ab4f8' stroke-opacity='0.25' stroke-width='3' stroke-dasharray='2 9' stroke-linecap='round'/%3E%3C/svg%3E"); }
  .layers .lmenu .lgrp[data-g="live"] .lg-b { background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='200' viewBox='0 0 220 200'%3E%3Cg fill='%231a73e8' fill-opacity='0.12'%3E%3Cg transform='translate%2830 30%29 rotate%28-20%29'%3E%3Cpath d='M0 0l7-2 3-6h2l-2 6 5 1v2l-5 1 2 6h-2l-3-6-7-2Z'/%3E%3C/g%3E%3Cg transform='translate%28150 60%29 rotate%2815%29'%3E%3Cpath d='M0 0l7-2 3-6h2l-2 6 5 1v2l-5 1 2 6h-2l-3-6-7-2Z'/%3E%3C/g%3E%3Cg transform='translate%2890 140%29 rotate%28-35%29'%3E%3Cpath d='M0 0l7-2 3-6h2l-2 6 5 1v2l-5 1 2 6h-2l-3-6-7-2Z'/%3E%3C/g%3E%3Cg transform='translate%28170 150%29 rotate%280%29'%3E%3Cpath d='M0 0h16l-3 4H3Z'/%3E%3Cpath d='M5 0V-5h5v5'/%3E%3Cpath d='M7 -5v-3'/%3E%3C/g%3E%3Cg transform='translate%2840 100%29 rotate%280%29'%3E%3Cpath d='M0 0h16l-3 4H3Z'/%3E%3Cpath d='M5 0V-5h5v5'/%3E%3Cpath d='M7 -5v-3'/%3E%3C/g%3E%3Cg transform='translate%28120 20%29 rotate%280%29'%3E%3Cpath d='M0 0h16l-3 4H3Z'/%3E%3Cpath d='M5 0V-5h5v5'/%3E%3Cpath d='M7 -5v-3'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E") repeat left top / 220px auto; }
  body.dark .layers .lmenu .lgrp[data-g="live"] .lg-b { background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='200' viewBox='0 0 220 200'%3E%3Cg fill='%238ab4f8' fill-opacity='0.14'%3E%3Cg transform='translate%2830 30%29 rotate%28-20%29'%3E%3Cpath d='M0 0l7-2 3-6h2l-2 6 5 1v2l-5 1 2 6h-2l-3-6-7-2Z'/%3E%3C/g%3E%3Cg transform='translate%28150 60%29 rotate%2815%29'%3E%3Cpath d='M0 0l7-2 3-6h2l-2 6 5 1v2l-5 1 2 6h-2l-3-6-7-2Z'/%3E%3C/g%3E%3Cg transform='translate%2890 140%29 rotate%28-35%29'%3E%3Cpath d='M0 0l7-2 3-6h2l-2 6 5 1v2l-5 1 2 6h-2l-3-6-7-2Z'/%3E%3C/g%3E%3Cg transform='translate%28170 150%29 rotate%280%29'%3E%3Cpath d='M0 0h16l-3 4H3Z'/%3E%3Cpath d='M5 0V-5h5v5'/%3E%3Cpath d='M7 -5v-3'/%3E%3C/g%3E%3Cg transform='translate%2840 100%29 rotate%280%29'%3E%3Cpath d='M0 0h16l-3 4H3Z'/%3E%3Cpath d='M5 0V-5h5v5'/%3E%3Cpath d='M7 -5v-3'/%3E%3C/g%3E%3Cg transform='translate%28120 20%29 rotate%280%29'%3E%3Cpath d='M0 0h16l-3 4H3Z'/%3E%3Cpath d='M5 0V-5h5v5'/%3E%3Cpath d='M7 -5v-3'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E"); }
  .layers .lmenu .lgrp[data-g="landnav"] .lg-b, .layers .lmenu .lgrp[data-g="landnav"] .lg-fold { background-image:var(--mt-topo); background-repeat:repeat; background-size:160px 60px; }
  body.dark .layers .lmenu .lgrp[data-g="landnav"] .lg-b, body.dark .layers .lmenu .lgrp[data-g="landnav"] .lg-fold { background-image:var(--mt-topo-n); }
  body.mt-on-at dialog { background-image:var(--mt-topo); background-repeat:repeat; background-size:160px 60px; }
  body.dark.mt-on-at dialog { background-image:var(--mt-topo-n); }
  body.hivis .layers .lmenu .lgrp .lg-b, body.hivis .layers .lmenu .lgrp .lg-fold, body.hivis.mt-on-at dialog { background-image:none !important; padding-bottom:4px; }
  body.dark .layers .lmenu .lg-n { color:#8ab4f8; background:rgba(138,180,248,.16); }
  body.hivis .layers .lmenu .lg-h { color:#000; }
  body.dark.hivis .layers .lmenu .lg-h { color:#fff; }
  body:has(.layers .lmenu:not([hidden])) #spWrap { visibility:hidden; }`;
  document.head.appendChild(css);
  (window.mapthis316 = window.mapthis316 || {}).menuGroups = { groups: GROUPS, setOpen, sweep, get open() { return open; } };
})();
