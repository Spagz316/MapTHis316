// Builds mm/: a mile marker every mile along each Interstate, per US state, plus each state's outline for the marker picture.
// OpenStreetMap has few posted mile markers mapped in the US, so each Interstate's miles are measured along the road from
// where it starts in that state (the south or west end, which is how states number them), then lined up with the posted
// markers or mile-based exit numbers that OpenStreetMap does have. Input: one filtered .opl file per state (made with
// osmium from the Geofabrik state extract). Road data (c) OpenStreetMap contributors, ODbL; outlines US Census Bureau.
// Output: mm/index.json {states:{CT:{name,n,bbox,shape,ratio}}} and mm/CT.json [[lat,lng,mile,"95",posted?1:0],...]
// usage: node build-mile-markers.mjs <opl dir> <out dir> [outlines.json]
import fs from 'node:fs';
const [IN, OUT, OUTL] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
const MI = 1609.344, rad = d => d * Math.PI / 180;
const dist = (a, b) => { const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]); const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2; return 2 * 6371008.8 * Math.asin(Math.sqrt(h)); };
const unesc = s => s.replace(/%([0-9a-fA-F]+)%/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));
const tagsOf = s => { const t = {}; if (!s) return t; for (const kv of s.split(',')) { const i = kv.indexOf('='); if (i > 0) t[unesc(kv.slice(0, i))] = unesc(kv.slice(i + 1)); } return t; };

function readOpl(file) {
  const nodes = new Map(), ways = new Map(), rels = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const f = {}; for (const p of line.split(' ').slice(1)) f[p[0]] = p.slice(1);
    const id = +line.slice(1).split(' ')[0];
    if (line[0] === 'n') { if (f.x && f.y) nodes.set(id, { ll: [+f.y, +f.x], t: f.T ? tagsOf(f.T) : null }); }
    else if (line[0] === 'w') ways.set(id, { nd: f.N ? f.N.split(',').map(x => +x.slice(1)) : [], t: tagsOf(f.T) });
    else if (line[0] === 'r') rels.push({ id, t: tagsOf(f.T), m: f.M ? f.M.split(',').map(x => { const at = x.indexOf('@'); return { type: x[0], ref: +x.slice(1, at), role: unesc(x.slice(at + 1)) }; }) : [] });
  }
  return { nodes, ways, rels };
}
const refNum = r => { const m = (r || '').match(/^(?:I[ -]?)?(\d+)/); return m ? +m[1] : null; };
function chainUp(segs, northbound) {
  // start at the south (or west) end and keep joining the nearest piece; try a few starting pieces, keep the longest,
  // then join anything that fits on before the start
  const key = p => northbound ? p[0] : p[1];
  const ends = []; segs.forEach(s => { ends.push({ s, flip: false, k: key(s.g[0]) }); ends.push({ s, flip: true, k: key(s.g[s.g.length - 1]) }); });
  ends.sort((a, b) => a.k - b.k);
  const grow = (chain, used, atEnd) => {
    for (;;) {
      const end = atEnd ? chain[chain.length - 1] : chain[0]; let bd = Infinity, bs = null, bf = false;
      // across a gap: carry on in the same direction, and move away from the other end of the chain, never back toward it
      const other = atEnd ? chain[0] : chain[chain.length - 1];
      const fwd = (near, far) => (atEnd ? key(far) >= key(near) - 0.002 : key(far) <= key(near) + 0.002) && dist(other, far) > dist(other, near) + 200;
      for (const s of segs) {
        if (used.has(s)) continue; const s0 = s.g[0], s1 = s.g[s.g.length - 1], a = dist(end, s0), b = dist(end, s1);
        // a piece that touches the end always joins; across a gap it must carry on in the same direction
        if (a < bd && (a < 1 || fwd(end, s1))) { bd = a; bs = s; bf = false; }
        if (b < bd && (b < 1 || fwd(end, s0))) { bd = b; bs = s; bf = true; }
      }
      if (!bs || bd > 15000) return;
      used.add(bs);
      if (atEnd) { const g = bf ? [...bs.g].reverse() : bs.g; chain.push(...(bd < 1 ? g.slice(1) : g)); }
      else { const g = bf ? bs.g : [...bs.g].reverse(); chain.unshift(...(bd < 1 ? g.slice(0, -1) : g)); }
    }
  };
  let best = [], bestLen = -1;
  const tried = new Set();
  for (const e of ends) {
    if (tried.has(e.s) || tried.size >= 6) continue; tried.add(e.s);
    const used = new Set([e.s]), chain = [...(e.flip ? [...e.s.g].reverse() : e.s.g)];
    grow(chain, used, true); grow(chain, used, false);
    let len = 0; for (let i = 1; i < chain.length; i++) len += dist(chain[i - 1], chain[i]);
    if (len > bestLen) { bestLen = len; best = chain; }
  }
  // the chain should run south to north (or west to east)
  if (best.length > 1 && key(best[0]) > key(best[best.length - 1])) best.reverse();
  return best;
}
function measure(chain) { const cum = [0]; for (let i = 1; i < chain.length; i++) cum.push(cum[i - 1] + dist(chain[i - 1], chain[i])); return cum; }
function nearestOn(chain, cum, p) {
  const k = Math.cos(rad(p[0])); let bd = Infinity, at = 0;
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1], b = chain[i], ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-14;
    const f = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)), ex = ax + f * dx - px, ey = ay + f * dy - py, d = ex * ex + ey * ey;
    if (d < bd) { bd = d; at = cum[i - 1] + f * (cum[i] - cum[i - 1]); }
  }
  return { d: Math.sqrt(bd) * 111320, at };
}
function pointAt(chain, cum, m) {
  let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] < m) lo = mid; else hi = mid; }
  const f = (m - cum[lo]) / ((cum[hi] - cum[lo]) || 1), a = chain[lo], b = chain[hi];
  return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

