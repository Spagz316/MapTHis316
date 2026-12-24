// MapTHis316 add-on: Hospitals layer (MJ, Dec 18). Each hospital gets a red circle with a white H, and its grounds or
// building are outlined in red. Data: OpenStreetMap (amenity=hospital) through the same Overpass servers the map
// already uses; nothing from Google. Off by default; remembered in myMapHospitals. On My Map and the
// New England Trucking Map only. Outlines from zoom 13. Tap a hospital for its name, its address,
// whether OpenStreetMap lists an emergency room, its phone, and Directions.
// Build I-1 (MJ, Dec 24): in Layers > Public Safety. The H pins show at any zoom while on and group into count bubbles
// when zoomed out (like the Dunkin' pins), instead of vanishing and coming back while zooming: they sit in the map's own
// marker layer now. They're asked for in big squares (zoom 7) from zoom 6 in; what's loaded stays at every zoom.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L || !app.overpassJSON) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), esc = app.esc;
  const KEY = 'myMapHospitals', MIN_Z = 6, OUTLINE_Z = 13, RED = '#d50000';
  const st = { on: store.get(KEY) === '1', seen: new Set(), done: new Set(), busy: false, failed: false };
  if (!map.getPane('hosp')) { const p = map.createPane('hosp'); p.style.zIndex = 395; }
  let marks = L.layerGroup(); const outlines = L.layerGroup();
  // count bubbles when zoomed out (Leaflet.markercluster, kept in the repo)
  let clusterP = null;   // loaded the first time the switch is on
  const cluster = () => clusterP || (clusterP = (app.ensureCluster ? app.ensureCluster() : Promise.reject()).then(() => { const g = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true,
    iconCreateFunction: c => L.divIcon({ html: `<div style="background:${RED}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc hosp-bubble', iconSize: [40, 40] }) });
    marks.eachLayer(m => g.addLayer(m)); const was = map.hasLayer(marks); map.removeLayer(marks); marks = g; if (was) marks.addTo(map); }).catch(() => { }));
  const icon = L.divIcon({ className: 'hosp-ic', html: '<span>H</span>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12] });

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'hospBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="10" fill="' + RED + '"/><path d="M8.5 7v10M15.5 7v10M8.5 12h7" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg></span>Hospitals<small class="mh">A red H for each hospital, grouped into bubbles with a count when zoomed out; up close their grounds are outlined. Tap one for its address, phone and directions.</small>';
  btn.title = 'Hospitals from OpenStreetMap, with their grounds outlined in red';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);

  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');
  const tileKey = (x, y, z) => `${z}/${x}/${y}`;
  // ask for the view in fixed squares (zoom 9 tiles), so panning back and forth doesn't ask twice
  function squares(z) {
    const b = map.getBounds(), n = 2 ** z;
    const tx = lng => Math.floor((lng + 180) / 360 * n), ty = lat => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
    const out = [];
    for (let x = tx(b.getWest()); x <= tx(b.getEast()); x++) for (let y = ty(Math.min(85, b.getNorth())); y <= ty(Math.max(-85, b.getSouth())); y++) out.push([x, y, z]);
    const c = map.getCenter(), cx = tx(c.lng), cy = ty(c.lat);   // nearest the middle first
    return out.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy)).slice(0, 12);
  }
  const bbox = ([x, y, z]) => {
    const n = 2 ** z, lng = v => v / n * 360 - 180, lat = v => { const m = Math.PI - 2 * Math.PI * v / n; return 180 / Math.PI * Math.atan(Math.sinh(m)); };
    return [lat(y + 1), lng(x), lat(y), lng(x + 1)].map(v => v.toFixed(4)).join(',');
  };
  function popup(t, ll) {
    const d = document.createElement('div'); d.className = 'pop';
    const er = t.emergency === 'yes' ? 'Emergency room listed' : t.emergency === 'no' ? 'No emergency room listed' : '';
    const st = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), ad = [st, [t['addr:city'], t['addr:state']].filter(Boolean).join(', '), t['addr:postcode']].filter(Boolean).join(', ');
    d.innerHTML = `<b>${esc(t.name || 'Hospital')}</b>${ad ? `<br>${esc(ad)}` : ''}${er ? `<br><small>${er} (OpenStreetMap; call to check)</small>` : ''}${t.phone || t['contact:phone'] ? `<br><a href="tel:${esc((t.phone || t['contact:phone']).split(';')[0].replace(/[^\d+]/g, ''))}">${esc((t.phone || t['contact:phone']).split(';')[0])}</a>` : ''}`;
    if (app.openDirections) { const b = document.createElement('button'); b.type = 'button'; b.className = 'go'; b.textContent = 'Directions'; b.style.marginTop = '6px'; b.onclick = () => app.openDirections(ll, t.name || 'the hospital'); d.appendChild(document.createElement('br')); d.appendChild(b); }
    return d;
  }
  function draw(el) {
    const id = el.type + el.id, t = el.tags || {};
    if (t.amenity !== 'hospital') return;
    const c = el.lat != null ? [el.lat, el.lon] : el.center ? [el.center.lat, el.center.lon] : null;
    if (!st.seen.has(id) && c) { st.seen.add(id); marks.addLayer(L.marker(c, { icon, title: t.name || 'Hospital', keyboard: false, pmIgnore: true }).bindPopup(() => popup(t, c))); }
    const rings = el.type === 'way' && el.geometry ? [el.geometry] : el.type === 'relation' && el.members ? el.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry) : [];
    if (rings.length && !st.seen.has(id + 'o')) {
      st.seen.add(id + 'o');
      rings.forEach(g => L.polygon(g.filter(Boolean).map(p => [p.lat, p.lon]), { pane: 'hosp', color: RED, weight: 2.5, fillColor: RED, fillOpacity: .08, interactive: false, pmIgnore: true }).addTo(outlines));
    }
  }
  async function load() {
    if (!st.on || !allowed() || st.busy) return;
    const z = map.getZoom(); if (z < MIN_Z) return;
    const geom = z >= OUTLINE_Z, todo = squares(geom ? 9 : 7).filter(s => !st.done.has(tileKey(...s) + (geom ? 'g' : '')));
    if (!todo.length) return;
    st.busy = true;
    try {
      for (const s of todo) {
        const q = `[out:json][timeout:25];nwr["amenity"="hospital"](${bbox(s)});out ${geom ? 'geom' : 'center'} tags;`;
        const j = await app.overpassJSON(q);
        (j.elements || []).forEach(draw);
        st.done.add(tileKey(...s) + (geom ? 'g' : '')); if (geom) st.done.add(tileKey(...s));
        if (!st.on) break;
      }
      st.failed = false;
    } catch { if (!st.failed) toast('Hospitals couldn\u2019t load just now. Move the map to try again.', 3000); st.failed = true; }
    st.busy = false;
  }
  function apply() {
    const show = st.on && allowed(), z = map.getZoom();
    if (show) { cluster(); if (!map.hasLayer(marks)) marks.addTo(map); } else map.removeLayer(marks);   // any zoom while on (MJ's rule)
    if (show && z >= OUTLINE_Z) { if (!map.hasLayer(outlines)) outlines.addTo(map); } else map.removeLayer(outlines);
    btn.hidden = !allowed(); btn.setAttribute('aria-pressed', String(st.on));
    if (show) load();
  }
  function setOn(on, say) {
    st.on = on; store.set(KEY, on ? '1' : '0'); apply();
    if (say) toast(on ? (map.getZoom() < MIN_Z ? 'Hospitals on. Zoom in on an area to load them.' : 'Hospitals on. Zoom in close to see their grounds outlined.') : 'Hospitals off', 2800);
  }
  map.on('moveend', apply);
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; apply(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  const css = document.createElement('style');
  css.textContent = `
  .hosp-ic { display:grid; place-items:center; }
  .hosp-ic span { display:grid; place-items:center; width:24px; height:24px; border-radius:50%; background:${RED}; color:#fff; font:900 15px/1 system-ui, sans-serif; border:2px solid #fff; box-shadow:0 1px 3px rgba(0,0,0,.45); }`;
  document.head.appendChild(css);
  apply();
  app.hospitals = { setOn, load, get marks() { return marks; }, outlines, cluster, get on() { return st.on; } };
})();
