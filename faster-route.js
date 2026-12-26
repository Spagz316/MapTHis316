// MapTHis316 add-on (Friday batch): Faster Route Offer.
// While navigating a car route, with a HERE or Mapbox key on this phone (live-routes.js), it asks for live-traffic routes
// from where you are to the stops still ahead about every 5 minutes while you're moving, and compares them with the time
// left on your route from the same supplier. If one saves at least 3 minutes and 5%, a card offers it: Take It or
// No Thanks. The card goes by itself after 15 seconds, and is spoken once when the turn calls are on. After No Thanks it
// doesn't ask again for 10 minutes. The Faster Route Offers switch (Car Settings, off to start like every live feed; myMapFasterOffers) turns it off.
// Without a key nothing runs. Battery: one 30-second check while navigating only; the route asks are every 5 minutes at most.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const store = app.store, toast = app.toast || (() => { }), $ = id => document.getElementById(id);
  const KEY = 'myMapFasterOffers', EVERY = 5 * 60e3, QUIET = 10 * 60e3, SHOW = 15e3, MIN_S = 180, MIN_F = 0.05, TICK = 30e3;
  const st = { t: null, lastAsk: 0, quietUntil: 0, busy: false, card: null, hideT: null, seq: 0 };
  const on = () => store.get(KEY) === '1';   // live feeds start off (MJ's rule)
  const live = () => window.MT_LIVE && window.MT_LIVE.has && window.MT_LIVE.has();
  const nav = () => app.nav && app.nav.on ? app.nav : null;

  // ---------- how much of route a runs along line b (0 to 1) ----------
  function near(line, lat, lng, lim) {
    const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const ax = (a[1] - lng) * kx, ay = (a[0] - lat) * ky, bx = (b[1] - lng) * kx, by = (b[0] - lat) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      if (Math.hypot(ax + t * dx, ay + t * dy) <= lim) return true;
    }
    return false;
  }
  function overlap(a, b) {
    if (!a || a.length < 2 || !b || b.length < 2) return 0;
    const step = Math.max(1, Math.floor(a.length / 40)); let n = 0, hit = 0;
    for (let i = 0; i < a.length; i += step) { n++; if (near(b, a[i][0], a[i][1], 40)) hit++; }
    return hit / n;
  }
  const same = (r, line) => overlap(r.coords, line) >= 0.85 && overlap(line, r.coords) >= 0.85;

  // ---------- asking ----------
  function avoidOpts() {
    const av = [['avTolls', 'toll'], ['avHwy', 'motorway'], ['avFerry', 'ferry']].filter(([id]) => $(id) && $(id).checked).map(x => x[1]);
    const A = window.MT_AVOID && window.MT_AVOID.count() ? window.MT_AVOID : null;
    return { avoid: av, dirt: !!($('avDirt') && $('avDirt').checked), areas: A ? A.boxes() : null, A };
  }
  async function check() {
    const n = nav(), d = app.dir, nv = n && n.state; if (!n || !d || !d.to || !nv || !nv.c) return;
    const last = nv.last; if (!last || !last.p) return;
    const seq = ++st.seq, from = last.p, vias = (d.vias || []).map(w => L.latLng(w.ll)), to = L.latLng(d.endLL || d.to);
    const rest = nv.c.slice(Math.max(0, nv.seg || 0)).map(p => [p.lat, p.lng]); rest.unshift([from.lat, from.lng]);
    if (rest.length < 3) return;
    const o = avoidOpts(), base = { mode: 'car', avoid: o.avoid, dirt: o.dirt, head: last.head, areas: o.areas };
    st.busy = true;
    try {
      let rs = await window.MT_LIVE.routes([from, ...vias, to], base);
      if (!rs || !rs.length || seq !== st.seq || !nav()) return;
      if (o.A) rs = rs.filter(o.A.ok); if (!rs.length) return;
      const best = rs.reduce((a, b) => b.time < a.time ? b : a);
      if (same(best, rest)) return;                                   // you're already on the quickest way
      let cur = rs.find(r => r !== best && same(r, rest)), curTime = cur ? cur.time : null;
      if (curTime == null) {                                          // the time left on your own route, from the same supplier: through two points on it
        const pick = f => rest[Math.min(rest.length - 1, Math.max(1, Math.round((rest.length - 1) * f)))];
        const p1 = pick(1 / 3), p2 = pick(2 / 3);
        const r2 = await window.MT_LIVE.routes([from, L.latLng(p1[0], p1[1]), L.latLng(p2[0], p2[1]), ...vias, to], { ...base, one: true });
        if (seq !== st.seq || !nav()) return;
        const c = r2 && r2[0], R = window.MT_ROUTING;
        if (c && c.src === best.src && same(c, rest) && !(R && R.doublesBack && R.doublesBack(c))) curTime = c.time;
      }
      if (curTime == null) return;
      const save = curTime - best.time;
      if (save >= MIN_S && save >= MIN_F * curTime) offer(best, save, from);
    } catch { } finally { st.busy = false; }
  }
  function tick() {
    const n = nav();
    if (!n || app.mode !== 'car' || !on() || !live() || st.busy || st.card || Date.now() < st.quietUntil || Date.now() - st.lastAsk < EVERY) return;
    const nv = n.state, last = nv && nv.last;
    if (!last || last.speed == null || last.speed < 3 || Date.now() - last.at > 15000 || nv.rerouting || nv.lost || nv.over || nv.arrived || nv.uturn) return;
    st.lastAsk = Date.now();
    check();
  }

  // ---------- the card ----------
  const card = document.createElement('div'); card.id = 'fastCard'; card.hidden = true; card.setAttribute('role', 'alertdialog');
  card.innerHTML = '<div class="fc-t"><b></b><small></small></div><div class="fc-b"><button type="button" class="fc-no">No Thanks</button><button type="button" class="fc-go">Take It</button></div><i class="fc-bar"></i>';
  document.body.appendChild(card);
  if (window.L) { L.DomEvent.disableClickPropagation(card); L.DomEvent.disableScrollPropagation(card); }
  function hide() { clearTimeout(st.hideT); st.hideT = null; st.card = null; card.hidden = true; card.classList.remove('fc-run'); }
  function offer(r, save, from) {
    const n = nav(); if (!n) return;
    const min = Math.round(save / 60);
    card.setAttribute('aria-label', `Faster Route: Saves ${min} Min`);
    card.querySelector('.fc-t b').textContent = `Faster Route: Saves ${min} Min`;
    card.querySelector('.fc-t small').textContent = `Arrive about ${new Date(Date.now() + r.time * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const nt = $('navTop'), top = nt && nt.offsetHeight ? Math.round(nt.getBoundingClientRect().bottom + 8) : 80;
    card.style.top = top + 'px';
    st.card = { r, from }; card.hidden = false;
    card.classList.remove('fc-run'); void card.offsetWidth; card.classList.add('fc-run');
    clearTimeout(st.hideT); st.hideT = setTimeout(() => { st.quietUntil = Date.now() + QUIET; hide(); }, SHOW);   // review fix: no answer counts as No Thanks
    if (!n.muted) n.speak(`Faster route found. It saves ${min} ${min === 1 ? 'minute' : 'minutes'}.`);
  }
  card.querySelector('.fc-no').addEventListener('click', e => { e.stopPropagation(); st.quietUntil = Date.now() + QUIET; hide(); });
  card.querySelector('.fc-go').addEventListener('click', e => {
    e.stopPropagation();
    const c = st.card, R = window.MT_ROUTING, n = nav(); hide();
    if (!c || !n || !R || !R.useRoutes) return;
    const nl = n.state.last, at = (nl && nl.p) || c.from;
    R.useRoutes([c.r], at); n.reload && n.reload();
    toast('Faster route on', 2000);
  });

  // ---------- runs only while navigating ----------
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push(t => {
    if (t === 'start') { clearInterval(st.t); st.lastAsk = Date.now(); st.quietUntil = 0; st.t = setInterval(tick, TICK); }
    else if (t === 'stop') { clearInterval(st.t); st.t = null; st.seq++; hide(); }
  });

  // ---------- the switch, on the Car Settings page (mode-settings.js) ----------
  function addSwitch() {
    const pg = $('msPage'), b = pg && pg.querySelector('.ms-b');
    if (!b || pg.getAttribute('aria-label') !== 'Car Settings' || b.querySelector('#frSw')) return;
    const w = document.createElement('div'); w.className = 'fr-set';
    w.innerHTML = '<label class="ms-sw"><span>Faster Route Offers</span><input type="checkbox" role="switch" id="frSw"></label><p class="ms-ex">Offers a quicker way when traffic changes. Needs a HERE or Mapbox key on this phone.</p>';
    const i = w.querySelector('#frSw'); i.checked = on();
    i.addEventListener('change', () => { store.set(KEY, i.checked ? '1' : '0'); if (!i.checked) hide(); });
    b.appendChild(w);
  }
  { const pg = $('msPage'); if (pg) new MutationObserver(addSwitch).observe(pg, { childList: true, attributes: true, attributeFilter: ['hidden', 'aria-label'] }); }

  const css = document.createElement('style');
  css.textContent = `
  #fastCard { position:absolute; z-index:1006; left:12px; right:12px; top:80px; display:flex; flex-direction:column; gap:8px; padding:10px 12px 12px; overflow:hidden;
    background:var(--bg, #fff); color:var(--ink, #202124); border-radius:16px; outline:2px solid #1a73e8; outline-offset:-2px; box-shadow:0 4px 16px rgba(0,0,0,.35); }
  #fastCard[hidden] { display:none !important; }
  #fastCard .fc-t b { display:block; font:800 17px/1.2 system-ui, sans-serif; color:#188038; } #fastCard .fc-t small { color:var(--muted, #5f6368); font-size:13px; }
  #fastCard .fc-b { display:flex; gap:8px; } #fastCard .fc-b button { flex:1; min-height:44px; border-radius:22px; font:700 15px/1 system-ui, sans-serif; }
  #fastCard .fc-go { border:0; background:#0b6e3d; color:#fff; } #fastCard .fc-no { border:2px solid #1a73e8; background:transparent; color:inherit; }
  #fastCard .fc-bar { position:absolute; left:0; bottom:0; height:4px; width:100%; background:#1a73e8; transform-origin:0 50%; }
  #fastCard.fc-run .fc-bar { animation:fcBar ${SHOW / 1000}s linear forwards; } @keyframes fcBar { to { transform:scaleX(0); } }
  body.dark #fastCard { background:#202124; color:#e8eaed; outline-color:#8ab4f8; } body.dark #fastCard .fc-t b { color:#81c995; } body.dark #fastCard .fc-no { border-color:#8ab4f8; }
  body:not(.navigating) #fastCard { display:none !important; }`;
  document.head.appendChild(css);
  window.MT_FASTER = { check, tick, offer, hide, overlap, get state() { return st; } };
})();
