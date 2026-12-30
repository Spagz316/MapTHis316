// Builds at-trail.json: the Appalachian Trail as one simplified line from Georgia to Maine, from OpenStreetMap
// (c) OpenStreetMap contributors, ODbL. Same format the map caches: { chain:[[lat,lng,mile]...], extra:[[[lat,lng]...]...], total }
import fs from 'node:fs';
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.vk.com/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const Q = [`[out:json][timeout:300];rel["route"="hiking"]["name"="Appalachian Trail"]->.a;(rel(r.a);.a;)->.all;.all out geom;`,
  `[out:json][timeout:300];rel["route"~"^(hiking|foot)$"]["name"~"^Appalachian (National Scenic )?Trail"]->.a;(rel(r.a);.a;)->.all;.all out geom;`];
async function overpass(q) {
  for (const u of SERVERS) {
    try {
      const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'MapTHis316-build' } });
      if (!r.ok) { console.log(u, r.status); continue; }
      const j = await r.json(); if ((j.elements || []).length) { console.log(u, 'ok', j.elements.length); return j.elements; }
    } catch (e) { console.log(u, e.message); }
  }
  return [];
}
const R = 6371008.8, rad = d => d * Math.PI / 180;
const dist = (a, b) => { const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]); const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
function simplify(pts, tol = 15) {
  if (pts.length < 3) return pts;
  const k = Math.cos(pts[0][0] * Math.PI / 180) * 111320, K = 111320, keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s0, e0] = stack.pop(); let md = 0, mi = -1;
    const ax = pts[s0][1] * k, ay = pts[s0][0] * K, bx = pts[e0][1] * k, by = pts[e0][0] * K, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    for (let i = s0 + 1; i < e0; i++) { const x = pts[i][1] * k, y = pts[i][0] * K, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)), ex = ax + f * dx - x, ey = ay + f * dy - y, d = ex * ex + ey * ey; if (d > md) { md = d; mi = i; } }
    if (mi > 0 && md > tol * tol) { keep[mi] = 1; stack.push([s0, mi], [mi, e0]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function buildTrail(els) {
  const segs = [], side = /approach|alternate|excursion|connection|side|link|spur/i;
  els.filter(e => e.type === 'relation').forEach(r => (r.members || []).forEach(m => {
    if (m.type !== 'way' || !m.geometry || m.geometry.length < 2) return;
    const g = m.geometry.filter(Boolean).map(p => [p.lat, p.lon]);
    segs.push({ g, side: side.test(m.role || '') || side.test(r.tags && (r.tags.name || '') + ' ' + (r.tags.role || '') || '') && !/^Appalachian( National Scenic)? Trail( \(|$)/.test(r.tags.name || ''), used: false });
  }));
  const main = segs.filter(x => !x.side); if (!main.length) return null;
  const d2 = (a, b) => { const k = Math.cos(a[0] * Math.PI / 180); return ((a[0] - b[0]) ** 2 + ((a[1] - b[1]) * k) ** 2); };
  let start = main[0], flip = false, minLat = Infinity;
  main.forEach(sg => { const a = sg.g[0], b = sg.g[sg.g.length - 1]; if (a[0] < minLat) { minLat = a[0]; start = sg; flip = false; } if (b[0] < minLat) { minLat = b[0]; start = sg; flip = true; } });
  const chain = [...(flip ? [...start.g].reverse() : start.g)]; start.used = true;
  for (;;) {
    const end = chain[chain.length - 1]; let best = Infinity, bs = null, bf = false;
    for (const sg of main) { if (sg.used) continue; const a = d2(end, sg.g[0]), b = d2(end, sg.g[sg.g.length - 1]); if (a < best) { best = a; bs = sg; bf = false; } if (b < best) { best = b; bs = sg; bf = true; } }
    if (!bs) break;
    if (Math.sqrt(best) * 111.32 > 40) break;
    bs.used = true; const g = bf ? [...bs.g].reverse() : bs.g; chain.push(...(best < 1e-12 ? g.slice(1) : g));
  }
  let cum = 0; const withMi = chain.map((p, i) => { if (i) cum += dist(chain[i - 1], p); return [p[0], p[1], cum / 1609.344]; });
  const r5 = v => Math.round(v * 1e5) / 1e5;
  return { chain: simplify(withMi).map(p => [r5(p[0]), r5(p[1]), Math.round(p[2] * 100) / 100]), extra: segs.filter(x => !x.used).map(x => simplify(x.g).map(p => [r5(p[0]), r5(p[1])])), total: Math.round(cum / 1609.344 * 10) / 10 };
}
let data = null;
for (const q of Q) { const els = await overpass(q); data = buildTrail(els); if (data && data.total > 1500) break; }
if (!data || data.total < 1500) { console.error('trail not built', data && data.total); process.exit(1); }
data.source = '(c) OpenStreetMap contributors, ODbL'; data.built = new Date().toISOString().slice(0, 10);
fs.writeFileSync(process.argv[2] || 'at-trail.json', JSON.stringify(data));
console.log('points', data.chain.length, 'extra', data.extra.length, 'miles', data.total, 'bytes', fs.statSync(process.argv[2] || 'at-trail.json').size,
  'start', data.chain[0], 'end', data.chain[data.chain.length - 1]);
