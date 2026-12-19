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

  const route = mk('tpRouteBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="6" cy="18" r="2.4" fill="#1a73e8"/><path d="M6 15.5V12a3 3 0 0 1 3-3h6a3 3 0 0 0 3-3V5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="2.4 2.4"/><path d="M18 2.5c-1.9 0-3.2 1.4-3.2 3.1 0 2.3 3.2 5.4 3.2 5.4s3.2-3.1 3.2-5.4c0-1.7-1.3-3.1-3.2-3.1Z" fill="#d93025"/></svg>', 'Route to a place', () => {
    const bar = document.getElementById('dirbar');
    if (bar && !bar.hidden) { closeMenu(); app.toast && app.toast('Your route is open at the bottom of the screen.', 2500); return; }
    closeMenu();
    const q = document.getElementById('q');
    if (q) { q.focus(); q.select && q.select(); }
    app.toast && app.toast('Search for where you\u2019re going, then tap Directions on it.', 3500);
  });
  const trips = mk('tpTripBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#1565c0" stroke-width="1.8"/></svg>', 'Trip Log', () => app.tripLog && app.tripLog.listTrips());
  const fuel = mk('tpFuelBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="none" stroke="#00c853" stroke-width="2.6"/><path d="M9 16V8h4v8M9 11h4M13 9l2 1.5V15" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', 'Fuel range', () => app.trucking && app.trucking.fuelDialog());
  const stops = mk('tpStopsBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 10 12 4l9 6v10H3Z" fill="#6d4c41"/><path d="M7 20v-6h10v6M7 17h10" stroke="#fff" stroke-width="1.6" fill="none"/></svg>', 'Stop cards', () => app.stopCards && app.stopCards.listBox());
  const exit = mk('tpExitBtn', '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="3" y="5" width="18" height="12" rx="2" fill="#1b5e20"/><path d="M8 14V8h4M8 11h3M14 8l3 3-3 3" fill="none" stroke="#fff" stroke-width="1.7"/><path d="M12 17v4" stroke="currentColor" stroke-width="2"/></svg>', 'Last good exit', () => app.trucking && app.trucking.exitSettings());

  // keep each entry's label, on/off state and visibility the same as the button it stands for
  const twins = [[fuel, 'ttFuel'], [stops, 'ttStops'], [exit, 'ttExit']];
  const setH = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  function sync() {
    const ok = tripMap();
    setH(route, !ok); setH(trips, !ok || !app.tripLog);
    twins.forEach(([b, srcId]) => {
      const src = document.getElementById(srcId), panel = document.getElementById('trkTools');
      const show = srcId === 'ttFuel' ? curMapNow() !== 'at' && !!src : ok && !!src && !src.hidden && !(panel && panel.hidden);   // Fuel Range: every map but the Land Nav & Trails Map
      setH(b, !show);
      if (!src) return;
      const t = (src.querySelector('span') || src).textContent, l = b.querySelector('.tp-l');
      if (l.textContent !== t) l.textContent = t;
      const p = src.getAttribute('aria-pressed') || 'false';
      if (b.getAttribute('aria-pressed') !== p) b.setAttribute('aria-pressed', p);
    });
  }
  sync();
  setInterval(sync, 1000);
  const lb = menu.closest('.layers') && menu.closest('.layers').firstElementChild;
  if (lb) lb.addEventListener('click', () => setTimeout(sync, 0));
  app.tripPlanning = { sync };
})();
