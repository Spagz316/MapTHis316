// MapTHis316 add-on: every menu fits on the screen you can see, and the More menu folds into sections.
// MJ (Dec 19): "Anytime I open tools or any menu or layer, the options are visible but hidden behind the bottom menu."
// "everything needs to be foldable collapsible, etc. Every menu."
// 1. The page is sized to the part of the screen you can actually see, so a phone's or browser's own bar at the bottom
//    never covers the map's menus. Every menu scrolls inside itself when it is taller than the space it has.
// 2. The More menu (Tools > More) is grouped into sections A to Z, folded by default; tap a heading to open it.
//    The open section is remembered. Labels are in Title Case (MJ's rule) and A to Z (MJ's rule).
(() => {
  const app = window.mapthis316 || {};
  const root = document.documentElement;

  // ---------- 1. size the page to the visible screen ----------
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100vh;visibility:hidden;pointer-events:none;';
  probe.style.height = '100svh';   // the screen with the browser's bars showing (older browsers keep 100vh)
  root.appendChild(probe);
  let lastH = 0;
  function visibleHeight() {
    let h = innerHeight;
    const s = probe.getBoundingClientRect().height; if (s > 200) h = Math.min(h, s);
    const vv = window.visualViewport;
    if (vv) {
      const seen = vv.height + vv.offsetTop;
      // a bar covering the bottom is a small gap; a big gap is the keyboard, and the map shouldn't jump for that
      if (seen > 200 && innerHeight - seen < 140) h = Math.min(h, seen);
    }
    return Math.round(h);
  }
  function fit() {
    const h = visibleHeight(); if (!h || h === lastH) return;
    lastH = h; root.style.setProperty('--vbot', h + 'px'); root.classList.add('mf-fit');
    const m = app.map || (window.mapthis316 && window.mapthis316.map); if (m && m.invalidateSize) m.invalidateSize({ pan: false });
    fitOpen();
  }
  addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 300));
  if (window.visualViewport) visualViewport.addEventListener('resize', fit);
  setInterval(() => { if (!document.hidden) fit(); }, 5000);   // resizes call fit straight away; this is a safety net

  // ---------- 2. menus never run past the bottom ----------
  const css = document.createElement('style');
  css.textContent = `
  html.mf-fit body { position:relative; height:var(--vbot, 100%); }
  .pop-up { max-height:calc(100% - 162px - env(safe-area-inset-top)); overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; }
  dialog { max-height:calc(var(--vbot, 100vh) - 24px); overflow-y:auto; overscroll-behavior:contain; }
  /* MJ (Dec 23): menu and box titles sat under the phone's clock and camera (the app draws edge to edge). Every box stays
     inside the safe area at the top and bottom; --mt-sat/--mt-sab let the app pass the sizes in if its web view gives none. */
  dialog[open] { top:var(--mt-sat, env(safe-area-inset-top, 0px)); bottom:var(--mt-sab, env(safe-area-inset-bottom, 0px));
    max-height:calc(var(--vbot, 100vh) - 24px - var(--mt-sat, env(safe-area-inset-top, 0px)) - var(--mt-sab, env(safe-area-inset-bottom, 0px))); }
  .dock { max-height:calc(100% - 210px - env(safe-area-inset-top) - env(safe-area-inset-bottom)) !important; }
  .layers .lmenu { scroll-padding-bottom:12px; }
  .layers .lmenu .lg-h { white-space:normal; }
  .layers .lmenu .lg-h .lg-t { min-width:auto; overflow-wrap:normal; word-break:normal; line-height:1.2; }   /* break between words only ("Truckin g" no more) */
  .layers .lmenu .lg-b > button { white-space:normal; text-align:left; line-height:1.25; }   /* long switch names wrap inside the menu instead of running off its edge */
  #trkTools { left:calc(79px + env(safe-area-inset-left)); }   /* trucking tools panel sits right of the tools column, not under it */
  .layers .lmenu .lg-h .lg-n { flex:none; margin-left:6px; }
  #menu { min-width:230px; max-width:calc(100vw - 92px); }
  #menu .mf-g { display:flex; flex-direction:column; }
  #menu .mf-g[hidden] { display:none; }
  #menu .mf-h { font-weight:700; justify-content:flex-start; }
  #menu .mf-h .mf-t { flex:1; }
  #menu .mf-h .mf-c { width:16px; height:16px; flex:none; transition:transform .15s; color:var(--muted); }
  #menu .mf-h[aria-expanded="true"] .mf-c { transform:rotate(180deg); }
  #menu .mf-h .mf-i { width:20px; height:20px; flex:none; }
  /* MJ (Dec 20, "Color it all"): every option in every More section gets a coloured icon. Each section has its own
     colour for anything not listed below (add-ons get it too); red stays for Delete, Clear and Panic Wipe only. */
  #menu .mf-g[data-g="files"] .mf-b svg { color:#1e88e5; } #menu .mf-g[data-g="maps"] .mf-b svg { color:#3949ab; } #menu .mf-g[data-g="places"] .mf-b svg { color:#e65100; } #menu .mf-g[data-g="privacy"] .mf-b svg { color:#5e35b1; } #menu .mf-g[data-g="settings"] .mf-b svg { color:#00897b; } #menu .mf-g[data-g="share"] .mf-b svg { color:#00897b; } #menu .mf-g[data-g="truck"] .mf-b svg { color:#e65100; } #menu .mf-g[data-g="more"] .mf-b svg { color:#546e7a; }
  body.dark #menu .mf-g[data-g="files"] .mf-b svg { color:#64b5f6; } body.dark #menu .mf-g[data-g="maps"] .mf-b svg { color:#9fa8da; } body.dark #menu .mf-g[data-g="places"] .mf-b svg { color:#ffb74d; } body.dark #menu .mf-g[data-g="privacy"] .mf-b svg { color:#b39ddb; } body.dark #menu .mf-g[data-g="settings"] .mf-b svg { color:#80cbc4; } body.dark #menu .mf-g[data-g="share"] .mf-b svg { color:#4db6ac; } body.dark #menu .mf-g[data-g="truck"] .mf-b svg { color:#ffab40; } body.dark #menu .mf-g[data-g="more"] .mf-b svg { color:#b0bec5; }
  #menu #clear svg, #menu #panicBtn svg { color:#c5221f !important; } body.dark #menu #clear svg, body.dark #menu #panicBtn svg { color:#f28b82 !important; }
  /* MJ (Dec 20): more colour in the More menu. Every option's icon gets its own colour, like the tools bar; red stays for Delete and Clear only. */
  #menu #export svg { color:#1e88e5; } #menu #restoreBtn svg { color:#ef6c00; } #menu #mapsBtn svg { color:#3949ab; } #menu #offlineBtn svg { color:#00838f; } #menu #nearbyBtn svg { color:#f4511e; } #menu #radiusBtn svg { color:#8e24aa; } #menu #brandBtn svg { color:#e65100; } #menu #rangeBtn svg { color:#00897b; } #menu #activitiesBtn svg { color:#c2185b; } #menu #appLockBtn svg { color:#5e35b1; } #menu #autoWipeBtn svg { color:#6d4c41; } #menu #ghostBtn svg { color:#546e7a; } #menu #homeZonesBtn svg { color:#2e7d32; } #menu #unitsBtn svg { color:#0277bd; } #menu #helpBtn svg { color:#1e88e5; } #menu #suggestBtn svg { color:#f9a825; } #menu #feedsBtn svg { color:#d81b60; } #menu #zoomBtnsBtn svg { color:#00897b; } #menu #shareMe svg { color:#00897b; } #menu #shareView svg { color:#1e88e5; }
  #menu label:has(#import) svg { color:#43a047; }
  body.dark #menu #export svg { color:#64b5f6; } body.dark #menu #restoreBtn svg { color:#ffb74d; } body.dark #menu #mapsBtn svg { color:#9fa8da; } body.dark #menu #offlineBtn svg { color:#4dd0e1; } body.dark #menu #nearbyBtn svg { color:#ff8a65; } body.dark #menu #radiusBtn svg { color:#ce93d8; } body.dark #menu #brandBtn svg { color:#ffb74d; } body.dark #menu #rangeBtn svg { color:#4db6ac; } body.dark #menu #activitiesBtn svg { color:#f48fb1; } body.dark #menu #appLockBtn svg { color:#b39ddb; } body.dark #menu #autoWipeBtn svg { color:#bcaaa4; } body.dark #menu #ghostBtn svg { color:#b0bec5; } body.dark #menu #homeZonesBtn svg { color:#81c784; } body.dark #menu #unitsBtn svg { color:#4fc3f7; } body.dark #menu #helpBtn svg { color:#64b5f6; } body.dark #menu #suggestBtn svg { color:#fff176; } body.dark #menu #feedsBtn svg { color:#f48fb1; } body.dark #menu #zoomBtnsBtn svg { color:#80cbc4; } body.dark #menu #shareMe svg { color:#4db6ac; } body.dark #menu #shareView svg { color:#64b5f6; }
  body.dark #menu label:has(#import) svg { color:#81c784; }
  #menu .mf-b { display:flex; flex-direction:column; padding-left:8px; }
  #menu .mf-sub { display:flex; flex-direction:column; } #menu .mf-sub[hidden] { display:none; }
  #menu .mf-sh { font-weight:700; justify-content:flex-start; } #menu .mf-sh .mf-st { flex:1; }
  #menu .mf-sh .mf-c { width:16px; height:16px; flex:none; transition:transform .15s; color:var(--muted); } #menu .mf-sh[aria-expanded="true"] .mf-c { transform:rotate(180deg); }
  #menu .mf-sh .mf-i { width:20px; height:20px; flex:none; }
  #menu .mf-sb { display:flex; flex-direction:column; padding:4px 0 4px 8px; margin:2px 0 4px 6px; border-radius:10px; } #menu .mf-sb[hidden] { display:none; }
  /* Dec 21 check (plan, Friday): each Screen & Battery switch shows whether it's on, in day colors as well as at night */
  #menu .mf-sb .sw-pill { position:relative; padding-right:52px !important; }
  #menu .mf-sb .sw-pill::after { content:'Off'; position:absolute; right:6px; top:50%; transform:translateY(-50%); min-width:34px; padding:2px 7px; border-radius:10px;
    font-size:12px; font-weight:700; text-align:center; background:#eceff1; color:#546e7a; border:1px solid #cfd8dc; }
  #menu .mf-sb .sw-pill[aria-pressed="true"]::after, #menu .mf-sb .sw-pill[aria-checked="true"]::after { content:'On'; background:#e6f4ea; color:#137333; border-color:#81c995; }
  body.dark #menu .mf-sb .sw-pill::after { background:#37474f; color:#cfd8dc; border-color:#546e7a; }
  body.dark #menu .mf-sb .sw-pill[aria-pressed="true"]::after, body.dark #menu .mf-sb .sw-pill[aria-checked="true"]::after { background:#1e4620; color:#a8dab5; border-color:#34a853; }
  #menu .mf-b[hidden] { display:none; }
  #menu .mf-g + .mf-g { border-top:1px solid var(--line, #dadce0); }
  /* MJ (Dec 24): blue trim around each section of the More menu, the way Screen & Battery has it */
  #menu .mf-g:not([hidden]) { outline:2px solid #1a73e8; outline-offset:-2px; border-radius:12px; margin:4px 0; border-top:0 !important; }
  body.dark #menu .mf-g:not([hidden]) { outline-color:#8ab4f8; }
  /* MJ (Dec 24): every menu and submenu follows its map's background. My Map: contour lines everywhere, the Tools box
     included. Land Nav & Trails: dotted trails with MJ's backpacker (316 on the pack lid, compass on the hip belt), in
     place of the contour lines. New England Trucking and Materials Suppliers stay plain until MJ decides. High Visibility
     keeps them too (MJ: every menu). The themed Layers groups (Traffic & Weather, My Travels, Live Planes & Ships) keep
     their own pictures. The header strip drops its own pattern where the whole menu has one. */
  body.mt-on-main { --mt-mbg:var(--mt-topo); --mt-mbs:160px 60px; }
  body.dark.mt-on-main { --mt-mbg:var(--mt-topo-n); }
  body.mt-on-at { --mt-mbg:var(--mt-trail); --mt-mbs:260px 300px; }
  body.dark.mt-on-at { --mt-mbg:var(--mt-trail-n); }
  body:is(.mt-on-main, .mt-on-at) :is(#menu, #menu .mf-sb, #rpHist, #mtTools, #results, #helpBox, #routeMenu, dialog, .layers .lmenu) { background-image:var(--mt-mbg) !important; background-repeat:repeat !important; background-size:var(--mt-mbs) !important; }
  body:is(.mt-on-main, .mt-on-at) :is(#rpHist .rp-h, #menu .mf-h, dialog h2, #helpBox h2, #routeMenu .rs-top, .layers .lmenu .lg-h) { background-image:none !important; }
  body.mt-on-at .layers .lmenu .lgrp[data-g="landnav"] :is(.lg-b, .lg-fold) { background-image:none !important; }   /* the menu behind it already shows the trails */
  body:is(.mt-on-main, .mt-on-at) #mtTools .mt-th { background-image:none !important; background-color:transparent !important; }
  #menu .mh { max-width:46%; }`;
  document.head.appendChild(css);

  // MJ (Dec 19): every menu and submenu gets a blue trim border, and that's a rule from here on: a new menu or panel
  // gets its id added here, or the class mt-trim.
  // MJ (Dec 19): every menu and submenu gets a blue trim border. Drawn as an outline just inside the edge, so nothing
  // moves or changes size; it follows each menu's rounded corners.
  const trim = document.createElement('style');
  trim.textContent = `
  .layers .lmenu, .pop-up, dialog, #results, .dock, #dirbar, #nearbar, #brandbar, #corrbar, #trackbar, #hosbar, #goldbar, #tkPanel, #trkTools, #tripTools, #navTop, #navBot, #helpBox, .mt-trim,
  .leaflet-popup-content-wrapper, #tkBox, #tkInvite, #spWrap, #liveLL,
  .leaflet-bar.mt-view, .leaflet-bar.layers, #mapPill, #hosPill, #dieselChip, #gasChip, #radarChip, #openChip, #plPill {
    outline:2px solid #1a73e8 !important; outline-offset:-2px; }`;
  document.head.appendChild(trim);
  // which map is showing, for the per-map menu backgrounds above (menu-groups.js sets mt-on-at the same way)
  { const sync = () => document.body.classList.toggle('mt-on-main', ((window.mapthis316 && window.mapthis316.curMap) || 'main') === 'main');
    sync(); document.addEventListener('mapthis316:map', () => setTimeout(sync, 0)); setInterval(() => { if (!document.hidden) sync(); }, 15000); }
  // MJ (Dec 19): a solid, slightly tinted panel behind every menu and submenu, so the map doesn't bleed through. Soft navy
  // at night, a pale navy tint by day, and a very faint topo-line pattern on the menu headers only (plain colour
  // everywhere else, which is kinder on the battery). High Visibility (night only) uses a deeper navy and drops the pattern, for the most contrast.
  // New menus get it from the same list as the blue trim above.
  const TOPO = (c) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='60' viewBox='0 0 160 60' fill='none' stroke='${c}' stroke-opacity='.16' stroke-width='1'%3E%3Cpath d='M-10 48c20-14 38-14 58-4s40 10 60-6 38-14 62-2'/%3E%3Cpath d='M-10 36c22-12 40-12 60-2s38 8 58-8 40-12 62 0'/%3E%3Cpath d='M-10 24c24-10 42-10 62 0s36 6 56-10 42-10 62 2'/%3E%3Cpath d='M-10 12c24-8 44-8 64 2s34 4 54-12 44-8 62 4'/%3E%3C/svg%3E")`;
  // MJ (Dec 24): the Land Nav & Trails menu background: dotted trails and MJ's backpacker from My Travels (316 on the
  // pack lid, compass on the hip belt), drawn faint so the words stay easy to read
  const TRAIL = (c, egg, face) => 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='260' height='300' viewBox='0 0 260 300' fill='none'>`
    + `<g stroke='${c}' stroke-opacity='.3' stroke-width='1.6' stroke-dasharray='5 5' stroke-linecap='round'><path d='M-10 70C40 50 80 96 130 74S220 40 270 64'/><path d='M-10 160C50 186 96 134 150 158S230 190 270 156'/><path d='M-10 250C56 222 104 272 166 246S236 222 270 244'/></g>`
    + `<g transform='translate(176 92) scale(.46)' opacity='.34'><g fill='${c}'><path d='M38 12c10-8 26-8 36 0h-36Z'/><circle cx='56' cy='22' r='10'/><rect x='14' y='34' width='26' height='38' rx='9'/><rect x='16' y='24' width='26' height='12' rx='6'/><path d='M40 34l22-1 2 40-22 1Z'/><path d='M62 40l12 13 8 5-3 4-9-5-10-11Z'/><path d='M46 74l-8 26-10 18 7 3 11-19 7-24Z'/><path d='M56 74l10 18 4 26h8l-4-28-10-18Z'/></g>`
    + `<path d='M80 50l5 66' stroke='${c}' stroke-width='3' stroke-linecap='round'/><rect x='42' y='68' width='22' height='4' rx='2' fill='${c}'/><circle cx='46' cy='82' r='5' fill='${face}' stroke='${egg}' stroke-width='1.8'/><path d='M46 78.5l1.4 3.5h-2.8Z' fill='#d32f2f'/><path d='M46 85.5l1.4-3.5h-2.8Z' fill='${c}'/>`
    + `<text x='29' y='33.5' font-family='Arial,sans-serif' font-size='9' font-weight='800' text-anchor='middle' fill='${egg}'>316</text></g></svg>`) + '")';
  const PANEL_SEL = `.layers .lmenu, .pop-up, dialog, #results, .dock, #dirbar, #nearbar, #brandbar, #corrbar, #trackbar, #hosbar, #goldbar, #tkPanel, #trkTools, #tripTools, #navTop, #navBot, #helpBox, .mt-trim, .leaflet-popup-content-wrapper, #tkBox, #tkInvite, #rpHist`;   /* #rpHist: History (MJ, Dec 24: the same background as the other menus) */
  const HEAD_SEL = `dialog h2, #helpBox h2, #menu .mf-h, .layers .lg-h, #dirbar .dh, #routeMenu .rs-top, #rpHist .rp-h`;
  const panel = document.createElement('style');
  panel.textContent = `
  :is(${PANEL_SEL}) { --bg:#eef3fb; background-color:var(--bg) !important; }
  .leaflet-popup-content-wrapper + .leaflet-popup-tip-container .leaflet-popup-tip { background:#eef3fb; }
  :root { --mt-topo:${TOPO('%231a73e8')}; --mt-topo-n:${TOPO('%238ab4f8')}; --mt-trail:${TRAIL('#2e7d32', '#c45100', '#ffffff')}; --mt-trail-n:${TRAIL('#81c784', '#ffab70', '#1b2a1c')}; }
  :is(${HEAD_SEL}) { background-image:${TOPO('%231a73e8')}; background-repeat:repeat-x; background-position:right center; background-size:auto 100%; }
  body.dark :is(${PANEL_SEL}) { --bg:#172238; --line:#2e3b55; }
  body.dark .leaflet-popup-content-wrapper + .leaflet-popup-tip-container .leaflet-popup-tip { background:#172238; }
  body.dark :is(${HEAD_SEL}) { background-image:${TOPO('%238ab4f8')}; }
  body.hivis.dark :is(${PANEL_SEL}) { --bg:#0f1830; }
  body.hivis :is(${HEAD_SEL}) { background-image:none; }`;
  document.head.appendChild(panel);

  // MJ (Dec 19): every icon in the tools bar and in directions has its own colour (red stays for Delete and warnings)
  const hues = document.createElement('style');
  hues.textContent = `
  .dock #tPoint svg { color:#1a73e8; } .dock #tLine svg { color:#188038; } .dock #tArea svg { color:#9334e6; } .dock #tMeasure svg { color:#e37400; }
  .dock #tEdit svg { color:#0097a7; } .dock #tDelete, .dock #tDelete svg { color:#c5221f; } .dock #tTrack svg { color:#c2185b; } .dock #tCorr svg { color:#6d4c41; }
  .dock #moreBtn svg { color:#3949ab; } .dock #csTools svg { color:#00897b; }
  body.dark .dock #tPoint svg { color:#8ab4f8; } body.dark .dock #tLine svg { color:#81c995; } body.dark .dock #tArea svg { color:#c58af9; } body.dark .dock #tMeasure svg { color:#fdd663; }
  body.dark .dock #tEdit svg { color:#78d9ec; } body.dark .dock #tDelete, body.dark .dock #tDelete svg { color:#f28b82; } body.dark .dock #tTrack svg { color:#ff8bcb; } body.dark .dock #tCorr svg { color:#bcaaa4; }
  body.dark .dock #moreBtn svg { color:#aecbfa; } body.dark .dock #csTools svg { color:#80cbc4; }
  #dirbar .dh #dsSave::before { background:#e37400; } #dirbar .dh #dsShare::before { background:#188038; } #dirbar .dh #dirRoute::before { background:#9334e6; }
  #dirbar .mode [data-mode="bike"]::before { background:#00897b; } #dirbar .mode [data-mode="car"]::before { background:#1a73e8; }
  #dirbar .mode [data-mode="transit"]::before { background:#c2185b; } #dirbar .mode [data-mode="truck"]::before { background:#6d4c41; } #dirbar .mode [data-mode="foot"]::before { background:#3949ab; }
  body.dark #dirbar .dh #dsSave::before { background:#fdd663; } body.dark #dirbar .dh #dsShare::before { background:#81c995; } body.dark #dirbar .dh #dirRoute::before { background:#c58af9; }
  body.dark #dirbar .mode [data-mode="bike"]::before { background:#80cbc4; } body.dark #dirbar .mode [data-mode="car"]::before { background:#8ab4f8; }
  body.dark #dirbar .mode [data-mode="transit"]::before { background:#ff8bcb; } body.dark #dirbar .mode [data-mode="truck"]::before { background:#bcaaa4; } body.dark #dirbar .mode [data-mode="foot"]::before { background:#aecbfa; }`;
  document.head.appendChild(hues);
  // MJ (Dec 19): the tools bar words stand out more: bolder, a touch bigger, with a soft shadow (same colours)
  const words = document.createElement('style');
  words.textContent = `
  /* two-line labels (Clear Pins, Scan Code) used to squash their icon to a speck: the icon keeps its size, the button grows a little */
  .dock button { height:auto; min-height:54px; } .dock button svg { flex:none; }
  @media (max-width: 420px) { .dock button { min-height:46px; } }
  .dock button { font-weight:700; font-size:13px; color:var(--ink, #202124); text-shadow:0 1px 1.5px rgba(0,0,0,.18); }
  @media (max-width: 420px) { .dock button { font-size:11.5px; letter-spacing:-.15px; } }
  @media (max-width: 370px) { .dock button { font-size:11px; } }
  /* MJ, Dec 21: the tools bar a little wider (about 10%), on every map; the trucking tools column copies it */
  .dock button { width:57px; } @media (max-width: 420px) { .dock button { width:53px; } }
  body.dark .dock button { text-shadow:0 1px 2px rgba(0,0,0,.7); }
  body.hivis.dark .dock button { color:#fff; font-weight:800; }`;
  document.head.appendChild(words);
  // High Visibility (MJ, Dec 19): the same colours, deeper and bolder on light, brighter on dark, with thicker lines
  const hv = document.createElement('style');
  hv.textContent = `
  body.hivis .dock button svg { transform:scale(1.12); } body.hivis .dock button svg [stroke] { stroke-width:3; }
  body.hivis .dock button svg { filter:drop-shadow(0 0 .4px #000); }
  body.hivis .dock #tPoint svg { color:#0b57d0; } body.hivis .dock #tLine svg { color:#0d652d; } body.hivis .dock #tArea svg { color:#7b1fa2; } body.hivis .dock #tMeasure svg { color:#b05a00; }
  body.hivis .dock #tEdit svg { color:#00707a; } body.hivis .dock #tDelete, body.hivis .dock #tDelete svg { color:#c00000; } body.hivis .dock #tTrack svg { color:#a0004e; } body.hivis .dock #tCorr svg { color:#4e342e; }
  body.hivis .dock #moreBtn svg { color:#1a237e; } body.hivis .dock #csTools svg { color:#00695c; }
  body.hivis.dark .dock button svg { filter:none; }
  body.hivis.dark .dock #tPoint svg { color:#4dabff; } body.hivis.dark .dock #tLine svg { color:#00e676; } body.hivis.dark .dock #tArea svg { color:#e040fb; } body.hivis.dark .dock #tMeasure svg { color:#ffd600; }
  body.hivis.dark .dock #tEdit svg { color:#00e5ff; } body.hivis.dark .dock #tDelete, body.hivis.dark .dock #tDelete svg { color:#ff5252; } body.hivis.dark .dock #tTrack svg { color:#ff4081; } body.hivis.dark .dock #tCorr svg { color:#e0b48a; }
  body.hivis.dark .dock #moreBtn svg { color:#8c9eff; } body.hivis.dark .dock #csTools svg { color:#1de9b6; }
  body.hivis #dirbar .dh button::before, body.hivis #dirbar .mode [data-mode]::before { width:17px !important; height:17px !important; filter:drop-shadow(0 0 .6px #000); }
  body.hivis #dirbar .dh #dsSave::before { background:#b05a00; } body.hivis #dirbar .dh #dsShare::before { background:#0d652d; } body.hivis #dirbar .dh #dirRoute::before { background:#7b1fa2; }
  body.hivis #dirbar .mode [data-mode="bike"]::before { background:#00695c; } body.hivis #dirbar .mode [data-mode="car"]::before { background:#0b57d0; }
  body.hivis #dirbar .mode [data-mode="transit"]::before { background:#a0004e; } body.hivis #dirbar .mode [data-mode="truck"]::before { background:#4e342e; } body.hivis #dirbar .mode [data-mode="foot"]::before { background:#1a237e; }
  body.hivis.dark #dirbar .dh button::before, body.hivis.dark #dirbar .mode [data-mode]::before { filter:none; }
  body.hivis.dark #dirbar .dh #dsSave::before { background:#ffd600; } body.hivis.dark #dirbar .dh #dsShare::before { background:#00e676; } body.hivis.dark #dirbar .dh #dirRoute::before { background:#e040fb; }
  body.hivis.dark #dirbar .mode [data-mode="bike"]::before { background:#1de9b6; } body.hivis.dark #dirbar .mode [data-mode="car"]::before { background:#4dabff; }
  body.hivis.dark #dirbar .mode [data-mode="transit"]::before { background:#ff4081; } body.hivis.dark #dirbar .mode [data-mode="truck"]::before { background:#e0b48a; } body.hivis.dark #dirbar .mode [data-mode="foot"]::before { background:#8c9eff; }
  body.hivis #zoomPill { border-width:3px; } body.hivis #zoomPill svg [stroke] { stroke-width:3.2; } body.hivis #zoomPill #zpRe { color:#0b57d0; } body.hivis.dark #zoomPill #zpRe { color:#4dabff; }`;
  document.head.appendChild(hv);

  // the layers menu works out its own height from the screen; give it the visible screen, not the whole page
  function fitOpen() {
    const lm = document.querySelector('.layers .lmenu');
    if (lm && !lm.hidden) {
      const sc = document.body.classList.contains('bigmap') ? 1.2 : 1;
      // start below the search bar and any note under it, so the top of the menu isn't covered either
      let need = 0;
      // Jan 1 (tweak 4): the menu could open about 100 px down or narrow, because only the first ".top" on the page was
      // looked at, and on some maps that's an empty holder for the map's name. Now every bar or note counts only if it is
      // really showing near the top and sits over the menu's own column
      const lr = lm.getBoundingClientRect();
      document.querySelectorAll('.top, #note').forEach(e => { if (e.hidden || getComputedStyle(e).display === 'none' || getComputedStyle(e).visibility === 'hidden') return;
        const r = e.getBoundingClientRect(); if (!r.height || r.top > innerHeight * 0.4 || r.right <= lr.left + 4 || r.left >= lr.right - 4) return;
        const kids = [...e.children].filter(c => c.offsetParent && c.getBoundingClientRect().height > 0); const b = kids.length ? Math.max(...kids.map(c => c.getBoundingClientRect().bottom)) : r.bottom;
        need = Math.max(need, Math.min(r.bottom, b) + 6); });
      const host = lm.parentElement.getBoundingClientRect().top;
      const off = Math.max(0, Math.round((need - host) / sc));
      if (lm.style.top !== off + 'px') lm.style.top = off + 'px';
      const top = lm.getBoundingClientRect().top;
      // Friday build: end above the three-line button and the bottom bar, so nothing on the map sits on the menu
      let bot = visibleHeight() - 12;
      ['#csTools', '#locate', '#mtBar'].forEach(q => { const e = document.querySelector(q); if (e && !e.hidden && getComputedStyle(e).display !== 'none') { const r = e.getBoundingClientRect(); if (r.height && r.top > top + 150) bot = Math.min(bot, r.top - 10); } });
      lm.style.maxHeight = Math.max(150, (bot - top) / sc) + 'px';
    }
  }
  const lmBtn = document.querySelector('.layers > button');
  if (lmBtn) lmBtn.addEventListener('click', () => { setTimeout(fitOpen, 0); setTimeout(fitOpen, 260); });   // once more after the other sizing code has run (tweak 4)
  const lm0 = document.querySelector('.layers .lmenu');
  if (lm0) new MutationObserver(() => setTimeout(fitOpen, 0)).observe(lm0, { attributes: true, attributeFilter: ['hidden'] });

  // ---------- 2b. nothing opens underneath the tools bar ----------
  // MJ (Dec 19): a panel opened from the tools bar was partly underneath it and couldn't be read. Any panel or menu
  // that starts at the left edge moves to the right of the tools bar while the bar is showing, and sits above it.
  const PANELS = ['dirbar', 'nearbar', 'corrbar', 'rangebar', 'wpbar', 'trackbar', 'hosbar', 'goldbar', 'talkPanel'];
  const shown = e => e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  function clearDock() {
    const dk = document.querySelector('.dock');
    const dr = shown(dk) ? dk.getBoundingClientRect() : null;
    const edge = dr && dr.width ? Math.round(dr.right + 8) : 0;
    PANELS.forEach(id => {
      const e = document.getElementById(id); if (!e) return;
      if (!edge || !shown(e)) { if (e.dataset.mfLeft) { e.style.left = ''; e.style.maxWidth = ''; e.style.zIndex = ''; delete e.dataset.mfLeft; } return; }
      if (e.dataset.mfLeft === String(edge)) return;
      e.dataset.mfLeft = String(edge);
      e.style.left = edge + 'px'; e.style.maxWidth = `calc(100% - ${edge + 12}px)`; e.style.zIndex = '1002';
    });
    // menus that sit beside the bar (More, colours, drawing) stay above it and start right of it
    document.querySelectorAll('.pop-up').forEach(e => {
      if (!edge || !shown(e)) return;
      const r = e.getBoundingClientRect();
      if (r.left < edge) e.style.left = edge + 'px';
    });
    // the layers menu opens from the right; keep its left edge clear of the bar
    const lm = document.querySelector('.layers .lmenu');
    if (lm && shown(lm)) {
      const sc = document.body.classList.contains('bigmap') ? 1.2 : 1;
      // Jan 1 (tweak 4): the width came from the menu's right edge as it was just then, and while it was still sliding open
      // that edge wasn't where it ends up, so the menu sometimes opened narrow. The screen's edge doesn't move.
      const room = Math.floor((innerWidth - 10 - (edge || 8)) / sc);
      const want = room > 150 ? room + 'px' : '';
      if (lm.style.maxWidth !== want) lm.style.maxWidth = want;
    }
  }
  setInterval(() => { if (!document.hidden) clearDock(); }, 2500);   // taps, transitions and panels opening call it straight away
  { const mo = new MutationObserver(() => setTimeout(clearDock, 0)); const watch = () => { PANELS.forEach(id => { const e = document.getElementById(id); if (e && !e._mfWatch) { e._mfWatch = 1; mo.observe(e, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] }); } }); const dk = document.querySelector('.dock'); if (dk && !dk._mfWatch) { dk._mfWatch = 1; mo.observe(dk, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] }); } }; watch(); setTimeout(watch, 3000); new MutationObserver(watch).observe(document.body, { childList: true }); }
  ['click', 'transitionend'].forEach(ev => document.addEventListener(ev, () => setTimeout(clearDock, 30), true));

  // ---------- 3. the More menu in foldable sections ----------
  const menu = document.getElementById('menu');
  if (!menu) { fit(); return; }
  const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'with']);
  const title = t => t.replace(/[A-Za-z][A-Za-z']*/g, (w, i) => (i > 0 && SMALL.has(w.toLowerCase()) && /[A-Za-z]/.test(t.slice(i + w.length))) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1));   // standard title case: the last word is capitalised too
  const ICON = {
    files: '<path d="M5 4h9l5 5v11H5Z" fill="#1e88e5"/><path d="M14 4v5h5" fill="#90caf9"/>',
    maps: '<path d="M4 6.5 9 4l6 2.5L20 4v13.5L15 20l-6-2.5L4 20Z" fill="#1a73e8"/><path d="M9 4v13.5m6-11V20" stroke="#fff" stroke-width="1.4"/>',
    places: '<path d="M12 2.5a7 7 0 0 0-7 7c0 5.2 7 12 7 12s7-6.8 7-12a7 7 0 0 0-7-7Z" fill="#d93025"/><circle cx="12" cy="9.5" r="2.6" fill="#fff"/>',
    privacy: '<path d="M12 2.5 4.5 5.5v6c0 4.8 3.2 8.6 7.5 10 4.3-1.4 7.5-5.2 7.5-10v-6Z" fill="#3949ab"/><rect x="9" y="11" width="6" height="5" rx="1" fill="#fff"/><path d="M10.2 11V9.6a1.8 1.8 0 0 1 3.6 0V11" fill="none" stroke="#fff" stroke-width="1.5"/>',
    settings: '<circle cx="12" cy="12" r="8" fill="#fb8c00"/><circle cx="12" cy="12" r="3" fill="#fff"/>',
    share: '<circle cx="18" cy="5" r="3" fill="#00897b"/><circle cx="6" cy="12" r="3" fill="#00897b"/><circle cx="18" cy="19" r="3" fill="#00897b"/><path d="m8.2 10.8 7.6-4.4m-7.6 6.8 7.6 4.4" stroke="#00897b" stroke-width="2"/>',
    truck: '<path d="M2 16V7h11v9M13 10h4l3 3v3h-7" fill="#e65100"/><circle cx="6" cy="17" r="2" fill="#263238"/><circle cx="17" cy="17" r="2" fill="#263238"/>',
    more: '<circle cx="6" cy="12" r="2" fill="#5f6368"/><circle cx="12" cy="12" r="2" fill="#5f6368"/><circle cx="18" cy="12" r="2" fill="#5f6368"/>' };
  // where each item goes; anything an add-on adds later that isn't listed lands in More
  const GROUPS = [
    { id: 'files', name: 'Files & Backup', ids: ['import', 'export', 'backupBtn', 'restoreBtn', 'clear', 'exportBtn', 'importBtn'] },
    { id: 'maps', name: 'Maps', ids: ['mapsBtn', 'offlineBtn'] },
    { id: 'privacy', name: 'Privacy', ids: ['appLockBtn', 'autoWipeBtn', 'ghostBtn', 'homeZonesBtn', 'panicBtn'] },
    // Build 135 (MJ): Places is gone from More: Store Pins by State moved to the search panel (its picker is a drop-down there);
    // Nearby Places and Radius Circle stay hidden (Build I-1), so they sit in More unseen
    { id: 'places', name: 'Places', ids: ['placesHubBtn', 'rangeBtn'] },   // Build 141 (MJ's Build 11): Places Hub, A to Z before Range Finder   // Build 139 (MJ's Build 9): Range Finder takes Nearby Places' spot   // Build I-1: Nearby Places and Radius Circle are hidden (the search pull-up's Nearby and a place's Radius button do the same); Activities moved to Layers > My Travels
    { id: 'settings', name: 'Settings', ids: ['unitsBtn', 'helpBtn', 'suggestBtn', 'feedsBtn', 'zoomBtnsBtn', 'autoSwBtn'] },
    { id: 'share', name: 'Share', ids: ['shareMe', 'shareView'] },
    { id: 'truck', name: 'Trucking', ids: [] },
    { id: 'more', name: 'More', ids: [] }];
  const home = new Map(); GROUPS.forEach(g => g.ids.forEach(id => home.set(id, g.id)));
  const KEY = 'myMapMoreOpen';
  let open = ''; try { open = mltLS.getItem(KEY) || ''; } catch { }
  const box = {};
  const chev = '<svg class="mf-c" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 10 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  [...GROUPS].sort((a, b) => a.id === 'more' ? 1 : b.id === 'more' ? -1 : a.name.localeCompare(b.name)).forEach(g => {
    const w = document.createElement('div'); w.className = 'mf-g'; w.dataset.g = g.id;
    w.innerHTML = `<button type="button" class="mf-h" aria-expanded="false"><svg class="mf-i" viewBox="0 0 24 24" aria-hidden="true">${ICON[g.id]}</svg><span class="mf-t"></span>${chev}</button><div class="mf-b" hidden></div>`;
    w.querySelector('.mf-t').textContent = g.name;
    w.querySelector('.mf-h').addEventListener('click', e => { e.stopPropagation(); open = open === g.id ? '' : g.id; try { mltLS.setItem(KEY, open); } catch { } paint(); });
    box[g.id] = { w, body: w.querySelector('.mf-b'), head: w.querySelector('.mf-h') };
  });
  const isItem = el => (el.tagName === 'BUTTON' || el.tagName === 'LABEL') && !el.classList.contains('mf-h') && !el.classList.contains('mf-sh');
  // MJ (Dec 20): Screen & Battery (Bigger Map Text, Night Mode, High Visibility, Battery Saver, Clean Screen While Driving,
  // and in the app Keep Screen On and Background Tracking) moved out of Layers into More \u203a Settings, as one folded block.
  // Build I-1 (MJ, Dec 22-23): Zoom Buttons and Remember Live Feeds join them, A to Z
  const SCREEN = ['bigText', 'nightBtn', 'hivisBtn', 'saverBtn', 'cleanDriveBtn', 'screenOnBtn', 'bgTrackBtn', 'zoomBtnsBtn', 'feedsBtn', 'liveTimerBtn'];   // Build 133: Auto-Off After 30 Minutes joins them
  const scr = document.createElement('div'); scr.className = 'mf-sub'; scr.id = 'screenSub';
  scr.innerHTML = `<button type="button" class="mf-sh" aria-expanded="false"><svg class="mf-i" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="#2e7d32"/><rect x="9" y="6" width="6" height="11" fill="#fff"/></svg><span class="mf-st">Screen &amp; Battery</span>${chev}</button><div class="mf-sb mt-trim" hidden></div>`;
  const scrBody = scr.querySelector('.mf-sb'), scrHead = scr.querySelector('.mf-sh');
  scrHead.addEventListener('click', e => { e.stopPropagation(); const on = scrBody.hidden; scrBody.hidden = !on; scrHead.setAttribute('aria-expanded', String(on)); });
  const subName = el => el.classList && el.classList.contains('mf-sub') ? 'Screen & Battery' : null;
  function moveScreen() {
    let moved = false;
    SCREEN.forEach(id => { const el = document.getElementById(id); if (el && el.parentNode !== scrBody) { titleItem(el); scrBody.appendChild(el); moved = true; } });
    // a plain on/off switch gets an On or Off pill (the ones whose name already says their setting, like Night Mode, don't)
    SCREEN.forEach(id => { const el = document.getElementById(id); if (el && (el.hasAttribute('aria-pressed') || el.getAttribute('role') === 'switch') && !/:/.test(el.textContent)) el.classList.add('sw-pill'); });
    const lab = el => [...el.childNodes].filter(n => !(n.classList && (n.classList.contains('aa') || n.tagName === 'svg'))).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();   // labels can sit in a span
    [...scrBody.children].filter(isItem).sort((x, y) => lab(x).localeCompare(lab(y))).forEach(el => scrBody.appendChild(el));
    scr.hidden = ![...scrBody.children].some(el => isItem(el) && !el.hidden);
    return moved;
  }
  const nameOf = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  function titleItem(el) {
    const n = [...el.childNodes].find(x => x.nodeType === 3 && x.textContent.trim());
    if (n) { const t = title(n.textContent); if (t !== n.textContent) n.textContent = t; }
  }
  let busy = false;
  function sweep() {
    busy = true;
    [...menu.children].forEach(el => {
      if (el.classList.contains('mf-g')) return;
      if (!isItem(el)) { if (el.tagName === 'INPUT') return; return; }
      const g = home.get(el.id) || (el.querySelector('input[type=file]#import') ? 'files' : 'more');
      titleItem(el); box[g].body.appendChild(el);
    });
    // Screen & Battery sits in Settings as its own folded block
    if (scr.parentNode !== box.settings.body) box.settings.body.appendChild(scr);
    moveScreen();
    // each section A to Z (the Screen & Battery block goes by its name)
    Object.values(box).forEach(b => [...b.body.children].filter(el => isItem(el) || subName(el)).sort((x, y) => (subName(x) || nameOf(x)).localeCompare(subName(y) || nameOf(y))).forEach(el => b.body.appendChild(el)));
    Object.values(box).forEach(b => { if (b.w.parentNode !== menu) menu.appendChild(b.w); });
    // keep the sections in order at the end of the menu
    [...GROUPS].sort((a, b) => a.id === 'more' ? 1 : b.id === 'more' ? -1 : a.name.localeCompare(b.name)).forEach(g => menu.appendChild(box[g.id].w));
    paint(); busy = false;
  }
  function paint() {
    Object.entries(box).forEach(([id, b]) => {
      const any = [...b.body.children].some(el => isItem(el) && !el.hidden);
      if (b.w.hidden !== !any) b.w.hidden = !any;
      const on = any && open === id;
      if (b.head.getAttribute('aria-expanded') !== String(on)) b.head.setAttribute('aria-expanded', String(on));
      if (b.body.hidden !== !on) b.body.hidden = !on;
    });
  }
  new MutationObserver(ms => {
    if (busy) return;
    if (ms.some(m => m.type === 'childList' && m.target === menu && [...m.addedNodes].some(n => n.nodeType === 1 && isItem(n)))) sweep();
    else if (ms.some(m => m.type === 'attributes' && !m.target.classList.contains('mf-g') && !m.target.classList.contains('mf-b'))) paint();
  }).observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  sweep();
  // the app adds Keep Screen On and Background Tracking to Layers a little later: bring them across too
  { const lm = document.querySelector('.layers .lmenu'); if (lm) new MutationObserver(() => { if (SCREEN.some(id => { const e = document.getElementById(id); return e && e.parentNode !== scrBody; })) { moveScreen(); } }).observe(lm, { childList: true, subtree: true }); }
  new MutationObserver(() => { const h = ![...scrBody.children].some(el => isItem(el) && !el.hidden); if (scr.hidden !== h) scr.hidden = h; }).observe(scrBody, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  fit();
  if (window.mapthis316) window.mapthis316.menuFit = { fit, visibleHeight, sweep, paint, moveScreen };
})();

