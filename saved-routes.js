// MapTHis316 add-on: Show Saved Routes switch (Build 140, MJ's Build 10 tweak). Search pull-up > My Places.
// Off to start: the routes you saved stay kept but out of sight, so the map isn't cluttered. Switched on, every saved
// route on this map shows, with the pin at its far end; tap a route (or its pin) to open its card.
// While the switch is off, a route you open from the search bar still shows while its card is open, and while you're
// editing, moving or deleting shapes every route shows so nothing is changed blind. Nothing is deleted or redrawn: each
// route's line and end pin are just hidden with one class on the page. Battery: no timers, no polling.
(() => {
  const app = window.mapthis316, L = window.L, menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !app.drawn || !L) return;
  const map = app.map, drawn = app.drawn, body = document.body;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const KEY = 'myMapSavedRoutes';
  const sr = { on: store.get(KEY) === '1' };
  const isRoute = l => !!(l && l.feature && l.feature.properties && l.feature.properties.route && typeof l.getLatLngs === 'function');
  const editing = () => { const pm = map.pm; if (!pm) return false; try { return !!(pm.globalEditModeEnabled() || pm.globalRemovalModeEnabled() || (pm.globalDragModeEnabled && pm.globalDragModeEnabled())); } catch { return false; } };
  const routes = () => { const out = []; drawn.eachLayer(l => { if (isRoute(l)) out.push(l); }); return out; };
  // each route's line and end pin carry sr-route (and sr-peek while its card is open)
  function tag() {
    routes().forEach(l => {
      const els = [l.getElement && l.getElement(), l._pgEnd && l._pgEnd.getElement && l._pgEnd.getElement()];
      els.forEach(el => { if (!el) return; el.classList.add('sr-route'); el.classList.toggle('sr-peek', !!l._srPeek); });
    });
  }
  function paint() { tag(); body.classList.toggle('sr-off', !sr.on && !editing()); }
  let t = null; const soon = () => { if (!t) t = setTimeout(() => { t = null; paint(); }, 0); };
  map.on('layeradd', soon);   // a route (or its end pin) drawn again gets a fresh element
  ['pm:globaleditmodetoggled', 'pm:globalremovalmodetoggled', 'pm:globaldragmodetoggled'].forEach(ev => map.on(ev, soon));
  document.addEventListener('mapthis316:map', soon);
  const routeOf = src => { if (isRoute(src)) return src; let hit = null; if (src) drawn.eachLayer(l => { if (!hit && isRoute(l) && l._pgEnd === src) hit = l; }); return hit; };
  map.on('popupopen', e => { const l = routeOf(e.popup && e.popup._source); if (l) { l._srPeek = true; paint(); } });
  map.on('popupclose', e => { const l = routeOf(e.popup && e.popup._source); if (l && l._srPeek) { l._srPeek = false; paint(); } });

  function set(on) {
    sr.on = !!on; store.set(KEY, sr.on ? '1' : '0'); btn.setAttribute('aria-pressed', String(sr.on)); paint();
  }
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'savedRoutesBtn'; btn.setAttribute('aria-pressed', String(sr.on));
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 19c4 0 3-6 8-6s4-6 8-7" fill="none" stroke="#1a73e8" stroke-width="2.6" stroke-linecap="round"/><circle cx="4" cy="19" r="2.4" fill="#fff" stroke="#1a73e8" stroke-width="2"/><path d="M20 2.5a3 3 0 0 0-3 3c0 2.2 3 5 3 5s3-2.8 3-5a3 3 0 0 0-3-3Z" fill="#1a73e8"/></svg></span><span>Show Saved Routes</span>';
  btn.addEventListener('click', e => {
    e.stopPropagation(); set(!sr.on);
    const n = routes().length;
    if (typeof app.toast === 'function') app.toast(sr.on ? (n ? `Showing ${n} saved route${n === 1 ? '' : 's'}` : 'No saved routes on this map yet') : 'Saved routes hidden. They\u2019re kept.', 2200);
  });
  // a plain switch in My Places in the search pull-up; Layers' sorter (menu-groups.js) takes it there from the layers menu
  if (menu) menu.appendChild(btn);

  const css = document.createElement('style');
  css.textContent = 'body.sr-off path.sr-route:not(.sr-peek), body.sr-off .leaflet-marker-icon.sr-route:not(.sr-peek) { display:none !important; }';
  document.head.appendChild(css);
  setTimeout(paint, 0);
  app.savedRoutes = { set, paint, get on() { return sr.on; }, get count() { return routes().length; } };
})();
