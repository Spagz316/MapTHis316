// MapTHis316 add-on: Offline Directions (Build 145, Build F-1 batch 2): directions with no signal, on every map.
// When you save an area in Offline Maps > Download an Area with Offline Directions ticked, the roads and paths inside it
// come from OpenStreetMap in ONE ask to the map's own Overpass servers (the same helper the layers use; 90 second limit;
// areas up to about 30 km by 30 km, to keep within the servers' fair-use rules). They're kept on this phone in a compact
// form (IndexedDB): each road piece's length, kind of road, one-way and who may use it (car, foot, bike).
// When the route servers can't be reached (no signal, or they fail) and the whole trip sits inside one saved area, the
// route is worked out on the phone instead (A*, simple speeds for each kind of road and the way you travel: car and truck
// keep to one-way streets and stay off roads marked no or private; walking and biking may use paths). It shows like any
// other route, with a line on the directions card saying it's an offline route with no traffic. The work runs in its own
// background worker (offline-route-worker.js), which reads the roads, answers, and is closed straight after, so the map
// stays smooth and nothing is held in memory between trips. Truck size limits aren't known offline, and it says so.
// Road data (c) OpenStreetMap contributors (ODbL).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const DB = 'mapthis316-offline', STORE = 'graphs', AREAS_KEY = 'myMapOffAreas';
  const MAX_KM = 31;   // about 30 km by 30 km
  const ATTR = '\u00a9 OpenStreetMap contributors (ODbL)';

  // ---------- the phone's own storage ----------
  function openDb() {
    return new Promise((res, rej) => {
      if (!('indexedDB' in self)) { rej(new Error('no storage')); return; }
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains(STORE)) q.result.createObjectStore(STORE); };
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  }
  async function tx(mode, fn) {
    const db = await openDb();
    try {
      return await new Promise((res, rej) => { const t = db.transaction(STORE, mode), s = t.objectStore(STORE); let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; }; t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error); });
    } finally { db.close(); }   // never left open between trips
  }
  const put = (id, g) => tx('readwrite', s => s.put(g, id));
  const del = id => tx('readwrite', s => s.delete(id));
  const clear = () => tx('readwrite', s => s.clear());
  const has = async id => !!(await tx('readonly', s => s.getKey(id)));

  // ---------- which roads, and who may use them ----------
  const CLS = ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link',
    'unclassified', 'residential', 'living_street', 'service', 'track', 'path', 'footway', 'cycleway', 'bridleway', 'steps', 'pedestrian'];
  const CAR = new Set(CLS.slice(0, 14)), NO_FOOT = new Set(['motorway', 'motorway_link']), NO_BIKE = new Set(['motorway', 'motorway_link', 'steps']);
  const isNo = v => v === 'no' || v === 'private';
  // the most specific tag that's set decides (access, then vehicle, then motor_vehicle, then motorcar)
  const ok = (t, base, keys) => { if (!base) return false; let v = null; for (const k of keys) if (t[k] != null) v = t[k]; return !isNo(v); };
  function rules(t) {
    const hw = t.highway;
    const car = ok(t, CAR.has(hw), ['access', 'vehicle', 'motor_vehicle', 'motorcar']);
    const foot = ok(t, !NO_FOOT.has(hw), ['access', 'foot']);
    const bike = ok(t, !NO_BIKE.has(hw), ['access', 'vehicle', 'bicycle']);
    const ow = String(t.oneway || '');
    let dirn = ow === '-1' ? -1 : /^(yes|true|1)$/.test(ow) ? 1 : 0;
    if (!dirn && (hw === 'motorway' || hw === 'motorway_link' || t.junction === 'roundabout' || t.junction === 'circular') && ow !== 'no') dirn = 1;
    const bikeDir = t['oneway:bicycle'] === 'no' ? 0 : dirn;
    return { car, foot, bike, dirn, bikeDir };
  }
  const query = b => `[out:json][timeout:90];way["highway"~"^(${CLS.join('|')})$"](${b.map(v => v.toFixed(5)).join(',')});out body qt;>;out skel qt;`;
  const kmOf = b => { const mid = (b[0] + b[2]) / 2 * Math.PI / 180; return { h: (b[2] - b[0]) * 111.32, w: (b[3] - b[1]) * 111.32 * Math.cos(mid) }; };
  const fits = b => { const k = kmOf(b); return k.h <= MAX_KM && k.w <= MAX_KM; };
  const pause = () => new Promise(r => setTimeout(r, 0));
  // Overpass answer -> compact graph (typed lists; one-way pieces get one direction for car and bike)
  async function build(elements, box) {
    const idx = new Map(), lat = [], lng = [];
    for (const e of elements) if (e.type === 'node' && !idx.has(e.id)) { idx.set(e.id, lat.length); lat.push(e.lat); lng.push(e.lon); }
    const names = [''], nameIx = new Map([['', 0]]);
    const ef = [], et = [], el = [], ec = [], eg = [], en = [];
    const R = Math.PI / 180, metres = (a, b) => { const k = Math.cos((lat[a] + lat[b]) / 2 * R), dx = (lng[b] - lng[a]) * k, dy = lat[b] - lat[a]; return Math.sqrt(dx * dx + dy * dy) * 111320; };
    let n = 0;
    for (const w of elements) {
      if (w.type !== 'way' || !w.tags || !Array.isArray(w.nodes)) continue;
      if (++n % 4000 === 0) await pause();   // keeps the map smooth while a big area is put together
      const t = w.tags, c = CLS.indexOf(t.highway); if (c < 0) continue;
      const r = rules(t); if (!r.car && !r.foot && !r.bike) continue;
      const label = String(t.name || t.ref || '').split(';')[0].trim();
      let ni = nameIx.get(label); if (ni == null) { ni = names.length; names.push(label); nameIx.set(label, ni); }
      const fwd = (r.car && r.dirn >= 0 ? 1 : 0) | (r.foot ? 2 : 0) | (r.bike && r.bikeDir >= 0 ? 4 : 0);
      const back = (r.car && r.dirn <= 0 ? 1 : 0) | (r.foot ? 2 : 0) | (r.bike && r.bikeDir <= 0 ? 4 : 0);
      for (let i = 1; i < w.nodes.length; i++) {
        const a = idx.get(w.nodes[i - 1]), b = idx.get(w.nodes[i]); if (a == null || b == null || a === b) continue;
        const m = metres(a, b);
        if (fwd) { ef.push(a); et.push(b); el.push(m); ec.push(c); eg.push(fwd); en.push(ni); }
        if (back) { ef.push(b); et.push(a); el.push(m); ec.push(c); eg.push(back); en.push(ni); }
      }
    }
    const N = lat.length, E = ef.length, start = new Uint32Array(N + 1);
    for (let i = 0; i < E; i++) start[ef[i] + 1]++;
    for (let i = 0; i < N; i++) start[i + 1] += start[i];
    const fill = start.slice(0, N), to = new Uint32Array(E), len = new Float32Array(E), cls = new Uint8Array(E), flags = new Uint8Array(E), name = new Uint32Array(E);
    for (let i = 0; i < E; i++) { const p = fill[ef[i]]++; to[p] = et[i]; len[p] = el[i]; cls[p] = ec[i]; flags[p] = eg[i]; name[p] = en[i]; }
    return { v: 1, n: N, e: E, lat: Float64Array.from(lat), lng: Float64Array.from(lng), start, to, len, cls, flags, name, names, cls_names: CLS, box, at: Date.now() };
  }
  // one Overpass ask for the area's roads, then kept on the phone. Returns { nodes, edges, at } or throws.
  async function saveRoads(id, box) {
    if (!fits(box)) { const e = new Error('too big'); e.kind = 'big'; throw e; }
    if (typeof app.overpassJSON !== 'function') throw new Error('no overpass');
    const j = await app.overpassJSON(query(box));
    const els = (j && j.elements) || [];
    if (!els.some(e => e.type === 'way')) { const e = new Error('no roads'); e.kind = 'empty'; throw e; }
    const g = await build(els, box);
    await put(id, g);
    return { nodes: g.n, edges: g.e, at: g.at, box };
  }

  // ---------- a route on the phone ----------
  const areas = () => { try { const a = JSON.parse(store.get(AREAS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  const inBox = (b, p) => p.lat >= b[0] && p.lat <= b[2] && p.lng >= b[1] && p.lng <= b[3];
  const dateText = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  function ask(id, pts, mode) {
    return new Promise(res => {
      let w;
      try { w = new Worker('offline-route-worker.js'); } catch { res({ err: 'worker' }); return; }
      const end = r => { clearTimeout(t); try { w.terminate(); } catch { } res(r); };   // the worker and its copy of the roads go straight away
      const t = setTimeout(() => end({ err: 'slow' }), 45000);
      w.onmessage = e => end(e.data || { err: 'none' });
      w.onerror = () => end({ err: 'worker' });
      w.postMessage({ db: DB, store: STORE, id, mode, pts: pts.map(p => [p.lat, p.lng]) });
    });
  }
  // pts: [from, ...stops, to]; mode: the map's travel mode. null when no saved area has directions (the usual message stays).
  async function route(pts, mode) {
    if (mode === 'transit') return null;
    pts = pts.map(p => L.latLng(p));
    const withDir = areas().filter(a => a && a.dir && Array.isArray(a.dir.box));
    if (!withDir.length) return null;
    const a = withDir.find(x => pts.every(p => inBox(x.dir.box, p)));
    if (!a) return { msg: 'No saved area covers this trip, so it can\u2019t be routed with no signal. Directions come back when there\u2019s signal again.' };
    const m = mode === 'foot' || mode === 'bike' ? mode : 'car';
    const r = await ask(a.id, pts, m);
    if (!r || r.err) {
      const why = r && r.err === 'far' ? 'The start or the end is too far from a road saved in this area.'
        : r && r.err === 'nopath' ? `No ${m === 'foot' ? 'walking' : m === 'bike' ? 'biking' : 'driving'} way through the saved roads connects these points.`
        : r && r.err === 'nodata' ? 'The roads for this area aren\u2019t on this phone any more. Tap Update on the area in Offline Maps when there\u2019s signal.'
        : 'The offline route couldn\u2019t be worked out just now.';
      return { msg: `${why} ${ATTR}` };
    }
    const steps = [];
    r.legs.forEach((lg, i) => {
      if (i > 0) steps.push({ text: `Reach Waypoint ${i}`, distance: 0, duration: 0, waypoint: i });
      lg.steps.forEach((s, k) => { if ((i > 0 && k === 0 && s.maneuver.type === 'depart') || (i < r.legs.length - 1 && s.maneuver.type === 'arrive')) return; steps.push(Object.assign(s, { _leg: i })); });
    });
    const rt = { dist: r.dist, time: r.time, coords: r.coords, steps, legs: r.legs.map(l => ({ dist: l.dist, time: l.time })), toll: false, ferry: false, src: 'offline', offline: true, vias: r.legs.length > 1 };
    const note = `Offline route from OpenStreetMap roads saved on ${dateText(a.dir.at)}. No traffic.${mode === 'truck' ? ' Truck size and weight limits aren\u2019t checked offline.' : ''} ${ATTR}`;
    return { route: rt, note, area: a };
  }

  app.offRoute = { saveRoads, route, del, clear, has, fits, kmOf, build, rules, query, MAX_KM, ATTR };
})();
