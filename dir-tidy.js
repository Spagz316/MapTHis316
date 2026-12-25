// MapTHis316 add-on: the speedometer box folds (MJ, Dec 19).
// "that should be collapsible as well, but not completely" ... "that should fold inwards towards the right side of the
// screen" ... "all of the features in there will be viewable, right? When it's unfolded."
// - A small handle on the box's left edge folds it in toward the right edge, leaving just your speed showing. Tap the
//   handle or the speed to unfold it back to the full box: speed and limit, week/month/year miles and MPG, nothing
//   dropped. Your choice is remembered (myMapSpFold).
// - While directions are open the box folds by itself so the turn list has room (MJ, Dec 18), and sits above the
//   directions bar. You can still unfold it for a look; closing directions puts it back the way you had it.
(() => {
  const body = document.body;
  const KEY = 'myMapSpFold';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  let saved = ls.get(KEY) === '1';   // what you chose outside directions
  let peek = false;                  // unfolded for a look while directions are open
  const wrap = document.getElementById('spWrap');
  if (!wrap) return;
  const handle = document.createElement('button');
  handle.type = 'button'; handle.id = 'spFold';
  handle.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  wrap.insertBefore(handle, wrap.firstChild);
  const folded = () => body.classList.contains('directions') ? !peek : saved;
  function paint() {
    const f = folded();
    if (body.classList.contains('sp-folded') !== f) body.classList.toggle('sp-folded', f);
    handle.setAttribute('aria-expanded', String(!f));
    handle.setAttribute('aria-label', f ? 'Unfold the speedometer box' : 'Fold the speedometer box');
    handle.title = f ? 'Show everything' : 'Fold to just the speed';
  }
  function toggle() {
    if (body.classList.contains('directions')) peek = !peek;
    else { saved = !saved; ls.set(KEY, saved ? '1' : '0'); }
    paint();
  }
  handle.addEventListener('click', e => { e.stopPropagation(); toggle(); });
  // when folded, a tap on the speed unfolds instead of doing the speedometer's own tap
  wrap.addEventListener('click', e => {
    if (!folded() || e.target.closest('#spFold, #liveWx')) return;
    e.stopPropagation(); e.preventDefault(); toggle();
  }, true);
  // leaving directions puts things back as you had them
  let wasDir = body.classList.contains('directions');
  new MutationObserver(() => {
    const d = body.classList.contains('directions');
    if (d !== wasDir) { wasDir = d; peek = false; paint(); }
  }).observe(body, { attributes: true, attributeFilter: ['class'] });
  paint();
  const css = document.createElement('style');
  css.textContent = `
  #spFold { flex:none; width:24px; padding:0; border:0; border-right:1px solid var(--line, #dadce0); background:var(--bg, #fff); color:var(--muted, #5f6368);
    display:grid; place-items:center; cursor:pointer; }
  #spFold svg { transition:transform .2s; }
  body.sp-folded #spFold svg { transform:rotate(180deg); }
  #spWrap > :not(#spFold):not(#speedo):not(#liveWx) { transition:max-width .25s ease, opacity .2s ease, padding .25s ease; max-width:220px; }
  body.sp-folded #spWrap > :not(#spFold):not(#speedo):not(#liveWx) { max-width:0 !important; opacity:0; padding-left:0 !important; padding-right:0 !important; margin-left:0; margin-right:0; border-left:0; overflow:hidden; pointer-events:none; }
  body.sp-folded #speedo .sp-lim { display:none !important; }
  body.directions #spWrap { bottom:calc(150px + env(safe-area-inset-bottom)); }
  body.directions #navLim { bottom:calc(150px + 92px + env(safe-area-inset-bottom)); }
  body.dir-sp-off.directions #spWrap, body.dir-sp-off.directions #navLim { visibility:hidden !important; pointer-events:none; }
  body.hivis #spFold { background:#fff; color:#000; border-right-color:#000; }
  body.dark #spFold { background:var(--bg, #202124); color:#9aa0a6; }`;
  document.head.appendChild(css);
  if (window.mapthis316) window.mapthis316.spFold = { toggle, folded, paint };

  // Build 143 (MJ, Dec 25): with directions open on a phone held upright, the speed box rides just above the panel's top
  // edge (following it as the panel grows or shrinks), the speed limit sign sits above the box, and Recenter above the sign
  // (screen-bar.js), so none of them is half hidden or covers another. When the panel is pulled up too far for all of them
  // to fit, the speed box and the sign step aside until it comes back down. Held sideways the panel is a side column and
  // the old spots stand.
  const $ = id => document.getElementById(id);
  const seen = e => !!(e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none');
  let liftQ = 0; const mine = { sp: false, nl: false };
  function lift() {
    liftQ = 0;
    const bar = $('dirbar'), nl = $('navLim');
    let spB = '', nlB = '', off = false;
    if (body.classList.contains('directions') && !body.classList.contains('navigating') && bar && !bar.hidden) {
      const r = bar.getBoundingClientRect();
      if (r.height && r.bottom > innerHeight - 40 && r.right > innerWidth - 72) {   // the panel runs under the right-hand buttons
        let y = r.top - 8;                                    // stack up from the panel's top edge
        const spOn = seen(wrap) && !wrap.classList.contains('sp-h'), nlOn = !!nl && !nl.hidden;
        const spH = spOn ? wrap.offsetHeight * 0.81 : 0, nlH = nlOn ? nl.offsetHeight + 4 : 0;   // the box is drawn at 81% (screen-bar.js)
        const sat = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mt-sat')) || 0;
        const need = (spOn ? spH + 8 : 0) + (nlOn ? nlH + 8 : 0) + (r.top > 220 ? 56 : 0);   // Recenter on top, while it shows
        off = (spOn || nlOn) && r.top - need < 70 + sat;    // below the SOS chip, or not at all
        if (!off) {
          if (spOn) { spB = Math.round(innerHeight - y) + 'px'; y -= spH + 8; }
          if (nlOn) nlB = Math.round(innerHeight - y + 4) + 'px';
        }
      }
    }
    // only ever undo what this set (a dragged speed box keeps its own spot)
    if (spB || mine.sp) { if (wrap.style.bottom !== spB) wrap.style.bottom = spB; mine.sp = !!spB; }
    if (nl && (nlB || mine.nl)) { if (nl.style.bottom !== nlB) nl.style.bottom = nlB; mine.nl = !!nlB; }
    if (body.classList.contains('dir-sp-off') !== off) body.classList.toggle('dir-sp-off', off);
    const sb = window.mapthis316 && window.mapthis316.screenBar; if (sb && sb.place) sb.place();
  }
  const liftSoon = () => { if (!liftQ) liftQ = requestAnimationFrame(lift); };
  new MutationObserver(liftSoon).observe(body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', liftSoon);
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(liftSoon); ro.observe(wrap); const b = $('dirbar'); if (b) ro.observe(b); }
  { const b = $('dirbar'); if (b) new MutationObserver(liftSoon).observe(b, { attributes: true, attributeFilter: ['hidden'] }); }
  { const watchNl = () => { const nl = $('navLim'); if (!nl) return false; new MutationObserver(liftSoon).observe(nl, { attributes: true, attributeFilter: ['hidden'] }); if (typeof ResizeObserver === 'function') new ResizeObserver(liftSoon).observe(nl); return true; };
    if (!watchNl()) setTimeout(watchNl, 0); }
  liftSoon();

  // MJ (Dec 19): the travel modes sit in columns under the header buttons: Bike under Start, Car under Save, Walk under
  // Share, and the next one under Route. When the counts don't line up (no Start yet), they're simply centered.
  const bar = document.getElementById('dirbar');
  const modeRow = bar && bar.querySelector('.mode');
  if (bar && modeRow) {
    const heads = () => ['navStart', 'dsSave', 'dsShare', 'dirRoute'].map(id => document.getElementById(id)).filter(b => b && !b.hidden && b.offsetParent);
    function align() {
      const ms = [...modeRow.querySelectorAll('[data-mode]')].filter(b => !b.hidden);
      ms.forEach(b => { b.style.left = ''; });
      modeRow.classList.remove('mode-cols');
      const hs = heads();
      if (bar.hidden || !modeRow.offsetParent || hs.length < ms.length || !ms.length) return;
      const box = modeRow.getBoundingClientRect();
      modeRow.classList.add('mode-cols');
      let ok = true, prevEnd = -Infinity;
      ms.forEach((b, i) => {
        const h = hs[i].getBoundingClientRect(), w = b.getBoundingClientRect().width;
        const left = Math.max(0, Math.min(Math.round(h.left + h.width / 2 - w / 2 - box.left), Math.floor(box.width - w)));
        if (left < prevEnd + 2) ok = false;   // they'd overlap: fall back to centered
        prevEnd = left + w;
        b.style.left = left + 'px';
      });
      if (!ok) { ms.forEach(b => { b.style.left = ''; }); modeRow.classList.remove('mode-cols'); }
    }
    let t = null; const soon = () => { clearTimeout(t); t = setTimeout(align, 60); };
    new MutationObserver(soon).observe(bar, { attributes: true, subtree: true, attributeFilter: ['hidden', 'aria-checked'] });
    new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    addEventListener('resize', soon); document.addEventListener('mapthis316:mode', soon); document.addEventListener('mapthis316:map', soon);
    const st = document.createElement('style');
    st.textContent = `#dirbar .mode.mode-cols { position:relative; display:block; height:36px; }
      #dirbar .mode.mode-cols [data-mode] { position:absolute; top:0; }
      #dirbar .mode.mode-cols #vehBtn { position:absolute; top:0; right:0; }
      /* on a phone the destination name gets its own line above the buttons, with the close button beside it */
      @media (max-width: 480px) { html body #dirbar .dh { flex-wrap:wrap; row-gap:6px; } html body #dirbar .dh #dirTo { order:0; flex:1 1 calc(100% - 48px) !important; }
        #dirbar .dh #dirClose { order:1; } #dirbar .dh > button:not(#dirClose) { order:2; } }
      /* MJ (Dec 19): every button here has an icon */
      #dirbar .dh #navStart, #dirbar .dh #dsSave, #dirbar .dh #dsShare, #dirbar .dh #dirRoute, #dirbar .mode [data-mode] { display:inline-flex; align-items:center; gap:5px; }
      #dirbar .dh #navStart[hidden], #dirbar .dh #dsSave[hidden], #dirbar .dh #dsShare[hidden], #dirbar .dh #dirRoute[hidden], #dirbar .mode [data-mode][hidden] { display:none; }
      #dirbar .dh #navStart::before, #dirbar .dh #dsSave::before, #dirbar .dh #dsShare::before, #dirbar .dh #dirRoute::before, #dirbar .mode [data-mode]::before { content:''; width:15px; height:15px; flex:none; background:currentColor; -webkit-mask:var(--ic) center/contain no-repeat; mask:var(--ic) center/contain no-repeat; }
      #dirbar .dh #navStart { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3 4 21l8-4 8 4Z'/%3E%3C/svg%3E\"); }
      #dirbar .dh #dsSave { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 3h12v18l-6-4-6 4Z'/%3E%3C/svg%3E\"); }
      #dirbar .dh #dsShare { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 15V4m0 0L8 8m4-4 4 4M5 13v7h14v-7'/%3E%3C/svg%3E\"); }
      #dirbar .dh #dirRoute { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='6' cy='18' r='2.2'/%3E%3Ccircle cx='18' cy='6' r='2.2'/%3E%3Cpath d='M8 17c6 0 2-10 8-10'/%3E%3C/svg%3E\"); }
      #dirbar .mode [data-mode="bike"] { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='6' cy='16' r='3.5'/%3E%3Ccircle cx='18' cy='16' r='3.5'/%3E%3Cpath d='M6 16l4-7h5l3 7M10 9 8.5 6H7m8 3 1.5-3H18M12 16l3-7'/%3E%3C/svg%3E\"); }
      #dirbar .mode [data-mode="car"] { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 16v-4l2-5h12l2 5v4Z'/%3E%3Cpath d='M4 12h16'/%3E%3Ccircle cx='7.5' cy='16.5' r='1.6'/%3E%3Ccircle cx='16.5' cy='16.5' r='1.6'/%3E%3C/svg%3E\"); }
      #dirbar .mode [data-mode="foot"] { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='13' cy='4.5' r='1.8'/%3E%3Cpath d='M10 21l2-6-2-3 1-4 3 2 3 1M12 15l3 6M11 8l-3 3'/%3E%3C/svg%3E\"); }
      #dirbar .mode [data-mode="truck"] { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 7h11v9H2ZM13 10h4l3 3v3h-7Z'/%3E%3Ccircle cx='6' cy='17.5' r='1.6'/%3E%3Ccircle cx='16.5' cy='17.5' r='1.6'/%3E%3C/svg%3E\"); }
      #dirbar .mode [data-mode="transit"] { --ic:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='5' y='3' width='14' height='14' rx='3'/%3E%3Cpath d='M5 11h14M8 21l2-4M16 21l-2-4'/%3E%3Ccircle cx='8.5' cy='14' r='.8'/%3E%3Ccircle cx='15.5' cy='14' r='.8'/%3E%3C/svg%3E\"); }`;
    document.head.appendChild(st);
    soon();
  }
})();
