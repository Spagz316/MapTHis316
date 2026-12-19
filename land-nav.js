// MapTHis316 add-on: the "Land Nav & Trails" section of the layers menu (menu-groups.js files the switches there).
// It holds the grid (lat-long or military grid), live and centre coordinates, the breadcrumb trail, forests and reserves,
// and one new switch made here: Hiking trails.
// - Hiking trails: marked walking and hiking routes from OpenStreetMap, drawn over the map by Waymarked Trails
//   (free, no key, nothing from Google). Off by default; remembered in myMapTrails. Shown on every map except the
//   New England Trucking Map, where it isn't useful (MJ's rule: trucking map gets only what helps trucking).
// The compass stays where it is, on the map.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapTrails';
  const st = { on: store.get(KEY) === '1' };
  if (!map.getPane('trails')) { const p = map.createPane('trails'); p.style.zIndex = 390; p.style.pointerEvents = 'none'; }
  const layer = L.tileLayer('https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', {
    pane: 'trails', maxZoom: 19, maxNativeZoom: 18, opacity: .85,
    attribution: 'Trails &copy; <a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a> (CC BY-SA), data &copy; OpenStreetMap contributors' });

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'trailsBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 20c3-2 2-6 6-7s4-5 2-8" fill="none" stroke="#c2185b" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="3 2.6"/><path d="M15.5 9.5 19 4l3.5 5.5Z" fill="#2e7d32"/><path d="M19 9.5v3" stroke="#5d4037" stroke-width="1.6"/></svg></span>Hiking Trails';
  btn.title = 'Marked hiking and walking routes from OpenStreetMap';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);

  const allowed = () => (app.curMap || 'main') !== 'trk';
  function apply() {
    const show = st.on && allowed();
    if (show && !map.hasLayer(layer)) layer.addTo(map);
    if (!show && map.hasLayer(layer)) map.removeLayer(layer);
    if (btn.hidden !== !allowed()) btn.hidden = !allowed();
    btn.setAttribute('aria-pressed', String(st.on));
  }
  function setOn(on, say) {
    st.on = on; store.set(KEY, on ? '1' : '0'); apply();
    if (say) toast(on ? 'Hiking trails on. Marked routes show in colour; zoom in for more.' : 'Hiking trails off', 2800);
  }
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; apply(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  apply();
  app.landNav = { setOn, layer, get on() { return st.on; } };
})();
