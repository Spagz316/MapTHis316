// MapTHis316 add-on: trucking safety switches start on, on the New England Trucking Map only (Build 130, MJ Dec 24).
// Interstate Mile Markers, State Line Alerts and Steep Downhill Warnings come on by themselves on the trucking map and
// go back off on the other maps, which keep them off to start. Once you tap one of these switches yourself, anywhere,
// it's yours: this never changes it again (only the starting choice changed).
// Kept on this phone: myMapTrkSafety (which ones you set by hand, and which ones this turned on).
(() => {
  const app = window.mapthis316;
  if (!app || !app.store) return;
  const KEY = 'myMapTrkSafety', store = app.store;
  let st = { hand: [], auto: [] }; try { st = Object.assign(st, JSON.parse(store.get(KEY) || '{}')); } catch { }
  if (!Array.isArray(st.hand)) st.hand = []; if (!Array.isArray(st.auto)) st.auto = [];   // a restored odd value can't break the switches
  const save = () => store.set(KEY, JSON.stringify(st));
  const SW = {
    mmBtn: { get: () => app.mileMarkers && app.mileMarkers.on, set: v => app.mileMarkers && app.mileMarkers.setOn(v, false) },
    stateAlertBtn: { get: () => app.stateLines && app.stateLines.alert.on, set: v => app.stateLines && app.stateLines.setAlert(v, false) },
    gradeBtn: { get: () => app.driveAids && app.driveAids.grades.on, set: v => app.driveAids && app.driveAids.setGrades(v, false) } };
  // a tap on one of them makes that switch yours; the taps the map makes for itself while switching maps (per-map.js
  // pausing and resuming layers) don't count
  let switching = false;
  if (typeof window.switchMap === 'function') { const orig = window.switchMap; window.switchMap = function () { switching = true; try { return orig.apply(this, arguments); } finally { switching = false; } }; }
  document.addEventListener('click', e => {
    if (switching) return;
    const b = e.target && e.target.closest && e.target.closest('#mmBtn, #stateAlertBtn, #gradeBtn'); if (!b) return;
    if (!st.hand.includes(b.id)) st.hand.push(b.id);
    st.auto = st.auto.filter(x => x !== b.id); save();
  }, true);
  // which of them were off on the last other map: one that's on at the trucking map but was off there (the app's own
  // truck settings can switch it on) goes back off on the other maps too (MJ: other maps keep them off)
  let offBefore = null;
  function apply() {
    const trk = (app.curMap || 'main') === 'trk';
    let changed = false;
    Object.entries(SW).forEach(([id, s]) => {
      if (st.hand.includes(id)) return;
      if (trk) {
        if (!s.get()) { s.set(true); if (!st.auto.includes(id)) { st.auto.push(id); changed = true; } }
        else if (offBefore && offBefore.has(id) && !st.auto.includes(id)) { st.auto.push(id); changed = true; }
      } else if (st.auto.includes(id)) { if (s.get()) s.set(false); st.auto = st.auto.filter(x => x !== id); changed = true; }
    });
    if (!trk) offBefore = new Set(Object.keys(SW).filter(id => !SW[id].get()));
    if (changed) save();
  }
  document.addEventListener('mapthis316:map', apply);
  apply();
  app.trkDefaults = { apply, get state() { return st; } };
})();
