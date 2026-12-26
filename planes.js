// MapTHis316 add-on: live planes overlay.
// Plane positions from adsb.lol (free, no key or account; community ADS-B feed, open data). If adsb.lol can't be reached
// from the browser, it tries adsb.fi's open data feed instead. Fetches only while the layer is on, only for the area in
// view, about every 12 seconds, and pauses while the page is hidden.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store, toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapPlanes', RELAY_KEY = 'myMapPlanesRelay', EVERY = 12000, SLOW = 120000, MIN_ZOOM = 7;
  const SOURCES = [
    { name: 'adsb.lol', link: 'https://adsb.lol', url: (lat, lon, nm) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${nm}` },
    { name: 'adsb.fi', link: 'https://adsb.fi', url: (lat, lon, nm) => `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${nm}` }
  ];
  const pl = { on: store.get(KEY) === '1' && !!(window.MT_UNITS && MT_UNITS.keepFeeds && MT_UNITS.keepFeeds()), layer: L.layerGroup(), marks: new Map(), timer: null, busy: false, src: 0, credit: null, failed: 0, last: null, count: 0 };

  const ftOf = a => typeof a === 'number' ? a : null;
  const U = window.MT_UNITS;   // Units in the three dots menu: metres and km/h first when Metric (pilots' feet and knots stay beside them)
  const altTxt = ft => { const f = Math.round(ft).toLocaleString(); return U.metric() ? `${Math.round(ft / 3.28084).toLocaleString()} m (${f} ft)` : `${f} ft`; };
  const planeIcon = (deg, ground) => L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -10],
    html: `<span class="plane${ground ? ' gnd' : ''}" style="transform:rotate(${Math.round(deg || 0)}deg)"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 2c.8 0 1.3.9 1.3 2v5.2l7.7 4.4v2l-7.7-2.2v4.8l2.4 1.8V22L12 21l-3.7 1v-2l2.4-1.8v-4.8L3 15.6v-2l7.7-4.4V4c0-1.1.5-2 1.3-2Z"/></svg></span>` });
  function popupHtml(a) {
    const cs = (a.flight || '').trim(), alt = a.alt_baro === 'ground' ? 'On the ground' : ftOf(a.alt_baro) != null ? altTxt(a.alt_baro) : ftOf(a.alt_geom) != null ? altTxt(a.alt_geom) : 'not reported';
    const spd = typeof a.gs === 'number' ? `${U.speed(a.gs * 1.15078)} ${U.su} (${Math.round(a.gs)} knots)` : 'not reported';
    const src = relayUrl() ? (SOURCES.find(x => x.name === pl.via) || SOURCES[0]) : SOURCES[pl.src] || SOURCES[0];
    return `<div class="pop"><b>${esc(cs || a.r || a.hex || 'Aircraft')}</b><p>${[a.t, a.r && cs ? a.r : ''].filter(Boolean).map(esc).join(' \u00b7 ')}</p>
      <p>Altitude: ${alt}<br>Speed: ${spd}${typeof a.track === 'number' ? `<br>Heading: ${Math.round(a.track)}\u00b0` : ''}</p>
      <p class="n">Live from <a href="${src.link}" target="_blank" rel="noopener">${src.name}</a>. Positions can be a few seconds old.</p></div>`;
  }
  function radiusNm() {
    const c = map.getCenter(), b = map.getBounds();
    return Math.max(5, Math.min(250, Math.ceil(c.distanceTo(b.getNorthEast()) / 1852)));
  }
  // MJ's own relay (a small Cloudflare Worker, see relay/planes-worker.js), if its address is saved on this phone.
  // The free feeds refuse web pages on other sites, so with a relay the map asks it instead, and it asks the feeds.
  const relayUrl = () => { const v = (store.get(RELAY_KEY) || '').trim().replace(/\/+$/, ''); return /^https:\/\/[a-z0-9.-]+(\/[\w.-]*)*$/i.test(v) ? v : ''; };
  const sources = () => relayUrl() ? [{ name: 'your relay', link: 'https://adsb.lol', relay: true, url: (lat, lon, nm) => `${relayUrl()}/point/${lat}/${lon}/${nm}` }] : SOURCES;
  async function get(i, c, nm) {
    const src = sources()[i];
    let r;
    try { r = await fetch(src.url(c.lat.toFixed(4), c.lng.toFixed(4), nm)); }
    catch (e) { e.blocked = true; throw e; }   // no answer the page may read: the feed refused this site (CORS) or there's no signal
    if (!r.ok) throw new Error('planes ' + r.status);
    const j = await r.json(); const ac = j && (j.ac || j.aircraft);
    if (!Array.isArray(ac)) throw new Error('bad planes');
    if (src.relay) { const via = SOURCES.find(x => x.name === j.src) || SOURCES[0]; if (pl.via !== via.name) { pl.via = via.name; setCredit(); } }
    return ac;
  }
  async function refresh(force) {
    if (!pl.on || pl.busy || document.visibilityState === 'hidden') return;
    if (map.getZoom() < MIN_ZOOM) { clearMarks(); updBtn('zoom in'); return; }
    // After a few failures in a row, only try every 2 minutes, so the feeds' daily limits aren't used up on refusals.
    if (!force && pl.failed >= 3 && Date.now() - (pl.tried || 0) < SLOW) return;
    // battery saver: every 36 seconds instead of 12 (moving the map still updates straight away)
    if (!force && !pl.moved && app.saver && app.saver.on && Date.now() - (pl.tried || 0) < EVERY * 3 - 500) return;
    pl.moved = false;
    pl.busy = true; pl.tried = Date.now();
    const c = map.getCenter(), nm = radiusNm(), bb = map.getBounds().pad(0.1);
    let ac = null, blocked = 0;
    const list = sources(); if (pl.src >= list.length) pl.src = 0;
    for (let k = 0; k < list.length && !ac; k++) {
      const i = (pl.src + k) % list.length;
      try { ac = await get(i, c, nm); if (i !== pl.src) { pl.src = i; setCredit(); } } catch (e) { if (e && e.blocked) blocked++; }
    }
    pl.busy = false;
    if (!pl.on) return;
    if (!ac) {
      pl.failed++;
      const offline = navigator.onLine === false, refused = !offline && blocked === list.length, viaRelay = !!relayUrl();
      pl.why = offline ? 'offline' : refused ? 'blocked' : 'down';
      if (pl.failed === 1) toast(app.inClaude ? 'Live planes work at your GitHub Pages address.'
        : offline ? 'Live planes need a signal. Trying again when you\u2019re back online.'
        : viaRelay && refused ? 'Your planes relay turned the map away. Paste the newest relay code into Cloudflare and deploy it again.'
        : viaRelay ? 'Your planes relay isn\u2019t answering. Check its address under Planes relay address in the layers menu.'
        : refused ? 'The free plane feeds aren\u2019t letting this map read them, so no planes can show. Ships and the rest of the map still work.'
        : 'The free plane feeds aren\u2019t answering right now. Trying again every couple of minutes.', 6000);
      updBtn(offline ? 'no signal' : viaRelay && refused ? 'relay refused the map' : viaRelay ? 'relay not answering' : refused ? 'feed blocked' : 'feed down'); return;
    }
    pl.failed = 0; pl.last = Date.now();
    const seen = new Set();
    ac.forEach(a => {
      if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || !a.hex) return;
      if (!bb.contains([a.lat, a.lon])) return;
      seen.add(a.hex);
      const ground = a.alt_baro === 'ground', deg = typeof a.track === 'number' ? a.track : (typeof a.true_heading === 'number' ? a.true_heading : 0);
      let m = pl.marks.get(a.hex);
      if (!m) { m = L.marker([a.lat, a.lon], { icon: planeIcon(deg, ground), pmIgnore: true, keyboard: false, zIndexOffset: 300, title: (a.flight || a.r || a.hex).trim() }).addTo(pl.layer); pl.marks.set(a.hex, m); }
      else { m.setLatLng([a.lat, a.lon]); if (m._deg !== Math.round(deg) || m._gnd !== ground) m.setIcon(planeIcon(deg, ground)); }
      m._deg = Math.round(deg); m._gnd = ground; m._a = a;
      // the info box is tied to the plane once and stays open as it moves; its numbers refresh in place (it used to be
      // re-tied on every update, which closed it)
      if (!m.getPopup()) m.bindPopup(() => popupHtml(m._a));
      else if (m.isPopupOpen()) m.getPopup().setContent(popupHtml(a));
    });
    pl.marks.forEach((m, hex) => { if (!seen.has(hex)) { if (m.isPopupOpen && m.isPopupOpen()) return; pl.layer.removeLayer(m); pl.marks.delete(hex); } });
    pl.count = pl.marks.size; updBtn();
  }
  function clearMarks() { pl.layer.clearLayers(); pl.marks.clear(); pl.count = 0; }
  function setCredit() {
    if (!map.attributionControl) return;
    if (pl.credit) map.attributionControl.removeAttribution(pl.credit);
    const cs = relayUrl() ? (SOURCES.find(x => x.name === pl.via) || SOURCES[0]) : SOURCES[pl.src] || SOURCES[0];
    pl.credit = pl.on ? `Planes: <a href="${cs.link}" target="_blank" rel="noopener">${cs.name}</a>` : null;
    if (pl.credit) map.attributionControl.addAttribution(pl.credit);
  }
  function setOn(on, say) {
    pl.on = on; store.set(KEY, on ? '1' : '0'); clearInterval(pl.timer); pl.timer = null; setCredit();
    if (on) { pl.failed = 0; pl.layer.addTo(map); refresh(true); pl.timer = setInterval(refresh, EVERY); if (say && map.getZoom() < MIN_ZOOM) toast('Zoom in a bit to see planes', 2500); }
    else { clearMarks(); map.removeLayer(pl.layer); }
    updBtn();
    if (say) toast(on ? (relayUrl() ? 'Live planes on, through your relay' : 'Live planes on, from adsb.lol') : 'Live planes off', 2000);
  }
  let moveT = null;
  map.on('moveend', () => { if (!pl.on) return; clearTimeout(moveT); moveT = setTimeout(() => { pl.moved = true; refresh(); }, 600); });
  document.addEventListener('visibilitychange', () => { if (pl.on && document.visibilityState === 'visible') refresh(); });

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'planesBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path class="planeIco" fill="#7b1fa2" d="M12 2c.8 0 1.3.9 1.3 2v5.2l7.7 4.4v2l-7.7-2.2v4.8l2.4 1.8V22L12 21l-3.7 1v-2l2.4-1.8v-4.8L3 15.6v-2l7.7-4.4V4c0-1.1.5-2 1.3-2Z"/></svg></span><span class="pll">Live Planes</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!pl.on, true); });
  async function relayDialog() {
    if (typeof app.openDialog !== 'function') return;
    const cur = relayUrl();
    const r = await app.openDialog(`<h2>Planes Relay Address</h2>
      <p>The free plane feeds block maps on other websites. A small relay on your own free Cloudflare account fixes that. Paste its address here, for example https://planes.yourname.workers.dev</p>
      <label for="plRelay">Relay Address</label><input id="plRelay" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://\u2026workers.dev" value="${esc(cur)}">
      <p class="n">Saved on this phone only. The map sends it nothing but the area you\u2019re looking at.</p>
      <div class="row">${cur ? '<button value="clear" class="bad">Remove</button>' : ''}<button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`,
      () => { const i = document.getElementById('plRelay'); i && i.focus(); });
    if (r === 'clear') { try { localStorage.removeItem(RELAY_KEY); } catch { } store.set(RELAY_KEY, ''); toast('Relay removed', 2000); }
    else if (r === 'ok') {
      const v = ((document.getElementById('plRelay') || {}).value || '').trim().replace(/\/+$/, '');
      if (!/^https:\/\/[a-z0-9.-]+(\/[\w.-]*)*$/i.test(v)) { toast('That address should start with https://', 3000); return; }
      store.set(RELAY_KEY, v); toast('Relay saved on this phone', 2000);
    } else return;
    pl.src = 0; pl.failed = 0; pl.via = null; setCredit(); if (pl.on) refresh(true);
  }
  const set = document.createElement('button');
  set.type = 'button'; set.id = 'planesSetBtn'; set.className = 'shset';
  set.innerHTML = '<span class="aa" aria-hidden="true">\u2699</span><span>Planes Relay Address</span>';
  set.addEventListener('click', e => { e.stopPropagation(); relayDialog(); });
  function updBtn(note) {
    set.hidden = !pl.on;
    btn.setAttribute('aria-pressed', pl.on);
    btn.querySelector('.pll').textContent = !pl.on ? 'Live planes' : note ? `Live planes: ${note}` : `Live planes: ${pl.count}`;
  }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#pinGroupsBtn') || menu.querySelector('#ctrBtn'); a ? a.after(btn) : menu.appendChild(btn); btn.after(set); }

  const css = document.createElement('style');
  css.textContent = `
  .plane { display:block; width:26px; height:26px; transform-origin:50% 50%; }
  .plane svg { display:block; margin:1px; fill:#1a73e8; stroke:#fff; stroke-width:1.3; filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.5)); }
  .plane.gnd svg { fill:#757575; }
  body.hivis .plane svg { fill:#ffd600; stroke:#000; stroke-width:1.6; }
  body.dark.hivis .plane svg { fill:#00e5ff; stroke:#000; filter:drop-shadow(0 0 3px rgba(0,229,255,.8)); }
  `;
  document.head.appendChild(css);
  if (pl.on) setOn(true, false); else updBtn();
  app.planes = { pl, refresh, setOn, SOURCES, radiusNm, relayUrl, relayDialog };
})();
