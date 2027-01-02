// MapTHis316 add-on: the map screen's buttons (MJ, Friday build, from the design talk and sketch of Dec 23).
// Along the bottom, on every map:
//   - Transportation Mode button (bottom left): shows the mode you're on (Bike, Car, Transit, Walk; Car and Truck on the
//     trucking map). Tap it for the mode list, on navy with faint contour lines. It switches the mode exactly like the
//     mode buttons in the directions panel (it presses them), so routes and everything else follow as before.
//   - Search bar beside it, with Search History (the gold clock) inside it, and the Directions arrow at the right.
//   - Above that row: the three-line Tools button on the left, and Recenter with the speed box on the right.
// Top right: Layers, Compass and 3D join into one tall rounded pill, with solid blue lines between them.
// The three-line button opens one A to Z list of every tool (truck tools on the trucking map only; Delete in red just
// above More, More last). The tools themselves are the same buttons as before, in the same places in the page (the
// list just shows them), so every tool works exactly as it did.
// Battery: no timers; things move only when the screen's state changes (classes, size, a panel showing).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const map = app.map, body = document.body, toast = app.toast || (() => { });
  const $ = id => document.getElementById(id);
  const store = app.store || { get: k => { try { return mltLS.getItem(k); } catch { return null; } }, set: (k, v) => { try { mltLS.setItem(k, v); } catch { } } };
  const SAB = 'var(--mt-sab, env(safe-area-inset-bottom, 0px))', SAT = 'var(--mt-sat, env(safe-area-inset-top, 0px))';   // the app can pass the safe areas in (menu-fit.js)
  const ROW1 = `calc(12px + ${SAB})`, ROW2 = `calc(70px + ${SAB})`, ROW3 = `calc(128px + ${SAB})`;

  // ---------- the tribal-style mode icons (MJ's design: bold, own color, black trim, white circle, tribal ring) ----------
  const BLADE = 'M50 2C74 2 96 20 98 46C92 30 80 18 63 13C67 18 68 21 66 26C63 16 58 8 50 2Z';
  const BIKE = '<circle cx="29" cy="60" r="13"/><circle cx="71" cy="60" r="13"/><path d="M29 60 43 41H62L50 60ZM43 41 50 60M71 60 60 32 70 29M36 34H49M43 41 41 34"/>';
  const trim = s => '<g stroke="#000" stroke-width="3.5" stroke-linejoin="round" style="paint-order:stroke">' + s + '</g>';
  const MODE_ICON = {
    bike: ['#16a34a', '<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#000" stroke-width="9">' + BIKE + '</g><g stroke="#16a34a" stroke-width="5">' + BIKE + '</g></g>'],
    // Build I-1 (MJ, Dec 24): the car is mirrored so it faces right like the other modes; nothing else about it changed
    car: ['#1a73e8', '<g transform="matrix(-1 0 0 1 102 0)">' + trim('<path fill-rule="evenodd" d="M16 61Q20 49 34 48L44 36Q58 30 71 39L78 48Q88 51 86 61H77A9 9 0 0 0 59 61H43A9 9 0 0 0 25 61ZM47 40 41 48H55V36Q51 37 47 40ZM60 36V48H71L67 41Q64 37 60 36Z"/><circle cx="34" cy="62" r="6.5"/><circle cx="68" cy="62" r="6.5"/>') + '</g>'],
    // MJ (Dec 24): Transit is a lighter blue than Car, so it never looks like Bike's green; orange stays for trucks and safety
    transit: ['#0ea5e9', trim('<path fill-rule="evenodd" d="M16 34Q20 28 30 28H74Q84 30 86 42L88 61H79A8 8 0 0 0 63 61H43A8 8 0 0 0 27 61H14ZM25 36 23 46H36V36ZM41 36V46H53V36ZM58 36V46H70V36ZM75 36V46H81Q81 40 78 36Z"/><circle cx="35" cy="62" r="6"/><circle cx="71" cy="62" r="6"/>')],
    foot: ['#8b5cf6', trim('<circle cx="54" cy="20" r="7.5"/><path d="M46 31Q56 28 61 36L65 45 76 50 74 56 60 52 56 47 54 57 65 67 70 86H62L56 71 45 61Q42 57 44 50L45 43 39 47 36 59 29 58 32 43ZM43 64 50 70 44 79 32 87 27 81 37 75Z"/>')],
    truck: ['#ea7a00', trim('<path fill-rule="evenodd" d="M10 32H55V58H10ZM10 60H60V64H10ZM58 38H71Q76 40 80 49L90 53V64H58ZM63 43V51H75L71 43Z"/><circle cx="21" cy="67" r="6"/><circle cx="35" cy="67" r="6"/><circle cx="66" cy="67" r="6"/><circle cx="81" cy="67" r="6"/>')]
  };
  const MODE_NAME = { bike: 'Bike', car: 'Car', transit: 'Transit', foot: 'Walk', truck: 'Truck' };
  function modeIcon(m, size) {
    const k = MODE_ICON[m] || MODE_ICON.car;
    const ring = [0, 90, 180, 270].map(a => `<path d="${BLADE}" transform="rotate(${a} 50 50)"/>`).join('');
    return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#fff"/><g fill="${k[0]}">${ring}</g><g fill="${k[0]}" transform="translate(50 50) scale(.745) translate(-51 -52)">${k[1]}</g></svg>`;
  }
  // faint contour lines for the mode list (worked out once)
  const CONTOUR = (() => { let h = ''; [[260, 80, 8], [90, 330, 7]].forEach(([x, y, n]) => { for (let i = 1; i <= n; i++) { const r = i * 24;
    h += `<path d="M${x - r} ${y}C${x - r} ${y - r * .9} ${x - r * .2} ${y - r * .6} ${x + r * .3} ${y - r * .8}S${x + r * 1.2} ${y - r * .1} ${x + r} ${y + r * .3}S${x + r * .2} ${y + r * .7} ${x - r * .3} ${y + r * .9}S${x - r} ${y + r * .5} ${x - r} ${y}Z"/>`; } });
    return `<svg class="mt-contour" viewBox="0 0 340 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="#fff" stroke-opacity=".13">${h}</g></svg>`; })();

  const ICO = {
    search: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#1a73e8" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.4 15.4 4.8 4.8"/></svg>',
    hist: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#b8860b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4l3 2"/></svg>',
    dir: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 2.2 21.8 12 12 21.8 2.2 12Z" fill="#188038"/><path d="M8.8 15.2v-3.4a1.6 1.6 0 0 1 1.6-1.6h4.4M12.6 7.8l2.6 2.4-2.6 2.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tools: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#000" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    recenter: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#000" stroke-width="2" aria-hidden="true"><circle class="rc-dot" cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
    layers: '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 4 8l8 4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/></svg>'
  };

  // ---------- the bottom bar: mode button, search bar, directions arrow ----------
  const form = $('searchForm'), list = $('results'), q = $('q'), locate = $('locate'), qClose = $('qClose');
  const bar = document.createElement('div');
  bar.className = 'top mt-sbar'; bar.id = 'mtBar';   // "top" so the search keeps working as before (a tap inside it isn't a tap away)
  const row = document.createElement('div'); row.className = 'mt-row';
  const modeBtn = document.createElement('button');
  modeBtn.type = 'button'; modeBtn.id = 'mtMode'; modeBtn.setAttribute('aria-haspopup', 'true'); modeBtn.setAttribute('aria-expanded', 'false');
  const dirGo = document.createElement('button');
  dirGo.type = 'button'; dirGo.id = 'mtDirGo'; dirGo.setAttribute('aria-label', 'Directions'); dirGo.title = 'Directions'; dirGo.innerHTML = ICO.dir;
  row.append(modeBtn);
  if (form) row.append(form);
  row.append(dirGo);
  bar.append(row);
  if (list) bar.append(list);
  body.appendChild(bar);
  L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar);
  let hist = null;
  if (form && q) {
    const pinIco = form.querySelector(':scope > svg'); if (pinIco) pinIco.outerHTML = ICO.search;
    q.placeholder = 'Search';
    hist = document.createElement('button');
    hist.type = 'button'; hist.id = 'qHist'; hist.className = 'round'; hist.setAttribute('aria-label', 'Search history'); hist.title = 'Search history'; hist.innerHTML = ICO.hist;
    (qClose || q).after(hist);
    if (qClose) hist.after(qClose);   // the X (shown while the list is open) stays at the end
    hist.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      try { const f = JSON.parse(store.get('myMapSearchFold') || '[]'); if (Array.isArray(f) && f.includes('recent')) store.set('myMapSearchFold', JSON.stringify(f.filter(x => x !== 'recent'))); } catch { }
      let rec = []; try { rec = JSON.parse(store.get('myMapRecent') || '[]'); } catch { }
      if (q.value) { q.value = ''; }
      q.focus(); q.dispatchEvent(new Event('input'));
      if (!Array.isArray(rec) || !rec.length) { toast('No recent searches yet. Places you pick from the search show here.', 3000); return; }
      requestAnimationFrame(() => { const h = list && list.querySelector('button[data-fold="recent"]'); if (h) h.scrollIntoView({ block: 'start' }); });
    });
  }

  // ---------- Recenter (the old locate button, now beside the speed box) ----------
  if (locate) {
    locate.innerHTML = ICO.recenter; locate.classList.add('mt-rc');
    body.appendChild(locate);
    L.DomEvent.disableClickPropagation(locate);
    // while a route is running, Recenter goes back to the drive view (what the old round arrow did)
    locate.addEventListener('click', e => {
      const nv = app.nav; if (!(nv && nv.on && nv.resume)) return;
      e.stopImmediatePropagation(); e.preventDefault(); nv.resume();
    }, true);
  }

  // ---------- the three-line Tools button and the one A to Z list ----------
  const dock = document.querySelector('.dock'), toolsBtn = $('csTools'), closeX = $('csClose');
  const panel = document.createElement('div');
  panel.id = 'mtTools'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Tools');
  panel.innerHTML = '<div class="mt-th"><b>Tools</b></div><div class="mt-tb"></div>';
  const tb = panel.querySelector('.mt-tb');
  body.appendChild(panel);
  L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);
  if (toolsBtn) {
    toolsBtn.innerHTML = ICO.tools; toolsBtn.setAttribute('aria-label', 'Tools'); toolsBtn.title = 'Tools: drawing, measuring, recording and more';
    body.appendChild(toolsBtn);
    L.DomEvent.disableClickPropagation(toolsBtn);
  }
  if (closeX) panel.querySelector('.mt-th').appendChild(closeX);
  if (dock) tb.appendChild(dock);
  function takeTruck() {
    const tt = $('trkTools'); if (!tt || tt.parentNode === tb) return;
    ['top', 'bottom', 'left', 'width', 'height', 'padding', 'border-radius', 'box-shadow', 'background-color', 'outline', 'outline-offset', 'border-top', 'border-right', 'border-bottom', 'border-left'].forEach(k => tt.style.removeProperty(k));
    tt.querySelectorAll(':scope > button').forEach(b => ['color', 'font-family', 'font-weight', 'text-shadow', 'border-radius', 'padding'].forEach(k => b.style.removeProperty(k)));
    tb.appendChild(tt); watchKids(tt);
  }
  // A to Z (by the name a tool first showed, so a live label like "Last Good Exit: 50 mi" doesn't make it jump);
  // Delete just above More, More last
  const az = b => b.dataset.az || (b.dataset.az = (b.textContent || b.getAttribute('aria-label') || '').trim().replace(/[:(].*$/, '').trim());
  function sortTools() {
    const btns = [...tb.querySelectorAll('.dock > button, #trkTools > button')].filter(b => b.id !== 'csClose' && b.id !== 'csTools');
    const mid = btns.filter(b => b.id !== 'tDelete' && b.id !== 'moreBtn').sort((a, c) => az(a).localeCompare(az(c)));
    mid.forEach((b, i) => { const o = String(i + 1); if (b.style.order !== o) b.style.order = o; });
    const tt = $('trkTools');
    if (tt) { const kids = [...tt.querySelectorAll(':scope > button')], want = [...kids].sort((a, c) => az(a).localeCompare(az(c))); if (want.some((b, i) => b !== kids[i])) want.forEach(b => tt.appendChild(b)); }
    const d = $('tDelete'), m = $('moreBtn');
    if (d && d.style.order !== '9998') d.style.order = '9998';
    if (m && m.style.order !== '9999') m.style.order = '9999';
  }
  const kidsMo = new MutationObserver(() => { takeTruck(); sortTools(); });
  function watchKids(el) { kidsMo.observe(el, { childList: true }); }
  if (dock) watchKids(dock);
  takeTruck(); sortTools();
  new MutationObserver(() => takeTruck()).observe(body, { childList: true });   // the trucking column is added by its own add-on
  if (toolsBtn) {
    // tap the three lines to open the list, again to close it (a tool that's on stays on; the X in the list ends it)
    toolsBtn.addEventListener('click', e => {
      if (!body.classList.contains('cs-open')) return;   // clean-screen.js opens it
      e.stopImmediatePropagation(); if (app.cleanScreen) app.cleanScreen.setOpen(false);
    }, true);
  }
  // picking a tool puts the list away so the map is clear to use it (More and Color open their own menus over it)
  panel.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button'); if (!b || !tb.contains(b)) return;
    if (b.id === 'moreBtn' || b.id === 'colorBtn') return;
    setTimeout(() => { const m = $('menu'), p = $('palette'); if ((m && !m.hidden) || (p && !p.hidden)) return; if (app.cleanScreen) app.cleanScreen.setOpen(false); }, 0);
  });

  // ---------- Transportation Mode list ----------
  const modeList = document.createElement('div');
  modeList.id = 'mtModeList'; modeList.hidden = true; modeList.setAttribute('role', 'radiogroup'); modeList.setAttribute('aria-label', 'Transportation mode');
  body.appendChild(modeList);
  L.DomEvent.disableClickPropagation(modeList); L.DomEvent.disableScrollPropagation(modeList);
  const modeBtns = () => [...document.querySelectorAll('#dirbar [data-mode]')];
  const curMode = () => { const b = modeBtns().find(x => x.getAttribute('aria-checked') === 'true'); return (b && b.dataset.mode) || store.get('myMapMode') || 'car'; };
  const offered = () => {
    const bs = modeBtns().filter(b => !b.hidden && MODE_ICON[b.dataset.mode]);
    const ms = bs.length ? bs.map(b => b.dataset.mode) : (app.curMap === 'trk' ? ['car', 'truck'] : ['bike', 'car', 'transit', 'foot']);
    return ms.sort((a, b) => MODE_NAME[a].localeCompare(MODE_NAME[b]));
  };
  function paintMode() {
    const m = curMode(), k = m + '|' + (app.curMap || '');
    if (modeBtn.dataset.k !== k) { modeBtn.dataset.k = k; modeBtn.innerHTML = modeIcon(m, 42); }
    const t = `Transportation mode: ${MODE_NAME[m] || 'Car'}. Tap to change.`;
    if (modeBtn.getAttribute('aria-label') !== t) { modeBtn.setAttribute('aria-label', t); modeBtn.title = t; }
    if (!modeList.hidden) fillModes();
  }
  function fillModes() {
    const m = curMode();
    // Build I-1 (MJ, Dec 24): a settings button beside each mode opens that mode's own settings page (mode-settings.js)
    // MJ (Dec 24): slider icons, same size, in each transportation mode's own colour (they were sun-like gears)
    const gear = x => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="${(MODE_ICON[x] || MODE_ICON.car)[0]}" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2.3" fill="${(MODE_ICON[x] || MODE_ICON.car)[0]}"/><circle cx="15" cy="12" r="2.3" fill="${(MODE_ICON[x] || MODE_ICON.car)[0]}"/><circle cx="7" cy="18" r="2.3" fill="${(MODE_ICON[x] || MODE_ICON.car)[0]}"/></svg>`;
    modeList.innerHTML = CONTOUR + offered().map(x => `<div class="mt-mrow"><button type="button" role="radio" data-m="${x}" aria-checked="${x === m}">${modeIcon(x, 54)}<span>${MODE_NAME[x]}</span></button>${window.MT_MODESET ? `<button type="button" class="mt-mset" data-set="${x}" aria-label="${MODE_NAME[x]} Settings" title="${MODE_NAME[x]} Settings">${gear(x)}</button>` : ''}</div>`).join('');
  }
  function showModes(on) {
    if (on) { fillModes(); modeList.hidden = false; modeBtn.setAttribute('aria-expanded', 'true'); const s = modeList.querySelector('[aria-checked="true"]') || modeList.querySelector('button'); if (s) s.focus({ preventScroll: true }); }
    else { if (modeList.hidden) return; modeList.hidden = true; modeBtn.setAttribute('aria-expanded', 'false'); }
  }
  modeBtn.addEventListener('click', e => { e.stopPropagation(); showModes(modeList.hidden); });
  modeList.addEventListener('click', e => {
    const g = e.target.closest('button[data-set]'); if (g) { showModes(false); if (window.MT_MODESET) window.MT_MODESET.open(g.dataset.set); return; }
    const b = e.target.closest('button[data-m]'); if (!b) return;
    const m = b.dataset.m, src = modeBtns().find(x => x.dataset.mode === m);
    if (src) src.click();
    else { store.set('myMapMode', m); document.dispatchEvent(new CustomEvent('mapthis316:mode', { detail: m })); }
    showModes(false); paintMode();
    toast(`${MODE_NAME[m]} mode`, 1500);
  });
  document.addEventListener('pointerdown', e => { if (!modeList.hidden && !modeList.contains(e.target) && !modeBtn.contains(e.target)) showModes(false); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') showModes(false); });
  map.on('click', () => showModes(false));
  document.addEventListener('mapthis316:mode', () => setTimeout(paintMode, 0));
  document.addEventListener('mapthis316:map', () => setTimeout(() => { paintMode(); onMap(); place(); }, 0));
  { const mo = new MutationObserver(() => paintMode()); modeBtns().forEach(b => mo.observe(b, { attributes: true, attributeFilter: ['aria-checked', 'hidden'] })); }
  paintMode();

  // ---------- Directions arrow ----------
  // With a place's card open: its directions. Otherwise: pick where you're going in the search, and its directions open.
  let wantDir = 0;
  const endWant = () => { wantDir = 0; if (q) q.placeholder = 'Search'; };
  dirGo.addEventListener('click', e => {
    e.stopPropagation();
    const d = document.querySelector('.leaflet-popup .pop [data-a="dir"]');
    if (d) { endWant(); d.click(); return; }
    if (!q) return;
    wantDir = Date.now(); q.placeholder = 'Where to?'; q.focus(); q.dispatchEvent(new Event('input'));
    toast('Where to? Pick a place and its directions open.', 2800);
  });
  map.on('popupopen', ev => {
    if (!wantDir) return;
    if (Date.now() - wantDir > 120000) { endWant(); return; }
    setTimeout(() => { const el = ev.popup.getElement && ev.popup.getElement(), d = el && el.querySelector('.pop [data-a="dir"]'); if (d) { endWant(); d.click(); } }, 60);
  });
  if (qClose) qClose.addEventListener('click', endWant);

  // ---------- Layers, Compass and 3D in one pill ----------
  function makePill() {
    const lay = document.querySelector('.leaflet-bar.layers'), view = document.querySelector('.leaflet-bar.mt-view');
    if (!lay || !view || lay.parentNode.classList.contains('mt-pill')) return;
    const pill = document.createElement('div'); pill.className = 'mt-pill leaflet-control';
    lay.parentNode.insertBefore(pill, lay);
    pill.append(lay, view);
    const lb = lay.querySelector(':scope > button'); if (lb) lb.innerHTML = ICO.layers;
    view.style.marginTop = '';
  }
  makePill();

  // ---------- where things sit ----------
  // Recenter sits above the search bar; while a route is running, above the driving bar, clear of the speed box.
  const vis = e => !!(e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
  let raf = 0;
  function place() { if (!raf) raf = requestAnimationFrame(doPlace); }
  function doPlace() {
    raf = 0;
    if (app.zoomButtons && app.zoomButtons.paint) app.zoomButtons.paint();   // the + and - pill sits above the speed box, which moved up
    if (!locate) return;
    // while a route is running it shows only once you've moved off the drive view (as the old round arrow did)
    const nv = app.nav, fm = app.followMe;
    const off = !!(nv && nv.on && nv.state && !(nv.state.over || !nv.state.autoZ || (fm && fm.on && !fm.following)));
    if (locate.classList.contains('mt-rc-off') !== off) locate.classList.toggle('mt-rc-off', off);
    let want = '';
    if (!vis(row)) {
      // while navigating: above the driving bar; with directions open: above the directions sheet
      let low = innerHeight;
      ['navBot', 'dirbar'].forEach(id => { const e = $(id); if (vis(e)) { const r = e.getBoundingClientRect(); if (r.bottom > innerHeight - 40 && r.right > innerWidth - 72) low = Math.min(low, r.top); } });   // Build 132: held sideways those sheets sit in the left column, so Recenter stays put
      if (low < innerHeight) want = Math.round(innerHeight - low + 10) + 'px';
      const roomy = low > 220;   // a sheet pulled right up leaves no room: Recenter waits
      if (locate.classList.contains('mt-rc-full') === roomy) locate.classList.toggle('mt-rc-full', !roomy);
    } else if (locate.classList.contains('mt-rc-full')) locate.classList.remove('mt-rc-full');
    if (locate.style.bottom !== want) locate.style.bottom = want;
    // keep clear of the speed box and the speed limit sign if they sit in the way (directions and driving move them):
    // Recenter goes above whichever it would cover (Build 143, MJ Dec 25: it sat on top of the limit sign)
    if (vis(locate)) {
      const ins = ['spWrap', 'navLim'].map($).filter(vis);
      for (let k = 0; k < 3 && ins.length; k++) {
        const a = locate.getBoundingClientRect();
        const b = ins.map(e => e.getBoundingClientRect()).find(b => a.left < b.right + 2 && b.left < a.right + 2 && a.top < b.bottom + 4 && b.top < a.bottom + 4);
        if (!b) break;
        locate.style.bottom = Math.round(innerHeight - b.top + 8) + 'px';
      }
    }
    // Jan 2 (MJ, held sideways: SOS hid behind Recenter): sideways the speed box sits near the top, so "above it" pushed
    // Recenter up onto SOS. Sideways it takes the lowest free spot down the right edge instead, under the speed box, and
    // if that edge is full, the lowest free spot just left of the speed box; never on SOS or any other button
    const ls = app.landscape && app.landscape.on && app.landscape.on();
    if (locate.style.right) locate.style.right = '';   // start from the right edge each time, so it moves back once there's room
    if (ls && vis(locate)) {
      const obs = ['sosChip', 'spWrap', 'navLim', 'zoomPill', 'csPeek', 'navRoad', 'navTop', 'navBot', 'dirbar', 'pillTab'].map($).filter(vis).map(e => e.getBoundingClientRect())
        .concat([...document.querySelectorAll('.leaflet-control-scale, .mt-pill.mt-top')].filter(vis).map(e => e.getBoundingClientRect()));
      const sz = locate.offsetWidth || 48, gap = 6, rTop = 8, W = innerWidth, H = innerHeight;
      const vb = window.visualViewport ? Math.min(H, window.visualViewport.height + window.visualViewport.offsetTop) : H;
      const clear = (x, y) => y >= rTop && y + sz <= vb - 6 && !obs.some(b => x < b.right + gap && b.left < x + sz + gap && y < b.bottom + gap && b.top < y + sz + gap);
      const cur = locate.getBoundingClientRect();
      if (!clear(cur.left, cur.top)) {
        const sp = $('spWrap'), spr = vis(sp) ? sp.getBoundingClientRect() : null;
        const cols = [cur.left]; if (spr) cols.push(Math.min(cur.left, spr.left) - sz - 10);
        let spot = null;
        for (const x of cols) { for (let y = Math.floor(vb - 6 - sz); y >= rTop && !spot; y -= 4) if (clear(x, y)) spot = [x, y]; if (spot) break; }
        if (spot) { locate.style.bottom = Math.round(H - spot[1] - sz) + 'px'; locate.style.right = spot[0] === cur.left ? '' : Math.round(W - spot[0] - sz) + 'px'; }
      }
    }
  }
  function onMap() { body.classList.toggle('mt-onat', (app.curMap || 'main') === 'at'); }
  onMap();
  new MutationObserver(() => { place(); if (!vis(row)) showModes(false); }).observe(body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', place);
  map.on('moveend zoomend dragend', () => { if (body.classList.contains('navigating')) place(); });
  document.addEventListener('mapthis316:follow', place);
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(place); ['spWrap', 'navBot', 'dirbar', 'navLim'].forEach(id => { const e = $(id); if (e) ro.observe(e); }); }
  place();

  // ---------- look ----------
  const css = document.createElement('style');
  css.textContent = `
  /* bottom bar */
  #mtBar.top { top:auto; bottom:${ROW1}; left:12px; right:12px; width:auto; display:flex; flex-direction:column-reverse; z-index:1001; }
  body:has(#results:not([hidden])) #mtBar { z-index:1200; }
  #mtBar .mt-row { display:flex; align-items:center; gap:8px; pointer-events:none; }
  #mtBar .mt-row > * { pointer-events:auto; }
  #mtMode, #mtDirGo, #csTools.mt-cs, #locate.mt-rc { width:48px; height:48px; flex:none; border-radius:50%; border:0; padding:0; display:grid; place-items:center;
    background:var(--bg, #fff); box-shadow:0 1px 5px rgba(0,0,0,.28); outline:2px solid #1a73e8; outline-offset:-2px; }
  #mtMode svg { display:block; }
  #mtBar #searchForm { flex:1; min-width:0; height:48px; padding:0 2px 0 12px; gap:2px; box-shadow:0 1px 5px rgba(0,0,0,.28); outline:2px solid #1a73e8; outline-offset:-2px; border-radius:24px; }
  #mtBar #q { height:44px; min-width:0; }
  #mtBar #qHist { width:40px; height:40px; }
  #mtBar #qClose { width:36px; height:36px; }
  #mtBar #results { margin:0 0 8px; max-height:min(55vh, 440px, calc(var(--vbot, 100vh) - 190px - ${SAT})); }
  body.directions #mtBar, body.navigating #mtBar { display:none !important; }
  /* the three-line button and Recenter, above the bar */
  #csTools.mt-cs { position:absolute; z-index:1001; left:12px; bottom:${ROW2}; gap:0; color:#000; }   /* MJ (Dec 24): black lines (were purple); white face at night (night-red.js) */
  html body #csTools.mt-cs { display:grid !important; }
  html body.directions #csTools.mt-cs, html body.navigating #csTools.mt-cs, html body.cs-drive:not(.cs-peek) #csTools.mt-cs { display:none !important; }
  body.cs-open #csTools.mt-cs { background:#ede7fb; }
  body.cs-busy:not(.cs-open) #csTools.mt-cs::after { content:""; position:absolute; top:7px; right:7px; width:10px; height:10px; border-radius:50%; background:#1a73e8; border:2px solid #fff; }
  #locate.mt-rc { position:absolute; z-index:1001; right:12px; bottom:${ROW2}; color:#000; }
  #locate.mt-rc.fm-on, #locate.mt-rc.fm-follow { background:var(--bg, #fff); color:#000; }
  #locate.mt-rc.fm-follow .rc-dot { fill:#1a73e8; stroke:#1a73e8; }
  body.navigating #locate.mt-rc.mt-rc-off, #locate.mt-rc.mt-rc-full { display:none; }
  body.card-open #locate.mt-rc, body.card-open #csTools.mt-cs, body.card-open .mt-pill { visibility:hidden !important; }
  /* the speed box: 10% smaller twice, above Recenter */
  #spWrap { transform:scale(.81); transform-origin:100% 100%; }
  body:not(.directions):not(.navigating) #spWrap { right:12px; bottom:${ROW3}; }
  /* Driving Hours sits above the speed box (it used to sit just above the old low speed box) */
  #hosbar { bottom:calc(214px + ${SAB}); }
  /* the + and - pill (Settings > Zoom Buttons) matches; Recenter is its own button now */
  #zoomPill { right:12px; border-radius:24px; }
  #zoomPill button { width:44px; height:48px; }
  #zoomPill #zpRe { display:none !important; }
  /* live coordinates: in the row between the Tools button and Recenter, on the Land Nav & Trails Map */
  #liveLL { bottom:${ROW2} !important; max-width:calc(100% - 136px) !important; min-height:48px; }
  body:not(.mt-onat) #liveLL { display:none !important; }
  body.directions #liveLL, body.navigating #liveLL { display:none !important; }
  /* the A to Z tools list */
  #mtTools { position:absolute; z-index:1002; left:12px; bottom:${ROW3}; width:min(236px, calc(100% - 24px)); display:none; flex-direction:column;
    max-height:calc(var(--vbot, 100vh) - 128px - 80px - ${SAT} - ${SAB}); overflow:hidden;
    background:var(--bg, #fff); color:var(--ink, #202124); border-radius:18px; box-shadow:0 2px 10px rgba(0,0,0,.3); outline:2px solid #1a73e8 !important; outline-offset:-2px; }
  body.cs-open #mtTools { display:flex; }
  body.directions #mtTools, body.navigating #mtTools { display:none !important; }
  body:has(#menu:not([hidden])) #mtTools, body:has(#palette:not([hidden])) #mtTools { visibility:hidden; }
  #mtTools .mt-th { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 6px 6px 16px; border-bottom:1px solid var(--line, #dadce0); flex:none; }
  #mtTools .mt-th b { font:600 17px/1.2 'MTFun', system-ui, sans-serif; }
  #mtTools .mt-th #csClose { position:static !important; width:44px !important; height:44px !important; margin:0 !important; box-shadow:none; background:transparent !important; color:var(--ink, #3c4043) !important; display:grid !important; }
  #mtTools .mt-tb { display:flex; flex-direction:column; gap:2px; padding:6px; overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; }
  #mtTools .dock, html body #mtTools #trkTools:not([hidden]) { display:contents !important; }
  #mtTools #trkTools[hidden] { display:none !important; }
  #mtTools .dock > .sep, #mtTools #trkTools > .tt-h { display:none !important; }
  #mtTools .dock > button, #mtTools #trkTools > button { width:100% !important; height:auto !important; min-height:48px !important; flex-direction:row !important; justify-content:flex-start !important;
    align-items:center !important; gap:14px !important; padding:6px 12px !important; border-radius:12px !important; text-align:left !important; letter-spacing:0 !important;
    font:600 15px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif !important; text-shadow:none !important; color:var(--ink, #202124); }
  #mtTools .dock > button svg, #mtTools #trkTools > button svg { width:22px !important; height:22px !important; flex:none; transform:none; }
  #mtTools .dock > button[hidden], #mtTools #trkTools > button[hidden] { display:none !important; }
  #mtTools .dock > #tDelete, #mtTools .dock > #tClearPins { color:#c5221f; }
  body.dark #mtTools .dock > #tDelete, body.dark #mtTools .dock > #tClearPins { color:#f28b82; }
  #mtTools .dock > button[aria-pressed="true"], #mtTools #trkTools > button[aria-pressed="true"] { background:rgba(26,115,232,.14); }
  #mtTools #colorBtn .chip { width:20px; height:20px; flex:none; }
  /* drawing tools' menus open where the list was */
  #menu, #palette { left:12px !important; top:auto !important; bottom:${ROW3}; max-height:calc(var(--vbot, 100vh) - 128px - 80px - ${SAT}) !important; }
  /* mode list: navy with faint contour lines */
  #mtModeList { position:absolute; z-index:1210; left:12px; bottom:${ROW2}; width:min(280px, calc(100% - 24px)); padding:8px; box-sizing:border-box; overflow:hidden;
    background:#14233f; color:#fff; border-radius:22px; outline:2px solid #1a73e8; outline-offset:-2px; box-shadow:0 4px 14px rgba(0,0,0,.4); display:flex; flex-direction:column; gap:2px; }
  #mtModeList[hidden] { display:none; }
  #mtModeList .mt-contour { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
  #mtModeList button { position:relative; display:grid; grid-template-columns:56px auto; justify-content:start; align-items:center; column-gap:14px; height:66px; padding:0 10px;
    border:2px solid transparent; border-radius:18px; background:none; color:#fff; font:600 17px/1 system-ui, sans-serif; text-align:left; }
  #mtModeList button svg { width:54px; height:54px; display:block; }
  #mtModeList button[aria-checked="true"] { border-color:#8ab4f8; background:rgba(138,180,248,.16); }
  #mtModeList .mt-mrow { position:relative; display:flex; align-items:center; gap:4px; } #mtModeList .mt-mrow > [data-m] { flex:1; min-width:0; }
  #mtModeList .mt-mset svg { width:22px !important; height:22px !important; }
  #mtModeList .mt-mset { flex:none; width:44px; height:44px; padding:0; display:grid; place-items:center; border:2px solid rgba(138,180,248,.55); border-radius:22px; background:rgba(255,255,255,.06); color:#fff; }
  /* Layers, Compass and 3D: one tall pill */
  .leaflet-top.leaflet-right { top:calc(12px + ${SAT}) !important; }
  .leaflet-top.leaflet-right .mt-pill.leaflet-control { margin:0 12px 0 0; }
  .mt-pill { clear:both; float:right; display:flex; flex-direction:column; width:48px; background:var(--bg, #fff); border-radius:24px;
    box-shadow:0 1px 5px rgba(0,0,0,.28); outline:2px solid #1a73e8; outline-offset:-2px; }
  .mt-pill > .leaflet-bar.leaflet-bar { margin:0 !important; border:0 !important; box-shadow:none !important; background:transparent !important; outline:0 !important; border-radius:0 !important; float:none !important; clear:none !important; }
  .mt-pill > .leaflet-bar.mt-view { border-top:2px solid #1a73e8 !important; }
  body.cs-drive:not(.cs-peek) .mt-pill > .leaflet-bar.mt-view { border-top:0 !important; }
  .mt-pill .layers > button, .mt-pill .mt-view button { width:48px !important; height:48px !important; background:transparent !important; border-radius:0 !important; color:#000; }
  .mt-pill .layers > button svg { width:25px !important; height:25px !important; }
  .mt-pill .mt-view button + button { border-top:2px solid #1a73e8 !important; color:#0d9488 !important; font:700 17px/1 system-ui, sans-serif !important; }
  .mt-pill .mt-view #mtCompass svg { width:32px; height:32px; }
  .mt-pill .layers .lmenu { right:54px; }
  /* self-check fix: the open Layers menu ends above the bottom bar, and the zoom buttons and scale step aside while it's open */
  body:has(.layers .lmenu:not([hidden])) #zoomPill, body:has(.layers .lmenu:not([hidden])) .leaflet-control-scale, body:has(.layers .lmenu:not([hidden])) .leaflet-control-attribution { visibility:hidden; }
  body.dark .mt-pill .layers > button svg { stroke:#e8eaed; }
  /* the top: map name and chips stay clear of the pill */
  .top:not(.mt-sbar) { width:min(400px, calc(100% - 90px)); }
  #mapPill { max-width:calc(100vw - 150px) !important; }
  #note { max-width:min(400px, calc(100% - 84px)) !important; color:#3d3200; }
  body.dark #note { background:#3b3418; border-color:#8a7428; color:#fdeeb3; }   /* the note was light text on pale yellow at night */
  /* night */
  body.dark #mtMode, body.dark #mtDirGo, body.dark #csTools.mt-cs, body.dark #locate.mt-rc, body.dark .mt-pill { background:#202124; outline-color:#8ab4f8; }
  body.dark #locate.mt-rc svg { stroke:#e8eaed; }
  body.dark #locate.mt-rc.fm-follow .rc-dot { fill:#8ab4f8; stroke:#8ab4f8; }
  body.dark #mtBar #searchForm { outline-color:#8ab4f8; }
  body.dark .mt-pill > .leaflet-bar.mt-view, body.dark .mt-pill .mt-view button + button { border-top-color:#8ab4f8 !important; }
  body.dark .mt-pill .mt-view button + button { color:#2dd4bf !important; }
  body.dark.cs-open #csTools.mt-cs { background:#2d2547; }
  body.dark #mtTools { outline-color:#8ab4f8 !important; }
  `;
  document.head.appendChild(css);
  if (toolsBtn) toolsBtn.classList.add('mt-cs');

  app.screenBar = { modeIcon, showModes, place, sortTools, get wantDir() { return !!wantDir; } };
})();
