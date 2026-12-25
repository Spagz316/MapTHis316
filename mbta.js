// MapTHis316 add-on: MBTA Transit (Build 134, MJ). Live MBTA trains, buses and ferries around Boston, straight from the
// MBTA's own V3 API (api-v3.mbta.com). No worker or relay: the MBTA's servers let web pages on any site read the feed
// (their open-source API sends the browser permission for every site unless a key's owner limits that key to their
// own sites), so the phone asks the MBTA directly.
// - Each vehicle is a small pin in its line's own colour (the route's colour from the MBTA), with a white arrow pointing
//   the way it's heading: round pins for subway, light rail, commuter rail and ferries, square pins for buses. Buses only
//   show once zoomed in (there are about a thousand of them), and only the ones in or near the view. Zoomed out the pins
//   group into count bubbles, like the other big point layers.
// - Tap a pin: the line, which way and where it's going, stopped at / arriving at / on its way to which stop, and how
//   long ago the MBTA last heard from it.
// - Key: works with no key at the MBTA's low free limit (20 asks a minute for each phone); an optional free MBTA key of
//   your own, typed on this phone only (myMapMbtaKey, never in this file, exports, shares or plain backups), raises that.
//   It goes in the x-api-key header, so it never sits in an address.
// - Off to start; it only comes back on when the app opens if Remember Live Feeds is on. Counts toward the 30-minute
//   auto-off (live-timer.js). On My Map only: buses and trains don't help on the trucking map, and the Land Nav & Trails
//   Map holds only outdoors things.
// - Battery: asked for only while the switch is on, the screen is on, My Map is showing and the view touches the MBTA's
//   area; every 15 seconds at most (45 with Battery Saver, 60 after the MBTA says it's busy). Nothing runs while it's off.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const ON = 'myMapMbta', KEY = 'myMapMbtaKey';
  const API = 'https://api-v3.mbta.com/vehicles', PORTAL = 'https://api-v3.mbta.com/portal';
  // the MBTA's whole area: commuter rail out to Worcester, Fitchburg, Newburyport, Kingston and Wickford Junction, and the ferries
  const AREA = L.latLngBounds([41.5, -72.0], [42.95, -70.4]);
  const BUS_ZOOM = 13;
  const saverOn = () => !!((app.saver && app.saver.on) || document.body.classList.contains('saver') || document.body.classList.contains('battery-saver'));
  const EVERY = () => st.busyUntil > Date.now() ? 60e3 : saverOn() ? 45e3 : 15e3;
  const keepFeeds = () => !!(window.MT_UNITS && MT_UNITS.keepFeeds && MT_UNITS.keepFeeds());
  const allowed = () => (app.curMap || 'main') === 'main';
  const inArea = () => { try { return map.getBounds().intersects(AREA); } catch { return false; } };
  // the MBTA's route types: 0 light rail, 1 subway, 2 commuter rail, 3 bus, 4 ferry; a colour for each if a route has none
  const TYPE_WORD = { 0: 'Light Rail', 1: 'Subway', 2: 'Commuter Rail', 3: 'Bus', 4: 'Ferry' };
  const TYPE_COLOR = { 0: '#00843d', 1: '#da291c', 2: '#80276c', 3: '#ffc72c', 4: '#008eaa' };
  const st = { on: false, list: [], routes: Object.create(null), stops: Object.create(null), at: 0, msg: '', busy: false, tried: 0, seq: 0, timer: null, withBus: false, busyUntil: 0, keyNote: '' };
  const marks = new Map();   // vehicle id -> marker
  let group = L.layerGroup(), clusterP = null;
  const cluster = () => clusterP || (clusterP = (app.ensureCluster ? app.ensureCluster() : Promise.reject()).then(() => {
    const g = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 40, disableClusteringAtZoom: 15, chunkedLoading: true,
      iconCreateFunction: c => L.divIcon({ html: `<div style="background:#455a64"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc mbta-bubble', iconSize: [40, 40] }) });
    group.eachLayer(m => g.addLayer(m)); const was = map.hasLayer(group); map.removeLayer(group); group = g; if (was) group.addTo(map);
  }).catch(() => { }));

  // ---------- reading the MBTA's answer (JSON:API: vehicles in data, their routes and stops in included) ----------
  const hex = (c, fb) => /^[0-9a-f]{6}$/i.test(String(c || '')) ? '#' + String(c).toLowerCase() : fb;
  function routeOf(r) {
    const a = (r && r.attributes) || {}, type = +a.type;
    const name = type === 3 ? `Bus ${a.short_name || a.long_name || ''}`.trim()
      : type === 2 ? `Commuter Rail \u00b7 ${a.long_name || a.short_name || ''}`
      : String(a.long_name || a.short_name || TYPE_WORD[type] || 'MBTA');
    return { id: String(r.id), type: isFinite(type) ? type : 1, name, color: hex(a.color, TYPE_COLOR[type] || '#455a64'), text: hex(a.text_color, '#ffffff'),
      dirs: Array.isArray(a.direction_names) ? a.direction_names : [], dests: Array.isArray(a.direction_destinations) ? a.direction_destinations : [] };
  }
  function vehOf(v) {
    const a = (v && v.attributes) || {}, rel = (v && v.relationships) || {};
    const lat = +a.latitude, lng = +a.longitude;
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
    const rid = rel.route && rel.route.data && rel.route.data.id, sid = rel.stop && rel.stop.data && rel.stop.data.id;
    return { id: String(v.id), lat, lng, bearing: isFinite(+a.bearing) && a.bearing !== null ? +a.bearing : null, status: String(a.current_status || ''),
      dir: a.direction_id === 0 || a.direction_id === 1 ? a.direction_id : null, label: String(a.label || '').slice(0, 20),
      updated: Date.parse(a.updated_at) || 0, route: rid ? String(rid) : '', stop: sid ? String(sid) : '' };
  }
  const STATUS = { STOPPED_AT: 'Stopped at', INCOMING_AT: 'Arriving at', IN_TRANSIT_TO: 'On its way to' };
  function ago(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (!ms) return 'Last update time not given';
    if (s < 60) return `Updated ${s} second${s === 1 ? '' : 's'} ago`;
    const m = Math.round(s / 60); return m < 60 ? `Updated ${m} minute${m === 1 ? '' : 's'} ago` : 'Updated over an hour ago';
  }
  function card(v) {
    const r = st.routes[v.route] || { name: 'MBTA', type: 1, dirs: [], dests: [], color: '#455a64' }, stop = st.stops[v.stop];
    const d = document.createElement('div'); d.className = 'pop mbta-pop';
    d.innerHTML = '<b></b><p class="k"></p><p class="s"></p><p class="u"></p><p class="n"></p>';
    const sw = document.createElement('i'); sw.className = 'mbta-sw'; sw.style.background = r.color;
    d.querySelector('b').append(sw, document.createTextNode(r.name));
    const dirWord = v.dir != null ? r.dirs[v.dir] : '', dest = v.dir != null ? r.dests[v.dir] : '';
    d.querySelector('.k').textContent = [TYPE_WORD[r.type] || 'Transit', [dirWord, dest ? 'to ' + dest : ''].filter(Boolean).join(' '), v.label ? (r.type === 3 ? 'Bus ' : r.type === 4 ? 'Boat ' : 'Train ') + v.label : ''].filter(Boolean).join(' \u00b7 ');
    d.querySelector('.s').textContent = stop ? `${STATUS[v.status] || 'Near'} ${stop}` : (STATUS[v.status] ? STATUS[v.status] + ' its next stop' : 'Stop not given');
    d.querySelector('.u').textContent = ago(v.updated);
    d.querySelector('.n').textContent = 'Live from the MBTA. Times and places can lag a little.';
    return d;
  }
  // a small pin in the line's colour with a white arrow the way it's heading (a dot when the MBTA gives no heading)
  const icons = new Map();
  function iconFor(v) {
    const r = st.routes[v.route] || { type: 1, color: '#455a64', text: '#ffffff' }, bus = r.type === 3, s = bus ? 18 : 22;
    const b = v.bearing == null ? null : Math.round(v.bearing / 10) * 10 % 360, k = `${r.color}|${r.text}|${b}|${bus}`;
    if (icons.has(k)) return icons.get(k);
    const fg = r.text === r.color ? '#ffffff' : r.text;
    const body = bus ? `<rect x="3" y="3" width="18" height="18" rx="5" fill="${r.color}" stroke="#fff" stroke-width="2"/>` : `<circle cx="12" cy="12" r="9.5" fill="${r.color}" stroke="#fff" stroke-width="2"/>`;
    const mark = b == null ? `<circle cx="12" cy="12" r="2.6" fill="${fg}"/>` : `<path d="M12 5.5 16.6 16 12 13.4 7.4 16Z" fill="${fg}" transform="rotate(${b} 12 12)"/>`;
    const ic = L.divIcon({ className: 'mbta-ic', iconSize: [s, s], iconAnchor: [s / 2, s / 2], popupAnchor: [0, -s / 2],
      html: `<span class="mbta-v${bus ? ' mbta-bus' : ''}" style="--c:${r.color}"><svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${body}${mark}</svg></span>` });
    if (icons.size > 600) icons.clear();
    icons.set(k, ic); return ic;
  }
  // which vehicles to show now: buses only zoomed in and only near the view; everything inside the MBTA's area
  function shown() {
    const z = map.getZoom(), near = map.getBounds().pad(0.5);
    return st.list.filter(v => { const r = st.routes[v.route]; if (!AREA.contains([v.lat, v.lng])) return false; if (r && r.type === 3) return z >= BUS_ZOOM && near.contains([v.lat, v.lng]); return true; });
  }
  function render() {
    const want = st.on && allowed() && inArea() ? shown() : [], keep = new Set(want.map(v => v.id));
    for (const [id, m] of marks) if (!keep.has(id)) { group.removeLayer(m); marks.delete(id); }
    const add = [];
    want.forEach(v => {
      let m = marks.get(v.id);
      if (m) {
        m._mv = v; const ll = m.getLatLng();
        if (ll.lat !== v.lat || ll.lng !== v.lng) m.setLatLng([v.lat, v.lng]);
        const ic = iconFor(v); if (m.options.icon !== ic) m.setIcon(ic);
        if (m.isPopupOpen && m.isPopupOpen()) m.getPopup().setContent(card(v));
        return;
      }
      m = L.marker([v.lat, v.lng], { icon: iconFor(v), pmIgnore: true, keyboard: false, title: (st.routes[v.route] || {}).name || 'MBTA' });
      m._mv = v; m.bindPopup(() => card(m._mv)); marks.set(v.id, m); add.push(m);
    });
    if (add.length) { if (group.addLayers) group.addLayers(add); else add.forEach(m => group.addLayer(m)); }
    paintMsg();
  }
  function paintMsg() {
    if (!st.on) { st.msg = ''; return; }
    if (!allowed()) { st.msg = ''; }
    else if (!inArea()) st.msg = 'MBTA Transit: move the map to the Boston area to see trains, buses and ferries.';
    else if (st.err) st.msg = st.err;
    else if (st.at) {
      const n = t => st.list.filter(v => (st.routes[v.route] || {}).type === t).length;
      const trains = n(0) + n(1) + n(2), ferries = n(4), buses = n(3);
      const parts = [`${trains} train${trains === 1 ? '' : 's'}`]; if (ferries) parts.push(`${ferries} ferr${ferries === 1 ? 'y' : 'ies'}`); if (st.withBus) parts.push(`${buses} bus${buses === 1 ? '' : 'es'}`);
      st.msg = `MBTA Transit: ${parts.join(', ')} running, checked ${new Date(st.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
        + (map.getZoom() < BUS_ZOOM ? ' Zoom in to see buses.' : '')
        + ((store.get(KEY) || '').trim() ? '' : ' No MBTA key: using the free limit.') + (st.keyNote ? ' ' + st.keyNote : '');
    } else st.msg = 'MBTA Transit: loading\u2026';
    if (typeof app.updLegend === 'function') app.updLegend();
  }

  // ---------- asking the MBTA ----------
  function url(withBus) {
    const q = new URLSearchParams({ 'filter[route_type]': withBus ? '0,1,2,3,4' : '0,1,2,4', include: 'route,stop',
      'fields[vehicle]': 'bearing,current_status,direction_id,label,latitude,longitude,updated_at',
      'fields[route]': 'color,text_color,short_name,long_name,type,direction_names,direction_destinations', 'fields[stop]': 'name' });
    return `${API}?${q.toString()}`;
  }
  async function ask(withBus, key) {
    // the key rides in a header (the MBTA allows it from any site), never in the address
    const r = await fetch(url(withBus), key ? { cache: 'no-store', headers: { 'x-api-key': key } } : { cache: 'no-store' });
    return r;
  }
  async function load(force) {
    if (!st.on || !allowed() || st.busy) return;
    if (!force && document.hidden) return;
    if (!inArea()) { if (st.list.length) { st.list = []; render(); } else paintMsg(); return; }
    st.busy = true; st.tried = Date.now(); const seq = ++st.seq, withBus = map.getZoom() >= BUS_ZOOM, key = (store.get(KEY) || '').trim();
    let j = null, err = '', note = '';
    try {
      let r = await ask(withBus, key);
      if (key && (r.status === 401 || r.status === 403 || r.status === 400)) {
        note = r.status === 400 ? 'Your MBTA key is limited to other websites in the MBTA portal, so the free limit is in use. Add this map\u2019s address to the key there, or leave its websites blank.' : 'The MBTA turned your key down, so the free limit is in use. Check the key under MBTA Key.';
        r = await ask(withBus, '');
      }
      if (r.status === 429) { st.busyUntil = Date.now() + 60e3; err = key ? 'MBTA Transit: the MBTA says this key asked too often. Trying again in a minute.' : 'MBTA Transit: the free limit is used up for this minute. Trying again in a minute; a free MBTA key of your own (MBTA Key) raises the limit.'; }
      else if (!r.ok) err = 'MBTA Transit: the MBTA didn\u2019t answer just now. Trying again shortly.';
      else { j = await r.json(); if (!j || !Array.isArray(j.data)) { j = null; err = 'MBTA Transit: the MBTA sent something this map can\u2019t read.'; } }
    } catch { err = 'MBTA Transit wouldn\u2019t load here. Check your signal; it tries again shortly.'; }
    st.busy = false;
    if (seq !== st.seq || !st.on) return;
    st.keyNote = note;
    if (!j) { st.err = err; st.at = st.at || 0; paintMsg(); return; }
    st.err = '';
    if (Object.keys(st.stops).length > 3000) st.stops = Object.create(null);   // review fix: trim before adding, so open cards keep their stop
    (j.included || []).forEach(x => { if (x.type === 'route') st.routes[x.id] = routeOf(x); else if (x.type === 'stop' && x.attributes) st.stops[x.id] = String(x.attributes.name || '').slice(0, 80); });
    st.list = j.data.map(vehOf).filter(Boolean); st.withBus = withBus; st.at = Date.now();
    render(); soon();   // zoomed in while this ask was out: ask again for the buses
  }
  // timed from the last ask, answered or not, so a failed ask isn't repeated any sooner
  function tick() { if (st.on && allowed() && !document.hidden && inArea() && Date.now() - (st.tried || 0) >= EVERY() - 500) load(); }

  // ---------- on, off, and where it shows ----------
  function apply() {
    const show = st.on && allowed();
    if (show) { cluster(); if (!map.hasLayer(group)) group.addTo(map); }
    else map.removeLayer(group);
    btn.hidden = keyBtn.hidden = !allowed();
  }
  function setOn(on, say) {
    st.on = !!on; store.set(ON, st.on ? '1' : '0'); clearInterval(st.timer); st.timer = null;
    if (st.on) { apply(); st.at = 0; st.err = ''; load(true); st.timer = setInterval(tick, 5000); }
    else { st.seq++; clearTimeout(st.soonT); st.list = []; render(); group.clearLayers(); marks.clear(); st.msg = ''; st.err = ''; st.at = 0; apply(); }
    btn.setAttribute('aria-pressed', String(st.on)); paintMsg();
    if (typeof app.updLegend === 'function') app.updLegend();
    if (say) toast(st.on ? (inArea() ? 'MBTA Transit on: live trains and ferries. Zoom in for buses.' : 'MBTA Transit on. Move the map to the Boston area to see it.') : 'MBTA Transit off', 3000);
  }
  // zooming or panning: show or hide buses right away from what's in hand; ask again when buses are needed and weren't asked for
  const needNow = () => st.on && allowed() && inArea() && Date.now() >= (st.busyUntil || 0) && ((map.getZoom() >= BUS_ZOOM && !st.withBus) || (!st.at && !st.err));   // review fix: no extra asks while refused or after a failed first ask
  // never two asks within 3 seconds (the free limit is 20 a minute): a quick zoom waits for the gap, then asks once
  function soon() {
    clearTimeout(st.soonT); if (!needNow()) return;
    const wait = 5000 - (Date.now() - (st.tried || 0));
    st.soonT = setTimeout(() => { if (needNow() && !st.busy) load(true); }, Math.max(0, wait));
  }
  map.on('moveend', () => { if (!st.on || !allowed()) return; render(); soon(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && st.on && Date.now() - (st.tried || 0) >= EVERY()) load(); });
  document.addEventListener('mapthis316:map', () => setTimeout(() => { apply(); if (!allowed()) { st.list = []; render(); } else if (st.on && !st.list.length) soon(); }, 0));

  // ---------- the switch and its key row (Layers > Transit) ----------
  const TICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#1a1a1a"/><path d="M6.5 7.5h11M12 7.5V18" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'mbtaBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true">${TICON}</span>MBTA Transit`
    + '<small class="mh">Live Boston-area trains, buses and ferries in each line\u2019s colour, pointing the way they\u2019re going. Buses show when zoomed in. Tap one for where it\u2019s headed.</small>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const keyBtn = document.createElement('button');
  keyBtn.type = 'button'; keyBtn.id = 'mbtaKeyBtn'; keyBtn.className = 'shset';
  keyBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="8" cy="12" r="4" stroke="#1a73e8" stroke-width="2.2"/><path d="M12 12h9M18 12v3M21 12v2" stroke="#1a73e8" stroke-width="2.2" stroke-linecap="round"/></svg></span>MBTA Key'
    + '<small class="mh">Optional. Works without one at the MBTA\u2019s low free limit; your own free key, typed on this phone only, raises it.</small>';
  keyBtn.addEventListener('click', e => { e.stopPropagation(); keyBox(); });
  const legend = menu.querySelector('#legend');
  [btn, keyBtn].forEach(b => legend ? menu.insertBefore(b, legend) : menu.appendChild(b));

  async function keyBox() {
    if (!app.openDialog) return;
    const has = !!(store.get(KEY) || '').trim();
    const r = await app.openDialog(`<h2>MBTA Key</h2>
      <p class="hint">MBTA Transit works without a key, at the MBTA\u2019s low free limit (20 asks a minute for each phone). Each person can get their own free key to raise it: register on the MBTA\u2019s V3 API Portal, ask for a key there, and paste it here. A new key can take a day to arrive.</p>
      <label for="mbtaKey">MBTA Key</label><input type="text" id="mbtaKey" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${has ? 'A key is saved on this phone. Paste a new one to change it.' : 'Paste your key (optional)'}">
      <p class="hint mbta-link"><a href="${PORTAL}" target="_blank" rel="noopener">Get Your Free Key from the MBTA</a> (opens the MBTA\u2019s V3 API Portal)</p>
      <p class="hint">The key stays only on this phone, in this browser. It isn\u2019t part of the map\u2019s files, shares or plain backups, and there\u2019s no shared key in the app.</p>
      <p class="hint">In the portal, leave the key\u2019s allowed websites blank, or add this map\u2019s address, or the MBTA won\u2019t take it from here.</p>
      <div class="row">${has ? '<button value="del" class="bad">Remove Key</button>' : ''}<button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`);
    if (r === 'del') { store.set(KEY, ''); st.keyNote = ''; toast('MBTA key removed from this phone', 2600); if (st.on) load(true); return; }
    if (r !== 'ok') return;
    const v = ((document.getElementById('mbtaKey') || {}).value || '').trim();
    if (v) { store.set(KEY, v); st.keyNote = ''; toast('MBTA key saved on this phone', 2400); }
    if (st.on) load(true); else if (v) setOn(true, true);
  }

  const css = document.createElement('style');
  css.textContent = `
  .mbta-ic { background:none; border:0; }
  .mbta-v { display:block; line-height:0; filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.45)); }
  .marker-cluster.mbta-bubble div { width:30px; height:30px; margin:5px; font-size:13px; color:#fff; }
  .mbta-pop b { display:flex; align-items:center; gap:6px; }
  .mbta-pop .mbta-sw { flex:none; width:12px; height:12px; border-radius:50%; border:1.5px solid #fff; box-shadow:0 0 0 1px rgba(0,0,0,.35); }
  .mbta-pop .s { font-weight:600; }
  dialog .mbta-link a { font-weight:700; }`;
  document.head.appendChild(css);

  app.mbta = { setOn, load, keyBox, render, AREA, BUS_ZOOM, get on() { return st.on; }, get shown() { return st.on && allowed(); }, get msg() { return st.msg; }, get list() { return st.list.slice(); },
    get routes() { return st.routes; }, get marks() { return marks; }, get group() { return group; }, get at() { return st.at; } };
  apply();
  // live feeds start off unless Remember Live Feeds is on (MJ)
  if (store.get(ON) === '1' && keepFeeds() && allowed()) setOn(true, false);
  else { if (store.get(ON) === '1' && !keepFeeds()) store.set(ON, '0'); st.on = false; btn.setAttribute('aria-pressed', 'false'); }
})();
