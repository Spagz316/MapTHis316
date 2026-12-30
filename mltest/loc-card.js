// MapTHis316 add-on: All Formats card and Location Card (Build 145, Build F-1 batch 2). On every map.
// Every coordinates row (a tapped spot, a pin's card, My Location and the other cards that show coordinates) gets two small
// buttons under the numbers:
// - All Formats: the spot in every coordinate format the map knows (the same converters as Live Coordinates, coords.js and
//   grid.js; nothing new worked out here), A to Z, each with its own Copy button. Works with no signal.
// - Location Card: street address (the map's own address lookup), nearest cross street (one small OpenStreetMap ask for the
//   nearest place where two named roads meet), nearest mile marker (the mile marker files kept with the map, as the SOS card
//   finds it) and the GPS coordinates in your Live Coordinates format. Copy All copies every line; Share sends them with a
//   link and stays behind Ghost Mode and Home Zones exactly like Share My Location does. Coordinates and the mile marker work
//   with no signal; the address and cross street need signal, and aren't looked up while Ghost Mode is on.
// Battery: nothing runs until a card is opened; each card asks once.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const U = () => window.MT_UNITS;
  const NAMES = { dec: 'Decimal Degrees', dms: 'Degrees Minutes Seconds', ddm: 'Degrees Decimal Minutes', utm: 'UTM', mgrs: 'MGRS', usng: 'USNG', maid: 'Maidenhead Locator', geohash: 'Geohash', plus: 'Plus Code' };
  const lc = () => app.liveCoords || null;
  const names = () => (lc() && lc().names) || NAMES;
  const myFmt = () => { const c = lc(); return (c && c.state && c.state.fmt) || 'dec'; };
  const dec = ll => `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`;
  const isDialogOpen = el => !!(el && el.isConnected && document.getElementById('dlg') && document.getElementById('dlg').open);
  // one format as it's shown (two lines for latitude and longitude) and as it's copied (one line)
  function show(ll, f) {
    const c = lc();
    let parts = null; try { parts = c && c.fmt ? c.fmt(ll, f) : null; } catch { }
    if (!parts) parts = [ll.lat.toFixed(6), ll.lng.toFixed(6)];
    return parts.filter(Boolean);
  }
  function line(ll, f) {
    const c = lc();
    try { if (c && c.copyLine) return c.copyLine(ll, f); } catch { }
    return f === 'dec' ? dec(ll) : show(ll, f).join(' ');
  }
  // every format, A to Z by name
  const list = () => Object.keys(names()).sort((a, b) => names()[a].localeCompare(names()[b]));
  async function copy(text, msg) {
    if (typeof app.copyText === 'function') return app.copyText(text, msg);
    try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast(text, 5000); }
  }

  // ---------- All Formats ----------
  async function allFormats(ll) {
    ll = L.latLng(ll);
    if (typeof app.openDialog !== 'function') return;
    const mine = myFmt();
    const rows = list().map(f => {
      const v = show(ll, f);
      return `<div class="lc-row"><button type="button" class="lc-copy" data-f="${f}" aria-label="Copy ${esc(names()[f])}">Copy</button>
        <div class="lc-t"><small>${esc(names()[f])}${f === mine ? ' <span class="lc-mine">Your Format</span>' : ''}</small>${v.map(x => `<b>${esc(x)}</b>`).join('')}</div></div>`;
    }).join('');
    await app.openDialog(`<h2>All Formats</h2><p class="lc-note">This spot in every coordinate format the map knows. Tap Copy beside one to copy it. Works with no signal.</p>
      <div class="lc-list" id="lcFmts">${rows}</div><div class="row lc-acts"><button value="close" class="go">Close</button></div>`, () => {
      const box = document.getElementById('lcFmts');
      box.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; const f = b.dataset.f; copy(line(ll, f), `${names()[f]} copied`); };
    });
  }

  // ---------- Location Card ----------
  const ghost = () => { const pv = app.privacy; return !!(pv && typeof pv.ghost === 'function' && pv.ghost()); };
  const offline = () => navigator.onLine === false;
  async function address(ll) {
    if (ghost()) return 'Not looked up while Ghost Mode is on';
    if (offline() || typeof app.lookupAddr !== 'function') return 'Needs signal';
    const r = await app.lookupAddr(ll).catch(() => null);
    if (!r) return 'Needs signal';
    if (r.addr) return r.addr;
    const near = [r.town, r.state].filter(Boolean).join(', ');
    return near ? `No street address here (near ${near})` : 'No street address here';
  }
  const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
  // metres from a point to a segment (flat-earth, fine for a few hundred metres)
  function segDist(p, a, b) {
    const k = Math.cos(p.lat * Math.PI / 180), ax = (a.lon - p.lng) * k, ay = a.lat - p.lat, bx = (b.lon - p.lng) * k, by = b.lat - p.lat;
    const dx = bx - ax, dy = by - ay, t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) * 111320;
  }
  // the nearest place where two differently named roads meet, preferring the road you're on
  function crossFrom(ways, ll) {
    const at = new Map(); let onRoad = null, onD = Infinity;
    for (const w of ways) {
      const t = w.tags || {}, label = String(t.name || t.ref || '').split(';')[0].trim(), g = w.geometry || [], ns = w.nodes || [];
      if (!label || g.length < 2) continue;
      for (let i = 1; i < g.length; i++) { const d = segDist(ll, g[i - 1], g[i]); if (d < onD) { onD = d; onRoad = label; } }
      ns.forEach((id, i) => { if (!g[i]) return; let n = at.get(id); if (!n) at.set(id, n = { lat: g[i].lat, lng: g[i].lon, roads: new Set() }); n.roads.add(label); });
    }
    let best = null;
    for (const n of at.values()) {
      if (n.roads.size < 2) continue;
      const d = L.latLng(n.lat, n.lng).distanceTo(ll), score = d - (onRoad && n.roads.has(onRoad) ? 1000 : 0);
      if (!best || score < best.score) best = { n, d, score };
    }
    if (!best) return null;
    const rs = [...best.n.roads].sort((a, b) => (b === onRoad) - (a === onRoad) || a.localeCompare(b)).slice(0, 2);
    return { text: rs.join(' & '), m: best.d };
  }
  async function crossStreet(ll) {
    if (ghost()) return 'Not looked up while Ghost Mode is on';
    if (offline() || typeof app.overpassJSON !== 'function') return 'Needs signal';
    const q = `[out:json][timeout:20];way(around:300,${ll.lat.toFixed(6)},${ll.lng.toFixed(6)})[highway~"^(${ROADS})$"][~"^(name|ref)$"~"."];out body geom;`;
    let j = null; try { j = await app.overpassJSON(q); } catch { return 'Needs signal'; }
    const c = crossFrom((j && j.elements || []).filter(e => e.type === 'way'), ll);
    if (!c) return 'No cross street found';
    const u = U();
    return c.m > 15 && u && u.dist ? `${c.text} (about ${u.dist(c.m)} away)` : c.text;
  }
  async function mileMarker(ll) {
    const mm = app.mileMarkers;
    if (!mm || typeof mm.nearest !== 'function') return 'Mile marker not known';
    try {
      const r = await mm.nearest(ll.lat, ll.lng);
      if (!r) return 'No mile marker within about a mile';
      return `${r.label != null && r.label !== '' ? r.label : r.interstate ? 'I-' + r.road : 'Mile Marker'} Mile ${r.mile}${r.state ? ', ' + r.state : ''}${r.far ? ` (about ${r.far} away)` : ''}`;
    } catch { return 'Mile marker not known (its file isn\u2019t on this phone yet)'; }
  }
  // the same link Share My Location makes: it opens the map on this spot
  const LIVE_URL = 'https://spagz316.github.io/MapTHis316/';
  function linkFor(ll) {
    const base = /^https?:$/.test(location.protocol) && !app.inClaude && location.hostname !== 'localhost' ? location.origin + location.pathname : LIVE_URL;
    return base + '#' + new URLSearchParams({ p: `${ll.lat.toFixed(5)},${ll.lng.toFixed(5)}`, z: String(Math.max(15, Math.round(app.map.getZoom()))) }).toString();
  }
  const LABELS = { addr: 'Street Address', cross: 'Nearest Cross Street', mm: 'Nearest Mile Marker', gps: 'GPS Coordinates' };
  async function locationCard(ll, title) {
    ll = L.latLng(ll);
    if (typeof app.openDialog !== 'function') return;
    const f = myFmt(), fmtName = names()[f] || 'Decimal Degrees';
    const vals = { addr: 'Finding the address\u2026', cross: 'Looking for a cross street\u2026', mm: 'Looking it up\u2026', gps: line(ll, f) };
    const row = k => `<div class="lc-row lc-f"><div class="lc-t"><small>${esc(LABELS[k])}${k === 'gps' ? ` <span class="lc-mine">${esc(fmtName)}</span>` : ''}</small><b data-k="${k}">${esc(vals[k])}</b>${k === 'gps' && f !== 'dec' ? `<span class="lc-sub">${esc(dec(ll))}</span>` : ''}</div></div>`;
    let box = null;
    const set = (k, v) => { vals[k] = v; const el = box && box.querySelector(`[data-k="${k}"]`); if (el) el.textContent = v; };
    const text = () => [title ? title : '', `${LABELS.addr}: ${vals.addr}`, `${LABELS.cross}: ${vals.cross}`, `${LABELS.mm}: ${vals.mm}`, `${LABELS.gps} (${fmtName}): ${vals.gps}`, f !== 'dec' ? `Decimal Degrees: ${dec(ll)}` : ''].filter(Boolean).join('\n');
    const opened = app.openDialog(`<h2>Location Card</h2>${title ? `<p class="lc-for">${esc(title)}</p>` : ''}
      <div class="lc-list" id="lcCard">${['addr', 'cross', 'mm', 'gps'].map(row).join('')}</div>
      <p class="lc-note">Coordinates and the mile marker work with no signal. The address and cross street need signal.</p>
      <div class="row lc-acts"><button type="button" id="lcCopyAll" class="go">Copy All</button><button type="button" id="lcShare">Share</button><button value="close">Close</button></div>
      <p class="lc-note lc-sh">Share sends these lines and a map link. It doesn\u2019t share while Ghost Mode is on or inside a Home Zone.</p>`, () => {
      box = document.getElementById('lcCard');
      document.getElementById('lcCopyAll').onclick = () => copy(text(), 'Location Card copied');
      document.getElementById('lcShare').onclick = () => share(ll, text());
    });
    const live = () => isDialogOpen(box);
    address(ll).then(v => { if (live()) set('addr', v); });
    crossStreet(ll).then(v => { if (live()) set('cross', v); });
    mileMarker(ll).then(v => { if (live()) set('mm', v); });
    return opened;
  }
  async function share(ll, text) {
    const pv = app.privacy;   // Ghost Mode and Home Zones, the same check Share My Location makes (privacy.js)
    if (pv && typeof pv.ghost === 'function' && pv.ghost() && pv.blocked(null)) return false;
    if (pv && typeof pv.blocked === 'function' && pv.blocked(ll)) return false;
    const url = linkFor(ll);
    if (navigator.share) {
      try { await navigator.share({ title: 'Location Card', text, url }); return true; }
      catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    await copy(text + '\n' + url, 'Location Card and link copied. Paste them in a message to share.');
    return true;
  }

  // ---------- the two buttons on every coordinates row (index.html coordRow) ----------
  window.MT_COORD_MORE = (row, ll) => {
    const span = row && row.querySelector('span'); if (!span || !ll) return;
    const more = document.createElement('div'); more.className = 'coord-more';
    more.innerHTML = '<button type="button" data-x="fmt">All Formats</button><button type="button" data-x="loc">Location Card</button>';
    more.addEventListener('click', e => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      e.stopPropagation();
      const pop = row.closest('.pop'), t = pop && pop.querySelector(':scope > b');
      if (b.dataset.x === 'fmt') allFormats(ll); else locationCard(ll, t ? t.textContent.trim() : '');
    });
    span.appendChild(more);
  };

  const css = document.createElement('style');
  css.textContent = `
  .coord .coord-more { display:flex; flex-wrap:wrap; gap:6px; margin:5px 0 1px; }
  .coord .coord-more button { padding:3px 10px; min-height:28px; border-radius:14px; border:1.5px solid #1a73e8; background:#fff; color:#0b57d0; font-size:12.5px; font-weight:600; }
  .coord .coord-more button::before { display:none; }
  body.dark .coord .coord-more button { background:#303134; color:#8ab4f8; border-color:#8ab4f8; }
  dialog .lc-list { display:flex; flex-direction:column; gap:2px; margin:0 0 10px; max-height:52vh; overflow:auto; }
  dialog .lc-row { display:flex; align-items:center; gap:10px; padding:7px 0; border-top:1px solid var(--line, #dadce0); }
  dialog .lc-row:first-child { border-top:0; }
  dialog .lc-t { flex:1; min-width:0; display:flex; flex-direction:column; }
  dialog .lc-t small { font-size:12px; font-weight:600; color:var(--muted, #5f6368); }
  dialog .lc-t b { font:600 14.5px/1.35 ui-monospace, "SF Mono", Menlo, Consolas, monospace; color:var(--ink, #202124); overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
  dialog .lc-f .lc-t b { font-family:inherit; }
  dialog .lc-sub { font-size:12px; color:var(--muted, #5f6368); font-variant-numeric:tabular-nums; }
  dialog .lc-mine { display:inline-block; margin-left:4px; padding:0 6px; border-radius:8px; background:#e8f0fe; color:#0b57d0; font-size:11px; }
  dialog .lc-copy { flex:none; min-width:62px; min-height:34px; padding:0 10px; border-radius:17px; border:1.5px solid #1a73e8; background:#fff; color:#0b57d0; font-weight:600; font-size:13px; }
  dialog .lc-note { font-size:12.5px; margin:0 0 8px; }
  dialog .lc-for { font-weight:600; color:var(--ink, #202124); margin:-6px 0 6px; }
  dialog .row.lc-acts { justify-content:flex-start; flex-wrap:wrap; }
  dialog .lc-sh { margin:8px 0 0; }
  body.dark dialog .lc-copy { background:#303134; color:#8ab4f8; border-color:#8ab4f8; }
  body.dark dialog .lc-mine { background:#1f3a5f; color:#8ab4f8; }`;
  document.head.appendChild(css);

  app.locCard = { allFormats, locationCard, share, crossFrom, line, show, list };
})();
