// Builds mm/: interstate mile markers for each US state from OpenStreetMap (highway=milestone near Interstate
// motorways), plus each state's outline shape for the marker picture (US Census Bureau state boundaries, public domain).
// Output: mm/index.json {states:{CT:{name,n,bbox:[s,w,n,e],shape,ratio}}, source, built} and mm/CT.json [[lat,lng,mile,"95"],...]
// (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
const OUT = process.argv[2] || 'mm';
fs.mkdirSync(OUT, { recursive: true });
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.vk.com/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
const ONLY = (process.env.MM_ONLY || '').split(',').filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function overpass(q) {
  for (let round = 0; round < 3; round++) {
    for (const u of SERVERS) {
      try {
        const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'MapTHis316-build' } });
        if (!r.ok) { console.log(' ', u, r.status); continue; }
        const j = await r.json(); if (j.remark && /runtime error|timed out/i.test(j.remark)) { console.log(' ', u, j.remark.slice(0, 80)); continue; }
        return j.elements || [];
      } catch (e) { console.log(' ', u, e.message); }
    }
    await sleep(20000);
  }
  return null;
}
const isI = ref => /(^|;)\s*I[ -]?\d/.test(ref || '');
const iRef = ref => { const m = (ref || '').split(';').map(s => s.trim()).find(s => /^I[ -]?\d/.test(s)); return m ? m.replace(/^I[ -]?/, '').replace(/\s+/g, ' ') : ''; };
const num = t => { for (const k of ['distance', 'name', 'ref', 'pk']) { const v = (t[k] || '').replace(',', '.').match(/^\s*(?:mile\s*|mm\s*)?(\d{1,3}(?:\.\d+)?)\s*(?:mi)?\s*$/i); if (v) return +v[1]; } return null; };
function nearestRef(p, ways) {
  const k = Math.cos(p[0] * Math.PI / 180); let best = Infinity, ref = '';
  for (const w of ways) {
    const b = w.bounds; if (b && (p[0] < b.minlat - .01 || p[0] > b.maxlat + .01 || p[1] < b.minlon - .01 || p[1] > b.maxlon + .01)) continue;
    const g = w.geometry || [];
    for (let i = 1; i < g.length; i++) {
      const a = g[i - 1], c = g[i]; if (!a || !c) continue;
      const ax = a.lon * k, ay = a.lat, cx = c.lon * k, cy = c.lat, px = p[1] * k, py = p[0], dx = cx - ax, dy = cy - ay, L2 = dx * dx + dy * dy || 1e-12;
      const f = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)), ex = ax + f * dx - px, ey = ay + f * dy - py, d = ex * ex + ey * ey;
      if (d < best) { best = d; ref = iRef(w.tags && w.tags.ref); }
    }
  }
  return Math.sqrt(best) * 111320 < 80 ? ref : '';
}
// ---- state outlines ----
async function outlines() {
  const urls = ['https://eric.clst.org/assets/wiki/uploads/Stuff/gz_2010_us_040_00_20m.json', 'https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json'];
  for (const u of urls) { try { const r = await fetch(u); if (r.ok) { const j = JSON.parse(Buffer.from(await r.arrayBuffer()).toString('latin1')); if (j.features && j.features.length > 40) { console.log('outlines from', u); return j; } } } catch (e) { console.log(u, e.message); } }
  return null;
}
function rdp(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [s, e] = st.pop(); let md = 0, mi = -1; const [ax, ay] = pts[s], [bx, by] = pts[e], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-12;
    for (let i = s + 1; i < e; i++) { const f = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / L2)), ex = ax + f * dx - pts[i][0], ey = ay + f * dy - pts[i][1], d = ex * ex + ey * ey; if (d > md) { md = d; mi = i; } }
    if (mi > 0 && md > tol * tol) { keep[mi] = 1; st.push([s, mi], [mi, e]); } }
  return pts.filter((_, i) => keep[i]);
}
const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a / 2); };
function shapeOf(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let rings = polys.map(p => p[0].map(([x, y]) => [x > 0 ? x - 360 : x, y]));
  const big = Math.max(...rings.map(area)); rings = rings.filter(r => area(r) > big * 0.04);
  const all = rings.flat(), midLat = (Math.min(...all.map(p => p[1])) + Math.max(...all.map(p => p[1]))) / 2, k = Math.cos(midLat * Math.PI / 180);
  rings = rings.map(r => r.map(([x, y]) => [x * k, -y]));
  const xs = rings.flat().map(p => p[0]), ys = rings.flat().map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = 100 / Math.max(w, h);
  const ox = (100 - w * s) / 2, oy = (100 - h * s) / 2;
  const d = rings.map(r => rdp(r.map(([x, y]) => [ox + (x - x0) * s, oy + (y - y0) * s]), 1.1)).filter(r => r.length > 3)
    .map(r => 'M' + r.map(p => p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join('L') + 'Z').join('');
  return { shape: d, ratio: +(w / h).toFixed(2) };
}
// ---- main ----
const index = { states: {}, source: 'Mile markers (c) OpenStreetMap contributors, ODbL; state outlines US Census Bureau', built: new Date().toISOString().slice(0, 10) };
try { Object.assign(index.states, JSON.parse(fs.readFileSync(OUT + '/index.json', 'utf8')).states || {}); } catch { }
const gj = await outlines();
if (gj) for (const f of gj.features) {
  const nm = f.properties.NAME || f.properties.name; const code = Object.keys(STATES).find(c => STATES[c] === nm);
  if (code && f.geometry) index.states[code] = Object.assign(index.states[code] || {}, { name: nm }, shapeOf(f.geometry));
}
let total = 0, failed = [];
for (const code of Object.keys(STATES)) {
  if (ONLY.length && !ONLY.includes(code)) continue;
  console.log(code);
  const q = `[out:json][timeout:600][maxsize:1073741824];area["ISO3166-2"="US-${code}"]["boundary"="administrative"]->.a;way(area.a)["highway"~"^motorway(_link)?$"]["ref"~"(^|;) *I[ -]?[0-9]"]->.w;node(around.w:60)["highway"="milestone"]->.m;.m out;way.w["highway"="motorway"];out geom tags qt;`;
  const els = await overpass(q);
  if (!els) { failed.push(code); console.log('  failed'); continue; }
  const ways = els.filter(e => e.type === 'way' && isI(e.tags && e.tags.ref));
  const rows = [], seen = new Set();
  for (const e of els) {
    if (e.type !== 'node') continue; const m = num(e.tags || {}); if (m == null || m > 900) continue;
    const ref = (e.tags['highway:ref'] && iRef(e.tags['highway:ref'])) || nearestRef([e.lat, e.lon], ways);
    if (!ref) continue;
    const key = ref + '|' + m + '|' + e.lat.toFixed(3) + e.lon.toFixed(3); if (seen.has(key)) continue; seen.add(key);
    rows.push([+e.lat.toFixed(5), +e.lon.toFixed(5), m, ref]);
  }
  rows.sort((a, b) => a[3].localeCompare(b[3], 'en', { numeric: true }) || a[2] - b[2]);
  fs.writeFileSync(`${OUT}/${code}.json`, JSON.stringify(rows));
  const lat = rows.map(r => r[0]), lng = rows.map(r => r[1]);
  index.states[code] = Object.assign(index.states[code] || { name: STATES[code] }, { n: rows.length, bbox: rows.length ? [Math.min(...lat), Math.min(...lng), Math.max(...lat), Math.max(...lng)].map(v => +v.toFixed(3)) : null });
  total += rows.length; console.log(' ', rows.length, 'markers on', new Set(rows.map(r => r[3])).size, 'interstates');
  await sleep(4000);
}
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
console.log('total', total, 'failed', failed.join(',') || 'none', 'outlines', Object.values(index.states).filter(s => s.shape).length);
if (total < 100) process.exit(1);
