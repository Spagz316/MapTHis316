importScripts('mlt-isolate.js');   // MapLibre test copy: road graphs saved apart from the live app's
// MapTHis316: the background worker for Offline Directions (Build 145, offline-route.js starts it). It reads one saved
// area's roads from the phone's storage, works out the route (A*), sends it back and is closed by the map straight after.
// Nothing here uses the network.
'use strict';
// km/h for each kind of road (offline-route.js CLS order), for car, foot and bike; 0 = not used by that way of travel
const SPEED = {
  car: { motorway: 105, motorway_link: 60, trunk: 90, trunk_link: 50, primary: 75, primary_link: 45, secondary: 65, secondary_link: 40, tertiary: 55, tertiary_link: 35, unclassified: 45, residential: 35, living_street: 15, service: 20 },
  foot: { steps: 3, _: 5 },
  bike: { path: 12, track: 12, bridleway: 10, footway: 8, pedestrian: 8, cycleway: 18, _: 17 }
};
const BIT = { car: 1, foot: 2, bike: 4 };
const R = Math.PI / 180;

function load(db, store, id) {
  return new Promise((res, rej) => {
    const q = indexedDB.open(db, 1);
    q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains(store)) q.result.createObjectStore(store); };
    q.onerror = () => rej(q.error);
    q.onsuccess = () => {
      const d = q.result;
      try { const r = d.transaction(store, 'readonly').objectStore(store).get(id); r.onsuccess = () => { d.close(); res(r.result || null); }; r.onerror = () => { d.close(); rej(r.error); }; }
      catch (e) { d.close(); rej(e); }
    };
  });
}
function metres(lat1, lng1, lat2, lng2) { const k = Math.cos((lat1 + lat2) / 2 * R), dx = (lng2 - lng1) * k, dy = lat2 - lat1; return Math.sqrt(dx * dx + dy * dy) * 111320; }
function bearing(lat1, lng1, lat2, lng2) { const y = Math.sin((lng2 - lng1) * R) * Math.cos(lat2 * R), x = Math.cos(lat1 * R) * Math.sin(lat2 * R) - Math.sin(lat1 * R) * Math.cos(lat2 * R) * Math.cos((lng2 - lng1) * R); return (Math.atan2(y, x) / R + 360) % 360; }

// the nearest saved road point this way of travel can leave from (or arrive at)
function snap(g, lat, lng, bit) {
  let best = -1, bd = Infinity;
  const hasOut = new Uint8Array(g.n);
  for (let e = 0; e < g.e; e++) if (g.flags[e] & bit) hasOut[g.to[e]] = 1;
  for (let i = 0; i < g.n; i++) {
    if (!(hasOut[i] || out(g, i, bit))) continue;
    const d = metres(lat, lng, g.lat[i], g.lng[i]);
    if (d < bd) { bd = d; best = i; }
  }
  return bd <= 1500 ? best : -1;
}
function out(g, i, bit) { for (let e = g.start[i]; e < g.start[i + 1]; e++) if (g.flags[e] & bit) return true; return false; }

// a small binary heap of [cost, node]
function Heap() { this.k = []; this.v = []; }
Heap.prototype.push = function (k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; };
Heap.prototype.pop = function () { const K = this.k, V = this.v, top = V[0], lk = K.pop(), lv = V.pop(); const n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= lk) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = lk; V[i] = lv; } return top; };

