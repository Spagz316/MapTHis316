// MapTHis316 add-on: New England Trucking Map tools.
// - Fuel range ring (on the New England Trucking Map and the main map): enter fuel left and miles per gallon, and a
//   circle shows how far that reaches from where you are. Straight-line distance, not road distance.
// - Share my spot (New England Trucking Map): one tap opens the phone's share sheet with your GPS coordinates and a
//   map link. Nothing is sent until you pick who gets it.
// - Last good exit (New England Trucking Map): warns before the last truck stop or service plaza ahead of a long
//   stretch with none. Uses the truck stops and plazas the trucking map already loads from OpenStreetMap. No keys.
(() => {
  const app = window.mapthis316;
  const openDialog = app.openDialog, confirmBox = app.confirmBox;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;   // Units in the three dots menu (settings stay stored in miles, gallons and mpg)
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const MI = 1609.344;
  const K = { gal: 'myMapFuelGal', mpg: 'myMapMpg', ring: 'myMapFuelRing', exit: 'myMapLastExit', gap: 'myMapGapMi' };
  const FUEL_KINDS = ['stop', 'plaza'];     // places on the trucking map that sell diesel
  const NEAR_ROUTE = 1.6 * 1000;           // a stop counts as on the route within about a mile of it
  const curMapNow = () => { return app.curMap || 'main'; };
  const truckMode = () => { return app.mode === 'truck'; };
  const fuelPois = () => { try { return typeof tkm !== 'undefined' ? tkm.pois.filter(p => FUEL_KINDS.includes(p.kind)) : []; } catch { return []; } };
  const miles = m => U.distTxt(m);   // miles or km, no unit
  const gapTxt = () => `${Math.round(U.fromMi(ex.gap))} ${U.du}`;   // the gap setting, kept in miles
  const num = (v, d) => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : d; };

  // ---------- GPS: one fix when asked; a watch only while Last good exit needs it ----------
  const gps = { ll: null, at: 0, acc: null, heading: null, speed: null, watch: null };
  function took(pos) {
    const c = pos.coords; gps.ll = L.latLng(c.latitude, c.longitude); gps.at = Date.now(); gps.acc = c.accuracy;
    gps.speed = typeof c.speed === 'number' ? c.speed : null;
    if (typeof c.heading === 'number' && !isNaN(c.heading) && (gps.speed == null || gps.speed > 2)) gps.heading = c.heading;
    exitCheck();
  }
  function fixNow(timeout = 10000) {
    return new Promise(res => {
      if (gps.ll && Date.now() - gps.at < 30000) { res(gps.ll); return; }
      if (!navigator.geolocation) { res(null); return; }
      try { navigator.geolocation.getCurrentPosition(p => { took(p); res(gps.ll); }, () => res(null), { enableHighAccuracy: true, maximumAge: 30000, timeout }); } catch { res(null); }
    });
  }
  map.on('locationfound', e => took({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy, speed: e.speed, heading: e.heading } }));
  function watchOn() {
    if (gps.watch != null || !navigator.geolocation) return;
    try { gps.watch = navigator.geolocation.watchPosition(took, e => { if (e && e.code === 1) watchOff(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); } catch { gps.watch = null; }
  }
  function watchOff() { if (gps.watch != null) { try { navigator.geolocation.clearWatch(gps.watch); } catch { } } gps.watch = null; }
  async function watchIfAllowed() {
    if (!(ex.on && curMapNow() === 'trk')) { watchOff(); return; }
    try { if (navigator.permissions && navigator.permissions.query && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') watchOn(); else if (app.whenLocationAllowed) app.whenLocationAllowed(watchIfAllowed); } catch { }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { gps.resume = gps.watch != null; watchOff(); } else if (gps.resume) { gps.resume = false; watchOn(); } });

  // ---------- fuel range ring ----------
  const fr = { layer: L.layerGroup(), center: null, miles: 0, fromGps: false };
  async function fuelDialog() {
    const g0s = store.get(K.gal) || '', fe = app.fuelEco && app.fuelEco.avg(truckMode() ? 'truck' : 'car'), mpg0 = fe || +(store.get(K.mpg) || (truckMode() ? '6.5' : '25'));
    const met = U.metric(), g0 = g0s && +g0s > 0 ? String(+U.volN(+g0s).toFixed(1)) : '', m0 = mpg0 > 0 ? U.econN(mpg0).toFixed(1) : '';
    const EW = met ? 'Liters per 100 km' : 'Miles per gallon';
    let r;
    if (typeof openDialog === 'function') {
      r = await openDialog(`<h2>Fuel Range</h2><p>Draws a circle of how far your fuel reaches from where you are. It\u2019s straight-line distance, not road ${U.duWord}, so plan to fuel well inside it.</p>
        <label for="frGal">Fuel left (${U.vuWord})</label><input type="number" id="frGal" inputmode="decimal" min="0" step="any" value="${esc(g0)}" placeholder="e.g. ${met ? 225 : 60}">
        <label for="frMpg">${EW}</label><input type="number" id="frMpg" inputmode="decimal" min="0" step="any" value="${esc(m0)}">
        <p class="hint">${fe ? `${EW} is your average from the fill-ups you logged.` : `${EW} is saved on this phone.`}</p>
        ${ecoPart()}
        <div class="row">${fr.center ? '<button value="clear" class="bad">Remove Ring</button>' : '<button value="cancel">Cancel</button>'}<button value="ok" class="go">Show Range</button></div>`, () => { const i = document.getElementById('frGal'); i && i.focus(); });
    } else r = 'ok';
    if (r === 'clear') { clearRing(); return; }
    if (r === 'log') { if (app.fuelEco) app.fuelEco.fillDialog(); return; }
    if (r !== 'ok') return;
    const gEl = document.getElementById('frGal'), mEl = document.getElementById('frMpg');
    const gal = U.toGal(num(gEl && gEl.value, 0)), mpg = U.toMpg(num(mEl && mEl.value, 0));
    if (!gal || !mpg) { toast(`Enter the fuel left and ${met ? 'litres per 100 km' : 'miles per gallon'}`, 3000); return; }
    store.set(K.gal, String(gal)); store.set(K.mpg, String(mpg));
    await drawRing(gal * mpg);
  }
  // Build I-1 (MJ, Dec 24): Fuel Economy lives here now: last tank and average MPG from your fill-ups, and Log Fill-Up
  function ecoPart() {
    const fe = app.fuelEco; if (!fe) return '';
    const v = truckMode() ? 'truck' : 'car', s = fe.stats(v), f = x => { const y = x == null ? null : U.econN(x); return y == null ? '--' : y >= 100 ? Math.round(y) : y.toFixed(1); };
    return `<div class="fr-eco"><h3>Fuel Economy (${v === 'truck' ? 'Truck' : 'Car'})</h3>
      <div class="fr-ec"><div><small>Last Tank</small><b>${f(s.last)}</b><span>${U.eu}</span></div><div><small>Average</small><b>${f(s.avg)}</b><span>${U.eu}</span></div></div>
      <p class="hint">${s.last == null ? `Log each fill-up. Your ${U.metric() ? 'L/100 km' : 'MPG'} shows after two full fill-ups, and then in the speed box too.` : `From ${s.tanks} tank${s.tanks === 1 ? '' : 's'} you logged. It shows in the speed box too.`}</p>
      <button value="log" class="fr-log">Log Fill-Up</button></div>`;
  }
  async function drawRing(rangeMi) {
    const ll = await fixNow(8000);
    fr.center = ll || map.getCenter(); fr.fromGps = !!ll; fr.miles = rangeMi;
    store.set(K.ring, JSON.stringify({ lat: fr.center.lat, lng: fr.center.lng, mi: rangeMi, gps: fr.fromGps, at: Date.now() }));
    renderRing(true);
    toast(`${Math.round(U.fromMi(rangeMi))} ${U.du} of fuel, straight line${fr.fromGps ? ' from where you are' : ' from the map center (no GPS fix)'}. Roads are longer than the ring shows.`, 5000);
  }
  function renderRing(fit) {
    fr.layer.clearLayers();
    if (!fr.center || curMapNow() === 'at') { if (map.hasLayer(fr.layer)) map.removeLayer(fr.layer); updButtons(); return; }
    const r = fr.miles * MI;
    L.circle(fr.center, { radius: r, color: '#000', weight: 7, opacity: .45, fill: false, interactive: false, pmIgnore: true, className: 'fr-case' }).addTo(fr.layer);
    const ring = L.circle(fr.center, { radius: r, color: '#00c853', weight: 4, opacity: 1, fillColor: '#00c853', fillOpacity: .06, pmIgnore: true, className: 'fr-ring' }).addTo(fr.layer);
    ring.bindPopup(() => { const d = document.createElement('div'); d.className = 'pop'; d.innerHTML = `<b>Fuel range: about ${Math.round(U.fromMi(fr.miles))} ${U.du}</b><p>Straight-line distance from ${fr.fromGps ? 'where you were' : 'the map center'} when you drew it. Road distances are longer, often by a fifth or more, so plan to fuel well inside the ring. It doesn\u2019t shrink as you drive: redraw it with what\u2019s left.</p><div class="row"><button type="button" data-fr="redo">Update</button><button type="button" data-fr="clear" class="bad">Remove</button></div>`;
      d.addEventListener('click', e => { const b = e.target.closest('[data-fr]'); if (!b) return; map.closePopup(); b.dataset.fr === 'clear' ? clearRing() : fuelDialog(); }); return d; });
    const top = L.latLng(fr.center.lat + (r / 111320), fr.center.lng);
    L.marker(top, { icon: L.divIcon({ className: '', iconSize: [120, 22], iconAnchor: [60, 11], html: `<span class="frtag">\u26fd ${Math.round(U.fromMi(fr.miles))} ${U.du}, straight line</span>` }), interactive: false, keyboard: false, pmIgnore: true }).addTo(fr.layer);
    L.circleMarker(fr.center, { radius: 5, color: '#000', weight: 2, fillColor: '#00c853', fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(fr.layer);
    if (!map.hasLayer(fr.layer)) fr.layer.addTo(map);
    if (fit) map.fitBounds(ring.getBounds(), { padding: [30, 30] });
    updButtons();
  }
  function clearRing() { fr.center = null; store.set(K.ring, ''); renderRing(false); toast('Fuel range ring removed', 2000); }
  try { const s = JSON.parse(store.get(K.ring) || 'null'); if (s && s.mi && Date.now() - s.at < 24 * 3600e3) { fr.center = L.latLng(s.lat, s.lng); fr.miles = s.mi; fr.fromGps = !!s.gps; } } catch { }

  // ---------- share my spot ----------
  async function shareSpot() {
    toast('Getting your GPS position\u2026', 2000);
    const ll = await fixNow(12000);
    if (!ll) { toast('No GPS fix, so there\u2019s nothing to share yet. Check that location is allowed for this page.', 4500); return; }
    const pv = window.mapthis316 && window.mapthis316.privacy; if (pv && pv.blocked(ll)) return;   // Ghost Mode and Home Zones
    const lat = ll.lat.toFixed(5), lng = ll.lng.toFixed(5);
    // MJ (Dec 24): plain coordinates and an OpenStreetMap link, with the Plus Code as an extra line; no Google link
    const url = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
    const acc = gps.acc ? ` (\u00b1 ${U.len(gps.acc)})` : '';
    const lc = app.liveCoords, pc = lc && lc.plus ? lc.plus(ll.lat, ll.lng) : '';
    const text = `My location: ${lat}, ${lng}${acc}${pc ? `\nPlus Code: ${pc}` : ''}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'My location', text, url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    if (app.copyText) app.copyText(`${text}\n${url}`, 'Location and map link copied. Paste it to dispatch.');
    else toast(`${text} ${url}`, 6000);
  }

  // ---------- last good exit ----------
  const ex = { on: store.get(K.exit) !== '0', gap: num(store.get(K.gap), 50), route: null, cum: null, alerts: [], layer: L.layerGroup(), warned: new Set(), banner: null, ahead: null };
  function cumDist(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + pts[i - 1].distanceTo(pts[i])); return c; }
  // fuel stops near the route, with their route mile, sorted along the route
  function stopsOnRoute(pts, cum, pois) {
    const step = Math.max(1, Math.floor(pts.length / 3000));
    const b0 = L.latLngBounds(pts), dl = 0.025;   // widen by about 2 km so a straight north-south or east-west route still finds stops beside it
    const b = L.latLngBounds([b0.getSouth() - dl, b0.getWest() - dl / Math.cos(b0.getCenter().lat * Math.PI / 180)], [b0.getNorth() + dl, b0.getEast() + dl / Math.cos(b0.getCenter().lat * Math.PI / 180)]);
    const out = [];
    pois.forEach(p => {
      const ll = L.latLng(p.lat, p.lng); if (!b.contains(ll)) return;
      let bd = Infinity, bi = 0;
      for (let i = 0; i < pts.length; i += step) { const d = pts[i].distanceTo(ll); if (d < bd) { bd = d; bi = i; } }
      if (bd <= NEAR_ROUTE) out.push({ p, d: cum[bi], off: bd });
    });
    return out.sort((a, c) => a.d - c.d);
  }
  // each stop that is followed by at least `gapMi` miles of route with no other fuel stop
  function findGaps(stops, total, gapMi) {
    const gap = gapMi * MI, out = [];
    for (let k = 0; k < stops.length; k++) {
      const nextD = k + 1 < stops.length ? stops[k + 1].d : total, len = nextD - stops[k].d;
      if (len >= gap) out.push({ stop: stops[k], len, toEnd: k + 1 >= stops.length, next: stops[k + 1] || null });
    }
    const firstGap = stops.length ? stops[0].d : total;
    return { alerts: out, startGap: firstGap >= gap ? firstGap : 0 };
  }
  function analyse() {
    ex.alerts = []; ex.startGap = 0; ex.warned.clear(); ex.layer.clearLayers(); hideBanner();
    if (!ex.on || curMapNow() !== 'trk' || !ex.route) { renderExitBox(); return; }
    const pois = fuelPois();
    if (!pois.length) { renderExitBox('The trucking map\u2019s truck stops are still loading.'); return; }
    const stops = stopsOnRoute(ex.route, ex.cum, pois);
    const g = findGaps(stops, ex.cum[ex.cum.length - 1], ex.gap);
    ex.alerts = g.alerts; ex.startGap = g.startGap; ex.stopsOnRoute = stops.length;
    ex.alerts.forEach(a => {
      L.marker([a.stop.p.lat, a.stop.p.lng], { icon: L.divIcon({ className: '', iconSize: [150, 26], iconAnchor: [75, 40], html: `<span class="lgetag">Last stop for ${miles(a.len)} ${U.du}</span>` }), keyboard: false, pmIgnore: true, zIndexOffset: 600,
        title: `Last good exit: ${a.stop.p.name}` }).bindPopup(() => popup(a)).addTo(ex.layer);
      L.circleMarker([a.stop.p.lat, a.stop.p.lng], { radius: 15, color: '#000', weight: 3, fill: false, interactive: false, pmIgnore: true, className: 'lge-ring' }).addTo(ex.layer);
    });
    if (!map.hasLayer(ex.layer)) ex.layer.addTo(map);
    renderExitBox();
  }
  function popup(a) {
    const d = document.createElement('div'); d.className = 'pop';
    d.innerHTML = `<b>Last good exit: ${esc(a.stop.p.name || 'Truck stop')}</b><p>No truck stop or service plaza on the route for the next ${miles(a.len)} ${U.du}${a.toEnd ? ', to the end of the route' : ''}. ${U.duOne} ${miles(a.stop.d)} of the route.</p><p class="n">From OpenStreetMap, so a stop may be missing. Your gap setting is ${gapTxt()}.</p>`;
    return d;
  }
  function renderExitBox(msg) {
    const box = document.getElementById('lgeBox'); if (!box) return;
    box.hidden = !ex.on || curMapNow() !== 'trk' || !ex.route;
    const p = box.querySelector('.msg'), ol = box.querySelector('ol');
    box.querySelector('.gh small').textContent = `gaps of ${gapTxt()} or more`;
    if (msg) { p.textContent = msg; ol.innerHTML = ''; return; }
    const lines = [];
    if (ex.startGap) lines.push(`<li><b>From the Start</b> \u00b7 no truck stop for the first ${miles(ex.startGap)} ${U.du}. Fuel before you leave.</li>`);
    ex.alerts.forEach((a, k) => lines.push(`<li><button type="button" data-a="${k}"><b>${U.duOne} ${miles(a.stop.d)}: ${esc(a.stop.p.name || 'Truck stop')}</b> \u00b7 then none for ${miles(a.len)} ${U.du}${a.toEnd ? ' (to the end)' : ''}</button></li>`));
    p.textContent = lines.length ? `${ex.stopsOnRoute} truck stop${ex.stopsOnRoute === 1 ? '' : 's'} or plazas on this route.` : `No gaps of ${gapTxt()} or more between truck stops on this route.`;
    ol.innerHTML = lines.join('');
  }
  function placeExitBox() {
    if (document.getElementById('lgeBox')) return;
    const after = document.getElementById('gradeBox') || document.getElementById('rchkBox'); if (!after) return;
    const box = document.createElement('div'); box.id = 'lgeBox'; box.hidden = true;
    box.innerHTML = '<p class="gh">Last good exit <small></small></p><p class="msg"></p><ol></ol>';
    after.parentNode.insertBefore(box, after.nextSibling);
    box.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = ex.alerts[+b.dataset.a]; if (a) { map.setView([a.stop.p.lat, a.stop.p.lng], Math.max(map.getZoom(), 13)); } });
  }
  // the picked route line is drawn with the class mt-rt-sel (see drawRoutes in index.html)
  const isSel = l => l instanceof L.Polyline && /\bmt-rt-sel\b/.test((l.options && l.options.className) || '');
  map.on('layeradd', e => {
    if (!isSel(e.layer)) return;
    const ll = e.layer.getLatLngs(), flat = (Array.isArray(ll[0]) ? ll.flat() : ll).map(p => L.latLng(p));
    ex.route = flat; ex.cum = cumDist(flat); analyse();
  });
  map.on('layerremove', e => {
    if (!isSel(e.layer)) return;
    setTimeout(() => { let still = false; map.eachLayer(x => { if (isSel(x)) still = true; }); if (!still) { ex.route = null; analyse(); } }, 0);
  });

  // heads-up while driving
  const bearing = (a, b) => { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return (Math.atan2(y, x) / r + 360) % 360; };
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  function exitCheck() {
    if (!ex.on || curMapNow() !== 'trk' || !gps.ll) { hideBanner(); return; }
    if (ex.route) {
      let bi = 0, bd = Infinity; const step = Math.max(1, Math.floor(ex.route.length / 4000));
      for (let i = 0; i < ex.route.length; i += step) { const d = ex.route[i].distanceTo(gps.ll); if (d < bd) { bd = d; bi = i; } }
      if (bd > 400) { hideBanner(); return; }
      const here = ex.cum[bi];
      const a = ex.alerts.find(x => x.stop.d >= here - 200 && x.stop.d - here <= 15 * MI);
      if (!a) { hideBanner(); return; }
      const away = Math.max(0, a.stop.d - here);
      showBanner(`Last truck stop for ${miles(a.len)} ${U.du}: ${a.stop.p.name || 'truck stop'}, ${away < 0.3 * MI ? 'here' : 'in ' + miles(away) + ' ' + U.du}`);
      warnOnce('r' + ex.alerts.indexOf(a), `Last good exit: ${a.stop.p.name || 'truck stop'}. Nothing for ${miles(a.len)} ${U.du} after it.`);
      return;
    }
    // no route: look ahead in the direction you're driving (straight line, approximate)
    if (gps.heading == null) { hideBanner(); return; }
    const pois = fuelPois(); if (!pois.length) { hideBanner(); return; }
    const gap = ex.gap * MI, h = gps.heading;
    const ahead = pois.map(p => { const ll = L.latLng(p.lat, p.lng); return { p, ll, d: gps.ll.distanceTo(ll), b: bearing(gps.ll, ll) }; })
      .filter(x => x.d > 150 && x.d < gap * 1.5 && angDiff(x.b, h) <= 30).sort((a, b) => a.d - b.d);
    const next = ahead[0];
    if (!next) { showBanner(`No truck stop within about ${gapTxt()} ahead in this direction`); warnOnce('none' + Math.round(h / 45), `No truck stop within about ${gapTxt()} ahead in this direction.`); return; }
    if (next.d > 15 * MI) { hideBanner(); return; }
    const beyond = ahead.find(x => x !== next && next.ll.distanceTo(x.ll) < gap && angDiff(bearing(next.ll, x.ll), h) <= 35);
    if (beyond) { hideBanner(); return; }
    showBanner(`Last truck stop for about ${Math.round(U.fromMi(ex.gap))}+ ${U.du} this way: ${next.p.name || 'truck stop'}, ${miles(next.d)} ${U.du}`);
    warnOnce('h' + next.p.lat + next.p.lng, `Last good exit ahead: ${next.p.name || 'truck stop'}, ${miles(next.d)} ${U.du}.`);
  }
  function warnOnce(key, msg) { if (ex.warned.has(key)) return; ex.warned.add(key); toast(msg, 5000); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch { } }
  function showBanner(text) {
    if (!ex.banner) { ex.banner = document.createElement('div'); ex.banner.id = 'exitBanner'; ex.banner.setAttribute('role', 'status'); document.body.appendChild(ex.banner); }
    ex.banner.textContent = '\u26fd ' + text; ex.banner.hidden = false;
  }
  function hideBanner() { if (ex.banner) ex.banner.hidden = true; }
  async function exitSettings() {
    if (typeof openDialog !== 'function') return;
    const r = await openDialog(`<h2>Last Good Exit</h2><p>Warns before the last truck stop or service plaza ahead of a long stretch with none. With a route picked it follows the route. Without one it looks ahead in the direction you\u2019re driving, which is rougher.</p>
      <label><input type="checkbox" id="lgeOn" ${ex.on ? 'checked' : ''}> Warn me</label>
      <label for="lgeGap">Warn when the next truck stop is this far or more (${U.duWord})</label><input type="number" id="lgeGap" inputmode="numeric" min="${U.metric() ? 15 : 10}" max="${U.metric() ? 480 : 300}" step="5" value="${Math.round(U.fromMi(ex.gap))}">
      <p class="hint">Truck stops and plazas come from OpenStreetMap, so a few may be missing. Rest areas and weigh stations don\u2019t count because they don\u2019t sell fuel.</p>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`);
    if (r !== 'ok') return;
    ex.on = !!(document.getElementById('lgeOn') || {}).checked; { const typed = num((document.getElementById('lgeGap') || {}).value, 0); ex.gap = typed ? Math.min(300, Math.max(10, U.metric() ? +U.toMi(typed).toFixed(2) : Math.round(typed))) : ex.gap; }
    store.set(K.exit, ex.on ? '1' : '0'); store.set(K.gap, String(ex.gap));
    analyse(); updButtons(); watchIfAllowed(); exitCheck();
    toast(ex.on ? `Last good exit on: warns before gaps of ${gapTxt()} or more` : 'Last good exit off', 3000);
  }

  // ---------- the New England Trucking Map panel ----------
  const panel = document.createElement('div');
  panel.id = 'trkTools'; panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', 'New England Trucking Map');
  panel.innerHTML = `<p class="tt-h">New England Trucking Map</p>
    <button type="button" id="ttFuel"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="#00c853" stroke-width="2.6"/><path d="M9 16V8h4v8M9 11h4M13 9l2 1.5V15" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span>Fuel Range</span></button>
    <button type="button" id="ttShare"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 22s7-7.2 7-12.5A7 7 0 0 0 5 9.5C5 14.8 12 22 12 22Z" fill="#d93025"/><circle cx="12" cy="9.5" r="2.6" fill="#fff"/></svg><span>Share My Spot</span></button>
    <button type="button" id="ttExit" aria-pressed="false"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2" fill="#1b5e20"/><path d="M8 14V8h4M8 11h3M14 8l3 3-3 3" fill="none" stroke="#fff" stroke-width="1.7"/><path d="M12 17v4" stroke="currentColor" stroke-width="2"/></svg><span>Last Good Exit</span></button>`;
  document.body.appendChild(panel);
  L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);
  // MJ (Dec 20): the trucking tools look exactly like the tools bar beside them: same width, same length, icon over
  // label, same sizes. Only this bar changes; it copies the tools bar's measurements, so the tools bar is untouched.
  // MJ (Dec 20): "The toolbar should look the same for all maps." The orange badge made this column look different, so it's gone;
  // the map's name pill at the top already says which map this is.
  const lookSeen = {};
  function matchDock() {
    const dock = document.querySelector('.dock');
    if (panel.hidden || !dock || getComputedStyle(panel).display === 'none') return;
    const dr = dock.getBoundingClientRect(); if (!dr.width || !dr.height) return;
    const b = [...dock.querySelectorAll(':scope > button')].find(x => x.offsetParent !== null && x.id !== 'csClose' && x.id !== 'csTools');
    const bs = b ? getComputedStyle(b) : null, ps = panel.style;
    const set = (k, v) => { if (ps.getPropertyValue(k) !== v) ps.setProperty(k, v); };
    set('top', Math.round(dr.top) + 'px'); set('bottom', 'auto'); set('left', Math.round(dr.right + 8) + 'px');
    set('width', Math.round(dr.width) + 'px'); set('height', Math.round(dr.height) + 'px');
    if (bs) { set('--tt-bw', bs.width); set('--tt-bh', bs.height); }
    // MJ (Dec 21, again Dec 23): the letters must match the toolbox. The text size is no longer copied from the toolbox:
    // with the phone's larger text setting, the Android app reads back the already enlarged size and enlarged it a
    // second time. Both columns now take their size from the same CSS (menu-fit.js values), so the phone's setting
    // enlarges them alike.
    // same look as the tools bar: its background, trim, corners, shadow and padding, and its buttons' text and corners
    // (written only when the tools bar's own value changes, so the 2-second check costs nothing while it's steady: battery)
    const ds = getComputedStyle(dock);
    for (const k of ['background-color', 'border-top', 'border-right', 'border-bottom', 'border-left', 'outline', 'outline-offset', 'box-shadow', 'border-radius', 'padding']) { const v = ds.getPropertyValue(k); if (lookSeen['p:' + k] !== v) { lookSeen['p:' + k] = v; ps.setProperty(k, v); } }
    if (bs) for (const x of panel.querySelectorAll(':scope > button')) { const xs = x.style;
      for (const k of ['color', 'font-family', 'font-weight', 'text-shadow', 'border-radius', 'padding']) { const v = bs.getPropertyValue(k); if (x.dataset['lk' + k.replace(/-/g, '')] !== v) { x.dataset['lk' + k.replace(/-/g, '')] = v; xs.setProperty(k, v); } } }
    // a word wider than the button (very large phone text): a step smaller, never split mid-word
    const fitKey = (bs ? bs.width : '') + '|' + innerWidth + '|' + panel.textContent;
    if (lookSeen.fit !== fitKey) { lookSeen.fit = fitKey; for (const x of panel.querySelectorAll(':scope > button')) {
      const sp = x.querySelector('span'); if (!sp) continue;
      const wide = () => { const w = x.clientWidth - 2; if (w <= 0) return false; const r = document.createRange(); const t = sp.firstChild; if (!t || t.nodeType !== 3) return false;
        let i = 0; for (const word of t.textContent.split(' ')) { r.setStart(t, i); r.setEnd(t, i + word.length); if (r.getBoundingClientRect().width > w) return true; i += word.length + 1; } return false; };
      x.classList.remove('tt-fit1', 'tt-fit2');
      if (wide()) { x.classList.add('tt-fit1'); if (wide()) { x.classList.remove('tt-fit1'); x.classList.add('tt-fit2'); } }
    } }
    // A to Z like the tools bar (MJ: everything is alphabetized)
    const btns = [...panel.querySelectorAll(':scope > button')];
    const name = x => x.dataset.az || (x.dataset.az = (x.textContent || x.getAttribute('aria-label') || '').trim().replace(/[:(].*$/, '').trim());   // first name it showed, so a live label doesn't make it jump
    const sorted = [...btns].sort((a, c) => name(a).localeCompare(name(c)));
    if (sorted.some((x, i) => x !== btns[i])) sorted.forEach(x => panel.appendChild(x));
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(matchDock).observe(document.querySelector('.dock') || document.body); else addEventListener('resize', matchDock);   // older WebViews
  new MutationObserver(() => requestAnimationFrame(matchDock)).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', matchDock);
  setInterval(() => { if (!document.hidden) matchDock(); }, 2000);
  panel.querySelector('#ttFuel').addEventListener('click', fuelDialog);
  panel.querySelector('#ttShare').addEventListener('click', shareSpot);
  panel.querySelector('#ttExit').addEventListener('click', exitSettings);
  function updButtons() {
    const m = curMapNow(), trk = m === 'trk';
    // MJ (Dec 19): Fuel range lives in Trip Planning in the layers menu, not on the map, so My Map has no panel
    panel.hidden = !trk;
    panel.classList.toggle('mainmap', !trk);
    panel.querySelector('#ttFuel').hidden = true;
    panel.querySelector('.tt-h').hidden = !trk;
    panel.querySelector('#ttShare').hidden = !trk;
    panel.querySelector('#ttExit').hidden = !trk;
    panel.querySelector('#ttExit').setAttribute('aria-pressed', ex.on);
    panel.querySelector('#ttExit span').textContent = ex.on ? `Last Good Exit: ${gapTxt()}` : 'Last Good Exit: Off';
    panel.querySelector('#ttFuel span').textContent = fr.center ? `Fuel Range: ${Math.round(U.fromMi(fr.miles))} ${U.du}` : 'Fuel Range';
    panel.querySelector('#ttFuel').setAttribute('aria-pressed', !!fr.center);
  }
  // follow map switches (main, New England Trucking Map, and the others)
  let lastMap = null, lastPois = -1;
  function tick() {
    const m = curMapNow(), n = fuelPois().length;
    if (m !== lastMap) {
      lastMap = m; renderRing(false); updButtons(); watchIfAllowed();
      if (m !== 'trk') { ex.layer.clearLayers(); hideBanner(); renderExitBox(); } else analyse();
    } else if (m === 'trk' && n !== lastPois && ex.route) analyse();
    lastPois = n;
  }
  document.addEventListener('mapthis316:map', () => setTimeout(tick, 0));
  setInterval(() => { if (!document.hidden) tick(); }, 4000);   // map switches announce themselves; this also notices the trucking places arriving
  U.on(() => { renderRing(false); updButtons(); if (curMapNow() === 'trk' && ex.route) analyse(); });

  const css = document.createElement('style');
  css.textContent = `
  #trkTools { position:absolute; z-index:999; left:10px; bottom:calc(178px + env(safe-area-inset-bottom)); display:flex; flex-direction:column; gap:4px; padding:6px;
    border-radius:14px; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); max-width:190px; }
  #trkTools[hidden], #trkTools [hidden] { display:none; }
  #trkTools .tt-h { margin:0 2px 2px; font:800 11px/1.2 system-ui, sans-serif; color:#e65100; text-transform:uppercase; letter-spacing:.3px; }
  #trkTools button { display:flex; align-items:center; gap:6px; border:0; border-radius:9px; padding:6px 8px; background:transparent; color:inherit; font:600 13.5px/1.2 system-ui, sans-serif; text-align:left; cursor:pointer; }
  #trkTools button[aria-pressed="true"] { background:rgba(0,200,83,.14); }
  #trkTools.mainmap { padding:3px; }
  /* the tools bar's look (MJ, Dec 20): a column the same width and length as the tools bar, icon over label */
  #trkTools { flex-direction:column; align-items:center; gap:1px; padding:5px; max-width:none; box-sizing:border-box; overflow-y:auto; scrollbar-width:none; border-radius:16px; }
  #trkTools::-webkit-scrollbar { display:none; }
  #trkTools .tt-h { display:none !important; }
  #trkTools button { flex:none; flex-direction:column; justify-content:center; align-items:center; text-align:center; gap:3px; width:var(--tt-bw, 52px); min-height:var(--tt-bh, 54px);
    padding:4px 1px; border-radius:12px; font:700 13px/normal system-ui, sans-serif; color:var(--ink, #202124); overflow-wrap:normal; word-break:normal; hyphens:manual; }
  /* same sizes as the toolbox (menu-fit.js), so both grow alike with the phone's text size; words never split mid-word */
  @media (max-width: 420px) { #trkTools > button { font-size:11.5px; letter-spacing:-.15px; } }
  @media (max-width: 370px) { #trkTools > button { font-size:11px; } }
  #trkTools > button.tt-fit1 { font-size:10px; letter-spacing:-.2px; } #trkTools > button.tt-fit2 { font-size:9px; letter-spacing:-.25px; }
  #trkTools button svg { width:22px; height:22px; flex:none; }
  .frtag, .lgetag { display:inline-block; padding:2px 7px; border-radius:6px; font:800 12px/1.2 system-ui, sans-serif; white-space:nowrap; border:2px solid #000; box-shadow:0 1px 3px rgba(0,0,0,.5); }
  .frtag { background:#00c853; color:#000; }
  .fr-eco { margin:10px 0 6px; padding:8px 12px 10px; border-radius:14px; outline:2px solid #1a73e8; outline-offset:-2px; }
  .fr-eco h3 { margin:2px 0 6px; font-size:15px; color:#188038; } body.dark .fr-eco h3 { color:#81c995; } body.dark .fr-eco { outline-color:#8ab4f8; }
  .fr-ec { display:grid; grid-template-columns:1fr 1fr; gap:8px; text-align:center; }
  .fr-ec small { display:block; font-size:12px; color:var(--muted, #5f6368); } .fr-ec b { font-size:22px; } .fr-ec span { margin-left:4px; font-size:12px; }
  .fr-eco .hint { margin:6px 0 8px; } .fr-log { width:100%; min-height:42px; border-radius:21px; border:0; background:#188038; color:#fff; font-weight:700; }
  .lgetag { background:#e65100; color:#fff; }
  #exitBanner { position:absolute; z-index:1001; left:50%; transform:translateX(-50%); top:calc(116px + env(safe-area-inset-top)); max-width:calc(100% - 120px);
    padding:8px 14px; border-radius:12px; background:#e65100; color:#fff; border:2px solid #000; font:800 15px/1.25 system-ui, sans-serif; box-shadow:0 2px 8px rgba(0,0,0,.45); text-align:center; }
  #exitBanner[hidden] { display:none; }
  #lgeBox { margin:8px 0; } #lgeBox[hidden] { display:none; }
  #lgeBox .gh { margin:0 0 2px; font-weight:700; font-size:14px; } #lgeBox .gh small { font-weight:400; color:var(--muted, #5f6368); }
  #lgeBox .msg { font-size:13px; color:var(--muted, #5f6368); margin:2px 0; }
  #lgeBox ol { margin:4px 0 0; padding:0; list-style:none; font-size:13.5px; }
  #lgeBox li { padding:6px 2px; border-bottom:1px solid var(--line, #dadce0); }
  #lgeBox li button { width:100%; text-align:left; border:0; background:none; padding:0; font:inherit; color:inherit; }
  body.mt3d .frtag, body.mt3d .lgetag { transform:rotate(var(--mt-h, 0deg)); }
  body.hivis #trkTools { border:2px solid #000; background:#fff; color:#000; }
  body.dark.hivis #trkTools { background:#262626; color:#fff; border-color:#00e5ff; }
  body.dark.hivis #trkTools .tt-h { color:#ffab40; }
  body.dark.hivis path.fr-ring { stroke:#00e676; }
  body.dark.hivis .frtag { background:#00e676; box-shadow:0 0 0 1.5px #000, 0 0 9px rgba(255,255,255,.55); }
  body.dark.hivis .lgetag { background:#ff6d00; box-shadow:0 0 0 1.5px #000, 0 0 9px rgba(255,255,255,.55); }
  body.dark.hivis path.lge-ring { stroke:#fff; }
  body.dark #lgeBox li { border-bottom-color:#3c4043; }
  `;
  document.head.appendChild(css);

  placeExitBox(); tick();
  app.trucking = { fuel: fr, exit: ex, gps, drawRing, clearRing, shareSpot, findGaps, stopsOnRoute, cumDist, analyse, exitCheck, fuelDialog, exitSettings, took, tick };
})();
