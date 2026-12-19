// Builds tz/us-zones.json: simplified time-zone areas for the US and its neighbours, keyed to IANA zone ids,
// from timezone-boundary-builder (https://github.com/evansiroky/timezone-boundary-builder, ODbL, data from OpenStreetMap).
// Input: a GeoJSON FeatureCollection already filtered and simplified by mapshaper (property tzid).
// Output: { v:2, src, zones: { "America/Chicago": { b:[w,s,e,n], r:[[x0,y0,dx,dy,dx,dy,...], ...] } } }
//   b is the zone's box in degrees; each ring is whole thousandths of a degree (about 100 m), the first point as is,
//   then each point as the step from the one before (that keeps the file small).
// Rings of a zone are tested together with the even-odd rule, so holes and islands both work.
// Kept: the US, Canada and Mexico (and Puerto Rico and the US Virgin Islands); left out: other Caribbean and Central
// American countries, and Nunavut and Miquelon, which no road from the US reaches.
import fs from 'node:fs';
const [, , inp, out, tag] = process.argv;
const fc = JSON.parse(fs.readFileSync(inp, 'utf8'));
const P = 1000, q = v => Math.round(v * P) / P;
const DROP = /^America\/(Anguilla|Antigua|Belize|Bogota|Cambridge_Bay|Caracas|Cayman|Dominica|El_Salvador|Grand_Turk|Guadeloupe|Guatemala|Havana|Iqaluit|Jamaica|Kralendijk|Lower_Princes|Managua|Marigot|Martinique|Miquelon|Montserrat|Nassau|Port-au-Prince|Rankin_Inlet|Santo_Domingo|St_Barthelemy|St_Kitts|St_Lucia|Tegucigalpa|Tortola)$/;
const zones = {};
for (const f of fc.features) {
  const id = f.properties.tzid, g = f.geometry; if (!g || DROP.test(id)) continue;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const z = zones[id] || (zones[id] = { b: [180, 90, -180, -90], r: [] });
  for (const poly of polys) for (const ring of poly) {
    const flat = []; let pl = null, pa = null;
    for (const [lng, lat] of ring) { const x = q(lng), y = q(lat); if (x === pl && y === pa) continue; flat.push(x, y); pl = x; pa = y;
      if (x < z.b[0]) z.b[0] = x; if (y < z.b[1]) z.b[1] = y; if (x > z.b[2]) z.b[2] = x; if (y > z.b[3]) z.b[3] = y; }
    if (flat.length >= 8) { const d = []; let px = 0, py = 0;
      for (let i = 0; i < flat.length; i += 2) { const x = Math.round(flat[i] * P), y = Math.round(flat[i + 1] * P); d.push(x - px, y - py); px = x; py = y; }
      z.r.push(d); }
  }
  if (!z.r.length) delete zones[id];
}
const sorted = Object.fromEntries(Object.keys(zones).sort().map(k => [k, zones[k]]));
fs.mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ v: 2, src: 'timezone-boundary-builder ' + (tag || '') + ' (ODbL, OpenStreetMap contributors), simplified', zones: sorted }));
const n = Object.values(sorted).reduce((a, z) => a + z.r.reduce((s, r) => s + r.length / 2, 0), 0);
console.log(Object.keys(sorted).length, 'zones,', n, 'points,', fs.statSync(out).size, 'bytes');
