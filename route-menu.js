// MapTHis316 add-on: the Route menu (MJ, Dec 19). One small foldable menu for the route you're on, opened from the
// Route button in the directions panel or in the turn-by-turn bar. Its items run A to Z:
//   Offline Maps       - the Offline maps window, so the map you look over stays on the phone
//   Road Restrictions  - the truck check along this route (trucking map only)
//   Route Description  - one line: the main roads, distance, time, and tolls or ferries
//   Route Overview     - the whole rest of the trip on the map; Resume goes back to following you
//   Route Weather      - the weather along the way (and where you are, while you drive)
//   Share As GPX       - the route as a GPX file, for a GPS unit or another app
//   Share Route        - a link that opens these directions in MapTHis316
// Nothing here goes to Google. The menu has the blue trim like every menu (MJ's rule).
(() => {
  const app = window.mapthis316, U = window.MT_UNITS;
  if (!app || !app.map || !window.L) return;
  const toast = app.toast || (() => { }), esc = app.esc || (s => String(s)), body = document.body;
  const $ = id => document.getElementById(id);
  const route = () => { const d = app.dir; return d && d.routes && d.routes[d.pick] || null; };
  const fmtMin = app.fmtMin || (s => `${Math.round(s / 60)} min`), fmtMi = app.fmtMi || (m => `${(m / 1609.344).toFixed(1)} mi`);

  // ---------- Route Description ----------
  // "I 93 North" style names from OSRM's ref and name, or Valhalla's street names
  const tidy = n => String(n || '').split(';')[0].trim();
  function mainRoads(r) {
    const tally = new Map(), first = new Map();
    (r.steps || []).forEach((st, i) => {
      const n = tidy(st.ref) || tidy(st.name) || tidy((st.roads || [])[0]);
      if (!n || !(st.distance > 0)) return;
      tally.set(n, (tally.get(n) || 0) + st.distance);
      if (!first.has(n)) first.set(n, i);
    });
    const total = r.dist || 1;
    return [...tally].filter(([, d]) => d / total >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .sort((a, b) => first.get(a[0]) - first.get(b[0])).map(([n]) => n);
  }
  function describe(r) {
    if (!r) return '';
    const roads = mainRoads(r);
    const flags = [r.toll ? 'Tolls' : 'No tolls'];
    if (r.ferry) flags.push('Ferry');
    return `${roads.length ? `Via ${roads.join(' and ')}, ` : ''}${fmtMi(r.dist)}, about ${fmtMin(r.time)}. ${flags.join(', ')}.`;
  }

  // ---------- Share As GPX ----------
  function gpx(r, name) {
    const x = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
    const pts = r.coords.map(([la, lo]) => `<trkpt lat="${la.toFixed(6)}" lon="${lo.toFixed(6)}"/>`).join('');
    const end = r.coords[r.coords.length - 1], start = r.coords[0];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MapTHis316" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(name)}</name><desc>${x(describe(r))}</desc></metadata>`
      + `<wpt lat="${start[0].toFixed(6)}" lon="${start[1].toFixed(6)}"><name>Start</name></wpt><wpt lat="${end[0].toFixed(6)}" lon="${end[1].toFixed(6)}"><name>${x(app.dir.name || 'Destination')}</name></wpt>`
      + `<trk><name>${x(name)}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
  }
  async function shareGpx() {
    const r = route(); if (!r) { toast('No route yet'); return; }
    const name = `Route to ${app.dir.name || 'destination'}`, file = name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ') + '.gpx';
    const blob = new Blob([gpx(r, name)], { type: 'application/gpx+xml' });
    try {
      const f = new File([blob], file, { type: 'application/gpx+xml' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast(`Saved ${file}`, 2500);
  }

  // ---------- the menu ----------
  const menu = document.createElement('div');
  menu.id = 'routeMenu'; menu.className = 'mt-trim'; menu.hidden = true; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Route');
  document.body.appendChild(menu);
  L.DomEvent.disableClickPropagation(menu); L.DomEvent.disableScrollPropagation(menu);
  const open = new Set();   // which foldable items are unfolded
  const nav = () => app.nav && app.nav.on;
  const trk = () => app.curMap === 'trk';
  function items() {
    const list = [
      { id: 'off', label: 'Offline Maps', act: true },
      trk() && { id: 'rr', label: 'Road Restrictions' },
      { id: 'desc', label: 'Route Description' },
      { id: 'over', label: app.nav && app.nav.state && app.nav.state.over ? 'Resume Driving View' : 'Route Overview', act: true },
      { id: 'wx', label: 'Route Weather' },
      { id: 'gpx', label: 'Share As GPX', act: true },
      { id: 'share', label: 'Share Route', act: true },
    ].filter(Boolean);
    return list.sort((a, b) => (a.id === 'over' ? 'Route Overview' : a.label).localeCompare(b.id === 'over' ? 'Route Overview' : b.label));
  }
  function bodyOf(id) {
    const r = route();
    if (id === 'desc') return `<p class="rm-p">${esc(describe(r))}</p>`;
    if (id === 'wx') {
      const here = app.liveWx && app.liveWx.now;
      const hereLine = here && U ? `<p class="rm-p"><b>Where you are:</b> ${esc(U.temp(here.f))}</p>` : '';
      const l = $('wxList');
      const rows = l && l.children.length ? `<ol class="rm-wx">${l.innerHTML}</ol>` : `<p class="rm-p rm-m">Getting the weather along the way\u2026</p>`;
      return hereLine + rows;
    }
    if (id === 'rr') {
      const l = $('rchkList'), m = $('rchkMsg');
      if (l && l.children.length) return `<ol class="rm-rr">${l.innerHTML}</ol>`;
      if (m && !m.hidden && m.textContent) return `<p class="rm-p">${esc(m.textContent)}</p>`;
      return `<p class="rm-p rm-m">Checking this route for low bridges, weight limits and no-truck roads\u2026</p>`;
    }
    return '';
  }
  function paint() {
    if (menu.hidden) return;
    menu.innerHTML = `<div class="rm-h"><b>Route</b><button type="button" class="rm-x" aria-label="Close the Route menu">\u2715</button></div>`
      + items().map(it => it.act
        ? `<button type="button" class="rm-i" data-i="${it.id}">${esc(it.label)}</button>`
        : `<button type="button" class="rm-i rm-f" data-i="${it.id}" aria-expanded="${open.has(it.id)}">${esc(it.label)}<span class="rm-c" aria-hidden="true">\u25be</span></button>${open.has(it.id) ? `<div class="rm-b" data-b="${it.id}">${bodyOf(it.id)}</div>` : ''}`).join('');
  }
  function place() {
    const nb = $('navBot'), db = $('dirbar');
    const anchor = nav() && nb ? nb : db && !db.hidden ? db : null;
    const bottom = anchor ? Math.max(8, Math.round(innerHeight - anchor.getBoundingClientRect().top) + 8) : 80;
    menu.style.bottom = bottom + 'px';
    menu.style.maxHeight = `calc(100vh - ${bottom + 90}px)`;
  }
  function show() {
    if (!route()) { toast('Get directions first'); return; }
    menu.hidden = false;
    if (!nav() && app.dirSheet && app.dirSheet.state !== 'min') app.dirSheet.set('min');
    paint(); place();
  }
  function hide() { menu.hidden = true; }
  function toggleMenu() { menu.hidden ? show() : hide(); }

  // fold an item open, starting what it needs
  function unfold(id) {
    if (open.has(id)) { open.delete(id); paint(); return; }
    open.add(id); paint();
    if (id === 'wx') {
      const b = $('wxBtn'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
      watchFill($('wxList'), 'wx');
    }
    if (id === 'rr') {
      const b = $('rchkBtn'), l = $('rchkList'); if (b && !b.disabled && !(l && l.children.length)) b.click();
      watchFill(l, 'rr'); watchFill($('rchkMsg'), 'rr');
    }
  }
  // refresh an unfolded item when its data arrives
  function watchFill(el, id) {
    if (!el || el.dataset.rmWatch) return; el.dataset.rmWatch = '1';
    new MutationObserver(() => { if (!menu.hidden && open.has(id)) { const b = menu.querySelector(`[data-b="${id}"]`); if (b) b.innerHTML = bodyOf(id); } })
      .observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  }
  function overview() {
    if (nav() && app.nav.overview) { app.nav.state.over ? app.nav.resume() : app.nav.overview(); hide(); return; }
    if (app.dirSheet) app.dirSheet.set('min');
    if (app.dirRefit) app.dirRefit();
    hide();
  }
  menu.addEventListener('click', e => {
    if (e.target.closest('.rm-x')) { hide(); return; }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const id = b.dataset.i;
    if (id === 'off') { hide(); const o = $('offlineBtn'); if (o) o.click(); return; }
    if (id === 'over') { overview(); return; }
    if (id === 'gpx') { shareGpx(); return; }
    if (id === 'share') { hide(); if (app.shareRoute) app.shareRoute(); return; }
    unfold(id);
  });

  // the Route button up in the directions header, beside Save and Share (shows whenever they do)
  const sh = $('dsShare'), dh = document.querySelector('#dirbar .dh');
  if (dh) {
    const rb = document.createElement('button'); rb.type = 'button'; rb.id = 'dirRoute'; rb.className = 'ds-save'; rb.textContent = 'Route';
    rb.setAttribute('aria-label', 'Route menu: overview, description, weather, sharing and more');
    rb.addEventListener('click', e => { e.stopPropagation(); toggleMenu(); });
    if (sh && sh.parentNode === dh) { dh.insertBefore(rb, sh.nextSibling); rb.hidden = sh.hidden; new MutationObserver(() => { rb.hidden = sh.hidden; }).observe(sh, { attributes: true, attributeFilter: ['hidden'] }); }
    else dh.insertBefore(rb, dh.querySelector('#dirClose'));
  }
  // close when directions close; a new route refreshes what's open
  const bar = $('dirbar');
  if (bar) new MutationObserver(() => { if (bar.hidden) { hide(); open.clear(); } }).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => { if (!menu.hidden) { paint(); place(); } }).observe(body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', () => { if (!menu.hidden) place(); });

  const css = document.createElement('style');
  css.textContent = `
  #routeMenu { position:absolute; z-index:1004; right:8px; width:min(330px, calc(100vw - 16px)); overflow:auto; overscroll-behavior:contain;
    background:var(--bg, #fff); color:var(--ink, #202124); border-radius:14px; box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3)); padding:4px 0 6px; }
  #routeMenu[hidden] { display:none; }
  #routeMenu .rm-h { display:flex; align-items:center; justify-content:space-between; padding:6px 8px 4px 14px; font-size:15px; }
  #routeMenu .rm-x { border:0; background:none; color:var(--muted, #5f6368); font-size:16px; width:36px; height:36px; border-radius:18px; }
  #routeMenu .rm-i { display:flex; align-items:center; justify-content:space-between; width:100%; min-height:44px; padding:0 14px; border:0; border-top:1px solid var(--line, #dadce0);
    background:none; color:inherit; font:inherit; font-size:15px; text-align:left; }
  #routeMenu .rm-c { transition:transform .2s; color:var(--muted, #5f6368); }
  #routeMenu .rm-f[aria-expanded="true"] .rm-c { transform:rotate(180deg); }
  #routeMenu .rm-b { padding:0 14px 10px; font-size:14px; }
  #routeMenu .rm-p { margin:4px 0; line-height:1.35; } #routeMenu .rm-m { color:var(--muted, #5f6368); }
  #routeMenu ol { margin:4px 0; padding-left:18px; } #routeMenu ol li { margin:3px 0; }
  #routeMenu ol button { display:none; }
  #routeMenu .rm-wx { list-style:none; padding:0; } #routeMenu .rm-wx li { display:flex; gap:8px; align-items:baseline; padding:4px 0; border-bottom:1px solid var(--line, #f1f3f4); }
  #routeMenu .rm-wx .t { flex:none; min-width:68px; font-weight:600; font-variant-numeric:tabular-nums; } #routeMenu .rm-wx .w { flex:1; } #routeMenu .rm-wx .w small { display:block; color:var(--muted, #5f6368); font-size:12.5px; }
  @media (max-width: 430px) { #dirbar .dh .ds-save, #dirbar .dh .ds-go { padding:4px 9px; } #dirbar .dh { gap:6px; } }
  body.dark #routeMenu { background:var(--bg, #202124); color:#e8eaed; }`;
  document.head.appendChild(css);
  app.routeMenu = { show, hide, toggle: toggleMenu, describe, gpx, get open() { return !menu.hidden; } };
})();