/* Tools bar in A to Z order (MJ, Dec 19: "Everything is alphabetized"). The Tools and close
   buttons stay first; every other tool, including ones add-ons put in later, is sorted by its
   label, then Delete, and More at the very bottom (MJ: "the only exception for the
   alphabetized rule"). */
(function () {
  const dock = document.querySelector('.dock'); if (!dock) return;
  const FIXED_FIRST = ['csTools', 'csClose'], TAIL = ['tDelete', 'moreBtn'];
  const label = b => (b.textContent || '').trim().toLowerCase();
  function sortDock() {
    dock.querySelectorAll(':scope > .sep').forEach(s => s.remove());
    const kids = [...dock.children];
    const mid = kids.filter(b => !FIXED_FIRST.includes(b.id) && !TAIL.includes(b.id));
    const want = [...FIXED_FIRST.map(id => dock.querySelector(':scope > #' + id)).filter(Boolean),
      ...mid.slice().sort((a, b) => label(a).localeCompare(label(b))), ...TAIL.map(id => dock.querySelector(':scope > #' + id))].filter(Boolean);
    if (want.every((b, i) => kids[i] === b)) return;
    want.forEach(b => dock.appendChild(b));
  }
  new MutationObserver(sortDock).observe(dock, { childList: true });
  sortDock();
  if (window.mapthis316) window.mapthis316.sortDock = sortDock;
})();

