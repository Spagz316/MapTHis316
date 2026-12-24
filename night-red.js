// MapTHis316 add-on: the red night look (MJ, Dec 24; replaces the earlier light-label night idea), on every map now and future.
// At night (Night Mode dark, not High Visibility), the readouts turn bright pure red (#ff0000) with a thin white trim, the
// way pilots and night drivers keep their night vision:
// - the GPS Readout Panel's labels and values (its badges go dark with blue trim), the coordinates box, the speed box's
//   words and numbers, the zoom buttons' + and -, and the search box's words and hint;
// - the map's own words where they're a separate layer: the labels of Satellite + Labels. Words that are part of the
//   Street, Terrain and Satellite pictures themselves can't change colour, so those stay as they are.
// - Your traveling speed stays white, and turns red when you're over the limit.
// - The speed limit sign sits beside the speed box, to its left, as a black sign with a white edge and red numbers
//   (by day it stays as it was, sticking out of the box's side).
// The top Layers / Compass / 3D pill and the map title pill don't change. The day look doesn't change.
// Also here (MJ, Dec 24): at night the three-line Tools button gets a white face, so its black lines show.
// Battery: colours only. The Satellite + Labels words use one colour filter on that one layer, at night only.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const R = '#ff0000';
  const TRIM = '-.6px -.6px 0 #fff, .6px -.6px 0 #fff, -.6px .6px 0 #fff, .6px .6px 0 #fff, 0 0 1px #fff';
  const N = 'body.dark';   // hivis too: High-Visibility Colors is on by default on most phones (MJ wants red at night on every map)
  // the colour filter for separate label layers: light words turn pure red, their dark outline turns white
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true'); defs.style.position = 'absolute';
  defs.innerHTML = '<filter id="mtNightRed" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1  -.2126 -.7152 -.0722 0 1  -.2126 -.7152 -.0722 0 1  0 0 0 1 0"/></filter>';
  document.body.appendChild(defs);
  const css = document.createElement('style');
  css.id = 'nightRedCss';
  css.textContent = `
  /* GPS Readout Panel */
  ${N} #gpsPanel small, ${N} #gpsPanel b, ${N} #gpsPanel b[data-q] { color:${R}; text-shadow:${TRIM}; }
  ${N} #gpsPanel .gp-b { background:#202124; border-color:#8ab4f8; }
  /* coordinates box */
  ${N} #liveLL .ll-nums, ${N} #liveLL .ll-nums span, ${N} #liveLL .ll-src { color:${R}; text-shadow:${TRIM}; }
  /* speed box: every word and number red, your speed white (red when over the limit) */
  ${N} #spWrap :is(small, b, span, i, .od-u, .sr-u, .mp-u), ${N} #spWrap button { color:${R}; text-shadow:${TRIM}; }
  ${N} #spWrap #odo.truck .od-u, ${N} #spWrap #mpgRow.truck .mp-u, ${N} #spWrap #spRange small { color:${R}; }
  ${N} #spWrap #speedo .sp-now b, ${N} #spWrap #speedo.nogps .sp-now b { color:#fff; text-shadow:none; }
  ${N} #spWrap #speedo.over .sp-now b { color:${R}; text-shadow:${TRIM}; }
  ${N} #spWrap #speedo .sp-now span, ${N} #spWrap #speedo .sp-now { text-shadow:none; }
  /* the speed limit sign: beside the box (to its left), black with a white edge and red numbers */
  ${N} #speedo .sp-lim { background:#000; border:2.5px solid #fff; border-radius:8px; box-shadow:0 1px 4px rgba(0,0,0,.6); }
  ${N} #speedo .sp-lim small, ${N} #speedo .sp-lim b, ${N} #speedo .sp-lim .sp-hgv { color:${R}; text-shadow:${TRIM}; }
  ${N} #spWrap.sp-v #speedo .sp-lim { right:calc(100% + 12px); top:14px; }
  /* zoom buttons: red + and - */
  ${N} #zoomPill #zpIn, ${N} #zoomPill #zpOut { color:${R}; }
  ${N} #zoomPill #zpIn svg, ${N} #zoomPill #zpOut svg { filter:drop-shadow(0 0 .6px #fff) drop-shadow(0 0 .4px #fff); }
  /* search box words and hint */
  ${N} #q { color:${R}; text-shadow:${TRIM}; caret-color:${R}; }
  ${N} #q::placeholder { color:${R}; opacity:1; text-shadow:${TRIM}; }
  /* the map's own words, where they're their own layer (Satellite + Labels) */
  ${N}.base-hybrid .leaflet-labels-pane { filter:url(#mtNightRed); }
  /* the three-line Tools button: black lines, white face at night so they show (all night looks) */
  body.dark #csTools.mt-cs { background:#fff; }
  body.dark.cs-open #csTools.mt-cs { background:#dfe3ea; }`;
  document.head.appendChild(css);
  app.nightRed = { color: R };
})();
