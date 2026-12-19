// MapTHis316 add-on: speedometer and miles box step aside for directions (MJ, Dec 18). While the directions panel is
// open, the speedometer box (speed, week/month/year miles and MPG) hides so the turn list has room. A small tab on the
// right edge brings it back for a look, and taps again to hide it. When directions close, the box comes back by itself.
(() => {
  const body = document.body;
  const tab = document.createElement('button');
  tab.type = 'button'; tab.id = 'spTab'; tab.setAttribute('aria-pressed', 'false');
  tab.setAttribute('aria-label', 'Show the speedometer and miles');
  tab.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 16l4-5"/></svg>';
  tab.addEventListener('click', e => { e.stopPropagation(); const on = !body.classList.contains('sp-peek'); body.classList.toggle('sp-peek', on); tab.setAttribute('aria-pressed', String(on)); tab.setAttribute('aria-label', on ? 'Hide the speedometer and miles' : 'Show the speedometer and miles'); });
  body.appendChild(tab);
  // leaving directions puts things back as they were
  new MutationObserver(() => { if (!body.classList.contains('directions') && body.classList.contains('sp-peek')) { body.classList.remove('sp-peek'); tab.setAttribute('aria-pressed', 'false'); } })
    .observe(body, { attributes: true, attributeFilter: ['class'] });
  const css = document.createElement('style');
  css.textContent = `
  body.directions:not(.sp-peek) #spWrap { display:none !important; }
  #spTab { display:none; position:absolute; z-index:999; right:0; bottom:calc(150px + env(safe-area-inset-bottom)); width:34px; height:44px; padding:0; border:1px solid var(--line, #dadce0); border-right:0;
    border-radius:10px 0 0 10px; background:var(--bg, #fff); color:var(--ink, #202124); box-shadow:0 1px 4px rgba(0,0,0,.25); place-items:center; cursor:pointer; }
  body.directions #spTab { display:grid; }
  body.directions.sp-peek #spWrap { bottom:calc(150px + env(safe-area-inset-bottom)); }
  body.directions.sp-peek #navLim { bottom:calc(150px + 92px + env(safe-area-inset-bottom)); }
  body.directions.sp-peek #spTab { right:auto; left:0; border-radius:0 10px 10px 0; border:1px solid var(--line, #dadce0); border-left:0; }
  body.directions #spWrap[hidden] ~ #spTab, body.directions:not(.has-speedo) #spTab { }`;
  document.head.appendChild(css);
})();
