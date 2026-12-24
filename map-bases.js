// MapTHis316 add-on: which map style each saved map opens with (Build 130, MJ Dec 24).
// - Land Nav & Trails Map opens on Terrain, unless you picked another style while on that map (then it keeps yours).
// - New England Trucking Map keeps the Truck style if you picked it there; Truck never shows on the other maps.
// - My Map and Materials Suppliers (and the trucking map without Truck) share one style as before: the one you
//   picked last on any of them.
// Only the style changes; gas prices, car miles and everything else stay as they are. Kept on this phone in
// myMapBaseMaps, so Back up / Restore includes it.
(() => {
  const app = window.mapthis316;
  if (!app || !app.bases || typeof app.setBase !== 'function') return;
  const KEY = 'myMapBaseMaps', store = app.store;
  let m = {}; try { m = JSON.parse(store.get(KEY) || '{}') || {}; } catch { m = {}; }
  const ok = n => !!(n && Object.prototype.hasOwnProperty.call(app.bases, n));
  // the first time: the style in use now is the shared one (unless it's Terrain only because Land Nav was open)
  if (!ok(m.other) || m.other === 'truck') {
    const now = app.baseName;
    m.other = ok(now) && now !== 'truck' && !(now === 'terrain' && app.curMap === 'at') ? now : 'street';
    store.set(KEY, JSON.stringify(m));
  }
  const save = () => store.set(KEY, JSON.stringify(m));
  function want(id) {
    if (id === 'at') return ok(m.at) && m.at !== 'truck' ? m.at : 'terrain';
    if (id === 'trk' && m.trkTruck && ok('truck')) return 'truck';
    return ok(m.other) ? m.other : 'street';
  }
  function apply() {
    const w = want(app.curMap || 'main');
    if (ok(w) && app.baseName !== w) app.setBase(w);
  }
  // a style picked by hand is remembered for the map you're on
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('.lmenu [data-base]'); if (!b || !ok(b.dataset.base)) return;
    const name = b.dataset.base, id = app.curMap || 'main';
    if (id === 'at') m.at = name;
    else { if (id === 'trk') m.trkTruck = name === 'truck'; if (name !== 'truck') m.other = name; }
    save();
  }, true);
  document.addEventListener('mapthis316:map', apply);
  apply();
  app.mapBases = { want, apply, get memory() { return m; } };
})();
