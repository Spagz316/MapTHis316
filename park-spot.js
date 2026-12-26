// MapTHis316 add-on: Parking Position (Build 136, MJ's Build G). In Trucking Tools on the New England Trucking Map.
// - Save where you parked at a truck stop: your spot or the map center, with a note (row, spot, which lot), shown as an
//   orange P pin. Tap Parking Position again to see it, get walking directions back to it, change it or clear it.
// - An optional meter or parking timer: it chimes, buzzes, says so and shows a note a few minutes before it runs out
//   (you pick how many), and again when it's up. It works while the map is open; when the map comes back on after being
//   off screen, a warning that came due shows straight away. The Android app can read app.parkSpot.plan() to say them on
//   time with the screen off, the same way it does the driving-hours warnings.
// - When a truck route reaches its destination, the route clears and a small card offers to save the parking spot there.
// Kept on this phone only (myMapParkSpot). Battery: no GPS of its own (one fix when you save), one timer only while a
// parking timer runs.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), openDialog = app.openDialog;
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapParkSpot', ORANGE = '#e65100';
  const curMapNow = () => app.curMap || 'main';
  let spot = null;
  try { const s = JSON.parse(store.get(KEY) || 'null'); if (s && isFinite(s.lat) && isFinite(s.lng)) spot = s; } catch { }
  const layer = L.layerGroup();
  const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const minsTxt = ms => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`; };

  // ---------- the pin ----------
  function popup() {
    const d = document.createElement('div'); d.className = 'pop pk-pop';
    d.innerHTML = '<b>Parking Position</b><p class="pk-n"></p><p class="pk-t"></p><div class="acts"><button type="button" data-a="dir">Directions</button><button type="button" data-a="edit">Change</button></div>';
    d.querySelector('.pk-n').textContent = spot.note || 'No note';
    d.querySelector('.pk-t').textContent = `Saved ${clock(spot.at)}` + (spot.end ? ` \u00b7 Timer ${spot.end > Date.now() ? 'ends ' + clock(spot.end) : 'ran out ' + clock(spot.end)}` : '');
    d.querySelector('[data-a=dir]').onclick = () => { map.closePopup(); if (app.openDirections) app.openDirections(L.latLng(spot.lat, spot.lng), 'Parking Position'); };
    d.querySelector('[data-a=edit]').onclick = () => { map.closePopup(); box(); };
    return d;
  }
  function draw() {
    layer.clearLayers();
    if (spot && curMapNow() === 'trk') {
      L.marker([spot.lat, spot.lng], { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 28], html: '<span class="pk-pin"><b>P</b></span>' }), pmIgnore: true, keyboard: false, zIndexOffset: 700, title: 'Parking Position' + (spot.note ? ': ' + spot.note : '') })
        .bindPopup(popup).addTo(layer);
      if (!map.hasLayer(layer)) layer.addTo(map);
    } else map.removeLayer(layer);
    updBtn();
  }

  // ---------- the timer ----------
  let tmr = null, actx = null;
  function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { } }
  document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  function chime(urgent) {
    try {
      unlockAudio(); if (!actx) return;
      (urgent ? [[988, 0], [784, 0.2], [988, 0.4], [784, 0.6]] : [[784, 0], [988, 0.2]]).forEach(([f, t]) => {
        const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.35, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.3);
        o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.35);
      });
    } catch { }
    try { navigator.vibrate && navigator.vibrate(urgent ? [300, 120, 300, 120, 300] : [200, 100, 200]); } catch { }
  }
  function speakIt(t) {
    try { const sp = (app.nav && app.nav.speak) || app.speak; if (typeof sp === 'function') { sp(t); return; } if (window.speechSynthesis && window.SpeechSynthesisUtterance) speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } catch { }
  }
  function alertNow(kind) {
    const text = kind === 'end' ? 'Your parking timer has run out.' : `Your parking timer runs out in ${minsTxt(spot.end - Date.now())}, at ${clock(spot.end)}.`;
    chime(kind === 'end'); toast('\u23f0 ' + text, 9000); speakIt(text);
    // a note from the phone too, only if notes were already allowed for the map (it never asks by itself)
    try { if (window.Notification && Notification.permission === 'granted') new Notification('Parking Timer', { body: text, tag: 'mt-park' }); } catch { }
    app.parkSpot.last = { kind, text, at: Date.now() };
  }
  function check() {
    clearTimeout(tmr); tmr = null;
    if (!spot || !spot.end) { updBtn(); return; }
    const now = Date.now(), warnAt = spot.end - (spot.warn || 0) * 60000;
    if (!spot.warned && spot.warn && now >= warnAt && now < spot.end) { spot.warned = true; save(); alertNow('warn'); }
    if (!spot.ended && now >= spot.end) { spot.ended = true; spot.warned = true; save(); alertNow('end'); }
    const next = [!spot.warned && spot.warn ? warnAt : 0, !spot.ended ? spot.end : 0].filter(t => t > now);
    if (next.length) tmr = setTimeout(check, Math.min(Math.min(...next) - now + 250, 2 ** 31 - 1));
    updBtn();
  }
  // a minute tick while the timer shows on the button, only with the screen on
  setInterval(() => { if (!document.hidden && spot && spot.end && !spot.ended) updBtn(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  // for the Android app with the screen off: the parking warnings still to come
  function plan() {
    if (!spot || !spot.end) return [];
    const out = [], now = Date.now();
    if (spot.warn && !spot.warned && spot.end - spot.warn * 60000 > now) out.push({ id: 'park:warn:' + spot.end, at: spot.end - spot.warn * 60000, title: 'Parking Timer', text: `Your parking timer runs out in ${spot.warn} min, at ${clock(spot.end)}.`, say: `Your parking timer runs out in ${spot.warn} minutes.` });
    if (!spot.ended && spot.end > now) out.push({ id: 'park:end:' + spot.end, at: spot.end, title: 'Parking Timer', text: 'Your parking timer has run out.', say: 'Your parking timer has run out.' });
    return out;
  }

  // ---------- saving ----------
  function save() { try { store.set(KEY, spot ? JSON.stringify(spot) : ''); } catch { } }
  function setSpot(ll, note, mins, warn) {
    const m = +mins > 0 ? Math.min(24 * 60, Math.round(+mins)) : 0;
    spot = { lat: +(+ll.lat).toFixed(6), lng: +(+ll.lng).toFixed(6), note: String(note || '').trim().slice(0, 120), at: Date.now(),
      end: m ? Date.now() + m * 60000 : 0, warn: m ? Math.max(0, Math.min(m - 1, Math.round(+warn || 0))) : 0, warned: false, ended: false };
    save(); draw(); check();
    return spot;
  }
  function clear() { spot = null; save(); clearTimeout(tmr); tmr = null; draw(); }
  function fixNow() {
    return new Promise(res => {
      try { const me = app.trucking && app.trucking.gps; if (me && me.ll && Date.now() - me.at < 60000) { res(me.ll); return; } } catch { }
      if (!navigator.geolocation) { res(null); return; }
      try { navigator.geolocation.getCurrentPosition(p => res(L.latLng(p.coords.latitude, p.coords.longitude)), () => res(null), { enableHighAccuracy: true, maximumAge: 30000, timeout: 10000 }); } catch { res(null); }
    });
  }
  async function box(at) {
    if (typeof openDialog !== 'function') return;
    const has = !!spot, left = spot && spot.end ? spot.end - Date.now() : 0;
    const r = await openDialog(`<h2>Parking Position</h2>
      ${has ? `<p class="pk-now"><b>Saved ${esc(clock(spot.at))}</b>${spot.note ? ': ' + esc(spot.note) : ''}${spot.end ? `<br>${left > 0 ? `Timer ends ${esc(clock(spot.end))} (${esc(minsTxt(left))} left)` : `Timer ran out at ${esc(clock(spot.end))}`}` : ''}</p>` : `<p>Saves where you parked, with a note, as an orange P pin. ${at ? 'It\u2019s set to where your route ended.' : 'It uses your spot, or the middle of the map if your location isn\u2019t known.'}</p>`}
      <label for="pkNote">Row or Spot Note</label><input type="text" id="pkNote" maxlength="120" autocomplete="off" placeholder="e.g. Row 7, spot 22, back lot" value="${has && !at ? esc(spot.note || '') : ''}">
      <label for="pkMins">Parking Timer (Minutes)</label><input type="number" id="pkMins" inputmode="numeric" min="0" max="1440" step="5" placeholder="Leave empty for no timer" value="${has && !at && left > 0 ? Math.ceil(left / 60000) : ''}">
      <small class="mh">Optional. For a meter or a time limit: it chimes before it runs out.</small>
      <label for="pkWarn">Warn Me This Many Minutes Before</label><input type="number" id="pkWarn" inputmode="numeric" min="0" max="120" step="1" value="${has && spot.warn ? spot.warn : 10}">
      <small class="mh">A chime, a buzz and a spoken note this long before the timer ends, and again when it ends.</small>
      <div class="row">${has ? '<button value="clear" class="bad">Clear</button><button value="dir">Directions</button>' : '<button value="cancel">Cancel</button>'}<button value="here">${has ? 'Save Here Instead' : 'Save Here'}</button><button value="center" class="go">${has && !at ? 'Update' : at ? 'Save' : 'Save at Map Center'}</button></div>`,
      () => { const i = document.getElementById('pkNote'); i && i.focus(); });
    if (r === 'clear') { clear(); toast('Parking Position cleared', 2200); return; }
    if (r === 'dir') { if (app.openDirections) app.openDirections(L.latLng(spot.lat, spot.lng), 'Parking Position'); return; }
    if (r !== 'here' && r !== 'center') return;
    const note = (document.getElementById('pkNote') || {}).value || '', mins = (document.getElementById('pkMins') || {}).value, warn = (document.getElementById('pkWarn') || {}).value;
    let ll = null;
    if (r === 'here') { ll = await fixNow(); if (!ll) toast('Your location isn\u2019t known, so it was saved at the middle of the map', 3500); }
    if (!ll) ll = at || (has && r === 'center' && !at ? L.latLng(spot.lat, spot.lng) : map.getCenter());
    const s = setSpot(ll, note, mins, warn);
    toast(s.end ? `Parking Position saved. Timer ends ${clock(s.end)}${s.warn ? `; a chime ${s.warn} min before` : ''}.` : 'Parking Position saved', 3500);
  }

  // ---------- the button in Trucking Tools ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'ttPark'; btn.dataset.az = 'Parking Position';
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 22s7-7.2 7-12.5A7 7 0 0 0 5 9.5C5 14.8 12 22 12 22Z" fill="#e65100"/><path d="M10 14V6.5h2.6a2.4 2.4 0 0 1 0 4.8H10" fill="none" stroke="#fff" stroke-width="1.9"/></svg><span>Parking Position</span>';
  btn.addEventListener('click', () => box());
  function updBtn() {
    const panel = document.getElementById('trkTools');
    if (panel && !panel.contains(btn)) panel.appendChild(btn);
    btn.hidden = curMapNow() !== 'trk';
    const left = spot && spot.end && !spot.ended ? spot.end - Date.now() : 0;
    const t = !spot ? 'Parking Position' : left > 0 ? `Parking: ${minsTxt(left)} Left` : spot.end ? 'Parking: Time Up' : 'Parking: Saved';
    const sp = btn.querySelector('span'); if (sp.textContent !== t) sp.textContent = t;
    btn.setAttribute('aria-pressed', String(!!spot));
    btn.classList.toggle('pk-late', !!(spot && spot.end && spot.ended));
  }

  // ---------- when a truck route reaches its destination: the route clears, and a card offers to save the spot ----------
  let offer = null, offerT = null;
  function hideOffer() { if (offer) offer.hidden = true; clearTimeout(offerT); }
  function showOffer(ll, name) {
    if (!offer) {
      offer = document.createElement('div'); offer.id = 'parkOffer'; offer.setAttribute('role', 'dialog'); offer.setAttribute('aria-label', 'Save Your Parking Spot');
      offer.innerHTML = '<p class="po-h">You\u2019ve Arrived</p><p class="po-t"></p><small class="mh">Saves where you parked, with a note and an optional timer.</small><div class="po-r"><button type="button" data-a="no">Not Now</button><button type="button" data-a="save" class="go">Save Parking Spot</button></div>';
      document.body.appendChild(offer); L.DomEvent.disableClickPropagation(offer);
      offer.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, at = offer.at; hideOffer(); if (a === 'save') box(at); });
    }
    offer.at = ll; offer.querySelector('.po-t').textContent = name ? `At ${name}. Save your parking spot?` : 'Save your parking spot?';
    offer.hidden = false; clearTimeout(offerT); offerT = setTimeout(hideOffer, 90e3);
  }
  function arrived(nv) {
    if (app.mode !== 'truck') return;   // review: only truck routes clear on arrival
    const d = app.dir, to = d && d.to ? L.latLng(d.to) : (nv && nv.c && nv.c.length ? nv.c[nv.c.length - 1] : null), name = d && d.name;
    const s = nv && nv.seq;
    setTimeout(() => {
      if (nv && nv.seq !== s && nv.on) return;   // a new route started meanwhile
      try { app.routeMenu && app.routeMenu.hide(); } catch { }
      try { app.nav && app.nav.stop(false); } catch { }
      const dc = document.getElementById('dirClose'); if (dc && document.body.classList.contains('directions')) dc.click();
      showOffer(to, name);
    }, 2500);   // after "You have arrived" is said
  }
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push((t, x, nv) => { if (t === 'arrive') arrived(nv); else if (t === 'start') hideOffer(); });

  let lastMap = null;
  const mapCheck = () => { const m = curMapNow(); if (m !== lastMap) { lastMap = m; draw(); if (m !== 'trk') hideOffer(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);

  const css = document.createElement('style');
  css.textContent = `
  .pk-pin { display:grid; place-items:center; width:26px; height:26px; border-radius:50% 50% 50% 4px; transform:rotate(-45deg); background:${ORANGE}; border:2px solid #fff; box-shadow:0 1px 5px rgba(0,0,0,.55);
    color:#fff; font:800 14px/1 system-ui, sans-serif; }
  .pk-pin b { transform:rotate(45deg); }
  .pk-pop .pk-t { font-weight:600; }
  #ttPark.pk-late { background:rgba(211,47,47,.16) !important; }
  dialog .pk-now { padding:8px 10px; border-radius:10px; outline:2px solid #1a73e8; outline-offset:-2px; } body.dark dialog .pk-now { outline-color:#8ab4f8; }
  #parkOffer { position:absolute; z-index:1004; left:50%; transform:translateX(-50%); bottom:calc(96px + env(safe-area-inset-bottom)); width:min(calc(100% - 24px), 380px); box-sizing:border-box;
    padding:10px 14px 12px; border-radius:16px; background:var(--bg, #fff); color:var(--ink, #202124); outline:2px solid #1a73e8; outline-offset:-2px; box-shadow:0 4px 16px rgba(0,0,0,.35); }
  #parkOffer[hidden] { display:none; }
  #parkOffer .po-h { margin:0; font:800 16px/1.3 system-ui, sans-serif; color:${ORANGE}; }
  #parkOffer .po-t { margin:2px 0 0; font-size:14.5px; }
  #parkOffer .po-r { display:flex; gap:8px; justify-content:flex-end; margin-top:8px; }
  #parkOffer button { min-height:40px; border-radius:20px; padding:0 14px; border:2px solid #1a73e8; background:transparent; color:inherit; font-weight:700; }
  #parkOffer button.go { background:#1a73e8; color:#fff; }
  body.dark #parkOffer { outline-color:#8ab4f8; } body.dark #parkOffer button { border-color:#8ab4f8; } body.dark #parkOffer button.go { background:#8ab4f8; color:#202124; }
  body.dark #parkOffer .po-h { color:#ffab40; }
  body.hivis .pk-pin { border-color:#000; box-shadow:0 0 0 2px #fff, 0 1px 5px rgba(0,0,0,.6); }`;
  document.head.appendChild(css);

  app.parkSpot = { setSpot, clear, box, plan, check, showOffer, hideOffer, arrived, get spot() { return spot; }, layer, last: null };
  draw(); check();
})();
