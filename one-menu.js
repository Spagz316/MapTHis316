// MapTHis316 add-on: one menu at a time (MJ, Dec 19: menus and submenus "would close out normally. However,
// applications do it." Two menus open at once left the lower one untappable on the Pixel).
// - Opening a menu closes whichever other menu is open: Layers, the tools column with its More menu and colours,
//   Help, the route sheet, search results and the panels (Nearby, Store Pins, Corridor, Driving Hours, Golden Hour,
//   Walkie-Talkie). Directions, Measure and Record stay up: they're things you're doing. A menu inside another (More and Colours inside the tools column) keeps its parent open.
// - A tap on the map closes the open menu.
// - Back (the phone's Back button or gesture, and the browser's) closes the open menu or dialog first, before it
//   leaves the page or the app.
(() => {
  const app = window.mapthis316; if (!app) return;
  const $ = id => document.getElementById(id), body = document.body;
  const shown = el => !!(el && !el.hidden);
  const layersBox = () => document.querySelector('.layers');
  const MENUS = [
    { id: 'layers', el: () => layersBox() && layersBox().querySelector('.lmenu'), btn: () => layersBox() && layersBox().firstElementChild },
    { id: 'tools', open: () => body.classList.contains('cs-open'), close: () => { if (app.cleanScreen) app.cleanScreen.setOpen(false); else { const b = $('csClose'); if (b) b.click(); } } },
    { id: 'more', el: () => $('menu'), btn: () => $('moreBtn'), parent: 'tools' },
    { id: 'palette', el: () => $('palette'), btn: () => $('colorBtn'), parent: 'tools' },
    { id: 'help', el: () => $('helpBox') },
    { id: 'route', el: () => $('routeMenu'), close: () => { if (app.routeMenu) app.routeMenu.hide(); else { const e = $('routeMenu'); if (e) e.hidden = true; } } },
    // panels (MJ, Dec 21: "It should be matched to the big GPS makers"): one at a time, like Google Maps and Garmin.
    // Directions, Measure and Record stay up while you open something else, because they're things you're doing.
    { id: 'search', el: () => $('results') },
    { id: 'nearby', el: () => $('nearbar'), close: () => clickX('nearClose') },
    // Build 135: Store Pins by State's picker is a drop-down inside the search panel, so it keeps the panel open
    { id: 'brands', el: () => $('brandbar'), parent: 'search', close: () => { const b = $('brandBtn'); if (b && b.getAttribute('aria-expanded') === 'true') b.click(); } },
    { id: 'corridor', el: () => $('corrbar'), close: () => clickX('corrClose') },
    // Build 139: the Range Finder panel (range-finder.js); while you're tapping the map to pick its start, that tap doesn't close it
    { id: 'range', el: () => $('rangebar'), close: () => { if (app.rangeFinder) app.rangeFinder.closeFromMenu(); } },
    // Build 142: the Waypoint Projection panel (waypoint-proj.js), the same way: picking its start on the map doesn't close it
    { id: 'wproj', el: () => $('wpbar'), close: () => { if (app.wproj) app.wproj.closeFromMenu(); } },
    // Build 141: the Places Hub (places-hub.js) and the Wikipedia article sheet (wiki-guide.js)
    { id: 'placesHub', el: () => $('placesHub'), close: () => clickX('phClose') },
    { id: 'wikiSheet', el: () => $('wikiSheet'), close: () => clickX('wikiSheetX') },
    { id: 'hours', el: () => $('hosbar'), close: () => clickX('hosClose') },
    { id: 'gold', el: () => $('goldbar'), close: () => clickX('goldClose') },
    { id: 'walkie', el: () => $('tkBox'), open: () => { const b = $('tkBox'); return !!(b && b.classList.contains('open')); }, close: () => clickX('tkChip') },
  ];
  function clickX(id) { const b = $(id); if (b) b.click(); }
  const byId = Object.fromEntries(MENUS.map(m => [m.id, m]));
  const isOpen = m => m.open ? m.open() : shown(m.el());
  function closeOne(m) {
    if (!isOpen(m)) return;
    if (m.close) m.close();
    else { const e = m.el(); if (e) e.hidden = true; const b = m.btn && m.btn(); if (b) b.setAttribute('aria-expanded', 'false'); }
  }
  const family = (a, b) => a === b || byId[a].parent === b || byId[b].parent === a;
  let was = new Set(), stack = [];
  function check() {
    const now = new Set(MENUS.filter(isOpen).map(m => m.id));
    const fresh = [...now].filter(id => !was.has(id));
    stack = stack.filter(id => now.has(id)).concat(fresh);
    if (fresh.length) {
      const top = fresh[fresh.length - 1];
      MENUS.forEach(m => { if (now.has(m.id) && !family(m.id, top)) closeOne(m); });
    }
    was = new Set(MENUS.filter(isOpen).map(m => m.id));
    backMark();
  }
  let queued = false;
  const soon = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; check(); }); };
  const mo = new MutationObserver(soon);
  function watch() {
    mo.disconnect();
    mo.observe(body, { attributes: true, attributeFilter: ['class'] });
    MENUS.forEach(m => { const e = m.el && m.el(); if (e) mo.observe(e, { attributes: true, attributeFilter: ['hidden', 'class'] }); });
    const d = $('dlg'); if (d) mo.observe(d, { attributes: true, attributeFilter: ['open'] });
  }
  watch(); setTimeout(watch, 1500); setTimeout(watch, 5000);   // the route sheet, Help and the walkie panel are added by their own add-ons

  // a tap on the map closes the open menu
  if (app.map) app.map.on('click', () => { MENUS.forEach(closeOne); });

  // Back closes the open menu or dialog first
  const dlgOpen = () => { const d = $('dlg'); return !!(d && d.open); };
  const anyOpen = () => dlgOpen() || MENUS.some(isOpen);
  let marked = false, ignorePop = false;
  let unmarkT = 0;
  function backMark() {
    clearTimeout(unmarkT);
    if (anyOpen()) { if (!marked && !ignorePop) { try { history.pushState({ mtMenu: 1 }, ''); marked = true; } catch { } } return; }
    // closed by hand: take back the Back step we added, once it has stayed closed for a moment (a menu redrawing itself
    // can flick its hidden flag)
    if (marked) unmarkT = setTimeout(() => {
      if (anyOpen() || !marked) return;
      marked = false;
      if (history.state && history.state.mtMenu) { ignorePop = true; try { history.back(); } catch { ignorePop = false; } }
    }, 300);
  }
  addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; setTimeout(check, 0); return; }
    if (!marked) return;
    marked = false;
    if (dlgOpen()) { try { $('dlg').close('cancel'); } catch { } }
    else { const top = stack.length ? byId[stack[stack.length - 1]] : null; if (top) closeOne(top); }
    setTimeout(check, 0);   // something still open (the tools column under More): mark again
  });
  check();
  app.oneMenu = { check, closeAll: () => MENUS.forEach(closeOne) };
})();
