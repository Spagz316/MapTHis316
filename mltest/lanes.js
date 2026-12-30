// MapTHis316 add-on (Friday batch): Lane Guidance, with its own mute.
// - While navigating, when the next turn has lane data, a small strip under the turn banner shows one arrow per lane:
//   the lanes to use bright, the others dim. It shows once the turn is within about a mile (1.5 km).
// - The closer turn calls add the lanes to use ("use the right 2 lanes"). The round button on the strip mutes the lane
//   words only (the turn calls carry on), and that is kept on this phone (myMapLaneMute).
// - In the turn list, a step with lane data gets a small hint, like "Keep Right" with the lane arrows (window.MT_STEP_EXTRAS).
// Lane data comes with the free car routes (OSRM) and Mapbox live-traffic routes. Truck routes (Valhalla), walking and
// biking routes, and HERE routes as the map asks for them carry no lane data, so nothing shows there.
// Battery: no timers; it redraws only when the next turn changes, from navigation's own updates.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const store = app.store, MUTE = 'myMapLaneMute', SHOW_M = 1500;
  let muted = store.get(MUTE) === '1';

  // ---------- the lanes at a turn ----------
  // OSRM and Mapbox: the lanes are on the intersection where the turn happens (the step's first intersection)
  function lanesOf(st) {
    if (!st) return null;
    let ls = Array.isArray(st.lanes) ? st.lanes : null;
    if (!ls) { const x = (st.intersections || [])[0]; ls = x && Array.isArray(x.lanes) ? x.lanes : null; }
    if (!ls || ls.length < 2) return null;
    return ls.map(l => ({ valid: !!(l.valid || l.active), ind: (Array.isArray(l.indications) && l.indications.length ? l.indications : ['straight']).map(s => String(s).toLowerCase()) }));
  }
  // which side the lanes to use are on: 'right', 'left', 'middle', or '' when every lane works (or none is marked)
  function side(ls) {
    const v = ls.map(l => l.valid), n = v.length, cnt = v.filter(Boolean).length;
    if (!cnt || cnt === n) return { s: '', cnt };
    const a = v.indexOf(true), b = v.lastIndexOf(true), run = b - a + 1 === cnt;
    return { s: run && b === n - 1 ? 'right' : run && a === 0 ? 'left' : 'middle', cnt };
  }
  // the words added to a turn call; '' when muted or there's nothing to say
  function words(st) {
    if (muted) return '';
    const ls = lanesOf(st); if (!ls) return '';
    const { s, cnt } = side(ls); if (!s) return '';
    return cnt === 1 ? `use the ${s} lane` : `use the ${s} ${cnt} lanes`;
  }

  // ---------- lane arrows ----------
  const P = {   // drawn for the right-hand side; left ones are mirrored
    straight: 'M12 21V5M7.5 9.5 12 5l4.5 4.5',
    slight: 'M10 21v-7l6-7M11.5 6.5H16.5v5',
    turn: 'M9 21v-7a4 4 0 0 1 4-4h6M15 6l4 4-4 4',
    sharp: 'M9 21V6l8.5 8.5M17.5 9.5v5h-5',
    uturn: 'M15 21V10a4 4 0 0 0-8 0v5M4 12l3 3 3-3'
  };
  function one(ind) {
    const left = /left/.test(ind), k = /uturn/.test(ind) ? 'uturn' : /sharp/.test(ind) ? 'sharp' : /slight/.test(ind) ? 'slight' : /right|left/.test(ind) ? 'turn' : 'straight';
    const d = `<path d="${P[k]}"/>`;
    // the U-turn arrow is drawn going left (as in the US); a right U-turn is mirrored
    const mirror = k === 'uturn' ? /right/.test(ind) : left;
    return mirror ? `<g transform="matrix(-1 0 0 1 24 0)">${d}</g>` : d;
  }
  const laneSvg = (l, px) => `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${[...new Set(l.ind.map(i => i === 'none' ? 'straight' : i))].map(one).join('')}</svg>`;
  const lanesHtml = (ls, px) => ls.map(l => `<span class="ln-l${l.valid ? '' : ' off'}">${laneSvg(l, px)}</span>`).join('');
  const laneLabel = ls => { const { s, cnt } = side(ls); return `${ls.length} lanes${s ? `, use the ${s} ${cnt === 1 ? 'lane' : cnt + ' lanes'}` : ', any lane'}`; };

  // ---------- "Keep Right" on the turn list (renderSteps calls each function in window.MT_STEP_EXTRAS) ----------
  function stepExtra(st) {
    const ls = lanesOf(st); if (!ls) return '';
    const { s, cnt } = side(ls); if (!s) return '';
    const t = s === 'right' ? 'Keep Right' : s === 'left' ? 'Keep Left' : cnt === 1 ? 'Middle Lane' : 'Middle Lanes';
    return `<span class="lane-hint" role="img" aria-label="${t}: ${laneLabel(ls)}"><b>${t}</b><span class="lane-arr">${lanesHtml(ls, 16)}</span></span>`;
  }
  (window.MT_STEP_EXTRAS = window.MT_STEP_EXTRAS || []).push(stepExtra);

  // ---------- the strip under the turn banner ----------
  const IC_ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>';
  const IC_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  const strip = document.createElement('div'); strip.id = 'navLanes'; strip.hidden = true;
  strip.innerHTML = '<div class="ln-row" role="img"></div><button type="button" id="laneMute"></button>';
  const row = strip.querySelector('.ln-row'), mb = strip.querySelector('#laneMute');
  function paintMute() {
    mb.innerHTML = muted ? IC_OFF : IC_ON; mb.setAttribute('aria-pressed', String(muted));
    mb.setAttribute('aria-label', muted ? 'Lane words muted. Tap to hear the lanes in the turn calls again.' : 'Mute the lane words only. The turn calls carry on.');
    mb.title = muted ? 'Lane words off' : 'Mute lane words';
  }
  mb.addEventListener('click', e => { e.stopPropagation(); muted = !muted; store.set(MUTE, muted ? '1' : '0'); paintMute(); (app.toast || (() => { }))(muted ? 'Lane words muted. Turn calls carry on.' : 'Lane words on', 2000); });
  if (window.L) { L.DomEvent.disableClickPropagation(strip); }
  paintMute();
  let shownKey = '';
  function place() { const nt = document.getElementById('navTop'); if (nt && strip.parentNode !== nt) nt.appendChild(strip); return nt; }
  function hide() { if (!strip.hidden) strip.hidden = true; shownKey = ''; const nt = document.getElementById('navTop'); if (nt) nt.classList.remove('has-lanes'); }
  function show(x) {
    const nt = place(); if (!nt) return;
    const ls = x && x.st && !(x.st.arrive || (x.st.maneuver && x.st.maneuver.type === 'arrive')) && x.toNext <= SHOW_M ? lanesOf(x.st) : null;
    if (!ls || nt.classList.contains('nav-wrong')) { hide(); return; }
    const key = x.k + '|' + ls.map(l => (l.valid ? 1 : 0) + l.ind.join('+')).join(',');
    if (key !== shownKey) { shownKey = key; row.innerHTML = lanesHtml(ls, 26); row.setAttribute('aria-label', 'Lanes for the next turn: ' + laneLabel(ls)); }
    if (strip.hidden) strip.hidden = false;
    nt.classList.add('has-lanes');
  }
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push((t, x) => { if (t === 'step') show(x); else if (t === 'stop' || t === 'start') hide(); });

  const css = document.createElement('style');
  css.textContent = `
  #navTop.has-lanes { flex-wrap:wrap; row-gap:6px; } #navTop.has-lanes > div:nth-child(2) { flex:1 1 0; min-width:0; }
  #navLanes { order:9; flex-basis:100%; display:flex; align-items:center; justify-content:center; gap:10px; padding-top:6px; border-top:1px solid rgba(255,255,255,.35); }
  #navLanes[hidden] { display:none !important; }
  #navLanes .ln-row { display:flex; align-items:center; gap:0; background:rgba(0,0,0,.22); border-radius:10px; padding:3px 4px; }
  #navLanes .ln-l { display:grid; place-items:center; width:32px; height:32px; color:#fff; }
  #navLanes .ln-l + .ln-l { border-left:2px dashed rgba(255,255,255,.45); }
  #navLanes .ln-l.off { opacity:.3; }
  #navLanes #laneMute { flex:none; width:36px; height:36px; border-radius:50%; border:2px solid #8ab4f8; padding:0; display:grid; place-items:center; background:#1a73e8; color:#fff; }
  #navLanes #laneMute[aria-pressed="true"] { background:#5f6368; }
  body.dark #navLanes .ln-l { color:#fff; }
  .lane-hint { display:inline-flex; align-items:center; gap:5px; margin-left:6px; padding:1px 6px; border-radius:8px; border:1.5px solid #1a73e8; font-size:12px; vertical-align:middle; white-space:nowrap; }
  .lane-hint b { font-weight:700; color:#1a73e8; } .lane-hint .lane-arr { display:inline-flex; gap:1px; color:var(--ink, #202124); }
  .lane-hint .ln-l { display:inline-grid; place-items:center; } .lane-hint .ln-l.off { opacity:.3; }
  body.dark .lane-hint { border-color:#8ab4f8; } body.dark .lane-hint b { color:#8ab4f8; } body.dark .lane-hint .lane-arr { color:#e8eaed; }`;
  document.head.appendChild(css);
  window.MT_LANES = { lanesOf, words, stepExtra, get muted() { return muted; } };
})();
