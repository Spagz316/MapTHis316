// Builds cameras/: speed and red-light cameras from OpenStreetMap, saved inside the map so the Speed Cameras layer
// needs no signal and no map server. Input: one GeoJSON-sequence file per state (osmium export of the Geofabrik state
// extract, filtered to camera tags). (c) OpenStreetMap contributors, ODbL.
// Output: cameras/index.json {count, states:{CT:n}, built} and cameras/all.json [[lat,lng,kind,maxspeed,direction,state,name],...]
// kind: s = speed camera, r = red-light camera, a = average-speed (section) camera
import fs from 'node:fs';
const [IN, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const out = [], index = { count: 0, states: {}, built: new Date().toISOString().slice(0, 10), source: '(c) OpenStreetMap contributors, ODbL' };
const seen = new Set();
for (const f of fs.readdirSync(IN).filter(f => f.endsWith('.geojsonseq')).sort()) {
  const st = f.slice(0, 2);
  for (const line of fs.readFileSync(`${IN}/${f}`, 'utf8').split('\n')) {
    const s = line.replace(/^\x1e/, '').trim(); if (!s) continue;
    let ft; try { ft = JSON.parse(s); } catch { continue; }
    const g = ft.geometry; if (!g || g.type !== 'Point') continue;
    const t = ft.properties || {};
    if (t.disused === 'yes' || t['disused:highway'] || t.removed === 'yes') continue;
    let kind = null;
    const enf = (t.enforcement || '').toLowerCase();
    if (t.highway === 'speed_camera' || enf === 'maxspeed') kind = 's';
    if (enf === 'traffic_signals' || t.red_light_camera === 'yes' || /red.?light/i.test(t['camera:type'] || '') || /red.?light/i.test(t['surveillance:type'] || '')) kind = 'r';
    if (enf === 'average_speed' || t['enforcement:type'] === 'average_speed') kind = 'a';
    if (!kind) continue;
    const lat = +g.coordinates[1].toFixed(5), lng = +g.coordinates[0].toFixed(5), key = lat.toFixed(4) + lng.toFixed(4) + kind;
    if (seen.has(key)) continue; seen.add(key);
    const max = (t.maxspeed || '').replace(/\s*mph/i, '');
    out.push([lat, lng, kind, max, t.direction || '', st, (t.name || t.description || '').slice(0, 60)]);
    index.states[st] = (index.states[st] || 0) + 1; index.count++;
  }
}
fs.writeFileSync(`${OUT}/all.json`, JSON.stringify(out));
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
console.log('cameras', index.count, JSON.stringify(index.states));
