// MapTHis316 add-on: What's Ahead Strip (Build 136, MJ's Build G). While navigating in Truck mode, a slim strip just above
// the driving panel lists what's in the next 20 miles along the route: truck stops and service plazas, rest areas, weigh
// stations and truck parking, nearest first, with the miles to each.
// - Tap its heading to fold it to one line (kept on this phone, myMapAheadFold); it never covers the turn banner.
// - Truck stops, plazas, rest areas and weigh stations come from the trucking map's own places (OpenStreetMap). Truck
//   parking comes from the Truck Parking and Live Truck Parking layers when they're on (a live pin shows its open spaces).
// - Battery: no timers and no GPS of its own. The places along the route are worked out once per route; each update from
//   navigation only filters that list, and nothing is drawn while the screen is off.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const store = app.store, U = window.MT_UNITS, FOLD = 'myMapAheadFold', MI = 1609.344, AHEAD = 20 * MI;
  const KINDS = { stop: { label: 'Truck Stop', letter: 'T', color: '#e65100' }, plaza: { label: 'Service Plaza', letter: 'P', color: '#1565c0' },
    rest: { label: 'Rest Area', letter: 'R', color: '#2e7d32' }, weigh: { label: 'Weigh Station', letter: 'W', color: '#b71c1c' },
    park: { label: 'Truck Parking', letter: 'P', color: '#00838f' }, scale: { label: 'Truck Scale', letter: 'S', color: '#6a1b9a' } };
  const st = { on: false, key: '', along: [], shownKey: '', fold: store.get(FOLD) === '1' };
  const truckMode = () => app.mode === 'truck';
  const distTxt = m => U && U.distTxt ? `${U.distTxt(m)} ${U.du}` : `${(m / MI).toFixed(1)} mi`;
  const rangeTxt = () => U && U.metric && U.metric() ? `${Math.round(AHEAD / 1000)} km` : '20 mi';

  // everything that can show, from the layers already loaded (no new downloads)
  function places() {
    const out = [];
    try { if (typeof tkm !== 'undefined') tkm.pois.forEach(p => { if (KINDS[p.kind]) out.push({ lat: p.lat, lng: p.lng, name: p.name, kind: p.kind }); }); } catch { }
    try { if (typeof tpark !== 'undefined' && tpark.on) tpark.items.forEach(it => out.push({ lat: it.lat, lng: it.lng, name: it.name || 'Truck Parking', kind: 'park', n: it.n })); } catch { }
    try { const lp = app.liveParking; if (lp && lp.shown) lp.items().forEach(it => out.push({ lat: it.lat, lng: it.lng, name: it.name, kind: 'park', live: it.none ? null : it })); } catch { }
    return out;
  }
  function work(nv) {
    const all = places(), key = (nv.route ? L.stamp(nv.route) : 0) + '|' + (nv.c ? nv.c.length : 0) + '|' + all.length;
    if (key === st.key) return;
    st.key = key; st.along = [];
    const tr = app.trucking; if (!tr || !tr.stopsOnRoute || !nv.c || nv.c.length < 2) return;
    // a parking lot beside a truck stop it belongs to shows once, as the truck stop
    st.along = tr.stopsOnRoute(nv.c, nv.cum, all).map(x => ({ ...x, d: exact(nv, x) })).sort((a, b) => a.d - b.d)
      .filter((x, i, a) => !(x.p.kind === 'park' && a.some(y => y !== x && y.p.kind !== 'park' && Math.abs(y.d - x.d) < 250)));
  }
  // the route mile of a place, to the metre: the nearest point on the route line near the vertex the rough search found
  function exact(nv, x) {
    const c = nv.c, cum = nv.cum, p = L.latLng(x.p.lat, x.p.lng);
    let bi = 0, bd = Infinity;
    const lo = Math.max(0, cum.findIndex(v => v >= x.d - 6000)), hi = cum.length - 1;
    for (let i = lo; i <= hi && cum[i] <= x.d + 6000; i++) { const d = c[i].distanceTo(p); if (d < bd) { bd = d; bi = i; } }
    let best = { off: bd, d: cum[bi] };
    for (const i of [bi - 1, bi]) {
      if (i < 0 || i + 1 >= c.length) continue;
      const a = c[i], b = c[i + 1], k = Math.cos(a.lat * Math.PI / 180), ax = (b.lng - a.lng) * k, ay = b.lat - a.lat, px = (p.lng - a.lng) * k, py = p.lat - a.lat;
      const t = Math.max(0, Math.min(1, (ax * px + ay * py) / ((ax * ax + ay * ay) || 1))), q = L.latLng(a.lat + ay * t, a.lng + (b.lng - a.lng) * t), off = q.distanceTo(p);
      if (off < best.off) best = { off, d: cum[i] + (cum[i + 1] - cum[i]) * t };
    }
    return best.d;
  }

  // ---------- the strip ----------
  const el = document.createElement('div'); el.id = 'aheadStrip'; el.hidden = true; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'What\u2019s Ahead');
  el.innerHTML = '<button type="button" class="wa-h" aria-expanded="true"><span class="wa-t">What\u2019s Ahead</span><span class="wa-s"></span><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 14l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><ol class="wa-l"></ol>';
  document.body.appendChild(el);
  L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
  const head = el.querySelector('.wa-h'), list = el.querySelector('.wa-l');
  function paintFold() { el.classList.toggle('wa-fold', st.fold); head.setAttribute('aria-expanded', String(!st.fold)); head.title = st.fold ? 'Show what\u2019s ahead' : 'Fold to one line'; }
  head.addEventListener('click', e => { e.stopPropagation(); st.fold = !st.fold; store.set(FOLD, st.fold ? '1' : '0'); paintFold(); place(); });
  paintFold();
  // just above the driving panel, so the turn banner at the top stays clear
  function place() {
    const nb = document.getElementById('navBot'); if (!nb || el.hidden) return;
    const r = nb.getBoundingClientRect(), h = document.documentElement.clientHeight || innerHeight;
    const b = Math.max(8, Math.round(h - r.top + 8)) + 'px'; if (el.style.bottom !== b) el.style.bottom = b;
  }
  function hide() { if (!el.hidden) el.hidden = true; st.on = false; st.shownKey = ''; }
  function show(nv, left) {
    if (!truckMode() || !nv || !nv.on || !nv.cum) { hide(); return; }
    if (document.hidden) return;
    work(nv);
    const total = nv.cum[nv.cum.length - 1], cur = Math.max(0, total - (left || 0));
    const ahead = st.along.filter(x => x.d > cur && x.d - cur <= AHEAD).slice(0, 8).map(x => ({ ...x, togo: x.d - cur }));
    const key = ahead.map(x => x.p.name + '|' + x.p.kind + '|' + distTxt(x.togo)).join(';') + '|' + st.fold;
    if (el.hidden) { el.hidden = false; st.on = true; }
    place();
    if (key === st.shownKey) return;   // only what changed is written (no flicker, less work)
    st.shownKey = key;
    el.querySelector('.wa-s').textContent = ahead.length ? `${ahead.length} in the next ${rangeTxt()}` : `Nothing in the next ${rangeTxt()}`;
    list.textContent = '';
    ahead.forEach(x => {
      const k = KINDS[x.p.kind], li = document.createElement('li'), live = x.p.live, lv = live && live.lv;
      li.className = 'wa-i wa-' + x.p.kind;
      const badge = document.createElement('span'); badge.className = 'wa-b'; badge.style.background = lv ? lv.color : k.color; badge.textContent = k.letter;
      const nm = document.createElement('span'); nm.className = 'wa-n'; nm.textContent = x.p.name || k.label;
      const sub = document.createElement('small'); sub.textContent = k.label + (lv && live.count && live.count.avail != null ? ` \u00b7 ${Math.max(0, live.count.avail)} open` : x.p.n ? ` \u00b7 ${x.p.n} spaces` : '');
      nm.appendChild(sub);
      const ds = document.createElement('b'); ds.className = 'wa-d'; ds.textContent = distTxt(x.togo);
      li.append(badge, nm, ds); list.appendChild(li);
    });
  }
  (window.MT_NAV_HOOKS = window.MT_NAV_HOOKS || []).push((t, x, nv) => {
    if (t === 'stop' || t === 'arrive') { hide(); st.key = ''; return; }
    if (t === 'start') { st.key = ''; show(nv, nv && nv.cum ? nv.cum[nv.cum.length - 1] : 0); return; }
    if (t === 'step') show(nv, x && x.left);
  });
  addEventListener('resize', place);
  document.addEventListener('mapthis316:map', () => { st.key = ''; });

  const css = document.createElement('style');
  css.textContent = `
  #aheadStrip { position:absolute; z-index:1002; left:8px; right:8px; bottom:150px; max-height:34vh; display:flex; flex-direction:column; box-sizing:border-box;
    background:#0c1f3a; color:#fff; border-radius:14px; outline:2px solid #8ab4f8; outline-offset:-2px; box-shadow:0 3px 12px rgba(0,0,0,.35); overflow:hidden; }
  #aheadStrip[hidden] { display:none !important; }
  #aheadStrip .wa-h { display:flex; align-items:center; gap:8px; width:100%; min-height:34px; border:0; background:transparent; color:inherit; padding:4px 12px; font:700 13.5px/1.2 system-ui, sans-serif; text-align:left; cursor:pointer; }
  #aheadStrip .wa-t { color:#ffab40; font-weight:800; }
  #aheadStrip .wa-s { flex:1; color:#c8d6ea; font-weight:600; }
  #aheadStrip .wa-h svg { flex:none; transition:transform .15s; }
  #aheadStrip.wa-fold .wa-h svg { transform:rotate(180deg); }
  #aheadStrip.wa-fold .wa-l { display:none; }
  #aheadStrip .wa-l { list-style:none; margin:0; padding:0 8px 6px; overflow-y:auto; }
  #aheadStrip .wa-i { display:flex; align-items:center; gap:8px; padding:4px 4px; border-top:1px solid rgba(138,180,248,.25); }
  #aheadStrip .wa-b { flex:none; display:grid; place-items:center; width:22px; height:22px; border-radius:6px; border:1.5px solid #fff; font:800 12px/1 system-ui, sans-serif; color:#fff; }
  #aheadStrip .wa-n { flex:1; min-width:0; font-weight:700; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #aheadStrip .wa-n small { display:block; font-weight:600; font-size:11.5px; color:#c8d6ea; }
  #aheadStrip .wa-d { flex:none; font-size:15px; font-weight:800; }
  body.cs-drive:not(.cs-peek) #aheadStrip.wa-fold { opacity:.9; }
  body.hivis #aheadStrip { outline-width:3px; }`;
  document.head.appendChild(css);
  app.whatsAhead = { show, hide, work, places, get state() { return st; }, el };
})();
