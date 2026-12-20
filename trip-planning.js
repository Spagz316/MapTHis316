// MapTHis316 add-on: a "Trip planning" section in the layers menu, on My Map and the New England Trucking Map.
// It gathers the trip tools in one place, so nothing new sits on the map itself:
// - Route to a place: closes the menu and puts you in the search box; pick the place, then tap Directions.
// - Trip Log: your logged trips and monthly and yearly totals.
// - Geofence places: its switch moves here from Places (places.js makes it).
// - Fuel economy (MPG): its switch moves here from Driving (fuel.js makes it; menu-groups.js files it here).
// - Fuel range: the range ring, same as the button on the map.
// - Trucking map only, per MJ's rule: Stop cards and Last good exit.
// Each entry does exactly what the matching on-map button does and shows the same label and on/off state.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !menu) return;
  const curMapNow = () => app.curMap || 'main';
  const tripMap = () => { const m = curMapNow(); return m === 'main' || m === 'trk'; };

  // MJ (Dec 19): standard title case on every label, also ones copied from the on-map buttons
  const MINOR = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'of', 'in', 'on', 'at', 'to', 'by', 'with', 'from', 'as']);
  const tcase = t => { const w = t.split(' '); return w.map((x, i) => (i > 0 && /\d/.test(w[i - 1])) ? x : (i > 0 && i < w.length - 1 && MINOR.has(x.toLowerCase())) ? x.toLowerCase() : x.replace(/^[a-z]/, c => c.toUpperCase())).join(' '); };   // a unit after a number (50 mi) stays as it is
  function mk(id, icon, label, onClick) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id;
    b.innerHTML = `<span class="aa" aria-hidden="true">${icon}</span><span class="tp-l"></span>`;
    b.querySelector('.tp-l').textContent = label;
    b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
    const legend = menu.querySelector('#legend');
    legend ? menu.insertBefore(b, legend) : menu.appendChild(b);
    return b;
  }
  function closeMenu() {
    menu.hidden = true;
    const t = menu.closest('.layers') && menu.closest('.layers').firstElementChild;
    if (t && t !== menu) t.setAttribute('aria-expanded', 'false');
  }

  const route = mk('tpRouteBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="6" cy="18" r="2.4" fill="#1a73e8"/><path d="M6 15.5V12a3 3 0 0 1 3-3h6a3 3 0 0 0 3-3V5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="2.4 2.4"/><path d="M18 2.5c-1.9 0-3.2 1.4-3.2 3.1 0 2.3 3.2 5.4 3.2 5.4s3.2-3.1 3.2-5.4c0-1.7-1.3-3.1-3.2-3.1Z" fill="#d93025"/></svg>', 'Route to a Place', () => {
    const bar = document.getElementById('dirbar');
    if (bar && !bar.hidden) { closeMenu(); app.toast && app.toast('Your route is open at the bottom of the screen.', 2500); return; }
    closeMenu();
    const q = document.getElementById('q');
    if (q) { q.focus(); q.select && q.select(); }
    app.toast && app.toast('Search for where you\u2019re going, then tap Directions on it.', 3500);
  });
  const trips = mk('tpTripBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#1565c0" stroke-width="1.8"/></svg>', 'Trip Log', () => app.tripLog && app.tripLog.listTrips());
  const fuel = mk('tpFuelBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="none" stroke="#00c853" stroke-width="2.6"/><path d="M9 16V8h4v8M9 11h4M13 9l2 1.5V15" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', 'Fuel Range', () => app.trucking && app.trucking.fuelDialog());
  const stops = mk('tpStopsBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 10 12 4l9 6v10H3Z" fill="#6d4c41"/><path d="M7 20v-6h10v6M7 17h10" stroke="#fff" stroke-width="1.6" fill="none"/></svg>', 'Stop Cards', () => app.stopCards && app.stopCards.listBox());
  const exit = mk('tpExitBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="3" y="5" width="18" height="12" rx="2" fill="#1b5e20"/><path d="M8 14V8h4M8 11h3M14 8l3 3-3 3" fill="none" stroke="#fff" stroke-width="1.7"/><path d="M12 17v4" stroke="currentColor" stroke-width="2"/></svg>', 'Last Good Exit', () => app.trucking && app.trucking.exitSettings());

  // MJ (Dec 19): Truck Driving Hours lives here with the Trip Log (moved from More > Trucking), trucking map only
  const hos = document.getElementById('hosBtn');
  if (hos) {
    const sm = hos.querySelector('small'); if (sm) sm.remove();
    const legend0 = menu.querySelector('#legend'); legend0 ? menu.insertBefore(hos, legend0) : menu.appendChild(hos);
  }
  // MJ (Dec 19): Truck Stops and Parking Ahead: the truck stops, service plazas and rest areas along your route, in
  // order, or the nearest ones when there's no route. From the trucking map's own places, nothing new downloaded.
  const ahead = mk('tpAheadBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 20h18" stroke="currentColor" stroke-width="1.8"/><path d="M5 20V9l4-3 4 3v11" fill="#e65100"/><path d="M15 20v-7h5v7" fill="#2e7d32"/><path d="M17 5l3 3-3 3" fill="none" stroke="#1a73e8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>', 'Truck Stops and Parking Ahead', () => { closeMenu(); showAhead(); });
  const KINDS_AHEAD = new Set(['stop', 'plaza', 'rest']);
  function showAhead() {
    const pois = (window.tkm && window.tkm.pois || []).filter(p => KINDS_AHEAD.has(p.kind));
    if (!pois.length) { app.toast && app.toast('Truck stops are still loading. Try again in a moment.', 3000); return; }
    const lc = app.liveCoords && app.liveCoords.state, here = lc && lc.fix && Date.now() - lc.fixAt < 120000 ? lc.fix : app.map.getCenter();
    const k = Math.cos(here.lat * Math.PI / 180), dist = (a, b, c, d) => Math.hypot((a - c) * 111320, (b - d) * 111320 * k);   // metres, close enough here
    const r = app.dir && app.dir.routes && app.dir.routes[app.dir.pick];
    const MI = 1609.344, U = window.MT_UNITS, uName = (U && U.du) || 'mi', unit = uName === 'km' ? 1000 : MI;
    let rows = [], title;
    if (r && r.coords && r.coords.length > 1) {
      const c = r.coords, cum = [0];
      for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1][0], c[i - 1][1], c[i][0], c[i][1]));
      let iHere = 0, best = Infinity;
      c.forEach((p, i) => { const d = dist(p[0], p[1], here.lat, here.lng); if (d < best) { best = d; iHere = i; } });
      const step = Math.max(1, Math.floor(c.length / 4000));   // long routes: check every few points, plenty for a mile-wide band
      pois.forEach(p => {
        let bi = -1, bd = 1600;   // within about a mile of the route
        for (let i = iHere; i < c.length; i += step) { const d = dist(c[i][0], c[i][1], p.lat, p.lng); if (d < bd) { bd = d; bi = i; } }
        if (bi >= 0) rows.push({ p, along: cum[bi] - cum[iHere] });
      });
      rows.sort((a, b) => a.along - b.along); title = 'Along Your Route';
    } else {
      rows = pois.map(p => ({ p, along: dist(p.lat, p.lng, here.lat, here.lng) })).filter(x => x.along < 120000).sort((a, b) => a.along - b.along);
      title = 'Nearest to You';
    }
    rows = rows.slice(0, 15);
    const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
    const K = window.TRK_KINDS || {};
    const list = rows.length ? `<div class="mapchoice">${rows.map((x, i) => `<button value="p${i}"><b>${esc(x.p.name)}</b><small>${esc((K[x.p.kind] || {}).label || '')} \u00b7 ${(x.along / unit).toFixed(x.along / unit < 10 ? 1 : 0)} ${uName}${r ? ' ahead' : ' away'}${x.p.info ? ' \u00b7 ' + esc(x.p.info) : ''}</small></button>`).join('')}</div>`
      : `<p>${r ? 'No truck stops, service plazas or rest areas within about a mile of the rest of this route.' : 'No truck stops, service plazas or rest areas within about 75 miles.'}</p>`;
    app.openDialog(`<h2>Truck Stops and Parking Ahead</h2><p class="hint">${title}. Tap one to see it on the map.</p>${list}<div class="row"><button value="close">Close</button></div>`).then(v => {
      const m = /^p(\d+)$/.exec(v || ''); if (!m) return;
      const p = rows[+m[1]].p; app.map.setView([p.lat, p.lng], 15);
    });
  }
  // MJ (Dec 19): on the trucking map, a ghost of MJ's own truck photo behind Trip Planning, whole truck shown (MJ: "I want to see the whole truck"), faded far back under the
  // navy panel so every label stays easy to read. The same small picture as the trucking banner (12 KB, already cached).
  const ghost = document.createElement('style');
  ghost.textContent = `
  body.onmap-trk .layers .lgrp[data-g="trip"] .lg-b { position:relative; isolation:isolate; border-radius:10px; overflow:hidden; }
  body.onmap-trk .layers .lgrp[data-g="trip"] .lg-b::before { content:""; position:absolute; inset:0; z-index:-1; pointer-events:none;
    background:url("img/truck-trk.webp") center/contain no-repeat; opacity:.2; }
  body.dark.onmap-trk .layers .lgrp[data-g="trip"] .lg-b::before { opacity:.24; filter:brightness(.9); }
  body.hivis.onmap-trk .layers .lgrp[data-g="trip"] .lg-b::before { opacity:.11; }`;
  document.head.appendChild(ghost);
  // keep each entry's label, on/off state and visibility the same as the button it stands for
  const twins = [[fuel, 'ttFuel'], [stops, 'ttStops'], [exit, 'ttExit']];
  const setH = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  function sync() {
    const ok = tripMap();
    setH(route, !ok); setH(trips, !ok || !app.tripLog); setH(ahead, curMapNow() !== 'trk');
    document.body.classList.toggle('onmap-trk', curMapNow() === 'trk');
    twins.forEach(([b, srcId]) => {
      const src = document.getElementById(srcId), panel = document.getElementById('trkTools');
      const show = srcId === 'ttFuel' ? curMapNow() !== 'at' && !!src : ok && !!src && !src.hidden && !(panel && panel.hidden);   // Fuel Range: every map but the Land Nav & Trails Map
      setH(b, !show);
      if (!src) return;
      const t = tcase((src.querySelector('span') || src).textContent.trim()), l = b.querySelector('.tp-l');
      if (l.textContent !== t) l.textContent = t;
      const p = src.getAttribute('aria-pressed') || 'false';
      if (b.getAttribute('aria-pressed') !== p) b.setAttribute('aria-pressed', p);
    });
  }
  sync();
  // follows the map switch and the menu opening; a slow safety net otherwise (was every second)
  document.addEventListener('mapthis316:map', () => setTimeout(sync, 0));
  setInterval(() => { if (!document.hidden && !menu.hidden) sync(); }, 1000);   // only while the Layers menu is open
  const lb = menu.closest('.layers') && menu.closest('.layers').firstElementChild;
  if (lb) lb.addEventListener('click', () => setTimeout(sync, 0));
  app.tripPlanning = { sync };
})();
