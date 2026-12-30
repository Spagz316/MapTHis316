// MapTHis316 add-on: shipper and receiver stop cards on the New England Trucking Map.
// Your own private notebook for each stop: business name and type, parking lot type, where to park, dock hours,
// check-in steps, gate code, loading method, notes and a log of visit dates. Shown as a switchable layer.
// Everything stays on this phone (localStorage). Nothing is sent anywhere. Gate codes are hidden until you tap to show
// them, are never put in a share, and are left out of a backup file unless you tick the box.
(() => {
  const app = window.mapthis316;
  const openDialog = app.openDialog, confirmBox = app.confirmBox;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const store = app.store, toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapStops', ON_KEY = 'myMapStopsOn';
  const curMapNow = () => { return app.curMap || 'main'; };
  const BTYPES = ['Shipper', 'Receiver', 'Shipper and receiver', 'Warehouse / DC', 'Manufacturer', 'Port / rail yard', 'Retail store', 'Construction site', 'Farm', 'Other'];
  const LOTS = ['Paved lot', 'Gravel / dirt', 'Street only', 'Tight lot', 'Big lot, easy turn-around', 'No truck parking', 'Other'];
  const LOADING = { live: 'Live load / unload', drop: 'Drop and hook', both: 'Either', other: 'Other' };
  const s = { list: (() => { try { const a = JSON.parse(store.get(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } })(), on: store.get(ON_KEY) !== '0', layer: L.layerGroup() };
  const save = () => store.set(KEY, JSON.stringify(s.list));
  const day = t => new Date(t).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });

  const icon = st => L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14],
    html: `<span class="scpin${st.btype === 'Receiver' ? ' rcv' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 10 12 4l9 6v10H3Z" fill="#fff"/><path d="M7 20v-6h10v6M7 17h10" stroke="#4e342e" stroke-width="1.6" fill="none"/></svg></span>` });
  function draw() {
    s.layer.clearLayers();
    if (!s.on || curMapNow() !== 'trk') { if (map.hasLayer(s.layer)) map.removeLayer(s.layer); return; }
    s.list.forEach(st => L.marker([st.lat, st.lng], { icon: icon(st), title: st.name || 'Stop', pmIgnore: true, zIndexOffset: 400 }).bindPopup(() => popup(st), { maxWidth: 300 }).addTo(s.layer));
    if (!map.hasLayer(s.layer)) s.layer.addTo(map);
  }
  function popup(st) {
    const d = document.createElement('div'); d.className = 'pop scpop';
    const row = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
    const last = (st.visits || []).slice(-1)[0];
    d.innerHTML = `<b>${esc(st.name || 'Stop')}</b>${st.btype ? `<span class="pgchip">${esc(st.btype)}</span>` : ''}
      <dl>${row('Dock hours', st.hours)}${row('Parking', [st.lot, st.park].filter(Boolean).join('. '))}${row('Loading', LOADING[st.loading] && st.loading !== 'other' ? LOADING[st.loading] : st.loadingOther || '')}${row('Check-in', st.checkin)}${row('Notes', st.notes)}</dl>
      ${st.gate ? '<p class="scgate"><button type="button" data-a="gate">Show Gate Code</button><span hidden></span></p>' : ''}
      <p class="n">${(st.visits || []).length ? `${st.visits.length} visit${st.visits.length === 1 ? '' : 's'}, last ${esc(day(last))}` : 'No visits logged yet'}</p>
      <div class="acts"><button type="button" data-a="visit">Log Visit Today</button><button type="button" data-a="edit">Edit</button><button type="button" data-a="dir">Directions</button></div>`;
    d.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'gate') { const sp = b.nextElementSibling; sp.textContent = st.gate; sp.hidden = !sp.hidden; b.textContent = sp.hidden ? 'Show gate code' : 'Hide gate code'; return; }
      map.closePopup();
      if (b.dataset.a === 'visit') { st.visits = st.visits || []; st.visits.push(Date.now()); save(); toast(`Visit logged at ${st.name || 'this stop'}`, 2000); }
      else if (b.dataset.a === 'edit') { await editStop(st); }
      else if (b.dataset.a === 'dir' && app.openDirections) app.openDirections(L.latLng(st.lat, st.lng), st.name || 'Stop');
    });
    return d;
  }
  const opts = (list, sel) => `<option value="">Pick One</option>${list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('')}`;
  async function editStop(st, isNew) {
    if (typeof openDialog !== 'function') return null;
    const r = await openDialog(`<h2>${isNew ? 'New stop card' : 'Edit stop card'}</h2>
      <label for="scName">Business Name</label><input type="text" id="scName" autocomplete="off" value="${esc(st.name || '')}">
      <label for="scType">Business Type</label><select id="scType">${opts(BTYPES, st.btype)}</select>
      <label for="scHours">Dock Hours</label><input type="text" id="scHours" autocomplete="off" placeholder="e.g. Mon to Fri 6 am to 2 pm, appointments only" value="${esc(st.hours || '')}">
      <label for="scLot">Parking Lot Type</label><select id="scLot">${opts(LOTS, st.lot)}</select>
      <label for="scPark">Where to Park</label><input type="text" id="scPark" autocomplete="off" placeholder="e.g. back in from the left, wait on the street" value="${esc(st.park || '')}">
      <label for="scLoad">Loading</label><select id="scLoad"><option value="">Pick One</option>${Object.entries(LOADING).map(([k, v]) => `<option value="${k}" ${st.loading === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <input type="text" id="scLoadOther" autocomplete="off" placeholder="How loading works here" value="${esc(st.loadingOther || '')}" ${st.loading === 'other' ? '' : 'hidden'}>
      <label for="scCheck">Check-in Steps</label><textarea id="scCheck" placeholder="e.g. guard shack first, call the number on the door">${esc(st.checkin || '')}</textarea>
      <label for="scGate">Gate Code</label><input type="text" id="scGate" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(st.gate || '')}">
      <p class="hint">Gate codes stay on this phone. They\u2019re hidden on the map until you tap, and they\u2019re left out of backups unless you choose.</p>
      <label for="scNotes">Notes</label><textarea id="scNotes">${esc(st.notes || '')}</textarea>
      ${isNew ? '' : `<p class="hint">${(st.visits || []).length ? 'Visits: ' + st.visits.slice(-8).reverse().map(day).join(', ') + (st.visits.length > 8 ? ' \u2026' : '') : 'No visits logged yet.'}</p>`}
      <div class="row">${isNew ? '<button value="cancel">Cancel</button>' : '<button value="del" class="bad">Delete</button><button value="here">Move Here</button>'}<button value="ok" class="go">Save</button></div>`, () => {
      const l = document.getElementById('scLoad'), o = document.getElementById('scLoadOther'); l.onchange = () => { o.hidden = l.value !== 'other'; };
      document.getElementById('scName').focus();
    });
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    if (r === 'del') { if (typeof confirmBox !== 'function' || await confirmBox(`Delete the card for ${st.name || 'this stop'}?`, 'Delete')) { s.list = s.list.filter(x => x !== st); save(); draw(); toast('Stop card deleted', 2000); } return null; }
    if (r !== 'ok' && r !== 'here') return null;
    Object.assign(st, { name: v('scName').slice(0, 80), btype: v('scType'), hours: v('scHours').slice(0, 200), lot: v('scLot'), park: v('scPark').slice(0, 300), loading: v('scLoad'), loadingOther: v('scLoadOther').slice(0, 200), checkin: v('scCheck').slice(0, 1000), gate: v('scGate').slice(0, 60), notes: v('scNotes').slice(0, 2000) });
    if (r === 'here') { const c = map.getCenter(); st.lat = +c.lat.toFixed(6); st.lng = +c.lng.toFixed(6); }
    if (isNew) s.list.push(st);
    save(); draw(); toast(isNew ? 'Stop card saved' : 'Stop card updated', 2000);
    return st;
  }
  function here() {
    return new Promise(res => {
      if (!navigator.geolocation) { res(null); return; }
      try { navigator.geolocation.getCurrentPosition(p => res(L.latLng(p.coords.latitude, p.coords.longitude)), () => res(null), { enableHighAccuracy: true, maximumAge: 30000, timeout: 8000 }); } catch { res(null); }
    });
  }
  async function newStop(where) {
    let ll = where === 'gps' ? await here() : map.getCenter();
    if (!ll) { toast('No GPS fix, so the card goes at the map center', 3000); ll = map.getCenter(); }
    const st = { id: Date.now(), lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), visits: [] };
    const done = await editStop(st, true);
    if (done) { if (!s.on) setOn(true); map.setView(ll, Math.max(map.getZoom(), 15)); }
  }
  function backup(withGate) {
    const data = { app: 'MapTHis316', kind: 'stop-cards', saved: new Date().toISOString(), gateCodes: !!withGate, stops: s.list.map(st => { const c = { ...st }; if (!withGate) delete c.gate; return c; }) };
    const name = `stop-cards-${new Date().toISOString().slice(0, 10)}.json`;
    // saved to the phone as a file, never shared, so gate codes don't leave the phone unless you move the file yourself
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); toast(`Backup saved as ${name}${withGate ? ', with gate codes' : ', without gate codes'}`, 3500); }
    catch { toast('Couldn\u2019t save the backup file', 3000); }
  }
  function restore() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text()); if (!d || d.kind !== 'stop-cards' || !Array.isArray(d.stops)) throw 0;
        let added = 0, updated = 0;
        d.stops.forEach(x => { if (typeof x.lat !== 'number' || typeof x.lng !== 'number') return; const have = s.list.find(y => y.id === x.id); if (have) { const gate = have.gate; Object.assign(have, x); if (!x.gate && gate) have.gate = gate; updated++; } else { s.list.push(x); added++; } });
        save(); draw(); toast(`Backup loaded: ${added} new, ${updated} updated`, 3000);
      } catch { toast('That file isn\u2019t a stop card backup', 3000); }
    };
    inp.click();
  }
  async function listBox() {
    if (typeof openDialog !== 'function') return;
    const sorted = [...s.list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const r = await openDialog(`<h2>Stop Cards</h2><p>Your private notes on shippers and receivers. They stay on this phone.</p>
      <label class="pgrow"><input type="checkbox" id="scOn" ${s.on ? 'checked' : ''}> <span>Show Stop Cards on the Map</span> <small>${s.list.length}</small></label>
      ${sorted.length ? `<div class="tl-list">${sorted.map(st => `<button type="button" value="s${s.list.indexOf(st)}"><b>${esc(st.name || 'Stop')}</b>${st.btype ? ' \u00b7 ' + esc(st.btype) : ''}${(st.visits || []).length ? ' \u00b7 ' + st.visits.length + ' visit' + (st.visits.length === 1 ? '' : 's') : ''}</button>`).join('')}</div>` : '<p class="hint">No stop cards yet.</p>'}
      <div class="row"><button value="gps" class="go">Add at My Spot</button><button value="centre">Add at Map Center</button></div>
      <label class="pgrow"><input type="checkbox" id="scGateBk"> <span>Include Gate Codes in the Backup File</span></label>
      <div class="row"><button value="backup">Save Backup File</button><button value="restore">Load Backup</button><button value="close">Done</button></div>`,
      () => { document.querySelectorAll('.tl-list button').forEach(b => b.onclick = () => { const d = document.getElementById('dlg'); d && d.close(b.value); }); });
    const onEl = document.getElementById('scOn'); if (onEl && onEl.checked !== s.on) setOn(onEl.checked);
    if (r && r[0] === 's' && s.list[+r.slice(1)]) { const st = s.list[+r.slice(1)]; map.setView([st.lat, st.lng], Math.max(map.getZoom(), 15)); await editStop(st); }
    else if (r === 'gps' || r === 'centre') await newStop(r);
    else if (r === 'backup') backup(!!(document.getElementById('scGateBk') || {}).checked);
    else if (r === 'restore') restore();
  }
  function setOn(on) { s.on = on; store.set(ON_KEY, on ? '1' : '0'); draw(); updBtn(); }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'ttStops';
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 10 12 4l9 6v10H3Z" fill="#6d4c41"/><path d="M7 20v-6h10v6M7 17h10" stroke="#fff" stroke-width="1.6" fill="none"/></svg><span>Stop Cards</span>';
  btn.addEventListener('click', listBox);
  function updBtn() {
    const panel = document.getElementById('trkTools');
    if (panel && !panel.contains(btn)) { const ms = panel.querySelector('#ttMiles'); ms ? ms.before(btn) : panel.appendChild(btn); }
    btn.hidden = curMapNow() !== 'trk';
    btn.querySelector('span').textContent = s.list.length ? `Stop Cards (${s.list.length})` : 'Stop Cards';
    btn.setAttribute('aria-pressed', s.on && s.list.length > 0);
  }
  let lastMap = null;
  // a map switch tells us right away (mapthis316:map); the slow check is only a safety net, skipped while the screen is off
  const mapCheck = () => { const m = curMapNow(); if (m !== lastMap) { lastMap = m; draw(); updBtn(); } };
  document.addEventListener('mapthis316:map', () => setTimeout(mapCheck, 0));
  setInterval(() => { if (!document.hidden) mapCheck(); }, 15000);

  const css = document.createElement('style');
  css.textContent = `
  .scpin { display:flex; align-items:center; justify-content:center; width:30px; height:30px; border-radius:8px; background:#6d4c41; border:2px solid #fff; box-shadow:0 1px 4px rgba(0,0,0,.5); }
  .scpin.rcv { background:#283593; }
  .scpop dl { margin:6px 0; } .scpop dl div { margin:3px 0; } .scpop dt { font-size:11.5px; font-weight:700; color:var(--muted, #5f6368); text-transform:uppercase; letter-spacing:.2px; }
  .scpop dd { margin:0; white-space:pre-line; } .scgate span { font:800 16px/1.3 ui-monospace, monospace; margin-left:8px; }
  body.hivis .scpin { border-color:#000; box-shadow:0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.6); }
  body.dark.hivis .scpin { border-color:#ffea00; box-shadow:0 0 8px rgba(255,234,0,.6); }
  `;
  document.head.appendChild(css);
  draw(); updBtn();
  app.stopCards = { s, editStop, newStop, backup, draw, setOn, listBox, popup };
})();
