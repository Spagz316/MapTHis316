// MapTHis316 add-on: the night look of the readouts (Build 130, MJ, Dec 24), on every map now and future.
// Build 135 (MJ): the letters and numbers are back to white at night, as they were before the red look: the GPS Readout
// Panel, the coordinates box, the speed box's words and numbers, the speed limit sign's numbers, the zoom buttons' + and -,
// the search box's words and hint, and the Satellite + Labels words. Only your traveling speed turns red, and only while
// you're over the limit. What stays from the red look (not lettering):
// - the GPS Readout Panel's badges go dark with blue trim;
// - the speed limit sign sits beside the speed box, to its left, as a black sign with a white edge (by day it stays as it
//   was, sticking out of the box's side);
// - at night the three-line Tools button gets a white face, so its black lines show.
// Red Street Names at Night on the trucking map is its own switch (truck-style.js) and doesn't change.
// Battery: colours only.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const R = '#ff0000', W = '#fff';
  const TRIM = '-.6px -.6px 0 #fff, .6px -.6px 0 #fff, -.6px .6px 0 #fff, .6px .6px 0 #fff, 0 0 1px #fff';
  const N = 'body.dark';   // hivis too: every night look on every map
  const css = document.createElement('style');
  css.id = 'nightRedCss';
  css.textContent = `
  /* GPS Readout Panel: its own white words and numbers (gps-panel.js); dark badges with blue trim */
  ${N} #gpsPanel .gp-b { background:#202124; border-color:#8ab4f8; }
  /* speed box: your speed white, red only when over the limit */
  ${N} #spWrap #speedo .sp-now b, ${N} #spWrap #speedo.nogps .sp-now b { color:${W}; text-shadow:none; }
  ${N} #spWrap #speedo.over .sp-now b { color:${R}; text-shadow:${TRIM}; }
  /* the speed limit sign: beside the box (to its left), black with a white edge and white numbers */
  ${N} #speedo .sp-lim { background:#000; border:2.5px solid #fff; border-radius:8px; box-shadow:0 1px 4px rgba(0,0,0,.6); }
  ${N} #speedo .sp-lim small, ${N} #speedo .sp-lim b, ${N} #speedo .sp-lim .sp-hgv { color:${W}; text-shadow:none; }
  ${N} #spWrap.sp-v #speedo .sp-lim { right:calc(100% + 12px); top:14px; }
  /* the three-line Tools button: black lines, white face at night so they show (all night looks) */
  body.dark #csTools.mt-cs { background:#fff; }
  body.dark.cs-open #csTools.mt-cs { background:#dfe3ea; }`;
  document.head.appendChild(css);
  app.nightRed = { color: R, over: R, letters: W };
})();
