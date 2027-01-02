// MapTHis316 add-on (Build 132, Landscape Mode; MJ's plan): "Landscape mode for the whole app: toolbar, menus, search,
// directions, navigation panel, speedometer and banners all fit a sideways screen on every map, with the map kept as clear
// as possible; every build after this one gets checked both ways up."
// Held sideways (a phone on its side: wider than tall, under 500 px tall), the screen splits in two:
//   - a column down the left side holds the search bar, its pull-up panel, the Tools, More and Layers menus, the
//     directions sheet, and while navigating the turn banner (with its lane strip) on top and the driving bar below;
//   - the rest is map. The speed box, speed limit sign, zoom buttons and Recenter stay down the right edge, the Layers,
//     Compass and 3D pill sits at the top of the map just right of the column, and toasts and notes sit over the map part.
// While navigating, the 3D drive view puts you in the middle of the map part (not under the column), so the road ahead
// is in clear view. The Faster Route card sits at the bottom of the map part, behind you, never on the road ahead.
// A phone with a notch or rounded corners keeps everything inside its safe area on both sides.
// Held upright, none of this applies: every rule below sits inside the sideways-only media query.
// Battery: no timers; one media query listener and the body's class changes.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const body = document.body;
  const Q = '(orientation: landscape) and (max-height: 500px)';
  const mq = window.matchMedia ? matchMedia(Q) : { matches: false };
  const on = () => !!mq.matches;

  const css = document.createElement('style');
  css.id = 'mtLandscape';
  css.textContent = `
  @media ${Q} {
  :root { --ls-l:env(safe-area-inset-left, 0px); --ls-r:env(safe-area-inset-right, 0px);
    --ls-t:var(--mt-sat, env(safe-area-inset-top, 0px)); --ls-b:var(--mt-sab, env(safe-area-inset-bottom, 0px));
    --ls-w:min(380px, 46vw);                         /* the side column */
    --ls-x:calc(12px + var(--ls-l));                 /* its left edge */
    --ls-cr:calc(var(--ls-x) + var(--ls-w));         /* its right edge */
    --ls-mid:calc((var(--ls-cr) + 12px + 100vw - 72px - var(--ls-r)) / 2);   /* the middle of the map part (the right edge keeps its buttons) */
    --ls-free:calc(100vw - var(--ls-cr) - 100px - var(--ls-r));               /* how wide something over the map part can be */
    --ls-vh:var(--vbot, 100vh);                      /* the part of the screen you can see (menu-fit.js) */
    --ls-up:calc(126px + var(--ls-b));               /* menus end just above the three-line Tools button */
    --ls-sc:1; }
  body.bigmap { --ls-sc:1.2; }                       /* Bigger Map Text scales the map's own buttons (and their menus) */

  /* the search bar row: in the column, along the bottom */
  html body #mtBar.top { left:var(--ls-x); right:auto; width:var(--ls-w); }
  html body #mtBar #results { max-height:calc(var(--ls-vh) - 80px - var(--ls-t) - var(--ls-b)); }
  html body #csTools.mt-cs, html body #gpsPanel { left:var(--ls-x); }
  html body #locate.mt-rc, html body #zoomPill { right:calc(12px + var(--ls-r)); }
  html body:not(.directions):not(.navigating) #spWrap { right:calc(12px + var(--ls-r)); }
  html body #navLim { right:calc(10px + var(--ls-r)); }
  html body.directions #navLim { bottom:calc(150px + 92px + 12px + var(--ls-b)); }   /* the limit sign clears the top of the speed box */
  html body #liveLL { left:var(--ls-mid); max-width:var(--ls-free) !important; }   /* the live coordinates (Land Nav & Trails Map) */
  html body #mtModeList { max-height:calc(var(--ls-vh) - 80px - var(--ls-t) - var(--ls-b)); overflow-y:auto; }

  /* Tools, More and the colour palette: the column, from the top down to just above the Tools button */
  html body #mtTools { left:var(--ls-x); bottom:var(--ls-up); max-height:calc(var(--ls-vh) - var(--ls-up) - 12px - var(--ls-t)); }
  html body #menu, html body #palette { left:var(--ls-x) !important; top:auto !important; bottom:var(--ls-up) !important; max-width:var(--ls-w) !important;
    max-height:calc(var(--ls-vh) - var(--ls-up) - 12px - var(--ls-t)) !important; }
  html body #menu { width:var(--ls-w); box-sizing:border-box; }

  /* the Layers, Compass and 3D pill: top of the map part, just right of the column; Layers opens down the column */
  html body .leaflet-top.leaflet-right .mt-pill.mt-top.leaflet-control { left:calc((var(--ls-cr) + 12px) / var(--ls-sc)) !important; transform:none !important;
    top:calc((12px + var(--ls-t)) / var(--ls-sc)) !important; }
  html body .mt-pill.mt-top .layers .lmenu { left:calc(var(--ls-x) / var(--ls-sc)) !important; top:calc((12px + var(--ls-t)) / var(--ls-sc)) !important; transform:none !important;
    width:calc(var(--ls-w) / var(--ls-sc)) !important; max-width:calc(var(--ls-w) / var(--ls-sc)) !important; box-sizing:border-box;
    max-height:calc((var(--ls-vh) - var(--ls-up) - 12px - var(--ls-t)) / var(--ls-sc)) !important; }
  /* the map's name (on the maps other than My Map) sits just under the pill, lined up with it */
  html body #mapPill { margin:calc(48px * var(--ls-sc) + 8px) 0 0 var(--ls-cr); transform:none; max-width:calc(100vw - var(--ls-cr) - 108px - var(--ls-r)) !important; }

  /* directions: a side sheet down the column, slim at the bottom, up to the full height when opened */
  html body #dirbar.ds { left:var(--ls-x) !important; right:auto !important; width:var(--ls-w) !important; max-width:var(--ls-w) !important; box-sizing:border-box;
    bottom:calc(12px + var(--ls-b)); border-radius:16px; padding-bottom:10px; max-height:62%; }
  html body.ds-full #dirbar.ds { max-height:calc(var(--ls-vh) - 24px - var(--ls-t) - var(--ls-b)); }
  /* the route sheet opened while navigating: beside the column (the turn banner and driving bar stay in view), clear of the speed box */
  html body.navigating.ds-navopen #dirbar.ds { left:calc(var(--ls-cr) + 4px) !important; top:calc(8px + var(--ls-t)); bottom:calc(8px + var(--ls-b));
    width:min(var(--ls-w), calc(100vw - var(--ls-cr) - 92px - var(--ls-r))) !important; max-height:calc(var(--ls-vh) - 16px - var(--ls-t) - var(--ls-b)); }

  /* navigating: the turn banner on top of the column, the driving bar at its foot, the map clear to their right */
  html body #navTop, html body #navBot { left:calc(8px + var(--ls-l)); right:auto; width:var(--ls-w); box-sizing:border-box; }
  html body #navTop .nt { overflow-wrap:anywhere; }
  html body #fastCard { top:auto !important; left:calc(var(--ls-cr) + 12px); right:auto; bottom:calc(8px + var(--ls-b));
    width:min(340px, calc(100vw - var(--ls-cr) - 104px - var(--ls-r))); box-sizing:border-box; max-height:calc(var(--ls-vh) - 24px - var(--ls-t) - var(--ls-b)); overflow-y:auto; }

  /* toasts and notes: over the map part, clear of the column and the right-hand buttons */
  html body #toast { left:var(--ls-mid); max-width:var(--ls-free); box-sizing:border-box; }
  html body #note { left:calc(var(--ls-cr) + 12px); max-width:calc(100vw - var(--ls-cr) - 96px - var(--ls-r)) !important; }
  html body:has(#mapPill:not([hidden])):not(.recording) #note { top:calc(70px + 48px * var(--ls-sc) + var(--ls-t)); }

  /* warning banners (heads-up, cameras, grades, state lines, exits, Walkie-Talkie): centered over the map part, under the pill */
  html body :is(#headsBanner, #camWarn, #gradeBanner, #stateBanner, #exitBanner, #tkNotice, #tkBanner, #tkInvite) { left:var(--ls-mid); max-width:var(--ls-free) !important; box-sizing:border-box; }
  html body :is(#headsBanner, #stateBanner) { width:min(360px, var(--ls-free)); }
  html body :is(#headsBanner, #gradeBanner, #stateBanner):not([data-stk]) { top:calc(20px + 48px * var(--ls-sc) + var(--ls-t)); }
  /* the map credits stay in the column, clear of the pill */
  html body .leaflet-control-attribution.mt-attr { max-width:calc(var(--ls-w) / var(--ls-sc)); }

  /* Build 144: the Land Nav tool cards (Azimuth, Pace Counter, As the Crow Flies, Off Trail Alert) sit at the top, just right of
     the GPS badges and clear of the pill, above the search bar; they scroll inside when they're taller than the room */
  html body #lnDock { left:calc(var(--ls-x, 12px) + 96px); top:calc(12px + var(--ls-t)); max-height:calc(var(--ls-vh) - 84px - var(--ls-t) - var(--ls-b)); overflow-y:auto; pointer-events:auto; }
  /* other panels and windows: never taller or wider than the screen; they scroll inside */
  html body :is(#nearbar, #corrbar, #rangebar, #wpbar, #trackbar, #hosbar, #goldbar, #talkPanel, #tkPanel, #tripTools, #helpBox) {
    max-height:calc(var(--ls-vh) - 24px - var(--ls-t) - var(--ls-b)); max-width:calc(100vw - 24px - var(--ls-l) - var(--ls-r)); overflow-y:auto; }
  html body dialog[open] { max-width:calc(100vw - 24px - var(--ls-l) - var(--ls-r)); }
  }
  /* a short sideways screen (under 400 px tall): the + and - buttons are a little shorter so the right-hand column fits */
  @media ${Q} and (max-height: 400px) {
  html body #zoomPill button { height:40px; }
  }`;
  document.head.appendChild(css);

  // ---------- Jan 1, 2027 (MJ's approved landscape look, version 3, plus the small red X; tweaks 8 to 14) ----------
  // MJ: "Landscape mode needs to be informative and minimal screen hogging." The turn banner hangs from the top edge and
  // the trip panel sits on the bottom edge, both slim, on the left. Closed, the trip panel shows minutes, miles and arrival
  // with a small red X to end; its grip opens a drop menu with Mute, Voice, Layers and End Navigation. SOS sits in the top
  // right corner with the speed box under it and the speed limit sign beside the speed box, all on screen.
  const css3 = document.createElement('style');
  css3.id = 'mtLandscape3';
  css3.textContent = `
  #navX { display:none; }
  @media ${Q} {
  :root { --ls-w:min(300px, 40vw); }
  /* the right edge: SOS in the corner, the speed box under it, the limit sign beside the speed box */
  html body #sosChip { top:calc(8px + var(--ls-t)) !important; right:calc(8px + var(--ls-r)) !important; }
  html body #spWrap, html body:not(.directions):not(.navigating) #spWrap { top:calc(56px + var(--ls-t)) !important; bottom:auto !important; right:calc(8px + var(--ls-r)) !important; }
  html body #navLim, html body.directions #navLim { top:calc(56px + var(--ls-t)) !important; bottom:auto !important; right:calc(84px + var(--ls-r)) !important; transform:scale(.85); transform-origin:top right; }
  /* navigating: the banner hangs from the top edge, the trip panel sits on the bottom edge */
  html body #navTop { top:0 !important; left:calc(8px + var(--ls-l)) !important; width:var(--ls-w) !important; padding:8px 12px !important; border-radius:0 0 16px 16px !important; border-top:0 !important; }
  html body #navTop .na svg { width:44px !important; height:44px !important; }
  html body #navTop .nd { font-size:26px !important; font-weight:800 !important; line-height:1.05 !important; }
  html body #navTop .nt { font-size:17px !important; font-weight:700 !important; line-height:1.15 !important; }
  html body #navTop .nthen { font-size:11px !important; }
  html body #navTop #navLanes { margin-top:2px !important; padding-top:2px !important; transform:scale(.75); transform-origin:left top; margin-bottom:-10px !important; }
  html body:not(.ls-navmenu) #navTop #pillTab { display:none !important; }
  html body #navBot { bottom:0 !important; left:calc(8px + var(--ls-l)) !important; width:var(--ls-w) !important; padding:0 12px calc(6px + var(--ls-b)) !important; border-radius:16px 16px 0 0 !important; border-bottom:0 !important; }
  html body #navBot .nb-grip { display:flex !important; justify-content:center; align-items:center; height:20px !important; padding:0 !important; cursor:pointer; }
  html body #navBot .nb-grip i { width:36px !important; height:4px !important; border-radius:2px !important; }
  html body #navBot .nb-row { gap:8px !important; align-items:center !important; }
  html body #navBot .ne { display:flex !important; flex:1 !important; min-width:0 !important; align-items:center !important; justify-content:space-between !important; flex-direction:row-reverse !important; }
  html body #navBot .nb-left { display:flex !important; align-items:baseline !important; gap:6px !important; white-space:nowrap; }
  html body #navBot .nb-left b { font-size:18px !important; font-weight:800 !important; }
  html body #navBot .nb-left span { font-size:16px !important; font-weight:700 !important; color:inherit !important; }
  html body #navBot .nb-left span::before { content:'\\2022'; margin-right:6px; }
  html body #navBot .nb-arr { display:flex !important; align-items:center !important; gap:4px !important; white-space:nowrap; }
  html body #navBot .nb-arr small { font-size:0 !important; } html body #navBot .nb-arr small svg { width:16px !important; height:16px !important; }
  html body #navBot .nb-arr b { font-size:18px !important; font-weight:800 !important; }
  html body:not(.ls-navmenu) #navBot .nb-ic, html body:not(.ls-navmenu) #navBot #navEnd { display:none !important; }
  html body:not(.ls-navmenu) #navBot #navX { display:grid; place-items:center; flex:none; width:32px; height:32px; border-radius:16px; border:0; padding:0; background:#d93025; color:#fff; }
  /* open: the trip figures keep their own line, the buttons go on the line under it */
  html body.ls-navmenu #navBot .nb-row { flex-wrap:wrap !important; justify-content:center !important; }
  html body.ls-navmenu #navBot .ne { flex:1 1 100% !important; }
  html body.ls-navmenu #navBot .nb-ic { width:44px !important; height:44px !important; min-width:44px !important; }
  html body.ls-navmenu #navBot #navEnd { height:40px !important; min-height:40px !important; margin-top:6px !important; font-size:15px !important; }
  /* Jan 2 (MJ: the red X covered the end of the arrival time): the trip figures are a size smaller and the X a little
     smaller, so minutes, miles and arrival all fit beside it */
  html body #navBot .nb-row { gap:6px !important; }
  html body #navBot .ne { gap:6px !important; }
  /* Jan 2: held sideways the three-dots button sits in the bottom left corner, under the GPS Readout Panel, not on it */
  html body:not(.navigating) #csPeek { top:auto !important; bottom:calc(8px + var(--ls-b)) !important; }
  /* Jan 2: held sideways, the Layers tab (shown when the trip panel's menu is open) sits just right of the turn banner,
     so the opened trip panel can't run into it */
  html body #navTop > #pillTab { top:8px !important; bottom:auto !important; left:calc(100% + 8px) !important; right:auto !important; }
  /* the street you're on: big and easy to read */
  html body #navRoad { font-size:20px !important; font-weight:800 !important; padding:6px 18px !important; border-radius:22px !important; border:2px solid #1a73e8 !important; }
  /* Peek (three dots) sat behind the trip panel's corner: bottom right instead */
  html body.navigating #csPeek { left:auto !important; right:calc(8px + var(--ls-r)) !important; top:auto !important; bottom:calc(8px + var(--ls-b)) !important; }
  /* directions: a slim panel hanging from the top edge, Start always in view, scrolls inside */
  html body #dirbar.ds { top:0 !important; bottom:auto !important; width:min(280px, 38vw) !important; max-width:min(280px, 38vw) !important; border-radius:0 0 16px 16px !important; border-top:0 !important;
    max-height:calc(var(--ls-vh) - 8px - var(--ls-b)) !important; overflow-y:auto !important; padding-bottom:0 !important; }
  html body #dirbar.ds :has(> #navStart) { position:sticky; bottom:0; background:inherit; padding:6px 0 8px; z-index:2; }
  html body #dirbar.ds #navStart { min-height:40px; }
  /* the scale stays small at the bottom right while the directions or navigation show */
  html body.directions .leaflet-control-scale, html body.navigating .leaflet-control-scale { position:fixed !important; left:auto !important; top:auto !important; right:calc(66px + var(--ls-r)) !important; bottom:calc(6px + var(--ls-b)) !important; transform:scale(.8); transform-origin:bottom right; margin:0 !important; }
  /* the Layers menu and search panel use the whole height (only about 3 rows fitted with Safari's bars) */
  html body .mt-pill.mt-top .layers .lmenu { max-height:calc((var(--ls-vh) - 24px - var(--ls-t) - var(--ls-b)) / var(--ls-sc)) !important; z-index:1004; }
  html body #mtBar #results { max-height:calc(var(--ls-vh) - 72px - var(--ls-t) - var(--ls-b)); }
  /* Offline Maps: wider, so it isn't a long narrow scroll */
  html body dialog[open]:has(#pmKeepBox) { width:min(640px, calc(100vw - 24px - var(--ls-l) - var(--ls-r))) !important; max-width:min(640px, calc(100vw - 24px - var(--ls-l) - var(--ls-r))) !important; }
  }`;
  document.head.appendChild(css3);
  // the trip panel's drop menu and the small red X (sideways only; upright nothing changes)
  const navBot = document.getElementById('navBot');
  if (navBot) {
    const row = navBot.querySelector('.nb-row'), end = document.getElementById('navEnd'), grip = navBot.querySelector('.nb-grip');
    if (row && end && !document.getElementById('navX')) {
      const x = document.createElement('button'); x.type = 'button'; x.id = 'navX'; x.title = 'End Navigation'; x.setAttribute('aria-label', 'End Navigation');
      x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      x.addEventListener('click', e => { e.stopPropagation(); end.click(); });
      row.appendChild(x);
    }
    if (grip) {
      grip.setAttribute('role', 'button'); grip.setAttribute('aria-label', 'Show or hide Mute, Voice, Layers and End Navigation'); grip.removeAttribute('aria-hidden'); grip.tabIndex = 0;
      const flip = e => { if (!on()) return; const t = grip.querySelector('span'); if (t && t.textContent) return;   // Tap to Resume keeps its own job
        e.preventDefault(); e.stopPropagation(); body.classList.toggle('ls-navmenu'); };
      grip.addEventListener('click', flip); grip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') flip(e); });
    }
    new MutationObserver(() => { if (!body.classList.contains('navigating') && body.classList.contains('ls-navmenu')) body.classList.remove('ls-navmenu'); })   // only when set, so it can't loop.observe(body, { attributes: true, attributeFilter: ['class'] });
  }

  // where you sit across the screen in the 3D drive view: the middle of the map part while navigating sideways
  function pivotX(W) {
    W = W || innerWidth;
    if (!on() || !body.classList.contains('navigating')) return W / 2;
    const nt = document.getElementById('navTop');
    const r = nt && nt.offsetHeight ? nt.getBoundingClientRect() : null;
    const left = r && r.right < W * 0.6 ? r.right + 12 : 0, right = W - 80;   // the speed box and limit sign keep the right edge
    return right - left > 200 ? Math.round((left + right) / 2) : W / 2;
  }
  // re-lay the drive view when navigating starts or stops, or the phone turns
  let wasNav = body.classList.contains('navigating');
  function relayout() { try { if (app.view && app.view.relayout) app.view.relayout(); } catch { } }
  new MutationObserver(() => { const n = body.classList.contains('navigating'); if (n !== wasNav) { wasNav = n; if (on()) requestAnimationFrame(relayout); } })
    .observe(body, { attributes: true, attributeFilter: ['class'] });
  const onTurn = () => requestAnimationFrame(relayout);
  if (mq.addEventListener) mq.addEventListener('change', onTurn); else if (mq.addListener) mq.addListener(onTurn);

  app.landscape = { on, pivotX, query: Q };
})();
