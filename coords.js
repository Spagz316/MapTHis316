// MapTHis316 add-on: live coordinates that change as you travel.
// A small box above the tool dock shows your GPS position, updated as you move. With no GPS fix it shows the
// map centre and says so. Tap the numbers to change the format; tap Copy to copy them; tap the GPS dot to start GPS.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;   // Units in the three dots menu: feet or metres
  const ON_KEY = 'myMapLiveLL', FMT_KEY = 'myMapLiveLLFmt';
  const FORMATS = ['dec', 'dms', 'ddm'];
  const FMT_NAME = { dec: 'decimal degrees', dms: 'degrees, minutes and seconds', ddm: 'degrees and decimal minutes' };
  const STALE_MS = 30000;

  // ---------- formats ----------
  const hemi = (v, p, n) => v < 0 ? n : p;
  function dms(v, p, n) {
    const tot = Math.round(Math.abs(v) * 36000), d = Math.floor(tot / 36000), m = Math.floor((tot % 36000) / 600), s = (tot % 600) / 10;
    return `${d}\u00b0${String(m).padStart(2, '0')}\u2032${s.toFixed(1).padStart(4, '0')}\u2033${hemi(v, p, n)}`;
  }
  function ddm(v, p, n) {
    const tot = Math.round(Math.abs(v) * 60000), d = Math.floor(tot / 60000), m = (tot % 60000) / 1000;
    return `${d}\u00b0${m.toFixed(3).padStart(6, '0')}\u2032${hemi(v, p, n)}`;
  }
  const fmt = (ll, f) => f === 'dms' ? [dms(ll.lat, 'N', 'S'), dms(ll.lng, 'E', 'W')]
    : f === 'ddm' ? [ddm(ll.lat, 'N', 'S'), ddm(ll.lng, 'E', 'W')]
    : [ll.lat.toFixed(6), ll.lng.toFixed(6)];
  const copyLine = (ll, f) => f === 'dec' ? `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}` : fmt(ll, f).join(' ');
  async function copy(text) {
    if (typeof app.copyText === 'function') return app.copyText(text, 'Coordinates copied');
    try { await navigator.clipboard.writeText(text); toast('Coordinates copied'); } catch { toast(text, 5000); }
  }

  // ---------- state ----------
  const st = { on: store.get(ON_KEY) !== '0', fmt: FORMATS.includes(store.get(FMT_KEY)) ? store.get(FMT_KEY) : 'dec',
    fix: null, fixAt: 0, acc: null, alt: null, watch: null, denied: false, tick: null };

  // ---------- the box ----------
  const box = document.createElement('div');
  box.id = 'liveLL'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Live coordinates');
  box.innerHTML = `<button type="button" class="ll-gps" id="liveLLGps" title="Use GPS" aria-label="Use GPS for live coordinates"><span class="ll-dot"></span></button>
    <button type="button" class="ll-nums" id="liveLLNums" title="Tap to change the format" aria-live="off"><span class="ll-lat"></span><span class="ll-lng"></span><small class="ll-src"></small></button>
    <button type="button" class="ll-copy" id="liveLLCopy" title="Copy the coordinates" aria-label="Copy the coordinates"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" stroke="currentColor" stroke-width="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" stroke="currentColor" stroke-width="2"/></svg></button>`;
  document.body.appendChild(box);
  L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
  const $q = s => box.querySelector(s);

  const current = () => (st.fix && Date.now() - st.fixAt < STALE_MS * 10) ? st.fix : map.getCenter();
  function render() {
    if (!st.on) return;
    const live = st.fix && Date.now() - st.fixAt < STALE_MS, ll = current(), [a, b] = fmt(ll, st.fmt);
    $q('.ll-lat').textContent = a; $q('.ll-lng').textContent = b;
    let src;
    if (live) src = 'GPS' + (st.acc != null ? ` \u00b1 ${U.len(st.acc)}` : '') + (st.alt != null ? ` \u00b7 ${U.len(st.alt)} up` : '');
    else if (st.fix && ll === st.fix) src = `GPS, last fix ${Math.round((Date.now() - st.fixAt) / 1000)} s ago`;
    else src = st.denied ? 'Map centre (GPS not allowed)' : st.watch != null ? 'Map centre (waiting for GPS)' : 'Map centre (no GPS fix)';
    $q('.ll-src').textContent = src;
    box.classList.toggle('live', !!live); box.classList.toggle('centre', ll !== st.fix);
    $q('.ll-gps').setAttribute('aria-pressed', st.watch != null);
  }

  // ---------- GPS ----------
  function onFix(pos) {
    const c = pos.coords;
    st.fix = L.latLng(c.latitude, c.longitude); st.fixAt = Date.now(); st.acc = c.accuracy; st.alt = typeof c.altitude === 'number' ? c.altitude : null; st.denied = false;
    render();
  }
  function onErr(e) {
    if (e && e.code === 1) {
      st.denied = true; stopGps();
      toast(app.inClaude ? 'Location can\u2019t be used inside Claude. Live coordinates use GPS at your GitHub Pages address.' : 'Location permission is off, so the box shows the map centre.', 4200);
    }
    render();
  }
  function startGps() {
    if (!navigator.geolocation || st.watch != null) return;
    try { st.watch = navigator.geolocation.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); } catch { st.watch = null; }
    render();
  }
  function stopGps() { if (st.watch != null) { try { navigator.geolocation.clearWatch(st.watch); } catch { } } st.watch = null; }
  // use GPS without asking only when the phone already allows it; otherwise wait for a tap
  async function gpsIfAllowed() {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const p = await navigator.permissions.query({ name: 'geolocation' });
        if (p.state === 'granted') startGps();
        else if (app.whenLocationAllowed) app.whenLocationAllowed(() => { if (st.on) gpsIfAllowed(); });
      }
    } catch { }
  }
  // fixes from the Me button and other features count too
  U.on(() => render());
  map.on('locationfound', e => { st.fix = e.latlng; st.fixAt = Date.now(); st.acc = e.accuracy; st.alt = typeof e.altitude === 'number' ? e.altitude : st.alt; render(); });
  map.on('move', () => { if (!(st.fix && Date.now() - st.fixAt < STALE_MS)) render(); });
  document.addEventListener('visibilitychange', () => {
    if (!st.on) return;
    if (document.visibilityState === 'hidden') { st.resume = st.watch != null; stopGps(); }   // saves battery while the page is in the background
    else if (st.resume) { st.resume = false; startGps(); }
  });

  // ---------- taps ----------
  $q('#liveLLNums').addEventListener('click', () => {
    st.fmt = FORMATS[(FORMATS.indexOf(st.fmt) + 1) % FORMATS.length]; store.set(FMT_KEY, st.fmt); render();
    toast('Coordinates in ' + FMT_NAME[st.fmt], 1800);
  });
  $q('#liveLLCopy').addEventListener('click', () => copy(copyLine(current(), st.fmt)));
  $q('#liveLLGps').addEventListener('click', () => {
    if (st.watch != null) { stopGps(); toast('GPS off. The box shows the map centre.', 2400); render(); return; }
    if (!navigator.geolocation) { toast('Location isn\u2019t available in this browser'); return; }
    st.denied = false; startGps(); toast('Live coordinates from GPS', 1800);
  });

  // ---------- switch in the layers menu ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'liveLLBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="#1a73e8"/></svg></span>Live coordinates';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  function placeSwitch() {
    const menu = document.querySelector('.layers .lmenu'), ctr = menu && menu.querySelector('#ctrBtn');
    if (!menu || document.getElementById('liveLLBtn')) return;
    if (ctr) ctr.parentNode.insertBefore(btn, ctr.nextSibling); else menu.appendChild(btn);
  }
  function setOn(on, say) {
    st.on = on; store.set(ON_KEY, on ? '1' : '0'); btn.setAttribute('aria-pressed', on);
    box.hidden = !on; document.body.classList.toggle('livell', on);
    clearInterval(st.tick); st.tick = null;
    if (on) { st.tick = setInterval(render, 5000); gpsIfAllowed(); render(); if (say) toast('Live coordinates on. Tap the numbers to change the format.', 2800); }
    else { stopGps(); if (say) toast('Live coordinates off', 1800); }
  }

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  #liveLL { position:absolute; z-index:999; left:50%; transform:translateX(-50%); bottom:calc(124px + env(safe-area-inset-bottom));
    width:max-content; max-width:calc(100vw - 16px); box-sizing:border-box;
    display:flex; align-items:stretch; background:var(--bg, #fff); color:var(--ink, #202124); border-radius:12px; box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); overflow:hidden; }
  #liveLL[hidden] { display:none; }
  #liveLL button { border:0; background:none; color:inherit; cursor:pointer; }
  #liveLL .ll-nums { display:grid; grid-template-columns:auto auto; column-gap:10px; padding:5px 8px 4px; text-align:left; white-space:nowrap; min-width:0; font:700 14px/1.25 ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-variant-numeric:tabular-nums; }
  #liveLL .ll-src { white-space:normal; grid-column:1 / -1; font:500 11px/1.3 system-ui, sans-serif; color:var(--muted, #5f6368); }
  #liveLL.centre .ll-nums { font-style:italic; }
  #liveLL .ll-gps, #liveLL .ll-copy { width:38px; flex:none; display:grid; place-items:center; }
  /* very narrow phones: put latitude above longitude so neither is cut off */
  @media (max-width: 340px) { #liveLL .ll-nums { grid-template-columns:auto; } }
  #liveLL .ll-copy { border-left:1px solid var(--line, #dadce0); color:var(--muted, #5f6368); }
  #liveLL .ll-dot { width:12px; height:12px; border-radius:50%; background:#9aa0a6; box-shadow:0 0 0 3px rgba(154,160,166,.25); }
  #liveLL.live .ll-dot { background:#1a73e8; box-shadow:0 0 0 3px rgba(26,115,232,.25); animation:llpulse 2s infinite; }
  @keyframes llpulse { 50% { box-shadow:0 0 0 6px rgba(26,115,232,.12); } }
  /* high-visibility colours */
  body.hivis #liveLL { border:2px solid #000; background:#fff; color:#000; }
  body.hivis #liveLL .ll-nums { font-size:15.5px; }
  body.hivis #liveLL .ll-src { color:#202124; }
  body.dark #liveLL .ll-copy { border-left-color:#3c4043; color:#bdc1c6; }
  body.dark.hivis #liveLL { background:#262626; color:#fff; border-color:#00e5ff; }
  body.dark.hivis #liveLL .ll-src { color:#cfd8dc; }
  body.dark.hivis #liveLL.live .ll-dot { background:#00e5ff; }
  `;
  document.head.appendChild(css);

  placeSwitch();
  setOn(st.on, false);
  app.liveCoords = { setOn, state: st, render, fmt };
})();
