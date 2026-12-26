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
  // Build 139 (MJ, Dec 20: "categorize stuff themselves and make basically innumerable categories"): a name you type is
  // put in Title Case (small joining words lowercase mid-name), as all the app's labels are. Old names stay as they were.
  const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'with']);
  const titleCase = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (/[A-Z]{5}/.test(t) && t === t.toUpperCase()) t = t.toLowerCase();   // ALL CAPS typed: cased like the rest
    return t.replace(/[A-Za-z\u00c0-\u024f][A-Za-z\u00c0-\u024f']*/g, (w, i, all) => {
    const lw = w.toLowerCase(), last = !/[A-Za-z\u00c0-\u024f]/.test(all.slice(i + w.length));
    if (i > 0 && !last && SMALL.has(lw)) return lw;
    if (w === w.toUpperCase() && w.length > 1) return w.length <= 4 ? w : w[0] + w.slice(1).toLowerCase();   // short forms like USA or DOT stay; a shouted word doesn't
    return w[0].toUpperCase() + w.slice(1);
  }); };
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  function add(name) {
    name = titleCase(String(name || '').slice(0, 40)); if (!name) return '';
    const have = cfg.groups.find(g => g.name.toLowerCase() === name.toLowerCase()); if (have) return have.id;
    let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group'; while (cfg.groups.some(g => g.id === id)) id += '-2';
    cfg.groups.push({ id, name }); saveCfg(); return id;
  }
  // Build 139: your categories A to Z, then No Group, then New Category at the bottom
  function field(sel) {
    const known = !sel || cfg.groups.some(g => g.id === sel);
    return `<select id="fGroup">${[...cfg.groups].sort(byName).map(g => `<option value="${esc(g.id)}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}${known ? '' : `<option value="${esc(sel)}" selected>${esc(sel)}</option>`}<option value="" ${sel ? '' : 'selected'}>No Group</option><option value="__new">New Category\u2026</option></select>
      <input type="text" id="fGroupNew" placeholder="New category name" autocomplete="off" maxlength="40" hidden>`;
  }
  // Build 139: rename a category (its pins stay in it: they keep the category's id, only the name changes)
  function rename(id, name) {
    const g = cfg.groups.find(x => x.id === id); name = titleCase(String(name || '').slice(0, 40));
    if (!g || !name) return 'empty';
    if (cfg.groups.some(x => x !== g && x.name.toLowerCase() === name.toLowerCase())) return 'taken';
    g.name = name; saveCfg(); return 'ok';
  }
  // Build 139: delete categories. Their places are never deleted: they move to No Group, on this map and on every other
  // saved map (each map keeps its own places), so no place is left pointing at a category that's gone.
  function remove(ids) {
    ids = (ids || []).filter(id => id && id !== NONE); if (!ids.length) return 0;
    const gone = new Set(ids); let moved = 0;
    cfg.groups = cfg.groups.filter(g => !gone.has(g.id)); cfg.hidden = (cfg.hidden || []).filter(h => !gone.has(h));
    if (app.drawn) app.drawn.eachLayer(l => { const p = l.feature && l.feature.properties; if (p && gone.has(p.group)) { delete p.group; moved++; } });
    if (moved && app.save) app.save();
    const cur = app.curMap || 'main', curKey = cur === 'main' ? 'myMap' : 'myMap@' + cur;
    try {
      const ls = window.localStorage;
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i); if (!k || k === curKey || !(k === 'myMap' || /^myMap@[a-z]+$/.test(k))) continue;
        let gj; try { gj = JSON.parse(ls.getItem(k)); } catch { continue; }
        if (!gj || !Array.isArray(gj.features)) continue;
        let hit = 0; gj.features.forEach(f => { if (f && f.properties && gone.has(f.properties.group)) { delete f.properties.group; hit++; } });
        if (hit) { store.set(k, JSON.stringify(gj)); moved += hit; }
      }
    } catch { }
    saveCfg(); applyAll(); updBtn();
    return moved;
  }
  // a yes/no box whose question can hold a category name: the name goes in as text only (textContent), never as page code
  async function confirmText(title, ok) {
    if (typeof openDialog !== 'function') return false;
    return (await openDialog(`<h2 class="ct-q"></h2><div class="row"><button value="no">Cancel</button><button value="yes" class="bad ct-ok"></button></div>`, () => {
      const d = document.querySelector('dialog[open]'); if (!d) return;
      d.querySelector('.ct-q').textContent = title; d.querySelector('.ct-ok').textContent = ok;
    })) === 'yes';
  }
  // how many places are in each category across every saved map (for the delete warning)
  function countAll(ids) {
    const want = new Set(ids); let n = 0;
    try {
      const ls = window.localStorage, cur = app.curMap || 'main', curKey = cur === 'main' ? 'myMap' : 'myMap@' + cur;
      if (app.drawn) app.drawn.eachLayer(l => { const p = l.feature && l.feature.properties; if (p && want.has(p.group)) n++; });
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i); if (!k || k === curKey || !(k === 'myMap' || /^myMap@[a-z]+$/.test(k))) continue;
        try { const gj = JSON.parse(ls.getItem(k)); (gj && gj.features || []).forEach(f => { if (f && f.properties && want.has(f.properties.group)) n++; }); } catch { }
      }
    } catch { }
    return n;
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
    if (el && l instanceof window.L.Marker && !el.classList.contains('sp-pin')) el.classList.add('sp-pin');   // a saved pin (Saved Pins switch, count bubbles)
    if (l._shadow) l._shadow.classList.toggle('pg-hidden', off);
    l._pgHidden = off;
  }
  function applyAll() {
    if (!app.drawn) return; const hs = hiddenSet(), live = new Set();
    if (app.map && !app.map.hasLayer(ends)) ends.addTo(app.map);
    app.drawn.eachLayer(l => { apply(l, hs); if (l._pgEnd) live.add(l._pgEnd); });
    ends.eachLayer(m => { if (!live.has(m)) ends.removeLayer(m); });
    const sig = hs.size + ':' + [...hs].sort().join(',');
    if (sig !== sp.hsSig) { sp.hsSig = sig; sp.dirty = true; } spPaint();   // review fix: rebuild the bubbles only when something changed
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
    const nn = (document.getElementById('pgNew') || {}).value;
    if (gone.length) {   // Build 139: a delete warns first; the places move to No Group, never deleted
      const n = countAll(gone), names = gone.map(nameOf).filter(Boolean).join(', ');
      if (!await confirmText(`Delete ${gone.length === 1 ? 'the category' : gone.length + ' categories'} ${names}? ${n ? `Its ${n} place${n === 1 ? '' : 's'} move${n === 1 ? 's' : ''} to No Group.` : 'No places are in it.'} No places are deleted.`, 'Delete')) { saveCfg(); applyAll(); updBtn(); return; }
      remove(gone);
    }
    if (nn && nn.trim()) add(nn);
    saveCfg(); applyAll(); updBtn();
    toast(cfg.hidden.length ? `${cfg.hidden.length} group${cfg.hidden.length === 1 ? '' : 's'} hidden` : 'All POI groups showing', 2200);
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'pinGroupsBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M7 21s5-5.2 5-9a5 5 0 0 0-10 0c0 3.8 5 9 5 9Z" fill="#1a73e8"/><path d="M17 17s4-4.1 4-7.1a4 4 0 0 0-8 0c0 3 4 7.1 4 7.1Z" fill="#e65100"/></svg></span><span class="pgl">POI Groups</span><small class="mh">Pick which groups of your saved places show on the map.</small>';
  btn.addEventListener('click', e => { e.stopPropagation(); groupsBox(); });
  function updBtn() { btn.querySelector('.pgl').textContent = cfg.hidden.length ? `POI Groups: ${cfg.hidden.length} hidden` : 'POI Groups'; btn.setAttribute('aria-pressed', cfg.hidden.length > 0); }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#stateAlertBtn') || menu.querySelector('#ctrBtn'); a ? a.after(btn) : menu.appendChild(btn); }

  // ---------- Saved Pins (MJ, Friday build): a Layers switch, and count bubbles when zoomed out ----------
  // Zoomed out (below street level, zoom 15) the saved pins group into round count bubbles, like the store pins: the pins
  // themselves step out of sight and a light copy of each goes into the bubbles (Leaflet.markercluster, kept in the repo).
  // Tap a bubble to zoom in to it, or a lone pin to open its card. Zoomed in, or while drawing, moving or deleting, the
  // real pins show as before. The switch hides them all (they're kept). Nothing here runs between map moves (battery).
  const SP_KEY = 'myMapSavedPins', SP_Z = 15;
  const sp = { on: store.get(SP_KEY) !== '0', group: null, loading: null, dirty: true, mode: '' };
  const map = app.map, body = document.body;
  const editing = () => { const pm = map.pm; if (!pm) return false; try { return !!(pm.globalEditModeEnabled() || pm.globalRemovalModeEnabled() || (pm.globalDragModeEnabled && pm.globalDragModeEnabled()) || (pm.globalDrawModeEnabled && pm.globalDrawModeEnabled())); } catch { return false; } };
  const savedPins = () => { const out = []; if (app.drawn) app.drawn.eachLayer(l => { if (l instanceof window.L.Marker && !l._pgHidden) out.push(l); }); return out; };
  function spGroup() {
    if (sp.group || sp.loading) return sp.loading;
    sp.loading = (app.ensureCluster ? app.ensureCluster() : Promise.reject()).then(() => {
      sp.group = window.L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true, spiderfyOnMaxZoom: false,
        iconCreateFunction: c => window.L.divIcon({ html: `<div style="background:#1a73e8"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster bc sp-bub', iconSize: [40, 40] }) });
      sp.dirty = true; spPaint();
    }).catch(() => { sp.loading = null; });
    return sp.loading;
  }
  function spFill() {
    if (!sp.group) return;
    sp.group.clearLayers();
    sp.group.addLayers(savedPins().map(l => window.L.marker(l.getLatLng(), { icon: l.options.icon, keyboard: false, pmIgnore: true, title: (l.feature && l.feature.properties && l.feature.properties.name) || 'Saved place' })
      .on('click', () => { if (l.openPopup) l.openPopup(); })));
    sp.dirty = false;
  }
  function spPaint() {
    const want = editing() ? 'real' : !sp.on ? 'off' : map.getZoom() < SP_Z && savedPins().length > 1 ? 'bubbles' : 'real';
    body.classList.toggle('sp-off', want === 'off');
    if (want === 'bubbles' && !sp.group) { spGroup(); body.classList.remove('sp-bubbles'); return; }   // the bubbles load once
    body.classList.toggle('sp-bubbles', want === 'bubbles');
    if (sp.group) {
      if (want === 'bubbles') { if (sp.dirty || sp.mode !== 'bubbles') spFill(); if (!map.hasLayer(sp.group)) sp.group.addTo(map); }
      else if (map.hasLayer(sp.group)) map.removeLayer(sp.group);
    }
    sp.mode = want;
  }
  map.on('zoomend', spPaint);
  ['pm:globaleditmodetoggled', 'pm:globalremovalmodetoggled', 'pm:globaldragmodetoggled', 'pm:globaldrawmodetoggled'].forEach(ev => map.on(ev, () => { sp.dirty = true; spPaint(); }));
  if (app.drawn) app.drawn.on('layeradd layerremove', () => { sp.dirty = true; if (sp.mode === 'bubbles') spPaint(); });
  map.on('pm:edit pm:dragend', () => { sp.dirty = true; });
  const spBtn = document.createElement('button');
  spBtn.type = 'button'; spBtn.id = 'savedPinsBtn'; spBtn.setAttribute('aria-pressed', String(sp.on));
  spBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 26 32" width="20" height="24"><path d="M9.2 20.5 13 30l3.8-9.5Z" fill="#1a73e8"/><circle cx="13" cy="12" r="10.6" fill="#1a73e8" stroke="#fff" stroke-width="2"/><circle cx="13" cy="12" r="3.7" fill="#fff"/></svg></span><span>Saved Pins</span>'
    + '<small class="mh">Shows or hides the places you saved on this map. Zoomed out, nearby pins group into a bubble with a count; tap it to zoom in.</small>';
  spBtn.addEventListener('click', e => { e.stopPropagation(); sp.on = !sp.on; store.set(SP_KEY, sp.on ? '1' : '0'); spBtn.setAttribute('aria-pressed', String(sp.on)); sp.dirty = true; spPaint();
    toast(sp.on ? 'Saved pins showing' : 'Saved pins hidden. They\u2019re kept.', 2200); });
  // Build I-1 (MJ, Dec 24): a plain switch at the top of My Places in the search pull-up; Layers' sorter (menu-groups.js)
  // takes it there from the layers menu
  if (menu) menu.appendChild(spBtn);
  setTimeout(() => { sp.dirty = true; spPaint(); }, 0);

  const css = document.createElement('style');
  css.textContent = `
  .pg-hidden { display:none !important; }
  body.sp-off .leaflet-marker-icon.sp-pin, body.sp-bubbles .leaflet-marker-icon.sp-pin { display:none !important; }
  .marker-cluster.sp-bub div { width:30px; height:30px; margin:5px; font-size:13px; }
  body.dark .marker-cluster.sp-bub div { border-color:#e8eaed; }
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
  app.pinGroups = { field, wire, read, chip, apply, applyAll, add, rename, remove, countAll, confirmText, titleCase, byName, saveCfg, updBtn, cfg, groupsBox, NONE, nameOf, iconOf, setIconOf, savedPins: sp, paintSavedPins: () => { sp.dirty = true; spPaint(); } };
})();
