// MapTHis316 add-on: Hillshade (MJ, Dec 19). Shaded relief over any map style, so hills and valleys stand out without
// changing anything else. A switch in Layers > Map Style, on every map; off by default, remembered in myMapHillshade.
// - Elevation comes from the open Terrain Tiles on AWS (Mapzen's Terrarium tiles, built from SRTM, USGS 3DEP and other
//   public data; free, no key, nothing from Google). The shading is worked out on the phone from those heights.
// - Battery: tiles are only fetched while the switch is on, the browser caches them, and nothing runs in the background.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapHillshade', SRC = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  let on = store.get(KEY) === '1';
  if (!map.getPane('hillshade')) { const p = map.createPane('hillshade'); p.style.zIndex = 260; p.style.pointerEvents = 'none'; }

  // light from the north-west, 45 degrees up, as maps usually draw it
  const AZ = 315 * Math.PI / 180, ALT = 45 * Math.PI / 180, ZEN = Math.PI / 2 - ALT;
  function shade(img, z, y) {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const src = g.getImageData(0, 0, n, n), d = src.data, h = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    // metres per pixel at this tile's latitude; low zooms get a little extra lift so ranges still read
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / Math.pow(2, z))));
    const mpp = 156543.03 * Math.cos(lat) / Math.pow(2, z), lift = z < 9 ? 2.2 : z < 12 ? 1.5 : 1.1;
    const out = g.createImageData(n, n), o = out.data;
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      const at = (rr, qq) => h[Math.min(n - 1, Math.max(0, rr)) * n + Math.min(n - 1, Math.max(0, qq))];
      const dzdx = ((at(r - 1, q + 1) + 2 * at(r, q + 1) + at(r + 1, q + 1)) - (at(r - 1, q - 1) + 2 * at(r, q - 1) + at(r + 1, q - 1))) / (8 * mpp) * lift;
      const dzdy = ((at(r + 1, q - 1) + 2 * at(r + 1, q) + at(r + 1, q + 1)) - (at(r - 1, q - 1) + 2 * at(r - 1, q) + at(r - 1, q + 1))) / (8 * mpp) * lift;
      const slope = Math.atan(Math.hypot(dzdx, dzdy)), aspect = Math.atan2(dzdy, -dzdx);
      let v = Math.cos(ZEN) * Math.cos(slope) + Math.sin(ZEN) * Math.sin(slope) * Math.cos(AZ - aspect);   // 0 dark to 1 lit
      v = Math.max(0, Math.min(1, v));
      const k = (r * n + q) * 4, flat = Math.cos(ZEN);
      if (v < flat) { o[k] = o[k + 1] = o[k + 2] = 20; o[k + 3] = Math.round((flat - v) / flat * 150); }      // shadow side
      else { o[k] = o[k + 1] = o[k + 2] = 255; o[k + 3] = Math.round((v - flat) / (1 - flat) * 70); }        // sunny side
    }
    g.putImageData(out, 0, 0);
    return c;
  }
  const Hill = L.GridLayer.extend({
    createTile(coords, done) {
      const tile = document.createElement('canvas'); tile.width = tile.height = 256;
      const z = Math.min(coords.z, 15), f = Math.pow(2, coords.z - z);       // past zoom 15 the same heights are enlarged
      const x = Math.floor(coords.x / f), y = Math.floor(coords.y / f), sx = (coords.x % f) * 256 / f, sy = (coords.y % f) * 256 / f;
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { try { const s = shade(img, z, y); const g = tile.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(s, sx, sy, 256 / f, 256 / f, 0, 0, 256, 256); done(null, tile); } catch (e) { done(e, tile); } };
      img.onerror = () => done(null, tile);
      img.src = L.Util.template(SRC, { z, x, y });
      return tile;
    }
  });
  const layer = new Hill({ pane: 'hillshade', maxZoom: 20, minZoom: 3, updateWhenIdle: true, keepBuffer: 1,
    attribution: 'Hillshade from <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a> (Mapzen, SRTM, USGS 3DEP and others)' });

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'hillBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 20 9 7l4 6 3-4 6 11Z" fill="#9e9e9e"/><path d="M9 7l4 6-6 7H2Z" fill="#455a64"/><path d="M16 9l6 11h-5l-4-7Z" fill="#616161"/></svg></span>Hillshade';
  btn.title = 'Shaded relief so hills and valleys stand out, over any map style';
  btn.addEventListener('click', e => { e.stopPropagation(); set(!on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);
  function set(v, say) {
    on = v; store.set(KEY, v ? '1' : '0'); btn.setAttribute('aria-pressed', String(v));
    if (v) layer.addTo(map); else layer.remove();
    if (say) toast(v ? 'Hillshade on' : 'Hillshade off', 1800);
  }
  set(on, false);
  app.hillshade = { set, get on() { return on; }, shade };
})();