/* Fun font for headings and map banners only (MJ picked Fredoka, Dec 19). Kept in the app's own
   files, never loaded from Google. Directions, labels and turn-by-turn stay in the plain font.
   Fredoka is under the SIL Open Font License, see fonts/Fredoka-OFL.txt. */
(function () {
  const st = document.createElement('style');
  st.textContent = `@font-face { font-family:'MTFun'; src:url('fonts/fredoka-600.woff2') format('woff2'); font-weight:600; font-display:swap; }
  #mapPill, #dirTo, dialog h2, #helpBox h2, #routeMenu .rs-h3, .mf-h b, .lmenu .mg-h { font-family:'MTFun', system-ui, sans-serif; letter-spacing:.2px; }`;
  document.head.appendChild(st);
})();
// MJ (Dec 23, "declutter the screen"): the map credits show as one short line of small grey text at the bottom left for
// about five seconds when the map opens, or until the map is touched, then fold away. A layer with its own credit shows
// its line the same way when it's switched on. Credits whose providers ask for them to stay on the map while their layer
// shows (Esri imagery and hillshade, TomTom and HERE traffic) stay as that same small line while those layers are on.
// The full list, with links, is in Help > Map Credits (OpenStreetMap's guideline allows this; see the release notes).
(() => {
  const app = window.mapthis316 || {}, map = app.map;
  const ac = map && map.attributionControl; if (!ac || typeof ac.getContainer !== 'function') return;
  try { ac.setPosition('bottomleft'); } catch { }
  ac.setPrefix(false);   // no Leaflet flag: the line stays short (Leaflet is credited in Help)
  const el = ac.getContainer(); if (!el) return;
  el.classList.add('mt-attr');
  const STAY = /Esri|TomTom|\bHERE\b/;   // providers whose terms ask for the credit on the map while their layer shows
  let until = 0, t = 0;
  const stay = () => STAY.test(el.textContent || '');
  function place() {
    // sit just above whatever is along the bottom left (the coordinates box, the round three-dot button, the directions bar)
    let low = innerHeight;
    // Build I-1 fix (Dec 24, MJ's screenshot): the Tools and mode buttons of the bottom bar count too, so the scale bar sits above them
    for (const id of ['liveLL', 'csPeek', 'dirbar', 'navBot', 'tkChip', 'csTools', 'mtMode', 'gpsPanel']) {   // gpsPanel: the GPS Readout Panel (MJ, Dec 24)
      const e = document.getElementById(id); if (!e || !e.offsetParent) continue;
      const r = e.getBoundingClientRect(); if (r.height && r.left < innerWidth * 0.6 && r.bottom > innerHeight - 260) low = Math.min(low, r.top);
    }
    // Jan 1 (fix batch, item 4): the Layers tab floating just above the directions panel counts too
    { const t = document.getElementById('pillTab'); if (t && !t.hidden && t.classList.contains('pt-float')) { const r = t.getBoundingClientRect(); if (r.height && r.left < innerWidth * 0.6) low = Math.min(low, r.top); } }
    el.parentElement.style.bottom = Math.max(0, Math.round(innerHeight - low + 2)) + 'px';
    // MJ (Dec 24): miles and kilometres sit side by side just underneath the search bar while it shows
    const sc = document.querySelector('.leaflet-control-scale'), bar = document.getElementById('mtBar');
    if (sc) {
      const br = bar && bar.offsetParent && getComputedStyle(bar).display !== 'none' ? (bar.querySelector('#searchForm') || bar).getBoundingClientRect() : null;
      const under = !!(br && br.height && br.bottom < innerHeight);
      // an ancestor of the map corner moves fixed items, so the scale moves to the page while it sits under the bar
      if (!sc._mtHome) sc._mtHome = sc.parentElement;
      if (under && sc.parentElement !== document.body) document.body.appendChild(sc);
      else if (!under && sc.parentElement !== sc._mtHome) sc._mtHome.appendChild(sc);
      sc.classList.toggle('mt-scale-under', under);
      // Jan 1 (fix batch, item 5): on a phone the room under the search bar can be a sliver, so the scale was squeezed there;
      // when it doesn't fit underneath, it sits just above the search bar instead, in the open middle
      const sh = sc.offsetHeight || 14, vv = window.visualViewport, seen = vv ? Math.min(innerHeight, vv.height + vv.offsetTop) : innerHeight, above = under && seen - br.bottom < sh + 4;
      sc.classList.toggle('mt-scale-above', above);
      if (under) { sc.style.top = Math.round(above ? br.top - sh - 6 : br.bottom + 1) + 'px'; sc.style.left = Math.round(br.left + br.width / 2) + 'px'; }
      else { sc.style.top = ''; sc.style.left = ''; }
    }
    // MapLibre test (Jan 1, 2027, MJ: the credit showed mid-screen, over the map above the GPS Readout Panel): while the
    // search bar shows, the credit sits in the bottom left corner under it, where the scale bar is, for its few seconds
    // (the scale bar steps aside meanwhile); one line, with the full list in Help > Map Credits
    const bar2 = document.getElementById('mtBar'), br2 = bar2 && bar2.offsetParent && getComputedStyle(bar2).display !== 'none' ? (bar2.querySelector('#searchForm') || bar2).getBoundingClientRect() : null;
    const showing = !el.classList.contains('mt-attr-off');
    document.body.classList.toggle('mt-attr-showing', showing && !!(br2 && br2.height && br2.bottom < innerHeight));
    if (br2 && br2.height && br2.bottom < innerHeight) el.parentElement.style.bottom = Math.max(0, Math.round(innerHeight - br2.bottom - 1 - (el.offsetHeight || 13))) + 'px';
  }
  function paint() {
    const show = Date.now() < until || stay();
    el.classList.toggle('mt-attr-off', !show);
    place();   // the scale bar shares this corner, so it's kept clear even while the credit line is hidden
  }
  function showFor(ms) { until = Date.now() + ms; clearTimeout(t); t = setTimeout(paint, ms + 30); paint(); }
  showFor(5000);
  map.getContainer().addEventListener('pointerdown', () => { if (until > Date.now()) { until = 0; paint(); } }, { capture: true, passive: true });
  map.on('layeradd', e => { if (e.layer && typeof e.layer.getAttribution === 'function' && e.layer.getAttribution()) setTimeout(() => showFor(5000), 0); });
  map.on('layerremove', () => setTimeout(paint, 0));
  addEventListener('resize', () => place());
  { let q = 0; new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; place(); }); }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); setInterval(() => { if (!document.hidden) place(); }, 2000); }   // bars come and go (directions, driving, live coordinates)
  const css = document.createElement('style');
  css.textContent = `
  .leaflet-control-attribution.mt-attr { background:none !important; box-shadow:none !important; padding:0 6px !important; margin:0 0 2px 0 !important;
    font:500 10px/1.3 system-ui, sans-serif !important; color:#5f6368 !important; max-width:calc(100vw - 90px); white-space:normal; pointer-events:auto;
    text-shadow:0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff; }
  .leaflet-control-attribution.mt-attr a { color:inherit !important; text-decoration:none; }
  body.dark .leaflet-control-attribution.mt-attr { color:#c8cdd3 !important; text-shadow:0 0 2px #000, 0 0 2px #000, 0 0 3px #000; }
  .leaflet-control-attribution.mt-attr.mt-attr-off { display:none !important; }
  .leaflet-control-attribution.mt-attr { white-space:nowrap !important; overflow:hidden; text-overflow:ellipsis; max-width:calc(100vw - 12px) !important; }
  body.mt-attr-showing .leaflet-control-scale.mt-scale-under:not(.mt-scale-above) { visibility:hidden !important; }
  .leaflet-control-scale.mt-scale-under.mt-scale-above .leaflet-control-scale-line { border-width:2px 2px 0 !important; border-bottom:0 !important; }
  .leaflet-control-scale.mt-scale-under { position:fixed !important; margin:0 !important; transform:translateX(-50%); z-index:1000;
    display:flex !important; flex-direction:row !important; align-items:center; gap:8px; pointer-events:none; }
  .leaflet-control-scale.mt-scale-under .leaflet-control-scale-line { margin:0 !important; border-width:0 2px 2px !important; border-top:0 !important;
    font:700 9px/1 system-ui, sans-serif !important; padding:0 3px !important; }`;
  document.head.appendChild(css);
  app.mapCredits = { show: () => showFor(5000) };
})();

