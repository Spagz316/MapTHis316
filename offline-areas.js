// MapTHis316 add-on: Download an Area (Build 145, Build F-1 batch 2), inside Offline Maps, on every map.
// - Only maps whose owners allow downloading are saved: the U.S. government's public-domain map tiles (U.S. Geological
//   Survey Topo and Imagery from The National Map, and the Bureau of Land Management's Federal Lands shading as an extra).
//   The street map (OpenStreetMap) and OpenTopoMap are never downloaded in bulk: their rules don't allow it. Offline Maps'
//   own "keep the maps I look at" stays as it was.
// - Pick an area (This Screen, or drag a box on the map), pick how much detail (up to zoom 13, 15 or 16; 15 to start),
//   see the tile count and an estimated size first. One area is capped at about 15,000 tiles. Each area gets a name (the
//   nearest place from the address lookup, or Area 1, Area 2...). Downloads run 4 at a time, try a failed tile once more,
//   and pick up where they left off (Update, or after Cancel or a closed page).
// - Tiles go in their own storage (Cache Storage 'mapthis316-areas'); sw.js answers those two map hosts from it first, so
//   the Topographic Map and Federal Lands layers show with no signal too. Show on a saved area puts its topo on the map
//   (read straight from the phone), and when the phone loses signal inside a saved area a small pill offers to show it.
// - Offline Directions (on to start): the area's roads and paths are saved too (offline-route.js), up to about 30 km by 30 km.
// - Saved Areas: name, date, size, Show, Update and Delete (red); Delete All Areas (red) asks first. Storage used and the
//   space the browser says is left are shown.
// - Downloads happen only when you pick them. Nothing here watches where you are or asks you to download anything.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const $ = id => document.getElementById(id);
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
  const AREAS = 'mapthis316-areas', KEY = 'myMapOffAreas', CAP = 15000, ZMIN = 6, LANES = 4;
  // A to Z by label; kb: rough size of one tile, for the estimate
  const SRC = {
    fed: { label: 'Federal Lands', note: 'Shading for public land, from the Bureau of Land Management. Shows over the topo.', kb: 6,
      url: 'https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_Cached_without_PriUnk/MapServer/tile/{z}/{y}/{x}' },
    img: { label: 'Satellite Imagery', note: 'U.S. Geological Survey aerial photos. Bigger files.', kb: 30,
      url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}' },
    topo: { label: 'Topo Map', note: 'U.S. Geological Survey topo: contour lines, trails, streams and names.', kb: 22,
      url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}' }
  };
  const SRC_KEYS = Object.keys(SRC);
  const DETAIL = [[13, 'Less (Zoom 13)'], [15, 'More (Zoom 15)'], [16, 'Most (Zoom 16)']];
  const hasCache = (() => { try { return 'caches' in window && !app.inClaude; } catch { return false; } })();
  const metric = () => !!(window.MT_UNITS && window.MT_UNITS.metric && window.MT_UNITS.metric());

  // ---------- saved areas (the list only; the tiles are in Cache Storage and the roads in IndexedDB) ----------
  const read = () => { try { const a = JSON.parse(store.get(KEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.id && Array.isArray(x.bbox)) : []; } catch { return []; } };
  const write = list => store.set(KEY, JSON.stringify(list));
  const upsert = a => { const l = read(), i = l.findIndex(x => x.id === a.id); if (i < 0) l.push(a); else l[i] = a; write(l); };

  // ---------- tile maths ----------
  const tx = (lng, z) => Math.max(0, Math.min(2 ** z - 1, Math.floor((lng + 180) / 360 * 2 ** z)));
  const ty = (lat, z) => { const r = Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180; return Math.max(0, Math.min(2 ** z - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z))); };
  const range = (b, z) => ({ x0: tx(b[1], z), x1: tx(b[3], z), y0: ty(b[2], z), y1: ty(b[0], z) });
  function count(b, zMax) { let n = 0; for (let z = ZMIN; z <= zMax; z++) { const r = range(b, z); n += (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1); } return n; }
  const pick = src => SRC_KEYS.filter(k => src && src[k]);
  function estimate(b, zMax, src) {
    const per = count(b, zMax), keys = pick(src);
    return { tiles: per * keys.length, mb: per * keys.reduce((a, k) => a + SRC[k].kb, 0) / 1024 };
  }
  const urlOf = (k, z, x, y) => SRC[k].url.replace('{z}', z).replace('{y}', y).replace('{x}', x);
  function* tiles(a) { for (const k of pick(a.src)) for (let z = ZMIN; z <= a.z; z++) { const r = range(a.bbox, z); for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) yield { k, z, x, y, url: urlOf(k, z, x, y) }; } }
  const covers = (a, t) => a.src && a.src[t.k] && t.z >= ZMIN && t.z <= a.z && (r => t.x >= r.x0 && t.x <= r.x1 && t.y >= r.y0 && t.y <= r.y1)(range(a.bbox, t.z));
  const boxOf = b => [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(v => Math.round(v * 1e5) / 1e5);
  const llb = bb => L.latLngBounds([bb[0], bb[1]], [bb[2], bb[3]]);
  const mbText = mb => mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.max(0.1, mb).toFixed(mb < 10 ? 1 : 0)} MB`;
  const sizeText = b => { const k = app.offRoute ? app.offRoute.kmOf(b) : { h: 0, w: 0 }; return metric() ? `${k.w.toFixed(1)} km by ${k.h.toFixed(1)} km` : `${(k.w / 1.609).toFixed(1)} mi by ${(k.h / 1.609).toFixed(1)} mi`; };
  const dateText = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  // ---------- the area card ----------
  const st = { mode: 'screen', box: null, z: 15, src: { topo: true, img: false, fed: false }, dir: true, busy: false, cancel: false, drawing: false, nameTouched: false, show: null, showLayer: null };
  const card = document.createElement('div');
  card.id = 'oaCard'; card.className = 'mt-trim'; card.hidden = true; card.setAttribute('aria-label', 'Download an Area');
  card.innerHTML = `<div class="dh"><b>Download an Area</b><button type="button" class="x" id="oaClose" aria-label="Close Download an Area">&times;</button></div>
    <div class="oa-setup">
    <p class="oa-l">Area</p><div class="chips" id="oaMode" role="radiogroup" aria-label="Area"><button type="button" role="radio" data-m="screen">This Screen</button><button type="button" role="radio" data-m="box">Draw a Box</button></div>
    <small class="mh" id="oaModeNote">This Screen saves what the map shows now. Draw a Box lets you drag a box on the map.</small>
    <p class="oa-l">Map Detail</p><div class="chips" id="oaZ" role="radiogroup" aria-label="Map Detail">${DETAIL.map(([z, t]) => `<button type="button" role="radio" data-z="${z}">${t}</button>`).join('')}</div>
    <small class="mh">More detail shows small trails and names up close, but takes more space.</small>
    <p class="oa-l">Maps to Save</p>
    ${SRC_KEYS.map(k => `<label class="oa-ck"><input type="checkbox" data-s="${k}"> ${SRC[k].label}</label><small class="mh">${SRC[k].note}</small>`).join('')}
    <label class="oa-ck"><input type="checkbox" id="oaDir"> Offline Directions</label>
    <small class="mh" id="oaDirNote">Also saves OpenStreetMap roads and paths, so directions work here with no signal. Areas up to about 30 km by 30 km (19 mi by 19 mi).</small>
    <label class="oa-l" for="oaName">Name</label><input type="text" id="oaName" maxlength="60" autocomplete="off" placeholder="Area Name">
    </div>
    <p class="oa-est" id="oaEst" aria-live="polite"></p>
    <div class="oa-prog" id="oaProg" hidden><div class="oa-bar"><span id="oaBar"></span></div><p id="oaProgT" aria-live="polite"></p></div>
    <div class="oa-acts"><button type="button" id="oaGo" class="go">Download</button><button type="button" id="oaCancel">Cancel</button></div>
    <small class="mh oa-osm">The street map itself isn\u2019t downloaded: OpenStreetMap\u2019s rules don\u2019t allow downloading areas. These maps are U.S. government maps, free to keep.</small>`;
  (document.querySelector('.map-wrap') || $('map')?.parentNode || document.body).appendChild(card);
  L.DomEvent.disableClickPropagation(card); L.DomEvent.disableScrollPropagation(card);
  const preview = L.rectangle([[0, 0], [0, 0]], { color: '#1a73e8', weight: 2, dashArray: '6 6', fill: true, fillOpacity: 0.06, interactive: false, pmIgnore: true });
  const msg = t => { $('oaEst').textContent = t || ''; };
  const area = () => st.mode === 'box' ? st.box : map.getBounds();

  function paint() {
    $('oaMode').querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.m === st.mode)));
    $('oaZ').querySelectorAll('[data-z]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.z === st.z)));
    card.querySelectorAll('[data-s]').forEach(i => { i.checked = !!st.src[i.dataset.s]; });
    const b = area(), bb = b ? boxOf(b) : null, fits = !!(bb && app.offRoute && app.offRoute.fits(bb));
    const dir = $('oaDir'); dir.checked = st.dir && fits; dir.disabled = !fits;
    $('oaDirNote').textContent = bb && !fits ? `This area is ${sizeText(bb)}, too big for Offline Directions (about 30 km by 30 km at most). The maps can still be saved.`
      : 'Also saves OpenStreetMap roads and paths, so directions work here with no signal. Areas up to about 30 km by 30 km (19 mi by 19 mi).';
    $('oaModeNote').textContent = st.mode === 'box' ? (st.drawing ? 'Drag on the map to draw the box.' : st.box ? 'Your box is on the map. Tap Draw a Box again to draw a new one.' : 'Drag on the map to draw the box.')
      : 'This Screen saves what the map shows now. Draw a Box lets you drag a box on the map.';
    if (b) { preview.setBounds(b); if (!map.hasLayer(preview)) preview.addTo(map); } else if (map.hasLayer(preview)) map.removeLayer(preview);
    if (st.busy) return;
    const go = $('oaGo');
    if (!b) { msg('Drag a box on the map first.'); go.disabled = true; return; }
    const e = estimate(bb, st.z, st.src);
    if (!e.tiles) { msg('Pick at least one map to save.'); go.disabled = true; return; }
    if (e.tiles > CAP) { msg(`${e.tiles.toLocaleString()} map tiles is too many for one area (about ${CAP.toLocaleString()} at most). Zoom in, draw a smaller box or pick less detail.`); go.disabled = true; return; }
    go.disabled = false;
    msg(`${sizeText(bb)}: about ${e.tiles.toLocaleString()} map tiles, about ${mbText(e.mb)}${$('oaDir').checked ? ', plus the roads' : ''}.`);
  }
  const onMove = () => { if (!card.hidden && st.mode === 'screen' && !st.busy) paint(); };
  map.on('moveend', onMove);

  // ---------- drawing a box: drag on the map ----------
  const STOP = ['mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'contextmenu'];
  let drawA = null;
  const stopEv = e => { if (!st.drawing || card.contains(e.target) || (e.target.closest && e.target.closest('.leaflet-control'))) return; e.stopPropagation(); if (e.cancelable && e.type !== 'click') e.preventDefault(); };
  const ptr = e => map.mouseEventToLatLng(e);
  function onDown(e) { if (!st.drawing || card.contains(e.target) || (e.target.closest && e.target.closest('.leaflet-control'))) return; e.stopPropagation(); e.preventDefault(); drawA = ptr(e); st.box = L.latLngBounds(drawA, drawA); try { map.getContainer().setPointerCapture(e.pointerId); } catch { } paint(); }
  function onMoveP(e) { if (!st.drawing || !drawA) return; e.stopPropagation(); e.preventDefault(); st.box = L.latLngBounds(drawA, ptr(e)); paint(); }
  function onUp(e) {
    if (!st.drawing || !drawA) return; e.stopPropagation(); e.preventDefault();
    const b = L.latLngBounds(drawA, ptr(e)); drawA = null;
    const px = map.latLngToContainerPoint(b.getNorthWest()).distanceTo(map.latLngToContainerPoint(b.getSouthEast()));
    setTimeout(stopDraw, 0);   // after this gesture's click has been swallowed too
    if (px < 20) { st.box = null; paint(); msg('That box was too small. Drag a bigger box on the map.'); return; }
    st.box = b; paint();
  }
  function startDraw() {
    if (st.drawing) return;
    st.drawing = true; st.box = null; document.body.classList.add('oa-drawing'); card.classList.add('drawing');   // the card shrinks to one line so the map is free to draw on
    const el = map.getContainer(); el.style.touchAction = 'none';
    map.dragging.disable(); if (map.touchZoom) map.touchZoom.disable(); if (map.doubleClickZoom) map.doubleClickZoom.disable(); if (map.boxZoom) map.boxZoom.disable();
    el.addEventListener('pointerdown', onDown, true); el.addEventListener('pointermove', onMoveP, true); el.addEventListener('pointerup', onUp, true); el.addEventListener('pointercancel', onUp, true);
    STOP.forEach(t => el.addEventListener(t, stopEv, true));
    paint();
  }
  function stopDraw() {
    if (!st.drawing) return;
    st.drawing = false; drawA = null; document.body.classList.remove('oa-drawing'); card.classList.remove('drawing');
    const el = map.getContainer(); el.style.touchAction = '';
    map.dragging.enable(); if (map.touchZoom) map.touchZoom.enable(); if (map.doubleClickZoom) map.doubleClickZoom.enable(); if (map.boxZoom) map.boxZoom.enable();
    el.removeEventListener('pointerdown', onDown, true); el.removeEventListener('pointermove', onMoveP, true); el.removeEventListener('pointerup', onUp, true); el.removeEventListener('pointercancel', onUp, true);
    STOP.forEach(t => el.removeEventListener(t, stopEv, true));
    if (!card.hidden) paint();
  }

  // ---------- open and close ----------
  async function defaultName(b) {
    const n = read().length + 1, fallback = `Area ${n}`;
    const pv = app.privacy;
    if ((pv && pv.ghost && pv.ghost()) || navigator.onLine === false || typeof app.lookupAddr !== 'function') return fallback;   // Ghost Mode: the spot isn't sent for a name
    const r = await app.lookupAddr(b.getCenter()).catch(() => null);
    return (r && (r.town || r.name)) ? String(r.town || r.name).slice(0, 60) : fallback;
  }
  function open(opts) {
    opts = opts || {};
    if (!hasCache) { toast(app.inClaude ? 'Offline maps work at your GitHub Pages address.' : 'This browser can\u2019t keep maps offline.', 4000); return; }
    if (typeof window.closePopups === 'function') { try { window.closePopups(); } catch { } }
    map.closePopup();
    card.hidden = false; card.classList.toggle('busy', st.busy);
    if (!st.busy && !opts.keep) { st.nameTouched = false; $('oaName').value = ''; const b = area(); if (b) defaultName(b).then(n => { if (!st.nameTouched && !st.busy) $('oaName').value = n; }); }
    paint();
  }
  function close() {
    if (st.busy) { toast('The download keeps going. Cancel stops it.', 2600); return; }
    stopDraw(); card.hidden = true; if (map.hasLayer(preview)) map.removeLayer(preview);
  }
  $('oaClose').onclick = e => { e.stopPropagation(); close(); };
  $('oaCancel').onclick = e => { e.stopPropagation(); if (st.busy) { st.cancel = true; $('oaProgT').textContent = 'Stopping\u2026'; } else close(); };
  $('oaMode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b || st.busy) return; st.mode = b.dataset.m; if (st.mode === 'box') { stopDraw(); startDraw(); } else stopDraw(); paint(); };
  $('oaZ').onclick = e => { const b = e.target.closest('[data-z]'); if (!b || st.busy) return; st.z = +b.dataset.z; paint(); };
  card.addEventListener('change', e => { const s = e.target.dataset && e.target.dataset.s; if (s) { st.src[s] = e.target.checked; paint(); } if (e.target.id === 'oaDir') { st.dir = e.target.checked; paint(); } });
  $('oaName').addEventListener('input', () => { st.nameTouched = true; });
  $('oaGo').onclick = e => { e.stopPropagation(); start(); };

  // ---------- downloading ----------
  function progress(done, total, note) {
    const p = total ? Math.round(done / total * 100) : 0;
    $('oaBar').style.width = p + '%';
    $('oaProgT').textContent = note || `${done.toLocaleString()} of ${total.toLocaleString()} map tiles (${p}%)`;
  }
  function busy(on) {
    st.busy = on; card.classList.toggle('busy', on); $('oaProg').hidden = !on && !$('oaProgT').textContent;
    $('oaGo').disabled = on; $('oaCancel').textContent = 'Cancel';
    card.querySelectorAll('.oa-setup input, .oa-setup button').forEach(i => { i.disabled = on; });   // paint() sets Offline Directions back by the area's size
    if (!on) paint();
  }
  // one tile: kept already? (resume) otherwise fetched and kept
  async function fetchTile(c, url) {
    if (await c.match(url)) return 0;
    const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
    const b = await r.blob();
    await c.put(url, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || b.type || 'image/png' } }));
    return b.size;
  }
  async function run(a) {
    const c = await caches.open(AREAS);
    const all = [...tiles(a)], total = all.length;
    let i = 0, done = 0, bytes = 0, full = false, failed = [];
    const lane = async list => {
      for (;;) {
        if (st.cancel || full) return;
        const t = list[i++]; if (!t) return;
        try { bytes += await fetchTile(c, t.url); done++; }
        catch (e) { if (e && e.name === 'QuotaExceededError') full = true; else failed.push(t); }
        if ((done + failed.length) % 8 === 0) progress(done, total);
      }
    };
    await Promise.all(Array.from({ length: LANES }, () => lane(all)));
    if (failed.length && !st.cancel && !full) {   // each failed tile gets one more try
      const again = failed; failed = []; i = 0;
      await Promise.all(Array.from({ length: LANES }, () => lane(again)));
    }
    progress(done, total);
    return { done, total, bytes, failed: failed.length, full };
  }
  async function start(redo) {
    if (st.busy) return;
    const b = redo ? llb(redo.bbox) : area(); if (!b) { paint(); return; }
    const bb = redo ? redo.bbox : boxOf(b);
    const a = redo ? Object.assign({}, redo) : { id: 'a' + Date.now().toString(36), name: ($('oaName').value.trim() || `Area ${read().length + 1}`).slice(0, 60), made: Date.now(), bbox: bb, z: st.z,
      src: Object.assign({}, st.src), wantDir: !!($('oaDir').checked && !$('oaDir').disabled), tiles: 0, have: 0, bytes: 0, done: false, dir: null };
    if (!redo) { const e = estimate(bb, a.z, a.src); if (!e.tiles || e.tiles > CAP) { paint(); return; } }
    a.tiles = estimate(a.bbox, a.z, a.src).tiles; a.updated = Date.now();
    upsert(a);   // kept straight away, so a closed page can pick up again with Update
    st.cancel = false; busy(true); $('oaProg').hidden = false; progress(0, a.tiles, 'Starting\u2026');
    let res;
    try { res = await run(a); } catch { res = { done: 0, total: a.tiles, bytes: 0, failed: a.tiles, full: false }; }
    a.have = res.done; a.bytes = (a.bytes || 0) + res.bytes; a.done = !st.cancel && !res.full && res.done === res.total; a.missing = res.total - res.done;
    upsert(a);
    let note;
    if (st.cancel) note = `Stopped. ${res.done.toLocaleString()} of ${res.total.toLocaleString()} map tiles are kept. Tap Update on ${a.name} in Offline Maps to finish.`;
    else if (res.full) note = 'The phone ran out of room for maps. Delete an area you don\u2019t need, then tap Update.';
    else if (res.done === 0 && navigator.onLine === false) note = 'No signal, so nothing could be downloaded. Try again with signal.';
    else if (res.done === 0 && res.failed) note = 'The U.S. government map server didn\u2019t answer, so nothing was saved. Try again later.';
    else note = `${a.name} is saved: ${res.done.toLocaleString()} map tiles${res.failed ? ` (${res.failed.toLocaleString()} weren\u2019t available from the map server)` : ''}.`;
    if (!st.cancel && !res.full && a.wantDir && app.offRoute) {
      progress(res.done, res.total, 'Saving roads for Offline Directions\u2026');
      try { a.dir = await app.offRoute.saveRoads(a.id, a.bbox); note += ` Offline Directions saved (${a.dir.nodes.toLocaleString()} road points).`; }
      catch (e) { note += e && e.kind === 'big' ? ' The area is too big for Offline Directions.' : e && e.kind === 'empty' ? ' No roads were found in this area for Offline Directions.' : ' The roads for Offline Directions couldn\u2019t be saved just now. Tap Update to try again.'; }
      upsert(a);
    }
    a.done = a.done && (!a.wantDir || !!a.dir); upsert(a);
    st.cancel = false; busy(false); $('oaProg').hidden = false; progress(res.done, res.total, note);
    toast(note, 4500);
    return a;
  }

  // ---------- showing a saved area (straight from the phone, with or without the service worker) ----------
  map.createPane('mtAreaPane').style.zIndex = 260;   // over the base map, under the trails, lines and pins
  const AreaTiles = L.TileLayer.extend({
    createTile(coords, done) {
      const img = document.createElement('img'); img.alt = ''; img.setAttribute('role', 'presentation');
      L.DomEvent.on(img, 'load', () => { if (img.src.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(img.src), 1000); this._tileOnLoad(done, img); });
      L.DomEvent.on(img, 'error', L.Util.bind(this._tileOnError, this, done, img));
      const url = this.getTileUrl(coords);
      caches.open(AREAS).then(c => c.match(url)).then(h => h ? h.blob().then(b => URL.createObjectURL(b)) : url).catch(() => url).then(s => { img.src = s; });
      return img;
    }
  });
  const pill = document.createElement('div');
  pill.id = 'oaPill'; pill.className = 'mt-trim'; pill.hidden = true; pill.setAttribute('role', 'status');
  pill.innerHTML = '<button type="button" id="oaPillGo" class="go"></button><span id="oaPillT"></span><button type="button" id="oaPillX" aria-label="Close">&times;</button>';
  document.body.appendChild(pill); L.DomEvent.disableClickPropagation(pill);
  let pillT = null;
  function showPill(text, goLabel, onGo) {
    clearTimeout(pillT); $('oaPillT').textContent = text; const g = $('oaPillGo'); g.textContent = goLabel; g.hidden = !goLabel; g.onclick = onGo || null; pill.hidden = false;
  }
  const hidePill = () => { clearTimeout(pillT); pill.hidden = true; };
  $('oaPillX').onclick = () => { if (st.show) hide(); else hidePill(); };
  function show(id, fit = true) {
    const a = read().find(x => x.id === id); if (!a) return false;
    hide(true);
    const k = a.src.topo ? 'topo' : a.src.img ? 'img' : 'fed', b = llb(a.bbox);
    const base = new AreaTiles(SRC[k].url, { pane: 'mtAreaPane', bounds: b.pad(0.02), minZoom: ZMIN, maxNativeZoom: a.z, maxZoom: 19, attribution: k === 'fed' ? 'Federal Lands: Bureau of Land Management' : 'U.S. Geological Survey, The National Map' });
    const layers = [base];
    if (a.src.fed && k !== 'fed') layers.push(new AreaTiles(SRC.fed.url, { pane: 'mtAreaPane', bounds: b.pad(0.02), minZoom: ZMIN, maxNativeZoom: a.z, maxZoom: 19, opacity: 0.55, attribution: 'Federal Lands: Bureau of Land Management' }));
    st.showLayer = L.layerGroup(layers).addTo(map); st.show = a.id;
    if (fit) map.fitBounds(b, { padding: [20, 20], maxZoom: Math.min(15, a.z) });
    showPill(`Showing Saved Area: ${a.name}`, '', null);
    $('oaPillX').setAttribute('aria-label', 'Hide the saved area');
    return true;
  }
  function hide(quiet) { if (st.showLayer) { map.removeLayer(st.showLayer); st.showLayer = null; } st.show = null; if (!quiet) hidePill(); }
  // no signal inside a saved area: offer to show it (it never offers to download anything)
  const here = () => { const c = map.getCenter(); return read().find(a => a.have > 0 && llb(a.bbox).contains(c)); };
  addEventListener('offline', () => {
    const a = here(); if (!a || st.show === a.id) return;
    showPill(`No signal. ${a.name} is saved on this phone.`, 'Show', () => show(a.id, false));
    $('oaPillX').setAttribute('aria-label', 'Close');
    pillT = setTimeout(hidePill, 15000);
  });

  // ---------- the section inside the Offline Maps dialog (index.html adds its spot) ----------
  async function storageLine() {
    try {
      const e = await navigator.storage.estimate(); const used = (e.usage || 0) / 1048576, left = Math.max(0, (e.quota || 0) - (e.usage || 0)) / 1048576;
      return `This map uses about ${mbText(used)} on this phone. Space left for the map: about ${mbText(left)} (the browser\u2019s estimate).`;
    } catch { return ''; }
  }
  async function delTiles(a) {
    const others = read().filter(x => x.id !== a.id), c = await caches.open(AREAS);
    let n = 0;
    for (const t of tiles(a)) { if (others.some(o => covers(o, t))) continue; await c.delete(t.url); if (++n % 500 === 0) await new Promise(r => setTimeout(r, 0)); }   // a tile another area also covers stays
  }
  async function remove(id) {
    const a = read().find(x => x.id === id); if (!a) return;
    if (st.show === id) hide();
    try { await delTiles(a); } catch { }
    try { if (app.offRoute) await app.offRoute.del(id); } catch { }
    write(read().filter(x => x.id !== id));
  }
  async function removeAll() {
    hide();
    try { await caches.delete(AREAS); } catch { }
    try { if (app.offRoute) await app.offRoute.clear(); } catch { }
    write([]);
  }
  function rowHtml(a) {
    const state = !a.done ? `<span class="oa-warn">Not finished: tap Update</span>` : a.dir ? 'Maps and Offline Directions' : 'Maps';
    return `<div class="oa-row" data-id="${esc(a.id)}"><div class="oa-rt"><b>${esc(a.name)}</b><small>${esc(dateText(a.updated || a.made))} \u00b7 ${esc(mbText((a.bytes || 0) / 1048576))} \u00b7 ${state}</small></div>
      <div class="oa-rb"><button type="button" data-a="show">Show</button><button type="button" data-a="update">Update</button><button type="button" data-a="del" class="bad">Delete</button></div></div>`;
  }
  async function section(box) {
    if (!box) return;
    if (!hasCache) { box.innerHTML = ''; return; }
    const list = read().sort((x, y) => x.name.localeCompare(y.name));
    box.innerHTML = `<h3 class="oa-h">Download an Area</h3>
      <p>Saves U.S. government topo maps (free to keep) for an area you pick, with roads for Offline Directions. The street map itself isn\u2019t downloaded: OpenStreetMap\u2019s rules don\u2019t allow downloading areas.</p>
      <button type="button" id="oaPick" class="go oa-pick">Pick an Area</button>
      <h3 class="oa-h">Saved Areas</h3>
      <div id="oaList">${list.length ? list.map(rowHtml).join('') : '<p class="oa-none">No saved areas yet.</p>'}</div>
      <p class="stat" id="oaStore"></p>
      ${list.length ? `<div class="oa-all"><button type="button" id="oaDelAll" class="bad">Delete All Areas</button><small class="mh wipe-note">Deletes every saved area, its maps and its roads. It asks first.</small>
      <div class="oa-ask" id="oaAsk" hidden><p>Delete all ${list.length === 1 ? '1 saved area' : list.length + ' saved areas'}? This can\u2019t be undone.</p><div class="oa-rb"><button type="button" id="oaAskYes" class="bad">Delete All</button><button type="button" id="oaAskNo">Cancel</button></div></div></div>` : ''}`;
    storageLine().then(t => { const s = box.querySelector('#oaStore'); if (s) s.textContent = t; });
    // missing tiles (a restored backup on a new phone, or cleared storage): say so
    caches.open(AREAS).then(async c => { for (const a of list) { const t = tiles(a).next().value; if (t && a.have && !(await c.match(t.url))) { const r = box.querySelector(`.oa-row[data-id="${a.id}"] small`); if (r) r.innerHTML = `${esc(dateText(a.updated || a.made))} \u00b7 <span class="oa-warn">Not on this phone: tap Update</span>`; } } }).catch(() => { });
    const closeDlg = () => { const d = $('dlg'); if (d && d.open) d.close('ok'); };
    box.querySelector('#oaPick').onclick = () => { closeDlg(); open(); };
    box.querySelector('#oaList').onclick = async e => {
      const b = e.target.closest('[data-a]'), row = e.target.closest('.oa-row'); if (!b || !row) return;
      const id = row.dataset.id, a = read().find(x => x.id === id); if (!a) return;
      if (b.dataset.a === 'show') { closeDlg(); show(id); }
      else if (b.dataset.a === 'update') { if (st.busy) { toast('A download is already running.'); return; } closeDlg(); open({ keep: true }); start(a); }
      else if (b.dataset.a === 'del') { b.disabled = true; await remove(id); toast(`${a.name} deleted`); section(box); }
    };
    const all = box.querySelector('#oaDelAll');
    if (all) {
      all.onclick = () => { box.querySelector('#oaAsk').hidden = false; all.hidden = true; };
      box.querySelector('#oaAskNo').onclick = () => { box.querySelector('#oaAsk').hidden = true; all.hidden = false; };
      box.querySelector('#oaAskYes').onclick = async () => { await removeAll(); toast('All saved areas deleted'); section(box); };
    }
  }
  window.MT_OFF_AREAS = { section };

  const css = document.createElement('style');
  css.textContent = `
  #oaCard { position:absolute; z-index:1000; left:12px; top:calc(70px + env(safe-area-inset-top)); width:min(400px, calc(100% - 72px)); background-color:var(--bg, #fff);
    border-radius:14px; box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3)); padding:8px 12px; max-height:min(64vh, calc(100% - 200px)); overflow:auto; color:var(--ink, #202124); }
  #oaCard[hidden], #oaPill[hidden] { display:none; }
  @media (orientation: landscape) and (max-height: 540px) { #oaCard { top:calc(8px + env(safe-area-inset-top)); max-height:calc(100% - 125px); } }   /* landscape: room for the settings beside the map */
  #oaCard .dh { display:flex; align-items:center; gap:8px; }
  #oaCard .dh b { flex:1; font-size:16px; }
  #oaCard .x { width:36px; height:36px; border:0; border-radius:50%; background:none; font-size:22px; color:var(--muted, #5f6368); }
  #oaCard .oa-l { display:block; margin:6px 0 2px; font-size:13px; font-weight:600; color:var(--muted, #5f6368); }
  #oaCard .chips { padding:4px 0 2px; display:flex; flex-wrap:wrap; gap:6px; }
  #oaCard .chips button { min-height:34px; padding:0 11px; border:1px solid var(--line, #dadce0); border-radius:18px; background:#fff; color:var(--ink, #202124); font-size:14px; outline:2px solid #1a73e8; outline-offset:-2px; }
  #oaCard .chips button[aria-checked="true"] { color:#0b57d0; background:#e8f0fe; font-weight:600; }
  #oaCard .mh { display:block; font-size:12px; color:var(--muted, #5f6368); margin-bottom:4px; }
  #oaCard .oa-ck { display:flex; align-items:center; gap:8px; min-height:32px; font-size:15px; font-weight:600; }
  #oaCard .oa-ck input { width:20px; height:20px; margin:0; accent-color:#1a73e8; }
  #oaCard input[type=text] { width:100%; min-height:38px; box-sizing:border-box; border:1px solid var(--line, #dadce0); border-radius:10px; padding:0 8px; font-size:16px; background:#fff; color:var(--ink, #202124); outline:2px solid #1a73e8; outline-offset:-2px; }
  #oaCard .oa-est { font-size:14px; margin:8px 0 2px; font-weight:600; }
  #oaCard .oa-bar { height:10px; border-radius:5px; background:#e8eaed; overflow:hidden; outline:1px solid #1a73e8; }
  #oaCard .oa-bar span { display:block; height:100%; width:0; background:#1a73e8; transition:width .3s; }
  #oaCard #oaProgT { font-size:13px; margin:4px 0 0; overflow-wrap:anywhere; }
  #oaCard .oa-acts { display:flex; justify-content:flex-start; gap:10px; margin-top:8px; }
  #oaGo { min-height:38px; padding:0 20px; border:0; border-radius:19px; background:#1a73e8; color:#fff; font-weight:600; font-size:15px; }
  #oaGo:disabled { opacity:.45; }
  #oaCancel { min-height:38px; padding:0 18px; border:1px solid var(--line, #dadce0); border-radius:19px; background:#fff; color:var(--ink, #202124); font-weight:600; font-size:15px; }
  #oaCard.busy .oa-setup { opacity:.55; }
  #oaCard .oa-osm { margin-top:6px; }
  body.oa-drawing #map { cursor:crosshair; }
  #oaCard.drawing .oa-setup > :not(#oaModeNote), #oaCard.drawing .oa-est, #oaCard.drawing .oa-prog, #oaCard.drawing .oa-acts, #oaCard.drawing .oa-osm { display:none; }
  #oaCard.drawing #oaModeNote { font-size:14px; font-weight:600; color:var(--ink, #202124); margin:2px 0; }
  #oaPill { position:absolute; z-index:1001; left:50%; transform:translateX(-50%); top:calc(66px + env(safe-area-inset-top)); display:flex; align-items:center; gap:8px; max-width:calc(100vw - 24px);
    padding:4px 4px 4px 6px; border-radius:20px; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3)); font-size:13.5px; font-weight:600; }
  #oaPill #oaPillGo { min-height:32px; padding:0 14px; border:0; border-radius:16px; background:#1a73e8; color:#fff; font-weight:600; }
  #oaPill #oaPillGo[hidden] { display:none; }
  #oaPill #oaPillX { width:32px; height:32px; border:0; border-radius:50%; background:none; font-size:20px; color:var(--muted, #5f6368); }
  dialog .oa-h { margin:14px 0 6px; font-size:16px; }
  dialog .oa-pick { min-height:38px; padding:0 18px; border:0; border-radius:19px; background:#1a73e8; color:#fff; font-weight:600; font-size:15px; }
  body.dark dialog .oa-pick { background:#1a73e8; color:#fff; }
  dialog .oa-row { display:flex; flex-direction:column; gap:4px; padding:8px 0; border-top:1px solid var(--line, #dadce0); }
  dialog .oa-rt b { display:block; font-size:15px; color:var(--ink, #202124); }
  dialog .oa-rt small { font-size:12.5px; color:var(--muted, #5f6368); }
  dialog .oa-rb { display:flex; justify-content:flex-start; gap:8px; flex-wrap:wrap; }
  dialog .oa-rb button { min-height:32px; padding:0 12px; border-radius:16px; border:1.5px solid #1a73e8; background:#fff; color:#0b57d0; font-weight:600; font-size:13.5px; }
  dialog .oa-rb button.bad { border-color:#c5221f; color:#c5221f; }
  dialog .oa-warn { color:#c5221f; font-weight:600; }
  dialog .oa-none { margin:2px 0 6px; }
  dialog .oa-all { margin-top:6px; }
  dialog .oa-ask { margin-top:6px; padding:8px; border:2px solid #c5221f; border-radius:10px; }
  dialog .oa-ask p { color:var(--ink, #202124); margin:0 0 6px; }
  body.dark #oaCard .chips button, body.dark #oaCard input[type=text], body.dark #oaCancel { background:#303134; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark #oaCard .chips button[aria-checked="true"] { color:#8ab4f8; background:#1f3a5f; }
  body.dark #oaCard .oa-bar { background:#3c4043; outline-color:#8ab4f8; }
  body.dark dialog .oa-rb button { background:#303134; color:#8ab4f8; border-color:#8ab4f8; }
  body.dark dialog .oa-rb button.bad, body.dark dialog .oa-warn { color:#f28b82; border-color:#f28b82; }
  body.dark dialog .oa-ask { border-color:#f28b82; }`;
  document.head.appendChild(css);

  app.offAreas = { open, close, start, show, hide, remove, removeAll, section, estimate, count, read, tiles, startDraw, stopDraw, CAP, SRC, AREAS,
    setBox: b => { st.mode = 'box'; st.box = b ? L.latLngBounds(b) : null; paint(); }, get state() { return st; }, paint };
})();
