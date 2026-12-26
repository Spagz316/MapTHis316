// MapTHis316 add-on (Build 137, safety; MJ's idea, Dec 19): the SOS chip.
// - A small red SOS chip in the top right corner of My Map, the New England Trucking Map and the Land Nav & Trails Map.
//   Press and hold it about 2 seconds (a ring fills while you hold) to open the SOS card. A short tap only shows a hint,
//   so a pocket bump or a stray tap does nothing.
// - The SOS card fills the screen with big text: where you are (in the coordinates format picked for the live
//   coordinates box, plus plain decimal degrees when that's another format), the road you're on (the speed box's own
//   OpenStreetMap lookup), the way you're heading, and the nearest mile marker (Interstate; Build 138: US and state routes too where known) (from the mile marker files
//   kept with the map; "Mile marker not known" when there isn't one close by or it isn't on this phone).
// - Call 911 is a plain phone link (tel:911): the phone's dialer opens and YOU press call. Nothing ever dials by itself.
//   Share Location sends the same lines through the phone's share sheet (or copies them). Build 142 (MJ, Dec 25:
//   "it should bypass everything to share location"): it shares your exact spot even with Ghost Mode or Home Zones on. Close puts the map back.
// - Works with no signal: nothing on the card needs the internet. GPS works without signal.
// Battery: no timers at rest. The hold uses one 2-second timeout while your finger is down; a GPS watch runs only while
// the card is open and stops when it closes or the page is hidden.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const map = app.map, body = document.body, toast = app.toast || (() => { }), U = window.MT_UNITS;
  const HOLD_MS = 2000, MAPS = ['main', 'trk', 'at'];
  let open = false, watch = null, mmFor = null, mmText = '', lastFocus = null;

  // ---------- the freshest position and heading the map already has ----------
  const mine = { ll: null, at: 0, acc: null, head: null, headAt: 0, prev: null };
  const bearing = (a, b) => {
    const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
    const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
    return (Math.atan2(y, x) / r + 360) % 360;
  };
  function took(c, at) {
    if (!c || typeof c.latitude !== 'number') return;
    at = at || Date.now();
    const ll = L.latLng(c.latitude, c.longitude);
    const v = typeof c.speed === 'number' && !isNaN(c.speed) ? c.speed : null;
    if (typeof c.heading === 'number' && !isNaN(c.heading) && (v == null || v > 2)) { mine.head = c.heading; mine.headAt = at; }
    else if (mine.prev && at - mine.prev.at < 60000 && map.distance(mine.prev.ll, ll) > 25 && (c.accuracy || 0) < 50) { mine.head = bearing(mine.prev.ll, ll); mine.headAt = at; }
    if (!mine.prev || map.distance(mine.prev.ll, ll) > 25 || at - mine.prev.at > 60000) mine.prev = { ll, at };
    mine.ll = ll; mine.at = at; mine.acc = typeof c.accuracy === 'number' ? c.accuracy : null;
  }
  document.addEventListener('mapthis316:fix', e => { const p = e.detail; if (p && p.coords) { took(p.coords, p.timestamp || Date.now()); if (open) render(); } });
  map.on('locationfound', e => { took({ latitude: e.latlng.lat, longitude: e.latlng.lng, accuracy: e.accuracy, speed: e.speed, heading: e.heading }, Date.now()); if (open) render(); });

  function where() {
    const c = [];
    if (mine.ll) c.push({ ll: mine.ll, at: mine.at, acc: mine.acc });
    const sp = app.driveAids && app.driveAids.speed;
    if (sp && sp.lastFix && sp.fixAt) c.push({ ll: sp.lastFix, at: sp.fixAt, acc: sp.acc != null ? sp.acc : null });
    const lc = app.liveCoords && app.liveCoords.state;
    if (lc && lc.fix && lc.fixAt) c.push({ ll: lc.fix, at: lc.fixAt, acc: lc.acc });
    const tg = app.trucking && app.trucking.gps;
    if (tg && tg.ll && tg.at) c.push({ ll: tg.ll, at: tg.at, acc: tg.acc });
    c.sort((a, b) => b.at - a.at);
    return c[0] && Date.now() - c[0].at < 10 * 60000 ? c[0] : null;
  }
  function heading(ll) {
    const now = Date.now();
    if (mine.head != null && now - mine.headAt < 30000) return mine.head;
    const tg = app.trucking && app.trucking.gps;
    if (tg && tg.heading != null && now - tg.at < 30000) return tg.heading;
    try { const h = app.nav && app.nav.on && app.nav.headingNow ? app.nav.headingNow(ll) : null; if (typeof h === 'number' && isFinite(h)) return h; } catch { }
    return null;
  }
  const WAYS = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
  const way = h => WAYS[Math.round(((h % 360) + 360) % 360 / 45) % 8];

  // ---------- the chip ----------
  const chip = document.createElement('button');
  chip.type = 'button'; chip.id = 'sosChip';
  chip.setAttribute('aria-label', 'SOS: press and hold for 2 seconds to show your location and Call 911');
  chip.title = 'SOS: press and hold';
  chip.innerHTML = '<svg class="sos-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20"/></svg><b>SOS</b>';
  body.appendChild(chip);
  L.DomEvent.disableClickPropagation(chip); L.DomEvent.disableScrollPropagation(chip);
  let holdT = 0, holdAt = 0;
  function startHold(e) {
    if (e && e.button > 0) return;
    if (open || holdT) return;
    holdAt = Date.now(); chip.classList.add('hold');
    holdT = setTimeout(() => { holdT = 0; chip.classList.remove('hold'); holdAt = 0; showCard(); }, HOLD_MS);
  }
  function endHold() {
    if (!holdT) return;
    clearTimeout(holdT); holdT = 0; chip.classList.remove('hold');
    if (Date.now() - holdAt < HOLD_MS) toast('Hold SOS for 2 seconds to open the SOS card.', 2600);
    holdAt = 0;
  }
  chip.addEventListener('pointerdown', e => { e.preventDefault(); startHold(e); });
  let downXY = null;
  chip.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; }, true);
  chip.addEventListener('pointermove', e => { if (downXY && Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 10) { downXY = null; endHold(); } });   // review: a slide cancels the hold
  chip.addEventListener('pointerup', endHold);
  chip.addEventListener('pointercancel', endHold);
  chip.addEventListener('pointerleave', endHold);
  chip.addEventListener('contextmenu', e => e.preventDefault());
  chip.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); startHold(); } });
  chip.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') endHold(); });

  // only on the three maps; below the turn banner while navigating upright
  const Q = '(orientation: landscape) and (max-height: 500px)';
  const mq = window.matchMedia ? matchMedia(Q) : { matches: false };
  let raf = 0;
  const place = () => { if (!raf) raf = requestAnimationFrame(doPlace); };
  function doPlace() {
    raf = 0;
    const hide = !MAPS.includes(app.curMap || 'main') || open;
    if (chip.hidden !== hide) chip.hidden = hide;
    if (hide) return;
    let top = '';
    const nt = document.getElementById('navTop');
    if (!mq.matches && body.classList.contains('navigating') && nt && getComputedStyle(nt).display !== 'none') {
      // the banner, the Layers tab hanging off it and the lane strip under it
      let b = nt.getBoundingClientRect().bottom;
      for (const id of ['pillTab', 'navLanes']) { const l = document.getElementById(id); if (l && !l.hidden && l.offsetParent && l.getBoundingClientRect().top < b + 30) b = Math.max(b, l.getBoundingClientRect().bottom); }
      top = Math.round(b + 8) + 'px';
    }
    if (chip.style.top !== top) chip.style.top = top;
  }
  new MutationObserver(place).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('mapthis316:map', place);
  addEventListener('resize', place);
  if (mq.addEventListener) mq.addEventListener('change', place);
  if (typeof ResizeObserver === 'function') for (const id of ['navTop', 'navLanes']) { const e = document.getElementById(id); if (e) new ResizeObserver(place).observe(e); }
  { const t = document.getElementById('pillTab'); if (t) new MutationObserver(place).observe(t, { attributes: true, attributeFilter: ['hidden'] }); }

  // ---------- the SOS card ----------
  const card = document.createElement('div');
  card.id = 'sosCard'; card.hidden = true;
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'sosH');
  card.innerHTML = `<div class="sos-h"><b id="sosH" tabindex="-1">SOS</b><small>Read these out to the 911 dispatcher</small></div>
    <div class="sos-b">
      <div class="sos-r"><small>Your Location</small><b class="sos-ll" data-k="ll"></b><span class="sos-sub" data-k="dec"></span><span class="sos-sub" data-k="fix"></span></div>
      <div class="sos-r"><small>Road</small><b data-k="road"></b></div>
      <div class="sos-r"><small>Direction of Travel</small><b data-k="dir"></b></div>
      <div class="sos-r"><small>Nearest Mile Marker</small><b data-k="mm"></b></div>
    </div>
    <div class="sos-f">
      <a class="sos-call" id="sosCall" href="tel:911">Call 911</a>
      <div class="sos-row"><button type="button" id="sosShare">Share Location</button><button type="button" id="sosClose">Close</button></div>
      <p class="sos-note sos-share-note">Shares your exact spot, even with Ghost Mode or Home Zones on.</p>
      <p class="sos-note">Call 911 opens your phone’s dialer. Nothing is called until you press call there.</p>
    </div>`;
  body.appendChild(card);
  L.DomEvent.disableClickPropagation(card); L.DomEvent.disableScrollPropagation(card);
  const val = k => card.querySelector(`[data-k="${k}"]`);
  const setT = (el, t) => { if (el.textContent !== t) el.textContent = t; };

  const fmtNow = ll => {
    const lc = app.liveCoords, f = lc && lc.state && lc.state.fmt || 'dec';
    let parts = null; try { parts = lc && lc.fmt ? lc.fmt(ll, f) : null; } catch { }
    if (!parts) parts = [ll.lat.toFixed(6), ll.lng.toFixed(6)];
    return { f, text: parts.filter(Boolean).join('\n') };
  };
  const dec = ll => `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`;
  const time24 = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };   // MJ: military time (24-hour)
  function roadAt(ll) {
    const sp = app.driveAids && app.driveAids.speed;
    if (!sp || !sp.road) return '';
    const near = sp.qLL ? map.distance(sp.qLL, ll) < 400 : (sp.fixAt && Date.now() - sp.fixAt < 120000);
    if (!near) return '';
    return (app.gpsRoadName ? app.gpsRoadName(sp.road) : sp.road) || '';
  }
  function mileMarker(ll) {
    const key = ll.lat.toFixed(3) + ',' + ll.lng.toFixed(3);
    if (mmFor === key) return;
    mmFor = key; mmText = 'Looking it up\u2026';
    const mm = app.mileMarkers;
    if (!mm || !mm.nearest) { mmText = 'Mile marker not known'; return; }
    mm.nearest(ll.lat, ll.lng).then(r => {
      if (mmFor !== key) return;
      mmText = r ? `${r.label != null && r.label !== '' ? r.label : r.interstate ? 'I-' + r.road : 'Mile Marker'} Mile ${r.mile}${r.state ? ', ' + r.state : ''}${r.far ? ` (about ${r.far} away)` : ''}` : 'Mile marker not known';
      if (open) render();
    }).catch(() => { if (mmFor === key) { mmText = 'Mile marker not known'; if (open) render(); } });
  }
  function render() {
    const w = where();
    card.classList.toggle('nofix', !w);
    if (!w) {
      setT(val('ll'), watch != null ? 'Finding your position\u2026' : 'Location not known');
      setT(val('dec'), watch != null ? 'Hold on: GPS is starting. It works with no signal.' : 'Turn on location for this page, then open SOS again.');
      setT(val('fix'), ''); setT(val('road'), 'Road not known'); setT(val('dir'), 'Direction not known'); setT(val('mm'), 'Mile marker not known');
      return;
    }
    const f = fmtNow(w.ll);
    setT(val('ll'), f.text);
    setT(val('dec'), f.f === 'dec' ? '' : dec(w.ll));
    setT(val('fix'), `GPS at ${time24(w.at)}${w.acc != null && U ? `, \u00b1 ${U.len(w.acc)}` : ''}`);
    setT(val('road'), roadAt(w.ll) || 'Road not known');
    const h = heading(w.ll);
    setT(val('dir'), h == null ? 'Direction not known' : `Heading ${way(h)} (${Math.round(((h % 360) + 360) % 360)}\u00b0)`);
    mileMarker(w.ll);
    setT(val('mm'), mmText);
  }
  function startWatch() {
    if (watch != null || !navigator.geolocation) return;
    try {
      watch = navigator.geolocation.watchPosition(p => { took(p.coords, p.timestamp || Date.now()); if (open) render(); },
        err => { if (err && err.code === 1) stopWatch(); if (open) render(); }, { enableHighAccuracy: true, maximumAge: 5000 });   // review: keep trying with no signal; stop only if location is refused
    } catch { watch = null; }
  }
  function stopWatch() { if (watch != null) { try { navigator.geolocation.clearWatch(watch); } catch { } } watch = null; }
  function showCard() {
    if (open) return;
    open = true; lastFocus = document.activeElement;
    card.hidden = false; body.classList.add('sos-open'); place();
    startWatch(); render();
    const h = document.getElementById('sosH'); if (h) h.focus({ preventScroll: true });
    try { navigator.vibrate && navigator.vibrate(120); } catch { }
  }
  function closeCard() {
    if (!open) return;
    open = false; card.hidden = true; body.classList.remove('sos-open'); stopWatch(); place();
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch { }
  }
  card.querySelector('#sosClose').addEventListener('click', closeCard);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) closeCard(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopWatch(); else if (open) { startWatch(); render(); } });
  card.querySelector('#sosShare').addEventListener('click', async () => {
    const w = where();
    if (!w) { toast('No GPS position yet, so there\u2019s nothing to share.', 3500); return; }
    // Build 142 (MJ, Dec 25): an SOS share gets past Ghost Mode and Home Zones; it only goes out when you tap it
    const lat = w.ll.lat.toFixed(5), lng = w.ll.lng.toFixed(5);
    const url = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
    const lines = [`SOS. My location: ${lat}, ${lng}${w.acc != null && U ? ` (\u00b1 ${U.len(w.acc)})` : ''}`];
    const f = fmtNow(w.ll); if (f.f !== 'dec') lines.push(f.text.replace(/\n/g, ' '));
    const r = roadAt(w.ll); if (r) lines.push('Road: ' + r);
    const h = heading(w.ll); if (h != null) lines.push('Heading ' + way(h));
    if (mmText && !/not known|Looking/.test(mmText)) lines.push('Nearest mile marker: ' + mmText);
    const text = lines.join('\n');
    if (navigator.share) {
      try { await navigator.share({ title: 'SOS: my location', text, url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    if (app.copyText) app.copyText(`${text}\n${url}`, 'Location copied. Paste it into a message.');
    else toast(`${text} ${url}`, 6000);
  });

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
  #sosChip { position:absolute; z-index:1000; right:calc(12px + env(safe-area-inset-right, 0px)); top:calc(16px + var(--mt-sat, env(safe-area-inset-top, 0px)));
    width:42px; height:42px; padding:0; border:2px solid #fff; border-radius:50%; background:#d50000; color:#fff; display:grid; place-items:center;
    box-shadow:0 1px 4px rgba(0,0,0,.35); cursor:pointer; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }
  #sosChip[hidden] { display:none; }
  #sosChip b { font:800 12px/1 system-ui, sans-serif; letter-spacing:.3px; pointer-events:none; }
  #sosChip .sos-ring { position:absolute; inset:-5px; width:calc(100% + 10px); height:calc(100% + 10px); transform:rotate(-90deg); pointer-events:none; }
  #sosChip .sos-ring circle { fill:none; stroke:#ffd600; stroke-width:4; stroke-linecap:round; stroke-dasharray:126; stroke-dashoffset:126; transition:stroke-dashoffset .15s; }
  #sosChip.hold .sos-ring circle { stroke-dashoffset:0; transition:stroke-dashoffset ${HOLD_MS}ms linear; }
  #sosChip.hold { transform:scale(1.08); }
  body.dark #sosChip { border-color:#202124; background:#ff1744; }
  body.hivis #sosChip { border-width:3px; }
  @media (orientation: landscape) and (max-height: 500px) {
    #sosChip { right:calc(12px + 48px + 12px + env(safe-area-inset-right, 0px)); top:calc(12px + var(--mt-sat, env(safe-area-inset-top, 0px))); }
  }
  #sosCard { position:fixed; inset:0; z-index:5000; display:flex; flex-direction:column; background:#fff; color:#202124;
    padding:var(--mt-sat, env(safe-area-inset-top, 0px)) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px); }
  #sosCard[hidden] { display:none; }
  #sosCard .sos-h { background:#d50000; color:#fff; padding:12px 18px 10px; display:flex; flex-direction:column; gap:2px; }
  #sosCard .sos-h b { font:800 30px/1.05 system-ui, sans-serif; letter-spacing:1px; outline:0; }
  #sosCard .sos-h small { font:600 14px/1.3 system-ui, sans-serif; opacity:.95; }
  #sosCard .sos-b { flex:1 1 auto; overflow-y:auto; overscroll-behavior:contain; padding:6px 18px; }
  #sosCard .sos-r { padding:10px 0; border-bottom:2px solid #d50000; display:flex; flex-direction:column; gap:3px; }
  #sosCard .sos-r small { font:700 13px/1.2 system-ui, sans-serif; color:#5f6368; letter-spacing:.2px; }
  #sosCard .sos-r b { font:800 24px/1.2 system-ui, sans-serif; overflow-wrap:anywhere; }
  #sosCard .sos-r b.sos-ll { font-size:32px; white-space:pre-line; font-variant-numeric:tabular-nums; }
  #sosCard .sos-sub { font:600 16px/1.3 system-ui, sans-serif; color:#3c4043; font-variant-numeric:tabular-nums; }
  #sosCard .sos-sub:empty { display:none; }
  #sosCard.nofix .sos-r b.sos-ll { font-size:24px; }
  #sosCard .sos-f { padding:10px 18px 12px; display:flex; flex-direction:column; gap:8px; border-top:1px solid #dadce0; }
  #sosCard .sos-call { display:flex; align-items:center; justify-content:center; min-height:60px; border-radius:30px; background:#d50000; color:#fff;
    font:800 26px/1 system-ui, sans-serif; text-decoration:none; box-shadow:0 2px 6px rgba(0,0,0,.3); }
  #sosCard .sos-row { display:flex; gap:8px; }
  #sosCard .sos-row button { flex:1; min-height:48px; border-radius:24px; border:2px solid #1a73e8; background:#fff; color:#202124; font:700 17px/1 system-ui, sans-serif; }
  #sosCard .sos-note { margin:0; font-size:12.5px; line-height:1.35; color:#5f6368; text-align:center; }
  /* Build 142: the Share Location note stays on one line: it scales with the footer's width (iPhone SE to Pro Max, landscape too) */
  #sosCard .sos-f { container-type:inline-size; }
  #sosCard .sos-share-note { white-space:nowrap; font-size:min(12.5px, 3.15cqi); margin-top:-2px; }
  body.dark #sosCard { background:#202124; color:#fff; }
  body.dark #sosCard .sos-r small, body.dark #sosCard .sos-note { color:#bdc1c6; } body.dark #sosCard .sos-sub { color:#e8eaed; }
  body.dark #sosCard .sos-r { border-bottom-color:#ff5252; } body.dark #sosCard .sos-f { border-top-color:#3c4043; }
  body.dark #sosCard .sos-h, body.dark #sosCard .sos-call { background:#d50000; }
  body.dark #sosCard .sos-row button { background:#303134; color:#fff; border-color:#8ab4f8; }
  @media (orientation: landscape) and (max-height: 500px) {
    #sosCard { flex-direction:row; flex-wrap:wrap; }
    #sosCard .sos-h { flex:0 0 100%; flex-direction:row; align-items:baseline; gap:14px; padding:8px 18px; }
    #sosCard .sos-h b { font-size:24px; }
    #sosCard .sos-b { flex:1 1 55%; height:calc(100% - 52px); padding:2px 18px; }
    #sosCard .sos-r { padding:6px 0; }
    #sosCard .sos-r b.sos-ll { font-size:26px; } #sosCard .sos-r b { font-size:20px; }
    #sosCard .sos-f { flex:0 0 38%; box-sizing:border-box; border-top:0; border-left:1px solid #dadce0; justify-content:center; }
    body.dark #sosCard .sos-f { border-left-color:#3c4043; }
  }`;
  document.head.appendChild(css);
  place();
  app.sos = { open: showCard, close: closeCard, get isOpen() { return open; }, chip, card, where, render };
})();
