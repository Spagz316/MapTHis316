// MapTHis316 add-on: Measure (MJ, Dec 19). In the tools bar beside Point, Line and Area. Tap the map to add points:
// it shows the distance as you go. Tap the first point again (or Close Area) to close the shape, and it shows the
// area in acres and square miles (or hectares and square kilometres with Metric in Units) and the perimeter.
// Undo takes the last point back, Clear starts over, Done puts it away. All measured on the phone.
(() => {
  const app = window.mapthis316;
  const dock = document.querySelector('.dock');
  if (!app || !app.map || !dock || !window.L) return;
  const { map } = app, U = window.MT_UNITS, esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'tMeasure'; btn.setAttribute('aria-pressed', 'false'); btn.title = 'Measure distance and area';
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 17 17 3l4 4L7 21Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m7 13 2 2m1-5 2 2m1-5 2 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Measure';
  const area = document.getElementById('tArea');
  if (area && area.nextSibling) dock.insertBefore(btn, area.nextSibling); else dock.appendChild(btn);

  const bar = document.createElement('div'); bar.id = 'measBar'; bar.className = 'mt-trim'; bar.hidden = true; bar.setAttribute('aria-live', 'polite');
  bar.innerHTML = '<div class="ms-v"><b class="ms-d">Tap the Map to Start</b><small class="ms-a"></small></div><div class="ms-b"><button type="button" data-m="undo">Undo</button><button type="button" data-m="close">Close Area</button><button type="button" data-m="clear">Clear</button><button type="button" data-m="done" class="go">Done</button></div>';
  document.body.appendChild(bar);
  L.DomEvent.disableClickPropagation(bar);
  const layer = L.layerGroup();
  const st = { on: false, pts: [], closed: false };

  const R = 6371008.8, rad = Math.PI / 180;
  const pathLen = (p, closed) => { let d = 0; for (let i = 1; i < p.length; i++) d += p[i - 1].distanceTo(p[i]); if (closed && p.length > 2) d += p[p.length - 1].distanceTo(p[0]); return d; };
  function areaOf(p) {   // on the sphere, good to well under 1% for anything you'd tap out
    let s = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += (b.lng - a.lng) * rad * (2 + Math.sin(a.lat * rad) + Math.sin(b.lat * rad)); }
    return Math.abs(s * R * R / 2);
  }
  const metric = () => U && U.metric && U.metric();
  function dist(m) {
    if (metric()) return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`;
    const mi = m / 1609.344; return mi < 0.1 ? `${Math.round(m * 3.28084)} ft` : `${mi.toFixed(mi < 10 ? 2 : 1)} mi`;
  }
  function areaTxt(m2) {
    const g = n => n.toLocaleString(undefined, { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 });
    if (metric()) { const ha = m2 / 1e4, km2 = m2 / 1e6; return km2 >= 1 ? `${g(km2)} km\u00b2 (${g(ha)} ha)` : `${g(ha)} ha (${g(m2)} m\u00b2)`; }
    const ac = m2 / 4046.8564224, mi2 = m2 / 2589988.11; return mi2 >= 1 ? `${g(mi2)} sq mi (${g(ac)} acres)` : `${g(ac)} acres (${g(m2 * 10.7639)} sq ft)`;
  }
  function draw() {
    layer.clearLayers();
    const p = st.pts;
    if (p.length > 1) (st.closed ? L.polygon(p, { color: '#1a73e8', weight: 3, fillOpacity: .15, dashArray: '6 6', interactive: false, pmIgnore: true }) : L.polyline(p, { color: '#1a73e8', weight: 3, dashArray: '6 6', interactive: false, pmIgnore: true })).addTo(layer);
    p.forEach((ll, i) => L.circleMarker(ll, { radius: i === 0 ? 7 : 5, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1, pmIgnore: true, bubblingMouseEvents: false })
      .on('click', e => { L.DomEvent.stop(e); if (i === 0 && p.length > 2 && !st.closed) { st.closed = true; draw(); } }).addTo(layer));
    const d = bar.querySelector('.ms-d'), a = bar.querySelector('.ms-a');
    if (!p.length) { d.textContent = 'Tap the Map to Start'; a.textContent = ''; }
    else if (st.closed) { d.textContent = `Area ${areaTxt(areaOf(p))}`; a.textContent = `Perimeter ${dist(pathLen(p, true))} \u00b7 ${p.length} points`; }
    else { d.textContent = `Distance ${dist(pathLen(p))}`; a.textContent = p.length > 2 ? 'Tap the first point, or Close Area, for the area' : `${p.length} ${p.length === 1 ? 'point' : 'points'}`; }
    bar.querySelector('[data-m="close"]').hidden = st.closed || p.length < 3;
    bar.querySelector('[data-m="undo"]').disabled = !p.length;
  }
  function onClick(e) { if (!st.on || st.closed) return; st.pts.push(e.latlng); draw(); }
  function start() {
    if (app.stopModes) app.stopModes();
    st.on = true; st.pts = []; st.closed = false; layer.addTo(map); map.on('click', onClick);
    bar.hidden = false; btn.setAttribute('aria-pressed', 'true'); document.body.classList.add('measuring');
    map.getContainer().style.cursor = 'crosshair'; draw();
  }
  function stop() {
    st.on = false; map.off('click', onClick); map.removeLayer(layer); layer.clearLayers();
    bar.hidden = true; btn.setAttribute('aria-pressed', 'false'); document.body.classList.remove('measuring'); map.getContainer().style.cursor = '';
  }
  btn.addEventListener('click', () => st.on ? stop() : start());
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const m = b.dataset.m;
    if (m === 'undo') { if (st.closed) st.closed = false; else st.pts.pop(); draw(); }
    if (m === 'close' && st.pts.length > 2) { st.closed = true; draw(); }
    if (m === 'clear') { st.pts = []; st.closed = false; draw(); }
    if (m === 'done') stop();
  });
  document.addEventListener('mapthis316:units', () => { if (st.on) draw(); });
  // drawing a shape with Point, Line or Area puts Measure away
  map.on('pm:drawstart', () => { if (st.on) stop(); });
  const css = document.createElement('style');
  css.textContent = `#measBar { position:absolute; z-index:1001; left:50%; transform:translateX(-50%); top:calc(70px + env(safe-area-inset-top)); width:min(420px, calc(100% - 24px));
    background:var(--bg, #fff); color:var(--ink, #202124); border-radius:14px; box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3)); padding:8px 10px; display:flex; flex-direction:column; gap:6px; }
  #measBar[hidden] { display:none; } #measBar .ms-d { font-size:16px; } #measBar .ms-a { display:block; color:var(--muted, #5f6368); font-size:13px; }
  #measBar .ms-b { display:flex; gap:6px; flex-wrap:wrap; } #measBar .ms-b button { min-height:34px; padding:0 12px; border:1px solid var(--line, #dadce0); border-radius:17px; background:var(--bg, #fff); color:inherit; font-size:14px; }
  #measBar .ms-b button[hidden] { display:none; } #measBar .ms-b .go { background:#1a73e8; border-color:#1a73e8; color:#fff; font-weight:600; margin-left:auto; }
  body.measuring #searchForm { visibility:hidden; }`;
  document.head.appendChild(css);
  app.measure = { start, stop, get state() { return st; }, areaOf };
})();
