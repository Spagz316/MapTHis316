// MapTHis316 add-on (Build I-1; MJ, Dec 24): the Layers, Compass and 3D pill sits at the top middle of the screen, with
// nothing else about it changed. While a route is running on the driving maps it folds into the turn banner: a small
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
  function paint() {
    const nt = $('navTop'); if (nt && tab.parentNode !== nt) nt.appendChild(tab);
    const nav = body.classList.contains('navigating'), at = (app.curMap || 'main') === 'at';
    const fold = nav && !at;
    if (body.classList.contains('pill-fold') !== fold) body.classList.toggle('pill-fold', fold);
    if (!nav && body.classList.contains('pill-open')) body.classList.remove('pill-open');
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
  .mt-pill.mt-top .layers .lmenu { right:auto !important; left:50%; top:152px !important; transform:translateX(-50%); }
  body.pill-fold:not(.pill-open) .mt-pill.mt-top { display:none !important; }
  /* fix round 2: the tools list and More reach up to the top middle, so the pill steps out of the way while they're open,
     and comes back a moment after they close so the closing tap can't land on 3D or the compass under it */
  .leaflet-top.leaflet-right .mt-pill.mt-top.leaflet-control { transition:visibility 0s linear .4s; }
  body.cs-open .mt-pill.mt-top.leaflet-control, body.cs-busy .mt-pill.mt-top.leaflet-control { visibility:hidden; pointer-events:none; transition:none; }
  body.pill-open.cs-drive .mt-pill.mt-top > .leaflet-bar.layers { display:block !important; }   /* opened from the banner: the whole pill, Layers too */
  #pillTab { position:absolute; right:8px; bottom:-20px; width:40px; height:40px; border-radius:20px; border:0; padding:0; display:grid; place-items:center;
    background:#fff; color:#1a73e8; box-shadow:0 1px 5px rgba(0,0,0,.35); outline:2px solid #1a73e8; outline-offset:-2px; z-index:2; }
  #pillTab[hidden] { display:none; }
  #pillTab[aria-expanded="true"] { background:#1a73e8; color:#fff; }
  body.dark #pillTab { background:#202124; color:#8ab4f8; outline-color:#8ab4f8; } body.dark #pillTab[aria-expanded="true"] { background:#8ab4f8; color:#202124; }
  /* the top: map name and chips stay clear of the pill in the middle */
  .top:not(.mt-sbar) { width:min(400px, calc(50% - 42px)) !important; }
  #note { max-width:min(400px, calc(50% - 42px)) !important; }`;
  document.head.appendChild(css);
  app.pillTop = { paint };
})();
