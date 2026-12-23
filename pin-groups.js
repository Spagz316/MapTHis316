// MapTHis316 add-on: groups for your saved places (customers, fuel, parking and your own), each switchable on or off.
// A place's group is kept on the place itself (properties.group), so it goes into your saved map and KML/GeoJSON exports.
// Places saved before this have no group and stay as they were. Notes were already on every place; the popup now shows them.
(() => {
  const app = window.mapthis316;
  const openDialog = app.openDialog, confirmBox = app.confirmBox;
  if (!app || !app.map || !window.L) return;
  const store = app.store, toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapPinGroups', NONE = '_none';
  const DEFAULTS = [{ id: 'customers', name: 'Customers' }, { id: 'fuel', name: 'Fuel' }, { id: 'parking', name: 'Parking' }];
  // MJ (Dec 18): starter groups for sorting places in the search bar; added once to everyone's list
  const STARTERS = [{ id: 'home', name: 'Home' }, { id: 'work', name: 'Work' }, { id: 'camping', name: 'Camping' }, { id: 'truck-stops', name: 'Truck Stops' }];
  const cfg = (() => { try { const o = JSON.parse(store.get(KEY) || 'null'); if (o && Array.isArray(o.groups)) return o; } catch { } return { groups: DEFAULTS.slice(), hidden: [] }; })();
  const saveCfg = () => store.set(KEY, JSON.stringify(cfg));
  if (!cfg.starters) { STARTERS.forEach(g => { if (!cfg.groups.some(x => x.id === g.id || x.name.toLowerCase() === g.name.toLowerCase())) cfg.groups.push(g); }); cfg.starters = 1; saveCfg(); }
  const nameOf = id => (cfg.groups.find(g => g.id === id) || {}).name;
  // MJ (Dec 19): every group has its own picture, shown in the search bar and on its places' pins
  const ICON_DEFAULT = { home: 'home', work: 'briefcase', camping: 'tent', 'truck-stops': 'truckstop', customers: 'handshake', fuel: 'fuel', parking: 'parking' };
  const ROUTES_ICON_KEY = 'myMapSavedRoutesIcon';
  const iconOf = id => {
    if (id === '_routes') return store.get(ROUTES_ICON_KEY) || 'route';
    const g = cfg.groups.find(x => x.id === id); if (!g) return null;
    return g.icon || ICON_DEFAULT[g.id] || ICON_DEFAULT[(g.name || '').toLowerCase().replace(/\s+/g, '-')] || 'pin';
  };
  function setIconOf(id, icon) {
    if (id === '_routes') store.set(ROUTES_ICON_KEY, icon);
    else { const g = cfg.groups.find(x => x.id === id); if (!g) return; g.icon = icon; saveCfg(); }
    applyAll();
  }
  function add(name) {
    name = String(name || '').trim().slice(0, 40); if (!name) return '';
    const have = cfg.groups.find(g => g.name.toLowerCase() === name.toLowerCase()); if (have) return have.id;
    let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group'; while (cfg.groups.some(g => g.id === id)) id += '-2';
    cfg.groups.push({ id, name }); saveCfg(); return id;
  }
  function field(sel) {
    const known = !sel || cfg.groups.some(g => g.id === sel);
    return `<select id="fGroup"><option value="">No Group</option>${[...cfg.groups].sort((a, b) => a.name.localeCompare(b.name)).map(g => `<option value="${esc(g.id)}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}${known ? '' : `<option value="${esc(sel)}" selected>${esc(sel)}</option>`}<option value="__new">New Group\u2026</option></select>
      <input type="text" id="fGroupNew" placeholder="New group name" autocomplete="off" hidden>`;
  }
  function wire() {
    const s = document.getElementById('fGroup'), n = document.getElementById('fGroupNew'); if (!s || !n) return;
    s.onchange = () => { n.hidden = s.value !== '__new'; if (!n.hidden) n.focus(); };
  }
  function read() {
    const s = document.getElementById('fGroup'); if (!s) return '';
    if (s.value === '__new') return add((document.getElementById('fGroupNew') || {}).value);
    return s.value;
  }
  function chip(el, p) {
    if (!p.group) return;
    const c = document.createElement('span'); c.className = 'pgchip'; c.textContent = nameOf(p.group) || p.group;
    const b = el.querySelector('b'); b && b.after(c);
  }
  const hiddenSet = () => new Set(cfg.hidden);
  // a place in a group shows its group's picture inside the pin; a saved route gets a pin with it at its far end
  const ends = window.L.layerGroup();
  function decorate(l) {
    const I = app.icons; if (!I || !app.map) return;
    const p = (l.feature && l.feature.properties) || {};
    const color = (window.mapthis316.okColor ? window.mapthis316.okColor(p.color) : p.color) || '#1a73e8';
    if (l instanceof window.L.Marker && !(l.options && l.options.icon && /radius|circle/.test(l.options.icon.options.className || ''))) {
      const ic = p.group ? iconOf(p.group) : null, el = l.getElement && l.getElement();
      if (!ic) { if (l._pgIcon) { l._pgIcon = null; if (l._pgOrig) l.setIcon(l._pgOrig); } return; }
      const key = ic + color;
      if (l._pgIcon === key && el && el.classList.contains('pgi-pin')) return;
      if (!l._pgIcon) l._pgOrig = l.options.icon;
      l._pgIcon = key; l.setIcon(I.pinIcon(ic, color));
    } else if (p.route && l.getLatLngs) {
      const pts = l.getLatLngs(), end = pts.length ? pts[pts.length - 1] : null; if (!end || Array.isArray(end)) return;
      const ic = p.group ? iconOf(p.group) : iconOf('_routes'), key = ic + color + end.lat + end.lng;
      if (l._pgEnd && l._pgEnd._k === key) { if (!ends.hasLayer(l._pgEnd)) ends.addLayer(l._pgEnd); return; }
      if (l._pgEnd) ends.removeLayer(l._pgEnd);
      l._pgEnd = window.L.marker(end, { icon: I.pinIcon(ic, color), pmIgnore: true, keyboard: false, title: p.name || 'Saved route' }).on('click', () => l.openPopup && l.openPopup(end));
      l._pgEnd._k = key; ends.addLayer(l._pgEnd);
    }
  }
  function apply(l, hs = hiddenSet()) {
    decorate(l);
    const p = (l.feature && l.feature.properties) || {}, off = hs.has(p.group || NONE);
    if (l._pgEnd) { const e = l._pgEnd.getElement && l._pgEnd.getElement(); if (e) e.classList.toggle('pg-hidden', off); }
    const el = l.getElement ? l.getElement() : l._icon || l._path;
    if (el) el.classList.toggle('pg-hidden', off);
    if (l._shadow) l._shadow.classList.toggle('pg-hidden', off);
    l._pgHidden = off;
  }
  function applyAll() {
    if (!app.drawn) return; const hs = hiddenSet(), live = new Set();
    if (app.map && !app.map.hasLayer(ends)) ends.addTo(app.map);
    app.drawn.eachLayer(l => { apply(l, hs); if (l._pgEnd) live.add(l._pgEnd); });
    ends.eachLayer(m => { if (!live.has(m)) ends.removeLayer(m); });
  }
  function counts() {
    const c = {}; if (app.drawn) app.drawn.eachLayer(l => { const g = (l.feature && l.feature.properties && l.feature.properties.group) || NONE; c[g] = (c[g] || 0) + 1; }); return c;
  }
  let pickFor = null;
  async function groupsBox() {
    if (typeof openDialog !== 'function') return;
    const c = counts(), hs = hiddenSet();
    const row = (id, name, del) => `<label class="pgrow"><input type="checkbox" data-g="${esc(id)}" ${hs.has(id) ? '' : 'checked'}>${id !== NONE && app.icons ? `<button type="button" class="pgic" data-ic="${esc(id)}" aria-label="Pick the icon for ${esc(name)}">${app.icons.csvg(iconOf(id), 22)}</button>` : ''} <span>${esc(name)}</span> <small>${c[id] || 0}</small>${del ? `<button type="button" class="pgdel" data-del="${esc(id)}" aria-label="Delete group ${esc(name)}">Delete</button>` : ''}</label>`;
    const r = await openDialog(`<h2>POI Groups</h2><p>Untick a group to hide its places. Put a place in a group with Edit on its pin.</p>
      <div id="pgList">${[...cfg.groups].sort((a, b) => a.name.localeCompare(b.name)).map(g => row(g.id, g.name, true)).join('')}${row(NONE, 'No Group', false)}</div>
      <p class="pgrt">${app.icons ? `<button type="button" class="pgic" data-ic="_routes" aria-label="Pick the icon for Saved Routes">${app.icons.csvg(iconOf('_routes'), 22)}</button> Saved Routes icon` : ''}</p>
      <label for="pgNew">Add a Group</label><input type="text" id="pgNew" placeholder="e.g. Shippers" autocomplete="off">
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => {
      document.querySelectorAll('.pgic').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); pickFor = b.dataset.ic; const d = b.closest('dialog'); if (d) d.close('icon'); });
      document.querySelectorAll('#pgList .pgdel').forEach(b => b.onclick = e => { e.preventDefault(); const lab = b.closest('.pgrow'); lab.classList.toggle('pggone'); b.textContent = lab.classList.contains('pggone') ? 'Undo' : 'Delete'; });
    });
    if (r === 'icon' && pickFor) { const id = pickFor; pickFor = null; const ic = await app.icons.pick(iconOf(id), `Icon for ${id === '_routes' ? 'Saved Routes' : nameOf(id)}`); if (ic) { setIconOf(id, ic); toast('Icon saved', 1600); } return groupsBox(); }
    if (r !== 'ok') return;
    const gone = [...document.querySelectorAll('#pgList .pggone [data-g]')].map(i => i.dataset.g);
    cfg.hidden = [...document.querySelectorAll('#pgList [data-g]')].filter(i => !i.checked && !gone.includes(i.dataset.g)).map(i => i.dataset.g);
    if (gone.length) {
      cfg.groups = cfg.groups.filter(g => !gone.includes(g.id));
      let moved = 0; if (app.drawn) app.drawn.eachLayer(l => { const p = l.feature && l.feature.properties; if (p && gone.includes(p.group)) { delete p.group; moved++; } });
      if (moved && app.save) app.save();
    }
    const nn = (document.getElementById('pgNew') || {}).value; if (nn && nn.trim()) add(nn);
    saveCfg(); applyAll(); updBtn();
    toast(cfg.hidden.length ? `${cfg.hidden.length} group${cfg.hidden.length === 1 ? '' : 's'} hidden` : 'All POI groups showing', 2200);
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'pinGroupsBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M7 21s5-5.2 5-9a5 5 0 0 0-10 0c0 3.8 5 9 5 9Z" fill="#1a73e8"/><path d="M17 17s4-4.1 4-7.1a4 4 0 0 0-8 0c0 3 4 7.1 4 7.1Z" fill="#e65100"/></svg></span><span class="pgl">POI Groups</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); groupsBox(); });
  function updBtn() { btn.querySelector('.pgl').textContent = cfg.hidden.length ? `POI Groups: ${cfg.hidden.length} hidden` : 'POI Groups'; btn.setAttribute('aria-pressed', cfg.hidden.length > 0); }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#stateAlertBtn') || menu.querySelector('#ctrBtn'); a ? a.after(btn) : menu.appendChild(btn); }

  const css = document.createElement('style');
  css.textContent = `
  .pg-hidden { display:none !important; }
  .pgchip { display:inline-block; margin:2px 0 0 6px; padding:1px 7px; border-radius:10px; background:#e8f0fe; color:#174ea6; font:700 11.5px/1.5 system-ui, sans-serif; vertical-align:middle; }
  .pop p.pnotes { white-space:pre-line; border-left:3px solid #1a73e8; padding-left:7px; }
  .pgrow { display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid var(--line, #dadce0); font-weight:600; }
  .pgrow small { color:var(--muted, #5f6368); font-weight:400; } .pgrow span { flex:1; }
  .pgic .ic-c, .icp-b .ic-c { display:grid; place-items:center; }
  .pgic { border:1px solid var(--line, #dadce0); background:var(--bg, #fff); color:inherit; border-radius:8px; width:34px; height:34px; display:grid; place-items:center; padding:0; flex:none; }
  .pgrt { display:flex; align-items:center; gap:8px; font-weight:600; }
  .pgrow .pgdel { border:1px solid #e00000; background:#e00000; color:#fff; font-weight:600; font-size:13px; border-radius:14px; padding:2px 10px; }   /* MJ (Dec 20): every Delete button is red */
  .pgrow.pggone span { text-decoration:line-through; opacity:.6; }
  .pgrow.pggone .pgdel { background:none; border-color:var(--line, #dadce0); color:inherit; }   /* Undo isn't a Delete */
  body.dark .pgchip { background:#174ea6; color:#e8f0fe; }
  body.hivis .pgchip { border:1.5px solid #000; }
  `;
  document.head.appendChild(css);

  updBtn(); applyAll();
  // saved maps reload their places when you switch maps; keep hidden groups hidden
  document.addEventListener('mapthis316:map', () => setTimeout(() => { if (app.drawn) applyAll(); }, 0));
  setInterval(() => { if (app.drawn && !document.hidden) applyAll(); }, 10000);
  app.pinGroups = { field, wire, read, chip, apply, applyAll, add, cfg, groupsBox, NONE, nameOf, iconOf, setIconOf };
})();