function buildState(code) {
  const file = `${IN}/${code}.opl`; if (!fs.existsSync(file)) return null;
  const { nodes, ways, rels } = readOpl(file);
  const posted = [], exits = [];
  for (const [, n] of nodes) if (n.t) {
    if (n.t.highway === 'milestone') { const v = (n.t.distance || n.t.name || n.t.ref || '').replace(',', '.').match(/^\s*(?:mile\s*|mm\s*)?(\d{1,3}(?:\.\d+)?)\s*(?:mi)?\s*$/i); if (v) posted.push({ ll: n.ll, m: +v[1] }); }
    else if (n.t.highway === 'motorway_junction' && n.t.ref) { const v = n.t.ref.match(/^(\d{1,3})[A-Za-z]?(?:[-\/ ].*)?$/); if (v) exits.push({ ll: n.ll, m: +v[1] }); }
  }
  // one route relation per Interstate in this state (OpenStreetMap splits them by state)
  const byRef = new Map();
  for (const r of rels) {
    const t = r.t; if (t.type !== 'route' || t.route !== 'road' || t.network !== 'US:I' || !t.ref) continue;
    const ref = refNum(t.ref); if (ref == null) continue;
    const northbound = (ref % 100) % 2 === 1, up = northbound ? 'north' : 'east', down = northbound ? 'south' : 'west';
    const dir = (t.direction || '').toLowerCase(); if (dir === 'south' || dir === 'west') continue;
    const stTag = t['is_in:state'] || ((t.name || '').match(/\(([A-Z]{2})[^)]*\)\s*$/) || [])[1] || '';
    const sts = stTag.split(/[;,]\s*/).filter(Boolean); if (sts.length && !sts.includes(code)) continue;
    const wm = r.m.filter(m => m.type === 'w'); if (!wm.length) continue;
    let have = 0, all = 0; wm.forEach(m => { const w = ways.get(m.ref); if (w) w.nd.forEach(n => { all++; if (nodes.has(n)) have++; }); else all += 10; });
    if (!sts.length && have < all * 0.6) continue;
    const score = (dir === 'north' || dir === 'east' ? 4 : 0) + (sts.length ? 2 : 0) + Math.min(1, wm.length / 1000);
    const prev = byRef.get(String(ref)); if (!prev || score > prev.score) byRef.set(String(ref), { ...r, score, dir });
  }
  const rows = [];
  for (const [ref, r] of byRef) {
    const roles = new Set(r.m.map(m => m.role.toLowerCase())), rdir = (r.dir || '');
    const n = +ref, northbound = roles.has('north') || roles.has('south') || rdir === 'north' ? true : roles.has('east') || roles.has('west') || rdir === 'east' ? false : (n % 100) % 2 === 1;
    const up = northbound ? 'north' : 'east', down = northbound ? 'south' : 'west';
    let members = r.m.filter(m => m.type === 'w').map(m => ({ ...m, role: m.role.toLowerCase() }));
    if (r.dir === up) members = members.filter(m => m.role !== 'backward');
    else if (members.some(m => m.role === up)) members = members.filter(m => m.role !== down && m.role !== 'backward');
    const goesUp = w => { const a = nodes.get(w.nd[0]), z = nodes.get(w.nd[w.nd.length - 1]); if (!a || !z) return true; return northbound ? z.ll[0] - a.ll[0] >= 0 : z.ll[1] - a.ll[1] >= 0; };
    const segs = members.filter(m => { const w = ways.get(m.ref); return !w || m.role === up || r.dir === up || !(w.t.oneway === 'yes' || w.t.oneway === '1') || goesUp(w); }).map(m => ways.get(m.ref)).filter(Boolean).map(w => ({ g: w.nd.map(x => nodes.get(x)).filter(Boolean).map(x => x.ll) })).filter(s => s.g.length > 1);
    if (!segs.length) continue;
    const chain = chainUp(segs, northbound); if (chain.length < 2) continue;
    const cum = measure(chain), total = cum[cum.length - 1] / MI; if (total < 1) continue;
    // line up with posted markers, then mile-based exit numbers
    let offset = 0, how = 'measured';
    const near = list => list.map(p => ({ p, o: nearestOn(chain, cum, p.ll) })).filter(x => x.o.d < 150).map(x => ({ ...x, diff: x.p.m - x.o.at / MI }));
    const pm = near(posted);
    // numbers that go up one per mile along the road: most sit within a mile of one offset, and they span as many
    // numbers as miles (sequential exit numbers like 1, 2, 3 every few miles fail this)
    const fits = list => {
      if (list.length < 2) return null;
      const md = median(list.map(x => x.diff)), good = list.filter(x => Math.abs(x.diff - md) < 1.2);
      if (good.length < Math.max(2, list.length * 0.6) || Math.abs(md) > 25) return null;
      const ms = good.map(x => x.p.m), ats = good.map(x => x.o.at / MI), span = Math.max(...ats) - Math.min(...ats);
      if (span < 3) return good.length >= 2 && list === pm ? md : null;
      const ratio = (Math.max(...ms) - Math.min(...ms)) / span; return ratio > 0.85 && ratio < 1.15 ? md : null;
    };
    const po = pm.length >= 2 ? fits(pm) : null;
    if (po != null) { offset = po; how = 'posted'; }
    else {
      const ex = near(exits), eo = ex.length >= 3 ? fits(ex) : null;
      if (eo != null) { offset = eo; how = 'exits'; }
    }
    if (Math.abs(offset) < 0.3) offset = 0;
    const first = Math.ceil(offset > 0 ? offset : 0), last = Math.floor(total + offset);
    const postedBy = new Map(); pm.forEach(x => postedBy.set(Math.round(x.p.m * 10) / 10, x.p.ll));
    for (let m = Math.max(first, 0); m <= last; m++) {
      const at = (m - offset) * MI; if (at < 0 || at > cum[cum.length - 1]) continue;
      const real = postedBy.get(m), ll = real || pointAt(chain, cum, at);
      rows.push([+ll[0].toFixed(5), +ll[1].toFixed(5), m, ref, real ? 1 : 0]);
    }
    console.log(`  I-${ref}: ${total.toFixed(1)} mi, ${how}${offset ? ' ' + offset.toFixed(1) : ''}, posted ${pm.length}, ends ${(dist(chain[0], chain[chain.length - 1]) / MI).toFixed(1)} mi apart`);
  }
  rows.sort((a, b) => a[3].localeCompare(b[3], 'en', { numeric: true }) || a[2] - b[2]);
  // drop markers that land back on an earlier mile of the same Interstate (the other carriageway doubling back)
  const kept = [], seen = {};
  for (const r of rows) { const prev = seen[r[3]] || (seen[r[3]] = []); if (prev.some(p => r[2] - p[2] >= 2 && dist(p, r) < 480)) continue; prev.push(r); kept.push(r); }
  return kept;
}

