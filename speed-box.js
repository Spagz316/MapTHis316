// MapTHis316 add-on (Build I-1; MJ, Dec 24): the speed box stands up.
// - Vertical, above Recenter: your speed is the big number, with the road's limit sign sticking out of its side. Open,
//   it stacks the limit, the miles, MPG and fuel range (and the fuel prices, where they're on). Folded, just your speed.
//   The fold tab and folding work as before (dir-tidy.js).
// - Drag it anywhere (hold and move it): where you drop it, it lies down flat (horizontal), and that spot is kept on this
//   phone (myMapSpPos). Drag it back to its corner above Recenter and it stands up again.
// - MPG shows once a fill-up is logged (fuel.js); Fuel Range shows once the fuel left is entered (Fuel Range window).
// - A small GPS Strong, Weak or Lost label sits under your speed (from the accuracy of the map's own GPS; no extra GPS).
// Battery: nothing runs on a timer here; it follows the speed box's own updates.
(() => {
  const app = window.mapthis316, U = window.MT_UNITS;
  const wrap = document.getElementById('spWrap'), speedo = document.getElementById('speedo');
  if (!app || !wrap || !speedo || !U) return;
  const store = app.store, body = document.body, POS = 'myMapSpPos';

  // ---------- the GPS label ----------
  const gpsEl = document.createElement('span'); gpsEl.className = 'sp-gps'; gpsEl.hidden = true;
  speedo.querySelector('.sp-now').appendChild(gpsEl);
  function gpsLabel() {
    const sp = app.driveAids && app.driveAids.speed; if (!sp) return;
    let t = '';
    if (sp.watch != null || sp.fixAt) {
      const fresh = sp.fixAt && Date.now() - sp.fixAt < 15000, a = sp.acc;
      t = !fresh ? 'Lost' : a == null || a <= 20 ? 'Strong' : a <= 65 ? 'Weak' : 'Lost';
    }
    if (gpsEl.textContent !== (t ? 'GPS ' + t : '')) { gpsEl.textContent = t ? 'GPS ' + t : ''; gpsEl.dataset.q = t.toLowerCase(); }
    if (gpsEl.hidden !== !t) gpsEl.hidden = !t;
  }

  // ---------- the fuel range row ----------
  const rng = document.createElement('button'); rng.type = 'button'; rng.id = 'spRange'; rng.hidden = true;
  rng.innerHTML = '<small>RANGE</small><b>--</b><span class="sr-u"></span>';
  rng.title = 'Fuel range: tap for the Fuel Range window';
  rng.addEventListener('click', e => { e.stopPropagation(); if (app.trucking && app.trucking.fuelDialog) app.trucking.fuelDialog(); });
  if (window.L) L.DomEvent.disableClickPropagation(rng);
  function rangeMi() {
    const fr = app.trucking && app.trucking.fuel;
    if (fr && fr.center && fr.miles > 0) return fr.miles;
    const g = +(store.get('myMapFuelGal') || 0), m = +(store.get('myMapMpg') || 0);
    return g > 0 && m > 0 ? g * m : 0;
  }
  function paintRange() {
    if (rng.parentNode !== wrap) { const mp = document.getElementById('mpgRow'); mp && mp.parentNode === wrap ? mp.after(rng) : wrap.appendChild(rng); }
    const mi = (app.curMap || 'main') === 'at' ? 0 : rangeMi();
    if (rng.hidden !== !mi) rng.hidden = !mi;
    if (mi) { const v = String(Math.round(U.fromMi(mi))); if (rng.querySelector('b').textContent !== v) rng.querySelector('b').textContent = v; const u = U.du; if (rng.querySelector('.sr-u').textContent !== u) rng.querySelector('.sr-u').textContent = u; }
  }
  // the order inside: speed, miles, MPG, fuel range, then anything else (prices, weather)
  function order() {
    const want = ['spFold', 'speedo', 'odo', 'mpgRow', 'spRange'].map(id => document.getElementById(id)).filter(e => e && e.parentNode === wrap);
    want.forEach((e, i) => { const o = String(i); if (e.style.order !== o) e.style.order = o; });
    [...wrap.children].forEach(e => { if (!want.includes(e) && e.style.order !== '9') e.style.order = '9'; });   // prices and weather after
  }

  // ---------- standing up, or lying flat where you dropped it ----------
  let pos = null; try { const p = JSON.parse(store.get(POS) || 'null'); if (p && isFinite(p.x) && isFinite(p.y)) pos = p; } catch { }
  const custom = () => !!pos && !body.classList.contains('directions');
  function place() {
    const flat = custom();
    if (wrap.classList.contains('sp-v') === flat) wrap.classList.toggle('sp-v', !flat);
    if (wrap.classList.contains('sp-h') !== flat) wrap.classList.toggle('sp-h', flat);
    if (flat) {
      const w = wrap.offsetWidth * 0.81, h = wrap.offsetHeight * 0.81;   // the box is drawn at 81% (screen-bar.js)
      const x = Math.max(4, Math.min(innerWidth - w - 4, pos.x * innerWidth)), y = Math.max(4, Math.min(innerHeight - h - 4, pos.y * innerHeight));
      const l = Math.round(x) + 'px', t = Math.round(y) + 'px';
      if (wrap.style.left !== l) wrap.style.left = l; if (wrap.style.top !== t) wrap.style.top = t;
      if (wrap.style.right !== 'auto') { wrap.style.right = 'auto'; wrap.style.bottom = 'auto'; }
    } else if (wrap.style.left || wrap.style.top) { wrap.style.left = wrap.style.top = wrap.style.right = wrap.style.bottom = ''; }
  }
  // hold and move to drag; a plain tap still does what it did
  let drag = null, eatClick = false;
  wrap.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('#spFold')) return;
    const r = wrap.getBoundingClientRect();
    drag = { x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false, id: e.pointerId };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 12) return;
    if (!drag.on) { drag.on = true; wrap.classList.add('sp-drag'); try { wrap.setPointerCapture(drag.id); } catch { } }
    e.preventDefault();
    wrap.style.left = Math.round(e.clientX - drag.dx) + 'px'; wrap.style.top = Math.round(e.clientY - drag.dy) + 'px'; wrap.style.right = 'auto'; wrap.style.bottom = 'auto';
  }, { passive: false });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null; if (!d.on) return;
    wrap.classList.remove('sp-drag'); eatClick = true; setTimeout(() => { eatClick = false; }, 350);
    const x = e.clientX - d.dx, y = e.clientY - d.dy;
    // dropped back in its corner above Recenter: it stands up there again
    const home = innerWidth - x < 150 && innerHeight - y < 330 && innerHeight - y > 120;
    if (home) { pos = null; store.set(POS, ''); }
    else { pos = { x: +(x / innerWidth).toFixed(4), y: +(y / innerHeight).toFixed(4) }; }
    place();
    if (pos) { pos = { x: +(parseFloat(wrap.style.left) / innerWidth).toFixed(4), y: +(parseFloat(wrap.style.top) / innerHeight).toFixed(4) }; store.set(POS, JSON.stringify(pos)); }   // keep the spot it actually took
    (app.toast || (() => { }))(home ? 'Speed box back in its corner' : 'Speed box moved. Drag it back above Recenter to stand it up again.', 2600);
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  wrap.addEventListener('click', e => { if (eatClick) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  function paint() { gpsLabel(); paintRange(); order(); place(); }
  new MutationObserver(() => paint()).observe(speedo, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  new MutationObserver(() => { order(); paintRange(); place(); }).observe(wrap, { childList: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (pos && !drag) place(); }).observe(wrap);
  new MutationObserver(() => place()).observe(body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', place);
  document.addEventListener('mapthis316:map', paint);
  if (U.on) U.on(paint);
  // the fuel range changes when the Fuel Range window is used (its ring and the tools button update together)
  { const tt = document.getElementById('ttFuel'); if (tt) new MutationObserver(paintRange).observe(tt, { subtree: true, childList: true, characterData: true, attributes: true }); }
  { const tp = document.getElementById('tpFuelBtn'); if (tp) new MutationObserver(paintRange).observe(tp, { attributes: true, attributeFilter: ['aria-pressed'] }); }
  paint();
  // the label also goes Weak or Lost while the speed itself stays the same (only while the box shows)
  setInterval(() => { if (!document.hidden && !wrap.hidden && wrap.offsetParent) gpsLabel(); }, 5000);

  const css = document.createElement('style');
  css.textContent = `
  #speedo .sp-gps { font:700 8.5px/1 system-ui, sans-serif; letter-spacing:.2px; margin-top:2px; white-space:nowrap; }
  #speedo .sp-gps[hidden] { display:none; }
  #speedo .sp-gps[data-q="strong"] { color:#188038; } #speedo .sp-gps[data-q="weak"] { color:#b06000; } #speedo .sp-gps[data-q="lost"] { color:#d93025; }
  body.dark #speedo .sp-gps[data-q="strong"] { color:#81c995; } body.dark #speedo .sp-gps[data-q="weak"] { color:#fdd663; } body.dark #speedo .sp-gps[data-q="lost"] { color:#f28b82; }
  #spRange { display:flex; flex-direction:column; justify-content:center; align-items:center; gap:1px; padding:4px 8px; margin:5px 0; border:0; border-left:1px solid var(--line, #dadce0); border-radius:0;
    background:transparent; color:inherit; font:inherit; cursor:pointer; min-width:44px; }
  #spRange[hidden] { display:none !important; }
  #spRange small { font:700 8.5px/1 system-ui, sans-serif; letter-spacing:.3px; color:#188038; } #spRange b { font:800 15px/1.1 system-ui, sans-serif; } #spRange .sr-u { font:600 9px/1 system-ui, sans-serif; color:var(--muted, #5f6368); }
  body.dark #spRange small { color:#81c995; } body.dark #spRange { border-left-color:#3c4043; }
  /* standing up (vertical), above Recenter */
  #spWrap.sp-v { flex-direction:column; flex-wrap:nowrap; align-items:stretch; overflow:visible; width:88px; border:2px solid #1a73e8; }
  body.dark #spWrap.sp-v { border-color:#8ab4f8; }
  #spWrap.sp-h { border:2px solid #1a73e8; } body.dark #spWrap.sp-h { border-color:#8ab4f8; }
  #spWrap.sp-v #speedo { flex-direction:column; align-items:center; justify-content:center; padding:6px 4px 5px; border-radius:0; overflow:visible; }
  #spWrap.sp-v #speedo .sp-now b { font-size:32px; }
  #spWrap.sp-v #speedo .sp-lim { position:absolute; right:calc(100% + 6px); top:2px; box-shadow:0 1px 4px rgba(0,0,0,.35); }   /* the limit sticks out of the box's side */
  #spWrap.sp-v > #odo, #spWrap.sp-v > #mpgRow, #spWrap.sp-v > #spRange, #spWrap.sp-v > #liveWx { margin:0 6px; padding:5px 2px; border-left:0; border-top:1px solid var(--line, #dadce0); }
  body.dark #spWrap.sp-v > #odo, body.dark #spWrap.sp-v > #mpgRow, body.dark #spWrap.sp-v > #spRange { border-top-color:#3c4043; }
  #spWrap.sp-v > #odo { text-align:left; }
  #spWrap.sp-v > #spFuel { flex-basis:auto; flex-direction:column; white-space:normal; border-radius:0 0 14px 14px; }
  #spWrap.sp-v > * { border-radius:0; } #spWrap.sp-v { border-radius:16px; } #spWrap.sp-v > #spFold { border-radius:14px 14px 0 0; }
  #spWrap.sp-v #spFold { width:100%; height:18px; border-radius:14px 14px 0 0; border:0; border-bottom:1px solid var(--line, #dadce0); display:grid; place-items:center; padding:0; }
  #spWrap.sp-v #spFold svg { transform:rotate(90deg); } body.sp-folded #spWrap.sp-v #spFold svg { transform:rotate(-90deg); }
  body.sp-folded #spWrap.sp-v > :not(#spFold):not(#speedo):not(#liveWx) { display:none !important; }
  body.sp-folded #spWrap.sp-v { width:72px; }
  body.sp-folded #spWrap.sp-v #speedo { border-radius:0 0 14px 14px; }
  /* lying flat where you dropped it */
  #spWrap.sp-h { transform-origin:0 0; width:max-content; max-width:none; }
  #spWrap.sp-drag { opacity:.85; transition:none; cursor:grabbing; box-shadow:0 6px 18px rgba(0,0,0,.4); }
  #spWrap { touch-action:none; }`;
  document.head.appendChild(css);
  app.speedBox = { paint, place, get pos() { return pos; } };
})();
