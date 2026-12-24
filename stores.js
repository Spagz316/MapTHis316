// MapTHis316 add-on: Stores (MJ, Dec 18). One switch per brand in a Stores section of the layers menu, off by default,
// on My Map and the New England Trucking Map. Each brand's stores are built ahead of time from OpenStreetMap
// (tools/build-stores.mjs on branch stores-data-build) and saved inside the map in stores/, so they need no signal and
// no busy map servers; they freshen with each app update. Add a brand: add it to tools/build-stores.mjs and to BRANDS here.
// Icons are our own drawings, no logos or lettering: Dunkin' is an orange cup with a white lid and three white swooshes,
// Home Depot an orange pin with a white hammer.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const EDGE = '#3e2723';
  const SWIRL = 'c-1.6-1.6 1.6-3.2 0-4.8s0-3 0-3';
  const CUP = `<svg width="26" height="32" viewBox="0 0 26 32" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke-linecap="round"><g stroke="${EDGE}" stroke-width="3.6"><path d="M8 9.5${SWIRL}"/><path d="M13 9.5${SWIRL}"/><path d="M18 9.5${SWIRL}"/></g><g stroke="#fff" stroke-width="1.8"><path d="M8 9.5${SWIRL}"/><path d="M13 9.5${SWIRL}"/><path d="M18 9.5${SWIRL}"/></g></g><path d="M5.2 15.5h15.6l-2 14.5H7.2Z" fill="#f57c00" stroke="${EDGE}" stroke-width="1.3" stroke-linejoin="round"/><rect x="3.6" y="11.6" width="18.8" height="4.2" rx="1.6" fill="#fff" stroke="${EDGE}" stroke-width="1.3"/></svg>`;
  const HAMMER = `<svg width="26" height="34" viewBox="0 0 28 40" xmlns="http://www.w3.org/2000/svg"><path d="M14 1C6.8 1 1 6.7 1 13.8 1 23.5 14 39 14 39s13-15.5 13-25.2C27 6.7 21.2 1 14 1z" fill="#f96302" stroke="${EDGE}" stroke-width="1.6"/><g fill="#fff" transform="rotate(-38 14 14)"><path d="M7 8.2h7.6v-.8h2.6v.8c1.8 0 3.4.9 4.3 2.4-1.3-.6-2.7-.8-4.3-.6v1.6h-2.6v-.6H7c-.8 0-1.3-.6-1.3-1.4S6.2 8.2 7 8.2z"/><rect x="14.6" y="11" width="2.6" height="11.5" rx="1.1"/></g></svg>`;
  const BRANDS = [
    { k: 'dunkin', id: 'storeDunkinBtn', name: "Dunkin'", key: 'myMapStoreDunkin', svg: CUP, size: [26, 32], anchor: [13, 31], color: '#f57c00' },
    { k: 'homedepot', id: 'storeHomeDepotBtn', name: 'Home Depot', key: 'myMapStoreHomeDepot', svg: HAMMER, size: [26, 34], anchor: [13, 33], color: '#f96302' }];
  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');
  let index = null;
  BRANDS.forEach(b => {
    b.on = store.get(b.key) === '1';
    b.icon = L.divIcon({ className: 'store-ic store-' + b.k, html: b.svg, iconSize: b.size, iconAnchor: b.anchor, popupAnchor: [0, -b.size[1] + 4] });
    const btn = document.createElement('button'); btn.type = 'button'; btn.id = b.id;
    btn.innerHTML = `<span class="aa" aria-hidden="true">${b.svg.replace(/width="\d+" height="\d+"/, 'width="20" height="24"')}</span>${esc(b.name)}<small class="mh">Every ${esc(b.name)} in New England, kept in the map so it works with no signal. Zoomed out they group into count bubbles.</small>`;
    btn.title = `${b.name} stores, saved in the map so they work with no signal`;
    btn.addEventListener('click', e => { e.stopPropagation(); setOn(b, !b.on, true); });
    const legend = menu.querySelector('#legend'); legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);
    b.btn = btn;
  });
  function popup(b, r) {
    const d = document.createElement('div'); d.className = 'pop';
    d.innerHTML = `<b></b>${r[3] ? '<p class="a"></p>' : ''}${r[5] ? '<p class="h"></p>' : ''}${r[6] ? '<p class="c"></p>' : ''}<small>From OpenStreetMap, saved in the map ${index && index.built ? '(' + esc(index.built) + ')' : ''}. Call to check hours.</small>`;
    d.querySelector('b').textContent = r[2] || b.name;
    if (r[3]) d.querySelector('.a').textContent = r[3];
    if (r[5]) d.querySelector('.h').textContent = r[5];
    if (r[6]) { const a = document.createElement('a'); a.href = 'tel:' + r[6].split(';')[0].replace(/[^\d+]/g, ''); a.textContent = r[6].split(';')[0]; d.querySelector('.c').appendChild(a); }
    if (app.openDirections) { const g = document.createElement('button'); g.type = 'button'; g.className = 'go'; g.textContent = 'Directions'; g.style.marginTop = '6px'; g.onclick = () => app.openDirections([r[0], r[1]], r[2] || b.name); d.appendChild(document.createElement('br')); d.appendChild(g); }
    return d;
  }
  async function load(b) {
    if (b.layer || b.loading) return b.loading;
    b.loading = (async () => {
      if (!index) { try { const r = await fetch('stores/index.json'); if (r.ok) index = await r.json(); } catch { } }
      const r = await fetch('stores/' + b.k + '.json'); if (!r.ok) throw new Error(String(r.status));
      const rows = await r.json();
      let group;
      try { await app.ensureCluster(); group = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45, chunkedLoading: true,
        iconCreateFunction: c => L.divIcon({ html: `<div style="background:${b.color}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc', iconSize: [40, 40] }) }); }
      catch { group = L.layerGroup(); }
      rows.forEach(row => group.addLayer(L.marker([row[0], row[1]], { icon: b.icon, title: row[2] || b.name, keyboard: false, pmIgnore: true }).bindPopup(() => popup(b, row))));
      b.layer = group; b.count = rows.length;
    })().catch(e => { b.loading = null; throw e; });
    return b.loading;
  }
  async function apply(b) {
    const show = b.on && allowed();
    b.btn.hidden = !allowed(); b.btn.setAttribute('aria-pressed', String(b.on));
    if (!show) { if (b.layer) map.removeLayer(b.layer); return; }
    try { await load(b); if (b.on && allowed()) b.layer.addTo(map); }
    catch { toast(`${b.name} stores couldn\u2019t load. Update the app to get them.`, 3500); }
  }
  function setOn(b, on, say) {
    b.on = on; store.set(b.key, on ? '1' : '0'); apply(b).then(() => { if (say) toast(on ? `${b.name} on${b.count ? ': ' + b.count.toLocaleString() + ' stores in New England' : ''}` : `${b.name} off`, 2600); });
  }
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; BRANDS.forEach(apply); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);
  const css = document.createElement('style'); css.textContent = `.store-ic { background:none; border:0; } .store-ic svg { filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.35)); }`; document.head.appendChild(css);
  BRANDS.forEach(apply);
  app.stores = { BRANDS, setOn, load, get index() { return index; } };
})();
