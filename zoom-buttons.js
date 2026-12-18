// MapTHis316 add-on: Zoom buttons switch (MJ, Dec 18). Clean screen hides the + and - buttons on phones, since you can
// pinch to zoom. This switch keeps them on screen in everyday use. Off by default; remembered in myMapZoomBtns.
// While driving with "Clean screen while driving" on, they still hide with everything else; tap the screen to peek.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !menu) return;
  const store = app.store, toast = app.toast || (() => { }), KEY = 'myMapZoomBtns';
  let on = store.get(KEY) === '1';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'zoomBtnsBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M9.5 7.5h5M12 5v5M9.5 16.5h5"/></svg></span>Zoom buttons';
  btn.title = 'Keep the + and - zoom buttons on screen';
  btn.addEventListener('click', e => { e.stopPropagation(); set(!on, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);
  const css = document.createElement('style');
  css.textContent = `@media (pointer: coarse) { body.zb-on.cs-tidy:not(.cs-drive) .leaflet-control-zoom, body.zb-on:not(.cs-drive) .leaflet-control-zoom { display:block !important; } }`;
  document.head.appendChild(css);
  function set(v, say) {
    on = v; store.set(KEY, v ? '1' : '0');
    document.body.classList.toggle('zb-on', v); btn.setAttribute('aria-pressed', String(v));
    if (say) toast(v ? 'Zoom buttons on' : 'Zoom buttons off. Pinch to zoom.', 2200);
  }
  set(on, false);
  app.zoomButtons = { set, get on() { return on; } };
})();
