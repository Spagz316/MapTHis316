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
  #spFold { flex:none; width:18px; padding:0; border:0; border-right:1px solid var(--line, #dadce0); background:var(--bg, #fff); color:var(--muted, #5f6368);
    display:grid; place-items:center; cursor:pointer; }
  #spFold svg { transition:transform .2s; }
  body.sp-folded #spFold svg { transform:rotate(180deg); }
  #spWrap > :not(#spFold):not(#speedo):not(#liveWx) { transition:max-width .25s ease, opacity .2s ease, padding .25s ease; max-width:220px; }
  body.sp-folded #spWrap > :not(#spFold):not(#speedo):not(#liveWx) { max-width:0 !important; opacity:0; padding-left:0 !important; padding-right:0 !important; margin-left:0; margin-right:0; border-left:0; overflow:hidden; pointer-events:none; }
  body.sp-folded #speedo .sp-lim { display:none !important; }
  body.directions #spWrap { bottom:calc(150px + env(safe-area-inset-bottom)); }
  body.directions #navLim { bottom:calc(150px + 92px + env(safe-area-inset-bottom)); }
  body.hivis #spFold { background:#fff; color:#000; border-right-color:#000; }
  body.dark #spFold { background:var(--bg, #202124); color:#9aa0a6; }`;
  document.head.appendChild(css);
  if (window.mapthis316) window.mapthis316.spFold = { toggle, folded, paint };
})();