// ---- state outlines ----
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
  const all = rings.flat(), midLat = (Math.min(...all.map(p => p[1])) + Math.max(...all.map(p => p[1]))) / 2, k = Math.cos(rad(midLat));
  rings = rings.map(r => r.map(([x, y]) => [x * k, -y]));
  const xs = rings.flat().map(p => p[0]), ys = rings.flat().map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = 100 / Math.max(w, h);
  const ox = (100 - w * s) / 2, oy = (100 - h * s) / 2;
  const d = rings.map(r => rdp(r.map(([x, y]) => [ox + (x - x0) * s, oy + (y - y0) * s]), 1.1)).filter(r => r.length > 3)
    .map(r => 'M' + r.map(p => p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join('L') + 'Z').join('');
  return { shape: d, ratio: +(w / h).toFixed(2) };
}

const index = { states: {}, source: 'Interstate miles measured along OpenStreetMap roads (c) OpenStreetMap contributors, ODbL, lined up with posted markers and exits; state outlines US Census Bureau', built: new Date().toISOString().slice(0, 10) };
if (OUTL && fs.existsSync(OUTL)) {
  const gj = JSON.parse(fs.readFileSync(OUTL, 'latin1'));
  for (const f of gj.features) { const nm = f.properties.NAME || f.properties.name; const code = Object.keys(STATES).find(c => STATES[c] === nm); if (code && f.geometry) index.states[code] = Object.assign({ name: nm }, shapeOf(f.geometry)); }
}
let total = 0;
for (const code of Object.keys(STATES)) {
  console.log(code);
  const rows = buildState(code); if (!rows) { console.log('  no data'); continue; }
  fs.writeFileSync(`${OUT}/${code}.json`, JSON.stringify(rows));
  const lat = rows.map(r => r[0]), lng = rows.map(r => r[1]);
  index.states[code] = Object.assign(index.states[code] || { name: STATES[code] }, { n: rows.length, bbox: rows.length ? [Math.min(...lat), Math.min(...lng), Math.max(...lat), Math.max(...lng)].map(v => +v.toFixed(3)) : null });
  total += rows.length;
}
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
console.log('total', total, 'outlines', Object.values(index.states).filter(s => s.shape).length);
if (total < 1000) process.exit(1);
