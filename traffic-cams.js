// MapTHis316 add-on: Traffic Cameras (Build 133, Dec 25). Camera pins from each state's own 511 camera list, on the same
// free 511 key the 511 Traffic layer uses (typed on the phone only, never in this file, exports or plain backups).
// - Which states: New England 511 (New Hampshire, Vermont, Maine) has a camera list on the same key as its events feed.
//   CTroads' public developer docs list no camera list, and Massachusetts and Rhode Island have no feed this map can read,
//   so those states, and any state whose key isn't entered yet, show a link to their own 511 site under the switch.
// - Off by default, and counted under Remember Live Feeds: it only comes back on by itself when that is on.
// - Battery: the list is asked for only while the switch is on and only when a state with cameras is in view (once,
//   then kept in memory for 30 minutes); pins are added only for cameras in or near the view. Zoomed out they group
//   into count bubbles, like the other big point layers. A camera's picture loads only when you tap its pin, and
//   refreshes at most every 30 s, only while its card is open and the screen is on.
// - A state whose pictures won't show on another site's page gets a note in the card and a link to its camera page.
// On My Map and the New England Trucking Map.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !app.map || !menu || !window.L || !window.MT511) return;
  const { S511, CAM511, keys511, stateAt } = window.MT511;
  const map = app.map, store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapTrafficCams', BLUE = '#1565c0', LIST_AGE = 30 * 60e3, PIC_EVERY = 30e3;
  const keep = () => !!(window.MT_UNITS && MT_UNITS.keepFeeds && MT_UNITS.keepFeeds());
  const st = { on: store.get(KEY) === '1' && keep(), lists: {}, busy: {}, fail: {}, added: new Set(), count: 0, notes: [], pic: null };
  if (!st.on && store.get(KEY) === '1') store.set(KEY, '0');   // live feeds start off unless Remember Live Feeds is on (MJ)
  const allowed = () => ['main', 'trk'].includes(app.curMap || 'main');
  // our own camera pin: a blue rounded tile with a white camera on a post (original art)
  const PIN_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6" fill="${BLUE}" stroke="#fff" stroke-width="1.6"/><path d="M5 8.5h9.5a1 1 0 0 1 1 1V14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" fill="#fff"/><path d="m15.5 10.5 4-2v6.5l-4-2Z" fill="#fff"/><circle cx="8.5" cy="11.75" r="1.7" fill="${BLUE}"/><path d="M9.5 15v3.5M7 18.5h5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  const icon = L.divIcon({ className: 'tcam-ic', html: PIN_SVG, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12] });
  let marks = L.layerGroup(), clusterP = null;
  const cluster = () => clusterP || (clusterP = (app.ensureCluster ? app.ensureCluster() : Promise.reject()).then(() => {
    const g = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true,
      iconCreateFunction: c => L.divIcon({ html: `<div style="background:${BLUE}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc tcam-bubble', iconSize: [40, 40] }) });
    marks.eachLayer(m => g.addLayer(m)); const was = map.hasLayer(marks); map.removeLayer(marks); marks = g; if (was) marks.addTo(map);
  }).catch(() => { }));

  // ---------- the switch, its micro explanation, and the state links under it ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'tcamBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true">' + PIN_SVG + '</span>Traffic Cameras<small class="mh">Live road camera pictures from state 511 sites. Tap a camera pin to see its picture. Uses your free 511 key.</small>';
  btn.title = 'Traffic cameras from each state\u2019s 511 site';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  const note = document.createElement('div');
  note.className = 'tcam-note'; note.dataset.lgAfter = 'tcamBtn'; note.hidden = true; note.setAttribute('aria-live', 'polite');
  const legend = menu.querySelector('#legend');
  if (legend) { menu.insertBefore(btn, legend); menu.insertBefore(note, legend); } else { menu.appendChild(btn); menu.appendChild(note); }

  // ---------- which states are in view ----------
  const NE_BOX = L.latLngBounds([40.95, -73.75], [47.5, -66.9]);
  function statesInView() {
    const b = map.getBounds(), out = new Set();
    if (!b.intersects(NE_BOX)) return out;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const lat = b.getSouth() + (b.getNorth() - b.getSouth()) * i / 4, lng = b.getWest() + (b.getEast() - b.getWest()) * j / 4;
      if (NE_BOX.contains([lat, lng])) out.add(stateAt(lat, lng));
    }
    const c = map.getCenter(); if (NE_BOX.contains(c)) out.add(stateAt(c.lat, c.lng));
    return out;
  }
  const safeUrl = u => typeof u === 'string' && /^https:\/\/[^\s<>"'`]+$/i.test(u.trim()) ? u.trim() : '';
  function paintNote() {
    note.textContent = '';
    note.hidden = !st.on || !allowed() || !st.notes.length;
    st.notes.forEach(n => {
      const p = document.createElement('p'); p.textContent = n.text + ' ';
      const u = safeUrl(n.url);
      if (u) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = n.link; p.appendChild(a); }
      note.appendChild(p);
    });
  }

  // ---------- the camera list ----------
  function parse(j) {
    const list = Array.isArray(j) ? j : (j && (j.cameras || j.Cameras || j.CamerasList)) || [];
    const out = [];
    list.forEach(c => {
      if (!c || c.Disabled === true || c.Blocked === true) return;
      const lat = +c.Latitude, lng = +c.Longitude;
      if (!isFinite(lat) || !isFinite(lng) || (!lat && !lng)) return;
      const v = Array.isArray(c.Views) ? c.Views.find(x => x && x.Url && x.Status !== 'Disabled') : null;
      const dir = c.DirectionOfTravel || c.Direction || '';
      out.push({ id: String(c.ID ?? c.Id ?? `${lat},${lng}`), lat, lng, name: String(c.Name || c.Location || (v && v.Description) || 'Traffic Camera').slice(0, 160),
        road: [c.RoadwayName || c.Roadway || '', /^(none|unknown)$/i.test(dir) ? '' : dir].filter(Boolean).join(' ').slice(0, 120), img: String(c.Url || (v && v.Url) || '') });
    });
    return out;
  }
  async function getList(api) {
    const L0 = st.lists[api];
    if ((L0 && Date.now() - L0.at < LIST_AGE) || st.busy[api]) return;
    const k = keys511()[api]; if (!k || !CAM511[api]) return;
    st.busy[api] = true;
    try {
      const r = await fetch(CAM511[api](k)); if (!r.ok) throw new Error('http ' + r.status);
      const cams = parse(await r.json());
      st.lists[api] = { at: Date.now(), cams }; st.fail[api] = false;
    } catch { st.fail[api] = true; st.lists[api] = { at: Date.now(), cams: (L0 && L0.cams) || [] }; }   // don't ask again for 30 min
    st.busy[api] = false;
    apply();
  }

  // ---------- the card: picture only on tap, refreshed every 30 s while open ----------
  const fmt = d => { try { return typeof tzClock === 'function' && typeof devZone === 'function' ? tzClock(d, devZone(), true) : d.toLocaleTimeString(); } catch { return d.toLocaleTimeString(); } };
  function card(cam, S) {
    const d = document.createElement('div'); d.className = 'pop tcam-pop';
    const b = document.createElement('b'); b.textContent = cam.name; d.appendChild(b);
    if (cam.road) { const r = document.createElement('p'); r.className = 'tc-road'; r.textContent = cam.road; d.appendChild(r); }
    const box = document.createElement('div'); box.className = 'tc-pic'; d.appendChild(box);
    const when = document.createElement('p'); when.className = 'tc-when'; d.appendChild(when);
    const src = document.createElement('p'); src.className = 'tc-src'; src.textContent = 'From ' + S.src + '. ';
    const site = safeUrl(S.camSite || S.site);
    if (site) { const a = document.createElement('a'); a.href = site; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Open ' + S.siteName + ' Cameras'; src.appendChild(a); }
    d.appendChild(src);
    d._show = () => {
      const u = safeUrl(cam.img);
      const cant = msg => { box.textContent = ''; const p = document.createElement('p'); p.className = 'tc-cant'; p.textContent = msg; box.appendChild(p); when.textContent = ''; stopPic(); };
      if (!u) { cant(`${S.name} doesn\u2019t let its camera pictures show on other web pages. Tap Open ${S.siteName} Cameras below to see it there.`); return; }
      const img = document.createElement('img'); img.alt = 'Camera picture: ' + cam.name; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
      img.onerror = () => cant(`This camera\u2019s picture wouldn\u2019t show here. ${S.name} may not allow its pictures on other web pages, or the camera may be off. Tap Open ${S.siteName} Cameras below.`);
      img.onload = () => { when.textContent = 'Picture from ' + fmt(new Date()) + '. Refreshes every 30 seconds while this card is open.'; };
      box.textContent = ''; box.appendChild(img); when.textContent = 'Loading the picture\u2026';
      const load = () => { if (!document.hidden && img.isConnected) img.src = u + (u.includes('?') ? '&' : '?') + '_t=' + Date.now(); };
      load(); stopPic(); st.pic = setInterval(load, PIC_EVERY);
    };
    return d;
  }
  function stopPic() { if (st.pic) { clearInterval(st.pic); st.pic = null; } }
  function addCam(cam, S) {
    const m = L.marker([cam.lat, cam.lng], { icon, title: cam.name, keyboard: false, pmIgnore: true });
    m.bindPopup(() => card(cam, S), { maxWidth: 320, minWidth: 220, className: 'tcam-popup' });
    m.on('popupopen', e => { const el = e.popup.getElement(), d = el && el.querySelector('.tcam-pop'); if (d && d._show) d._show(); });
    m.on('popupclose', e => { stopPic(); const el = e.popup.getElement(), img = el && el.querySelector('.tc-pic img'); if (img) { img.onerror = null; img.removeAttribute('src'); } });
    marks.addLayer(m);
  }

  // ---------- show what's in view ----------
  function apply() {
    const show = st.on && allowed();
    btn.hidden = !allowed(); btn.setAttribute('aria-pressed', String(st.on));
    if (!show) { map.removeLayer(marks); stopPic(); paintNote(); return; }
    cluster(); if (!map.hasLayer(marks)) marks.addTo(map);   // any zoom while on (MJ's rule)
    const states = [...statesInView()].sort((a, b) => S511[a].name.localeCompare(S511[b].name)), notes = [], k = keys511(), near = map.getBounds().pad(0.3);
    // states that can't show cameras get one line per reason (states sharing one site on one line), with their site link
    const noList = [], noKey = {}, failed = {}, ready = {};
    states.forEach(id => {
      const S = S511[id];
      if (!S.cams || !CAM511[S.api]) noList.push(S);
      else if (!k[S.api]) (noKey[S.api] = noKey[S.api] || []).push(S);
      else { if (st.fail[S.api]) (failed[S.api] = failed[S.api] || []).push(S); ready[S.api] = S; }
    });
    noList.forEach(S => notes.push({ text: `${S.name}: no camera list this map can read.`, link: `Open ${S.siteName}`, url: S.site }));
    Object.values(noKey).forEach(a => notes.push({ text: `${a.map(S => S.name).join(', ')}: add your free ${a[0].siteName} key in 511 Traffic to see cameras here.`, link: `Open ${a[0].siteName}`, url: a[0].camSite || a[0].site }));
    Object.values(failed).forEach(a => notes.push({ text: `${a[0].siteName} cameras wouldn\u2019t load here. The site may not allow web pages to read it, or the key may be wrong.`, link: `Open ${a[0].siteName} Cameras`, url: a[0].camSite || a[0].site }));
    Object.entries(ready).forEach(([api, S]) => {
      const Ls = st.lists[api];
      if (!Ls || Date.now() - Ls.at >= LIST_AGE) { getList(api); if (!Ls) return; }
      Ls.cams.forEach(c => { const key = api + ':' + c.id; if (st.added.has(key) || !near.contains([c.lat, c.lng])) return; st.added.add(key); const cs = S511[stateAt(c.lat, c.lng)]; addCam(c, cs && cs.api === api ? cs : S); });
    });
    st.count = st.added.size; st.notes = notes; paintNote();
  }
  function setOn(on, say) {
    st.on = on; store.set(KEY, on ? '1' : '0');
    if (!on) { stopPic(); map.closePopup(); marks.clearLayers(); st.added.clear(); st.count = 0; st.notes = []; }
    apply();
    if (say) toast(on ? (statesInView().size ? 'Traffic Cameras on. Tap a camera pin to see its picture.' : 'Traffic Cameras on. Move the map to New England to see them.') : 'Traffic Cameras off', 2800);
  }
  map.on('moveend', apply);
  let lastMap = null;
  const mapCheck = () => { const m = app.curMap || 'main'; if (m !== lastMap) { lastMap = m; apply(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; const el = document.querySelector('.tcam-popup .tcam-pop'); if (el && st.pic && el._show) el._show(); });

  const css = document.createElement('style');
  css.textContent = `
  .tcam-ic { display:grid; place-items:center; } .tcam-ic svg { width:26px; height:26px; filter:drop-shadow(0 1px 2px rgba(0,0,0,.45)); }
  .layers .lmenu .tcam-note { margin:0 6px 6px 16px; padding:6px 10px; border-left:3px solid #1a73e8; border-radius:6px; background:rgba(26,115,232,.07); }
  .layers .lmenu .tcam-note[hidden] { display:none; }
  .layers .lmenu .tcam-note p { margin:3px 0; font-size:13px; line-height:1.35; color:var(--muted, #5f6368); }
  .layers .lmenu .tcam-note a { color:#1a73e8; font-weight:600; }
  body.dark .layers .lmenu .tcam-note { border-left-color:#8ab4f8; background:rgba(138,180,248,.1); }
  body.dark .layers .lmenu .tcam-note p { color:#e8eaed; } body.dark .layers .lmenu .tcam-note a { color:#8ab4f8; }
  .tcam-pop .tc-road { margin:2px 0 6px; font-weight:600; }
  .tcam-pop .tc-pic { min-height:40px; border:1.5px solid #1a73e8; border-radius:8px; overflow:hidden; background:rgba(26,115,232,.06); }
  .tcam-pop .tc-pic img { display:block; width:100%; height:auto; max-height:200px; object-fit:contain; background:#000; }
  .tcam-pop .tc-pic .tc-cant { margin:8px; white-space:normal; }
  .tcam-pop .tc-when, .tcam-pop .tc-src { font-size:12px; margin:4px 0 0; white-space:normal; }
  body.dark .tcam-pop .tc-pic { border-color:#8ab4f8; } body.dark .tcam-pop .tc-road { color:#e8eaed; }`;
  document.head.appendChild(css);
  apply();
  app.trafficCams = { setOn, apply, statesInView, get on() { return st.on; }, get count() { return st.count; }, get notes() { return st.notes.slice(); }, get marks() { return marks; } };
})();
