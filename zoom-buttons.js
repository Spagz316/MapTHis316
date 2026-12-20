// MapTHis316 add-on: Zoom pill (MJ, Dec 18, redone Dec 19). One tidy column bottom right with the + and - zoom
// buttons and a Recentre button under them, in the same blue trim as the menus.
// - Zoom Buttons switch in More > Settings (moved from Layers, Dec 19). Off by default on phones, since you can pinch;
//   remembered in myMapZoomBtns. On a computer + and - always show.
// - Recentre shows only once you've moved the map away from your spot (or, while driving, away from the drive view),
//   whatever the switch says. Tap it to follow you again; while driving it goes back to the drive view.
// - While driving with Clean Screen on, + and - hide with everything else; Recentre still shows when it's needed.
// Battery: no timers or GPS of its own; it only checks after the map moves.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), KEY = 'myMapZoomBtns';
  let on = store.get(KEY) === '1';

  const css = document.createElement('style');
  css.textContent = `
  .leaflet-control-zoom { display:none !important; }
  #zoomPill { position:absolute; z-index:1001; right:12px; bottom:var(--zp-b, calc(24px + env(safe-area-inset-bottom))); display:flex; flex-direction:column;
    background:var(--bg, #fff); border:2px solid #1a73e8; border-radius:24px; box-shadow:0 1px 6px rgba(0,0,0,.25); overflow:hidden; }
  #zoomPill[hidden], #zoomPill .zp-z[hidden], #zoomPill #zpRe[hidden] { display:none; }
  #zoomPill .zp-z { display:flex; flex-direction:column; }
  #zoomPill button { width:46px; height:46px; border:0; background:none; color:var(--ink, #202124); display:grid; place-items:center; padding:0; cursor:pointer; }
  #zoomPill .zp-z button + button, #zoomPill .zp-z:not([hidden]) + #zpRe { border-top:1px solid var(--line, #dadce0); }
  #zoomPill svg { width:22px; height:22px; }
  #zoomPill #zpRe { color:#1a73e8; }
  body.dark #zoomPill { border-color:#8ab4f8; } body.dark #zoomPill #zpRe { color:#8ab4f8; }
  body.hivis #zoomPill { border-color:#000; }`;
  document.head.appendChild(css);

  const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${d}</svg>`;
  const pill = document.createElement('div');
  pill.id = 'zoomPill'; pill.className = 'zoom-btns'; pill.setAttribute('role', 'group'); pill.setAttribute('aria-label', 'Zoom and recentre');
  pill.innerHTML = `<div class="zp-z"><button type="button" id="zpIn" aria-label="Zoom in" title="Zoom in">${ico('<path d="M12 5v14M5 12h14"/>')}</button>`
    + `<button type="button" id="zpOut" aria-label="Zoom out" title="Zoom out">${ico('<path d="M5 12h14"/>')}</button></div>`
    + `<button type="button" id="zpRe" aria-label="Recentre on you" title="Recentre on you" hidden>${ico('<path d="M12 3 5 20l7-4 7 4Z" fill="currentColor" fill-opacity=".18" stroke-linejoin="round"/>')}</button>`;
  document.body.appendChild(pill);
  const zz = pill.querySelector('.zp-z'), re = pill.querySelector('#zpRe');
  pill.querySelector('#zpIn').onclick = e => { e.stopPropagation(); map.zoomIn(); };
  pill.querySelector('#zpOut').onclick = e => { e.stopPropagation(); map.zoomOut(); };
  re.onclick = e => {
    e.stopPropagation();
    if (app.nav && app.nav.on) app.nav.resume();
    else { const b = document.getElementById('locate'); if (b) b.click(); }
    setTimeout(paint, 900);
  };

  const coarse = matchMedia('(pointer: coarse)');
  const bodyHas = c => document.body.classList.contains(c);
  function needRe() {
    const nav = app.nav;
    if (nav && nav.on) return !!(nav.state.over || !nav.state.autoZ || (app.followMe && app.followMe.on && !app.followMe.following));
    return !!(app.followMe && app.followMe.on && !app.followMe.following);
  }
  // sit just above whatever is along the bottom right (speedometer, the driving bar)
  function place() {
    let low = innerHeight;
    ['spWrap', 'navBot', 'dieselChip'].forEach(id => { const el = document.getElementById(id); if (el && el.offsetParent) { const r = el.getBoundingClientRect(); if (r.height && r.right > innerWidth - 80) low = Math.min(low, r.top); } });
    const v = low < innerHeight ? `${Math.round(innerHeight - low + 10)}px` : '';
    if (pill.style.getPropertyValue('--zp-b') !== v) pill.style.setProperty('--zp-b', v);
  }
  function paint() {
    const driveTidy = bodyHas('cs-drive') && !bodyHas('cs-peek');
    const showZ = !driveTidy && (on || !coarse.matches);
    const showR = needRe();
    const inDir = bodyHas('directions') && !bodyHas('navigating');
    if (zz.hidden !== !showZ) zz.hidden = !showZ;
    if (re.hidden !== !showR) re.hidden = !showR;
    const hide = inDir || (!showZ && !showR);
    if (pill.hidden !== hide) pill.hidden = hide;
    if (!hide) place();
  }
  map.on('moveend zoomend dragend', paint);
  document.getElementById('locate')?.addEventListener('click', () => setTimeout(paint, 900));
  new MutationObserver(paint).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  { const fc = document.getElementById('dieselChip'); if (fc) new MutationObserver(paint).observe(fc, { attributes: true, attributeFilter: ['hidden'] }); }   // the fuel pill in the corner when the speedometer is off
  addEventListener('resize', paint);
  if (coarse.addEventListener) coarse.addEventListener('change', paint);

  // ---------- the switch, in More > Settings ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'zoomBtnsBtn'; btn.setAttribute('role', 'switch');
  function paintBtn() {
    btn.setAttribute('aria-checked', String(on));
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M9.5 7.5h5M12 5v5M9.5 16.5h5"/></svg>Zoom Buttons'
      + `<small class="mh">${on ? 'On: the + and - buttons stay on screen, above Recentre.' : 'Off: pinch to zoom. Recentre still shows when you move away from your spot.'}</small>`;
  }
  btn.addEventListener('click', e => { e.stopPropagation(); set(!on, true); });
  function set(v, say) {
    on = v; store.set(KEY, v ? '1' : '0');
    document.body.classList.toggle('zb-on', v); paintBtn(); paint();
    if (say) toast(v ? 'Zoom buttons on' : 'Zoom buttons off. Pinch to zoom.', 2200);
  }
  set(on, false);
  const menu = document.getElementById('menu'); if (menu) menu.appendChild(btn);
  app.zoomButtons = { set, get on() { return on; }, paint };
})();
