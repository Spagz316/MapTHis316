// MapTHis316 add-on: Waypoints in directions (MJ, Dec 19). "Add Waypoint" puts a stop between your start and your
// destination, found by search (Photon, OpenStreetMap data) or a tap on the map. Add as many as you like; drag the
// handle to change their order, or ✕ to take one out. The route runs through them in order, with an arrival time at
// each. The list folds away under its own heading. Nothing goes to Google.
(() => {
  const app = window.mapthis316;
  const bar = document.getElementById('dirbar');
  if (!app || !app.map || !bar || !window.L) return;
  const { map } = app, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const FOLD_KEY = 'myMapWpFold';
  const d = () => app.dir;
  const layer = L.layerGroup().addTo(map);

  const box = document.createElement('div'); box.id = 'wpBox';
  box.innerHTML = `<button type="button" class="wp-h" aria-expanded="true"><span>Waypoints</span><b class="wp-n"></b><span class="wp-c" aria-hidden="true">\u25be</span></button>
    <div class="wp-b"><ol class="wp-l"></ol><button type="button" class="wp-add">+ Add Waypoint</button></div>`;
  // under the arrival line, so the arrival time and Leaving Now stay in view when the panel is half open
  const arrive = document.getElementById('arrive');
  if (arrive && arrive.nextSibling) bar.insertBefore(box, arrive.nextSibling); else bar.appendChild(box);
  const head = box.querySelector('.wp-h'), bodyEl = box.querySelector('.wp-b');
  const lists = new Set();   // the list here, and the one in the Route menu
  let folded = (app.store && app.store.get(FOLD_KEY)) === '1';

  // arrival time at each waypoint, from the picked route's legs and the departure time
  function etas() {
    const r = d().routes && d().routes[d().pick];
    if (!r || !r.legs || r.legs.length !== d().vias.length + 1) return [];
    let t = app.departAt ? app.departAt(r) : Date.now(), out = [];
    for (let i = 0; i < d().vias.length; i++) { t += r.legs[i].time * 1000; out.push(t); }
    return out;
  }
  const clock = t => { try { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: !(window.MT_UNITS && MT_UNITS.h24 && MT_UNITS.h24()) }); } catch { return ''; } };

  // Build I-1 (MJ, Dec 24): the stop list holds the waypoints and the destination, and every stop can be dragged. The stop
  // in spot 1 (the top) never has an X; every other stop has one. The destination is always the last stop: drag another
  // stop below it, or the destination up, and the stop that ends up last becomes the destination.
  const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="#d93025" aria-hidden="true"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12Zm0-9a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>';
  const stops = () => [...d().vias.map(w => ({ ll: w.ll, name: w.name })), ...(d().to ? [{ ll: [d().to.lat, d().to.lng], name: d().name, street: d().street, dest: true }] : [])];
  let quiet = false;   // the destination is changing because of a reorder: keep the stops
  function setStops(list) {
    const dir = d(), last = list[list.length - 1];
    dir.vias.length = 0; list.slice(0, -1).forEach(s => dir.vias.push({ ll: s.ll, name: s.name }));
    if (!last.dest) {
      dir.to = L.latLng(last.ll); dir.name = last.name || 'this spot'; dir.street = last.street || ''; dir.endFor = ''; dir.endLL = null;
      const t = `${dir.to.lat.toFixed(6)},${dir.to.lng.toFixed(6)}`, a = document.getElementById('dirA'), m = document.getElementById('dirM');
      if (a) a.href = `https://maps.apple.com/?daddr=${t}&dirflg=d`;
      if (m) m.href = m.href.replace(/lat=[-\d.]+&lon=[-\d.]+/, `lat=${dir.to.lat.toFixed(6)}&lon=${dir.to.lng.toFixed(6)}`);
      quiet = true; const dt = document.getElementById('dirTo'); if (dt) dt.textContent = `To ${dir.name}`;
    }
  }
  function paint() {
    const v = d().vias, e = etas();
    head.querySelector('.wp-n').textContent = v.length ? String(v.length) : '';
    head.setAttribute('aria-expanded', String(!folded));
    bodyEl.hidden = folded && v.length > 0;
    box.classList.toggle('wp-empty', !v.length);
    box.querySelector('.wp-l').hidden = !v.length;
    box.hidden = app.mode === 'transit';   // transit goes straight from start to end
    const all = stops(), many = all.length > 1;
    const html = all.map((w, i) => `<li data-i="${i}"${w.dest ? ' class="wp-dest"' : ''}>${many ? '<span class="wp-g" aria-label="Drag to reorder" title="Drag to reorder">\u2261</span>' : ''}
      <span class="wp-t">${w.dest ? PIN : `<b>${i + 1}.</b>`} ${esc(w.name || (w.dest ? 'Destination' : 'Waypoint ' + (i + 1)))}${!w.dest && e[i] ? `<small>Arrive ${esc(clock(e[i]))}</small>` : ''}</span>
      ${i > 0 ? `<button type="button" class="wp-x" aria-label="Remove ${w.dest ? 'the destination' : 'stop ' + (i + 1)}">\u2715</button>` : ''}</li>`).join('');
    lists.forEach(l => { if (!l.isConnected && l !== box.querySelector('.wp-l')) { lists.delete(l); return; } if (l.dataset.h !== html) { l.dataset.h = html; l.innerHTML = html; } });
    layer.clearLayers();
    v.forEach((w, i) => L.marker(w.ll, { icon: L.divIcon({ className: 'wp-mk', html: `<span>${i + 1}</span>`, iconSize: [24, 24] }), pmIgnore: true, title: w.name || `Waypoint ${i + 1}` }).addTo(layer));
  }
  function changed() { paint(); if (d().to && app.findRoutes) app.findRoutes(); }

  head.addEventListener('click', () => { folded = !folded; if (app.store) app.store.set(FOLD_KEY, folded ? '1' : '0'); paint(); });
  function mount(list) {
    if (lists.has(list)) return; lists.add(list);
    list.addEventListener('click', e => {
      const x = e.target.closest('.wp-x'); if (!x) return;
      const i = +x.closest('li').dataset.i, all = stops(); if (!(i > 0) || i >= all.length) return;   // spot 1 has no X
      all.splice(i, 1); setStops(all); changed();
    });
    // drag the ≡ handle up or down to reorder
    let drag = null;
    list.addEventListener('pointerdown', e => {
      const g = e.target.closest('.wp-g'); if (!g) return;
      e.preventDefault(); const li = g.closest('li');
      drag = { from: +li.dataset.i, li, y0: e.clientY, h: li.getBoundingClientRect().height || 44 };
      li.classList.add('wp-drag'); try { g.setPointerCapture(e.pointerId); } catch { }
    });
    list.addEventListener('pointermove', e => { if (drag) drag.li.style.transform = `translateY(${e.clientY - drag.y0}px)`; });
    const drop = e => {
      if (!drag) return;
      const all = stops(), n = all.length, to = Math.max(0, Math.min(n - 1, drag.from + Math.round((e.clientY - drag.y0) / drag.h)));
      drag.li.style.transform = ''; drag.li.classList.remove('wp-drag');
      const f = drag.from; drag = null;
      if (to !== f) { const [w] = all.splice(f, 1); all.splice(to, 0, w); setStops(all); changed(); }
    };
    list.addEventListener('pointerup', drop); list.addEventListener('pointercancel', drop);
    paint();
  }
  mount(box.querySelector('.wp-l'));

  // Add Waypoint: search for a place, or tap the map
  function add(ll, name) { d().vias.push({ ll: [ll.lat !== undefined ? ll.lat : ll[0], ll.lng !== undefined ? ll.lng : ll[1]], name: (name || '').slice(0, 80) || `Waypoint ${d().vias.length + 1}` }); changed(); }
  function tapMap() {
    toast('Tap the map where you want the waypoint', 3000);
    if (app.dirSheet) app.dirSheet.set('min');
    map.once('click', e => add(e.latlng, `Waypoint ${d().vias.length + 1}`));
  }
  box.querySelector('.wp-add').addEventListener('click', () => openAdd());
  async function openAdd() {
    if (!app.openDialog) { tapMap(); return; }
    let hits = [];
    const r = await app.openDialog(`<h2>Add Waypoint</h2><p>Search for a place, or tap the map instead.</p>
      <input type="search" id="wpQ" placeholder="Search a place or address" autocomplete="off"><ul id="wpHits" class="wp-hits"></ul>
      <div class="row"><button type="button" id="wpTap">Tap the Map</button><button value="cancel">Cancel</button></div>`, () => {
      const q = document.getElementById('wpQ'), ul = document.getElementById('wpHits'); let t = null;
      q.focus();
      q.addEventListener('input', () => {
        clearTimeout(t); const text = q.value.trim(); if (text.length < 3) { ul.innerHTML = ''; return; }
        t = setTimeout(async () => {
          try {
            const c = map.getCenter();
            const res = await fetch(`${app.GEO_URL || 'https://photon.komoot.io/api/'}?q=${encodeURIComponent(text)}&limit=6&lang=en&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}`);
            const j = await res.json();
            hits = (j.features || []).filter(f => f.geometry && f.geometry.type === 'Point').map(f => ({ ll: [f.geometry.coordinates[1], f.geometry.coordinates[0]], ...(app.geoLabel ? app.geoLabel(f.properties || {}) : { title: (f.properties || {}).name || 'Place', sub: '' }) }));
            ul.innerHTML = hits.length ? hits.map((h, i) => `<li><button type="button" value="hit${i}"><b>${esc(h.title)}</b><small>${esc(h.sub || '')}</small></button></li>`).join('') : '<li class="wp-none">Nothing found yet</li>';
          } catch { ul.innerHTML = '<li class="wp-none">Search isn\u2019t reachable right now. Tap The Map works offline.</li>'; }
        }, 400);
      });
      ul.addEventListener('click', e => { const b = e.target.closest('button[value^="hit"]'); if (!b) return; const dl = b.closest('dialog'); if (dl) dl.close(b.value); });
      document.getElementById('wpTap').addEventListener('click', e => { const dl = e.target.closest('dialog'); if (dl) dl.close('tap'); });
    });
    if (r === 'tap') { tapMap(); return; }
    const m = /^hit(\d+)$/.exec(r || ''); if (m && hits[+m[1]]) add(hits[+m[1]].ll, hits[+m[1]].title);
  }

  // a new destination starts with no waypoints; closing directions clears them; new routes refresh the arrival times
  let lastTo = null;
  const dirTo = document.getElementById('dirTo'), routesEl = document.getElementById('routes');
  new MutationObserver(() => { if (bar.hidden) { d().vias.length = 0; lastTo = null; paint(); } }).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
  if (dirTo) new MutationObserver(() => {
    const t = d().to, k = t ? `${t.lat},${t.lng}` : '';
    if (lastTo !== null && k !== lastTo && !quiet && !document.documentElement.classList.contains('shared-route')) d().vias.length = 0;
    quiet = false; lastTo = k; paint();
  }).observe(dirTo, { childList: true, characterData: true, subtree: true });
  if (routesEl) new MutationObserver(paint).observe(routesEl, { childList: true });
  document.addEventListener('mapthis316:units', paint);
  document.addEventListener('mapthis316:mode', paint);
  paint();

  const css = document.createElement('style');
  css.textContent = `
  #wpBox { margin:6px 0 2px; border:1px solid var(--line, #dadce0); border-radius:12px; padding:2px 8px 6px; }
  #wpBox .wp-h { display:flex; align-items:center; gap:8px; width:100%; min-height:38px; padding:0 2px; border:0; background:none; color:inherit; font:inherit; font-weight:600; text-align:left; }
  #wpBox .wp-h span:first-child { flex:1; } #wpBox .wp-n { color:var(--accent, #1a73e8); }
  #wpBox .wp-c { transition:transform .2s; color:var(--muted, #5f6368); } #wpBox .wp-h[aria-expanded="false"] .wp-c { transform:rotate(-90deg); }
  #wpBox .wp-b[hidden] { display:none; }
  #wpBox.wp-empty { border:0; padding:0; } #wpBox.wp-empty .wp-h { display:none; } #wpBox.wp-empty .wp-add { margin-top:2px; }
  .wp-l { list-style:none; margin:0; padding:0; }
  .wp-l li { display:flex; align-items:center; gap:8px; min-height:44px; border-top:1px solid var(--line, #f1f3f4); background:var(--bg, #fff); touch-action:pan-y; }
  .wp-l li.wp-drag { position:relative; z-index:2; box-shadow:0 2px 8px rgba(0,0,0,.25); border-radius:8px; }
  .wp-l .wp-g { font-size:22px; color:var(--muted, #5f6368); cursor:grab; touch-action:none; padding:0 4px; user-select:none; }
  .wp-l .wp-t { flex:1; min-width:0; font-size:14px; overflow:hidden; text-overflow:ellipsis; } .wp-l .wp-t small { display:block; color:var(--muted, #5f6368); font-size:12.5px; }
  .wp-l .wp-dest .wp-t { display:flex; align-items:center; gap:6px; } .wp-l .wp-dest .wp-t svg { flex:none; }
  .wp-l .wp-x { border:0; background:none; color:var(--muted, #5f6368); width:34px; height:34px; border-radius:17px; font-size:15px; }
  #wpBox .wp-add { margin-top:6px; min-height:36px; padding:0 12px; border:1px solid var(--line, #dadce0); border-radius:18px; background:var(--bg, #fff); color:var(--accent, #1a73e8); font-weight:600; }
  .wp-hits { list-style:none; margin:8px 0; padding:0; max-height:40vh; overflow:auto; }
  .wp-hits button { display:block; width:100%; text-align:left; padding:8px; border:0; border-bottom:1px solid var(--line, #eee); background:none; color:inherit; font:inherit; }
  .wp-hits small { display:block; color:var(--muted, #5f6368); } .wp-hits .wp-none { padding:8px; color:var(--muted, #5f6368); }
  .wp-mk span { display:grid; place-items:center; width:24px; height:24px; border-radius:50%; background:#e8710a; color:#fff; font:700 12px/1 system-ui, sans-serif; border:2px solid #fff; box-shadow:0 1px 3px rgba(0,0,0,.4); }
  body.dark .wp-l li { background:var(--bg, #202124); }`;
  document.head.appendChild(css);
  app.waypoints = { add, openAdd, mount, get list() { return d().vias; }, paint };
})();
