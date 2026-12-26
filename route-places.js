// MapTHis316 add-on (Build I-1): Home and Work, two Favorites (Dec 24), Recent Routes with Reverse, and Resume Trip.
// - The gold clock in the search bar (the Bottom Bar's history button) opens History: Home and Work up top (one tap for
//   directions; the pencil sets or changes them), then Recent Routes, newest first, each with Reverse to go back the
//   other way, and Recent Searches, which shows the old list of places you searched.
// - A route counts as recent once its directions come back (up to 10, kept on this phone: myMapRecentRoutes).
// - Resume Trip: while a route is running, the trip is kept on this phone (myMapTrip). If the page closes, reloads or the
//   phone kills it before you arrive or end the trip, the map offers Resume Trip the next time it opens (for 12 hours).
// Nothing here leaves the phone. Ghost Mode and Home Zones don't apply, since nothing is shared.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const map = app.map, store = app.store, toast = app.toast || (() => { }), body = document.body;
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const $ = id => document.getElementById(id);
  const RK = 'myMapRecentRoutes', TK = 'myMapTrip', HK = { home: 'myMapHome', work: 'myMapWork' };
  const MODE_NAME = { bike: 'Bike', car: 'Car', transit: 'Transit', foot: 'Walk', truck: 'Truck' };
  const get = (k, d) => { try { const v = JSON.parse(store.get(k) || 'null'); return v == null ? d : v; } catch { return d; } };
  const set = (k, v) => store.set(k, JSON.stringify(v));
  const okLL = a => Array.isArray(a) && a.length === 2 && isFinite(a[0]) && isFinite(a[1]) && Math.abs(a[0]) <= 90 && Math.abs(a[1]) <= 180;
  const llOf = p => { const x = L.latLng(p); return [+x.lat.toFixed(6), +x.lng.toFixed(6)]; };
  const d = () => app.dir;

  // ---------- go somewhere: directions from your location, or from a set start, with stops ----------
  function route(to, name, opt) {
    opt = opt || {};
    if (!okLL(to)) return;
    const wantMode = opt.mode && MODE_NAME[opt.mode] ? opt.mode : null;
    if (wantMode && wantMode !== app.mode) { const b = document.querySelector(`#dirbar [data-mode="${wantMode}"]`); if (b && !b.hidden && !b.closest('[hidden]')) b.click(); }
    const dir = d();
    if (opt.from && okLL(opt.from)) { dir.from = L.latLng(opt.from); dir.fromLabel = opt.fromName || 'the point you picked'; const fl = $('dirFromLabel'); if (fl) fl.textContent = dir.fromLabel; }
    else if (!$('dirbar').hidden) { /* keep the start you have */ }
    app.openDirections(to, name || 'this spot', opt.street || '');
    const vias = (opt.vias || []).filter(v => v && okLL(v.ll));
    if (vias.length) setTimeout(() => { dir.vias.length = 0; vias.forEach(v => dir.vias.push({ ll: v.ll, name: v.name || '' })); if (app.waypoints) app.waypoints.paint(); app.findRoutes(); }, 0);
  }

  // ---------- Recent Routes ----------
  function recent() { const r = get(RK, []); return Array.isArray(r) ? r.filter(x => x && okLL(x.to)) : []; }
  function record() {
    const dir = d();
    if (!dir || !dir.to || !dir.routes || !dir.routes.length || body.classList.contains('navigating') || !dir.from) return;
    const mine = dir.fromLabel === 'your location';
    const e = { to: llOf(dir.to), name: String(dir.name || 'Place').slice(0, 80), street: dir.street || '', start: llOf(dir.from), fromName: mine ? 'Your Location' : String(dir.fromLabel || 'Start').replace(/^./, c => c.toUpperCase()).slice(0, 60),
      mine, vias: dir.vias.map(v => ({ ll: llOf(v.ll), name: String(v.name || '').slice(0, 80) })).slice(0, 25), mode: app.mode, at: Date.now() };
    const key = x => `${x.to.join()}|${x.mine ? 'me' : x.start.join()}|${x.vias.map(v => v.ll.join()).join(';')}|${x.mode}`;
    const list = recent().filter(x => key(x) !== key(e));
    list.unshift(e); set(RK, list.slice(0, 10));
    if (!hist.hidden) paint();
  }
  let recT = null;
  const routesEl = $('routes');
  if (routesEl) new MutationObserver(() => { clearTimeout(recT); recT = setTimeout(record, 400); }).observe(routesEl, { childList: true });
  function reverse(e) {
    // back the other way: from the place to where the trip started, through the same stops in the other order
    route(e.start, e.mine ? 'Where You Started' : e.fromName, { from: e.to, fromName: e.name, vias: [...(e.vias || [])].reverse(), mode: e.mode });
  }

  // ---------- Home and Work ----------
  const place = k => { const p = get(HK[k], null); return p && okLL(p.ll) ? p : null; };
  async function setPlace(k) {
    const label = k === 'home' ? 'Home' : 'Work';
    if (!app.openDialog) return;
    let hits = []; const cur = place(k);
    const r = await app.openDialog(`<h2>Set ${label}</h2><p class="hint">${label} gives you directions in one tap. It stays on this phone only.</p>
      <input type="search" id="rpQ" placeholder="Search an address or place" autocomplete="off"><ul id="rpHits" class="wp-hits"></ul>
      <div class="row">${cur ? '<button value="del" class="bad">Remove</button>' : ''}<button type="button" id="rpMe">Use My Location</button><button value="cancel">Cancel</button></div>`, () => {
      const q = $('rpQ'), ul = $('rpHits'); let t = null;
      q.addEventListener('input', () => {
        clearTimeout(t); const text = q.value.trim(); if (text.length < 3) { ul.innerHTML = ''; return; }
        t = setTimeout(async () => {
          try {
            const c = map.getCenter();
            const res = await fetch(`${app.GEO_URL || 'https://photon.komoot.io/api/'}?q=${encodeURIComponent(text)}&limit=6&lang=en&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}`);
            const j = await res.json();
            hits = (j.features || []).filter(f => f.geometry && f.geometry.type === 'Point').map(f => ({ ll: [f.geometry.coordinates[1], f.geometry.coordinates[0]], ...(app.geoLabel ? app.geoLabel(f.properties || {}) : { title: (f.properties || {}).name || 'Place', sub: '' }) }));
            ul.innerHTML = hits.length ? hits.map((h, i) => `<li><button type="button" value="hit${i}"><b>${esc(h.title)}</b><small>${esc(h.sub || '')}</small></button></li>`).join('') : '<li class="wp-none">Nothing found yet</li>';
          } catch { ul.innerHTML = '<li class="wp-none">Search isn\u2019t reachable right now. Use My Location works without it.</li>'; }
        }, 400);
      });
      ul.addEventListener('click', e => { const b = e.target.closest('button[value^="hit"]'); if (b) b.closest('dialog').close(b.value); });
      $('rpMe').addEventListener('click', e => e.target.closest('dialog').close('me'));
    });
    if (r === 'del') { store.set(HK[k], ''); toast(`${label} removed`); paint(); return; }
    let p = null;
    const m = /^hit(\d+)$/.exec(r || ''); if (m && hits[+m[1]]) { const h = hits[+m[1]]; p = { ll: llOf(h.ll), addr: [h.title, h.sub].filter(Boolean).join(', ').slice(0, 120) }; }
    if (r === 'me') {
      const pos = await new Promise(ok => { try { navigator.geolocation.getCurrentPosition(x => ok(x), () => ok(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); } catch { ok(null); } });
      if (!pos) { toast('Your location isn\u2019t available right now', 3000); return; }
      p = { ll: llOf([pos.coords.latitude, pos.coords.longitude]), addr: 'Where you were when you set it' };
    }
    if (!p) return;
    set(HK[k], p); toast(`${label} saved`); paint();
  }
  function goPlace(k) { const p = place(k); if (!p) { setPlace(k); return; } showHist(false); route(p.ll, k === 'home' ? 'Home' : 'Work'); }

  // ---------- Favorites (MJ, Dec 24): two favorite places under Home and Work ----------
  // Each has a group the person can change (Fuel Stop and Grocery Store to start; Coffee Shop, Gym, Pharmacy, Restaurant
  // or a Custom Group of their own), a business found by search in any city and state, and shows its name, street address
  // and one line of hours from OpenStreetMap (opening_hours). Fuel Stop also shows the weekly diesel average. Phone only.
  const FK = { fav1: 'myMapFav1', fav2: 'myMapFav2' }, FDEF = { fav1: 'Fuel Stop', fav2: 'Grocery Store' };
  const GROUPS = ['Coffee Shop', 'Fuel Stop', 'Grocery Store', 'Gym', 'Pharmacy', 'Restaurant'];
  const titleCase = t => String(t).trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Or|Of|The|A|An|For|At|In|On|To)\b(?!$)/g, (w, x, i) => i ? w.toLowerCase() : w);
  function fav(k) {
    const f = get(FK[k], null) || {};
    const group = typeof f.group === 'string' && f.group.trim() ? f.group.trim().slice(0, 30) : FDEF[k];
    return f.ll && okLL(f.ll) ? { group, ll: f.ll, name: String(f.name || '').slice(0, 80), addr: String(f.addr || '').slice(0, 140), hours: typeof f.hours === 'string' ? f.hours.slice(0, 255) : '', at: +f.at || 0 } : { group };
  }
  const saveFav = (k, f) => set(FK[k], f);
  async function hoursFor(type, id) {
    if (!app.overpassJSON || !/^[nwr]$/.test(type) || !/^\d+$/.test(String(id))) return '';
    try { const j = await app.overpassJSON(`[out:json][timeout:15];${{ n: 'node', w: 'way', r: 'relation' }[type]}(${id});out tags;`); const t = j && j.elements && j.elements[0] && j.elements[0].tags; return t && t.opening_hours ? String(t.opening_hours).slice(0, 255) : ''; } catch { return ''; }
  }
  async function setFav(k) {
    if (!app.openDialog) return;
    const f = fav(k); let hits = [];
    const r = await app.openDialog(`<h2>Set Favorite ${esc(f.group)}</h2><p class="hint">Search a business by name and town, in any city and state, for example Walmart Londonderry NH. It stays on this phone only.</p>
      <input type="search" id="rpFq" placeholder="Search a business and town" autocomplete="off"><ul id="rpFhits" class="wp-hits"></ul>
      <div class="row">${f.ll ? '<button value="del" class="bad">Remove</button>' : ''}<button value="cancel">Cancel</button></div>`, () => {
      const q = $('rpFq'), ul = $('rpFhits'); let t = null;
      q.addEventListener('input', () => {
        clearTimeout(t); const text = q.value.trim(); if (text.length < 3) { ul.innerHTML = ''; return; }
        t = setTimeout(async () => {
          try {
            const c = map.getCenter();
            const res = await fetch(`${app.GEO_URL || 'https://photon.komoot.io/api/'}?q=${encodeURIComponent(text)}&limit=6&lang=en&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}`);
            const j = await res.json();
            hits = (j.features || []).filter(x => x.geometry && x.geometry.type === 'Point').map(x => { const p = x.properties || {}, lab = app.geoLabel ? app.geoLabel(p) : { title: p.name || '', sub: '' };
              const street = [p.housenumber, p.street].filter(Boolean).join(' '), town = [p.city || p.town || p.village || p.county, p.state].filter(Boolean).join(', ');
              return { ll: [x.geometry.coordinates[1], x.geometry.coordinates[0]], name: p.name || lab.title || 'Place', addr: [street, town].filter(Boolean).join(', ') || lab.sub || '', type: String(p.osm_type || '').toLowerCase(), id: p.osm_id }; });
            ul.innerHTML = hits.length ? hits.map((h, i) => `<li><button type="button" value="hit${i}"><b>${esc(h.name)}</b><small>${esc(h.addr)}</small></button></li>`).join('') : '<li class="wp-none">Nothing found yet</li>';
          } catch { ul.innerHTML = '<li class="wp-none">Search isn\u2019t reachable right now. Try again in a moment.</li>'; }
        }, 400);
      });
      ul.addEventListener('click', e => { const b = e.target.closest('button[value^="hit"]'); if (b) b.closest('dialog').close(b.value); });
    });
    if (r === 'del') { saveFav(k, { group: f.group }); toast(`Favorite ${f.group} removed`); paint(); return; }
    const m = /^hit(\d+)$/.exec(r || ''); if (!m || !hits[+m[1]]) return;
    const h = hits[+m[1]];
    const nf = { group: f.group, ll: llOf(h.ll), name: String(h.name).slice(0, 80), addr: String(h.addr).slice(0, 140), hours: '', at: Date.now() };
    saveFav(k, nf); toast(`Favorite ${f.group} saved`); paint();
    const hrs = await hoursFor(h.type, h.id);
    if (hrs) { const cur = get(FK[k], null); if (cur && cur.at === nf.at) { cur.hours = hrs; saveFav(k, cur); paint(); } }
  }
  async function changeGroup(k) {
    if (!app.openDialog) return;
    const f = fav(k);
    const r = await app.openDialog(`<h2>Change Group</h2><p class="hint">Pick what this favorite is for. The place you saved stays.</p>
      <div class="rp-grps">${GROUPS.map((g, i) => `<button value="g${i}" ${g === f.group ? 'aria-pressed="true"' : ''}>${esc(g)}</button>`).join('')}</div>
      <label class="rp-cust"><b>Custom Group</b><input type="text" id="rpCust" maxlength="30" placeholder="Your own name, for example Barber" value="${GROUPS.includes(f.group) ? '' : esc(f.group)}"></label>
      <p class="hint">Type a name of your own and tap Use Custom Group.</p>
      <div class="row"><button value="cust">Use Custom Group</button><button value="cancel">Cancel</button></div>`);
    let g = null;
    const m = /^g(\d+)$/.exec(r || ''); if (m) g = GROUPS[+m[1]];
    if (r === 'cust') { const v = (window.__rpCust || '').trim(); g = v ? titleCase(v).slice(0, 30) : null; }
    if (!g || g === f.group) return;
    const cur = get(FK[k], null) || {}; cur.group = g; saveFav(k, cur); toast(`Now Favorite ${g}`); paint();
  }
  document.addEventListener('input', e => { if (e.target && e.target.id === 'rpCust') window.__rpCust = e.target.value; });
  document.addEventListener('focusin', e => { if (e.target && e.target.id === 'rpCust') window.__rpCust = e.target.value; });
  function goFav(k) { const f = fav(k); if (!f.ll) { setFav(k); return; } showHist(false); route(f.ll, f.name || `Favorite ${f.group}`); }
  let dslAsked = 0;
  function dieselLine() {
    const c = app.dslCache ? app.dslCache() : null;
    if ((!c || Date.now() - c.at > 12 * 3600e3) && app.dslFetch && Date.now() - dslAsked > 600e3) { dslAsked = Date.now(); Promise.resolve(app.dslFetch(false)).then(v => { if (v && !hist.hidden) paint(); }).catch(() => { }); }
    return c ? `New England Diesel Average: $${c.v.toFixed(3)} a gallon${c.period ? ` (week of ${esc(c.period)})` : ''}` : 'New England Diesel Average shows once Diesel Price is set up (Layers \u203a Trucking \u203a Diesel Price).';
  }

  // ---------- the History panel (gold clock in the search bar) ----------
  const IC = {
    home: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1Z" fill="#1a73e8"/></svg>',
    work: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 4h6a2 2 0 0 1 2 2v1h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h3V6a2 2 0 0 1 2-2Zm0 3h6V6H9Z" fill="#8d5a2b"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16Z"/></svg>',
    route: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#188038" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 17c6 0 2-10 8-10"/></svg>',
    rev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h13a4 4 0 0 1 0 8h-2M17 20l4-4-4-4"/></svg>',
    fav: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" fill="#f9a825" stroke="#b07a00" stroke-width="1"/></svg>',
    'Fuel Stop': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#4a8fd9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 20.5V5.2A2.2 2.2 0 0 1 6.7 3h5.6a2.2 2.2 0 0 1 2.2 2.2v15.3M3 20.5h13M7 7h5v3.8H7ZM14.5 9.5l3 2v6a1.4 1.4 0 0 0 2.8 0V8.5l-3-3"/></svg>',
    'Grocery Store': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8a6fd1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5h2.6l2.4 10.8h10l2.2-7.6H6.1M7.4 9.9h12M8.2 12.7h10.6M10.2 7.7v7.6M13.2 7.7v7.6M16.2 7.7v7.6"/><circle cx="9.3" cy="19" r="1.5" fill="#8a6fd1"/><circle cx="16.7" cy="19" r="1.5" fill="#8a6fd1"/></svg>',
    hist: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#b8860b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4l3 2"/></svg>'
  };
  const hist = document.createElement('div');
  hist.id = 'rpHist'; hist.hidden = true; hist.setAttribute('role', 'dialog'); hist.setAttribute('aria-label', 'History');
  body.appendChild(hist);
  L.DomEvent.disableClickPropagation(hist); L.DomEvent.disableScrollPropagation(hist);
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  function favCard(k) {
    const f = fav(k), ic = IC[f.group] || IC.fav;
    const hrs = f.ll ? (app.ohOneLine ? app.ohOneLine(f.hours) : (f.hours || 'Hours Not Listed')) : '';
    return `<div class="rp-fav"><div class="rp-fr"><button type="button" class="rp-go" data-fv="${k}">${ic}<span><b>Favorite ${esc(f.group)}</b><small>${f.ll ? esc(f.name) : 'Tap to set'}</small>${f.ll && f.addr ? `<small>${esc(f.addr)}</small>` : ''}</span></button>`
      + `<button type="button" class="rp-chg" data-chg="${k}" aria-label="Change the group of Favorite ${esc(f.group)}">Change</button><button type="button" class="rp-ed" data-fed="${k}" aria-label="Set Favorite ${esc(f.group)}">${IC.edit}</button></div>`
      + (f.ll ? `<div class="rp-hr">${esc(hrs)}</div><div class="rp-hn">Hours may not display.</div>` : '')
      + (f.group === 'Fuel Stop' ? `<div class="rp-dsl">${dieselLine()}</div>` : '') + '</div>';
  }
  function paint() {
    const hp = place('home'), wp = place('work'), rr = recent();
    const pl = (k, p, label) => `<div class="rp-pl"><button type="button" class="rp-go" data-pl="${k}">${IC[k]}<span><b>${label}</b><small>${p ? esc(p.addr || 'Saved') : 'Tap to set'}</small></span></button><button type="button" class="rp-ed" data-ed="${k}" aria-label="Change ${label}" title="Change ${label}">${IC.edit}</button></div>`;
    hist.innerHTML = `<div class="rp-h"><b>History</b><button type="button" class="rp-x" aria-label="Close history">&times;</button></div>
      <div class="rp-b"><div class="rp-pls">${pl('home', hp, 'Home')}${pl('work', wp, 'Work')}</div>
      <p class="rp-ex">One tap for directions. The pencil sets or changes the place.</p>
      <div class="rp-favs">${favCard('fav1')}${favCard('fav2')}</div>
      <p class="rp-ex">Tap a favorite for directions. Change picks its group (a gym, a pharmacy or one of your own); the pencil sets the place.</p>
      <div class="rp-sec">Recent Routes</div>
      ${rr.length ? `<ul class="rp-rl">${rr.map((e, i) => `<li><button type="button" class="rp-go" data-r="${i}">${IC.route}<span><b>To ${esc(e.name)}</b><small>From ${esc(e.fromName)}${e.vias && e.vias.length ? ` \u00b7 ${e.vias.length} ${e.vias.length === 1 ? 'stop' : 'stops'}` : ''} \u00b7 ${esc(MODE_NAME[e.mode] || 'Car')} \u00b7 ${esc(ago(e.at))}</small></span></button><button type="button" class="rp-rev" data-rev="${i}" aria-label="Reverse: from ${esc(e.name)} back to ${esc(e.mine ? 'where you started' : e.fromName)}">${IC.rev}<span>Reverse</span></button></li>`).join('')}</ul>`
        : '<p class="rp-ex">Routes you look up show here, newest first.</p>'}
      ${rr.length ? '<p class="rp-ex">Reverse goes back the other way, through the same stops.</p>' : ''}
      <button type="button" class="rp-srch">${IC.hist}<span>Recent Searches</span></button></div>`;
  }
  function showHist(on) {
    if (on) { paint(); hist.hidden = false; const f = hist.querySelector('.rp-go'); if (f) f.focus({ preventScroll: true }); }
    else hist.hidden = true;
  }
  hist.addEventListener('click', e => {
    if (e.target.closest('.rp-x')) { showHist(false); return; }
    const pl = e.target.closest('[data-pl]'); if (pl) { goPlace(pl.dataset.pl); return; }
    const ed = e.target.closest('[data-ed]'); if (ed) { setPlace(ed.dataset.ed); return; }
    const fv = e.target.closest('[data-fv]'); if (fv) { goFav(fv.dataset.fv); return; }
    const fe = e.target.closest('[data-fed]'); if (fe) { setFav(fe.dataset.fed); return; }
    const cg = e.target.closest('[data-chg]'); if (cg) { changeGroup(cg.dataset.chg); return; }
    const rv = e.target.closest('[data-rev]'); if (rv) { const x = recent()[+rv.dataset.rev]; if (x) { showHist(false); reverse(x); } return; }
    const rb = e.target.closest('[data-r]'); if (rb) { const x = recent()[+rb.dataset.r]; if (x) { showHist(false); route(x.to, x.name, { from: x.mine ? null : x.start, fromName: x.fromName, vias: x.vias, mode: x.mode, street: x.street }); } return; }
    if (e.target.closest('.rp-srch')) { showHist(false); const h = $('qHist'); if (h) { srchPass = true; h.click(); } }
  });
  // the gold clock opens History; Recent Searches inside it does what the clock did before
  let srchPass = false;
  const qh = $('qHist');
  if (qh) qh.addEventListener('click', e => { if (srchPass) { srchPass = false; return; } e.stopImmediatePropagation(); e.preventDefault(); showHist(hist.hidden); }, true);
  document.addEventListener('pointerdown', e => { if (!hist.hidden && !hist.contains(e.target) && !(qh && qh.contains(e.target)) && !e.target.closest('dialog')) showHist(false); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') showHist(false); });
  new MutationObserver(() => { if (!hist.hidden && (body.classList.contains('directions') || body.classList.contains('navigating'))) showHist(false); }).observe(body, { attributes: true, attributeFilter: ['class'] });

  // ---------- Resume Trip ----------
  let navWas = false;
  new MutationObserver(() => {
    const on = body.classList.contains('navigating');
    if (on === navWas) return; navWas = on;
    const dir = d();
    if (on && dir && dir.to) set(TK, { to: llOf(dir.to), name: String(dir.name || 'your destination').slice(0, 80), street: dir.street || '', vias: dir.vias.map(v => ({ ll: llOf(v.ll), name: String(v.name || '').slice(0, 80) })).slice(0, 25), mode: app.mode, at: Date.now() });
    else if (!on) store.set(TK, '');   // arrived, ended or closed: nothing to resume
  }).observe(body, { attributes: true, attributeFilter: ['class'] });
  // the stops passed on the way are dropped from the kept trip
  const updTrip = () => { const t = get(TK, null); if (t && body.classList.contains('navigating')) { t.vias = d().vias.map(v => ({ ll: llOf(v.ll), name: String(v.name || '').slice(0, 80) })); set(TK, t); } };
  if (app.waypoints && app.waypoints.paint) { const p0 = app.waypoints.paint; app.waypoints.paint = (...a) => { const r = p0(...a); updTrip(); return r; }; }
  const card = document.createElement('div'); card.id = 'rpResume'; card.hidden = true; card.setAttribute('role', 'status');
  body.appendChild(card); L.DomEvent.disableClickPropagation(card);
  function offerResume() {
    const t = get(TK, null);
    if (!t || !okLL(t.to) || Date.now() - (+t.at || 0) > 12 * 3600e3) { if (t) store.set(TK, ''); return; }
    card.innerHTML = `<span><b>Resume Trip</b><small>to ${esc(t.name)}</small></span><button type="button" class="rp-res">Resume</button><button type="button" class="rp-x" aria-label="Don\u2019t resume">&times;</button>`;
    card.hidden = false;
    card.querySelector('.rp-x').onclick = () => { card.hidden = true; store.set(TK, ''); };
    card.querySelector('.rp-res').onclick = () => { card.hidden = true; resume(t); };
  }
  function resume(t) {
    route(t.to, t.name, { vias: t.vias, mode: t.mode, street: t.street });
    // start the drive as soon as a route comes back (up to about 30 seconds)
    let n = 0; const iv = setInterval(() => {
      n++;
      const dir = d(), go = $('navStart');
      if (dir.routes && dir.routes.length && go && !go.hidden && (!(t.vias || []).length || dir.vias.length)) { clearInterval(iv); if (app.nav && !app.nav.on) app.nav.start(); return; }
      if (n > 60 || $('dirbar').hidden) clearInterval(iv);
    }, 500);
  }
  setTimeout(offerResume, 1200);

  const css = document.createElement('style');
  css.textContent = `
  #rpHist { position:absolute; z-index:1205; left:12px; right:12px; bottom:calc(70px + var(--mt-sab, env(safe-area-inset-bottom, 0px))); max-width:420px; max-height:calc(var(--vbot, 100vh) - 150px);
    display:flex; flex-direction:column; background:var(--bg, #fff); color:var(--ink, #202124); border-radius:18px; box-shadow:0 2px 10px rgba(0,0,0,.3); outline:2px solid #1a73e8; outline-offset:-2px; overflow:hidden; }
  #rpHist[hidden] { display:none; }
  #rpHist .rp-h { display:flex; align-items:center; justify-content:space-between; padding:6px 6px 6px 16px; border-bottom:1px solid var(--line, #dadce0); }
  #rpHist .rp-h b { font:600 17px/1.2 'MTFun', system-ui, sans-serif; }
  #rpHist .rp-x { width:44px; height:44px; border:0; background:none; color:inherit; font-size:24px; }
  #rpHist .rp-b { overflow-y:auto; overscroll-behavior:contain; padding:8px 10px 10px; }
  #rpHist .rp-pls { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  #rpHist .rp-pl { display:flex; align-items:stretch; border-radius:16px; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--chip, rgba(127,127,127,.12)); min-width:0; }
  #rpHist .rp-go { flex:1; min-width:0; display:flex; align-items:center; gap:10px; min-height:52px; padding:6px 4px 6px 12px; border:0; background:none; color:inherit; font:inherit; text-align:left; }
  #rpHist .rp-go span { min-width:0; } #rpHist .rp-go b { display:block; font-size:15px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #rpHist .rp-go small { display:block; color:var(--muted, #5f6368); font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #rpHist .rp-ed { width:40px; border:0; background:none; color:var(--muted, #5f6368); flex:none; }
  #rpHist .rp-favs { display:flex; flex-direction:column; gap:8px; margin-top:4px; }
  #rpHist .rp-fav { border-radius:16px; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--chip, rgba(127,127,127,.12)); padding-bottom:6px; }
  #rpHist .rp-fr { display:flex; align-items:stretch; }
  #rpHist .rp-chg { flex:none; align-self:center; min-height:34px; padding:0 10px; border:1px solid var(--line, #dadce0); border-radius:17px; background:var(--bg, #fff); color:#1a73e8; font:600 13px/1 system-ui, sans-serif; }
  #rpHist .rp-hr, #rpHist .rp-hn, #rpHist .rp-dsl { margin:0 12px; font-size:12.5px; line-height:1.4; }
  #rpHist .rp-hr { font-weight:600; } #rpHist .rp-hn { color:var(--muted, #5f6368); font-style:italic; } #rpHist .rp-dsl { color:#4a8fd9; font-weight:600; }
  .rp-grps { display:flex; flex-wrap:wrap; gap:8px; margin:6px 0 10px; } .rp-grps button { min-height:40px; padding:0 14px; border-radius:20px; border:0; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--chip, rgba(127,127,127,.12)); color:inherit; font:600 14px/1 system-ui, sans-serif; }
  .rp-grps button[aria-pressed="true"] { background:#1a73e8; color:#fff; }
  .rp-cust { display:flex; flex-direction:column; gap:6px; } .rp-cust input { min-height:40px; }
  #rpHist .rp-ex { margin:6px 2px 12px; color:var(--muted, #5f6368); font-size:12.5px; line-height:1.4; }
  #rpHist .rp-sec { margin:4px 2px 6px; font-weight:700; font-size:14px; color:#1a73e8; }
  #rpHist .rp-rl { list-style:none; margin:0; padding:0; }
  #rpHist .rp-rl li { display:flex; align-items:center; gap:6px; margin:0 0 6px; border-radius:16px; outline:2px solid #1a73e8; outline-offset:-2px; padding-right:6px; }
  #rpHist .rp-rev { display:flex; align-items:center; gap:4px; flex:none; min-height:36px; padding:0 10px; border:1px solid var(--line, #dadce0); border-radius:18px; background:var(--bg, #fff); color:#1a73e8; font:600 13px/1 system-ui, sans-serif; }
  #rpHist .rp-srch { display:flex; align-items:center; gap:10px; width:100%; min-height:48px; padding:0 12px; border:0; border-radius:16px; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--chip, rgba(127,127,127,.12)); color:inherit; font:600 15px/1 system-ui, sans-serif; }
  body.directions #rpHist, body.navigating #rpHist { display:none !important; }
  #rpResume { position:absolute; z-index:1100; left:50%; transform:translateX(-50%); top:calc(70px + var(--mt-sat, env(safe-area-inset-top, 0px))); width:min(380px, calc(100% - 24px)); box-sizing:border-box;
    display:flex; align-items:center; gap:8px; padding:8px 6px 8px 14px; background:var(--bg, #fff); color:var(--ink, #202124); border-radius:18px; box-shadow:0 2px 10px rgba(0,0,0,.3); outline:2px solid #1a73e8; outline-offset:-2px; }
  #rpResume[hidden] { display:none; }
  #rpResume span { flex:1; min-width:0; } #rpResume b { display:block; } #rpResume small { display:block; color:var(--muted, #5f6368); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #rpResume .rp-res { min-height:40px; padding:0 14px; border:0; border-radius:20px; background:#0b6e3d; color:#fff; font-weight:700; }
  #rpResume .rp-x { width:40px; height:40px; border:0; background:none; color:inherit; font-size:22px; }
  body.navigating #rpResume { display:none; }
  body.dark #rpHist, body.dark #rpResume { background:#202124; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark #rpHist .rp-pl, body.dark #rpHist .rp-rl li, body.dark #rpHist .rp-srch { outline-color:#8ab4f8; }
  body.dark #rpHist .rp-rev { background:#202124; color:#8ab4f8; } body.dark #rpHist .rp-sec { color:#8ab4f8; }`;
  document.head.appendChild(css);
  app.routePlaces = { route, reverse, recent, record, setPlace, goPlace, showHist, offerResume, resume, place, fav, setFav, goFav };   // Build 141: Home, Work and the favorites for the Places Hub's Favorites tab
})();
