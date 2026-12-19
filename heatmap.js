// MapTHis316 add-on: Heat Map (MJ, Dec 19). A switch in the layers menu's My Travels section, beside Explored Map:
// where you've driven most glows warmer, from your breadcrumb trail, your Trip Log trips and your recordings.
// Worked out and drawn on the phone; nothing is sent anywhere. It only redraws when you switch it on or the map moves.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const { map } = app, store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapHeat';
  let on = false, pts = [];

  // every place you've been, about every 120 m along each line
  function gather() {
    const lines = [];
    try { const c = app.crumbs && app.crumbs.cr; if (c && c.segs) c.segs.forEach(s => lines.push(s)); } catch { }
    try { const db = JSON.parse(store.get('myMapTrips') || 'null'); (db && db.trips || []).forEach(t => { if (Array.isArray(t.path)) lines.push(t.path.map(p => Array.isArray(p) ? p : [p.lat, p.lng])); }); } catch { }
    try { app.drawn.eachLayer(l => { const p = l.feature && l.feature.properties || {}; if (l instanceof L.Polyline && !(l instanceof L.Polygon) && (p.activity || /^Track /.test(p.name || ''))) lines.push(l.getLatLngs().flat(Infinity).map(q => [q.lat, q.lng])); }); } catch { }
    const out = [];
    lines.forEach(s => {
      for (let i = 0; i < s.length; i++) {
        const a = s[i]; if (!a || !isFinite(a[0])) continue;
        out.push(a);
        const b = s[i + 1]; if (!b) continue;
        const d = L.latLng(a).distanceTo(b), n = Math.min(40, Math.floor(d / 120));
        for (let k = 1; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      }
    });
    return out;
  }
  // colour ramp: blue, green, yellow, red
  const ramp = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 1; const g = c.getContext('2d'); if (!g) return new Uint8ClampedArray(1024); const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0.15, '#2962ff'); gr.addColorStop(0.45, '#00c853'); gr.addColorStop(0.7, '#ffd600'); gr.addColorStop(1, '#d50000'); g.fillStyle = gr; g.fillRect(0, 0, 256, 1); return g.getImageData(0, 0, 256, 1).data; })();
  const Heat = L.GridLayer.extend({
    createTile(coords) {
      const t = document.createElement('canvas'), size = this.getTileSize(); t.width = size.x; t.height = size.y;
      const z = coords.z, r = Math.max(6, Math.min(18, 3 + z)), pad = r * 2;
      const nw = coords.scaleBy(size), g = t.getContext('2d');
      const b0 = map.unproject(nw.subtract([pad, pad]), z), b1 = map.unproject(nw.add(size).add([pad, pad]), z);
      const s = Math.min(b0.lat, b1.lat), n = Math.max(b0.lat, b1.lat), w = Math.min(b0.lng, b1.lng), e = Math.max(b0.lng, b1.lng);
      let any = false;
      for (const p of pts) {
        if (p[0] < s || p[0] > n || p[1] < w || p[1] > e) continue;
        const q = map.project(p, z).subtract(nw);
        const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(q.x - r, q.y - r, r * 2, r * 2); any = true;
      }
      if (any) {
        const img = g.getImageData(0, 0, size.x, size.y), d = img.data;
        for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (!a) continue; const j = a * 4; d[i] = ramp[j]; d[i + 1] = ramp[j + 1]; d[i + 2] = ramp[j + 2]; d[i + 3] = Math.min(220, 60 + a); }
        g.putImageData(img, 0, 0);
      }
      return t;
    }
  });
  map.createPane('heat').style.zIndex = 380; map.getPane('heat').style.pointerEvents = 'none';
  const layer = new Heat({ pane: 'heat', opacity: .85 });
  function setOn(v, say) {
    on = v; store.set(KEY, on ? '1' : '0');
    if (on) {
      pts = gather();
      if (!pts.length) { on = false; store.set(KEY, '0'); if (say) toast('No travels saved yet. Turn on Breadcrumbs, log a trip or record one, and it fills in.', 4200); }
      else { layer.redraw(); layer.addTo(map); if (say) toast(`Heat Map on: ${pts.length.toLocaleString()} spots from your travels`, 2600); }
    } else map.removeLayer(layer);
    btn.setAttribute('aria-pressed', String(on));
  }
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'heatBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="9" fill="#2962ff" opacity=".35"/><circle cx="12" cy="12" r="6" fill="#ffd600" opacity=".7"/><circle cx="12" cy="12" r="3" fill="#d50000"/></svg></span>Heat Map';
  btn.title = 'Where you drive most glows warmer';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!on, true); });
  const anchor = menu.querySelector('#exploredSetBtn') || menu.querySelector('#exploredBtn');
  if (anchor) anchor.after(btn); else menu.appendChild(btn);
  if (store.get(KEY) === '1') setTimeout(() => setOn(true, false), 1500);
  app.heat = { setOn, gather, get on() { return on; } };
})();