function astar(g, s, t, mode) {
  const bit = BIT[mode], sp = SPEED[mode], cn = g.cls_names;
  const ms = new Float64Array(cn.length);
  cn.forEach((c, i) => { const v = sp[c] != null ? sp[c] : sp._ != null ? sp._ : 0; ms[i] = v / 3.6; });
  const vmax = Math.max(...ms) || 1;
  const gs = new Float64Array(g.n).fill(Infinity), via = new Int32Array(g.n).fill(-1), done = new Uint8Array(g.n);
  const tl = g.lat[t], tg = g.lng[t], h = i => metres(g.lat[i], g.lng[i], tl, tg) / vmax;
  const q = new Heap(); gs[s] = 0; q.push(h(s), s);
  while (q.k.length) {
    const u = q.pop();
    if (done[u]) continue; done[u] = 1;
    if (u === t) break;
    for (let e = g.start[u]; e < g.start[u + 1]; e++) {
      if (!(g.flags[e] & bit)) continue;
      const v = g.to[e], speed = ms[g.cls[e]]; if (!speed || done[v]) continue;
      const c = gs[u] + g.len[e] / speed;
      if (c < gs[v]) { gs[v] = c; via[v] = e; q.push(c + h(v), v); }
    }
  }
  if (s !== t && via[t] < 0) return null;
  // walk back along the edges (each edge's start is found from the CSR start list)
  const from = e => { let lo = 0, hi = g.n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.start[m] <= e) lo = m; else hi = m - 1; } return lo; };
  const edges = []; let v = t;
  while (v !== s) { const e = via[v]; edges.push(e); v = from(e); }
  edges.reverse();
  return { edges, from, ms, time: gs[t] };
}
function turn(a, b) {
  const d = ((b - a + 540) % 360) - 180, x = Math.abs(d), side = d < 0 ? 'left' : 'right';
  if (x < 20) return ['new name', 'straight'];
  if (x < 45) return ['turn', 'slight ' + side];
  if (x < 135) return ['turn', side];
  if (x < 170) return ['turn', 'sharp ' + side];
  return ['turn', 'uturn'];
}
function leg(g, p, q, mode) {
  const bit = BIT[mode], s = snap(g, p[0], p[1], bit), t = snap(g, q[0], q[1], bit);
  if (s < 0 || t < 0) return { err: 'far' };
  const r = astar(g, s, t, mode); if (!r) return { err: 'nopath' };
  const coords = [[p[0], p[1]], [g.lat[s], g.lng[s]]];
  // road pieces grouped by road name, for simple steps ("Turn left onto Elm Street")
  const groups = [];
  let dist = 0, time = 0;
  for (const e of r.edges) {
    const a = r.from(e), b = g.to[e], m = g.len[e], sec = m / r.ms[g.cls[e]];
    dist += m; time += sec; coords.push([g.lat[b], g.lng[b]]);
    const nm = g.names[g.name[e]] || '', last = groups[groups.length - 1];
    if (last && last.name === nm) { last.m += m; last.sec += sec; last.endA = a; last.endB = b; continue; }
    groups.push({ name: nm, m, sec, a, b, endA: a, endB: b });
  }
  coords.push([q[0], q[1]]);
  // fold short unnamed bits (a driveway, a parking lane) into the road before them
  const tidy = [];
  for (const gr of groups) { const l = tidy[tidy.length - 1]; if (l && (!gr.name && gr.m < 40 || gr.name === l.name)) { l.m += gr.m; l.sec += gr.sec; l.endA = gr.endA; l.endB = gr.endB; } else tidy.push(gr); }
  const steps = tidy.map((gr, i) => {
    const out = bearing(g.lat[gr.a], g.lng[gr.a], g.lat[gr.b], g.lng[gr.b]);
    const loc = [g.lng[gr.a], g.lat[gr.a]];
    if (!i) return { distance: gr.m, duration: gr.sec, name: gr.name, maneuver: { type: 'depart', bearing_after: Math.round(out), location: loc } };
    const pv = tidy[i - 1], inn = bearing(g.lat[pv.endA], g.lng[pv.endA], g.lat[pv.endB], g.lng[pv.endB]), [type, modifier] = turn(inn, out);
    return { distance: gr.m, duration: gr.sec, name: gr.name, maneuver: { type, modifier, bearing_before: Math.round(inn), bearing_after: Math.round(out), location: loc } };
  });
  if (!steps.length) steps.push({ distance: 0, duration: 0, name: '', maneuver: { type: 'depart', bearing_after: 0, location: [p[1], p[0]] } });
  steps.push({ distance: 0, duration: 0, name: '', maneuver: { type: 'arrive', location: [q[1], q[0]] } });
  return { coords, dist, time, steps };
}
self.onmessage = async ev => {
  const { db, store, id, mode, pts } = ev.data || {};
  try {
    const g = await load(db, store, id);
    if (!g || !g.n) { self.postMessage({ err: 'nodata' }); return; }
    const m = BIT[mode] ? mode : 'car', legs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const r = leg(g, pts[i], pts[i + 1], m);
      if (r.err) { self.postMessage({ err: r.err }); return; }
      legs.push(r);
    }
    const coords = [];
    legs.forEach((l, i) => coords.push(...(i ? l.coords.slice(1) : l.coords)));
    self.postMessage({ legs: legs.map(l => ({ dist: l.dist, time: l.time, steps: l.steps })), coords, dist: legs.reduce((a, l) => a + l.dist, 0), time: legs.reduce((a, l) => a + l.time, 0) });
  } catch (e) { self.postMessage({ err: 'fail', why: String(e && e.message || e) }); }
};
