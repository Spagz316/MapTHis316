// MapTHis316 add-on: Work Zones (Build 133, MJ). Massachusetts road work happening now, and planned for the next 7 days,
// from MassDOT's Work Zone Manager. Orange lines along the closed stretch (solid = now, dashed = planned) with a W pin at
// its start; the pins group into orange count bubbles when zoomed out (MJ's rule: switches show at any zoom). Tap a pin
// or a line for the road, the direction, what's closed and when. On My Map and the New England Trucking Map.
// - Off to start; it only comes back on when the app opens if Remember Live Feeds is on (MJ). It counts toward the
//   30-minute auto-off (live-timer.js).
// - Where it comes from, first one that answers wins:
//   1. your own free Work Zones key (MassDOT's Work Zones API, Connected Work Zones format), typed on this phone only
//      (myMapWorkZonesKey; plain backups leave it out like every key);
//   2. the Key Server Address, when its /status lists "wz" (relay/keys: WZ_KEY secret, "wz" in FEEDS);
//   3. MassDOT's open Work Zone Data Exchange file (no key), which carries the same work zones.
//   Whether MassDOT's own servers let a web page on another site read them couldn't be checked from here: when none
//   answers, the map says so plainly instead of showing nothing.
// - Battery: asked for every 10 minutes (30 with Battery Saver), only while the switch is on, this map is showing and the
//   screen is on; nothing runs while it's off.
(() => {
  const app = window.mapthis316, KS = window.mapthis316KS;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const ON = 'myMapWorkZones', KEY = 'myMapWorkZonesKey';
  const ORANGE = '#ef6c00';   // the 511 roadwork orange
  const API = 'https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed';
  const OPEN = 'https://feed.massdot-swzm.com/massdot_wzdx_v4.1_work_zone_feed.geojson';
  const SIGNUP = 'https://api-app.massdot-swzm.com/my-account';
  const AHEAD = 7 * 864e5, EVERY = () => (document.body.classList.contains('saver') || document.body.classList.contains('battery-saver') ? 30 : 10) * 60e3;
  const keepFeeds = () => !!(window.MT_UNITS && MT_UNITS.keepFeeds && MT_UNITS.keepFeeds());
  const wz = { on: false, items: [], unplaced: [], msg: '', at: 0, src: '', timer: null, busy: false, seq: 0 };
  const lines = L.layerGroup();
  let pins = L.layerGroup();
  let clusterP = null;
  const cluster = () => clusterP || (clusterP = (app.ensureCluster ? app.ensureCluster() : Promise.reject()).then(() => {
    const g = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true,
      iconCreateFunction: c => L.divIcon({ html: `<div style="background:${ORANGE}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc wz-bubble', iconSize: [40, 40] }) });
    pins.eachLayer(m => g.addLayer(m)); const was = map.hasLayer(pins); map.removeLayer(pins); pins = g; if (was) pins.addTo(map);
  }).catch(() => { }));
  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');

  // ---------- reading the feed (CWZ and WZDx share one shape; CWZ may come in camelCase) ----------
  const pk = (o, ...ks) => { if (!o) return undefined; for (const k of ks) if (o[k] != null) return o[k]; return undefined; };
  const word = s => String(s || '').replace(/[-_]+/g, ' ').trim().replace(/^./, c => c.toUpperCase());
  const IMPACT = { 'all-lanes-closed': 'All lanes closed', 'some-lanes-closed': 'Some lanes closed', 'some-lanes-closed-merge-left': 'Lanes closed, merge left',
    'some-lanes-closed-merge-right': 'Lanes closed, merge right', 'some-lanes-closed-split': 'Lanes closed, traffic split', 'all-lanes-open': 'All lanes open',
    'all-lanes-open-shift-left': 'All lanes open, shifted left', 'all-lanes-open-shift-right': 'All lanes open, shifted right',
    'alternating-one-way': 'One lane, taking turns each way', flagging: 'Flaggers directing traffic', 'temporary-traffic-signal': 'Temporary traffic light' };
  const DIR = { northbound: 'Northbound', southbound: 'Southbound', eastbound: 'Eastbound', westbound: 'Westbound', 'inner-loop': 'Inner loop', 'outer-loop': 'Outer loop' };
  const inches = v => (window.MT_UNITS && MT_UNITS.lu === 'm') ? `${(v * 0.0254).toFixed(1)} m` : `${Math.floor(v / 12)} ft${v % 12 ? ' ' + Math.round(v % 12) + ' in' : ''}`;
  function restriction(r) {
    const t = pk(r, 'type'), v = +pk(r, 'value'), u = String(pk(r, 'unit') || '');
    if (t === 'local-access-only') return 'Local traffic only';
    if (t === 'no-trucks') return 'No trucks';
    if (isFinite(v) && v > 0 && /width|height|length/.test(t || '')) return `${word(t.replace(/^reduced-/, ''))} limit ${/inch/.test(u) ? inches(v) : /feet|foot/.test(u) ? inches(v * 12) : v + ' ' + u}`;
    if (isFinite(v) && v > 0 && /weight/.test(t || '')) return `${word(t)} ${v} ${u}`.trim();
    if (isFinite(v) && v > 0 && /speed/.test(t || '')) return `Speed limit ${v} ${/kph|km/.test(u) ? 'km/h' : 'mph'}`;
    return t ? word(t) : '';
  }
  // GeoJSON [lng, lat] -> Leaflet lines; anything outside the world or empty is dropped (and the event listed instead)
  const okLL = c => Array.isArray(c) && isFinite(+c[0]) && isFinite(+c[1]) && Math.abs(+c[1]) <= 90 && Math.abs(+c[0]) <= 180 && !(+c[0] === 0 && +c[1] === 0);
  function shape(gm) {
    const t = gm && gm.type, c = gm && gm.coordinates;
    if (!Array.isArray(c)) return { lines: [], pts: [] };
    if (t === 'LineString') { const l = c.filter(okLL).map(p => [+p[1], +p[0]]); return { lines: l.length > 1 ? [l] : [], pts: l }; }
    if (t === 'MultiLineString') { const ls = c.map(s => (s || []).filter(okLL).map(p => [+p[1], +p[0]])).filter(l => l.length > 1); return { lines: ls, pts: ls.flat() }; }
    if (t === 'MultiPoint') { const p = c.filter(okLL).map(q => [+q[1], +q[0]]); return { lines: p.length > 1 ? [p] : [], pts: p }; }
    if (t === 'Point' && okLL(c)) return { lines: [], pts: [[+c[1], +c[0]]] };
    return { lines: [], pts: [] };
  }
  function norm(f, now) {
    const p = (f && f.properties) || {}, cd = pk(p, 'core_details', 'coreDetails') || {};
    const type = pk(cd, 'event_type', 'eventType') || 'work-zone';
    if (type !== 'work-zone' && type !== 'detour') return null;
    const start = new Date(pk(p, 'start_date', 'startDate') || 0), end = new Date(pk(p, 'end_date', 'endDate') || 0);
    if (isFinite(end) && +end > 0 && end < now) return null;                       // already over
    const planned = isFinite(start) && start > now;
    if (planned && start - now > AHEAD) return null;                                 // more than a week out
    const roads = (pk(cd, 'road_names', 'roadNames') || []).filter(Boolean).map(String);
    const dirRaw = String(pk(cd, 'direction') || '').toLowerCase(), dir = DIR[dirRaw] || '';
    const lanes = pk(p, 'lanes') || [], closed = lanes.filter(l => pk(l, 'status') === 'closed' && pk(l, 'type') !== 'shoulder').length,
      travel = lanes.filter(l => pk(l, 'type') !== 'shoulder').length;
    const work = (pk(p, 'types_of_work', 'typesOfWork') || []).map(w => word(pk(w, 'type_name', 'typeName'))).filter(Boolean);
    const from = pk(p, 'beginning_cross_street', 'beginningCrossStreet'), to = pk(p, 'ending_cross_street', 'endingCrossStreet');
    return { id: String(f.id || pk(cd, 'name') || Math.random()), type, planned, start: +start > 0 ? start : null, end: +end > 0 ? end : null,
      road: roads.join(' / ') || 'Road not named', dir, impact: IMPACT[pk(p, 'vehicle_impact', 'vehicleImpact')] || '',
      lanes: travel && closed ? `${closed} of ${travel} lanes closed` : '', work: work.join(', '), desc: String(pk(cd, 'description') || '').slice(0, 300),
      between: from && to ? `Between ${from} and ${to}` : from ? `From ${from}` : to ? `To ${to}` : '',
      limits: (pk(p, 'restrictions') || []).map(restriction).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', '),
      geo: shape(f.geometry) };
  }
  const when = it => {
    const day = d => d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const time = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const sameDay = it.start && it.end && it.start.toDateString() === it.end.toDateString();
    if (it.planned) return 'Planned: ' + (it.start ? day(it.start) : 'start not given') + (it.end ? ' to ' + (sameDay ? time(it.end) : day(it.end)) : '');
    return 'Now' + (it.end ? ', until ' + day(it.end) : ', end time not given');
  };
  function card(it) {
    const d = document.createElement('div'); d.className = 'pop wz-pop';
    d.innerHTML = '<b></b><p class="k"></p><p class="i"></p><p class="u"></p><p class="n"></p>';
    d.querySelector('b').textContent = it.road + (it.dir ? ' \u00b7 ' + it.dir : '');
    d.querySelector('.k').textContent = [it.type === 'detour' ? 'Detour' : 'Road work', it.impact, it.lanes, it.limits].filter(Boolean).join(' \u00b7 ');
    d.querySelector('.i').textContent = [it.work, it.desc, it.between].filter(Boolean).join('. ');
    d.querySelector('.u').textContent = when(it);
    d.querySelector('.n').textContent = 'From MassDOT\u2019s Work Zone Manager. Plans change, so posted signs and flaggers always win.';
    return d;
  }
  function draw(list) {
    lines.clearLayers(); pins.clearLayers();
    list.forEach(it => {
      const pop = () => card(it);
      it.geo.lines.forEach(l => L.polyline(l, { color: ORANGE, weight: 5, opacity: it.planned ? .7 : .9, dashArray: it.planned ? '8 7' : null, pmIgnore: true, className: 'wz-line' + (it.planned ? ' wz-plan' : '') }).bindPopup(pop).addTo(lines));
      const at = it.geo.pts[0];
      pins.addLayer(L.marker(at, { icon: L.divIcon({ className: '', iconSize: [24, 24], html: `<span class="atpin wz-pin${it.planned ? ' wz-plan' : ''}" style="background:${ORANGE}">W</span>` }), pmIgnore: true, keyboard: false, title: it.road }).bindPopup(pop));
    });
  }

  // ---------- where to ask ----------
  function sources() {
    const k = (store.get(KEY) || '').trim(), out = [];
    // the key goes as the apiKey address part MassDOT's documentation offers, so the browser asks without a pre-check
    if (k) out.push({ id: 'key', url: `${API}?apiKey=${encodeURIComponent(k)}`, name: 'MassDOT (your key)' });
    if (KS && KS.has && KS.has('wz')) out.push({ id: 'ks', url: `${KS.url()}/workzones`, name: 'MassDOT (key server)' });
    out.push({ id: 'open', url: OPEN, name: 'MassDOT (open feed)' });
    return out;
  }
  async function load(force) {
    if (!wz.on || !allowed() || wz.busy) return;
    if (!force && document.hidden) return;
    wz.busy = true; const seq = ++wz.seq, now = new Date();
    let got = null, keyFailed = '', used = null;
    for (const s of sources()) {
      try {
        const r = await fetch(s.url, { cache: 'no-store' });
        if (!r.ok) { if (s.id === 'key') keyFailed = r.status === 401 || r.status === 403 ? 'turned down' : r.status === 429 ? 'busy' : 'no answer'; continue; }
        const j = await r.json();
        if (!j || !Array.isArray(j.features)) throw new Error('shape');
        got = j; used = s; break;
      } catch { if (s.id === 'key') keyFailed = keyFailed || 'blocked'; }
    }
    wz.busy = false;
    if (seq !== wz.seq || !wz.on) return;
    if (!got) {
      wz.msg = 'Work Zones wouldn\u2019t load here. MassDOT\u2019s servers may not let web pages on other sites read them, or there\u2019s no signal. A Key Server Address with Work Zones switched on fixes that.';
      wz.items = []; wz.unplaced = []; draw([]); refresh(); return;
    }
    const list = got.features.map(f => norm(f, now)).filter(Boolean);
    wz.items = list.filter(it => it.geo.pts.length); wz.unplaced = list.filter(it => !it.geo.pts.length);
    draw(wz.items); wz.at = Date.now(); wz.src = used.id;
    const nNow = wz.items.filter(it => !it.planned).length, nPlan = wz.items.length - nNow;
    wz.msg = `Work Zones from ${used.name}: ${nNow} now, ${nPlan} planned in the next 7 days, checked ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
      + (wz.unplaced.length ? ` ${wz.unplaced.length} more have no map spot; they\u2019re listed under Work Zones Key.` : '')
      + (keyFailed && used.id !== 'key' ? (keyFailed === 'turned down' ? ' MassDOT turned your key down, so the open feed is showing.' : ' Your key couldn\u2019t be used from this web page, so another source is showing.') : '');
    refresh();
  }
  function refresh() {
    btn.setAttribute('aria-pressed', String(wz.on));
    if (typeof app.updLegend === 'function') app.updLegend();
  }
  function apply() {
    const show = wz.on && allowed();
    if (show) { cluster(); if (!map.hasLayer(lines)) lines.addTo(map); if (!map.hasLayer(pins)) pins.addTo(map); }
    else { map.removeLayer(lines); map.removeLayer(pins); }
    btn.hidden = keyBtn.hidden = !allowed();
  }
  function setOn(on, say) {
    wz.on = !!on; store.set(ON, wz.on ? '1' : '0'); clearInterval(wz.timer); wz.timer = null;
    if (wz.on) {
      apply(); load(true);
      wz.timer = setInterval(() => { if (wz.on && !document.hidden && Date.now() - wz.at >= EVERY() - 5000) load(); }, 60e3);
    } else { wz.seq++; lines.clearLayers(); pins.clearLayers(); wz.items = []; wz.unplaced = []; wz.msg = ''; apply(); }
    refresh();
    if (say) toast(wz.on ? 'Work Zones on: Massachusetts road work now (solid orange) and planned this week (dashed).' : 'Work Zones off', 3200);
  }
  // back to the screen after a while: catch up once instead of on a timer in the background
  document.addEventListener('visibilitychange', () => { if (!document.hidden && wz.on && Date.now() - wz.at >= EVERY()) load(); });
  document.addEventListener('mapthis316:map', () => setTimeout(() => { apply(); if (wz.on && allowed() && !wz.items.length) load(); }, 0));

  // ---------- the switch and its key row, in Layers > Traffic & Weather ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'wzBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3 4 20h16Z" fill="${ORANGE}"/><path d="M8.6 13h6.8M7 16.6h10" stroke="#fff" stroke-width="2"/></svg></span>Work Zones`
    + '<small class="mh">Massachusetts road work now (solid orange) and planned this week (dashed). Tap one for the road, lanes and times.</small>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!wz.on, true); });
  const keyBtn = document.createElement('button');
  keyBtn.type = 'button'; keyBtn.id = 'wzKeyBtn'; keyBtn.className = 'shset';
  keyBtn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="8" cy="12" r="4" stroke="${ORANGE}" stroke-width="2.2"/><path d="M12 12h9M18 12v3M21 12v2" stroke="${ORANGE}" stroke-width="2.2" stroke-linecap="round"/></svg></span>Work Zones Key`
    + '<small class="mh">Your own free MassDOT key, typed on this phone only.</small>';
  keyBtn.addEventListener('click', e => { e.stopPropagation(); keyBox(); });
  const legend = menu.querySelector('#legend');
  [btn, keyBtn].forEach(b => legend ? menu.insertBefore(b, legend) : menu.appendChild(b));

  async function keyBox() {
    if (!app.openDialog) return;
    const has = !!(store.get(KEY) || '').trim(), esc = app.esc || (s => String(s));
    const un = wz.unplaced.slice(0, 30);
    const r = await app.openDialog(`<h2>Work Zones Key</h2>
      <p class="hint">Work zones come from MassDOT. Each person needs their own free key: make a free account on MassDOT\u2019s Work Zones API site, then make a key on its My Account page and paste it here.</p>
      <label for="wzKey">Work Zones Key</label><input type="text" id="wzKey" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${has ? 'A key is saved on this phone. Paste a new one to change it.' : 'Paste your key'}">
      <p class="hint wz-link"><a href="${SIGNUP}" target="_blank" rel="noopener">Get Your Free Key from MassDOT</a> (opens MassDOT\u2019s site)</p>
      <p class="hint">The key stays only on this phone, in this browser. It isn\u2019t part of the map\u2019s files, shares or plain backups.</p>
      <p class="hint">MassDOT may not let web pages on other sites read its feed with a key. If it won\u2019t load, a Key Server Address with Work Zones switched on fixes that, and MassDOT\u2019s open feed is tried too.</p>
      ${un.length ? `<h3 class="wz-uh">Not on the Map</h3><p class="hint">These came without a map spot, so they\u2019re listed instead of guessed.</p><ul class="wz-un">${un.map(it => `<li><b>${esc(it.road)}${it.dir ? ' \u00b7 ' + esc(it.dir) : ''}</b><br>${esc([it.impact, it.between, when(it)].filter(Boolean).join(' \u00b7 '))}</li>`).join('')}</ul>` : ''}
      <div class="row">${has ? '<button value="del" class="bad">Remove Key</button>' : ''}<button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`);
    if (r === 'del') { store.set(KEY, ''); toast('Work Zones key removed from this phone', 2600); if (wz.on) load(true); return; }
    if (r !== 'ok') return;
    const v = ((document.getElementById('wzKey') || {}).value || '').trim();
    if (v) { store.set(KEY, v); toast('Work Zones key saved on this phone', 2400); }
    if (wz.on) load(true); else if (v) setOn(true, true);
  }

  const css = document.createElement('style');
  css.textContent = `
  .atpin.wz-plan { opacity:.85; border-style:dashed; }
  .marker-cluster.wz-bubble div { width:30px; height:30px; margin:5px; font-size:13px; }
  .wz-pop .u { font-weight:600; }
  dialog .wz-un { margin:4px 0 8px; padding-left:18px; max-height:180px; overflow:auto; font-size:13px; }
  dialog .wz-uh { margin:12px 0 2px; font-size:15px; }
  dialog .wz-link a { font-weight:700; }`;
  document.head.appendChild(css);

  app.workZones = { setOn, load, sources, keyBox, get on() { return wz.on; }, get shown() { return wz.on && allowed(); }, get msg() { return wz.msg; }, get items() { return wz.items; }, get unplaced() { return wz.unplaced; }, get src() { return wz.src; }, lines, get pins() { return pins; } };
  apply();
  // live feeds start off unless Remember Live Feeds is on (MJ)
  if (store.get(ON) === '1' && keepFeeds()) setOn(true, false); else { wz.on = false; if (!keepFeeds()) store.set(ON, '0'); refresh(); }   // review fix: no stale saved switch
})();
