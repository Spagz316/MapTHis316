// MapTHis316 add-on (Build I-1; MJ, Dec 24): the Layers, Compass and 3D pill sits at the top middle of the screen, side by
// side (MJ, Dec 24, as in the sketch). While directions are open, or a route is running, on the driving maps it folds into the directions panel's top row or the turn banner: a small
// Layers tab at the banner's edge opens it back out (tap again to fold it). On the Land Nav & Trails Map it stays open.
// The layers menu opens below the pill, in the middle, since there's no room beside it now.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const body = document.body, $ = id => document.getElementById(id);
  const SAT = 'var(--mt-sat, env(safe-area-inset-top, 0px))';
  const pill = () => document.querySelector('.mt-pill');
  // the tab in the turn banner
  const tab = document.createElement('button');
  tab.type = 'button'; tab.id = 'pillTab'; tab.hidden = true;
  tab.setAttribute('aria-label', 'Layers, Compass and 3D'); tab.title = 'Layers, Compass and 3D';
  tab.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 4 8l8 4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/></svg>';
  tab.addEventListener('click', e => { e.stopPropagation(); body.classList.toggle('pill-open'); paint(); });
  if (window.L) L.DomEvent.disableClickPropagation(tab);
  // where the floating tab sits: just above the directions panel's top left corner
  function floatAt() {
    if (!tab.classList.contains('pt-float')) { if (tab.style.top) { tab.style.top = ''; tab.style.left = ''; } return; }
    const d = document.getElementById('dirbar'); const r = d && d.getBoundingClientRect(); if (!r || !r.height) return;
    const top = Math.round(r.top - 40 - 10) + 'px', left = Math.round(r.left + 12) + 'px';
    if (tab.style.top !== top) tab.style.top = top; if (tab.style.left !== left) tab.style.left = left;
  }
  { const d = document.getElementById('dirbar'); if (d && typeof ResizeObserver === 'function') new ResizeObserver(() => floatAt()).observe(d); addEventListener('resize', () => requestAnimationFrame(paint)); }
  function paint() {
    const nt = $('navTop');
    const nav = body.classList.contains('navigating'), at = (app.curMap || 'main') === 'at';
    // MJ (Dec 24): it folds while directions are on screen too, into the top row of the directions panel
    const dirs = !nav && body.classList.contains('directions'), dh = document.querySelector('#dirbar .dh');
    // Jan 1 (fix batch, item 4): held upright the tab sat inside the route panel; it now floats on the map just above the
    // panel's top left corner (sideways it stays in the slim panel's top row)
    const side = !!(app.landscape && app.landscape.on()), float = dirs && !side;
    const home = nav ? nt : dirs ? (float ? document.body : dh) : null;
    if (home && tab.parentNode !== home) { if (home === dh) home.prepend(tab); else home.appendChild(tab); }
    tab.classList.toggle('pt-float', float); floatAt();
    const fold = (nav || dirs) && !at;
    if (body.classList.contains('pill-fold') !== fold) body.classList.toggle('pill-fold', fold);
    if (!nav && !dirs && body.classList.contains('pill-open')) body.classList.remove('pill-open');
    if (tab.hidden !== !fold) tab.hidden = !fold;
    tab.setAttribute('aria-expanded', String(fold && body.classList.contains('pill-open')));
    const p = pill(); if (p && !p.classList.contains('mt-top')) p.classList.add('mt-top');
    // under the turn banner while it shows (the pill sets its own spot; view-tools.js's nudge is turned off for it)
    // or just under the map's name, which sits in the middle at the top on the other maps
    if (p) {
      const vis = nt && getComputedStyle(nt).display !== 'none' && nt.offsetHeight > 0, mp = $('mapPill');
      let t = vis ? Math.round(nt.getBoundingClientRect().bottom + 8) + 'px' : '';
      if (!t && mp && mp.offsetParent && getComputedStyle(mp).display !== 'none' && getComputedStyle(mp).visibility !== 'hidden') { const r = mp.getBoundingClientRect(); if (r.height && r.left < innerWidth / 2 + 30 && r.right > innerWidth / 2 - 30 && r.top < 120) t = Math.round(r.bottom + 8) + 'px'; }
      if (p.style.top !== t) p.style.top = t;
    }
  }
  { let seen = null; const watch = () => { const nt = $('navTop'); if (nt && nt !== seen && typeof ResizeObserver === 'function') { seen = nt; new ResizeObserver(() => requestAnimationFrame(paint)).observe(nt); } }; watch(); setTimeout(watch, 1500); }
  addEventListener('resize', () => requestAnimationFrame(paint));
  new MutationObserver(paint).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('mapthis316:map', () => { setTimeout(paint, 0); setTimeout(paint, 600); });
  { const mp = $('mapPill'); if (mp) new MutationObserver(() => paint()).observe(mp, { attributes: true, childList: true, subtree: true, characterData: true }); }
  paint(); setTimeout(paint, 1500);

  const css = document.createElement('style');
  css.textContent = `
  .leaflet-top.leaflet-right .mt-pill.mt-top.leaflet-control { position:fixed; left:50%; top:calc(12px + ${SAT}); margin:0 !important; margin-top:0 !important; float:none; transform:translateX(-50%); z-index:1000; }
  /* MJ (Dec 24): side by side, as in the sketch, with the blue lines between the three */
  .mt-pill.mt-top { flex-direction:row !important; width:auto !important; height:48px; }
  .mt-pill.mt-top > .leaflet-bar.mt-view { display:flex !important; flex-direction:row !important; border-top:0 !important; border-left:2px solid #1a73e8 !important; }
  body.cs-drive:not(.cs-peek) .mt-pill.mt-top > .leaflet-bar.mt-view { border-left:0 !important; }
  body.pill-open.cs-drive .mt-pill.mt-top > .leaflet-bar.mt-view { border-left:2px solid #1a73e8 !important; }
  .mt-pill.mt-top .mt-view button + button { border-top:0 !important; border-left:2px solid #1a73e8 !important; }
  body.dark .mt-pill.mt-top > .leaflet-bar.mt-view, body.dark .mt-pill.mt-top .mt-view button + button { border-left-color:#8ab4f8 !important; }
  .mt-pill.mt-top .layers .lmenu { position:fixed !important; right:auto !important; left:50%; top:54px !important; transform:translateX(-50%); }   /* fixed inside the pill (it has a transform), so this centers it under the whole pill */
  /* opened from the directions panel: above the panel */
  body.directions.pill-open .leaflet-top.leaflet-right { z-index:1700; }
  /* Build 143 (MJ, Dec 25): in the panel's top row the Layers tab sits at the left end and the X at the right end, both 44 px to tap, nothing crammed */
  html body #dirbar .dh > button#pillTab { position:static; order:-1; width:44px; height:44px; border-radius:22px; flex:none; margin:0 auto 0 0; box-shadow:0 1px 3px rgba(0,0,0,.25); }
  html body #dirbar .dh > button#dirClose { width:44px; height:44px; min-width:44px; flex:none; display:grid; place-items:center; padding:0; }
  body.pill-fold:not(.pill-open) .mt-pill.mt-top { display:none !important; }
  body.pill-open.cs-drive .mt-pill.mt-top > .leaflet-bar.layers { display:block !important; }   /* opened from the banner: the whole pill, Layers too */
  #pillTab { position:absolute; right:8px; bottom:-20px; width:40px; height:40px; border-radius:20px; border:0; padding:0; display:grid; place-items:center;
    background:#fff; color:#1a73e8; box-shadow:0 1px 5px rgba(0,0,0,.35); outline:2px solid #1a73e8; outline-offset:-2px; z-index:2; }
  /* Jan 1 (fix batch, item 3): while navigating the tab hangs just under the turn banner instead of over its corner
     (SOS moves down under it by itself) */
  #navTop > #pillTab { top:calc(100% + 8px); bottom:auto; }
  #pillTab.pt-float { position:fixed; right:auto; bottom:auto; z-index:1001; }
  #pillTab[hidden] { display:none; }
  #pillTab[aria-expanded="true"] { background:#1a73e8; color:#fff; }
  body.dark #pillTab { background:#202124; color:#8ab4f8; outline-color:#8ab4f8; } body.dark #pillTab[aria-expanded="true"] { background:#8ab4f8; color:#202124; }
  /* the top: map name and chips stay clear of the pill in the middle */
  .top:not(.mt-sbar) { width:min(400px, calc(50% - 106px)) !important; }
  /* MapLibre test (Jan 1, MJ): the note was squeezed beside the pill into a narrow tall column; it now sits under the pill,
     full width, and hides while the Layers menu or a dialog is open so it never covers them */
  #note { max-width:min(400px, calc(100% - 84px)) !important; }
  body:not(.onmap-at):not(.recording) #note { top:calc(92px + env(safe-area-inset-top)); }
  body:has(.layers .lmenu:not([hidden])) #note, body:has(dialog[open]) #note { display:none !important; }`;
  document.head.appendChild(css);
  app.pillTop = { paint };
})();
