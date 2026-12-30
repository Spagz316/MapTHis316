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