// ---------- stacked warning banners (MJ, top priority): banners that show at the same time stack, never on top of each other ----------
// Heads-up, speed camera, steep grade, state line, exit, and the Walkie-Talkie banners all sit near the top center. When two or
// more show at once (or one would sit under the turn banner or search bar), they line up one under the other, most urgent first.
(() => {
  const IDS = ['headsBanner', 'camWarn', 'gradeBanner', 'stateBanner', 'exitBanner', 'tkNotice', 'tkBanner', 'tkInvite'];
  const seen = new Set(); let raf = 0;
  const vis = e => e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().height > 0;
  function place() {
    raf = 0;
    const els = IDS.map(id => document.getElementById(id)).filter(Boolean);
    els.forEach(e => { if (e.dataset.stk) { e.style.top = ''; delete e.dataset.stk; } });   // back to their own spots, then measure
    const on = els.filter(vis); if (!on.length) return;
    let floor = 0;
    const rs = on.map(e => e.getBoundingClientRect());
    // Build 132: only what sits above the banners counts (held sideways the turn banner is in the left column, beside them)
    const bl = Math.min(...rs.map(r => r.left)), br = Math.max(...rs.map(r => r.right));
    for (const sel of ['#navTop', '.top', '#dirbar:not(.ds)', '#mapPill']) { const e = document.querySelector(sel); if (vis(e)) { const r = e.getBoundingClientRect(); if (r.top < innerHeight * 0.4 && r.left < br && r.right > bl) floor = Math.max(floor, r.bottom + 6); } }
    const clash = rs.some((r, i) => r.top < floor || rs.some((q, j) => j !== i && r.top < q.bottom && q.top < r.bottom && r.left < q.right && q.left < r.right));
    if (!clash) return;
    let y = Math.max(floor, Math.min(...rs.map(r => r.top)));
    on.forEach((e, i) => { const pr = (e.offsetParent || document.body).getBoundingClientRect(); e.style.top = Math.round(y - pr.top) + 'px'; e.dataset.stk = '1'; y += rs[i].height + 6; });
  }
  const soon = () => { if (!raf) raf = requestAnimationFrame(place); };
  const mo = new MutationObserver(soon);
  function watch() { IDS.forEach(id => { const e = document.getElementById(id); if (e && !seen.has(e)) { seen.add(e); mo.observe(e, { attributes: true, attributeFilter: ['hidden', 'class'], childList: true, subtree: true, characterData: true }); soon(); } }); }
  new MutationObserver(watch).observe(document.body, { childList: true });
  ['#tkUi'].forEach(s => { const e = document.querySelector(s); if (e) new MutationObserver(watch).observe(e, { childList: true }); });
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // navigation, menus
  addEventListener('resize', soon); watch(); setTimeout(watch, 3000);
  (window.mapthis316 || {}).stackBanners = place;
})();
