// MapTHis316 add-on: live ships overlay.
// Ship positions from Open Waters AIS (openwaters.io/ais), free for personal, non-commercial use. It needs no key; a free
// personal token raises its limits and, if you add one, is kept only in this browser (localStorage), never in this code.
// Connects only while the layer is on, asks only for the area in view, and disconnects when switched off or when the
// page is hidden. Each data source keeps its own terms, so the credit line Open Waters sends is shown on the map.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store, toast = app.toast || (() => { }), openDialog = app.openDialog;
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapShips', TOKEN_KEY = 'myMapOwToken', URL_WS = 'wss://ais.openwaters.io/v1/stream';
  const MIN_ZOOM = 7, MAX_SHIPS = 1500, STALE_MS = 20 * 60 * 1000;
  const sh = { on: store.get(KEY) === '1' && !!(window.MT_UNITS && MT_UNITS.keepFeeds && MT_UNITS.keepFeeds()), layer: L.layerGroup(), ships: new Map(), ws: null, area: 100, credits: new Set(), credit: null,
    retry: 0, retryT: null, subT: null, sweepT: null, status: '', welcomed: false, closedByUs: false, warnedErr: false };

  // ---- reading AIS fields (Open Waters sends the decoded message with go-ais field names) ----
  const num = v => typeof v === 'number' && isFinite(v) ? v : null;
  function fields(ev) {
    const m = ev.message || {}, out = {};
    const pos = m.PositionReport || m.StandardClassBPositionReport || m.ExtendedClassBPositionReport || m;
    const sog = num(pos.Sog), cog = num(pos.Cog), hdg = num(pos.TrueHeading);
    if (sog != null && sog < 102.2) out.sog = sog;          // 102.3 means not available
    if (cog != null && cog < 360) out.cog = cog;             // 360 means not available
    if (hdg != null && hdg < 360) out.hdg = hdg;             // 511 means not available
    if (num(pos.NavigationalStatus) != null && (m.PositionReport || pos.NavigationalStatus != null)) out.nav = pos.NavigationalStatus;
    const st = m.ShipStaticData, sd = m.StaticDataReport, ex = m.ExtendedClassBPositionReport;
    const nm = (st && st.Name) || (sd && sd.ReportA && sd.ReportA.Valid !== false && sd.ReportA.Name) || (ex && ex.Name) || (m.Name) || '';
    if (nm && String(nm).replace(/[@\s]/g, '')) out.name = String(nm).replace(/@+$/, '').trim();
    const ty = num(st && st.Type) ?? num(sd && sd.ReportB && sd.ReportB.ShipType) ?? num(ex && ex.Type);
    if (ty) out.type = ty;
    if (st && st.Destination && String(st.Destination).replace(/[@\s]/g, '')) out.dest = String(st.Destination).replace(/@+$/, '').trim();
    if (st && st.CallSign) out.call = String(st.CallSign).replace(/@+$/, '').trim();
    return out;
  }
  const NAV = ['Under way using engine', 'At anchor', 'Not under command', 'Restricted manoeuvrability', 'Constrained by draught', 'Moored', 'Aground', 'Fishing', 'Under way sailing'];
  function kind(t) {
    if (!t) return { k: 'other', label: 'Vessel' };
    if (t === 30) return { k: 'fish', label: 'Fishing' };
    if (t === 31 || t === 32 || t === 52) return { k: 'tug', label: t === 52 ? 'Tug' : 'Towing' };
    if (t === 35) return { k: 'gov', label: 'Military' };
    if (t === 36) return { k: 'pleasure', label: 'Sailing' };
    if (t === 37) return { k: 'pleasure', label: 'Pleasure Craft' };
    if (t >= 40 && t < 50) return { k: 'pass', label: 'High-speed Craft' };
    if (t === 51) return { k: 'gov', label: 'Search and Rescue' };
    if (t === 55) return { k: 'gov', label: 'Law Enforcement' };
    if (t === 50) return { k: 'gov', label: 'Pilot' };
    if (t >= 50 && t < 60) return { k: 'other', label: 'Special Craft' };
    if (t >= 60 && t < 70) return { k: 'pass', label: 'Passenger' };
    if (t >= 70 && t < 80) return { k: 'cargo', label: 'Cargo' };
    if (t >= 80 && t < 90) return { k: 'tanker', label: 'Tanker' };
    return { k: 'other', label: 'Vessel' };
  }
  const shipIcon = s => {
    const k = kind(s.type).k, deg = s.hdg ?? s.cog, still = s.sog != null && s.sog < 0.5;
    return L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -9],
      html: still || deg == null
        ? `<span class="ship k-${k} still"><svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="5"/></svg></span>`
        : `<span class="ship k-${k}" style="transform:rotate(${Math.round(deg)}deg)"><svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><path d="M11 1.5 16.5 19 11 15.5 5.5 19Z"/></svg></span>` });
  };
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m === 1 ? '1 min ago' : `${m} min ago`; };
  function popupHtml(s) {
    const kd = kind(s.type);
    const spd = s.sog != null ? `${s.sog.toFixed(1)} knots (${window.MT_UNITS.speed(s.sog * 1.15078)} ${window.MT_UNITS.su})` : 'not reported';
    const course = s.hdg != null ? `${Math.round(s.hdg)}\u00b0` : s.cog != null ? `${Math.round(s.cog)}\u00b0` : null;
    return `<div class="pop"><b>${esc(s.name || 'MMSI ' + s.mmsi)}</b><p>${esc(kd.label)}${s.name ? ' \u00b7 MMSI ' + s.mmsi : ''}${s.call ? ' \u00b7 ' + esc(s.call) : ''}</p>
      <p>Speed: ${spd}${course ? `<br>Heading: ${course}` : ''}${s.nav != null && NAV[s.nav] ? `<br>${NAV[s.nav]}` : ''}${s.dest ? `<br>Destination: ${esc(s.dest)}` : ''}<br>Heard ${ago(s.t)}</p>
      <p class="n">Live from <a href="https://openwaters.io/ais/" target="_blank" rel="noopener">Open Waters AIS</a>${s.credit ? ': ' + esc(s.credit) : ''}. Not for navigation.</p></div>`;
  }

  // ---- the area we ask for: what's in view, kept inside the area Open Waters allows ----
  function viewBox() {
    const b = map.getBounds().pad(0.1);
    let s = Math.max(-90, b.getSouth()), n = Math.min(90, b.getNorth()), w = Math.max(-180, b.getWest()), e = Math.min(180, b.getEast());
    const lim = Math.max(1, (sh.area || 100) * 0.95);
    let h = n - s, wd = e - w;
    if (h * wd > lim) {          // too big for the limit: shrink around the centre, keeping the shape
      const f = Math.sqrt(lim / (h * wd)), c = map.getCenter();
      h *= f; wd *= f; s = c.lat - h / 2; n = c.lat + h / 2; w = c.lng - wd / 2; e = c.lng + wd / 2;
    }
    const r = v => Math.round(v * 1e4) / 1e4;
    return [r(s), r(w), r(n), r(e)];
  }
  function subscribe() {
    if (!sh.ws || sh.ws.readyState !== 1) return;
    if (map.getZoom() < MIN_ZOOM) { if (sh.box) sh.ws.send(JSON.stringify({ type: 'unsubscribe' })); sh.box = null; clearShips(); updBtn(); return; }   // an empty subscribe would mean the whole world
    sh.box = viewBox();
    sh.ws.send(JSON.stringify({ type: 'subscribe', bbox: [sh.box], snapshot: true }));
    updBtn();
  }

  // ---- the connection ----
  function connect() {
    if (!sh.on || sh.ws || document.visibilityState === 'hidden') return;
    const tok = store.get(TOKEN_KEY);
    let ws;
    try { ws = new WebSocket(tok ? `${URL_WS}?key=${encodeURIComponent(tok)}` : URL_WS); } catch (e) { fail('blocked'); return; }
    sh.ws = ws; sh.closedByUs = false; sh.welcomed = false; updBtn('connecting');
    ws.onopen = () => { sh.retry = 0; };
    ws.onmessage = e => {
      let ev; try { ev = JSON.parse(e.data); } catch { return; }
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'welcome') {
        sh.welcomed = true;
        const a = ev.limits && num(ev.limits.area); if (a && a > 0) sh.area = a;
        subscribe(); return;
      }
      if (ev.type === 'error') {
        if (!sh.warnedErr) { sh.warnedErr = true; toast('Open Waters turned down the ship request. Try zooming in.', 3500); }
        updBtn('zoom in'); return;
      }
      if (ev.type === 'event') onEvent(ev);
    };
    ws.onerror = () => { };
    ws.onclose = e => {
      if (sh.ws !== ws) return;
      sh.ws = null;
      if (sh.closedByUs || !sh.on) return;
      if (!sh.welcomed && sh.retry === 0) fail('noconnect');
      sh.retry++;
      const wait = [5, 15, 30, 60, 120][Math.min(sh.retry - 1, 4)] * 1000;
      updBtn(e && e.code === 1008 ? 'busy, retrying' : 'reconnecting');
      clearTimeout(sh.retryT); sh.retryT = setTimeout(connect, wait);
    };
  }
  function fail(why) {
    toast(app.inClaude ? 'Live ships work at your GitHub Pages address.' : why === 'blocked' ? 'This browser won\u2019t open the ship feed.' : 'Couldn\u2019t reach Open Waters for ships just now. Trying again shortly.', 3500);
  }
  function disconnect() {
    clearTimeout(sh.retryT); sh.retryT = null;
    if (sh.ws) { sh.closedByUs = true; try { sh.ws.close(1000); } catch { } sh.ws = null; }
  }

  function onEvent(ev) {
    const mmsi = num(ev.mmsi); if (!mmsi) return;
    const lat = num(ev.lat), lon = num(ev.lon);
    let s = sh.ships.get(mmsi);
    if (!s) {
      if (lat == null || lon == null) return;
      if (sh.ships.size >= MAX_SHIPS) return;
      s = { mmsi, t: 0 }; sh.ships.set(mmsi, s);
    }
    Object.assign(s, fields(ev));
    const t = Date.parse(ev.time); s.t = isFinite(t) ? Math.min(t, Date.now()) : Date.now();
    if (typeof ev.attribution === 'string' && ev.attribution) { s.credit = ev.attribution.slice(0, 300); if (!sh.credits.has(s.credit) && sh.credits.size < 6) { sh.credits.add(s.credit); setCredit(); } }
    if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) s.ll = [lat, lon];
    if (!s.ll) return;
    const look = `${s.type || 0}|${Math.round(s.hdg ?? s.cog ?? -1)}|${s.sog != null && s.sog < 0.5}`;
    if (!s.m) { s.m = L.marker(s.ll, { icon: shipIcon(s), pmIgnore: true, keyboard: false, zIndexOffset: 250, title: s.name || 'MMSI ' + mmsi }).addTo(sh.layer); s.m.bindPopup(() => popupHtml(s)); }
    else { s.m.setLatLng(s.ll); if (s.look !== look) s.m.setIcon(shipIcon(s)); if (s.name && s.m.options.title !== s.name) s.m.options.title = s.name; }
    s.look = look;
    countSoon();
  }
  let countT = null;
  const countSoon = () => { if (!countT) countT = setTimeout(() => { countT = null; updBtn(); }, 800); };
  function sweep() {
    const now = Date.now(), b = map.getBounds().pad(0.3);
    sh.ships.forEach((s, k) => {
      const old = now - s.t > STALE_MS, away = s.ll && !b.contains(s.ll);
      if ((old || away) && !(s.m && s.m.isPopupOpen && s.m.isPopupOpen())) { if (s.m) sh.layer.removeLayer(s.m); sh.ships.delete(k); }
    });
    updBtn();
  }
  function clearShips() { sh.layer.clearLayers(); sh.ships.clear(); }
  function setCredit() {
    if (!map.attributionControl) return;
    if (sh.credit) map.attributionControl.removeAttribution(sh.credit);
    const extra = [...sh.credits].filter(c => !/^Open Waters AIS\.?$/i.test(c)).map(esc).join('; ');
    sh.credit = sh.on ? `Ships: <a href="https://openwaters.io/ais/" target="_blank" rel="noopener">Open Waters AIS</a>${extra ? ' (' + extra + ')' : ''}` : null;
    if (sh.credit) map.attributionControl.addAttribution(sh.credit);
  }

  function setOn(on, say) {
    sh.on = on; store.set(KEY, on ? '1' : '0');
    clearInterval(sh.sweepT); sh.sweepT = null;
    if (on) {
      sh.layer.addTo(map); sh.warnedErr = false; sh.retry = 0; connect(); sh.sweepT = setInterval(sweep, 30000);
      if (say && map.getZoom() < MIN_ZOOM) toast('Zoom in a bit to see ships', 2500);
    } else { disconnect(); clearShips(); sh.credits.clear(); map.removeLayer(sh.layer); }
    setCredit(); updBtn();
    if (say) toast(on ? 'Live ships on, from Open Waters AIS' : 'Live ships off', 2000);
  }
  map.on('moveend', () => { if (!sh.on) return; clearTimeout(sh.subT); sh.subT = setTimeout(() => { subscribe(); sweep(); }, 800); });
  document.addEventListener('visibilitychange', () => {
    if (!sh.on) return;
    if (document.visibilityState === 'hidden') disconnect(); else { sh.retry = 0; connect(); }
  });

  async function tokenDialog() {
    if (typeof openDialog !== 'function') return;
    const has = !!store.get(TOKEN_KEY);
    const r = await openDialog(`<h2>Live Ships</h2>
      <p>Ships come from <b>Open Waters AIS</b>, free for personal, non-commercial use. It works without a token. A free personal token gives a bigger area and more updates.</p>
      <label for="owTok">Personal Token (Optional)</label><input id="owTok" type="password" autocomplete="off" spellcheck="false" placeholder="${has ? 'Saved on this phone' : 'Paste your token'}">
      <p class="n">The token stays in this browser only and is sent only to Open Waters when ships are on. Coverage depends on who is listening near you, so some boats won\u2019t show. Not for navigation.</p>
      <div class="row">${has ? '<button value="clear" class="bad">Remove Token</button>' : ''}<button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`,
      () => { const i = document.getElementById('owTok'); i && i.focus(); });
    if (r === 'clear') { store.set(TOKEN_KEY, ''); try { localStorage.removeItem(TOKEN_KEY); } catch { } toast('Token removed', 2000); }
    else if (r === 'ok') {
      const v = ((document.getElementById('owTok') || {}).value || '').trim();
      if (v) { if (!/^[\x21-\x7e]{8,4096}$/.test(v)) { toast('That doesn\u2019t look like a token', 2500); return; } store.set(TOKEN_KEY, v); toast('Token saved on this phone', 2000); }
    } else return;
    if (sh.on) { disconnect(); sh.retry = 0; connect(); }
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'shipsBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path class="shipIco" fill="#1565c0" d="M4 15h16l-2.5 5h-11zM7 14V8h4V4h2v4h4v6z"/></svg></span><span class="shl">Live Ships</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!sh.on, true); });
  const set = document.createElement('button');
  set.type = 'button'; set.id = 'shipsSetBtn'; set.className = 'shset';
  set.innerHTML = '<span class="aa" aria-hidden="true">\u2699</span><span>Ships Token (Optional)</span>';
  set.addEventListener('click', e => { e.stopPropagation(); tokenDialog(); });
  function updBtn(note) {
    btn.setAttribute('aria-pressed', sh.on); set.hidden = !sh.on;
    const n = sh.ships.size;
    if (!note && sh.on && sh.ws && map.getZoom() < MIN_ZOOM) note = 'zoom in';
    btn.querySelector('.shl').textContent = !sh.on ? 'Live ships' : note ? `Live ships: ${note}` : !sh.ws ? 'Live ships: offline' : `Live ships: ${n}`;
  }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#planesSetBtn') || menu.querySelector('#planesBtn') || menu.querySelector('#ctrBtn'); a ? a.after(btn) : menu.appendChild(btn); btn.after(set); }

  const css = document.createElement('style');
  css.textContent = `
  .ship { display:block; width:22px; height:22px; transform-origin:50% 50%; }
  .ship svg { display:block; stroke:#fff; stroke-width:1.4; filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.5)); fill:#607d8b; }
  .ship.k-cargo svg { fill:#2e7d32; } .ship.k-tanker svg { fill:#c62828; } .ship.k-pass svg { fill:#1565c0; }
  .ship.k-fish svg { fill:#ef6c00; } .ship.k-tug svg { fill:#00838f; } .ship.k-pleasure svg { fill:#8e24aa; } .ship.k-gov svg { fill:#212121; }
  .ship.still svg { opacity:.85; }
  body.hivis .ship svg { stroke:#000; stroke-width:1.8; }
  body.dark.hivis .ship svg { stroke:#fff; filter:drop-shadow(0 0 3px rgba(255,255,255,.7)); }
  .lmenu .shset { font-size:.92em; }
  `;
  document.head.appendChild(css);
  if (sh.on) setOn(true, false); else updBtn();
  app.ships = { sh, setOn, connect, disconnect, subscribe, viewBox, fields, kind, tokenDialog, onEvent, sweep };
})();
