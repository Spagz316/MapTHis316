// MapTHis316 add-on: Your Own Categories and Group By (Build 139, MJ's Build 9 from plan Build A-2).
// MJ (Dec 20): people "should be able to categorize stuff themselves and make basically innumerable categories if they
// need to", A to Z and in Title Case. A category is the same thing the app already called a group (pin-groups.js): it's
// kept on each place (properties.group), so old groups keep working as categories and nothing is moved or rewritten.
// - My Categories (search panel > My Places): make, rename and delete categories. Delete is red and warns first; the
//   places in a deleted category move to No Group, they are never deleted.
// - Category on a place's card puts that place in a category (or makes a new one).
// - Group By (My Places): Off, State, or State Then Town. My Places stays sorted by category; inside each category the
//   places nest under their state (and town), taken from the place's address. Where a place has no address, its state
//   comes from where it sits on the map (the bundled state outlines, no signal needed); its town shows as Town Unknown.
// - Categories are kept under myMapPinGroups, so they go into backups and restore with them.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !app.pinGroups) return;
  const pg = app.pinGroups, store = app.store, toast = app.toast || (() => { });
  const openDialog = app.openDialog;
  const menu = document.querySelector('.layers .lmenu');
  const NONE = pg.NONE;

  // ---------- states and towns from a place's address ----------
  const ST = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico' };
  const BY_NAME = {}; Object.entries(ST).forEach(([a, n]) => { BY_NAME[n.toLowerCase()] = n; });
  const NO_STATE = 'State Unknown', NO_TOWN = 'Town Unknown';
  // a state written as a name ("Massachusetts") or a code, alone or before a ZIP code ("MA" or "MA 01103")
  function stateIn(seg) {
    const s = seg.trim().replace(/\s+\d{5}(-\d{4})?$/, '').trim();
    if (BY_NAME[s.toLowerCase()]) return BY_NAME[s.toLowerCase()];
    if (/^[A-Z]{2}$/.test(s) && ST[s]) return ST[s];
    return '';
  }
  function parseAddr(text) {
    const segs = String(text || '').split(/\s*[,\u00b7]\s*/).map(x => x.trim()).filter(Boolean)
      .filter(x => !/^(united states( of america)?|usa|us)$/i.test(x));
    if (!segs.length || segs.every(x => /^-?\d+(\.\d+)?$/.test(x))) return { state: '', town: '' };   // coordinates only
    for (let i = segs.length - 1; i >= 0; i--) {
      const st = stateIn(segs[i]);
      if (st) { const t = i > 0 ? segs[i - 1] : ''; return { state: st, town: t && /[A-Za-z]/.test(t) && !/^\d/.test(t) ? t : '' }; }
    }
    // "123 Main St, Springfield": a street, then the town
    if (segs.length >= 2 && /^\d/.test(segs[0])) { const t = segs[segs.length - 1]; if (/[A-Za-z]/.test(t) && !/\d/.test(t)) return { state: '', town: t }; }
    return { state: '', town: '' };
  }
  const tc = t => pg.titleCase ? pg.titleCase(t) : t;
  let statesReady = false;
  function loadStates() {
    const sl = app.stateLines; if (statesReady || !sl || !sl.loadStates) return;
    sl.loadStates().then(() => { statesReady = true; if (gb.mode !== 'off' && app.refreshSearch) app.refreshSearch(); }).catch(() => { });
  }
  const llOf = l => { try { return l.getLatLng ? l.getLatLng() : l.getBounds ? l.getBounds().getCenter() : null; } catch { return null; } };
  function placeOf(l) {
    const p = (l.feature && l.feature.properties) || {};
    const a = parseAddr(p.desc);
    let state = (p.addrState && stateIn(p.addrState)) || a.state, town = p.addrTown || a.town;
    if (!state && statesReady && app.stateLines) { const ll = llOf(l); const s = ll && app.stateLines.stateAt(ll.lat, ll.lng); if (s) state = s.n; }
    return { state: state || NO_STATE, town: town ? tc(town) : NO_TOWN };
  }
  // A to Z, with "Unknown" last
  const azLast = (last) => (a, b) => a === last ? 1 : b === last ? -1 : a.localeCompare(b, undefined, { sensitivity: 'base' });
  // the layers of one category nested by state (and town): [{ state, towns: [{ town, ls }] }]
  function nest(layers) {
    const byS = new Map();
    layers.forEach(l => { const o = placeOf(l); if (!byS.has(o.state)) byS.set(o.state, new Map()); const t = gb.mode === 'town' ? o.town : ''; const m = byS.get(o.state); if (!m.has(t)) m.set(t, []); m.get(t).push(l); });
    return [...byS.keys()].sort(azLast(NO_STATE)).map(s => ({ state: s, towns: [...byS.get(s).keys()].sort(azLast(NO_TOWN)).map(t => ({ town: t, ls: byS.get(s).get(t) })) }));
  }

  // ---------- Group By switch: Off / State / State Then Town ----------
  const GB_KEY = 'myMapGroupBy', MODES = ['off', 'state', 'town'], LABEL = { off: 'Off', state: 'State', town: 'State Then Town' };
  const gb = { mode: MODES.includes(store.get(GB_KEY)) ? store.get(GB_KEY) : 'off' };
  const gbBtn = document.createElement('button');
  gbBtn.type = 'button'; gbBtn.id = 'groupByBtn';
  gbBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M4 5h16M7 11h13M10 17h10" stroke="#1a73e8" stroke-width="2.4" stroke-linecap="round"/><circle cx="4.5" cy="11" r="1.4" fill="#e65100"/><circle cx="7.5" cy="17" r="1.4" fill="#e65100"/></svg></span><span class="gb-t"><span class="gb-a">Group By:</span> <span class="gb-v"></span></span>';
  const gbT = gbBtn.querySelector('.gb-v');   // "Group By" is the name MJ gave it, so the label isn't recased to "Group by"

  function gbPaint() {
    gbT.textContent = LABEL[gb.mode];
    gbBtn.setAttribute('aria-pressed', String(gb.mode !== 'off'));
    gbBtn.setAttribute('aria-label', 'Group By, now ' + LABEL[gb.mode] + '. Tap to change.');
  }
  gbBtn.addEventListener('click', e => {
    e.stopPropagation(); gb.mode = MODES[(MODES.indexOf(gb.mode) + 1) % MODES.length]; store.set(GB_KEY, gb.mode); gbPaint();
    if (gb.mode !== 'off') loadStates();
    toast(gb.mode === 'off' ? 'My Places: by category only' : `My Places: by category, then ${gb.mode === 'town' ? 'state, then town' : 'state'}`, 2200);
    if (app.refreshSearch) app.refreshSearch();
  });
  gbPaint(); if (gb.mode !== 'off') loadStates();

  // ---------- My Categories: make, rename and delete ----------
  const catsBtn = document.createElement('button');
  catsBtn.type = 'button'; catsBtn.id = 'catsBtn';
  catsBtn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 4h8l10 10-7 7L4 11Z" fill="#7b1fa2"/><circle cx="7.5" cy="8" r="1.8" fill="#fff"/></svg></span><span>My Categories</span>';
  catsBtn.addEventListener('click', e => { e.stopPropagation(); manager(); });
  const countsHere = () => { const c = {}; if (app.drawn) app.drawn.eachLayer(l => { const g = (l.feature && l.feature.properties && l.feature.properties.group) || NONE; c[g] = (c[g] || 0) + 1; }); return c; };
  // category names are your own words: they only ever go in as text (textContent), never as page code
  async function manager(msg) {
    if (typeof openDialog !== 'function') return;
    const list = [...pg.cfg.groups].sort(pg.byName), c = countsHere();
    const r = await openDialog(`<h2>My Categories</h2><p class="hint">Make as many as you like for your saved places. Names go A to Z in Title Case. Deleting a category keeps its places: they move to No Group.</p>
      <p class="hint cat-msg" hidden></p>
      <ul class="cat-list" id="catList"></ul>
      <label for="catNew">Add a Category</label><input type="text" id="catNew" maxlength="40" autocomplete="off" placeholder="e.g. Barber Shops">
      <div class="row"><button value="close">Close</button><button value="add" class="go">Add</button></div>`, () => {
      const ul = document.getElementById('catList');
      const m = document.querySelector('dialog .cat-msg'); if (msg && m) { m.textContent = msg; m.hidden = false; }
      const row = (g, i) => {
        const li = document.createElement('li'); li.className = 'cat-row';
        const nm = document.createElement('span'); nm.className = 'cat-nm'; nm.textContent = g ? g.name : 'No Group';
        const n = document.createElement('small'); n.textContent = String(c[g ? g.id : NONE] || 0);
        li.append(nm, n);
        if (g) {
          const ren = document.createElement('button'); ren.type = 'submit'; ren.value = 'ren:' + i; ren.className = 'cat-ren'; ren.textContent = 'Rename'; ren.setAttribute('aria-label', 'Rename ' + g.name);
          const del = document.createElement('button'); del.type = 'submit'; del.value = 'del:' + i; del.className = 'cat-del'; del.textContent = 'Delete'; del.setAttribute('aria-label', 'Delete ' + g.name);
          li.append(ren, del);
        }
        return li;
      };
      list.forEach((g, i) => ul.appendChild(row(g, i)));
      ul.appendChild(row(null));   // No Group last
      const inp = document.getElementById('catNew');
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const d = inp.closest('dialog'); if (d) d.close('add'); } });
    });
    const typed = (document.getElementById('catNew') || {}).value || '';
    if (r === 'add') {
      const name = pg.titleCase(typed); if (!name) return manager('Type a name first.');
      const had = pg.cfg.groups.some(g => g.name.toLowerCase() === name.toLowerCase());
      pg.add(name); afterChange();
      return manager(had ? `${name} is already a category.` : `Added ${name}.`);
    }
    const [act, idx] = String(r || '').split(':'), g = list[+idx];
    if (!g) return;
    if (act === 'ren') {
      const v = await openDialog(`<h2>Rename Category</h2><label for="catRen">New Name</label><input type="text" id="catRen" maxlength="40" autocomplete="off">
        <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => { const i = document.getElementById('catRen'); i.value = g.name; i.focus(); i.select();
        i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const d = i.closest('dialog'); if (d) d.close('ok'); } }); });
      if (v !== 'ok') return manager();
      const res = pg.rename(g.id, (document.getElementById('catRen') || {}).value);
      afterChange();
      return manager(res === 'taken' ? 'There\u2019s already a category with that name.' : res === 'empty' ? 'A category needs a name.' : `Renamed to ${pg.nameOf(g.id)}.`);
    }
    if (act === 'del') {
      const n = pg.countAll([g.id]);
      const ok = await pg.confirmText(`Delete the category ${g.name}? ${n ? `Its ${n} place${n === 1 ? '' : 's'} move${n === 1 ? 's' : ''} to No Group.` : 'No places are in it.'} No places are deleted.`, 'Delete');
      if (!ok) return manager();
      pg.remove([g.id]); afterChange();
      toast(n ? `Category deleted. ${n} place${n === 1 ? '' : 's'} moved to No Group.` : 'Category deleted', 2600);
      return manager();
    }
  }
  function afterChange() { if (pg.applyAll) pg.applyAll(); if (app.refreshSearch) app.refreshSearch(); }

  // ---------- Category on a place's card ----------
  async function assign(l) {
    if (!l || !l.feature || typeof openDialog !== 'function') return;
    const p = l.feature.properties;
    const r = await openDialog(`<h2>Category</h2><p class="hint cat-for"></p><label for="fGroup">Put This Place In</label>${pg.field(p.group || '')}
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => {
      const f = document.querySelector('dialog .cat-for'); if (f) f.textContent = p.name || 'Place';
      pg.wire();
    });
    if (r !== 'ok') return;
    const g = pg.read();
    if (g) p.group = g; else delete p.group;
    pg.apply(l); if (app.save) app.save(); afterChange();
    toast(g ? `In ${pg.nameOf(g) || g}` : 'In No Group', 1800);
  }

  // ---------- place the switches: menu-groups.js moves them into My Places ----------
  if (menu) { menu.appendChild(catsBtn); menu.appendChild(gbBtn); }

  const css = document.createElement('style');
  css.textContent = `
  dialog .cat-list { list-style:none; margin:6px 0 4px; padding:4px 10px; border:2px solid #1a73e8; border-radius:12px; max-height:46vh; overflow-y:auto; }
  dialog .cat-row { display:flex; align-items:center; gap:8px; padding:7px 0; border-bottom:1px solid var(--line, #dadce0); font-weight:600; font-size:15px; }
  dialog .cat-row:last-child { border-bottom:0; }
  dialog .cat-row .cat-nm { flex:1; min-width:0; overflow-wrap:anywhere; }
  dialog .cat-row small { color:var(--muted, #5f6368); font-weight:400; min-width:18px; text-align:right; }
  dialog .cat-row button { min-height:32px; padding:0 11px; border-radius:16px; font-size:13px; font-weight:600; }
  dialog .cat-row .cat-ren { border:1px solid #1a73e8; background:none; color:#1a73e8; }
  dialog .cat-row .cat-del { border:1px solid #e00000; background:#e00000; color:#fff; }   /* MJ (Dec 20): every Delete button is red */
  body.dark dialog .cat-list { border-color:#8ab4f8; }
  body.dark dialog .cat-row .cat-ren { border-color:#8ab4f8; color:#8ab4f8; }
  #results li.hd.sub2 { padding-left:22px; font-size:12.5px; }
  #results li.hd.sub3 { padding-left:36px; font-size:12px; font-weight:600; }
  .pop .acts button[data-a="cat"] { --pa-c:#7b1fa2; --pa-m:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22M3%204h8l10%2010-7%207L4%2011Z%22%20fill%3D%22black%22/%3E%3C/svg%3E"); }
  body.dark .pop .acts button[data-a="cat"] { --pa-c:#ce93d8; }
  `;
  document.head.appendChild(css);

  app.categories = { manager, assign, nest, placeOf, parseAddr, get groupBy() { return gb.mode; }, setGroupBy: m => { if (MODES.includes(m)) { gb.mode = m; store.set(GB_KEY, m); gbPaint(); if (m !== 'off') loadStates(); if (app.refreshSearch) app.refreshSearch(); } }, statesReady: () => statesReady };
})();
