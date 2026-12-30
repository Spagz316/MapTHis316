// MapTHis316 add-on (Build 144, Build F-1): Off Trail Alert. On the Land Nav & Trails Map only, in Layers > Land Nav &
// Trails > Land Nav Tools. Off to start.
// - Warns you when you go farther than a set distance (15, 30, 50 or 100 m; 30 m to start) from the nearest trail: a
//   banner on its card, a short beep and a buzz where the phone can. It warns once, then waits until you're back on a
//   trail; it never warns more than once a minute.
// - Trails: OpenStreetMap paths, footways, tracks and bridleways within about 3 km of you, asked once from the same free
//   map-data servers the map already uses (overpassJSON), and again only after you've moved about 2 km from where they
//   were loaded. They're kept on this phone (Cache Storage), so after the first load it works with no signal, even after
//   a reload. The As the Crow Flies line and the Appalachian Trail line count as trails too while they're on.
// - The screen: a website can't run or warn while the phone is locked or another app is open (the browser pauses the
//   map), so the card says so. Keep Screen On (a choice on the card) holds the screen awake while the tool is on, and
//   lets it go when the tool goes off.
// - Sound follows the navigation Mute (myMapNavMute). Kept on this phone (myMapOffTrail): the distance and Keep Screen On.
// - Battery: no GPS of its own and no timers. It listens to the fixes the map already gets (mapthis316:fix); turning it on
//   turns location on if it was off, and off again with it unless another Land Nav tool still uses it. Nothing leaves the
//   phone except the one trail question to the map-data servers.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L || typeof app.lnDock !== 'function') return;
  const map = app.map, toast = app.toast || (() => { });
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const U = () => window.MT_UNITS;
  const KEY = 'myMapOffTrail', CACHE = 'mapthis316-data', CACHE_URL = 'https://mapthis316.local/offtrail-v1.json';
  const DISTS = [15, 30, 50, 100], RADIUS = 3000, REFETCH = 2000, NAG_MS = 60000, MAX_ACC = 60, BACK_ON = 0.8;
  const onAt = () => (app.curMap || 'main') === 'at';
  const okNum = v => typeof v === 'number' && isFinite(v);
  const lenTxt = m => { const u = U(); return u && u.len ? u.len(m) : `${Math.round(m)} m`; };
  const dTxt = m => { const u = U(); return u && u.dist ? u.dist(m) : `${Math.round(m)} m`; };

  const set = (() => { const s = { dist: 30, keep: false }; try { const o = JSON.parse(store.get(KEY) || 'null'); if (o && DISTS.includes(o.dist)) s.dist = o.dist; if (o && typeof o.keep === 'boolean') s.keep = o.keep; } catch { } return s; })();
  const saveSet = () => store.set(KEY, JSON.stringify({ dist: set.dist, keep: set.keep }));
  // trails: { at: [lat, lng] where they were loaded, lines: [[lat, lng, lat, lng, ...], ...] }
  const st = { on: false, trails: null, loading: null, failed: false, me: null, off: null, state: '', armed: true, lastAlert: 0, alerting: false, startedLoc: false, wake: null, listening: false, retryAt: 0 };

  // ---------- the trails ----------
  const flat = g => { const a = []; g.forEach(p => { if (p && okNum(p.lat) && okNum(p.lon)) a.push(Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5); }); return a; };
  async function fromCache() {
    try { const c = await caches.open(CACHE), r = await c.match(CACHE_URL); if (r) { const d = await r.json(); if (d && Array.isArray(d.at) && Array.isArray(d.lines)) return d; } } catch { }
    return null;
  }
  async function toCache(d) { try { const c = await caches.open(CACHE); await c.put(CACHE_URL, new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } })); } catch { } }
  const farFrom = (d, ll) => !d || L.latLng(d.at[0], d.at[1]).distanceTo(ll) > REFETCH;
  // the kept trails only count where they're whole: within 3 km of where they were loaded, less the warning distance (a
  // copy kept from somewhere else, or one you've walked past the edge of with no signal, would warn you're off a trail)
  const covers = ll => !!(st.trails && ll && L.latLng(st.trails.at[0], st.trails.at[1]).distanceTo(ll) <= RADIUS - set.dist);
  function load(ll) {
    if (st.loading) return st.loading;
    st.loading = (async () => {
      if (!st.trails) { const c = await fromCache(); if (c) st.trails = c; }
      if (!farFrom(st.trails, ll)) return st.trails;
      if (typeof app.overpassJSON !== 'function') throw new Error('none');
      const q = `[out:json][timeout:25];way["highway"~"^(path|footway|track|bridleway)$"]["footway"!~"^(sidewalk|crossing)$"](around:${RADIUS},${ll.lat.toFixed(5)},${ll.lng.toFixed(5)});out geom;`;
      const j = await app.overpassJSON(q);
      const d = { at: [Math.round(ll.lat * 1e5) / 1e5, Math.round(ll.lng * 1e5) / 1e5], lines: (j.elements || []).filter(e => e.type === 'way' && Array.isArray(e.geometry) && e.geometry.length > 1).map(e => flat(e.geometry)).filter(a => a.length >= 4) };
      st.trails = d; st.failed = false; st.retryAt = 0; toCache(d);
      return d;
    })().catch(() => { st.failed = true; st.retryAt = Date.now() + NAG_MS; return st.trails; }).finally(() => { st.loading = null; if (st.on) { check(); paint(); } });
    return st.loading;
  }

  // ---------- nearest trail (flat-Earth metres around you, plenty close up) ----------
  function nearest(ll) {
    const k = Math.cos(ll.lat * Math.PI / 180), M = 111320, x0 = ll.lng, y0 = ll.lat;
    let best = Infinity;
    const seg = (ay, ax, by, bx) => {
      const ux = (ax - x0) * k * M, uy = (ay - y0) * M, vx = (bx - x0) * k * M, vy = (by - y0) * M, dx = vx - ux, dy = vy - uy, l2 = dx * dx + dy * dy;
      const f = l2 ? Math.max(0, Math.min(1, -(ux * dx + uy * dy) / l2)) : 0, px = ux + f * dx, py = uy + f * dy, d = px * px + py * py;
      if (d < best) best = d;
    };
    // a piece with both ends well north (or both well south) of you, past the closest so far, can't be closer: skipped cheaply
    const away = (la, lb, pad) => { const lim = (best === Infinity ? 1e9 : Math.sqrt(best)) + pad, da = (la - y0) * M, db = (lb - y0) * M; return (da > lim && db > lim) || (da < -lim && db < -lim); };
    const lines = covers(ll) ? st.trails.lines : [];
    for (const a of lines) for (let i = 2; i + 1 < a.length; i += 2) { if (away(a[i - 2], a[i], 200)) continue; seg(a[i - 2], a[i - 1], a[i], a[i + 1]); }
    const cf = app.crowFlies;
    if (cf && cf.on) { const p = cf.line(); for (let i = 1; i < p.length; i++) seg(p[i - 1].lat, p[i - 1].lng, p[i].lat, p[i].lng); }
    const atOn = (() => { try { return typeof atSw === 'function' && atSw('atLineBtn').on; } catch { return false; } })();
    const ch = atOn && window.at && window.at.chain;
    if (ch && ch.length > 1) for (let i = 1; i < ch.length; i++) { if (away(ch[i - 1][0], ch[i][0], 2000)) continue; seg(ch[i - 1][0], ch[i - 1][1], ch[i][0], ch[i][1]); }
    return best > RADIUS * RADIUS ? null : Math.sqrt(best);   // nothing known within 3 km (the Appalachian Trail far away, say): nothing to warn about
  }
  const hasLines = () => !!((covers(st.me) && st.trails.lines.length) || (app.crowFlies && app.crowFlies.on && app.crowFlies.line().length > 1) || (window.at && window.at.chain && (() => { try { return atSw('atLineBtn').on; } catch { return false; } })()));

  // ---------- the warning ----------
  let actx = null;
  function beep() {
    if (store.get('myMapNavMute') === '1' || (app.nav && app.nav.muted)) return;
    try { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const a = actx || (actx = new A()); if (a.state === 'suspended' && a.resume) a.resume();
      [0, 0.28].forEach(t0 => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
        o.frequency.value = 760; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.25); }); } catch { }
  }
  function alertNow() {
    st.alerting = true; st.armed = false; st.lastAlert = Date.now();
    beep();
    try { if (navigator.vibrate) navigator.vibrate([250, 120, 250]); } catch { }
    if (card.classList.contains('folded')) app.lnFold(card, false);
  }
  function check() {
    if (!st.on || !st.me) { st.state = ''; return; }
    const d = nearest(st.me); st.off = d;
    if (d == null) { st.state = hasLines() ? '' : 'none'; st.alerting = false; return; }
    if (d > set.dist) {
      st.state = 'off';
      if (st.armed && Date.now() - st.lastAlert >= NAG_MS) alertNow();
    } else {
      st.state = 'on';
      if (d <= set.dist * BACK_ON) { st.armed = true; st.alerting = false; }   // back on a trail: ready to warn again
    }
  }
  function onFix(e) {
    const c = e.detail && e.detail.coords; if (!c || !okNum(c.latitude) || !okNum(c.longitude)) return;
    if (c.accuracy != null && c.accuracy > MAX_ACC) return;   // too rough to tell on from off
    st.me = L.latLng(c.latitude, c.longitude);
    if (farFrom(st.trails, st.me) && !st.loading && Date.now() >= st.retryAt) load(st.me);   // after a failed load, waits a minute before asking again
    check(); paint();
  }

  // ---------- keep the screen on ----------
  async function wakeOn() {
    if (!st.on || !set.keep || st.wake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    try { const w = await navigator.wakeLock.request('screen'); if (!st.on || !set.keep) { w.release().catch(() => { }); return; } st.wake = w; w.addEventListener('release', () => { if (st.wake === w) st.wake = null; }); } catch { }
  }
  function wakeOff() { const w = st.wake; st.wake = null; if (w) { try { w.release().catch(() => { }); } catch { } } }
  const onVis = () => { if (document.visibilityState === 'visible') wakeOn(); };

  // ---------- the card ----------
  const ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21c3-3 2-7 6-8s4-5 2-9" fill="none" stroke="#795548" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 2.4"/><path d="M15.5 3 23 16h-15Z" fill="#e65100" stroke="#fff" stroke-width="1"/><path d="M15.5 8v4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="15.5" cy="14" r="1" fill="#fff"/></svg>';
  const card = document.createElement('section');
  card.className = 'ln-card'; card.id = 'offTrailCard'; card.hidden = true; card.setAttribute('aria-label', 'Off Trail Alert');
  card.innerHTML = app.lnCardHead(ICO, 'Off Trail Alert', 'Turn Off Trail Alert Off') + `<div class="ln-bd">
    <div class="ot-ban" role="alert" hidden></div>
    <div class="ot-big" aria-live="polite"></div>
    <dl><div><dt>Nearest Trail</dt><dd data-k="near">--</dd></div><div><dt>Warn Past</dt><dd data-k="lim">--</dd></div></dl>
    <p class="ot-l">Warn When Farther Than</p>
    <div class="ot-chips" role="radiogroup" aria-label="Warn When Farther Than"></div>
    <label class="ot-keep"><input type="checkbox" data-a="keep"><span>Keep Screen On</span></label>
    <small class="ln-note">Holds the screen awake while this tool is on, so the warnings keep coming. Uses more battery.</small>
    <small class="ln-note ot-hint"></small>
    <small class="ln-note ot-web">On the website, alerts stop while the screen is off or another app is open: the browser pauses the map. They start again when you come back.</small></div>`;
  app.lnDock().appendChild(card);
  const q = s => card.querySelector(s);
  const fill = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  function chips() {
    q('.ot-chips').innerHTML = DISTS.map(m => `<button type="button" role="radio" data-m="${m}" aria-checked="${m === set.dist}">${lenTxt(m)}</button>`).join('');
  }
  function paint() {
    if (!st.on) return;
    const ban = q('.ot-ban'), off = st.state === 'off';
    if (ban.hidden === off) ban.hidden = !off;
    fill(ban, off ? `Off Trail: ${dTxt(st.off)} From the Nearest Trail` : '');
    let big = '', mini = '';
    if (!st.me) { big = 'Waiting for Your Location'; mini = 'Waiting'; }
    else if (st.state === 'off') { big = 'Head Back to the Trail'; mini = `Off Trail \u00b7 ${dTxt(st.off)}`; }
    else if (st.state === 'on') { big = 'On Trail'; mini = `On Trail \u00b7 ${dTxt(st.off)}`; }
    else if (st.loading) { big = 'Loading Trails\u2026'; mini = 'Loading'; }
    else { big = 'No Trails Nearby'; mini = 'No Trails'; }
    fill(q('.ot-big'), big); fill(q('.ln-mini'), mini);
    q('.ot-big').dataset.s = st.state; if (card.dataset.s !== st.state) card.dataset.s = st.state;
    fill(q('[data-k="near"]'), st.off != null && st.me ? dTxt(st.off) : '--');
    fill(q('[data-k="lim"]'), lenTxt(set.dist));
    fill(q('.ot-hint'), st.failed && !covers(st.me) ? 'Trails couldn\u2019t load just now (no signal?). It tries again as you move.'
      : st.me && st.state === 'none' && !st.loading ? 'No paths or tracks are mapped within about 3 km here, so there\u2019s nothing to warn about.' : '');
    q('[data-a="keep"]').checked = set.keep;
  }

  // ---------- on and off ----------
  const othersUseLoc = () => (app.paceCounter && app.paceCounter.o && app.paceCounter.o.state === 'run') || (app.backtrack && app.backtrack.on) || (app.azimuth && app.azimuth.on) || (app.crowFlies && app.crowFlies.on);
  function setOn(v, say) {
    v = !!v && onAt();
    if (v === st.on) { paint(); return; }
    st.on = v; btn.setAttribute('aria-pressed', String(v)); card.hidden = !v;
    if (v) {
      st.armed = true; st.alerting = false; st.state = ''; st.off = null;
      app.lnFold(card, false); chips();
      if (!st.listening) { document.addEventListener('mapthis316:fix', onFix); document.addEventListener('visibilitychange', onVis); st.listening = true; }
      const fm = app.followMe; if (fm && !fm.on) { try { fm.start(false); st.startedLoc = true; } catch { } }
      const ll = app.meLL; if (ll) { st.me = L.latLng(ll); load(st.me); } else fromCache().then(d => { if (d && !st.trails) st.trails = d; });
      wakeOn(); check(); paint();
      if (say) toast(`Off Trail Alert on: warns past ${lenTxt(set.dist)} from a trail`, 2800);
    } else {
      if (st.listening) { document.removeEventListener('mapthis316:fix', onFix); document.removeEventListener('visibilitychange', onVis); st.listening = false; }
      wakeOff(); st.me = null; st.state = ''; st.alerting = false;
      try { if (navigator.vibrate) navigator.vibrate(0); } catch { }
      const fm = app.followMe; if (st.startedLoc && fm && fm.on && !othersUseLoc()) { try { fm.stop(true); } catch { } }
      st.startedLoc = false;
      if (say) toast('Off Trail Alert off', 1800);
    }
  }
  card.addEventListener('ln-fold', () => paint());
  card.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && b.classList.contains('ln-fold')) { app.lnFold(card, !card.classList.contains('folded')); return; }
    if (b && b.classList.contains('ln-x')) { setOn(false, true); return; }
    if (b && b.dataset.m) { set.dist = +b.dataset.m; saveSet(); chips(); check(); paint(); return; }
  });
  card.addEventListener('change', e => {
    if (e.target.dataset.a !== 'keep') return;
    set.keep = e.target.checked; saveSet();
    if (set.keep) wakeOn(); else wakeOff();
    toast(set.keep ? 'The screen stays on while Off Trail Alert is on' : 'The screen can turn off as usual', 2200);
  });

  // ---------- the switch: Layers > Land Nav & Trails > Land Nav Tools ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'offTrailBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICO.replace('<svg ', '<svg width="22" height="22" ')}</span>Off Trail Alert`;
  btn.title = 'Warns you when you wander off the trail';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }
  document.addEventListener('mapthis316:map', () => setTimeout(() => { if (st.on && !onAt()) setOn(false, false); }, 0));
  document.addEventListener('mapthis316:units', () => { if (st.on) { chips(); paint(); } });

  const css = document.createElement('style');
  css.textContent = `
  #offTrailCard .ot-ban { margin:4px 0 2px; padding:6px 8px; border-radius:10px; background:#e65100; color:#fff; font-weight:800; font-size:14px; line-height:1.25; }   /* safety: orange */
  #offTrailCard .ot-big { margin-top:2px; font-size:16px; font-weight:800; line-height:1.2; color:#1a73e8; }
  #offTrailCard .ot-big[data-s="on"] { color:#137333; } #offTrailCard .ot-big[data-s="off"] { color:#c5221f; }
  #offTrailCard .ot-l { margin:6px 0 2px; font-size:11px; color:#5f6368; }
  #offTrailCard .ot-chips { display:flex; flex-wrap:wrap; gap:5px; }
  #offTrailCard .ot-chips button { flex:1 1 auto; min-height:30px; padding:0 6px; border-radius:15px; border:1.5px solid #1a73e8; background:#fff; color:#1a73e8; font:700 12px/1 system-ui, sans-serif; cursor:pointer; }
  #offTrailCard .ot-chips button[aria-checked="true"] { background:#1a73e8; color:#fff; }
  #offTrailCard .ot-keep { display:flex; align-items:center; gap:6px; margin-top:6px; font-weight:700; font-size:13px; }
  #offTrailCard .ot-keep input { width:18px; height:18px; accent-color:#1a73e8; margin:0; }
  #offTrailCard .ot-hint:empty { display:none; }
  #offTrailCard[data-s="off"] .ln-mini { color:#c5221f; } body.dark #offTrailCard[data-s="off"] .ln-mini { color:#f28b82; }   /* folded: off the trail reads red */
  #offTrailCard.folded .ot-web { display:none; }
  body.dark #offTrailCard .ot-big { color:#8ab4f8; } body.dark #offTrailCard .ot-big[data-s="on"] { color:#81c995; } body.dark #offTrailCard .ot-big[data-s="off"] { color:#f28b82; }
  body.dark #offTrailCard .ot-l { color:#bdc1c6; }
  body.dark #offTrailCard .ot-chips button { background:#202124; color:#8ab4f8; border-color:#8ab4f8; }
  body.dark #offTrailCard .ot-chips button[aria-checked="true"] { background:#8ab4f8; color:#202124; }`;
  document.head.appendChild(css);
  app.offTrail = { setOn, nearest, load, card, btn, DISTS, get on() { return st.on; }, get state() { return st.state; }, get off() { return st.off; }, get dist() { return set.dist; },
    get trails() { return st.trails; }, get wake() { return st.wake; }, get keep() { return set.keep; }, get lastAlert() { return st.lastAlert; }, get armed() { return st.armed; } };
})();
