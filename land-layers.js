// MapTHis316 add-on (Build 144, Build F-1): two map layers for the Land Nav & Trails Map only, in Layers > Land Nav &
// Trails > Terrain. Both are off to start and remembered on this phone.
// - Topographic Map (myMapUsgsTopo): the US government topo map (USGS, The National Map), with contour lines, trails and
//   place names. Public domain, free, no key, nothing from Google. United States only. It is a full map drawn over the
//   base map in its own pane (255), under your trails, lines, pins and breadcrumbs. Tiles go up to zoom 16 and are
//   enlarged past that, up to 19.
// - Federal Lands (myMapFedLands): land managed by federal agencies (BLM, Forest Service, National Park Service, Fish &
//   Wildlife and others), from the Bureau of Land Management's Surface Management Agency map (U.S. government, no key).
//   Drawn as a see-through underlayer (45%) in its own pane (270): above the base map and the Topographic Map, below
//   your trails, lines, pins and labels. A small colour key sits under the switch. Not exact property lines.
// Battery and data: tiles load only while a switch is on and you're on this map; the browser caches them. Nothing runs
// in the background. Leaving the map takes both layers away; coming back puts them back as you left them.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const onAt = () => (app.curMap || 'main') === 'at';
  const pane = (n, z) => { if (!map.getPane(n)) { const p = map.createPane(n); p.style.zIndex = z; p.style.pointerEvents = 'none'; } return n; };
  const TOPO_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';
  const FED_URL = 'https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_Cached_without_PriUnk/MapServer/tile/{z}/{y}/{x}';
  const topoLayer = L.tileLayer(TOPO_URL, { pane: pane('usgsTopo', 255), maxZoom: 19, maxNativeZoom: 16, minZoom: 3, updateWhenIdle: true, keepBuffer: 1,
    attribution: 'Map services and data available from U.S. Geological Survey, National Geospatial Program.' });
  const fedLayer = L.tileLayer(FED_URL, { pane: pane('fedLands', 270), opacity: 0.45, maxZoom: 19, maxNativeZoom: 14, minZoom: 3, updateWhenIdle: true, keepBuffer: 1,
    attribution: 'Federal lands: Bureau of Land Management.' });

  // the main agencies, in the colours the Surface Management Agency map draws them (standard SMA colours)
  const FED_KEY = [   // colours read from the BLM service's own legend (Dec 30)
    ['#fee679', 'Bureau of Land Management'],
    ['#ffffb3', 'Bureau of Reclamation'],
    ['#fbb4ce', 'Department of Defense'],
    ['#7fcca7', 'Fish & Wildlife Service'],
    ['#ccebc5', 'Forest Service'],
    ['#8fb5be', 'Local Land'],
    ['#cabddc', 'National Park Service'],
    ['#e4c49f', 'Other Federal Land'],
    ['#b3e3ee', 'State Land'],
    ['#fdb46c', 'Tribal Land']];

  function makeBtn(id, label, title, ico) {
    const b = document.createElement('button');
    b.type = 'button'; b.id = id; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22">${ico}</svg></span>${label}`;
    b.title = title;
    const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(b, lg) : menu.appendChild(b);
    return b;
  }
  const topoBtn = makeBtn('usgsTopoBtn', 'Topographic Map', 'The US government topo map, with contour lines, trails and place names',
    '<rect x="2" y="3" width="20" height="18" rx="2" fill="#f1ead2" stroke="#8d6e63" stroke-width="1.4"/><path d="M5 16c3-4 5-1 7-4s5-3 7-1" fill="none" stroke="#a1887f" stroke-width="1.3"/><path d="M5 12c2-3 4-1 6-3s4-3 7-2" fill="none" stroke="#a1887f" stroke-width="1.1"/><path d="M4 19c4-2 7 0 11-2" fill="none" stroke="#1565c0" stroke-width="1.3"/>');
  const fedBtn = makeBtn('fedLandsBtn', 'Federal Lands', 'Shades land managed by federal agencies, like national forests and BLM land',
    '<rect x="2" y="3" width="9" height="9" rx="1.5" fill="#fee67a" stroke="#9e8a2a" stroke-width="1"/><rect x="13" y="3" width="9" height="9" rx="1.5" fill="#ccebc5" stroke="#4e8a4e" stroke-width="1"/><rect x="2" y="13" width="9" height="8" rx="1.5" fill="#cabdde" stroke="#6a5a8e" stroke-width="1"/><rect x="13" y="13" width="9" height="8" rx="1.5" fill="#7fcca7" stroke="#2e7d5b" stroke-width="1"/>');
  // the colour key right under the Federal Lands switch, like the Boundary Lines key
  const key = document.createElement('div');
  key.className = 'legend fed-key'; key.dataset.lgAfter = 'fedLandsBtn'; key.hidden = true;
  key.innerHTML = '<div class="lg-hd">Federal Lands Key</div>' + FED_KEY.map(([c, n]) => `<div><svg viewBox="0 0 34 10" aria-hidden="true"><rect x="2" y="1.5" width="30" height="7" rx="1.5" fill="${c}" stroke="#5f6368" stroke-width="1"/></svg><span>${n}</span></div>`).join('')
    + '<p>Shading only, not exact property lines. Check local rules before you go.</p>';
  fedBtn.after(key);

  const css = document.createElement('style');
  css.textContent = `
  body.dark:not(.base-satellite) .leaflet-usgsTopo-pane { filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9) saturate(.55); }   /* night: like the base map */
  body.dark .leaflet-fedLands-pane { opacity:.8; }
  .layers .legend.fed-key p { color:var(--muted, #5f6368); }`;
  document.head.appendChild(css);

  const st = { topo: store.get('myMapUsgsTopo') === '1', fed: store.get('myMapFedLands') === '1' };
  function apply() {
    const here = onAt(), t = st.topo && here, f = st.fed && here;
    if (t && !map.hasLayer(topoLayer)) topoLayer.addTo(map); if (!t && map.hasLayer(topoLayer)) map.removeLayer(topoLayer);
    if (f && !map.hasLayer(fedLayer)) fedLayer.addTo(map); if (!f && map.hasLayer(fedLayer)) map.removeLayer(fedLayer);
    topoBtn.setAttribute('aria-pressed', String(st.topo)); fedBtn.setAttribute('aria-pressed', String(st.fed));
    if (topoBtn.hidden === here) topoBtn.hidden = !here; if (fedBtn.hidden === here) fedBtn.hidden = !here;
    const kh = !(st.fed && here); if (key.hidden !== kh) key.hidden = kh;
  }
  function setTopo(v, say) {
    st.topo = !!v; store.set('myMapUsgsTopo', st.topo ? '1' : '0'); apply();
    if (say) toast(st.topo ? 'Topographic Map on (United States only)' : 'Topographic Map off', 2400);
  }
  function setFed(v, say) {
    st.fed = !!v; store.set('myMapFedLands', st.fed ? '1' : '0'); apply();
    if (say) toast(st.fed ? 'Federal Lands on. Shading only, not exact property lines.' : 'Federal Lands off', 2800);
  }
  topoBtn.addEventListener('click', e => { e.stopPropagation(); setTopo(!st.topo, true); });
  fedBtn.addEventListener('click', e => { e.stopPropagation(); setFed(!st.fed, true); });
  document.addEventListener('mapthis316:map', () => setTimeout(apply, 0));
  apply();
  app.landLayers = { setTopo, setFed, topoLayer, fedLayer, key, FED_KEY, get topo() { return st.topo; }, get fed() { return st.fed; } };
})();
