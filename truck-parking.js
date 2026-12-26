// MapTHis316 add-on: Live Truck Parking (Build 136, MJ's Build G, truck safety). On the New England Trucking Map only.
// - Open truck spaces right now at the rest areas and lots that states count with sensors (TPIMS, the Truck Parking
//   Information Management System of the MAASTO states). Each pin shows the open spaces and a color: green Plenty, amber
//   Few, red Full, with the time the state last counted. Tap one for the highway, the trend and Directions.
// - Where no state feed covers the area (New England has none yet), the plain truck parking spots from OpenStreetMap show
//   instead, as grey P pins clearly labeled "No live count here".
// - Feeds used, all free and with no key: Illinois, Kentucky and Minnesota (their own public files), and Ohio, whose file is
//   on a plain http address a web page can't read, so Ohio only works through the Key Server Address ("tpims" in its FEEDS,
//   relay/keys /tpims/... route, off until MJ lists it). The other states (Iowa, Kansas, Michigan, Wisconsin) hand out their
//   feeds by sign-up only, so they aren't here. Whether each state's server lets a web page on another site read it can't
//   be checked from here: when one doesn't answer, the key server is tried, and the map says plainly what didn't load.
// - Battery: off to start (live feeds start off; it only comes back on at start-up when Remember Live Feeds is on). Only
//   the states in view are asked, every 5 minutes (10 with Battery Saver), only while the switch is on, this map is showing
//   and the screen is on. A newer ask cancels the older one. Each state's list of sites is kept on the phone for a week.
(() => {
  const app = window.mapthis316, KS = window.mapthis316KS;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const ON = 'myMapLivePark', SITES = 'myMapTpimsSites:';
  const GREEN = '#2e7d32', AMBER = '#f9a825', RED = '#c62828', GREY = '#78909c', ORANGE = '#e65100';
  const EVERY = () => (document.body.classList.contains('saver') || document.body.classList.contains('battery-saver') ? 10 : 5) * 60e3;
  const STALE = 30 * 60e3;   // a count older than this shows as old
  const keepFeeds = () => !!(window.MT_UNITS && MT_UNITS.keepFeeds && MT_UNITS.keepFeeds());
  // box: south, west, north, east (a little wider than the state, so a lot just over the line still counts)
  const FEEDS = [
    { st: 'IL', name: 'Illinois', box: [36.9, -91.6, 42.6, -87.0], dyn: 'https://truckparking.travelmidwest.com/TPIMS_Dynamic.json', sta: 'https://truckparking.travelmidwest.com/TPIMS_Static.json' },
    { st: 'KY', name: 'Kentucky', box: [36.4, -89.6, 39.2, -81.9], dyn: 'https://trimarc.org/dat/tpims/TPIMS_Dynamic.json', sta: 'https://trimarc.org/dat/tpims/TPIMS_Static.json' },
    { st: 'MN', name: 'Minnesota', box: [43.4, -97.3, 49.4, -89.4], dyn: 'https://iris.dot.state.mn.us/iris/TPIMS_dynamic', sta: 'https://iris.dot.state.mn.us/iris/TPIMS_static' },
    { st: 'OH', name: 'Ohio', box: [38.3, -84.9, 42.0, -80.5], relayOnly: true }];
  const lp = { on: false, sites: new Map(), counts: new Map(), msg: '', at: 0, timer: null, seq: 0, ctl: null, failed: [], osm: new Map(), osmKey: '', osmSeq: 0, osmMsg: '' };
  let pins = L.layerGroup(), clusterP = null;
  const cluster = () => clusterP || (clusterP = (app.ensureCluster ? app.ensureCluster() : Promise.reject()).then(() => {
    const g = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 44, chunkedLoading: true, disableClusteringAtZoom: 12,
      iconCreateFunction: c => L.divIcon({ html: `<div style="background:${ORANGE}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc lp-bubble', iconSize: [40, 40] }) });
    pins.eachLayer(m => g.addLayer(m)); const was = map.hasLayer(pins); map.removeLayer(pins); pins = g; if (was) pins.addTo(map);
  }).catch(() => { }));
  const allowed = () => (app.curMap || 'main') === 'trk';
  const shown = () => lp.on && allowed();

  // ---------- the state's files (TPIMS: the same shape in every state) ----------
  const num = v => { const n = parseInt(v, 10); return isFinite(n) ? n : null; };
  const okLL = (la, ln) => isFinite(la) && isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && !(la === 0 && ln === 0);
  const DIRS = { N: 'Northbound', S: 'Southbound', E: 'Eastbound', W: 'Westbound', NB: 'Northbound', SB: 'Southbound', EB: 'Eastbound', WB: 'Westbound' };
  function readSites(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(s => {
      const loc = (s && s.location) || {}, la = +loc.latitude, ln = +loc.longitude;
      if (!s || !s.siteId || !okLL(la, ln)) return;
      out.push({ id: String(s.siteId).slice(0, 60), name: String(s.name || 'Truck Parking').slice(0, 80), lat: la, lng: ln,
        hwy: String(s.relevantHighway || '').slice(0, 20), mile: String(s.referencePost || '').slice(0, 10), exit: String(s.exitID || '').slice(0, 10),
        dir: DIRS[String(s.directionOfTravel || '').toUpperCase()] || '', cap: num(s.capacity) || 0, own: s.ownership === 'PR' ? 'Private' : s.ownership === 'PU' ? 'Public' : '',
        amen: (Array.isArray(s.amenities) ? s.amenities : []).map(a => String(a).slice(0, 40)).slice(0, 8) });
    });
    return out;
  }
  function readCounts(list) {
    const out = new Map();
    (Array.isArray(list) ? list : []).forEach(d => {
      if (!d || !d.siteId) return;
      const t = Date.parse(d.timeStamp);
      out.set(String(d.siteId).slice(0, 60), { avail: num(d.reportedAvailable), cap: num(d.capacity), open: d.open !== false, trust: d.trustData !== false,
        trend: String(d.trend || '').toUpperCase(), at: isFinite(t) ? t : 0 });
    });
    return out;
  }
  function sources(f, kind) {
    const out = [];
    if (!f.relayOnly) out.push({ id: 'direct', url: kind === 'dyn' ? f.dyn : f.sta });
    if (KS && KS.has && KS.has('tpims')) out.push({ id: 'ks', url: `${KS.url()}/tpims/${f.st.toLowerCase()}/${kind === 'dyn' ? 'dynamic' : 'static'}` });
    return out;
  }
  async function getJSON(f, kind, signal) {
    for (const s of sources(f, kind)) {
      try {
        const r = await fetch(s.url, { cache: 'no-store', signal });
        if (!r.ok) continue;
        const j = await r.json(); if (Array.isArray(j)) return { j, via: s.id };
      } catch (e) { if (e && e.name === 'AbortError') throw e; }
    }
    return null;
  }
  async function sitesOf(f, signal) {
    if (lp.sites.has(f.st)) return lp.sites.get(f.st);
    try { const c = JSON.parse(store.get(SITES + f.st) || 'null'); if (c && Array.isArray(c.list) && Date.now() - c.at < 7 * 864e5) { lp.sites.set(f.st, c.list); return c.list; } } catch { }
    const got = await getJSON(f, 'sta', signal); if (!got) return null;
    const list = readSites(got.j); lp.sites.set(f.st, list);
    try { store.set(SITES + f.st, JSON.stringify({ at: Date.now(), list })); } catch { }
    return list;
  }
  // which state feeds cover what's on screen
  function inView() {
    const b = map.getBounds().pad(0.2);
    return FEEDS.filter(f => b.intersects(L.latLngBounds([f.box[0], f.box[1]], [f.box[2], f.box[3]])));
  }

  // ---------- the pins ----------
  const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function level(c) {
    if (!c || c.avail == null) return { k: 'unknown', color: GREY, word: 'No count right now' };
    const cap = c.cap || 0, old = c.at && Date.now() - c.at > STALE;
    if (!c.open) return { k: 'closed', color: RED, word: 'Closed' };
    if (!c.trust || old) return { k: 'old', color: GREY, word: old ? 'Count may be old' : 'Count may be off' };
    if (c.avail <= 0) return { k: 'full', color: RED, word: 'Full' };
    if (c.avail <= Math.max(3, Math.round(cap * 0.15))) return { k: 'few', color: AMBER, word: 'Few' };
    return { k: 'plenty', color: GREEN, word: 'Plenty' };
  }
  const TREND = { FILLING: 'Filling up', EMPTYING: 'Emptying out', STEADY: 'Steady', CLEARING: 'Emptying out' };
  function card(site, f) {
    const c = lp.counts.get(site.id), lv = level(c), cap = (c && c.cap) || site.cap;
    const d = document.createElement('div'); d.className = 'pop lp-pop';
    d.innerHTML = '<b></b><p class="lp-c"><span class="lp-dot"></span><span class="lp-w"></span></p><p class="k"></p><p class="u"></p><p class="i"></p><p class="n"></p><div class="acts"><button type="button" data-a="dir">Directions</button></div>';
    d.querySelector('b').textContent = site.name;
    d.querySelector('.lp-dot').style.background = lv.color;
    d.querySelector('.lp-w').textContent = c && c.avail != null ? `${Math.max(0, c.avail)} open${cap ? ` of ${cap}` : ''} truck spaces \u00b7 ${lv.word}` : lv.word;
    d.querySelector('.k').textContent = [site.hwy && site.hwy + (site.dir ? ' ' + site.dir : ''), site.mile && 'mile ' + site.mile, site.exit && 'exit ' + site.exit, c && TREND[c.trend]].filter(Boolean).join(' \u00b7 ');
    d.querySelector('.u').textContent = c && c.at ? `Updated ${clock(c.at)}` : 'No update time given';
    d.querySelector('.i').textContent = [site.own, ...site.amen].filter(Boolean).join(' \u00b7 ');
    d.querySelector('.n').textContent = `Live count from ${f.name}\u2019s truck parking system. Counts can be off; posted signs win.`;
    if (app.coordRow) d.insertBefore(app.coordRow(L.latLng(site.lat, site.lng)), d.querySelector('.acts'));
    d.querySelector('[data-a=dir]').onclick = () => { map.closePopup(); if (app.openDirections) app.openDirections(L.latLng(site.lat, site.lng), site.name); };
    return d;
  }
  function osmCard(it) {
    const d = document.createElement('div'); d.className = 'pop lp-pop';
    d.innerHTML = '<b></b><p class="lp-c"><span class="lp-dot"></span><span class="lp-w">No live count here</span></p><p class="k"></p><p class="n">From OpenStreetMap. No state counts the open spaces here, so this is just where trucks can park.</p><div class="acts"><button type="button" data-a="dir">Directions</button></div>';
    d.querySelector('b').textContent = it.name;
    d.querySelector('.lp-dot').style.background = GREY;
    d.querySelector('.k').textContent = [it.n ? `${it.n.toLocaleString()} truck spaces` : 'Truck spaces not counted', it.fee].filter(Boolean).join(' \u00b7 ');
    if (app.coordRow) d.insertBefore(app.coordRow(L.latLng(it.lat, it.lng)), d.querySelector('.acts'));
    d.querySelector('[data-a=dir]').onclick = () => { map.closePopup(); if (app.openDirections) app.openDirections(L.latLng(it.lat, it.lng), it.name); };
    return d;
  }
  const pinHtml = (color, txt, cls) => `<span class="lp-pin ${cls}" style="background:${color}"><b>P</b><i>${txt}</i></span>`;
  function draw() {
    pins.clearLayers();
    if (!shown()) return;
    const mks = [];
    lp.live.forEach(f => (lp.sites.get(f.st) || []).forEach(site => {
      const c = lp.counts.get(site.id), lv = level(c);
      const txt = c && c.avail != null && lv.k !== 'closed' ? String(Math.max(0, c.avail)) : lv.k === 'closed' ? '\u2715' : '?';
      mks.push(L.marker([site.lat, site.lng], { icon: L.divIcon({ className: '', iconSize: [34, 26], iconAnchor: [17, 13], html: pinHtml(lv.color, txt, 'lp-' + lv.k) }), pmIgnore: true, keyboard: false, title: `${site.name}: ${lv.word}` })
        .bindPopup(() => card(site, f)));
    }));
    lp.osm.forEach(it => mks.push(L.marker([it.lat, it.lng], { icon: L.divIcon({ className: '', iconSize: [34, 26], iconAnchor: [17, 13], html: pinHtml(GREY, it.n ? String(it.n) : '\u2013', 'lp-none') }), pmIgnore: true, keyboard: false, title: `${it.name}: No live count here` })
      .bindPopup(() => osmCard(it))));
    if (pins.addLayers) pins.addLayers(mks); else mks.forEach(m => pins.addLayer(m));
  }

  // ---------- where there's no live count: OpenStreetMap's truck parking (the app's Overpass helper) ----------
  function osmQuery(v) { return `[out:json][timeout:25];(nwr["amenity"="parking"]["hgv"~"^(yes|designated|only)$"](${v});nwr["amenity"="parking"]["capacity:hgv"](${v}););out center tags 300;`; }
  async function loadOsm(force) {
    if (!shown() || !app.overpassJSON) return;
    if (map.getZoom() < 9) { lp.osmMsg = 'Zoom in a bit for truck parking with no live count.'; if (lp.osm.size) { lp.osm.clear(); lp.osmKey = ''; draw(); } say(); return; }
    const b = map.getBounds().pad(0.15), key = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(x => x.toFixed(2)).join(',');
    if (!force && lp.osmKey && lp.osmBox && lp.osmBox.contains(map.getBounds())) return;
    const seq = ++lp.osmSeq; lp.osmMsg = '';
    try {
      const j = await app.overpassJSON(osmQuery(key));
      if (seq !== lp.osmSeq || !shown()) return;   // a newer ask, or switched off: this answer is dropped
      const live = lp.live.flatMap(f => lp.sites.get(f.st) || []);
      lp.osm.clear();
      (j.elements || []).forEach(el => {
        const t = el.tags || {}, la = el.lat ?? (el.center && el.center.lat), ln = el.lon ?? (el.center && el.center.lon); if (!okLL(+la, +ln)) return;
        const capH = parseInt(t['capacity:hgv'], 10); if (t['capacity:hgv'] != null && capH === 0) return;
        if (live.some(s => Math.abs(s.lat - la) < 0.004 && Math.abs(s.lng - ln) < 0.005)) return;   // a live site already shows here
        lp.osm.set(el.type + el.id, { lat: +la, lng: +ln, n: capH > 0 ? capH : 0, name: String(t.name || 'Truck Parking').slice(0, 80), fee: t.fee === 'yes' ? 'Fee' : t.fee === 'no' ? 'Free' : '' });
      });
      lp.osmKey = key; lp.osmBox = b; draw();
    } catch { if (seq === lp.osmSeq) lp.osmMsg = 'Truck parking with no live count couldn\u2019t load just now; the free map-data servers may be busy.'; }
    say();
  }
  let moveT = null;
  map.on('moveend', () => { if (!shown()) return; clearTimeout(moveT); moveT = setTimeout(() => { const before = lp.live.map(f => f.st).join(); if (inView().map(f => f.st).join() !== before) load(true); else loadOsm(false); }, 900); });

  // ---------- asking the states ----------
  lp.live = [];
  async function load(force) {
    if (!shown()) return;
    if (!force && document.hidden) return;
    if (lp.ctl) { try { lp.ctl.abort(); } catch { } }   // the older ask is dropped
    const ctl = lp.ctl = typeof AbortController === 'function' ? new AbortController() : null, seq = ++lp.seq;
    const want = inView(), failed = [], live = [];
    for (const f of want) {
      try {
        const sites = await sitesOf(f, ctl && ctl.signal);
        const got = sites && sites.length ? await getJSON(f, 'dyn', ctl && ctl.signal) : null;
        if (seq !== lp.seq) return;
        if (!got) { failed.push(f.name); continue; }
        readCounts(got.j).forEach((v, k) => lp.counts.set(k, v));
        live.push(f);
      } catch (e) { if (e && e.name === 'AbortError') return; failed.push(f.name); }
    }
    if (seq !== lp.seq || !shown()) return;
    const liveKey = live.map(f => f.name).sort().join();   // review: re-ask OpenStreetMap only when the live states change
    const forceOsm = liveKey !== lp.liveKey; lp.liveKey = liveKey;
    lp.ctl = null; lp.live = live; lp.failed = failed; lp.at = Date.now();
    draw(); say(); loadOsm(forceOsm);
  }
  function say() {
    const n = lp.live.reduce((a, f) => a + (lp.sites.get(f.st) || []).length, 0);
    const parts = [];
    if (lp.live.length) parts.push(`Live truck parking from ${lp.live.map(f => f.name).join(', ')}: ${n} sites, checked ${clock(lp.at)}.`);
    else parts.push('No state counts truck parking live in this area, so the grey P pins are plain truck parking from OpenStreetMap: No live count here.');
    if (lp.failed.length) parts.push(`${lp.failed.join(', ')} wouldn\u2019t load here. The state\u2019s server may not let web pages on other sites read it${lp.failed.includes('Ohio') ? ' (Ohio only works through a Key Server Address)' : ''}, or there\u2019s no signal.`);
    if (lp.osmMsg) parts.push(lp.osmMsg);
    lp.msg = parts.join(' ');
    if (typeof app.updLegend === 'function') app.updLegend();
  }
  function apply() {
    const sh = shown();
    if (sh) { cluster(); if (!map.hasLayer(pins)) pins.addTo(map); } else map.removeLayer(pins);
    btn.hidden = !allowed();
  }
  function setOn(on, tell) {
    lp.on = !!on; store.set(ON, lp.on ? '1' : '0'); clearInterval(lp.timer); lp.timer = null;
    if (lp.ctl) { try { lp.ctl.abort(); } catch { } lp.ctl = null; }
    if (lp.on) {
      apply(); if (allowed()) load(true);
      lp.timer = setInterval(() => { if (shown() && !document.hidden && Date.now() - lp.at >= EVERY() - 5000) load(); }, 60e3);
    } else { lp.seq++; lp.osmSeq++; lp.counts.clear(); lp.osm.clear(); lp.osmKey = ''; lp.live = []; lp.failed = []; lp.msg = ''; pins.clearLayers(); apply(); }
    btn.setAttribute('aria-pressed', String(lp.on));
    if (typeof app.updLegend === 'function') app.updLegend();
    if (tell) toast(lp.on ? 'Live Truck Parking on: open spaces where states count them (green Plenty, amber Few, red Full). Grey P: no live count here.' : 'Live Truck Parking off', 3600);
  }
  // back on screen after a while: catch up once instead of running a timer in the background
  document.addEventListener('visibilitychange', () => { if (!document.hidden && shown() && Date.now() - lp.at >= EVERY()) load(); });
  document.addEventListener('mapthis316:map', () => setTimeout(() => { apply(); if (shown()) load(true); else { lp.seq++; if (lp.ctl) { try { lp.ctl.abort(); } catch { } lp.ctl = null; } } }, 0));

  // ---------- the switch, in Layers > Trucking (beside Truck Parking) ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'lparkBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="4" width="15" height="16" rx="4" fill="${GREEN}"/><path d="M8.5 16.5V7.5h3a3 3 0 0 1 0 6h-3" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="19.5" cy="6.5" r="3.2" fill="${RED}" stroke="#fff" stroke-width="1.3"/></svg></span>Live Truck Parking`
    + '<small class="mh">Open truck spaces right now where states count them: green Plenty, amber Few, red Full. Grey P pins have no live count.</small>';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!lp.on, true); });
  { const tp = menu.querySelector('#tparkBtn'), legend = menu.querySelector('#legend'); if (tp) tp.before(btn); else if (legend) menu.insertBefore(btn, legend); else menu.appendChild(btn); }

  const css = document.createElement('style');
  css.textContent = `
  .lp-pin { display:inline-flex; align-items:center; gap:2px; height:22px; padding:0 5px 0 3px; border-radius:7px; border:2px solid #fff; box-shadow:0 1px 4px rgba(0,0,0,.5);
    color:#fff; font:800 12px/1 system-ui, sans-serif; white-space:nowrap; transform:translate(-2px, 0); }
  .lp-pin b { display:grid; place-items:center; width:15px; height:15px; border-radius:4px; background:rgba(0,0,0,.28); font-size:11px; }
  .lp-pin i { font-style:normal; min-width:8px; text-align:center; }
  .lp-pin.lp-few { color:#000; } .lp-pin.lp-few b { background:rgba(0,0,0,.15); }
  .lp-pin.lp-none { opacity:.92; }
  .marker-cluster.lp-bubble div { width:30px; height:30px; margin:5px; font-size:13px; }
  .lp-pop .lp-c { display:flex; align-items:center; gap:6px; font-weight:700; margin:4px 0; }
  .lp-pop .lp-dot { width:12px; height:12px; border-radius:3px; flex:none; border:1.5px solid #fff; box-shadow:0 0 0 1px rgba(0,0,0,.35); }
  .lp-pop .u { font-weight:600; }
  body.hivis .lp-pin { border-color:#000; box-shadow:0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.6); }`;
  document.head.appendChild(css);

  app.liveParking = { setOn, load, loadOsm, level, readSites, readCounts, sources, inView, FEEDS, get on() { return lp.on; }, get shown() { return shown(); }, get msg() { return lp.msg; },
    get live() { return lp.live.map(f => f.st); }, get failed() { return lp.failed; }, get osm() { return lp.osm; }, get pins() { return pins; },
    // the sites with their counts, for the What's Ahead strip
    items: () => lp.live.flatMap(f => (lp.sites.get(f.st) || []).map(s => ({ ...s, count: lp.counts.get(s.id), lv: level(lp.counts.get(s.id)) }))).concat([...lp.osm.values()].map(o => ({ ...o, none: true }))) };
  apply();
  // live feeds start off unless Remember Live Feeds is on (MJ)
  if (store.get(ON) === '1' && keepFeeds()) setOn(true, false); else { lp.on = false; if (!keepFeeds()) store.set(ON, '0'); }
})();
