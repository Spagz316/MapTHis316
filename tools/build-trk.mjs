// Builds trk/ne.json: truck stops, truck fuel, weigh stations, scales and rest areas for the six New England states, from
// OpenStreetMap, saved inside the map so the New England Trucking Map loads with no map-data server (MJ, Dec 19: the free
// servers were too busy for the big question). Same choice of places as the live question in index.html (trkData).
// Input: one GeoJSON-sequence file per state (osmium export of the Geofabrik extract, pre-filtered by tags).
// Output: [{lat, lon, tags}] in the shape the map-data server answers with, so the map's own trkBuild reads it unchanged.
// (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
const [IN, OUT] = process.argv.slice(2);
const KEEP = /^(name|brand|operator|highway|amenity|hgv|fuel:HGV_diesel|fuel:diesel|addr:.*|ref|parking:hgv|capacity:hgv|opening_hours|toilets|shower|showers|phone|contact:phone|website|disused|abandoned|disused:amenity|description)$/;
const NAME_FUEL = /truck stop|travel cent|travel plaza|truck plaza|flying j|pilot|love's|petro|big stop|truckstop/i;
const NAME_SCALE = /weigh station|truck scale|cat scale|inspection station/i;
const want = t => /^(rest_area|services|weigh_station)$/.test(t.highway || '') || t.amenity === 'weighbridge'
  || (t.amenity === 'fuel' && (/^(yes|designated)$/.test(t.hgv || '') || t['fuel:HGV_diesel'] === 'yes' || NAME_FUEL.test(t.name || '')))
  || NAME_SCALE.test(t.name || '');
const centre = g => {
  if (!g) return null;
  if (g.type === 'Point') return [g.coordinates[1], g.coordinates[0]];
  const pts = (g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.type === 'LineString' ? g.coordinates : g.type === 'MultiLineString' ? g.coordinates[0] : []);
  if (!pts.length) return null;
  const s = pts.reduce((a, p) => [a[0] + p[1], a[1] + p[0]], [0, 0]); return [s[0] / pts.length, s[1] / pts.length];
};
const out = [], per = {};
for (const f of fs.readdirSync(IN).filter(f => f.endsWith('.geojsonseq')).sort()) {
  const st = f.slice(0, 2);
  for (const line of fs.readFileSync(`${IN}/${f}`, 'utf8').split('\n')) {
    const s = line.replace(/^\x1e/, '').trim(); if (!s) continue;
    let ft; try { ft = JSON.parse(s); } catch { continue; }
    const t = ft.properties || {}; if (!want(t)) continue;
    const c = centre(ft.geometry); if (!c) continue;
    const tags = {}; for (const [k, v] of Object.entries(t)) if (KEEP.test(k)) tags[k] = v;
    out.push({ lat: +c[0].toFixed(6), lon: +c[1].toFixed(6), tags });
    per[st] = (per[st] || 0) + 1;
  }
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/ne.json`, JSON.stringify({ built: new Date().toISOString().slice(0, 10), source: '(c) OpenStreetMap contributors, ODbL', states: per, elements: out }));
console.log(per, out.length);
