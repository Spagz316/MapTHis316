// MapTHis316 add-on: Police Stations and Fire Departments (Build I-1, MJ, Dec 24), in Layers > Public Safety with Hospitals.
// Data: OpenStreetMap (amenity=police, amenity=fire_station) through the same Overpass servers the map already uses;
// nothing from Google. Each is off until switched on, remembered on this phone (myMapPolice, myMapFire), on My Map and the
// New England Trucking Map like Hospitals.
// MJ's rule: a switch shows what it controls at any zoom while it's on, and big point layers group into count bubbles when
// zoomed out (like the Dunkin' pins). Stations are asked for in big fixed squares (zoom 7 tiles, about 300 km across,
// at most 12 per view, nearest first) once you're zoomed in to 6 or closer; each square is asked once. What's loaded stays
// on the map at every zoom, grouped into bubbles. Nothing is asked while the switch is off or the screen is out of sight.
// The fire department picture is our own emblem: an orange-red cross with "FD" in the middle (no real department's badge).
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L || !app.overpassJSON) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s));
  const SQ_Z = 7, LOAD_Z = 6;
  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');
  const ICONS = {
    police: '<svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true"><circle cx="13" cy="13" r="11.5" fill="#1565c0" stroke="#fff" stroke-width="2"/><path d="M13 5.2 7.4 7.4v4.2c0 3.9 2.4 6.9 5.6 8.2 3.2-1.3 5.6-4.3 5.6-8.2V7.4Z" fill="#fff"/><path d="m13 8.6 1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3Z" fill="#1565c0"/></svg>',
    fire: '<svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true"><path d="M9.6 1.8h6.8l-1.3 6.6 6.6-1.3v6.8l-6.6-1.3 1.3 6.6H9.6l1.3-6.6-6.6 1.3V7.1l6.6 1.3Z" transform="translate(0 2.6)" fill="#e64a19" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><circle cx="13" cy="13" r="5.4" fill="#fff" stroke="#bf360c" stroke-width="1"/><text x="13" y="15.6" text-anchor="middle" font-family="Arial,sans-serif" font-size="7" font-weight="900" fill="#bf360c">FD</text></svg>'
  };
  const KINDS = [
    { id: 'police', btn: 'policeBtn', key: 'myMapPolice', name: 'Police Stations', one: 'Police station', tag: 'police', color: '#1565c0',
      mh: 'Police stations from OpenStreetMap, as blue badges. Zoomed out they group into bubbles with a count. Tap one for its address, phone and directions. For an emergency, call 911.' },
    { id: 'fire', btn: 'fireBtn', key: 'myMapFire', name: 'Fire Departments', one: 'Fire department', tag: 'fire_station', color: '#e64a19',
      mh: 'Fire stations from OpenStreetMap, as orange-red FD emblems. Zoomed out they group into bubbles with a count. Tap one for its address, phone and directions. For an emergency, call 911.' }];
  const tx = (lng, n) => Math.floor((lng + 180) / 360 * n);
  const ty = (lat, n) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
  function squares() {
    const b = map.getBounds(), n = 2 ** SQ_Z, c = map.getCenter(), cx = tx(c.lng, n), cy = ty(c.lat, n), out = [];
    for (let x = tx(b.getWest(), n); x <= tx(b.getEast(), n); x++) for (let y = ty(Math.min(85, b.getNorth()), n); y <= ty(Math.max(-85, b.getSouth()), n); y++) out.push([x, y]);
    return out.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy)).slice(0, 12);
  }
  const bbox = ([x, y]) => {
    const n = 2 ** SQ_Z, lng = v => v / n * 360 - 180, lat = v => { const m = Math.PI - 2 * Math.PI * v / n; return 180 / Math.PI * Math.atan(Math.sinh(m)); };
    return [lat(y + 1), lng(x), lat(y), lng(x + 1)].map(v => v.toFixed(4)).join(',');
  };
  // the street address OpenStreetMap lists, so every pin shows a physical address (MJ's rule)
  const addrOf = t => { const st = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), city = t['addr:city'] || t['addr:town'] || t['addr:village'] || '';
    return [st, [city, t['addr:state']].filter(Boolean).join(', '), t['addr:postcode']].filter(Boolean).join(', ').replace(/, (\d{5})/, ' $1'); };
  function popup(k, t, ll) {
    const d = document.createElement('div'); d.className = 'pop ps-pop';
    const ph = (t.phone || t['contact:phone'] || '').split(';')[0], ad = addrOf(t);
    d.innerHTML = `<b></b><p class="ps-k"></p>${ad ? '<p class="ps-a"></p>' : ''}${ph ? '<p><a></a></p>' : ''}<small>From OpenStreetMap; details can be out of date. For an emergency, call 911.</small>`;
    d.querySelector('b').textContent = t.name || t.official_name || k.one;
    d.querySelector('.ps-k').textContent = k.one;
    if (ad) d.querySelector('.ps-a').textContent = ad;
    if (ph) { const a = d.querySelector('a'); a.href = 'tel:' + ph.replace(/[^\d+]/g, ''); a.textContent = ph; }
    if (!ad && app.coordRow) d.insertBefore(app.coordRow(L.latLng(ll)), d.querySelector('small'));   // no address listed: the coordinates instead
    if (app.openDirections) { const b = document.createElement('button'); b.type = 'button'; b.className = 'go'; b.textContent = 'Directions'; b.style.marginTop = '6px'; b.onclick = () => app.openDirections(ll, t.name || k.one); d.appendChild(document.createElement('br')); d.appendChild(b); }
    return d;
  }
  async function ensureGroup(k) {
    if (k.group) return k.group;
    try { await app.ensureCluster(); k.group = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true,
      iconCreateFunction: c => L.divIcon({ html: `<div style="background:${k.color}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc ps-bubble', iconSize: [40, 40] }) }); }
    catch { k.group = L.layerGroup(); }
    return k.group;
  }
  async function load(k) {
    if (!k.on || !allowed() || k.busy || document.hidden || map.getZoom() < LOAD_Z) return;
    const todo = squares().filter(s => !k.done.has(s.join('/')));
    if (!todo.length) return;
    k.busy = true;
    try {
      for (const s of todo) {
        const j = await app.overpassJSON(`[out:json][timeout:25];nwr["amenity"="${k.tag}"](${bbox(s)});out center tags;`);
        (j.elements || []).forEach(el => {
          const id = el.type + el.id, t = el.tags || {}, c = el.lat != null ? [el.lat, el.lon] : el.center ? [el.center.lat, el.center.lon] : null;
          if (!c || k.seen.has(id) || t.amenity !== k.tag) return; k.seen.add(id);
          k.group.addLayer(L.marker(c, { icon: k.icon, title: t.name || k.one, keyboard: false, pmIgnore: true }).bindPopup(() => popup(k, t, c)));
        });
        k.done.add(s.join('/'));
        if (!k.on || !allowed()) break;
      }
      k.failed = false;
    } catch { if (!k.failed) toast(`${k.name} couldn\u2019t load just now. Move the map to try again.`, 3000); k.failed = true; }
    k.busy = false;
  }
  async function apply(k) {
    const show = k.on && allowed();
    k.b.hidden = !allowed(); k.b.setAttribute('aria-pressed', String(k.on));
    if (!show) { if (k.group) map.removeLayer(k.group); return; }
    await ensureGroup(k);
    if (k.on && allowed()) { if (!map.hasLayer(k.group)) k.group.addTo(map); load(k); }
  }
  function setOn(k, on, say) {
    k.on = on; store.set(k.key, on ? '1' : '0'); apply(k);
    if (say) toast(on ? (map.getZoom() < LOAD_Z ? `${k.name} on. Zoom in on an area to load them.` : `${k.name} on`) : `${k.name} off`, 2600);
  }
  KINDS.forEach(k => {
    Object.assign(k, { on: store.get(k.key) === '1', seen: new Set(), done: new Set(), busy: false, failed: false, group: null,
      icon: L.divIcon({ className: 'ps-ic', html: ICONS[k.id], iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12] }) });
    const b = document.createElement('button'); b.type = 'button'; b.id = k.btn; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="aa" aria-hidden="true">${ICONS[k.id].replace('width="26" height="26"', 'width="22" height="22"')}</span>${k.name}<small class="mh">${esc(k.mh)}</small>`;
    b.title = `${k.name} from OpenStreetMap`;
    b.addEventListener('click', e => { e.stopPropagation(); setOn(k, !k.on, true); });
    k.b = b;
    const legend = menu.querySelector('#legend'); legend ? menu.insertBefore(b, legend) : menu.appendChild(b);
  });
  let moveT = null;
  map.on('moveend', () => { clearTimeout(moveT); if (KINDS.some(k => k.on)) moveT = setTimeout(() => KINDS.forEach(k => { if (k.on && allowed()) load(k); }), 400); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) KINDS.forEach(k => { if (k.on) load(k); }); });
  let lastMap = null;
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; KINDS.forEach(apply); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  const css = document.createElement('style');
  css.textContent = `.ps-ic { background:none; border:0; } .ps-ic svg { display:block; filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.4)); }
  .ps-pop .ps-k { margin:2px 0 0; color:var(--muted, #5f6368); font-size:13px; } .ps-pop .ps-a { margin:4px 0 0; }`;
  document.head.appendChild(css);
  mapCheck();
  app.publicSafety = { kinds: KINDS, setOn: (id, on) => { const k = KINDS.find(x => x.id === id); if (k) setOn(k, on, false); }, load, squares };
})();
