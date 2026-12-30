// MapTHis316 add-on: live-traffic routes (Build I-1; MJ, Dec 21).
// New routes and reroutes for cars and trucks come from HERE first, with live traffic, using a HERE key MJ types on the
// phone. If HERE has no key, its key fails, or its free routes run out, Mapbox is the automatic backup (cars only; its
// "driving-traffic" profile), with each person's own free Mapbox key. With neither, or when both fail, the map uses its
// free routes as before (OSRM and Valhalla on FOSSGIS servers), with no live traffic.
// - Keys stay on this phone only (localStorage myMapRouteKeys). They are never in the code, exports, backups or shares.
// - Credit: the directions panel names the route supplier, with its terms link, while its routes show.
// - Mapbox's terms don't allow keeping its routes, so a saved route is always asked again from the free routes (index.html,
//   Save This Route). HERE asks that kept routes are refreshed within 30 days: saved HERE routes refresh themselves when
//   the map opens if they are older than 25 days.
// - Nothing here goes to Google.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapRouteKeys';
  const HERE_URL = 'https://router.hereapi.com/v8/routes', MB_URL = 'https://api.mapbox.com/directions/v5/mapbox/driving-traffic/';
  const cfg = () => { try { return { here: '', mapbox: '', ...JSON.parse(store.get(KEY) || '{}') }; } catch { return { here: '', mapbox: '' }; } };
  // a HERE key already typed for Live Traffic is used for routes too, until a routes key is typed
  const hereKey = () => { const c = cfg(); if (c.here) return c.here; try { const t = JSON.parse(store.get('myMapTraffic') || '{}'); return t.prov === 'here' && t.key ? t.key : ''; } catch { return ''; } };
  const st = { last: '', down: { here: 0, mapbox: 0 }, warned: {} };
  const SHORT = 90e3;        // a server or network error rests that supplier for 90 seconds
  const PAUSE = 10 * 60e3;   // a key that was refused, or free routes that ran out, rest for 10 minutes before the next try

  // ---------- HERE's flexible polyline ----------
  const FP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', FPI = {}; for (let i = 0; i < 64; i++) FPI[FP[i]] = i;
  function flexDecode(s) {
    let i = 0;
    const uv = () => { let r = 0, sh = 1, v; do { v = FPI[s[i++]]; if (v === undefined) throw new Error('poly'); r += (v & 0x1f) * sh; sh *= 32; } while (v & 0x20); return r; };
    const sv = () => { const u = uv(); return u % 2 ? -(u + 1) / 2 : u / 2; };
    uv(); const hdr = uv(), prec = hdr & 15, third = (hdr >> 4) & 7, f = Math.pow(10, prec), out = [];
    let la = 0, lo = 0;
    while (i < s.length) { la += sv(); lo += sv(); if (third) sv(); out.push([la / f, lo / f]); }
    return out;
  }

  // HERE actions as the map's own maneuvers (for the turn arrows and voice; the words come from HERE)
  function hereStep(a, coords, base, leg) {
    const dir = (a.direction || '').toLowerCase(), sev = (a.severity || '').toLowerCase();
    const mod = dir === 'middle' ? 'straight' : dir ? (sev === 'light' ? 'slight ' : sev === 'heavy' ? 'sharp ' : '') + dir : '';
    const T = { depart: 'depart', arrive: 'arrive', turn: 'turn', continue: 'continue', keep: 'fork', uTurn: 'turn', exit: 'off ramp', ramp: 'on ramp', roundaboutEnter: 'roundabout', roundaboutPass: 'roundabout', roundaboutExit: 'exit roundabout', ferry: 'continue' };
    const p = coords[base + (a.offset || 0)] || coords[coords.length - 1];
    return { text: a.instruction || '', distance: a.length || 0, duration: a.duration || 0, _leg: leg, arrive: a.action === 'arrive',
      maneuver: { type: T[a.action] || 'continue', modifier: a.action === 'uTurn' ? 'uturn' : mod, location: [p[1], p[0]] } };
  }
  async function here(coords, o) {
    const k = hereKey(); if (!k || Date.now() < st.down.here) return null;
    const q = new URLSearchParams(), ll = p => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
    q.set('transportMode', o.mode === 'truck' ? 'truck' : 'car');
    q.set('origin', ll(coords[0]) + (o.head != null && isFinite(o.head) ? `;course=${Math.round(((o.head % 360) + 360) % 360)}` : ''));
    q.set('destination', ll(coords[coords.length - 1]));
    coords.slice(1, -1).forEach(p => q.append('via', ll(p)));
    q.set('return', 'polyline,summary,actions,instructions'); q.set('lang', 'en-US');
    if (coords.length === 2 && !o.one) q.set('alternatives', '3');
    const av = [(o.avoid || []).includes('toll') && 'tollRoad', (o.avoid || []).includes('motorway') && 'controlledAccessHighway', (o.avoid || []).includes('ferry') && 'ferry', o.dirt && 'dirtRoad'].filter(Boolean);
    if (av.length) q.set('avoid[features]', av.join(','));
    // Avoid This Road (avoid-road.js): small boxes on the road, as HERE's areas to keep out of
    if (o.areas && o.areas.length) q.set('avoid[areas]', o.areas.slice(0, 20).map(b => `bbox:${b.w.toFixed(6)},${b.s.toFixed(6)},${b.e.toFixed(6)},${b.n.toFixed(6)}`).join('|'));
    if (o.mode === 'truck' && o.veh) {   // the vehicle size from Vehicle Size, in HERE's units (cm and kg)
      const v = o.veh;
      q.set('vehicle[height]', Math.round(v.h * 100)); q.set('vehicle[width]', Math.round(v.w * 100)); q.set('vehicle[length]', Math.round(v.l * 100));
      q.set('vehicle[grossWeight]', Math.round(v.wt * 1000)); q.set('vehicle[weightPerAxle]', Math.round(v.ax * 1000));
      if (v.hz) q.set('vehicle[shippedHazardousGoods]', 'explosive,gas,flammable,combustible,organic,poison,radioActive,corrosive,poisonousInhalation,harmfulToWater,other');
    }
    q.set('apikey', k);
    let r; try { r = await fetch(`${HERE_URL}?${q.toString()}`); } catch { st.down.here = Date.now() + SHORT; return null; }   // network trouble: rest briefly
    if (r.status >= 500) { st.down.here = Date.now() + SHORT; return null; }   // server trouble: rest briefly instead of asking again on every end
    if (r.status === 401 || r.status === 403 || r.status === 429) { st.down.here = Date.now() + PAUSE; warn('here', r.status === 429 ? 'HERE\u2019s free routes ran out for now' : 'The HERE key didn\u2019t work for routes'); return null; }
    if (!r.ok) return null;
    const j = await r.json(); if (!j || !Array.isArray(j.routes) || !j.routes.length) return null;
    return j.routes.map(rt => {
      const coordsAll = [], steps = [], legs = []; let dist = 0, time = 0, ferry = false, dirtMiss = false;
      (rt.sections || []).forEach((sec, li) => {
        const c = flexDecode(sec.polyline || ''), base = coordsAll.length ? coordsAll.length - 1 : 0;
        coordsAll.push(...(coordsAll.length ? c.slice(1) : c));
        const sm = sec.summary || {}; dist += sm.length || 0; time += sm.duration || 0; legs.push({ dist: sm.length || 0, time: sm.duration || 0 });
        if (sec.transport && sec.transport.mode === 'ferry') ferry = true;
        if ((sec.notices || []).some(n => /violatedAvoidDirtRoad/i.test(n.code || ''))) dirtMiss = true;
        const last = li === rt.sections.length - 1;
        (sec.actions || []).forEach(a => {
          if (a.action === 'depart' && li > 0) return;
          if (a.action === 'arrive' && !last) return;
          steps.push(hereStep(a, coordsAll, base, li));
        });
      });
      return { dist, time, coords: coordsAll, steps, legs, toll: false, ferry, src: 'here', dirtMiss };
    });
  }

  // ---------- Mapbox (OSRM-style answers) ----------
  async function mapbox(coords, o) {
    const k = (cfg().mapbox || '').trim(); if (!k || o.mode === 'truck' || Date.now() < st.down.mapbox || coords.length > 25) return null;
    const head = o.head != null && isFinite(o.head) ? Math.round(((o.head % 360) + 360) % 360) : null;
    const ex = [...(o.avoid || []), o.dirt && 'unpaved'].filter(Boolean)
      .concat((o.areas || []).slice(0, 50).map(b => encodeURIComponent(`point(${b.lng.toFixed(6)} ${b.lat.toFixed(6)})`)));   // Avoid This Road: Mapbox's points to keep off
    const url = MB_URL + coords.map(c => `${c.lng.toFixed(6)},${c.lat.toFixed(6)}`).join(';') + '?overview=full&geometries=geojson&steps=true&alternatives=' + (coords.length === 2 && !o.one)
      + (ex.length ? '&exclude=' + ex.join(',') : '') + (head != null ? '&bearings=' + head + ',60' + ';'.repeat(coords.length - 1) : '') + '&access_token=' + encodeURIComponent(k);
    let r; try { r = await fetch(url); } catch { st.down.mapbox = Date.now() + SHORT; return null; }
    if (r.status >= 500) { st.down.mapbox = Date.now() + SHORT; return null; }
    if (r.status === 401 || r.status === 403 || r.status === 429) { st.down.mapbox = Date.now() + PAUSE; warn('mapbox', r.status === 429 ? 'Mapbox\u2019s free routes ran out for now' : 'The Mapbox key didn\u2019t work for routes'); return null; }
    let j = null; try { j = await r.json(); } catch { }
    if (!r.ok || !j || j.code !== 'Ok' || !Array.isArray(j.routes)) return null;
    return j.routes.map(rt => {
      const lg = rt.legs || [], steps = [];
      lg.forEach((l, li) => (l.steps || []).forEach(s => { const t = s.maneuver && s.maneuver.type; if (t === 'depart' && li > 0) return; if (t === 'arrive' && li < lg.length - 1) return; s._leg = li; steps.push(s); }));
      const cls = new Set(steps.flatMap(s => (s.intersections || []).flatMap(x => x.classes || [])));
      return { dist: rt.distance, time: rt.duration, coords: rt.geometry.coordinates.map(c => [c[1], c[0]]), steps, toll: cls.has('toll'), ferry: cls.has('ferry'),
        legs: lg.map(l => ({ dist: l.distance || 0, time: l.duration || 0 })), src: 'mapbox' };
    });
  }
  function warn(w, t) { if (st.warned[w] && Date.now() - st.warned[w] < PAUSE) return; st.warned[w] = Date.now(); toast(`${t}, so routes use the next supplier for a while.`, 4200); }

  // HERE, then Mapbox; null means "use the free routes"
  async function routes(coords, o) {
    o = o || {};
    if (!has()) return null;
    for (const f of [here, mapbox]) {
      try { const rs = await f(coords, o); if (rs && rs.length) { st.last = rs[0].src; return rs; } } catch { }
    }
    st.last = '';
    return null;
  }
  const has = () => !!(hereKey() || (cfg().mapbox || '').trim());

  // ---------- the credit line in the directions panel ----------
  const CREDIT = {
    here: 'Live-traffic routes by HERE (<a href="https://legal.here.com/en-gb/terms" target="_blank" rel="noopener">HERE Terms</a>) &middot; &copy; HERE',
    mapbox: 'Live-traffic routes by Mapbox (<a href="https://www.mapbox.com/legal/tos" target="_blank" rel="noopener">Mapbox Terms</a>) &middot; &copy; Mapbox &copy; OpenStreetMap contributors',
    valhalla: 'Routes by Valhalla on FOSSGIS servers &middot; &copy; OpenStreetMap contributors' };
  const attr = document.getElementById('dirAttr'), routesEl = document.getElementById('routes');
  let freeAttr = attr ? attr.innerHTML : '';
  function credit() {
    if (!attr) return;
    const d = app.dir, r = d && d.routes && d.routes[d.pick], src = r && r.src;
    if (src && CREDIT[src]) { if (attr.dataset.src !== src) { if (!attr.dataset.src) freeAttr = attr.innerHTML; attr.dataset.src = src; attr.innerHTML = CREDIT[src]; } }
    else if (attr.dataset.src) { delete attr.dataset.src; attr.innerHTML = freeAttr; }
  }
  if (routesEl) new MutationObserver(credit).observe(routesEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  document.addEventListener('mapthis316:mode', () => { if (attr) { delete attr.dataset.src; freeAttr = attr.innerHTML; } });

  // ---------- setup: the Live-Traffic Routes row in the directions panel ----------
  async function setup() {
    if (!app.openDialog) return;
    const c = cfg(), trafHere = !c.here && hereKey();
    const r = await app.openDialog(`<h2>Live-Traffic Routes</h2>
      <p class="hint">Routes that know about today\u2019s traffic. HERE is tried first, then Mapbox. With no key, routes work as before, without live traffic.</p>
      <label for="lrHere">HERE Key</label><input type="text" id="lrHere" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${trafHere ? 'Using your Live Traffic HERE key' : 'Paste your HERE key'}" value="${esc(c.here)}">
      <p class="hint lr-x">Free from <a href="https://platform.here.com/sign-up" target="_blank" rel="noopener">HERE (sign up)</a>. Car and truck routes with live traffic. Your Live Traffic HERE key works here too.</p>
      <label for="lrMb">Mapbox Key</label><input type="text" id="lrMb" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your Mapbox key" value="${esc(c.mapbox)}">
      <p class="hint lr-x">Free from <a href="https://account.mapbox.com/auth/signup/" target="_blank" rel="noopener">Mapbox (sign up)</a>. The backup when HERE can\u2019t answer. Cars only. Mapbox routes are never kept, so saved routes come from the free routes.</p>
      <p class="hint lr-x">Keys stay only on this phone, in this browser. They aren\u2019t part of the map\u2019s files, backups or shared links.</p>
      <p class="hint lr-x lr-warn">\u26a0\ufe0f Remove Keys erases both the HERE and Mapbox route keys from this phone. You would need to paste them again.</p>
      <div class="row"><button value="del" class="bad">Remove Keys</button><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`);
    if (r === 'del') { store.set(KEY, '{}'); paintRow(); toast('Route keys removed from this phone'); return; }
    if (r !== 'ok') return;
    const f = document.getElementById('lrHere'), m = document.getElementById('lrMb');
    store.set(KEY, JSON.stringify({ here: (f ? f.value : c.here).trim(), mapbox: (m ? m.value : c.mapbox).trim() }));
    st.down = { here: 0, mapbox: 0 }; paintRow();
    toast(has() ? 'Live-traffic routes on' : 'No keys: routes work as before, without live traffic', 2600);
    const d = app.dir; if (d && d.from && d.to && app.findRoutes) app.findRoutes();
  }
  const bar = document.getElementById('dirbar'), avoid = bar && bar.querySelector('.avoid');
  const row = document.createElement('div'); row.id = 'lrRow';
  row.innerHTML = '<button type="button" id="lrBtn"><b>Live-Traffic Routes</b><small></small></button>';
  // near the credit line at the bottom, so the route choices and Leaving Now stay high in the panel
  const attrEl = document.getElementById('dirAttr'); if (attrEl) attrEl.before(row); else if (avoid) avoid.after(row);
  const btn = row.querySelector('#lrBtn');
  btn.addEventListener('click', setup);
  function paintRow() {
    const k = hereKey(), m = (cfg().mapbox || '').trim();
    btn.querySelector('small').textContent = k && m ? 'On: HERE first, then Mapbox. Tap to change the keys.' : k ? 'On with HERE. Tap to add Mapbox as the backup.' : m ? 'On with Mapbox. Tap to add HERE.' : 'Off. Tap to add a free HERE or Mapbox key for routes with traffic.';
    btn.setAttribute('aria-pressed', String(!!(k || m)));
  }
  const modeOk = () => app.mode === 'car' || app.mode === 'truck';
  const showRow = () => { row.hidden = !modeOk(); };
  document.addEventListener('mapthis316:mode', () => setTimeout(showRow, 0));
  paintRow(); showRow();

  // ---------- saved HERE routes refresh within 30 days (HERE's terms) ----------
  const DAY = 864e5;
  async function refreshSaved() {
    const drawn = app.drawn; if (!drawn) return;
    const old = []; drawn.eachLayer(l => { const p = l.feature && l.feature.properties; if (p && p.route && p.src === 'here' && Date.now() - (+p.at || 0) > 25 * DAY && l.getLatLngs) old.push(l); });
    if (!old.length) return;
    let changed = false;
    for (const l of old.slice(0, 5)) {
      const ll = l.getLatLngs().flat(), a = ll[0], b = ll[ll.length - 1], p = l.feature.properties;
      let rs = null; try { rs = await here([L.latLng(a), L.latLng(b)], { mode: p.mode === 'truck' ? 'truck' : 'car', one: true }); } catch { }
      if (rs && rs[0]) { l.setLatLngs(rs[0].coords); p.at = Date.now(); changed = true; }
      else if (Date.now() - (+p.at || 0) > 29 * DAY) { delete p.src; delete p.at; changed = true; }   // can't refresh: kept as your own line, no longer a HERE route
    }
    if (changed && app.save) app.save();
  }
  setTimeout(() => { if (navigator.onLine !== false) refreshSaved(); }, 8000);

  const css = document.createElement('style');
  css.textContent = `
  #lrRow { margin:0 0 8px; } #lrRow[hidden] { display:none; }
  #lrBtn { display:flex; flex-direction:column; align-items:flex-start; gap:2px; width:100%; min-height:44px; padding:6px 12px; border:0; outline:2px solid #1a73e8; outline-offset:-2px; border-radius:14px;
    background:var(--chip, rgba(127,127,127,.12)); color:inherit; font:inherit; text-align:left; }
  #lrBtn b { font-size:15px; } #lrBtn small { color:var(--muted, #5f6368); font-size:12.5px; line-height:1.35; margin-bottom:2px; }
  #lrBtn[aria-pressed="true"] small { color:#188038; } body.dark #lrBtn[aria-pressed="true"] small { color:#81c995; }
  body.navigating #dirbar #lrRow { display:none !important; }
  .lr-x { margin:4px 0 12px; }`;
  document.head.appendChild(css);
  window.MT_LIVE = { routes, setup, has, flexDecode, get last() { return st.last; }, state: st };
})();
