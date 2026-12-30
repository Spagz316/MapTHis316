// MapTHis316 add-on: geofence places. You put a ring around a spot you go to (a shipper's dock, a yard, home) and the
// map notices when you roll in and out.
// - One list of places for the whole app (myMapPlaces). Each place is tagged Trucking, Personal or Both: Trucking places
//   show and are watched only on the New England Trucking Map, Personal ones only on My Map, Both on both, so a spot
//   like home is marked once.
// - Add one with the Geofence button on a pin's pop-up (saved pins, dropped pins, search results, My location, a
//   Radius circle), or from "Geofence places" in the layers menu (Places group). Edit or delete it from its ring.
// - Arriving takes two GPS fixes in a row inside the ring; leaving takes two fixes in a row outside 1.25 times the ring,
//   so GPS wobble at the edge doesn't log you in and out. Every time comes from the GPS fix itself, so fixes the Android
//   app stored while the screen was off land at the right time when they're played back.
// - Trucking places can run a detention clock: it counts from arrival, and detention is the time inside past the free
//   time (2 hours unless you change it). A small pill shows it while you're inside, on the trucking map only.
// - Each visit is kept (Place visits, with a CSV export). Everything stays on this phone and nothing is sent anywhere.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const openDialog = app.openDialog, confirmBox = app.confirmBox;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapPlaces', VKEY = 'myMapPlaceVisits', ON_KEY = 'myMapPlacesOn';
  // Build 139 (MJ's Build 9 tweak): ring sizes (Build 141: 20 m to 1,000 m per the plan), and a colour per ring from a small palette.
  // Places saved before keep their size (even under 100 m) and their tag colour until you pick another.
  const R_MIN = 20, R_MAX = 1000, R_KEEP = 5000, R_DEF = 150,   // Build 141: back to MJ's planned 20 m to 1,000 m (Dec 21); rings saved bigger in v139 keep their size
  FREE_DEF = 120, OUT_K = 1.25;
  const SIZES = [20, 50, 100, 250, 500, 1000];
  // the tag colour first, then A to Z
  const COLORS = [['', 'Tag Color'], ['#1565c0', 'Blue'], ['#6d4c41', 'Brown'], ['#2e7d32', 'Green'], ['#e65100', 'Orange'], ['#ad1457', 'Pink'], ['#6a1b9a', 'Purple'], ['#c62828', 'Red'], ['#00838f', 'Teal']];
  const okColor = c => COLORS.some(([v]) => v && v === c) ? c : '';
  const TAGS = { trucking: 'Trucking', personal: 'Personal', both: 'Both' };
  const TAG_MAPS = { trucking: ['trk'], personal: ['main'], both: ['main', 'trk'] };
  const curMapNow = () => app.curMap || 'main';
  const onMapFor = (p, m = curMapNow()) => (TAG_MAPS[p.tag] || []).includes(m);
  const FT = 3.28084;

  // ---------- data ----------
  // every place is checked as it loads, so a doctored backup can't put code into the page (security review, Dec 20)
  const cleanPlace = p => p && typeof p === 'object' && isFinite(+p.lat) && isFinite(+p.lng) ? Object.assign(p, { id: p.id != null && String(p.id) ? String(p.id) : 'p' + Math.random().toString(36).slice(2, 8), tag: TAGS[p.tag] ? p.tag : 'personal', r: Math.round(Math.min(R_KEEP, Math.max(R_MIN, +p.r || R_DEF))), color: okColor(p.color) || undefined, lat: +p.lat, lng: +p.lng, name: String(p.name || 'Place').slice(0, 120) }) : null;
  const db = (() => { try { const o = JSON.parse(store.get(KEY) || 'null'); if (o && Array.isArray(o.places)) { o.places = o.places.map(cleanPlace).filter(Boolean); o.open = o.open && typeof o.open === 'object' ? o.open : {}; return o; } } catch { } return { places: [], open: {} }; })();
  let visits = (() => { try { const a = JSON.parse(store.get(VKEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } })();
  const save = () => store.set(KEY, JSON.stringify(db));
  const saveVisits = () => store.set(VKEY, JSON.stringify(visits));
  const st = { on: store.get(ON_KEY) !== '0', layer: L.layerGroup([], { pmIgnore: true }), watch: null, resume: false, lastT: 0,
    cand: {}, hold: {}, fired: new Map(), tick: null, lastEvent: null };
  const byId = id => db.places.find(p => p.id === id);
  const active = (m = curMapNow()) => db.places.filter(p => onMapFor(p, m));
  const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clampR = r => Math.round(Math.min(R_KEEP, Math.max(R_MIN, +r || R_DEF)));

  // ---------- text helpers ----------
  const dur = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} m` : `${Math.floor(m / 60)} h ${m % 60} m`; };
  const durMin = m => dur(m * 60000);
  const tm = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const dy = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const ringTxt = r => r >= 1000 ? (window.MT_UNITS.metric() ? `${+(r / 1000).toFixed(2)} km` : `${+(r / 1000).toFixed(2)} km (${+(r / 1609.344).toFixed(1)} mi)`)
    : window.MT_UNITS.metric() ? `${r} m` : `${r} m (${Math.round(r * FT).toLocaleString()} ft)`;   // Units in the three dots menu
  // the size buttons in the app's units: 330 ft, 0.6 mi... or 100 m, 1 km...
  const sizeTxt = r => window.MT_UNITS.metric() ? (r >= 1000 ? `${r / 1000} km` : `${r} m`) : (r < 400 ? `${Math.round(r * FT / 10) * 10} ft` : `${+(r / 1609.344).toFixed(1)} mi`);
  const freeTxt = m => m % 60 ? durMin(m) : `${m / 60} h`;
  const hasDet = p => p.tag !== 'personal' && p.det !== false;

  // ---------- sound (a soft two-note chime: up when you arrive, down when you leave) ----------
  let actx = null;
  function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { } }
  document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  function chime(up) {
    try {
      unlockAudio(); if (!actx) return;
      (up ? [[660, 0], [880, 0.16]] : [[880, 0], [660, 0.16]]).forEach(([f, t]) => {
        const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.18, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.3);
        o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.35);
      });
    } catch { }
    try { navigator.vibrate && navigator.vibrate(up ? [90] : [60, 60, 60]); } catch { }
  }

  // ---------- the phone already told you (Android notification while the screen was off) ----------
  document.addEventListener('mapthis316:bgfired', e => {
    const ids = e && e.detail && e.detail.ids; if (!Array.isArray(ids)) return;
    const now = Date.now();
    ids.forEach(id => { if (typeof id === 'string' && id.startsWith('place:')) st.fired.set(id, now); });
  });
  function alreadyTold(id) {
    const now = Date.now();
    st.fired.forEach((t, k) => { if (now - t > 6 * 3600e3) st.fired.delete(k); });
    if (st.fired.has(id)) { st.fired.delete(id); return true; }
    return false;
  }

  // ---------- arrive and leave ----------
  function announce(p, inside, t) {
    const id = `place:${p.id}:${inside ? 'in' : 'out'}`;
    st.lastEvent = { id, t, silent: false };
    // replayed fixes (screen was off): record only. Already shown by the phone: don't repeat it.
    if (app.replaying === true || alreadyTold(id) || document.visibilityState === 'hidden') { st.lastEvent.silent = true; return; }
    const msg = inside ? `Arrived at ${p.name}${hasDet(p) && curMapNow() === 'trk' ? `. Detention clock started (${freeTxt(p.free)} free)` : ''}`
      : `Left ${p.name}${st.lastVisit && st.lastVisit.place === p.id ? ` after ${durMin(st.lastVisit.mins)}${st.lastVisit.det ? `, ${durMin(st.lastVisit.det)} detention` : ''}` : ''}`;
    toast(msg, 3500); chime(inside);
    if (typeof app.speak === 'function') { try { app.speak(inside ? `Arrived at ${p.name}` : `Left ${p.name}`); } catch { } }
  }
  function arrive(p, t) {
    db.open[p.id] = { arrive: t, lastIn: t }; save();
    announce(p, true, t); render(); pill();
  }
  function leave(p, t, quiet) {
    const o = db.open[p.id]; if (!o) return null;
    delete db.open[p.id];
    const mins = Math.max(0, Math.round((t - o.arrive) / 60000));
    const v = { id: 'v' + o.arrive.toString(36) + p.id.slice(-4), place: p.id, name: p.name, tag: p.tag, arrive: o.arrive, leave: t, mins,
      free: hasDet(p) ? p.free : null, det: hasDet(p) ? Math.max(0, mins - p.free) : null, lat: p.lat, lng: p.lng };
    visits.unshift(v); visits.sort((a, b) => b.arrive - a.arrive); visits = visits.slice(0, 3000);
    save(); saveVisits(); st.lastVisit = v;
    if (!quiet) announce(p, false, t);
    render(); pill();
    return v;
  }

  // ---------- GPS fixes ----------
  function onFix(pos) {
    if (!pos || !pos.coords) return;
    const c = pos.coords, t = +pos.timestamp;
    if (!isFinite(t) || !isFinite(c.latitude) || !isFinite(c.longitude)) return;
    if (t < st.lastT - 1000) return;   // an older fix after a newer one: skip it so the order stays right
    st.lastT = Math.max(st.lastT, t);
    const acc = c.accuracy || 0;
    if (acc > 300) return;
    const here = L.latLng(c.latitude, c.longitude);
    active().forEach(p => {
      if (acc > Math.max(100, p.r)) return;   // too rough for this ring
      const d = map.distance(here, [p.lat, p.lng]), inside = !!db.open[p.id];
      const cd = st.cand[p.id];
      if (!inside) {
        if (d > p.r * OUT_K) delete st.hold[p.id];
        if (d <= p.r && !st.hold[p.id]) {
          if (cd && cd.k === 'in') { cd.n++; } else st.cand[p.id] = { k: 'in', n: 1, t };
          if (st.cand[p.id].n >= 2) { const at = st.cand[p.id].t; delete st.cand[p.id]; arrive(p, at); }
        } else delete st.cand[p.id];
      } else {
        if (d <= p.r * OUT_K) { db.open[p.id].lastIn = t; delete st.cand[p.id]; return; }
        if (cd && cd.k === 'out') cd.n++; else st.cand[p.id] = { k: 'out', n: 1, t };
        if (st.cand[p.id].n >= 2) { const at = st.cand[p.id].t; delete st.cand[p.id]; leave(p, at); }
      }
    });
    if (Object.keys(db.open).length) save();
  }
  function watchOn() {
    if (st.watch != null || !navigator.geolocation) return;
    try { st.watch = navigator.geolocation.watchPosition(onFix, e => { if (e && e.code === 1) watchOff(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 }); } catch { st.watch = null; }
  }
  function watchOff() { if (st.watch != null) { try { navigator.geolocation.clearWatch(st.watch); } catch { } } st.watch = null; }
  const needWatch = () => active().length > 0 && document.visibilityState !== 'hidden';
  async function watchIfAllowed() {
    if (!needWatch()) { watchOff(); return; }
    try { if (navigator.permissions && navigator.permissions.query && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') watchOn(); else if (app.whenLocationAllowed) app.whenLocationAllowed(watchIfAllowed); } catch { }
  }
  map.on('locationfound', e => { if (e && e.timestamp) onFix({ coords: { latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy }, timestamp: e.timestamp }); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { st.resume = st.watch != null; watchOff(); }
    else { if (st.resume) { st.resume = false; watchOn(); } else watchIfAllowed(); pill(); }
  });

  // ---------- rings on the map ----------
  function render() {
    st.layer.clearLayers();
    const m = curMapNow();
    if (!st.on || !['main', 'trk'].includes(m)) { if (map.hasLayer(st.layer)) map.removeLayer(st.layer); updBtn(); return; }
    const labels = map.getZoom() >= 14;
    active(m).forEach(p => {
      const here = !!db.open[p.id];
      // MJ (Dec 23): geofences stand out more: bolder dashes, each dash edged in black, with a white trim outside the black
      const cs = { radius: p.r, fill: false, interactive: false, pmIgnore: true, snapIgnore: true, lineCap: 'butt', pane: map.getPane('ringCase') ? 'ringCase' : 'overlayPane' };
      L.circle([p.lat, p.lng], { ...cs, color: '#fff', weight: 10, opacity: .95, className: 'plcase' }).addTo(st.layer);
      L.circle([p.lat, p.lng], { ...cs, color: '#000', weight: 7, opacity: 1, dashArray: '12 9', className: 'plcase' }).addTo(st.layer);
      const own = okColor(p.color);   // a colour picked for this ring; otherwise its tag's colour (CSS)
      L.circle([p.lat, p.lng], { radius: p.r, className: `plring ${own ? 'pl-own' : 'pl-' + p.tag}${here ? ' pl-here' : ''}`, ...(own ? { color: own, fillColor: own } : {}), dashArray: '12 9', lineCap: 'butt', weight: 4, opacity: 0.85, fillOpacity: 0.06, interactive: false, pmIgnore: true, snapIgnore: true }).addTo(st.layer);
      // a wide see-through band on the line is what you tap, so the inside of the ring still takes long-presses
      L.circle([p.lat, p.lng], { radius: p.r, className: 'plhit', weight: 18, opacity: 0, fill: false, pmIgnore: true, snapIgnore: true, bubblingMouseEvents: false })
        .bindPopup(() => popup(p), { maxWidth: 290 }).addTo(st.layer);
      if (labels) L.marker([p.lat + p.r / 111320, p.lng], { pmIgnore: true, snapIgnore: true, keyboard: false, zIndexOffset: -200,
        icon: L.divIcon({ className: 'pllb', iconSize: [0, 0], html: `<span class="pllbl ${own ? 'pl-own" style="--plc:' + own : 'pl-' + p.tag}">${esc(p.name)}</span>` }) })
        .bindPopup(() => popup(p), { maxWidth: 290 }).addTo(st.layer);
    });
    if (!map.hasLayer(st.layer)) st.layer.addTo(map);
    updBtn();
  }
  let lastZ = map.getZoom();
  map.on('zoomend', () => { const z = map.getZoom(); if ((z >= 14) !== (lastZ >= 14)) render(); lastZ = z; });

  function popup(p) {
    const d = document.createElement('div'); d.className = 'pop plpop';
    const o = db.open[p.id], vs = visits.filter(v => v.place === p.id);
    d.innerHTML = `<b>${esc(p.name)}</b><span class="pgchip pltag pl-${p.tag}">${TAGS[p.tag]}</span>
      <p>Ring ${esc(ringTxt(p.r))}${hasDet(p) ? ` \u00b7 detention after ${esc(freeTxt(p.free))}` : ''}</p>
      <p class="n">${o ? `You\u2019re here since ${esc(tm(o.arrive))}` : vs.length ? `${vs.length} visit${vs.length === 1 ? '' : 's'}, last ${esc(dy(vs[0].arrive))}` : 'No visits yet'}</p>
      <div class="acts"><button type="button" data-a="edit">Edit</button><button type="button" data-a="visits">Visits</button><button type="button" data-a="del">Delete</button></div>`;
    d.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      map.closePopup();
      if (b.dataset.a === 'edit') await editPlace(p);
      else if (b.dataset.a === 'visits') await visitsBox(p.id);
      else if (b.dataset.a === 'del') await delPlace(p);
    });
    return d;
  }

  // ---------- add, edit, delete ----------
  async function editPlace(p, isNew) {
    if (typeof openDialog !== 'function') return null;
    const det = isNew ? p.tag === 'trucking' : p.det !== false;
    const r = await openDialog(`<h2>${isNew ? 'New geofence place' : 'Edit place'}</h2>
      <label for="plName">Name</label><input type="text" id="plName" autocomplete="off" placeholder="e.g. Acme dock" value="${esc(p.name || '')}">
      <label for="plR">Ring Size: <span id="plRv">${esc(ringTxt(p.r))}</span></label><input type="range" id="plR" min="${Math.min(R_MIN, p.r)}" max="${Math.max(R_MAX, p.r)}" step="10" value="${p.r}">
      <div class="chips pl-sizes" role="group" aria-label="Ring Size">${SIZES.map(r => `<button type="button" data-r="${r}" aria-pressed="${r === p.r}">${esc(sizeTxt(r))}</button>`).join('')}</div>
      <p class="hint">How far out the ring goes, from 20 m to 1,000 m. The map notes you arriving once you\u2019re inside it. Rings under about 50 m can flicker on and off as the GPS wanders.</p>
      <label>Ring Color</label><div class="pl-colors" role="radiogroup" aria-label="Ring Color">${COLORS.map(([v, n]) => `<button type="button" role="radio" data-c="${v}" aria-checked="${v === (okColor(p.color) || '')}" title="${n}"><span class="plsw${v ? '' : ' pl-' + p.tag}" ${v ? `style="background:${v}"` : ''}></span>${n}</button>`).join('')}</div>
      <p class="hint">The ring\u2019s color on the map. Tag Color keeps the usual colour: orange for Trucking, green for Personal, purple for Both.</p>
      <label>Show and Watch It On</label><div class="tl-tags pl-tags">${Object.entries(TAGS).map(([k, v]) => `<label><input type="radio" name="plTag" value="${k}" ${p.tag === k ? 'checked' : ''}> ${v}</label>`).join('')}</div>
      <p class="hint">Trucking: the New England Trucking Map. Personal: My Map. Both: both maps.</p>
      <div id="plDetBox" ${p.tag === 'personal' ? 'hidden' : ''}><label class="pgrow"><input type="checkbox" id="plDet" ${det ? 'checked' : ''}> <span>Detention Clock on the Trucking Map</span></label>
      <label for="plFree">Free Time Before Detention (Hours)</label><input type="number" id="plFree" min="0" max="24" step="0.25" value="${+(p.free / 60).toFixed(2)}"></div>
      <div class="row">${isNew ? '<button value="cancel">Cancel</button>' : '<button value="del" class="bad">Delete</button><button value="here">Move to Map Center</button>'}<button value="ok" class="go">Save</button></div>`, () => {
      const rr = document.getElementById('plR'), rv = document.getElementById('plRv');
      const sizes = document.querySelectorAll('.pl-sizes [data-r]');
      rr.oninput = () => { rv.textContent = ringTxt(+rr.value); sizes.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.r === +rr.value))); };
      sizes.forEach(b => b.onclick = () => { rr.value = b.dataset.r; rr.oninput(); });
      const cols = document.querySelectorAll('.pl-colors [data-c]');
      cols.forEach(b => b.onclick = () => cols.forEach(x => x.setAttribute('aria-checked', String(x === b))));
      // a new Trucking place gets the detention clock; Both and Personal start without it (tick it for a Both place if you want it)
      document.querySelectorAll('input[name="plTag"]').forEach(i => i.onchange = () => { if (!i.checked) return; document.getElementById('plDetBox').hidden = i.value === 'personal'; if (isNew) document.getElementById('plDet').checked = i.value === 'trucking'; });
      const n = document.getElementById('plName'); if (isNew && !n.value) n.focus();
    });
    if (r === 'del') { await delPlace(p); return null; }
    if (r !== 'ok' && r !== 'here') return null;
    const v = id => (document.getElementById(id) || {});
    const tagEl = document.querySelector('input[name="plTag"]:checked');
    const freeH = parseFloat(v('plFree').value);
    const colEl = document.querySelector('.pl-colors [aria-checked="true"]'), col = colEl ? okColor(colEl.dataset.c) : okColor(p.color);
    if (col) p.color = col; else delete p.color;
    Object.assign(p, { name: String(v('plName').value || '').trim().slice(0, 80) || 'Place', r: clampR(v('plR').value), tag: tagEl ? tagEl.value : p.tag,
      det: !!v('plDet').checked, free: isFinite(freeH) ? Math.round(Math.min(24, Math.max(0, freeH)) * 60) : FREE_DEF });
    if (r === 'here') { const c = map.getCenter(); p.lat = +c.lat.toFixed(6); p.lng = +c.lng.toFixed(6); }
    if (isNew) db.places.push(p);
    save(); render(); pill(); watchIfAllowed();
    const where = onMapFor(p) ? '' : p.tag === 'trucking' ? ' It shows on the New England Trucking Map.' : ' It shows on My Map.';
    toast((isNew ? `Place saved. The map will note when you roll in and out.` : 'Place updated.') + where, 3500);
    return p;
  }
  async function delPlace(p) {
    if (typeof confirmBox === 'function' && !(await confirmBox(`Delete the place \u201c${p.name}\u201d? Its past visits stay in the list.`, 'Delete'))) return false;
    db.places = db.places.filter(x => x !== p); delete db.open[p.id]; delete st.cand[p.id]; delete st.hold[p.id];
    save(); render(); pill(); watchIfAllowed(); toast('Place deleted', 2000);
    return true;
  }
  async function addPlace(o = {}) {
    if (!['main', 'trk'].includes(curMapNow())) { toast('Geofence places work on My Map and the New England Trucking Map', 3000); return null; }
    const ll = L.latLng(o.lat, o.lng);
    const p = { id: newId(), name: String(o.name || '').trim().slice(0, 80), lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), r: clampR(o.r || R_DEF),
      tag: o.tag || (curMapNow() === 'trk' ? 'trucking' : 'personal'), det: true, free: FREE_DEF, created: Date.now() };
    if (/^(Dropped pin|Untitled|My location|\d.* radius)$/.test(p.name)) p.name = '';
    const done = await editPlace(p, true);
    if (done && !st.on) setOn(true);
    return done;
  }
  function here() {
    return new Promise(res => {
      if (!navigator.geolocation) { res(null); return; }
      try { navigator.geolocation.getCurrentPosition(p => res(L.latLng(p.coords.latitude, p.coords.longitude)), () => res(null), { enableHighAccuracy: true, maximumAge: 30000, timeout: 8000 }); } catch { res(null); }
    });
  }

  // the Geofence button on pin pop-ups (saved pins, dropped pins, search results, My location, Radius circles)
  map.on('popupopen', e => {
    if (!['main', 'trk'].includes(curMapNow())) return;
    const el = e.popup.getElement && e.popup.getElement(); if (!el) return;
    const pop = el.querySelector('.pop'), acts = pop && pop.querySelector(':scope > .acts');
    if (!acts || pop.classList.contains('plpop') || acts.querySelector('[data-a="geof"]')) return;
    const src = e.popup._source;
    const ll = src && src.getLatLng ? src.getLatLng() : e.popup.getLatLng(); if (!ll) return;
    const circR = src instanceof L.Circle ? src.getRadius() : 0;
    const same = db.places.find(p => map.distance([p.lat, p.lng], ll) < 15);
    const b = document.createElement('button'); b.type = 'button'; b.dataset.a = 'geof'; b.textContent = same ? 'Geofence \u2713' : 'Geofence';
    b.title = same ? `Edit the geofence place ${same.name}` : 'Put a ring around this spot so the map notes when you roll in and out';
    b.onclick = ev => {
      ev.stopPropagation(); map.closePopup();
      if (same) editPlace(same); else addPlace({ lat: ll.lat, lng: ll.lng, name: (pop.querySelector(':scope > b') || {}).textContent || '', r: circR || R_DEF });
    };
    const del = acts.querySelector('[data-a="del"]'); del ? acts.insertBefore(b, del) : acts.appendChild(b);   // the red Delete stays last
  });

  // ---------- detention pill (trucking map, only while you're inside a place with a detention clock) ----------
  const pillEl = document.createElement('button');
  pillEl.type = 'button'; pillEl.id = 'plPill'; pillEl.hidden = true;
  pillEl.addEventListener('click', e => { e.stopPropagation(); const o = current(); if (o) hereBox(o.p); });
  document.body.appendChild(pillEl);
  function current() {
    if (curMapNow() !== 'trk') return null;
    const list = active('trk').filter(p => db.open[p.id] && hasDet(p)).sort((a, b) => db.open[a.id].arrive - db.open[b.id].arrive);
    return list.length ? { p: list[0], o: db.open[list[0].id] } : null;
  }
  function pillText(p, o, now) {
    const inside = now - o.arrive, left = p.free * 60000 - inside;
    return { txt: `At ${p.name} \u00b7 ${dur(inside)} \u00b7 ${left > 0 ? `detention in ${dur(left)}` : `detention ${dur(-left)}`}`, over: left <= 0 };
  }
  function pill() {
    const c = current();
    if (!c) { pillEl.hidden = true; clearInterval(st.tick); st.tick = null; return; }
    const { txt, over } = pillText(c.p, c.o, Date.now());
    pillEl.textContent = txt; pillEl.classList.toggle('over', over); pillEl.hidden = false;
    pillEl.setAttribute('aria-label', `${txt}. Tap for details.`);
    if (!st.tick) st.tick = setInterval(pill, 20000);
  }
  async function hereBox(p) {
    const o = db.open[p.id]; if (!o || typeof openDialog !== 'function') return;
    const now = Date.now(), inside = now - o.arrive, left = p.free * 60000 - inside;
    const r = await openDialog(`<h2>${esc(p.name)}</h2>
      <table class="ifta"><tr><td>Arrived</td><td>${esc(tm(o.arrive))}, ${esc(dy(o.arrive))}</td></tr><tr><td>Inside</td><td>${esc(dur(inside))}</td></tr>
      ${hasDet(p) ? `<tr><td>Free Time</td><td>${esc(freeTxt(p.free))}</td></tr><tr class="tot"><td>Detention</td><td>${left > 0 ? `starts at ${esc(tm(o.arrive + p.free * 60000))}` : esc(dur(-left))}</td></tr>` : ''}</table>
      <p class="hint">Times come from your GPS. When you roll out, the visit is saved to Place visits with its detention time.</p>
      <div class="row"><button value="left">I\u2019ve Left</button><button value="drop" class="bad">Not a Stop</button><button value="close" class="go">Done</button></div>`);
    if (r === 'left') { st.hold[p.id] = true; leave(p, Date.now(), true); toast(`Visit to ${p.name} saved`, 2200); }
    else if (r === 'drop') { st.hold[p.id] = true; delete db.open[p.id]; save(); render(); pill(); toast('Visit dropped', 2000); }
  }

  // ---------- visits list and CSV ----------
  const stamp = t => { const d = new Date(t); return `${d.toLocaleDateString('en-CA')} ${d.toTimeString().slice(0, 5)}`; };
  function csv() {
    const q = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
    const rows = ['Place,Tag,Arrived,Left,Minutes inside,Free time (min),Detention (min),Latitude,Longitude'];
    Object.entries(db.open).forEach(([id, o]) => { const p = byId(id); if (p) rows.push([q(p.name), TAGS[p.tag], stamp(o.arrive), 'still here', '', hasDet(p) ? p.free : '', '', p.lat.toFixed(5), p.lng.toFixed(5)].join(',')); });
    [...visits].sort((a, b) => a.arrive - b.arrive).forEach(v => rows.push([q(v.name), TAGS[v.tag] || '', stamp(v.arrive), stamp(v.leave), v.mins, v.free == null ? '' : v.free, v.det == null ? '' : v.det, (+v.lat).toFixed(5), (+v.lng).toFixed(5)].join(',')));
    rows.push('', 'Times from GPS on this phone (MapTHis316). Check them against your logs before billing detention.');
    return rows.join('\n');
  }
  async function exportCsv() {
    if (!visits.length && !Object.keys(db.open).length) { toast('No place visits yet', 2000); return; }
    const text = csv(), name = `place-visits-${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      const file = new File([text], name, { type: 'text/csv' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Place visits' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast('Place visits saved as ' + name, 3000);
    } catch { if (app.copyText) app.copyText(text, 'Place visits copied as CSV'); }
  }
  const visitRow = (v, i) => `<button type="button" value="v${i}"><b>${esc(v.name)}</b> \u00b7 ${esc(dy(v.arrive))} ${esc(tm(v.arrive))}\u2013${esc(tm(v.leave))} \u00b7 ${esc(durMin(v.mins))}${v.det ? ` \u00b7 <span class="pldet">detention ${esc(durMin(v.det))}</span>` : ''}</button>`;
  async function visitsBox(only) {
    if (typeof openDialog !== 'function') return;
    const list = visits.filter(v => !only || v.place === only).slice(0, 60);
    const open = Object.entries(db.open).filter(([id]) => !only || id === only).map(([id, o]) => ({ p: byId(id), o })).filter(x => x.p);
    const r = await openDialog(`<h2>Place visits${only && byId(only) ? `: ${esc(byId(only).name)}` : ''}</h2>
      ${open.length ? `<p class="gh"><b>Here Now</b></p><div class="tl-list">${open.map(x => `<button type="button" value="h${esc(x.p.id)}"><b>${esc(x.p.name)}</b> \u00b7 since ${esc(tm(x.o.arrive))}</button>`).join('')}</div>` : ''}
      ${list.length ? `<div class="tl-list">${list.map(v => visitRow(v, visits.indexOf(v))).join('')}</div>` : '<p class="hint">No visits saved yet. They\u2019re logged when you roll out of a place.</p>'}
      <p class="hint">Times come from GPS. Visits stay on this phone and aren\u2019t sent anywhere.</p>
      <div class="row"><button value="csv">Export CSV</button><button value="close" class="go">Done</button></div>`,
      () => { document.querySelectorAll('.tl-list button').forEach(b => b.onclick = () => { const d = document.getElementById('dlg'); d && d.close(b.value); }); });
    if (r === 'csv') await exportCsv();
    else if (r && r[0] === 'h') { const p = byId(r.slice(1)); if (p) await hereBox(p); }
    else if (r && r[0] === 'v' && visits[+r.slice(1)]) {
      const v = visits[+r.slice(1)];
      const a = await openDialog(`<h2>${esc(v.name)}</h2><table class="ifta"><tr><td>Arrived</td><td>${esc(stamp(v.arrive))}</td></tr><tr><td>Left</td><td>${esc(stamp(v.leave))}</td></tr><tr><td>Inside</td><td>${esc(durMin(v.mins))}</td></tr>${v.det != null ? `<tr><td>Free Time</td><td>${esc(freeTxt(v.free))}</td></tr><tr class="tot"><td>Detention</td><td>${esc(durMin(v.det))}</td></tr>` : ''}</table>
        <div class="row"><button value="del" class="bad">Delete Visit</button><button value="close" class="go">Done</button></div>`);
      if (a === 'del' && (typeof confirmBox !== 'function' || await confirmBox('Delete this visit?', 'Delete'))) { visits = visits.filter(x => x !== v); saveVisits(); toast('Visit deleted', 2000); }
    }
  }

  // ---------- the menu entry: Places group in the layers menu ----------
  async function listBox() {
    if (typeof openDialog !== 'function') return;
    const m = curMapNow(), shown = active(m), other = db.places.filter(p => !onMapFor(p, m));
    const row = p => `<button type="button" value="p${esc(p.id)}"><b>${esc(p.name)}</b> \u00b7 <span class="pltag pl-${p.tag}">${TAGS[p.tag]}</span> \u00b7 ${esc(ringTxt(p.r))}${db.open[p.id] ? ' \u00b7 <b>here now</b>' : ''}</button>`;
    const r = await openDialog(`<h2>Geofence Places</h2><p>Rings around places you go. The map notes when you roll in and out, and runs a detention clock at trucking places. Everything stays on this phone.</p>
      <label class="pgrow"><input type="checkbox" id="plOn" ${st.on ? 'checked' : ''}> <span>Show Rings on the Map</span> <small>${shown.length}</small></label>
      ${shown.length ? `<div class="tl-list">${shown.map(row).join('')}</div>` : '<p class="hint">No places on this map yet. Add one here, or tap any pin and pick Geofence.</p>'}
      ${other.length ? `<details><summary>On the ${m === 'trk' ? 'My Map' : 'trucking map'} only (${other.length})</summary><div class="tl-list">${other.map(row).join('')}</div></details>` : ''}
      <div class="row"><button value="gps" class="go">Add at My Spot</button><button value="centre">Add at Map Center</button></div>
      <div class="row"><button value="visits">Place visits (${visits.length})</button><button value="close">Done</button></div>`,
      () => { document.querySelectorAll('.tl-list button').forEach(b => b.onclick = () => { const d = document.getElementById('dlg'); d && d.close(b.value); }); });
    const onEl = document.getElementById('plOn'); if (onEl && onEl.checked !== st.on) setOn(onEl.checked);
    if (r && r[0] === 'p') { const p = byId(r.slice(1)); if (p) { if (onMapFor(p)) map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); await editPlace(p); } }
    else if (r === 'gps' || r === 'centre') {
      let ll = r === 'gps' ? await here() : map.getCenter();
      if (!ll) { toast('No GPS fix, so the place goes at the map center', 3000); ll = map.getCenter(); }
      const p = await addPlace({ lat: ll.lat, lng: ll.lng });
      if (p) map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15));
    } else if (r === 'visits') await visitsBox();
  }
  function setOn(on) { st.on = !!on; store.set(ON_KEY, st.on ? '1' : '0'); render(); }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'geofBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="12" cy="12" r="8.5" stroke="#e65100" stroke-width="1.8" stroke-dasharray="3 2"/><path d="M12 16.5s3.2-3.3 3.2-5.7a3.2 3.2 0 0 0-6.4 0c0 2.4 3.2 5.7 3.2 5.7Z" fill="#1a73e8"/></svg></span><span class="pl-name">Geofence Places</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); listBox(); });
  function updBtn() {
    const m = curMapNow(), n = active(m).length;
    btn.hidden = !['main', 'trk'].includes(m);
    btn.querySelector('.pl-name').textContent = n ? `Geofence places (${n})` : 'Geofence places';
    btn.setAttribute('aria-pressed', String(st.on && n > 0));
  }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#pinGroupsBtn'); a ? a.after(btn) : menu.appendChild(btn); }

  // ---------- for the Android app: the rings it should watch while the screen is off ----------
  (app.bgSources ||= []).push({ id: 'places', rings: () => active().map(p => ({ id: 'place:' + p.id, lat: p.lat, lng: p.lng, r: p.r, name: p.name, tag: p.tag })) });

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  .leaflet-pane path.plring { stroke-width:4px; stroke-opacity:1; }
  path.plring.pl-trucking { stroke:#e65100; fill:#e65100; } path.plring.pl-personal { stroke:#2e7d32; fill:#2e7d32; } path.plring.pl-both { stroke:#6a1b9a; fill:#6a1b9a; }
  path.plring.pl-here { stroke-width:5px; fill-opacity:.12; }
  .pllbl.pl-own { color:var(--plc); } body.dark .pllbl.pl-own { color:#fff; }
  dialog .pl-sizes { display:flex; flex-wrap:wrap; gap:6px; padding:6px 0 0; }
  dialog .pl-sizes button, dialog .pl-colors button { min-height:34px; padding:0 10px; border:1px solid var(--line, #dadce0); border-radius:17px; background:#fff; color:var(--ink, #202124); font-size:13.5px; outline:2px solid #1a73e8; outline-offset:-2px; }
  dialog .pl-sizes button[aria-pressed="true"], dialog .pl-colors button[aria-checked="true"] { background:#e8f0fe; color:#0b57d0; font-weight:700; }
  dialog .pl-colors { display:flex; flex-wrap:wrap; gap:6px; padding:4px 0 0; }
  dialog .pl-colors button { display:inline-flex; align-items:center; gap:6px; }
  .plsw { width:14px; height:14px; border-radius:50%; flex:none; box-shadow:0 0 0 1px rgba(0,0,0,.25); }
  .plsw.pl-trucking { background:#e65100; } .plsw.pl-personal { background:#2e7d32; } .plsw.pl-both { background:#6a1b9a; }
  body.dark dialog .pl-sizes button, body.dark dialog .pl-colors button { background:#303134; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark dialog .pl-sizes button[aria-pressed="true"], body.dark dialog .pl-colors button[aria-checked="true"] { background:#1f3a5f; color:#8ab4f8; }
  .leaflet-pane > svg path.plhit.leaflet-interactive { pointer-events:stroke; }
  .pllb { pointer-events:none; }
  .pllbl { position:absolute; left:0; top:0; transform:translate(-50%, -100%); white-space:nowrap; pointer-events:auto; cursor:pointer;
    font:700 11px/1.2 system-ui, sans-serif; padding:1px 6px; border-radius:8px; background:rgba(255,255,255,.85); color:#5d2a00; box-shadow:0 0 0 1px rgba(0,0,0,.12); }
  .pllbl.pl-personal { color:#1b5e20; } .pllbl.pl-both { color:#4a148c; }
  body.mt3d .pllbl { transform:translate(-50%, -50%) rotate(var(--mt-h, 0deg)); }
  .pltag.pl-trucking { background:#fff3e0; color:#bf360c; } .pltag.pl-personal { background:#e8f5e9; color:#1b5e20; } .pltag.pl-both { background:#f3e5f5; color:#4a148c; }
  span.pltag:not(.pgchip) { padding:0 6px; border-radius:8px; font-weight:700; font-size:12.5px; }
  .pldet { color:#bf360c; font-weight:700; }
  #plPill { position:absolute; z-index:998; left:12px; top:calc(70px + env(safe-area-inset-top)); max-width:calc(100% - 90px); border:0; border-radius:16px;
    padding:5px 11px; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3));
    font:700 13px/1.25 system-ui, sans-serif; text-align:left; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; font-variant-numeric:tabular-nums; }
  #plPill[hidden] { display:none; }
  #plPill.over { background:#fff3e0; color:#bf360c; box-shadow:0 0 0 1.5px #e65100, var(--shadow, 0 1px 4px rgba(0,0,0,.3)); }
  body.cs-drive:not(.cs-peek) #plPill { display:none; }
  /* night */
  body.dark path.plring.pl-trucking { stroke:#ffab40; fill:#ffab40; } body.dark path.plring.pl-personal { stroke:#69f0ae; fill:#69f0ae; } body.dark path.plring.pl-both { stroke:#ce93d8; fill:#ce93d8; }
  body.dark .pllbl { background:rgba(32,33,36,.88); color:#ffcc80; box-shadow:0 0 0 1px rgba(255,255,255,.18); }
  body.dark .pllbl.pl-personal { color:#b9f6ca; } body.dark .pllbl.pl-both { color:#e1bee7; }
  body.dark .pltag.pl-trucking { background:#4e2600; color:#ffcc80; } body.dark .pltag.pl-personal { background:#0d3b17; color:#b9f6ca; } body.dark .pltag.pl-both { background:#3a1050; color:#e1bee7; }
  body.dark .pldet { color:#ffab40; }
  body.dark #plPill.over { background:#4e2600; color:#ffcc80; box-shadow:0 0 0 1.5px #ffab40; }
  /* high visibility: stronger lines, bigger text */
  body.hivis path.plring { stroke-width:5px; stroke-opacity:1; }
  body.hivis path.plring.pl-here { stroke-width:6px; }
  body.hivis .pllbl { font-size:13px; font-weight:800; background:#fff; color:#000; box-shadow:0 0 0 1.5px #000; }
  body.hivis #plPill { font-size:15px; font-weight:800; border:2px solid #000; background:#fff; color:#000; }
  body.hivis #plPill.over { background:#ffea00; color:#000; }
  body.dark.hivis path.plring { stroke:#ffea00; fill:#ffea00; }
  body.dark.hivis .pllbl { background:#262626; color:#ffea00; box-shadow:0 0 0 1.5px #ffea00; }
  body.dark.hivis #plPill { background:#262626; color:#fff; border-color:#ffea00; }
  body.dark.hivis #plPill.over { background:#262626; color:#ffea00; box-shadow:0 0 0 2px #ffea00, 0 0 12px rgba(255,234,0,.5); }
  `;
  document.head.appendChild(css);

  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = curMapNow(); if (m !== lastMap) { lastMap = m; render(); pill(); watchIfAllowed(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  render(); pill(); watchIfAllowed();
  app.places = { db, get visits() { return visits; }, onFix, active, addPlace, editPlace, delPlace, listBox, visitsBox, hereBox, csv, exportCsv, render, pill, setOn,
    get on() { return st.on; }, st, rings: () => app.bgSources.find(s => s.id === 'places').rings() };
})();
