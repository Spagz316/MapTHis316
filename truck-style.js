// MapTHis316 add-on: Truck map style (Build 130, MJ Dec 24; sketches truck-style-sketch-v5 for day and v6-night).
// A "Truck" choice in Layers > Map Style, on the New England Trucking Map only, next to Street and Satellite (A to Z).
// - Underneath: Esri's free light-gray canvas by day and dark-gray canvas at night (no key, like the Satellite
//   imagery), with its road and place names in their own pane above it, so names stay readable. It swaps with Night
//   Mode and never gets the night colour flip the other map styles get (index.html: body.base-truck).
// - Interstates in bold blue with a light casing (day #1546b0 with white, night #2f6fe8 with light blue), from
//   OpenStreetMap (highway=motorway with a ref starting "I "), only from zoom 10, one ask per area, kept for the visit;
//   interstate shields along them at intervals.
// - While Truck is picked: the Truck Routes overlay turns orange (#e87722), and Truck Routes, Low Bridges and
//   No-Truck Roads switch on. Picking another style puts back the ones it switched on.
// - "Red Street Names at Night" (trucking map only, off to start): at night with the Truck style, the names turn
//   bright red with a white trim, to match the rest of the screen at night.
// Nothing runs while another style is picked: no asks, no timers.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !app.bases || !menu || !window.L) return;
  const { map, store } = app;
  const toast = app.toast || (() => { });
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  const URLS = { day: [ESRI + 'World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', ESRI + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}'],
    night: [ESRI + 'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', ESRI + 'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'] };
  const ATTR = 'Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community';
  const PREV_KEY = 'myMapTruckStylePrev', RED_KEY = 'myMapRedStreets', MIN_Z = 10, CELL = 0.5;
  const dark = () => document.body.classList.contains('dark');

  // ---------- the base: canvas tiles and their names ----------
  if (!map.getPane('truckLabels')) { map.createPane('truckLabels').style.zIndex = 352; map.getPane('truckLabels').style.pointerEvents = 'none'; }
  if (!map.getPane('truckRoads')) { map.createPane('truckRoads').style.zIndex = 340; map.getPane('truckRoads').style.pointerEvents = 'none'; }
  if (!map.getPane('truckShields')) { map.createPane('truckShields').style.zIndex = 455; map.getPane('truckShields').style.pointerEvents = 'none'; }
  let night = dark();
  const baseTiles = L.tileLayer(URLS[night ? 'night' : 'day'][0], { maxZoom: 19, maxNativeZoom: 16, attribution: ATTR, className: 'truck-base' });
  const nameTiles = L.tileLayer(URLS[night ? 'night' : 'day'][1], { maxZoom: 19, maxNativeZoom: 16, pane: 'truckLabels', className: 'truck-names' });
  const group = L.featureGroup([baseTiles, nameTiles]);   // a feature group: the map style menu sends the style to the back
  app.bases.truck = { label: 'Truck', thumb: 'linear-gradient(135deg,#ece7dc 40%,#1546b0 41%,#1546b0 52%,#ece7dc 53%,#ece7dc 70%,#e87722 71%,#e87722 78%,#ece7dc 79%)', layer: group };

  // the menu choice, with the other map styles (Map Style sorts it A to Z)
  const btn = document.createElement('button');
  btn.type = 'button'; btn.setAttribute('role', 'radio'); btn.dataset.base = 'truck'; btn.id = 'truckStyleBtn'; btn.hidden = true;
  btn.innerHTML = `<span class="thumb" style="background:${app.bases.truck.thumb}"></span>Truck<small class="mh">Bold blue interstates, orange truck routes, faded side streets. Low bridges and no-truck roads come on with it.</small>`;
  const legend = menu.querySelector('#legend');   // added to the menu itself, so Map Style sorts it into its A to Z place
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);

  // ---------- interstates ----------
  const roads = { ways: new Map(), cells: new Set(), busy: false, again: false, failed: false };
  const renderer = L.canvas({ pane: 'truckRoads', padding: 0.3 });
  const roadLayer = L.layerGroup(), shieldLayer = L.layerGroup();
  const ROAD_COL = { day: ['#0b2a6b', '#ffffff', '#1546b0'], night: ['#0a1020', '#9cc3ff', '#2f6fe8'] };
  const widths = z => z >= 15 ? [19, 15.5, 11.5] : z >= 12 ? [15, 12, 9] : [11, 8.5, 6];   // bold, like the sketch: thin dark edge, thin light casing, wide blue
  function styleRoads() {
    const c = ROAD_COL[dark() ? 'night' : 'day'], w = widths(map.getZoom());
    roads.ways.forEach(o => o.lines.forEach((l, i) => l.setStyle({ color: c[i], weight: w[i] })));
  }
  function addWay(el) {
    if (roads.ways.has(el.id) || !el.geometry || el.geometry.length < 2) return;
    const ref = (el.tags && el.tags.ref) || '', m = ref.match(/(?:^|;)\s*I[ -](\d{1,3})/);
    const ll = el.geometry.filter(Boolean).map(g => [g.lat, g.lon]); if (ll.length < 2) return;
    const c = ROAD_COL[dark() ? 'night' : 'day'], w = widths(map.getZoom());
    const lines = [0, 1, 2].map(i => L.polyline(ll, { renderer, pane: 'truckRoads', color: c[i], weight: w[i], opacity: 1, lineCap: 'round', lineJoin: 'round', interactive: false, pmIgnore: true }).addTo(roadLayer));
    roads.ways.set(el.id, { num: m ? m[1] : '', ll, bounds: L.latLngBounds(ll), lines });
  }
  const f = v => Math.floor(v / CELL);
  async function fetchRoads() {
    if (!active() || map.getZoom() < MIN_Z || !app.overpassJSON) return;
    if (roads.busy) { roads.again = true; return; }
    const b = map.getBounds(), miss = [];   // no padding: keeps the first ask at zoom 10 small
    for (let y = f(b.getSouth()); y <= f(b.getNorth()); y++) for (let x = f(b.getWest()); x <= f(b.getEast()); x++) if (!roads.cells.has(y + ':' + x)) miss.push([y, x]);
    if (!miss.length) return;
    const s = Math.min(...miss.map(c => c[0])) * CELL, n = (Math.max(...miss.map(c => c[0])) + 1) * CELL, w = Math.min(...miss.map(c => c[1])) * CELL, e = (Math.max(...miss.map(c => c[1])) + 1) * CELL;
    roads.busy = true;
    try {
      const j = await app.overpassJSON(`[out:json][timeout:25];way["highway"="motorway"]["ref"~"^I [0-9]"](${s.toFixed(2)},${w.toFixed(2)},${n.toFixed(2)},${e.toFixed(2)});out geom;`);
      // too many kept: start fresh, and forget which areas were loaded so they're asked for again (review fix)
      if (roads.ways.size > 4000) { roadLayer.clearLayers(); roads.ways.clear(); roads.cells.clear(); }
      miss.forEach(c => roads.cells.add(c[0] + ':' + c[1]));
      (j.elements || []).forEach(addWay);
      roads.failed = false;
    } catch { roads.failed = true; }
    finally { roads.busy = false; }
    placeShields();
    if (roads.again) { roads.again = false; fetchRoads(); }
  }
  // the shield: blue with the red band on top and the number in white (the look of the road signs)
  const shieldIcons = new Map();
  function shieldIcon(num) {
    if (shieldIcons.has(num)) return shieldIcons.get(num);
    const wide = num.length > 2, w = wide ? 34 : 28, h = 30;
    const html = `<svg class="ts-sh" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="M2 3.5Q${w / 2} 0 ${w - 2} 3.5V7H2Z" fill="#c8102e" stroke="#fff" stroke-width="1.4"/><path d="M2 7H${w - 2}V12C${w - 2} 21 ${w / 2 + 4} 25 ${w / 2} 28.5C${w / 2 - 4} 25 2 21 2 12Z" fill="#1546b0" stroke="#fff" stroke-width="1.4"/><text x="${w / 2}" y="19.5" text-anchor="middle" font-size="${wide ? 10.5 : 12}" font-weight="800" fill="#fff" font-family="system-ui,sans-serif">${num}</text></svg>`;
    const ic = L.divIcon({ className: 'truck-shield', html, iconSize: [w, h], iconAnchor: [w / 2, h / 2] });
    shieldIcons.set(num, ic); return ic;
  }
  // shields every so often along each interstate, never two of the same number close together
  function placeShields() {
    shieldLayer.clearLayers();
    if (!active() || map.getZoom() < MIN_Z) return;
    const vb = map.getBounds(), size = map.getSize(), placed = [], STEP = 320, SAME = 260, ANY = 52, MAX = 30;
    for (const o of roads.ways.values()) {
      if (!o.num || !vb.intersects(o.bounds)) continue;
      let need = STEP * 0.4, prev = null;
      for (const p of o.ll) {
        const pt = map.latLngToContainerPoint(p);
        if (prev) {
          const d = pt.distanceTo(prev); let used = 0;
          while (need <= d - used) {
            used += need; need = STEP;
            const t = used / d, q = L.point(prev.x + (pt.x - prev.x) * t, prev.y + (pt.y - prev.y) * t);
            if (q.x > 24 && q.y > 24 && q.x < size.x - 24 && q.y < size.y - 24 &&
              !placed.some(s => s.p.distanceTo(q) < (s.num === o.num ? SAME : ANY))) {
              placed.push({ p: q, num: o.num });
              L.marker(map.containerPointToLatLng(q), { icon: shieldIcon(o.num), pane: 'truckShields', interactive: false, keyboard: false, pmIgnore: true }).addTo(shieldLayer);
              if (placed.length >= MAX) return;
            }
          }
          need -= d - used;
        }
        prev = pt;
      }
    }
  }
  function refresh() {
    if (!active()) return;
    const z = map.getZoom();
    if (z >= MIN_Z) { roadLayer.addTo(map); shieldLayer.addTo(map); placeShields(); fetchRoads(); }   // restyling is done on zoom and day/night only (battery)
    else { map.removeLayer(roadLayer); map.removeLayer(shieldLayer); }
  }

  // ---------- on and off ----------
  const active = () => document.body.classList.contains('base-truck');
  let on = false;
  const overlays = () => [['hgv', () => app.trucksOn, v => app.setTrucks(v)], ['lowb', () => app.lowb.on, v => app.setExtra(app.lowb, v)], ['notr', () => app.notr.on, v => app.setExtra(app.notr, v)]];
  const readPrev = () => { try { return JSON.parse(store.get(PREV_KEY) || 'null'); } catch { return null; } };
  function start(say) {
    on = true; document.body.classList.add('truck-style');
    map.on('moveend', refresh);
    // switch on Truck Routes, Low Bridges and No-Truck Roads; what each was before is kept until another style is picked
    let prev = readPrev();
    if (!prev) { prev = {}; overlays().forEach(([k, get]) => { prev[k] = !!get(); }); store.set(PREV_KEY, JSON.stringify(prev)); }
    overlays().forEach(([, get, set]) => { if (!get()) set(true); });
    swap(); styleRoads(); refresh(); app.updLegend && app.updLegend();
    if (say) toast('Truck style on: truck routes in orange, with low bridges and no-truck roads.', 3200);
  }
  function stop() {
    on = false; document.body.classList.remove('truck-style');
    map.off('moveend', refresh); map.removeLayer(roadLayer); map.removeLayer(shieldLayer);
    // another style picked on the trucking map: put back the switches Truck turned on. Leaving the map keeps the note,
    // since those switches belong to the trucking map and come back with it.
    if ((app.curMap || 'main') === 'trk') {
      const prev = readPrev();
      if (prev) overlays().forEach(([k, get, set]) => { if (prev[k] === false && get()) set(false); });
      store.set(PREV_KEY, '');
    }
    app.updLegend && app.updLegend();
  }
  // day and night: swap the canvas and its names
  function swap() {
    const n = dark(); if (n === night) return; night = n;
    baseTiles.setUrl(URLS[n ? 'night' : 'day'][0]); nameTiles.setUrl(URLS[n ? 'night' : 'day'][1]);
    styleRoads();
  }
  document.addEventListener('mapthis316:base', e => { const t = e.detail === 'truck'; if (t && !on) start(document.body.dataset.tsSay === '1'); else if (!t && on) stop(); delete document.body.dataset.tsSay; });
  btn.addEventListener('click', () => { if (!on) document.body.dataset.tsSay = '1'; }, true);
  new MutationObserver(() => { if (on) swap(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---------- Red Street Names at Night ----------
  const red = document.createElement('button');
  red.type = 'button'; red.id = 'redStreetBtn'; red.hidden = true;
  red.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="2" y="5" width="20" height="14" rx="3" fill="#111"/><text x="12" y="15.5" text-anchor="middle" font-size="9" font-weight="800" fill="#ff0000" stroke="#fff" stroke-width=".5" font-family="system-ui,sans-serif">ST</text></svg></span>Red Street Names at Night<small class="mh">Turns street names red at night to match the rest of the screen.</small>';
  let redOn = store.get(RED_KEY) === '1';
  const redPaint = () => { red.setAttribute('aria-pressed', String(redOn)); document.body.classList.toggle('red-streets', redOn); };
  red.addEventListener('click', e => { e.stopPropagation(); redOn = !redOn; store.set(RED_KEY, redOn ? '1' : '0'); redPaint();
    toast(redOn ? (active() && dark() ? 'Street names are red at night.' : 'Street names turn red at night with the Truck style.') : 'Street names back to normal at night.', 2800); });
  legend ? menu.insertBefore(red, legend) : menu.appendChild(red);
  redPaint();
  // the filter: light letters become pure red, and a thin white trim goes round them (the dark halo goes)
  const svgNS = 'http://www.w3.org/2000/svg', defs = document.createElementNS(svgNS, 'svg');
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true'); defs.style.position = 'absolute';
  defs.innerHTML = `<filter id="mtRedNames" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
    <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 1  0 0 0 0 0  0 0 0 0 0  0.64 2.15 0.22 0 -1.2" result="m"/>
    <feComposite in="m" in2="SourceAlpha" operator="in" result="redtext"/>
    <feMorphology in="redtext" operator="dilate" radius="1" result="fat"/>
    <feFlood flood-color="#ffffff" result="white"/>
    <feComposite in="white" in2="fat" operator="in" result="trim"/>
    <feMerge><feMergeNode in="trim"/><feMergeNode in="redtext"/></feMerge></filter>`;
  document.body.appendChild(defs);

  // ---------- which map ----------
  const showBtns = () => { const t = (app.curMap || 'main') === 'trk'; btn.hidden = !t; red.hidden = !t; };
  document.addEventListener('mapthis316:map', showBtns);
  showBtns();
  map.on('zoomend', () => { if (on) styleRoads(); });

  const css = document.createElement('style');
  css.textContent = `
  .truck-shield { background:none; border:0; }
  .truck-shield svg { display:block; filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.45)); }
  /* day: a warm off-white like the sketch, and stronger names; night: the dark canvas, names a touch brighter */
  body:not(.dark) .truck-base { filter:sepia(.22) saturate(1.25) brightness(1.02); }
  body:not(.dark) .leaflet-truckLabels-pane { filter:contrast(1.35) brightness(.82); }
  body.dark .truck-base { filter:brightness(.9) saturate(1.1); }
  body.dark .leaflet-truckLabels-pane { filter:brightness(1.3) contrast(1.1); }
  body.dark.red-streets.base-truck .leaflet-truckLabels-pane { filter:none; }
  body.dark.red-streets.base-truck .truck-names img { filter:url(#mtRedNames); }   /* on each names tile: a box of its own for the filter */
  /* the truck routes in orange while the Truck style is on: light trim by day, dark at night */
  body.base-truck .leaflet-trucks-pane path[stroke="#ffea00"] { stroke:#e87722; }
  body.base-truck:not(.dark) .leaflet-trucks-pane path[stroke="#212121"] { stroke:#ffffff; stroke-opacity:.9; }`;
  document.head.appendChild(css);

  app.truckStyle = { get on() { return on; }, roads, refresh, fetchRoads, placeShields, URLS, get redOn() { return redOn; }, group, baseTiles, nameTiles };
})();
