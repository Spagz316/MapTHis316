// MapTHis316 add-on: Elevation switch in Land Nav & Trails (MJ, Dec 18). Off by default; remembered in myMapElev.
// - The map turns into a topo map: contour lines and hill shading from OpenTopoMap (free, no key, built from
//   OpenStreetMap and SRTM elevation data; nothing from Google). It sits over the normal map and under your pins.
// - The live coordinates box also shows the ground elevation in feet at the spot it shows (your GPS fix, or the map
//   centre), looked up from Open-Meteo's free elevation service (Copernicus 90 m terrain data).
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapElev', FT = 3.28084;
  const U = window.MT_UNITS;   // Units in the three dots menu: feet or metres
  const st = { on: store.get(KEY) === '1', at: null, ft: null, t: 0, timer: null };
  if (!map.getPane('topo')) { const p = map.createPane('topo'); p.style.zIndex = 250; p.style.pointerEvents = 'none'; }
  const layer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    pane: 'topo', subdomains: 'abc', maxZoom: 19, maxNativeZoom: 17, opacity: 1,
    attribution: 'Topo style &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC BY-SA), SRTM, data &copy; OpenStreetMap contributors' });

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'elevBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 20l7-12 4 6 3-4 6 10Z" fill="#8d6e63"/><path d="M4.5 16.5c3-1 5 1 8 0s5-2 7 0M6.5 13c2-1 4 .6 6 0" fill="none" stroke="#fff" stroke-width="1.2"/></svg></span>Elevation';
  btn.title = 'Contour lines and hill shading, and the ground elevation in the coordinates box';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);

  // the elevation line inside the live coordinates box
  let line = null;
  function lineEl() {
    const nums = document.querySelector('#liveLL .ll-nums'); if (!nums) return null;
    if (!line || !nums.contains(line)) { line = document.createElement('small'); line.className = 'll-elev'; nums.appendChild(line); }
    return line;
  }
  function spot() {
    const lc = app.liveCoords && app.liveCoords.state;
    return lc && lc.fix && Date.now() - lc.fixAt < 60000 ? lc.fix : map.getCenter();
  }
  async function lookup() {
    st.timer = null;
    const box = document.getElementById('liveLL'), el = lineEl();
    if (!st.on || !box || box.hidden || !el) { if (el) el.hidden = true; return; }
    const p = spot();
    if (st.at && st.ft != null && map.distance(st.at, p) < 60) { show(el); return; }
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${p.lat.toFixed(5)}&longitude=${p.lng.toFixed(5)}`);
      const j = await r.json(), m = j && j.elevation && Number.isFinite(j.elevation[0]) ? j.elevation[0] : null;
      if (m == null) throw new Error('none');
      st.at = p; st.ft = Math.round(m * FT); st.m = m;
    } catch { st.ft = null; }
    show(el);
  }
  function show(el) {
    el.hidden = !st.on;
    el.textContent = st.ft == null ? 'Elevation: not available here' : `Elevation ${U.metric() ? Math.round(st.m != null ? st.m : st.ft / FT).toLocaleString() + ' m' : st.ft.toLocaleString() + ' ft'}`;
  }
  U.on(() => { const el = lineEl(); if (el && st.on) show(el); });
  const soon = () => { if (st.on && !st.timer) st.timer = setTimeout(lookup, 900); };

  function apply() {
    if (st.on && !map.hasLayer(layer)) layer.addTo(map);
    if (!st.on && map.hasLayer(layer)) map.removeLayer(layer);
    btn.setAttribute('aria-pressed', String(st.on));
    const el = lineEl(); if (el) el.hidden = !st.on;
    if (st.on) soon();
  }
  function setOn(on, say) {
    st.on = on; store.set(KEY, on ? '1' : '0'); apply();
    const lc = document.getElementById('liveLL');
    if (say) toast(on ? (lc && !lc.hidden ? 'Elevation on: contour lines, hill shading, and elevation in the coordinates box.' : `Elevation on. Turn on Live coordinates to see your elevation in ${U.metric() ? 'metres' : 'feet'}.`) : 'Elevation off', 3200);
  }
  map.on('moveend', soon);
  map.on('locationfound', soon);
  setInterval(() => { if (!document.hidden) soon(); }, 15000);
  const css = document.createElement('style');
  css.textContent = `#liveLL .ll-elev { grid-column:1 / -1; font:700 12px/1.3 system-ui, sans-serif; color:#6d4c41; } #liveLL .ll-elev[hidden] { display:none; }
  body.dark #liveLL .ll-elev { color:#d7ccc8; }`;
  document.head.appendChild(css);
  apply();
  app.elevation = { setOn, layer, lookup, get on() { return st.on; }, get ft() { return st.ft; } };
})();
