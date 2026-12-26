// MapTHis316 add-on: Equator, Tropics and Polar Circles (MJ, Dec 23), on My Map and the Land Nav & Trails Map.
// A thin gold dashed Equator marked 0°, plus the Tropic of Cancer and Capricorn and the Arctic and Antarctic Circles,
// drawn under the other layers. Off at first. Five fixed lines, drawn once; the labels move to the left edge of the
// view only when the map stops moving, so nothing runs while it sits still.
(() => {
  const app = window.mapthis316 = window.mapthis316 || {}, map = app.map;
  if (!map || !window.L) return;
  const KEY = 'myMapLatLines', MAPS = ['main', 'at'];
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const TILT = 23.4362, POLAR = 66.5638;
  const LINES = [
    { lat: 0, name: 'Equator 0\u00b0', color: '#c9a227', w: 1.8, dash: '8 6' },
    { lat: TILT, name: 'Tropic of Cancer 23.4\u00b0 N', color: '#e0a030', w: 1.2, dash: '4 6' },
    { lat: -TILT, name: 'Tropic of Capricorn 23.4\u00b0 S', color: '#e0a030', w: 1.2, dash: '4 6' },
    { lat: POLAR, name: 'Arctic Circle 66.6\u00b0 N', color: '#4fa3d9', w: 1.2, dash: '4 6' },
    { lat: -POLAR, name: 'Antarctic Circle 66.6\u00b0 S', color: '#4fa3d9', w: 1.2, dash: '4 6' }];
  map.createPane('latlines').style.zIndex = 240; map.getPane('latlines').style.pointerEvents = 'none';
  const layer = L.layerGroup(), labels = [];
  LINES.forEach(l => {
    L.polyline([[l.lat, -540], [l.lat, 540]], { pane: 'latlines', color: l.color, weight: l.w, opacity: .9, dashArray: l.dash, interactive: false, pmIgnore: true }).addTo(layer);
    const m = L.marker([l.lat, 0], { pane: 'latlines', interactive: false, keyboard: false, pmIgnore: true,
      icon: L.divIcon({ className: 'latlbl', iconSize: null, iconAnchor: [0, 16], html: `<span style="color:${l.color}">${l.name}</span>` }) }).addTo(layer);
    labels.push([m, l.lat]);
  });
  function placeLabels() {
    if (!map.hasLayer(layer)) return;
    const b = map.getBounds(), lng = b.getWest() + (b.getEast() - b.getWest()) * 0.03;
    labels.forEach(([m, lat]) => { const show = lat < b.getNorth() && lat > b.getSouth(); m.setLatLng([lat, lng]); const el = m.getElement(); if (el) el.style.display = show ? '' : 'none'; });
  }
  map.on('moveend', placeLabels);
  let on = store.get(KEY) === '1';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'latBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="9" fill="#e3f2fd" stroke="#1565c0" stroke-width="1.4"/><path d="M3 12h18" stroke="#c9a227" stroke-width="2" stroke-dasharray="3 2"/><path d="M4.5 7.5h15M4.5 16.5h15" stroke="#e0a030" stroke-width="1"/></svg></span>Equator, Tropics and Polar Circles<small class="mh">A thin gold dashed line along the Equator (0\u00b0), plus the two Tropics and the Arctic and Antarctic Circles. They sit under the other layers.</small>';
  const curMap = () => (app.curMap) || 'main';
  function apply() {
    const here = MAPS.includes(curMap());
    btn.hidden = !here;
    btn.setAttribute('aria-pressed', String(on));
    if (on && here) { if (!map.hasLayer(layer)) { layer.addTo(map); placeLabels(); } } else if (map.hasLayer(layer)) map.removeLayer(layer);
  }
  btn.addEventListener('click', e => { e.stopPropagation(); on = !on; store.set(KEY, on ? '1' : '0'); apply(); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#bndBtn'); a ? a.after(btn) : menu.appendChild(btn); }
  document.addEventListener('mapthis316:map', () => setTimeout(apply, 0));
  const css = document.createElement('style');
  css.textContent = `.latlbl { white-space:nowrap; font:700 11px/1 system-ui, sans-serif; text-shadow:0 0 3px #fff, 0 0 3px #fff; pointer-events:none; }
  body.dark .latlbl { text-shadow:0 0 3px #000, 0 0 3px #000; }`;
  document.head.appendChild(css);
  apply();
  app.latLines = { layer, get on() { return on; }, apply };
})();
