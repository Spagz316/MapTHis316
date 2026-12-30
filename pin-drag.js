// MapTHis316 add-on (Build 140, plan Build A-2): Draggable Pins.
// - Your own pins (saved places on any map, and the dropped pin from a search, a shared link or pressing and holding the
//   map) move by press-and-hold, then drag. A quick swipe still pans the map: the pin only comes loose after a hold of
//   about half a second, when it lifts a little (and the phone gives a short buzz where it can).
// - Where you drop it, the address is looked up again (the map's own Photon address lookup, OpenStreetMap; no Google) and
//   the saved place updates: its town and state for Group By, and its notes when they were only the old coordinates or
//   the old address. An Undo box puts it back where it was, as it was, for 6 seconds.
// - Store pins and layer pins (hospitals, truck stops, cameras and the rest) are not yours, so they never move.
// Battery: nothing runs until a finger goes down on one of your pins; no timers or polling otherwise.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L || !app.drawn) return;
  const map = app.map, drawn = app.drawn, toast = app.toast || (() => { });
  const HOLD_MS = 500, TOL = 8, UNDO_MS = 6000;
  const css = document.createElement('style');
  css.textContent = `
  .leaflet-marker-icon.pin-lift { z-index:100000 !important; cursor:grabbing; }
  .leaflet-marker-icon.pin-lift > *, .leaflet-marker-icon.pin-settle > * { transition:transform .15s ease, filter .15s ease; }   /* only the pin being held animates; other marker labels (grid, 3D) turn at once */
  .leaflet-marker-icon.pin-lift > * { transform:translateY(-10px) scale(1.18); transform-origin:50% 100%; filter:drop-shadow(0 9px 6px rgba(0,0,0,.38)); }
  #pinUndo { position:absolute; z-index:1004; left:50%; bottom:calc(96px + env(safe-area-inset-bottom)); transform:translateX(-50%); display:flex; align-items:center; gap:10px;
    max-width:calc(100% - 32px); padding:8px 8px 8px 14px; border:2px solid #1a73e8; border-radius:14px; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:var(--shadow, 0 2px 8px rgba(0,0,0,.3)); font:14px/1.3 system-ui, sans-serif; }
  #pinUndo[hidden] { display:none; }
  #pinUndo span { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #pinUndo button { flex:none; min-height:36px; padding:0 16px; border:2px solid #1a73e8; border-radius:18px; background:#1a73e8; color:#fff; font:600 14px/1 system-ui, sans-serif; }
  body.dark #pinUndo { border-color:#8ab4f8; }`;
  document.head.appendChild(css);

  // ---------- the Undo box ----------
  const box = document.createElement('div'); box.id = 'pinUndo'; box.hidden = true; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
  box.innerHTML = '<span></span><button type="button">Undo</button>';
  document.body.appendChild(box);
  let undoFn = null, undoT = 0;
  function showUndo(text, fn) {
    undoFn = fn; box.querySelector('span').textContent = text; box.hidden = false;
    clearTimeout(undoT); undoT = setTimeout(hideUndo, UNDO_MS);
  }
  function setUndoText(text) { if (!box.hidden) box.querySelector('span').textContent = text; }
  function hideUndo() { clearTimeout(undoT); box.hidden = true; undoFn = null; }
  box.querySelector('button').onclick = () => { const f = undoFn; hideUndo(); if (f) f(); };

  // ---------- which pins move: yours only ----------
  function pinAt(target) {
    const icon = target && target.closest && target.closest('.leaflet-marker-icon'); if (!icon) return null;
    let hit = null;
    drawn.eachLayer(l => { if (!hit && l instanceof L.Marker && l.getElement && l.getElement() === icon) hit = l; });
    if (hit) return { m: hit, saved: true, el: icon };
    const t = app.tempMarker;
    if (t && map.hasLayer(t) && t.getElement && t.getElement() === icon) return { m: t, saved: false, el: icon };
    return null;
  }
  const busy = () => { const pm = map.pm; try { return !!(pm && ((pm.globalDrawModeEnabled && pm.globalDrawModeEnabled()) || pm.globalEditModeEnabled() || pm.globalRemovalModeEnabled() || (pm.globalDragModeEnabled && pm.globalDragModeEnabled()))); } catch { return false; } };

  // ---------- press, hold, drag ----------
  let st = null, swallowUntil = 0, pointers = 0;
  const cpt = e => map.mouseEventToContainerPoint(e);
  function end() {
    if (!st) return;
    clearTimeout(st.t);
    st.el.classList.remove('pin-lift');
    if (st.reDrag) map.dragging.enable();
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('pointercancel', cancel, true);
    st = null;
  }
  function arm() {
    if (!st) return;
    st.armed = true;
    if (map.dragging.enabled()) { map.dragging.disable(); st.reDrag = true; }   // the map stops panning; the pin follows the finger
    st.el.classList.add('pin-lift');
    map.closePopup();
    st.off = map.latLngToContainerPoint(st.m.getLatLng()).subtract(st.p0);
    try { if (navigator.vibrate) navigator.vibrate(12); } catch { }
  }
  function down(e) {
    pointers++;
    if (st) { if (!st.armed) end(); return; }   // a second finger (pinch zoom) is never a drag
    if (pointers > 1 || (e.pointerType === 'mouse' && e.button !== 0) || busy()) return;
    const hit = pinAt(e.target); if (!hit) return;
    st = { ...hit, id: e.pointerId, p0: cpt(e), from: L.latLng(hit.m.getLatLng()), armed: false, moved: false, reDrag: false };
    st.t = setTimeout(arm, HOLD_MS);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel, true);
  }
  function move(e) {
    if (!st || e.pointerId !== st.id) return;
    const p = cpt(e);
    if (!st.armed) { if (p.distanceTo(st.p0) > TOL) end(); return; }   // moved before the hold: an ordinary pan
    e.preventDefault(); e.stopPropagation();
    if (p.distanceTo(st.p0) > 3) st.moved = true;
    st.m.setLatLng(map.containerPointToLatLng(p.add(st.off)));
  }
  function up(e) {
    if (!st || e.pointerId !== st.id) return;
    const s = st, moved = s.armed && s.moved;
    if (s.armed) { e.preventDefault(); e.stopPropagation(); }
    end();
    if (moved) { swallowUntil = Date.now() + 450; dropped(s); }
  }
  function cancel(e) {
    if (!st || e.pointerId !== st.id) return;
    const s = st; end();
    if (s.armed && s.moved) s.m.setLatLng(s.from);   // the phone took the touch away: the pin goes back
  }
  const ctr = map.getContainer();
  ctr.addEventListener('pointerdown', down, true);
  const lift = () => { pointers = Math.max(0, pointers - 1); };
  document.addEventListener('pointerup', lift, true); document.addEventListener('pointercancel', lift, true);
  // the tap that ends a drag doesn't open the pin's card, and a long hold doesn't drop a new pin
  // a click means the press is over: a hold still waiting to arm is dropped, so it can't close the card that tap just opened
  document.addEventListener('click', () => { if (st && !st.armed) end(); pointers = 0; }, true);
  document.addEventListener('click', e => { if (Date.now() < swallowUntil && ctr.contains(e.target)) { e.preventDefault(); e.stopPropagation(); swallowUntil = 0; } }, true);
  ctr.addEventListener('contextmenu', e => { if ((st && st.armed) || Date.now() < swallowUntil) { e.preventDefault(); e.stopPropagation(); } }, true);

  // ---------- after the drop ----------
  const near = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lng - b.lng) < 1e-9;
  const fmt = ll => (app.fmtLL ? app.fmtLL(ll) : `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`);
  const look = ll => (app.lookupAddr ? app.lookupAddr(ll) : Promise.resolve(null));
  const ghost = () => { const pv = app.privacy; try { return !!(pv && pv.ghost && pv.ghost()); } catch { return false; } };
  function dropped(s) {
    const to = L.latLng(s.m.getLatLng());
    if (s.saved) movedSaved(s.m, s.from, to); else movedTemp(s.m, s.from, to);
  }
  function movedSaved(m, from, to) {
    const p = m.feature && m.feature.properties; if (!p) return;
    const before = JSON.parse(JSON.stringify(p));
    app.save();
    let undone = false;
    showUndo('Pin Moved', () => {
      undone = true;
      if (!drawn.hasLayer(m)) { toast('That pin was deleted', 1800); return; }
      m.setLatLng(from);
      Object.keys(p).forEach(k => delete p[k]); Object.assign(p, before);
      app.save(); toast('Pin put back', 1600);
    });
    if (ghost()) return;   // Ghost Mode: no address lookups leave the phone
    Promise.all([look(from), look(to)]).then(([was, res]) => {
      if (undone || !drawn.hasLayer(m) || !near(m.getLatLng(), to)) return;
      const oldAuto = !p.desc || p.desc === fmt(from) || (was && was.addr && p.desc === was.addr);
      if (oldAuto) p.desc = (res && res.addr) || fmt(to);
      if (res && res.town) p.addrTown = res.town; else delete p.addrTown;
      if (res && res.state) p.addrState = res.state; else delete p.addrState;
      app.save();
      if (!undone) setUndoText(res && res.addr ? `Pin Moved to ${res.addr}` : 'Pin Moved');
    });
  }
  function movedTemp(m, from, to) {
    const was = m._mt || { name: 'Dropped pin', sub: '', saveDesc: '' };
    // a moved pin is no longer the place it was found as, so it becomes a dropped pin at the new spot, address and all
    app.tempPin(to, 'Dropped pin', '', map.getZoom(), fmt(to), true);
    showUndo('Pin Moved', () => {
      if (!app.tempMarker) return;
      app.tempPin(from, was.name, was.sub, map.getZoom(), was.saveDesc, true);
      toast('Pin put back', 1600);
    });
    if (!ghost()) look(to).then(res => { if (res && res.addr && app.tempMarker && near(app.tempMarker.getLatLng(), to)) setUndoText(`Pin Moved to ${res.addr}`); });
  }
  app.pinDrag = { HOLD_MS, get dragging() { return !!(st && st.armed); }, hideUndo };
})();
