// Builds stores/: each brand's stores per state from OpenStreetMap, saved inside the map so the Stores layers need no
// signal and no map server. Input: one GeoJSON-sequence file per state (osmium export of the Geofabrik state extract,
// filtered to the brands below). Add a brand: put it in BRANDS (its Wikidata id is what OpenStreetMap tags stores with).
// (c) OpenStreetMap contributors, ODbL.
// Output: stores/index.json {brands:{homedepot:{name,count,states:{CT:n}}}, built} and stores/homedepot.json [[lat,lng,"name","address","state","hours","phone"],...]
import fs from 'node:fs';
const [IN, OUT] = process.argv.slice(2);
export const BRANDS = {
  homedepot: { name: 'Home Depot', qid: 'Q864407', re: /^(the )?home depot\b/i },
  dunkin: { name: "Dunkin'", qid: 'Q847743', re: /^dunkin/i } };
fs.mkdirSync(OUT, { recursive: true });
const centre = g => {
  if (!g) return null;
  if (g.type === 'Point') return [g.coordinates[1], g.coordinates[0]];
  const pts = (g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.type === 'LineString' ? g.coordinates : []);
  if (!pts.length) return null;
  const s = pts.reduce((a, p) => [a[0] + p[1], a[1] + p[0]], [0, 0]); return [s[0] / pts.length, s[1] / pts.length];
};
const out = {}, index = { brands: {}, built: new Date().toISOString().slice(0, 10), source: '(c) OpenStreetMap contributors, ODbL' };
for (const k of Object.keys(BRANDS)) { out[k] = []; index.brands[k] = { name: BRANDS[k].name, count: 0, states: {} }; }
for (const f of fs.readdirSync(IN).filter(f => f.endsWith('.geojsonseq')).sort()) {
  const st = f.slice(0, 2), seen = new Set();
  for (const line of fs.readFileSync(`${IN}/${f}`, 'utf8').split('\n')) {
    const s = line.replace(/^\x1e/, '').trim(); if (!s) continue;
    let ft; try { ft = JSON.parse(s); } catch { continue; }
    const t = ft.properties || {};
    if (t.disused === 'yes' || t['disused:shop'] || t['was:shop']) continue;
    for (const [k, b] of Object.entries(BRANDS)) {
      const hit = t['brand:wikidata'] === b.qid || b.re.test(t.brand || '') || (!t.brand && b.re.test(t.name || ''));
      if (!hit) continue;
      const c = centre(ft.geometry); if (!c) continue;
      const key = k + c[0].toFixed(3) + c[1].toFixed(3); if (seen.has(key)) continue; seen.add(key);
      const addr = [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city'] || t['addr:town'] || ''].filter(Boolean).join(', ');
      out[k].push([+c[0].toFixed(5), +c[1].toFixed(5), t.name || b.name, addr, st, t.opening_hours || '', t.phone || t['contact:phone'] || '']);
      index.brands[k].states[st] = (index.brands[k].states[st] || 0) + 1; index.brands[k].count++;
    }
  }
}
for (const k of Object.keys(BRANDS)) fs.writeFileSync(`${OUT}/${k}.json`, JSON.stringify(out[k]));
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
console.log(JSON.stringify(index, null, 1));
