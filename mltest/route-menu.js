// MapTHis316 add-on: the Route menu (MJ, Dec 19), laid out like the route sheet MJ liked, in our own style with the blue trim.
// Friday build: it is no longer a separate sheet. It lives inside the directions panel (one sheet, see below).
// A tap on the slim directions bar, or the Route button in the arrival panel while driving. Its items run A to Z:
//   Offline Maps       - the Offline maps window, so the map you look over stays on the phone
//   Road Restrictions  - the truck check along this route (trucking map only)
//   Route Description  - one line: the main roads, distance, time, and tolls or ferries
//   Route Overview     - the whole rest of the trip on the map; Resume goes back to following you
//   Route Weather      - the weather along the way (and where you are, while you drive)
//   Share As GPX       - the route as a GPX file, for a GPS unit or another app
//   Share Route        - a link that opens these directions in MapTHis316
// Nothing here goes to Google. The menu has the blue trim like every menu (MJ's rule).
(() => {
  const app = window.mapthis316, U = window.MT_UNITS;
  if (!app || !app.map || !window.L) return;
  const toast = app.toast || (() => { }), esc = (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]))), body = document.body;
  const $ = id => document.getElementById(id);
  const route = () => { const d = app.dir; return d && d.routes && d.routes[d.pick] || null; };
  const fmtMin = app.fmtMin || (s => `${Math.round(s / 60)} min`), fmtMi = app.fmtMi || (m => `${(m / 1609.344).toFixed(1)} mi`);

  // ---------- Route Description ----------
  // "I 93 North" style names from OSRM's ref and name, or Valhalla's street names
  const tidy = n => String(n || '').split(';')[0].trim();
  function mainRoads(r) {
    const tally = new Map(), first = new Map();
    (r.steps || []).forEach((st, i) => {
      const n = tidy(st.ref) || tidy(st.name) || tidy((st.roads || [])[0]);
      if (!n || !(st.distance > 0)) return;
      tally.set(n, (tally.get(n) || 0) + st.distance);
      if (!first.has(n)) first.set(n, i);
    });
    const total = r.dist || 1;
    return [...tally].filter(([, d]) => d / total >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .sort((a, b) => first.get(a[0]) - first.get(b[0])).map(([n]) => n);
  }
  function describe(r) {
    if (!r) return '';
    const roads = mainRoads(r);
    const flags = [r.toll ? 'Tolls' : 'No tolls'];
    if (r.ferry) flags.push('Ferry');
    return `${roads.length ? `Via ${roads.join(' and ')}, ` : ''}${fmtMi(r.dist)}, about ${fmtMin(r.time)}. ${flags.join(', ')}.`;
  }

  // ---------- Share As GPX ----------
  function gpx(r, name) {
    const x = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
    const pts = r.coords.map(([la, lo]) => `<trkpt lat="${la.toFixed(6)}" lon="${lo.toFixed(6)}"/>`).join('');
    const end = r.coords[r.coords.length - 1], start = r.coords[0];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MapTHis316" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(name)}</name><desc>${x(describe(r))}</desc></metadata>`
      + `<wpt lat="${start[0].toFixed(6)}" lon="${start[1].toFixed(6)}"><name>Start</name></wpt><wpt lat="${end[0].toFixed(6)}" lon="${end[1].toFixed(6)}"><name>${x(app.dir.name || 'Destination')}</name></wpt>`
      + `<trk><name>${x(name)}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
  }
  async function shareGpx() {
    { const pv = window.mapthis316 && window.mapthis316.privacy; if (pv && pv.ghost && pv.ghost() && pv.blocked(null)) return; }   // Ghost Mode: nothing with your trips leaves the phone
    let r = route(); if (!r) { toast('No route yet'); return; }
    if (r.src === 'mapbox' || r.src === 'here') { const f = window.mapthis316 && window.mapthis316.freeRouteNow; r = f ? await f() : null; if (!r) { toast('This route couldn\u2019t be shared right now. Try again in a moment.', 3500); return; } }   // their terms don't allow handing their routes out as files
    const name = `Route to ${app.dir.name || 'destination'}`, file = name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ') + '.gpx';
    const blob = new Blob([gpx(r, name)], { type: 'application/gpx+xml' });
    try {
      const f = new File([blob], file, { type: 'application/gpx+xml' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast(`Saved ${file}`, 2500);
  }

  // ---------- Climb Details and Terrain Details: heights along the route (Open-Meteo, free, no key) ----------
  const ELEV_URL = 'https://api.open-meteo.com/v1/elevation', TRACE_URL = 'https://valhalla1.openstreetmap.de/trace_attributes';
  const cache = new WeakMap();   // per route: { prof, prom, ways, waysProm }
  const cof = r => { let c = cache.get(r); if (!c) { c = {}; cache.set(r, c); } return c; };
  function cumOf(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + L.latLng(pts[i - 1]).distanceTo(pts[i])); return c; }
  function samples(r) {
    const pts = r.coords, cum = cumOf(pts), total = cum[cum.length - 1] || 1, step = Math.max(100, total / 300), out = [];
    let j = 0;
    for (let d = 0; d <= total + 1; d += step) {
      const dd = Math.min(d, total);
      while (j < cum.length - 2 && cum[j + 1] < dd) j++;
      const seg = cum[j + 1] - cum[j] || 1, t = Math.min(1, Math.max(0, (dd - cum[j]) / seg)), a = pts[j], b = pts[j + 1] || a;
      out.push({ lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t, d: dd });
      if (dd >= total) break;
    }
    return out;
  }
  async function profile(r) {
    const c = cof(r); if (c.prof) return c.prof; if (c.prom) return c.prom;
    c.prom = (async () => {
      const s = samples(r), h = [];
      for (let k = 0; k < s.length; k += 100) {
        const part = s.slice(k, k + 100);
        const res = await fetch(`${ELEV_URL}?latitude=${part.map(p => p.lat.toFixed(5)).join(',')}&longitude=${part.map(p => p.lng.toFixed(5)).join(',')}`);
        if (!res.ok) throw new Error('elevation');
        const j = await res.json(); if (!j || !Array.isArray(j.elevation) || j.elevation.length !== part.length) throw new Error('elevation');
        h.push(...j.elevation);
      }
      // smooth single odd points (bridges, cuttings)
      const z = h.map((_, i) => { const w = h.slice(Math.max(0, i - 1), i + 2).sort((a, b) => a - b); return w[Math.floor(w.length / 2)]; });
      let up = 0, down = 0, ref = z[0];
      for (const v of z) { if (v - ref >= 3) { up += v - ref; ref = v; } else if (ref - v >= 3) { down += ref - v; ref = v; } }
      let hi = 0, lo = 0; z.forEach((v, i) => { if (v > z[hi]) hi = i; if (v < z[lo]) lo = i; });
      // steepest stretch of about 300 m or more, up or down
      let steep = { g: 0, i: 0 };
      for (let a = 0; a < z.length; a++) for (let b2 = a + 1; b2 < z.length; b2++) { const L2 = s[b2].d - s[a].d; if (L2 >= 300) { const g = (z[b2] - z[a]) / L2; if (Math.abs(g) > Math.abs(steep.g)) steep = { g, i: a }; break; } }
      // long downgrades (same rule as the steep-downhill warnings: 4% for a mile, or 6% for 0.4 mile)
      const MI = 1609.344, RULES = [{ g: 0.04, len: MI }, { g: 0.06, len: 0.4 * MI }], downs = [];
      for (let i = 0; i < z.length - 1;) {
        if (z[i + 1] >= z[i]) { i++; continue; }
        let j = i, low = i; while (j < z.length - 1 && z[j + 1] <= z[low] + 6) { j++; if (z[j] < z[low]) low = j; }
        const len = s[low].d - s[i].d, g = len > 0 ? (z[i] - z[low]) / len : 0;
        if (RULES.some(x => g >= x.g && len >= x.len)) downs.push({ at: s[i].d, len, g });
        i = Math.max(low, i + 1);
      }
      // climbs: uphill stretches of 15 m or more at 2% or steeper, small dips allowed
      const climbs = [];
      for (let i = 0; i < z.length - 1;) {
        if (z[i + 1] <= z[i]) { i++; continue; }
        let j = i, top = i; while (j < z.length - 1 && z[j + 1] >= z[top] - 6) { j++; if (z[j] > z[top]) top = j; }
        const len = s[top].d - s[i].d, gain = z[top] - z[i];
        if (len > 0 && gain >= 15 && gain / len >= 0.02) climbs.push({ a: s[i].d, b: s[top].d, za: z[i], zb: z[top], len, g: gain / len });
        i = Math.max(top, i + 1);
      }
      // climbing, flat and descending distance, and steepness bands, segment by segment
      const terr = { climb: 0, flat: 0, desc: 0, bands: [0, 0, 0, 0, 0] };
      for (let i = 1; i < z.length; i++) {
        const len = s[i].d - s[i - 1].d; if (len <= 0) continue;
        const g = (z[i] - z[i - 1]) / len, ag = Math.abs(g);
        if (g > 0.02) terr.climb += len; else if (g < -0.02) terr.desc += len; else terr.flat += len;
        terr.bands[ag < 0.02 ? 0 : ag < 0.04 ? 1 : ag < 0.06 ? 2 : ag < 0.09 ? 3 : 4] += len;
      }
      c.prof = { s, z, up, down, hi, lo, steep, downs, climbs, terr, total: s[s.length - 1].d };
      return c.prof;
    })();
    try { return await c.prom; } catch (e) { c.prom = null; throw e; }
  }
  // way types and surfaces from OpenStreetMap, matched to the route by Valhalla (the truck router the map already uses)
  function enc6(pts) {
    let out = '', pl = 0, pn = 0;
    const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
    for (const [la, ln] of pts) { const a = Math.round(la * 1e6), b = Math.round(ln * 1e6); out += e(a - pl) + e(b - pn); pl = a; pn = b; }
    return out;
  }
  const WAY = { motorway: 'Interstate & Motorway', trunk: 'Highway', primary: 'Main Road', secondary: 'Secondary Road', tertiary: 'Local Road', unclassified: 'Minor Road', residential: 'Residential Street', service_other: 'Service Road' };
  const SURF = { paved_smooth: 'Paved', paved: 'Paved', paved_rough: 'Rough Pavement', compacted: 'Compacted', dirt: 'Dirt', gravel: 'Gravel', path: 'Path', impassable: 'Impassable' };
  async function waysOf(r) {
    const c = cof(r); if (c.ways) return c.ways; if (c.waysProm) return c.waysProm;
    c.waysProm = (async () => {
      const cum = cumOf(r.coords), CH = 100000, ways = {}, surf = {}; let done = 0;
      for (let start = 0, k = 0; start < r.coords.length - 1 && k < 10; k++) {
        let end = start; while (end < r.coords.length - 1 && cum[end + 1] - cum[start] < CH) end++;
        const part = r.coords.slice(start, Math.max(end, start + 1) + 1), step = Math.max(1, Math.ceil(part.length / 800));
        const thin = part.filter((_, i) => i % step === 0 || i === part.length - 1);
        const body = { encoded_polyline: enc6(thin), costing: app.mode === 'truck' ? 'truck' : 'auto', shape_match: 'map_snap', filters: { attributes: ['edge.length', 'edge.road_class', 'edge.surface', 'edge.use'], action: 'include' } };
        const res = await fetch(TRACE_URL + '?json=' + encodeURIComponent(JSON.stringify(body)));
        if (!res.ok) throw new Error('trace');
        const j = await res.json();
        (j.edges || []).forEach(ed => {
          const len = (ed.length || 0) * 1000; if (!len) return;
          const w = ed.use === 'ferry' ? 'Ferry' : ed.use === 'track' ? 'Track' : WAY[ed.road_class] || 'Other Road';
          ways[w] = (ways[w] || 0) + len;
          const sf = SURF[ed.surface] || 'Unknown'; surf[sf] = (surf[sf] || 0) + len;
        });
        done = cum[Math.max(end, start + 1)]; start = Math.max(end, start + 1);
      }
      c.ways = { ways, surf, part: done < (cum[cum.length - 1] || 0) - 1000 ? done : 0 };
      return c.ways;
    })();
    try { return await c.waysProm; } catch (e) { c.waysProm = null; throw e; }
  }
  const D = m => `${U ? U.distTxt(m) : (m / 1609.344).toFixed(1)} ${U ? U.du : 'mi'}`, H = m => U ? U.len(m) : `${Math.round(m * 3.28084)} ft`;
  const at = m => `${U ? U.duOne : 'Mile'} ${U ? U.distTxt(m) : (m / 1609.344).toFixed(1)}`;
  const pc = g => `${(Math.abs(g) * 100).toFixed(1)}%`;
  function graph(p) {
    const W = 320, Hh = 150, L0 = 4, R0 = 4, T0 = 8, B0 = 22, zs = p.z;
    const toU = m => U && U.lenN ? U.lenN(m) : m * 3.28084, unit = U && U.lu ? U.lu : 'ft';
    const mnU = toU(Math.min(...zs)), mxU = toU(Math.max(...zs));
    const stepU = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(st => (mxU - mnU) / st <= 3) || 10000;
    const g0 = Math.floor(mnU / stepU) * stepU, g1 = Math.ceil(mxU / stepU) * stepU || g0 + stepU;
    const x = d => L0 + (d / (p.total || 1)) * (W - L0 - R0), y = vU => T0 + (1 - (vU - g0) / ((g1 - g0) || 1)) * (Hh - T0 - B0);
    const line = p.s.map((s, i) => `${x(s.d).toFixed(1)},${y(toU(zs[i])).toFixed(1)}`).join(' ');
    const grid = []; for (let v = g0; v <= g1 + 0.1; v += stepU) grid.push(v);
    const ticks = [0, 1 / 3, 2 / 3, 1].map(f => f * p.total);
    const fmtTick = m => U ? U.distTxt(m) : (m / 1609.344).toFixed(1);
    return `<svg class="rs-graph" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Elevation along the route, from ${esc(H(Math.min(...zs)))} to ${esc(H(Math.max(...zs)))}">
      ${grid.map(v => `<line x1="${L0}" x2="${W - R0}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 5"/><text x="${W - R0}" y="${(y(v) - 3).toFixed(1)}" font-size="10" text-anchor="end" fill="currentColor" opacity=".75">${Math.round(v).toLocaleString()} ${unit}</text>`).join('')}
      <polygon points="${x(0)},${Hh - B0} ${line} ${x(p.total)},${Hh - B0}" fill="#1a73e8" fill-opacity=".14"/>
      <polyline points="${line}" fill="none" stroke="#1a73e8" stroke-width="2.2" stroke-linejoin="round"/>
      ${p.downs.map(dn => `<rect x="${x(dn.at).toFixed(1)}" y="${Hh - B0 - 4}" width="${Math.max(2, x(dn.at + dn.len) - x(dn.at)).toFixed(1)}" height="4" fill="#d93025"/>`).join('')}
      <line x1="${L0}" x2="${W - R0}" y1="${Hh - B0}" y2="${Hh - B0}" stroke="currentColor" stroke-opacity=".8"/>
      ${ticks.map((d, i) => `<text x="${x(d).toFixed(1)}" y="${Hh - 6}" font-size="10.5" text-anchor="${i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}" fill="currentColor" opacity=".8">${fmtTick(d)}${i === 0 ? ' ' + (U ? U.du : 'mi') : ''}</text>`).join('')}</svg>`;
  }
  const PAL = ['#1a73e8', '#e8710a', '#f9ab00', '#188038', '#9334e6', '#d01884', '#12b5cb', '#80868b'];
  // one stacked bar; tap a piece to read it (the biggest piece shows first)
  function stack(key, obj, colors) {
    const ent = Object.entries(obj).filter(([, v]) => v > 0), tot = ent.reduce((a, [, v]) => a + v, 0) || 1;
    if (!ent.length) return '<p class="rs-p rs-m">Nothing to show.</p>';
    let pick = stackPick.get(key); if (pick == null || !ent.some(([k]) => k === pick)) pick = ent.slice().sort((a, b) => b[1] - a[1])[0][0];
    const col = k => (colors && colors[k]) || PAL[ent.findIndex(([n]) => n === k) % PAL.length];
    const v = obj[pick];
    return `<div class="rs-stack" role="group">${ent.map(([k, val]) => `<button type="button" class="rs-seg" data-stack="${key}" data-seg="${esc(k)}" aria-pressed="${k === pick}" aria-label="${esc(k)}" style="flex:${val / tot};background:${col(k)}"></button>`).join('')}</div>
      <p class="rs-sel"><i style="background:${col(pick)}"></i>${esc(pick)}: ${esc(D(v))} (${(v / tot * 100).toFixed(1)}%)</p>`;
  }
  const stackPick = new Map();
  // ---------- One-sheet directions (Friday build, MJ's plan) ----------
  // The directions panel and the Route sheet are one sheet now, in the spirit of Magic Earth's route sheet. Slim, it shows
  // the time, distance and route choices; one tap opens the whole route. Three tabs: Info (everything the directions panel
  // had, plus the stat cards, your stops, Route Description, Weather Along the Way, Wikipedia Along the Way, Turn-by-Turn
  // and sharing), Climb Details and Terrain Details. While driving, the arrival panel opens the same sheet above it.
  // Every feature of both is kept. Anything that adds time (delays) shows in red.
  const bar = $('dirbar');
  if (!bar) return;
  const IC = {
    info: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
    climb: '<svg viewBox="0 0 24 24" width="26" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 19 9 8l4 6 3-4 6 9Z"/></svg>',
    terr: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 10h11M4 14h14M4 18h7"/></svg>',
    over: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 17c6 0 2-10 8-10"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v7h14v-7"/></svg>',
    off: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18Z"/><path d="M12 10v5m-2-2 2 2 2-2"/></svg>',
    rr: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.5" stroke-linecap="round"/></svg>',
    desc: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 6h14M5 10h14M5 14h9M5 18h6"/></svg>',
    wx: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="15" cy="8" r="3"/><path d="M15 2.5v1M20.5 8h-1M19 4l-.7.7M7 19h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.6A2.8 2.8 0 0 0 7 19Z"/></svg>',
    start: '<svg viewBox="0 0 24 24" width="20" height="20" fill="#1a73e8"><path d="M12 2 4 21l8-4 8 4Z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="20" height="20" fill="#d93025"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12Zm0-9a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>',
  };
  IC.wiki = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6h5M16.5 6h5M4 6l4.5 12L12 9l3.5 9L20 6"/></svg>';
  IC.turns = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21v-8a4 4 0 0 1 4-4h8m-5-5 5 5-5 5"/></svg>';
  IC.grade = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6v13h18Z"/></svg>';
  let tab = 'info';
  const open = new Set();   // Terrain Details sections you folded shut
  const nav = () => app.nav && app.nav.on;
  const trk = () => app.curMap === 'trk';
  const clockOf = t => { try { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: !(U && U.h24 && U.h24()) }); } catch { return ''; } };
  function rrCount() { const l = $('rchkList'); return l && l.children.length ? l.children.length : null; }
  function wxRows() { const l = $('wxList'); return l ? [...l.children] : []; }
  const delays = r => { try { return (window.MT_ROUTE_DELAYS && r ? window.MT_ROUTE_DELAYS(r) : null) || { events: [] }; } catch { return { events: [] }; } };

  // ----- the parts of the sheet -----
  const mk = (tag, id, cls, html) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const tabsEl = mk('div', 'dsTabs', 'rs-top');
  const pane = mk('div', 'dsPane', 'rs-body');
  const head = mk('div', 'dsHead');
  const rowsEl = mk('div', 'dsRows');
  // Build I-1 (MJ, Dec 24): Route Overview, Save, Share As GPX and Share Route sit together near the big Start, two rows of
  // two, all the same size. Route Overview takes the place of the round overview button; the header's Start and Share
  // (duplicates) are gone, and the big Start is the one Start button.
  IC.save = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4Z"/></svg>';
  const shareEl = mk('div', 'dsShareRow', 'rs-share', `<button type="button" data-i="over">${IC.over.replace(/width="22" height="22"/, 'width="18" height="18"')} <span>Route Overview</span></button><button type="button" data-i="save">${IC.save} Save</button><button type="button" data-i="gpx">${IC.share} Share As GPX</button><button type="button" data-i="share">${IC.share} Share Route</button>`);
  const foot = mk('div', 'dsFoot', 'rs-foot', `<button type="button" class="rs-plus" data-i="addwp" aria-label="Add Waypoint" title="Add Waypoint">+</button>`);
  const after = $('dsApp') || $('dsRoutes') || $('dsSum') || bar.querySelector('.dh');
  after.after(tabsEl); tabsEl.after(pane);
  // the stat cards and your stops come after the route choices and the Leaving time, so those stay in view half open
  const arrive = $('arrive'); if (arrive) arrive.after(head); else pane.after(head);
  const da = bar.querySelector('.da');
  if (da) da.before(rowsEl); else bar.appendChild(rowsEl);
  bar.appendChild(shareEl); bar.appendChild(foot);
  { const ns = $('navStart'); if (ns) { ns.classList.add('rs-go'); foot.appendChild(ns); } }   // the one Start button: big, beside Add Waypoint

  // ----- rows, A to Z: a tap opens each one in place -----
  const row = (id, label, icon, sub) => {
    const d = mk('details', null, 'rs-d ds-row');
    d.dataset.row = id;
    d.innerHTML = `<summary>${icon}<span class="rs-rt"><b>${label}</b><small class="ds-sub">${sub || ''}</small></span><span class="rs-ch" aria-hidden="true">\u203a</span></summary>`;
    return d;
  };
  const mirror = (d, el) => { const f = () => { if (d.hidden !== el.hidden) d.hidden = el.hidden; }; f(); new MutationObserver(f).observe(el, { attributes: true, attributeFilter: ['hidden'] }); };
  const offRow = mk('button', null, 'rs-row ds-row ds-off'); offRow.type = 'button'; offRow.dataset.i = 'off'; offRow.dataset.row = 'off';
  const R = {
    off: offRow,
    rr: row('rr', 'Road Restrictions', IC.rr), desc: row('desc', 'Route Description', IC.desc),
    grade: row('grade', 'Steep Downhills', IC.grade), wx: row('wx', 'Weather Along the Way', IC.wx),
    wiki: row('wiki', 'Wikipedia Along the Way', IC.wiki, 'Places with Wikipedia articles near the route'),
  };
  R.desc.appendChild(mk('div', null, 'rs-b ds-desc'));
  R.wiki.appendChild(mk('div', null, 'rs-b ds-wiki', '<p class="rs-p rs-m">Open to look up places along the route.</p>'));
  const adopt = (d, el) => { if (!el) return; d.appendChild(el); mirror(d, el); };
  adopt(R.rr, $('rchkBox')); adopt(R.wx, $('wxBox'));
  const steps = $('stepsBox');
  if (steps) { steps.classList.add('rs-d', 'ds-row'); steps.dataset.row = 'turns'; R.turns = steps; }
  function order() {
    const g = $('gradeBox'); if (g && g.parentNode !== R.grade) adopt(R.grade, g);
    if (!$('gradeBox')) R.grade.hidden = true;
    const list = [['Offline Maps', R.off], ['Road Restrictions', R.rr], ['Route Description', R.desc], ['Steep Downhills', R.grade], ['Turn-by-Turn', R.turns], ['Weather Along the Way', R.wx], ['Wikipedia Along the Way', R.wiki]].filter(x => x[1]);
    list.sort((a, b) => a[0].localeCompare(b[0])).forEach(([, el]) => rowsEl.appendChild(el));
  }
  order();
  new MutationObserver(m => { if (m.some(x => [...x.addedNodes].some(n => n.id === 'gradeBox'))) order(); }).observe(bar, { childList: true });
  R.rr.addEventListener('toggle', () => { if (!R.rr.open) return; const b = $('rchkBtn'), l = $('rchkList'), bx = $('rchkBox'); if (b && !b.disabled && !(l && l.children.length) && !(bx && bx.dataset.done === '1')) b.click(); });   // Build G: a route already checked (even all clear) isn't asked again
  R.wx.addEventListener('toggle', () => { if (!R.wx.open) return; const b = $('wxBtn'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  R.desc.addEventListener('toggle', () => { if (R.desc.open) paintDesc(); });
  R.wiki.addEventListener('toggle', () => { if (R.wiki.open) loadWiki(); });

  // ----- Route Description, with any delays in red -----
  function paintDesc() {
    const box = R.desc.querySelector('.ds-desc'), r = route(); if (!box) return;
    if (!r) { box.innerHTML = '<p class="rs-p rs-m">Get directions first.</p>'; return; }
    const d = app.dir, fast = d.routes && d.routes.length ? Math.min(...d.routes.map(x => x.time)) : r.time, extra = Math.round((r.time - fast) / 60);
    const dl = delays(r), red = [];
    if (extra > 0) red.push(`${extra} min slower than the fastest route`);
    if (r.ferry) red.push('Ferry crossing: allow time to wait and board');
    dl.events.forEach(e => red.push(`${e.kind}${e.title ? ' on ' + e.title : ''}, ${at(e.d)}`));
    const h = `<p class="rs-p">${esc(describe(r))}</p>${red.map(t => `<p class="rs-p ds-delay">\u26a0 ${esc(t)}</p>`).join('')}`;
    if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; }
  }

  // ----- Wikipedia Along the Way: a few points along the route, free Wikipedia geosearch, no key, only when opened -----
  const WIKI = 'https://en.wikipedia.org/w/api.php', WIKI_HDR = { 'Api-User-Agent': 'MapTHis316/1.0 (personal web map)' };
  const wikiCache = new WeakMap();
  async function loadWiki() {
    const box = R.wiki.querySelector('.ds-wiki'), r = route(); if (!box || !r) return;
    if (wikiCache.has(r)) { const c = wikiCache.get(r); if (c.html) { box.innerHTML = c.html; return; } if (c.busy) return; }
    const c = { busy: true }; wikiCache.set(r, c);
    box.innerHTML = '<p class="rs-p rs-m">Looking up places along the route\u2026</p>';
    const pts = r.coords.map(x => L.latLng(x)), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i - 1].distanceTo(pts[i]));
    const total = cum[cum.length - 1] || 1, n = Math.max(2, Math.min(6, Math.round(total / 30000) + 2)), rad = Math.round(Math.max(1000, Math.min(10000, total / (n - 1) / 2)));
    const at0 = d => { let i = cum.findIndex(v => v >= d); if (i < 1) i = Math.max(1, i < 0 ? pts.length - 1 : 1); const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return L.latLng(pts[i - 1].lat + (pts[i].lat - pts[i - 1].lat) * f, pts[i - 1].lng + (pts[i].lng - pts[i - 1].lng) * f); };
    const seen = new Map();
    try {
      for (let k = 0; k < n; k++) {
        const p = at0(Math.min(total, Math.max(Math.min(1000, total / 4), total * k / (n - 1))));   // review fix: never the exact start (often home)
        const res = await fetch(`${WIKI}?action=query&list=geosearch&gscoord=${p.lat.toFixed(3)}|${p.lng.toFixed(3)}&gsradius=${rad}&gslimit=12&format=json&origin=*`, { headers: WIKI_HDR });
        if (!res.ok) throw new Error('wiki');
        const j = await res.json();
        ((j.query && j.query.geosearch) || []).forEach(g => { if (!seen.has(g.pageid)) seen.set(g.pageid, g); });
      }
    } catch { c.busy = false; wikiCache.delete(r); box.innerHTML = '<p class="rs-p rs-m">Wikipedia isn\u2019t reachable right now. Try again in a moment.</p>'; return; }
    // where each place sits along the route, and how far off it
    const list = [...seen.values()].map(g => {
      const kx = 111320 * Math.cos(g.lat * Math.PI / 180), ky = 110540; let best = { off: Infinity, d: 0 };
      for (let i = 1; i < pts.length; i++) {
        const ax = (pts[i - 1].lng - g.lon) * kx, ay = (pts[i - 1].lat - g.lat) * ky, bx = (pts[i].lng - g.lon) * kx, by = (pts[i].lat - g.lat) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, off = Math.hypot(ax + t * dx, ay + t * dy);
        if (off < best.off) best = { off, d: cum[i - 1] + t * (cum[i] - cum[i - 1]) };
      }
      return { ...g, d: best.d, off: best.off };
    }).filter(g => g.off < rad * 1.5).sort((a, b) => a.d - b.d).slice(0, 20);
    c.html = list.length ? `<ol class="ds-wl">${list.map(g => `<li><a href="https://en.m.wikipedia.org/wiki/${encodeURIComponent(String(g.title).replace(/ /g, '_'))}" target="_blank" rel="noopener">${esc(g.title)}</a><small>${esc(at(g.d))} \u00b7 ${esc(U && U.dist ? U.dist(g.off) : D(g.off))} off the route</small></li>`).join('')}</ol><p class="rs-note">From Wikipedia (CC BY-SA). Only looked up when you open this list.</p>`
      : '<p class="rs-p rs-m">No Wikipedia articles near this route.</p>';
    c.busy = false;
    if (route() === r) box.innerHTML = c.html;
  }

  // ----- Build 131 (MJ): the toll card: how far ahead the first toll stretch starts and how long it is; while driving,
  // from where you are now. Only on routes whose data marks toll roads (the free routes and Mapbox; not HERE). -----
  function tollCard(r) {
    const all = window.MT_TOLLS ? window.MT_TOLLS(r) : []; if (!all.length) return '';
    const st = app.nav && app.nav.on && app.nav.state, cur = st && st.route === r && st.lastD != null ? st.lastD : 0;
    const t = all.find(x => x.b > cur + 20); if (!t) return '';
    const mi = m => esc(fmtMi(Math.max(0, m)));
    const [lbl, big, sub] = t.a <= cur + 30 ? ['Tolls', cur > 0 ? 'On a Toll Road Now' : 'Toll Road from the Start', `${mi(t.b - Math.max(cur, t.a))} of tolls${cur > 0 ? ' left' : ''}`]
      : ['Tolls Ahead', `In ${mi(t.a - cur)}`, `${mi(t.b - t.a)} of tolls`];
    return `<div class="rs-cards rs-c1"><div class="rs-card rs-toll"><small>${lbl}</small><b>${big}</b><span>${sub}${all.filter(x => x.b > cur + 20).length > 1 ? ` \u00b7 ${all.filter(x => x.b > cur + 20).length - 1} more later` : ''}</span></div></div>`;
  }
  // ----- stat cards and your stops, at the top of Info -----
  function paintHead() {
    const r = route(); if (!r) { if (head.innerHTML) head.innerHTML = ''; return; }
    const dep = app.departAt ? app.departAt(r) : Date.now(), arr = dep + r.time * 1000;
    const wr = wxRows(), lastWx = wr.length ? wr[wr.length - 1] : null;
    const wtp = li => li.querySelector('.wtp') || li.querySelector('.w') || li;   // the icon and temperature (Build 131: not the coordinates)
    const arrWx = lastWx ? (/(\S+)\s*(-?\d+\u00b0[FC]?)/u.exec(wtp(lastWx).textContent) || []) : [];
    const n = rrCount(), vias = (app.dir.vias || []), dl = delays(r);
    const h = `<div class="rs-cards">
        <div class="rs-card"><small>Distance</small><b>${esc(fmtMi(r.dist))}</b>${trk() && n ? `<span class="rs-warn">\u26a0 ${Number(n)}</span>` : ''}</div>
        <div class="rs-card"><small>Duration</small><b>${esc(fmtMin(r.time))}</b>${dl.events.length ? `<span class="ds-delay">\u26a0 ${dl.events.length === 1 ? '1 Delay' : dl.events.length + ' Delays'}</span>` : ''}</div>
        <div class="rs-card"><small>Arrive At</small><b>${esc(clockOf(arr))}</b>${arrWx[2] ? `<span>${esc(arrWx[1])} ${esc(arrWx[2])}</span>` : ''}</div>
      </div>${tollCard(r)}
      <div class="rs-stop">${IC.start}<span>${esc(app.dir.fromLabel === 'your location' ? 'My Position' : (app.dir.fromLabel || 'Start').replace(/^./, c => c.toUpperCase()))}</span></div>
      <ol class="wp-l rs-wps"></ol>`;   /* Build I-1: the stops and the destination, in one list you can drag (waypoints.js) */
    const sig = h + vias.map(v => v.name).join('|') + '|' + (app.dir.name || '');
    if (head.dataset.sig !== sig) { head.dataset.sig = sig; head.innerHTML = h; const wl = head.querySelector('.rs-wps'); if (wl && app.waypoints) app.waypoints.mount(wl); }
    // row notes
    const offOn = app.store && app.store.get('myMapOffline') === '1';
    offRow.innerHTML = `${IC.off}<span class="rs-rt"><b>Offline Maps</b><small>${offOn ? 'On: the map you look over stays on this phone.' : 'Off. Tap to keep the map you look over.'}</small></span><span class="rs-ch" aria-hidden="true">\u203a</span>`;
    const temps = wr.map(li => { const e = li.querySelector('.wtp'), m = e && /(-?\d+)\u00b0/.exec(e.textContent); return m ? +m[1] : null; }).filter(v => v != null), live = app.liveWx && app.liveWx.now;
    R.wx.querySelector('.ds-sub').textContent = temps.length ? `${Math.max(...temps)}\u00b0 / ${Math.min(...temps)}\u00b0 along the way` : live && U ? `${U.temp(live.f)} where you are` : 'Tap for the weather along the way.';
    R.rr.querySelector('.ds-sub').textContent = n == null ? 'Tap to check this route for your truck.' : n ? `${n} found for your truck` : 'Nothing found for your truck.';
    R.rr.classList.toggle('ds-warn', !!n);
    if (R.desc.open) paintDesc();
    { const ov = shareEl.querySelector('[data-i="over"] span'), over = app.nav && app.nav.state && app.nav.state.over; if (ov) ov.textContent = over ? 'Resume Driving View' : 'Route Overview'; }
  }
  let hT = null; const soon = () => { clearTimeout(hT); hT = setTimeout(paintHead, 60); };
  ['routes', 'wxList', 'rchkList', 'steps'].forEach(id => { const e = $(id); if (e) new MutationObserver(soon).observe(e, { childList: true, subtree: true }); });
  document.addEventListener('mapthis316:511', soon); document.addEventListener('mapthis316:units', soon);
  document.addEventListener('mapthis316:navstep', soon);   // Build 131: the toll card counts from where you are, step by step

  // ----- tabs: Info, Climb Details, Terrain Details, and Route Overview -----
  function paintTabs() {
    const over = app.nav && app.nav.state && app.nav.state.over;
    const tabs = [['info', 'Info', IC.info], ['climb', 'Climb Details', IC.climb], ['terr', 'Terrain Details', IC.terr]];
    tabsEl.innerHTML = `<div class="rs-tabs" role="tablist">${tabs.map(([k, l, ic]) => `<button type="button" role="tab" class="rs-tab" data-tab="${k}" aria-selected="${tab === k}" aria-label="${l}" title="${l}">${ic}</button>`).join('')}</div>`;
    const ov = shareEl.querySelector('[data-i="over"]'); if (ov) { ov.setAttribute('aria-pressed', String(!!over)); const sp = ov.querySelector('span'); if (sp) sp.textContent = over ? 'Resume Driving View' : 'Route Overview'; }
  }
  function paintPane() {
    if (tab === 'info') { pane.innerHTML = ''; return; }
    const keep = bar.scrollTop;
    pane.innerHTML = tab === 'climb' ? climbTab() : terrTab();
    bar.scrollTop = keep;
  }
  function setTab(t) {
    tab = t; body.classList.toggle('ds-tabx', t !== 'info');
    paintTabs(); paintPane(); if (t === 'info') paintHead();
  }
  function climbTab() {
    const r = route(); if (!r) return '';
    const p = cof(r).prof;
    if (!p) { profile(r).then(() => { if (tab === 'climb') paintPane(); }).catch(() => { if (tab === 'climb') { const b = pane; if (b) b.innerHTML = '<p class="rs-p">Heights aren\u2019t reachable right now. Try again in a moment.</p>'; } }); return '<p class="rs-p rs-m">Getting the heights along the route\u2026</p>'; }
    const cards = [['Ascent', '\u2197', H(p.up)], ['Descent', '\u2198', H(p.down)], ['Highest', '\u2191', H(p.z[p.hi])], ['Lowest', '\u2193', H(p.z[p.lo])]];
    const climbs = p.climbs.map(c => `<tr><td class="rs-ci" aria-hidden="true">\u25e2</td><td>${esc(at(c.a))} to ${esc(at(c.b))}<br><small>${esc(H(c.za))} to ${esc(H(c.zb))}</small></td><td>${esc(D(c.len))}</td><td>${pc(c.g)}</td></tr>`).join('');
    const more = [
      ['Long Downgrades', p.downs.length ? p.downs.map(dn => `${esc(at(dn.at))}: ${esc(D(dn.len))} at ${pc(dn.g)}`).join('<br>') : 'None on this route', p.downs.length],
      ['Steepest Grade', p.steep.g ? esc(`${pc(p.steep.g)} ${p.steep.g < 0 ? 'down' : 'up'} at ${at(p.s[p.steep.i].d)}`) : 'Flat', false],
    ];
    return `<div class="rs-cards rs-c4">${cards.map(([k, ic, v]) => `<div class="rs-card"><small><span aria-hidden="true">${ic}</span> ${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
      <div class="rs-gbox">${graph(p)}</div>
      <details class="rs-d" open data-k="c-tab"><summary><span>Climb Details</span><b>${p.climbs.length || ''}</b></summary>
        <table class="rs-ct"><thead><tr><th aria-label="Climb"></th><th>Start/End Points<br>Start/End Elevation</th><th>Length</th><th>Avg Grade</th></tr></thead>
        <tbody>${climbs || '<tr><td colspan="4" class="rs-na">Not available</td></tr>'}</tbody></table></details>
      <div class="rs-kv">${more.map(([k, v, bad]) => `<div class="${bad ? 'rs-bad' : ''}"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
      <p class="rs-note">Approximate, from a terrain model (Open-Meteo). Red marks on the graph are long downgrades.</p>`;
  }
  function terrTab() {
    const r = route(); if (!r) return '';
    const c = cof(r), p = c.prof;
    if (!p) { profile(r).then(() => { if (tab === 'terr') paintPane(); }).catch(() => { }); return '<p class="rs-p rs-m">Getting the terrain along the route\u2026</p>'; }
    if (!c.ways && !c.waysProm && !c.waysErr) waysOf(r).then(() => { if (tab === 'terr') paintPane(); }).catch(() => { c.waysErr = true; if (tab === 'terr') paintPane(); });
    const t = p.terr, tot = p.total || 1, pct = v => `${(v / tot * 100).toFixed(1)}%`;
    const cards = [['Climbing', '\u2197', t.climb], ['Descending', '\u2198', t.desc], ['Flat', '\u2194', t.flat]];
    const steep = { '0 to 2%': t.bands[0], '2 to 4%': t.bands[1], '4 to 6%': t.bands[2], '6 to 9%': t.bands[3], '9% And Up': t.bands[4] };
    const SC = { '0 to 2%': '#81c995', '2 to 4%': '#34a853', '4 to 6%': '#fbbc04', '6 to 9%': '#f29900', '9% And Up': '#d93025' };
    const w = c.ways;
    const later = c.waysErr ? '<p class="rs-p rs-m">Road types aren\u2019t reachable right now.</p>' : '<p class="rs-p rs-m">Getting road types and surfaces\u2026</p>';
    const sec = (key, title, inner) => `<details class="rs-d"${open.has(key + ':shut') ? '' : ' open'} data-k="${key}"><summary><span>${title}</span><b></b></summary>${inner}</details>`;
    return `<div class="rs-cards">${cards.map(([k, ic, v]) => `<div class="rs-card"><small><span aria-hidden="true">${ic}</span> ${k}</small><b>${esc(D(v))}</b><span>${pct(v)}</span></div>`).join('')}</div>`
      + sec('t-steep', 'Steepness', stack('steep', steep, SC))
      + sec('t-surf', 'Surfaces', w ? stack('surf', w.surf) + (w.part ? `<p class="rs-note">First ${esc(D(w.part))} of the route.</p>` : '') : later)
      + sec('t-ways', 'Way Types', w ? stack('ways', w.ways) : later)
      + '<p class="rs-note">Heights from Open-Meteo; road types and surfaces from OpenStreetMap.</p>';
  }
  // ----- open and close: the slim bar, the full sheet, and the same sheet while driving -----
  const isOpen = () => !bar.hidden && (nav() ? body.classList.contains('ds-navopen') : body.classList.contains('ds-full'));
  function placeNav() {
    const nb = $('navBot'), nt = $('navTop'), h = nb ? Math.max(8, Math.round(innerHeight - nb.getBoundingClientRect().top) + 8) : 8;
    bar.style.setProperty('--nb-h', h + 'px');
    bar.style.setProperty('--nt-h', (nt ? Math.round(nt.getBoundingClientRect().bottom) + 8 : 70) + 'px');   // clear of the turn banner
  }
  function show() {
    if (!route()) { toast('Get directions first'); return; }
    if (nav()) { placeNav(); if (app.dirSheet && app.dirSheet.state !== 'full') app.dirSheet.set('full'); body.classList.add('ds-navopen'); }
    else if (app.dirSheet) app.dirSheet.set('full');
    if (tab !== 'info') setTab('info'); else { paintTabs(); paintHead(); }
    bar.scrollTop = 0;
  }
  function hide() {
    if (body.classList.contains('ds-navopen')) { body.classList.remove('ds-navopen'); return; }
    if (app.dirSheet && app.dirSheet.state !== 'min') app.dirSheet.set('min');
  }
  function toggleMenu() { isOpen() ? hide() : show(); }
  function openTurns() {
    show();
    if (R.turns) { R.turns.open = true; requestAnimationFrame(() => { try { bar.scrollTop = Math.max(0, R.turns.offsetTop - 60); } catch { } }); }
  }
  function overview() {
    if (nav() && app.nav.overview) { app.nav.state.over ? app.nav.resume() : app.nav.overview(); hide(); return; }
    hide(); if (app.dirRefit) app.dirRefit();
  }
  bar.addEventListener('click', e => {
    if (!e.target.closest('#dsTabs, #dsPane, #dsHead, #dsRows, #dsShareRow, #dsFoot')) return;
    if (e.target.closest('#navStart')) { hide(); return; }   // nav.js starts the drive; the sheet steps aside
    const tb = e.target.closest('[data-tab]'); if (tb) { setTab(tb.dataset.tab); return; }
    const sg = e.target.closest('[data-seg]'); if (sg) { stackPick.set(sg.dataset.stack, sg.dataset.seg); paintPane(); return; }
    const sm = e.target.closest('#dsPane summary'); if (sm) { const d2 = sm.parentElement, k = d2.dataset.k; setTimeout(() => { d2.open ? open.delete(k + ':shut') : open.add(k + ':shut'); }, 0); return; }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const id = b.dataset.i;
    if (id === 'off') { hide(); const o = $('offlineBtn'); if (o) o.click(); return; }
    if (id === 'over') { overview(); return; }
    if (id === 'gpx') { shareGpx(); return; }
    if (id === 'share') { if (app.shareRoute) app.shareRoute(); return; }
    if (id === 'save') { const sv = $('dirSave'); if (sv) sv.click(); return; }
    if (id === 'addwp') { if (app.waypoints) app.waypoints.openAdd(); return; }
  });
  // while driving, the sheet's X closes the sheet, not the trip (End Navigation ends the trip)
  const dc = $('dirClose');
  if (dc) dc.addEventListener('click', e => { if (nav() && body.classList.contains('ds-navopen')) { e.stopImmediatePropagation(); e.preventDefault(); hide(); } }, true);
  // Build 131 (MJ's v8 mock-up): no Route button in the header any more. The whole route still opens in one tap on the
  // slim bar or its handle (dir-sheet.js), and while driving from the arrival panel's Route button (nav.js).
  new MutationObserver(() => { if (bar.hidden) { body.classList.remove('ds-navopen'); open.clear(); if (tab !== 'info') setTab('info'); [R.desc, R.wiki, R.wx, R.rr, R.grade, R.turns].forEach(d => { if (d) d.open = false; }); } }).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
  let navWas = false;
  new MutationObserver(() => { const n = body.classList.contains('navigating'); if (n !== navWas) { navWas = n; if (!n) body.classList.remove('ds-navopen'); paintTabs(); paintHead(); } }).observe(body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', () => { if (body.classList.contains('ds-navopen')) placeNav(); });
  paintTabs(); paintHead();

  const css = document.createElement('style');
  css.textContent = `
  /* the one sheet: Info, Climb Details and Terrain Details tabs live in the directions panel */
  #dirbar #dsTabs { display:flex; align-items:center; gap:8px; padding:6px 0 4px; position:sticky; top:22px; z-index:1; background:var(--bg); }
  #dirbar .rs-tabs { flex:1; display:flex; justify-content:center; gap:14px; }
  #dirbar .rs-tab { border:0; background:none; color:var(--muted, #5f6368); padding:6px 6px 4px; border-bottom:3px solid transparent; }
  #dirbar .rs-tab[aria-selected="true"] { color:#1a73e8; border-bottom-color:#1a73e8; }
  #dirbar .rs-round { width:44px; height:44px; border-radius:22px; border:2px solid var(--ink, #202124); background:var(--bg, #fff); color:inherit; display:grid; place-items:center; font-size:18px; flex:none; }
  #dirbar .rs-round[aria-pressed="true"] { background:#1a73e8; border-color:#1a73e8; color:#fff; }
  body.ds-half:not(.ds-navopen) #dirbar #dsTabs { display:none; }   /* half open is the quick look: route choices first */
  #dirbar #dsPane:empty { display:none; } #dirbar #dsPane { padding:4px 0 10px; }
  body.ds-tabx #dirbar.ds > :not(.ds-grab):not(.dh):not(#dsTabs):not(#dsPane) { display:none !important; }
  #dirbar .rs-cards { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; margin:4px 0 10px; }
  #dirbar .rs-card { border:1px solid var(--line, #dadce0); outline:2px solid #1a73e8; outline-offset:-2px; border-radius:16px; padding:8px 6px; text-align:center; display:flex; flex-direction:column; gap:2px; }
  #dirbar .rs-cards.rs-c1 { grid-template-columns:1fr; margin-top:-2px; } #dirbar .rs-toll b { font-size:17px; }
  #dirbar .rs-card small { color:var(--muted, #5f6368); font-size:12.5px; } #dirbar .rs-card b { font-size:19px; } #dirbar .rs-card span { font-size:14px; font-weight:600; }
  #dirbar .rs-warn, #dirbar .ds-delay { color:#d93025; font-weight:700; } body.dark #dirbar .rs-warn, body.dark #dirbar .ds-delay { color:#f28b82; }
  #dirbar .rs-stop, #dirbar .rs-wps li { display:flex; align-items:center; gap:10px; min-height:48px; padding:0 12px; margin:0 0 8px; border:1px solid var(--line, #dadce0); outline:2px solid #1a73e8; outline-offset:-2px; border-radius:24px; font-size:16px; font-weight:600; }
  #dirbar .rs-wps { margin:0; padding:0; list-style:none; } #dirbar .rs-wps[hidden] { display:none; }
  #dirbar #dsHead:empty { display:none; }
  #dirbar #dsRows { margin-top:8px; }
  #dirbar .ds-row { width:100%; margin:0 0 8px; border:0; outline:2px solid #1a73e8; outline-offset:-2px; border-radius:24px; background:var(--chip, rgba(127,127,127,.12)); color:inherit; font:inherit; text-align:left; padding:0 14px; }
  #dirbar .ds-row[hidden] { display:none !important; }
  #dirbar .ds-row > summary, #dirbar button.ds-row { display:flex; align-items:center; gap:12px; min-height:56px; padding:6px 0; list-style:none; cursor:pointer; font-weight:400; }
  #dirbar .ds-row > summary::-webkit-details-marker { display:none; }
  #dirbar .ds-row .rs-rt { flex:1; min-width:0; } #dirbar .ds-row .rs-rt b { font-size:16px; } #dirbar .ds-row .rs-rt small { display:block; color:var(--muted, #5f6368); font-size:13px; margin-top:2px; }
  #dirbar .ds-row .rs-rt small:empty { display:none; }
  #dirbar .ds-row .rs-ch { font-size:24px; color:var(--muted, #5f6368); transition:transform .2s; } #dirbar details.ds-row[open] > summary .rs-ch { transform:rotate(90deg); }
  #dirbar details.ds-row[open] { padding-bottom:10px; }
  #dirbar .ds-row.ds-warn .rs-rt small { color:#d93025; font-weight:700; }
  /* the Turn-by-Turn list is a row too: its own summary gets the icon and the arrow */
  #dirbar #stepsBox.ds-row > summary { font-size:16px; font-weight:700; }
  #dirbar #stepsBox.ds-row > summary::before { content:''; width:22px; height:22px; flex:none; background:currentColor; -webkit-mask:var(--ic) center/contain no-repeat; mask:var(--ic) center/contain no-repeat;
    --ic:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 21v-8a4 4 0 0 1 4-4h8m-5-5 5 5-5 5'/%3E%3C/svg%3E"); }
  #dirbar #stepsBox.ds-row > summary::after { content:'\\203a'; margin-left:auto; font-size:24px; font-weight:400; color:var(--muted, #5f6368); transition:transform .2s; }
  #dirbar #stepsBox.ds-row[open] > summary::after { transform:rotate(90deg); }
  #dirbar #stepsBox.ds-row #steps { margin:0 0 4px; }
  #dirbar .ds-row #wxBtn { display:none; } #dirbar .ds-row #wxBox, #dirbar .ds-row #rchkBox, #dirbar .ds-row #gradeBox { margin:0; border:0; padding:0; background:none; }
  #dirbar .ds-row #gradeBox .gh { display:none; }
  #dirbar .ds-row .rs-b { padding:0 2px; font-size:14px; }
  #dirbar .ds-wl { margin:4px 0; padding-left:20px; } #dirbar .ds-wl li { margin:6px 0; } #dirbar .ds-wl small { display:block; color:var(--muted, #5f6368); font-size:12.5px; }
  #dirbar .rs-share { display:grid; grid-template-columns:1fr 1fr; grid-auto-rows:1fr; gap:8px; margin:8px 0 4px; }
  #dirbar .rs-share button { display:flex; align-items:center; justify-content:center; gap:6px; min-height:48px; padding:4px 8px; text-align:center; line-height:1.2; border:0; outline:2px solid #1a73e8; outline-offset:-2px; border-radius:24px; background:var(--chip, rgba(127,127,127,.12)); color:inherit; font:inherit; font-weight:600; }
  #dirbar #dsFoot { display:flex; gap:10px; padding:8px 0 4px; position:sticky; bottom:calc(-10px - env(safe-area-inset-bottom)); background:var(--bg); z-index:1; }
  body.ds-tabx #dirbar #dsFoot { display:none; }
  body:not(.ds-full) #dirbar #dsFoot { position:static; padding-top:6px; }   /* slim or half open: the big Start still shows */
  body:not(.ds-full) #dirbar #dsShareRow { display:none; }
  #dirbar #dsFoot #navStart { flex:1; min-height:56px; padding:0; border:0; border-radius:28px; background:#0b6e3d; color:#fff; font-size:19px; font-weight:700; display:block; }
  #dirbar #dsFoot #navStart::before { display:none; } #dirbar #dsFoot #navStart[hidden] { display:none; } body.navigating #dirbar #dsFoot #navStart { display:none; }   /* fix round 2: no Start while you're already driving */
  #dirbar .dh { justify-content:flex-end; }
  #dirbar .dh #dirTo { position:absolute !important; width:1px !important; height:1px !important; overflow:hidden !important; clip:rect(0 0 0 0); white-space:nowrap; }   /* the destination shows in the stop list below */
  #dirbar .dh #dsShare, #dirbar .da #dirSave { display:none !important; }   /* duplicates of the buttons by Start */
  #dirbar .rs-plus { width:56px; height:56px; border-radius:28px; border:0; background:#1a73e8; color:#fff; font-size:30px; line-height:1; flex:none; }
  #dirbar .rs-go { flex:1; min-height:56px; border:0; border-radius:28px; background:#0b6e3d; color:#fff; font-size:19px; font-weight:700; } #dirbar .rs-go[hidden] { display:none; }
  /* the stops sit in the cards area now, so the separate waypoint box hides while the whole route is open */
  body.ds-full #dirbar #wpBox { display:none; }
  #dirbar .rs-h3 { margin:4px 0 8px; font-size:16px; }
  #dirbar .rs-c4 { grid-template-columns:repeat(4, 1fr); } #dirbar .rs-c4 .rs-card b { font-size:16px; }
  #dirbar .rs-gbox { border:1px solid var(--line, #dadce0); outline:2px solid #1a73e8; outline-offset:-2px; border-radius:16px; padding:8px; margin-bottom:10px; }
  #dirbar .rs-ct { width:100%; border-collapse:collapse; font-size:13px; margin-bottom:6px; } #dirbar .rs-ct th { text-align:left; font-weight:500; color:var(--muted, #5f6368); padding:6px 4px; border-bottom:1px solid var(--line, #eee); }
  #dirbar .rs-ct td { padding:6px 4px; border-bottom:1px solid var(--line, #f1f3f4); vertical-align:top; } #dirbar .rs-ct small { color:var(--muted, #5f6368); }
  #dirbar .rs-ci { color:#5f6368; } #dirbar .rs-na { text-align:center; color:var(--muted, #5f6368); padding:14px 4px !important; }
  #dirbar .rs-stack { display:flex; gap:2px; height:34px; border-radius:10px; overflow:hidden; margin:2px 0 6px; }
  #dirbar .rs-seg { border:0; padding:0; min-width:4px; } #dirbar .rs-seg[aria-pressed="true"] { box-shadow:inset 0 0 0 3px rgba(255,255,255,.85), inset 0 0 0 5px #1a73e8; }
  #dirbar .rs-sel { display:flex; align-items:center; gap:8px; margin:2px 0 4px; font-size:14px; } #dirbar .rs-sel i { width:12px; height:12px; border-radius:6px; flex:none; }
  #dirbar .rs-graph { width:100%; height:auto; display:block; color:var(--ink, #202124); }
  #dirbar .rs-kv > div { display:flex; justify-content:space-between; gap:10px; padding:8px 2px; border-top:1px solid var(--line, #eee); font-size:14px; } #dirbar .rs-kv b { text-align:right; }
  #dirbar .rs-kv .rs-bad b { color:#b3261e; }
  #dirbar .rs-p { margin:4px 0; line-height:1.35; } #dirbar .rs-m { color:var(--muted, #5f6368); } #dirbar .rs-note { color:var(--muted, #5f6368); font-size:12px; margin:8px 0 2px; }
  #dirbar #dsPane .rs-d { border:1px solid var(--line, #dadce0); outline:2px solid #1a73e8; outline-offset:-2px; border-radius:14px; margin:0 0 8px; padding:0 12px; }
  #dirbar #dsPane .rs-d summary { display:flex; justify-content:space-between; gap:8px; min-height:44px; align-items:center; font-weight:600; cursor:pointer; list-style:none; }
  #dirbar #dsPane .rs-d summary::-webkit-details-marker { display:none; } #dirbar #dsPane .rs-d summary b { font-weight:500; color:var(--muted, #5f6368); font-size:14px; }
  #dirbar #dsPane .rs-d[open] { padding-bottom:8px; }
  @media (max-width: 430px) { #dirbar .dh .ds-save, #dirbar .dh .ds-go { padding:4px 9px; } #dirbar .dh { gap:6px; } }
  body.dark #dirbar .rs-round { border-color:#e8eaed; background:#202124; }
  /* while driving: the same sheet opens above the arrival panel, with the trip itself locked (no route choices or modes) */
  body.navigating.ds-navopen #dirbar.ds { display:block !important; visibility:visible !important; bottom:var(--nb-h, 150px); left:8px; right:8px; border-radius:16px; max-height:calc(100% - var(--nb-h, 150px) - var(--nt-h, 100px)); padding-bottom:10px; z-index:1004; }
  body.navigating #dirbar .mode, body.navigating #dirbar .from, body.navigating #dirbar .avoid, body.navigating #dirbar #routes, body.navigating #dirbar #dsRoutes, body.navigating #dirbar #dsSum,
  body.navigating #dirbar #dsApp, body.navigating #dirbar #arrive, body.navigating #dirbar #truckNote, body.navigating #dirbar #dirMsg, body.navigating #dirbar .dh > button:not(#dirClose), body.navigating #dirbar #wpBox { display:none !important; }
  body.navigating.ds-navopen #dirbar #dsFoot { display:flex; } body.navigating #dirbar #dsFoot .rs-go { display:none; }
  body.navigating:not(.ds-navopen) #dirbar #dsFoot { display:none; }`;
  document.head.appendChild(css);
  app.routeMenu = { show, hide, toggle: toggleMenu, openTurns, describe, gpx, profile, waysOf, setTab, get open() { return isOpen(); } };
})();
