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
  function add(name) {
    name = String(name || '').trim().slice(0, 40); if (!name) return '';
    const have = cfg.groups.find(g => g.name.toLowerCase() === name.toLowerCase()); if (have) return have.id;
    let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group'; while (cfg.groups.some(g => g.id === id)) id += '-2';
    cfg.groups.push({ id, name }); saveCfg(); return id;
  }
  function field(sel) {
    const known = !sel || cfg.groups.some(g => g.id === sel);
    return `<select id="fGroup"><option value="">No group</option>${[...cfg.groups].sort((a, b) => a.name.localeCompare(b.name)).map(g => `<option value="${esc(g.id)}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}${known ? '' : `<option value="${esc(sel)}" selected>${esc(sel)}</option>`}<option value="__new">New group\u2026</option></select>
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
  function apply(l, hs = hiddenSet()) {
    const p = (l.feature && l.feature.properties) || {}, off = hs.has(p.group || NONE);
    const el = l.getElement ? l.getElement() : l._icon || l._path;
    if (el) el.classList.toggle('pg-hidden', off);
    if (l._shadow) l._shadow.classList.toggle('pg-hidden', off);
    l._pgHidden = off;
  }
  function applyAll() { if (!app.drawn) return; const hs = hiddenSet(); app.drawn.eachLayer(l => apply(l, hs)); }
  function counts() {
    const c = {}; if (app.drawn) app.drawn.eachLayer(l => { const g = (l.feature && l.feature.properties && l.feature.properties.group) || NONE; c[g] = (c[g] || 0) + 1; }); return c;
  }
  async function groupsBox() {
    if (typeof openDialog !== 'function') return;
    const c = counts(), hs = hiddenSet();
    const row = (id, name, del) => `<label class="pgrow"><input type="checkbox" data-g="${esc(id)}" ${hs.has(id) ? '' : 'checked'}> <span>${esc(name)}</span> <small>${c[id] || 0}</small>${del ? `<button type="button" class="pgdel" data-del="${esc(id)}" aria-label="Delete group ${esc(name)}">Delete</button>` : ''}</label>`;
    const r = await openDialog(`<h2>Place groups</h2><p>Untick a group to hide its places. Put a place in a group with Edit on its pin.</p>
      <div id="pgList">${[...cfg.groups].sort((a, b) => a.name.localeCompare(b.name)).map(g => row(g.id, g.name, true)).join('')}${row(NONE, 'No group', false)}</div>
      <label for="pgNew">Add a group</label><input type="text" id="pgNew" placeholder="e.g. Shippers" autocomplete="off">
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => {
      document.querySelectorAll('#pgList .pgdel').forEach(b => b.onclick = e => { e.preventDefault(); const lab = b.closest('.pgrow'); lab.classList.toggle('pggone'); b.textContent = lab.classList.contains('pggone') ? 'Undo' : 'Delete'; });
    });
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
    toast(cfg.hidden.length ? `${cfg.hidden.length} group${cfg.hidden.length === 1 ? '' : 's'} hidden` : 'All place groups showing', 2200);
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'pinGroupsBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M7 21s5-5.2 5-9a5 5 0 0 0-10 0c0 3.8 5 9 5 9Z" fill="#1a73e8"/><path d="M17 17s4-4.1 4-7.1a4 4 0 0 0-8 0c0 3 4 7.1 4 7.1Z" fill="#e65100"/></svg></span><span class="pgl">Place groups</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); groupsBox(); });
  function updBtn() { btn.querySelector('.pgl').textContent = cfg.hidden.length ? `Place groups: ${cfg.hidden.length} hidden` : 'Place groups'; btn.setAttribute('aria-pressed', cfg.hidden.length > 0); }
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#stateAlertBtn') || menu.querySelector('#ctrBtn'); a ? a.after(btn) : menu.appendChild(btn); }

  const css = document.createElement('style');
  css.textContent = `
  .pg-hidden { display:none !important; }
  .pgchip { display:inline-block; margin:2px 0 0 6px; padding:1px 7px; border-radius:10px; background:#e8f0fe; color:#174ea6; font:700 11.5px/1.5 system-ui, sans-serif; vertical-align:middle; }
  .pop p.pnotes { white-space:pre-line; border-left:3px solid #1a73e8; padding-left:7px; }
  .pgrow { display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid var(--line, #dadce0); font-weight:600; }
  .pgrow small { color:var(--muted, #5f6368); font-weight:400; } .pgrow span { flex:1; }
  .pgrow .pgdel { border:0; background:none; color:#c5221f; font-size:13px; }
  .pgrow.pggone span { text-decoration:line-through; opacity:.6; }
  body.dark .pgchip { background:#174ea6; color:#e8f0fe; }
  body.hivis .pgchip { border:1.5px solid #000; }
  `;
  document.head.appendChild(css);

  updBtn(); applyAll();
  // saved maps reload their places when you switch maps; keep hidden groups hidden
  setInterval(() => { if (app.drawn && cfg.hidden.length) applyAll(); }, 1500);
  app.pinGroups = { field, wire, read, chip, apply, applyAll, add, cfg, groupsBox, NONE, nameOf };
})();
