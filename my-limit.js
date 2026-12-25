// MapTHis316 add-on (Friday batch tweak): set your own top speed.
// Car Settings and Truck Settings (the settings button beside each mode) get a My Top Speed slider, Off to start. The
// over-speed warning on the speed box and the speed limit sign then uses the lower of the posted limit and your own,
// and your own still warns where no limit is posted. Kept on this phone for each mode (myMapMyLimit, in mph).
// Battery: nothing runs; the speed box reads it on its own updates.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const store = app.store, U = window.MT_UNITS, $ = id => document.getElementById(id);
  const KEY = 'myMapMyLimit', MODES = { 'Car Settings': 'car', 'Truck Settings': 'truck' };
  const all = () => { try { return JSON.parse(store.get(KEY) || '{}') || {}; } catch { return {}; } };
  // your own top speed in mph for a mode, or null when off
  const mph = m => { const v = +all()[m || app.mode]; return v > 0 ? v : null; };
  function set(m, v) { const a = all(); if (v > 0) a[m] = Math.round(v * 10) / 10; else delete a[m]; store.set(KEY, JSON.stringify(a)); }
  const metric = () => !!(U && U.metric && U.metric());
  const unit = () => metric() ? 'km/h' : 'mph';
  const toShown = v => v ? (metric() ? Math.round(v * 1.609344 / 5) * 5 : Math.round(v)) : 0;
  const fromShown = v => v > 0 ? (metric() ? v / 1.609344 : v) : 0;
  const label = v => v > 0 ? `${v} ${unit()}` : 'Off';

  // ---------- the slider on the Car and Truck Settings pages (mode-settings.js) ----------
  function addRow() {
    const pg = $('msPage'), b = pg && pg.querySelector('.ms-b'), m = pg && MODES[pg.getAttribute('aria-label')];
    if (!b || !m || b.querySelector('#mlRange')) return;
    const max = metric() ? 160 : 100, step = 5, cur = toShown(mph(m));
    const w = document.createElement('div'); w.className = 'ms-sl ml-set'; w.style.setProperty('--c', '#d32f2f');
    w.innerHTML = `<div class="ms-slh"><span>My Top Speed</span><b id="mlVal"></b></div><input type="range" id="mlRange" min="0" max="${max}" step="${step}" aria-label="My Top Speed"><p class="ms-ex">Warns you above this speed even where the posted limit is higher.</p>`;
    const r = w.querySelector('#mlRange'), out = w.querySelector('#mlVal');
    r.value = String(Math.min(max, cur));
    const show = () => { const v = +r.value; out.textContent = label(v); r.setAttribute('aria-valuetext', label(v)); };
    show();
    r.addEventListener('input', e => { e.stopPropagation(); show(); });
    r.addEventListener('change', e => { e.stopPropagation(); set(m, fromShown(+r.value)); });
    b.appendChild(w);
  }
  { const pg = $('msPage'); if (pg) new MutationObserver(addRow).observe(pg, { childList: true, attributes: true, attributeFilter: ['hidden', 'aria-label'] }); }
  const css = document.createElement('style');
  css.textContent = `body.dark #msPage .ml-set { --c:#f28b82 !important; }`;
  document.head.appendChild(css);
  window.MT_MYLIMIT = { mph, set };
})();
