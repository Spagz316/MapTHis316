// Builds tz/us-zones.json: simplified time-zone areas for the US and its neighbours, keyed to IANA zone ids,
// from timezone-boundary-builder (https://github.com/evansiroky/timezone-boundary-builder, ODbL, data from OpenStreetMap).
// Input: a GeoJSON FeatureCollection already filtered and simplified by mapshaper (property tzid).
// Output: { v, src, zones: { "America/Chicago": { b:[w,s,e,n], r:[[lng,lat,lng,lat,...], ...] } } }
// Rings of a zone are tested together with the even-odd rule, so holes and islands both work.
import fs from 'node:fs';
const [, , inp, out, tag] = process.argv;
const fc = JSON.parse(fs.readFileSync(inp, 'utf8'));
const P = 1000, q = v => Math.round(v * P) / P;
const zones = {};
for (const f of fc.features) {
  const id = f.properties.tzid, g = f.geometry; if (!g) continue;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const z = zones[id] || (zones[id] = { b: [180, 90, -180, -90], r: [] });
  for (const poly of polys) for (const ring of poly) {
    const flat = []; let pl = null, pa = null;
    for (const [lng, lat] of ring) { const x = q(lng), y = q(lat); if (x === pl && y === pa) continue; flat.push(x, y); pl = x; pa = y;
      if (x < z.b[0]) z.b[0] = x; if (y < z.b[1]) z.b[1] = y; if (x > z.b[2]) z.b[2] = x; if (y > z.b[3]) z.b[3] = y; }
    if (flat.length >= 8) z.r.push(flat);
  }
  if (!z.r.length) delete zones[id];
}
const sorted = Object.fromEntries(Object.keys(zones).sort().map(k => [k, zones[k]]));
fs.mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ v: 1, src: 'timezone-boundary-builder ' + (tag || '') + ' (ODbL, OpenStreetMap contributors), simplified', zones: sorted }));
const n = Object.values(sorted).reduce((a, z) => a + z.r.reduce((s, r) => s + r.length / 2, 0), 0);
console.log(Object.keys(sorted).length, 'zones,', n, 'points,', fs.statSync(out).size, 'bytes');
