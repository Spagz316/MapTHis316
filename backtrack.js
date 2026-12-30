// MapTHis316 add-on: Backtrack (Build 142). A Land Nav & Trails Map switch, in Layers > Land Nav & Trails > Land Nav Tools.
// It uses your Breadcrumb Trail (crumbs.js) to lead you back the way you came: a small panel at the top shows an arrow
// toward the next trail point behind you (north is up, like the map), its bearing and distance, and how far it is back to
// the start of the trail. As you reach each point (within 15 m, or your GPS accuracy if that's rougher, up to 40 m) it
// steps on to the one before it; at the first point it tells you you're back and turns itself off.
// - Off at every start. With no trail yet it says so in a short toast and stays off.
// - Battery: no GPS of its own and no timers. It listens to the fixes the map already gets for your location dot
//   (follow-me.js sends each one as mapthis316:fix). If your location was off it turns it on, and turns it off again
//   when Backtrack goes off (only if Backtrack was what turned it on). Nothing runs while it's off.
// - Nothing leaves the phone. The trail is read, never changed.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const toast = app.toast || (() => { });
  const U = () => window.MT_UNITS;
  const REACH = 15, REACH_MAX = 40, LOOK_BACK = 30;   // metres; how many points back a shortcut may skip to
  const st = { on: false, pts: [], cum: [], target: -1, me: null, acc: null, startedLoc: false };
  const onAt = () => (app.curMap || 'main') === 'at';

  // ---------- the switch (Layers > Land Nav & Trails; menu-groups.js files it) ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'backtrackBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M20 20c-1-4-3-6-6-7s-5-3-5-7" fill="none" stroke="#aa00ff" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0.1 3.8"/><path d="M9 3 4.5 8.5h3.2V12h2.6V8.5h3.2Z" fill="#1a73e8"/></svg></span>Backtrack';
  btn.title = 'Leads you back along your breadcrumb trail';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }

  // ---------- the panel ----------
  const bar = document.createElement('div');
  bar.id = 'btBar'; bar.className = 'mt-trim'; bar.hidden = true; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite');
  bar.innerHTML = `<svg class="bt-ar" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#e8f0fe" stroke="#1a73e8" stroke-width="2"/><g class="bt-rot"><path d="M20 5 29 27 20 22 11 27Z" fill="#1a73e8"/></g><text x="20" y="11.5" text-anchor="middle" font-size="7" font-weight="700" fill="#5f6368" font-family="system-ui,sans-serif">N</text></svg>
    <div class="bt-t"><b class="bt-n">Backtrack</b><small class="bt-s"></small></div>
    <button type="button" class="bt-x" aria-label="Turn Backtrack off">&times;</button>`;
  (document.querySelector('.map-wrap') || document.getElementById('map')?.parentNode || document.body).appendChild(bar);
  L.DomEvent.disableClickPropagation(bar);
  bar.querySelector('.bt-x').addEventListener('click', e => { e.stopPropagation(); setOn(false, true); });
  const rot = bar.querySelector('.bt-rot'), line1 = bar.querySelector('.bt-n'), line2 = bar.querySelector('.bt-s');
  const css = document.createElement('style');
  css.textContent = `
  #btBar { position:absolute; z-index:1001; left:50%; transform:translateX(-50%); top:calc(70px + env(safe-area-inset-top)); width:min(360px, calc(100% - 96px));
    display:flex; align-items:center; gap:10px; padding:6px 6px 6px 8px; border-radius:16px; background-color:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3));
    background-image:var(--mt-topo); background-repeat:repeat; background-size:160px 60px; }
  body.dark #btBar { background-image:var(--mt-topo-n); }
  body.hivis #btBar { background-image:none; }
  #btBar[hidden] { display:none; }
  body.recording #btBar { top:calc(206px + env(safe-area-inset-top)); }
  #btBar .bt-ar { width:44px; height:44px; flex:none; }
  #btBar .bt-rot { transform-origin:20px 20px; transition:transform .4s ease-out; }
  #btBar .bt-t { flex:1; min-width:0; display:flex; flex-direction:column; line-height:1.25; }
  #btBar .bt-n { font-size:15px; }
  #btBar .bt-s { font-size:13px; color:var(--muted, #5f6368); }
  #btBar .bt-x { width:36px; height:36px; flex:none; border:0; border-radius:50%; background:none; font-size:22px; color:var(--muted, #5f6368); }
  body.dark #btBar .bt-ar circle { fill:#1f3a5f; stroke:#8ab4f8; } body.dark #btBar .bt-rot path { fill:#8ab4f8; } body.dark #btBar .bt-ar text { fill:#bdc1c6; }
  @media (prefers-reduced-motion: reduce) { #btBar .bt-rot { transition:none; } }`;
  document.head.appendChild(css);

  // a dashed line from you to the point you're heading for, and a small ring on that point
  const layer = L.layerGroup();
  const guide = L.polyline([], { color: '#1a73e8', weight: 3, opacity: .85, dashArray: '6 7', interactive: false, pmIgnore: true }).addTo(layer);
  const ring = L.circleMarker([0, 0], { radius: 7, color: '#1a73e8', weight: 3, fillColor: '#fff', fillOpacity: 1, interactive: false, pmIgnore: true });

  // ---------- the math ----------
  const R = Math.PI / 180;
  const bearing = (a, b) => { const y = Math.sin((b.lng - a.lng) * R) * Math.cos(b.lat * R), x = Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos((b.lng - a.lng) * R); return (Math.atan2(y, x) / R + 360) % 360; };
  const POINTS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const dirWord = deg => POINTS16[Math.round(deg / 22.5) % 16];
  const dist = m => { const u = U(); return u && u.dist ? u.dist(m) : `${Math.round(m)} m`; };
  // the whole trail as one list, oldest first (pieces one after another), with the distance from the start to each point
  function load() {
    const cr = app.crumbs && app.crumbs.cr;
    const pts = [];
    if (cr && Array.isArray(cr.segs)) cr.segs.forEach(s => s.forEach(p => { if (isFinite(p[0]) && isFinite(p[1])) pts.push(L.latLng(p[0], p[1])); }));
    const cum = new Array(pts.length); let d = 0;
    for (let i = 0; i < pts.length; i++) { if (i) d += pts[i - 1].distanceTo(pts[i]); cum[i] = d; }
    st.pts = pts; st.cum = cum;
    return pts.length;
  }
  // the trail point nearest you (newest wins a tie): that's where the way back starts
  function nearest(ll) {
    let best = st.pts.length - 1, bd = Infinity;
    for (let i = st.pts.length - 1; i >= 0; i--) { const d = ll.distanceTo(st.pts[i]); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const reach = () => Math.max(REACH, Math.min(st.acc || REACH, REACH_MAX));
  // move the target back past every point you've reached (also a shortcut that skips a few points)
  function step() {
    if (!st.me || st.target < 0) return false;
    const r = reach(), lo = Math.max(0, st.target - LOOK_BACK);
    let hit = -1;
    for (let j = st.target; j >= lo; j--) if (st.me.distanceTo(st.pts[j]) <= r) hit = j;   // the furthest-back one within reach
    if (hit < 0) return false;
    if (hit === 0) { arrive(); return true; }
    st.target = hit - 1;
    return true;
  }
  function arrive() {
    toast('You\u2019re back at the start of your breadcrumb trail. Backtrack is off.', 4000);
    setOn(false, false);
  }

  // ---------- drawing ----------
  function paint() {
    if (!st.on) return;
    const t = st.pts[st.target];
    if (!t) return;
    if (!st.me) {
      line1.textContent = 'Waiting for Your Location';
      line2.textContent = `Back to Start: ${dist(st.cum[st.target])} along the trail`;
      rot.style.transform = 'rotate(0deg)';
      guide.setLatLngs([]); if (layer.hasLayer(ring)) ring.setLatLng(t); else ring.setLatLng(t).addTo(layer);
      return;
    }
    const b = bearing(st.me, t), dNext = st.me.distanceTo(t), left = dNext + st.cum[st.target];
    rot.style.transform = `rotate(${Math.round(b)}deg)`;
    line1.textContent = `Next Point: ${Math.round(b) % 360}\u00b0 ${dirWord(b)}, ${dist(dNext)}`;
    line2.textContent = `Back to Start: ${dist(left)}`;
    bar.setAttribute('aria-label', `Backtrack. Next point ${Math.round(b) % 360} degrees, ${dist(dNext)}. Back to start ${dist(left)}.`);
    guide.setLatLngs([st.me, t]);
    if (layer.hasLayer(ring)) ring.setLatLng(t); else ring.setLatLng(t).addTo(layer);
  }

  // ---------- GPS: the fixes the map already gets (follow-me.js); nothing of its own ----------
  function onFix(lat, lng, acc) {
    if (!st.on || !isFinite(lat) || !isFinite(lng)) return;
    st.me = L.latLng(lat, lng); st.acc = isFinite(acc) ? acc : null;
    if (st.target < 0) st.target = nearest(st.me);
    while (st.on && step()) { /* step through every point already reached */ }
    if (st.on) paint();
  }
  // added once; each returns straight away while Backtrack is off
  document.addEventListener('mapthis316:fix', e => { if (!st.on) return; const c = e.detail && e.detail.coords; if (c) onFix(c.latitude, c.longitude, c.accuracy); });
  map.on('locationfound', e => { if (st.on && e.latlng) onFix(e.latlng.lat, e.latlng.lng, e.accuracy); });

  // ---------- on and off ----------
  function setOn(on, say) {
    on = !!on;
    if (on === st.on) { btn.setAttribute('aria-pressed', String(st.on)); return st.on; }
    if (on) {
      if (!onAt()) { if (say) toast('Backtrack is on the Land Nav & Trails Map', 2600); return false; }
      if (load() < 2) { st.pts = []; st.cum = []; if (say) toast('No breadcrumb trail yet, so there\u2019s nothing to backtrack. Keep Breadcrumb Trail Record on and walk a little first.', 4200); btn.setAttribute('aria-pressed', 'false'); return false; }
      st.on = true; st.target = -1; st.me = null; st.acc = null;
      const fm = app.followMe;
      if (fm && !fm.on) { st.startedLoc = true; try { fm.start(true); } catch { } }
      layer.addTo(map); bar.hidden = false;
      const me = app.meLL;
      if (me) onFix(me.lat, me.lng, null); else { st.target = st.pts.length - 1; paint(); }
      if (say && st.on) toast('Backtrack on: follow the arrow back along your breadcrumb trail', 2800);
    } else {
      st.on = false; bar.hidden = true;
      map.removeLayer(layer); guide.setLatLngs([]); layer.removeLayer(ring);
      st.pts = []; st.cum = []; st.target = -1; st.me = null;   // the trail copy goes, so nothing is held while off
      const fm = app.followMe;
      const others = (app.paceCounter && app.paceCounter.o && app.paceCounter.o.state === 'run') || (app.azimuth && app.azimuth.on) || (app.crowFlies && app.crowFlies.on) || (app.offTrail && app.offTrail.on);   // Build 144: As the Crow Flies and Off Trail Alert too   // Build 142: don't stop location another Land Nav tool is using
      if (st.startedLoc && fm && fm.on && !others) { try { fm.stop(true); } catch { } }
      st.startedLoc = false;
      if (say) toast('Backtrack off', 1800);
    }
    btn.setAttribute('aria-pressed', String(st.on));
    return st.on;
  }
  // leaving the Land Nav & Trails Map turns it off (menu-groups.js also turns it back on when you come back)
  document.addEventListener('mapthis316:map', () => setTimeout(() => { if (st.on && !onAt()) setOn(false, false); }, 0));
  // the units changed: say the distances in the new ones
  document.addEventListener('mapthis316:units', () => { if (st.on) paint(); });

  app.backtrack = { setOn, get on() { return st.on; }, get state() { return st; }, bearing, onFix, _layer: layer };
})();
