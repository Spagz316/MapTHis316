// MapTHis316 add-on (Build I-1; MJ, Dec 23-24): settings for each transportation mode.
// A settings button sits beside each mode in the Transportation Mode list (bottom left). It opens that mode's own page:
//   Bike     - Bike Type, Ferries, Hills, Rough Roads (routes then come from Valhalla, which takes these; otherwise OSRM)
//   Car      - Avoid Dirt Roads, Avoid Ferries, Avoid Highways, Avoid Tolls (the same switches as in the directions panel)
//   Transit  - Most Changes, Step-Free Routes (sent to Transitous)
//   Truck    - the avoid switches, Weight (pounds or kilos; the same weight as Vehicle Size) and Vehicle Size
//   Walk     - Ferries and Hills
// Each slider has its own colour, and its name and value are written in that colour (truck weight orange, rough roads
// dusty brown). Everything is kept on this phone (myMapModeSet; the weight in myMapVehicle, as before).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map) return;
  const store = app.store, toast = app.toast || (() => { }), body = document.body, $ = id => document.getElementById(id);
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const KEY = 'myMapModeSet', WT_UNIT = 'myMapWtUnit', VEH = 'myMapVehicle';
  const NAME = { bike: 'Bike', car: 'Car', transit: 'Transit', truck: 'Truck', foot: 'Walk' };
  const DEF = { bike: { type: 'Hybrid', ferry: true, hills: 50, rough: 25 }, foot: { ferry: true, hills: 50 }, transit: { changes: 5, stepFree: false } };
  const COL = { hills: '#188038', rough: '#a0785a', weight: '#ea7a00', changes: '#0d9488' };
  const all = () => { try { return JSON.parse(store.get(KEY) || '{}') || {}; } catch { return {}; } };
  const get = m => ({ ...(DEF[m] || {}), ...(all()[m] || {}) });
  function put(m, v) { const a = all(); a[m] = v; store.set(KEY, JSON.stringify(a)); }
  const same = m => { const v = get(m), d = DEF[m] || {}; return Object.keys(d).every(k => v[k] === d[k]); };
  // what Valhalla takes for your bike or walk settings; null keeps the usual OSRM routes
  function valhalla(m) {
    if ((m !== 'bike' && m !== 'foot') || same(m)) return null;
    const v = get(m);
    if (m === 'bike') return { costing: 'bicycle', costing_options: { bicycle: { bicycle_type: v.type, use_hills: v.hills / 100, avoid_bad_surfaces: v.rough / 100, use_ferry: v.ferry ? 0.5 : 0 } } };
    return { costing: 'pedestrian', costing_options: { pedestrian: { use_hills: v.hills / 100, use_ferry: v.ferry ? 0.5 : 0 } } };
  }
  const transit = () => get('transit');

  // ---------- truck weight (the same number as Vehicle Size) ----------
  const T_LB = 2204.62;
  const veh = () => { try { return { h: 4.11, w: 2.59, l: 21.3, wt: 36.29, ax: 9.07, hz: false, metric: false, ...JSON.parse(store.get(VEH) || '{}') }; } catch { return { h: 4.11, w: 2.59, l: 21.3, wt: 36.29, ax: 9.07 }; } };
  const unit = () => store.get(WT_UNIT) || (window.MT_UNITS && MT_UNITS.metric && MT_UNITS.metric() ? 'kg' : 'lb');
  const WT = { lb: { min: 10000, max: 120000, step: 500, of: t => Math.round(t * T_LB / 500) * 500, to: v => v / T_LB, w: 'lb' }, kg: { min: 4500, max: 54500, step: 250, of: t => Math.round(t * 1000 / 250) * 250, to: v => v / 1000, w: 'kg' } };

  // ---------- the page ----------
  const page = document.createElement('div');
  page.id = 'msPage'; page.hidden = true; page.setAttribute('role', 'dialog');
  body.appendChild(page);
  if (window.L) { L.DomEvent.disableClickPropagation(page); L.DomEvent.disableScrollPropagation(page); }
  let cur = null;
  const ex = t => `<p class="ms-ex">${t}</p>`;
  const swRow = (id, label, on, note) => `<label class="ms-sw"><span>${label}</span><input type="checkbox" role="switch" data-k="${id}"${on ? ' checked' : ''}></label>${ex(note)}`;
  const slider = (k, label, v, min, max, step, txt, note) => `<div class="ms-sl" style="--c:${COL[k]}"><div class="ms-slh"><span>${label}</span><b data-v="${k}">${esc(txt)}</b></div>
    <input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${Math.min(max, Math.max(min, Number(v) || 0))}" aria-label="${label}">${ex(note)}</div>`;
  const hillsTxt = v => v <= 20 ? 'Avoid Hills' : v >= 80 ? 'Hills Are Fine' : 'Some Hills';
  const roughTxt = v => v <= 20 ? 'Rough Roads Are Fine' : v >= 80 ? 'Avoid Rough Roads' : 'Some Rough Roads';
  const avoidRows = () => [['avDirt', 'Avoid Dirt Roads', 'Leaves out unpaved roads where it can.'], ['avFerry', 'Avoid Ferries', 'Leaves out ferry crossings.'], ['avHwy', 'Avoid Highways', 'Stays off interstates and highways where it can.'], ['avTolls', 'Avoid Tolls', 'Leaves out toll roads where it can.']]
    .filter(([id]) => $(id)).map(([id, l, n]) => swRow(id, l, $(id).checked, n)).join('');
  function html(m) {
    const ic = app.screenBar && app.screenBar.modeIcon ? app.screenBar.modeIcon(m, 36) : '';
    let b = '';
    if (m === 'bike') {
      const v = get('bike');
      b = `<label class="ms-lab" for="msType">Bike Type</label><select id="msType" data-k="type">${['City', 'Hybrid', 'Mountain', 'Road'].map(t => `<option${t === v.type ? ' selected' : ''}>${t}</option>`).join('')}</select>${ex('Road bikes stay on smooth roads; Mountain bikes take trails and gravel.')}`
        + swRow('ferry', 'Ferries', v.ferry, 'Lets the route use ferry crossings.')
        + slider('hills', 'Hills', v.hills, 0, 100, 5, hillsTxt(v.hills), 'Slide left to stay on flatter ways.')
        + slider('rough', 'Rough Roads', v.rough, 0, 100, 5, roughTxt(v.rough), 'Slide right to keep off gravel, dirt and broken pavement.');
    } else if (m === 'foot') {
      const v = get('foot');
      b = swRow('ferry', 'Ferries', v.ferry, 'Lets the route use ferry crossings.') + slider('hills', 'Hills', v.hills, 0, 100, 5, hillsTxt(v.hills), 'Slide left to stay on flatter ways.');
    } else if (m === 'transit') {
      const v = get('transit');
      b = slider('changes', 'Most Changes', v.changes, 0, 5, 1, v.changes >= 5 ? 'Any' : v.changes === 0 ? 'None (Direct Only)' : String(v.changes), 'The most times you want to change buses or trains.')
        + swRow('stepFree', 'Step-Free Routes', v.stepFree, 'For a wheelchair or stroller: no stairs between stops, where the timetables know.');
    } else if (m === 'truck') {
      const u = unit(), w = WT[u], val = Math.min(w.max, Math.max(w.min, w.of(veh().wt)));
      b = avoidRows()
        + `<div class="ms-unit" role="radiogroup" aria-label="Weight Units"><button type="button" role="radio" data-u="kg" aria-checked="${u === 'kg'}">Kilos</button><button type="button" role="radio" data-u="lb" aria-checked="${u === 'lb'}">Pounds</button></div>`
        + slider('weight', 'Weight', val, w.min, w.max, w.step, `${val.toLocaleString()} ${w.w}`, 'Loaded weight. Truck routes keep off roads with a lower weight limit.')
        + `<button type="button" class="ms-btn" data-a="veh">Vehicle Size</button>${ex('Height, width, length, axle load and hazmat.')}`;
    } else {
      b = avoidRows() || ex('No settings for this mode yet.');
    }
    return `<div class="ms-h">${ic}<b>${NAME[m]} Settings</b><button type="button" class="ms-x" aria-label="Close ${NAME[m]} Settings">&times;</button></div><div class="ms-b">${b}</div>`;
  }
  function open(m) {
    if (!NAME[m]) return;
    cur = m; page.setAttribute('aria-label', `${NAME[m]} Settings`); page.innerHTML = html(m); page.hidden = false;
    const f = page.querySelector('.ms-x'); if (f) f.focus({ preventScroll: true });
  }
  function close() { page.hidden = true; cur = null; }
  let rt = null;
  const reroute = () => { clearTimeout(rt); rt = setTimeout(() => { const d = app.dir; if (d && d.from && d.to && !$('dirbar').hidden && app.mode === cur && app.findRoutes) app.findRoutes(); }, 500); };
  page.addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k || e.target.type !== 'range') return;
    const v = +e.target.value, out = page.querySelector(`[data-v="${k}"]`);
    if (k === 'weight') { const w = WT[unit()]; if (out) out.textContent = `${v.toLocaleString()} ${w.w}`; return; }
    if (out) out.textContent = k === 'hills' ? hillsTxt(v) : k === 'rough' ? roughTxt(v) : v >= 5 ? 'Any' : v === 0 ? 'None (Direct Only)' : String(v);
  });
  page.addEventListener('change', e => {
    const t = e.target, k = t.dataset.k; if (!k || !cur) return;
    if (/^av/.test(k)) { const box = $(k); if (box && box.checked !== t.checked) { box.checked = t.checked; box.dispatchEvent(new Event('change')); } return; }   // the directions panel's own switch, so routes follow
    if (k === 'weight') { const v = veh(); v.wt = WT[unit()].to(+t.value); store.set(VEH, JSON.stringify(v)); reroute(); return; }
    const v = get(cur); v[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; put(cur, v); reroute();
  });
  page.addEventListener('click', e => {
    if (e.target.closest('.ms-x')) { close(); return; }
    const u = e.target.closest('[data-u]'); if (u) { store.set(WT_UNIT, u.dataset.u); open('truck'); return; }
    if (e.target.closest('[data-a="veh"]')) { close(); const vb = $('vehBtn'); if (vb) vb.click(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !page.hidden) close(); });
  document.addEventListener('pointerdown', e => { if (!page.hidden && !page.contains(e.target) && !e.target.closest('dialog, #mtModeList')) close(); }, true);

  const css = document.createElement('style');
  css.textContent = `
  #msPage { position:absolute; z-index:1215; left:12px; bottom:calc(70px + var(--mt-sab, env(safe-area-inset-bottom, 0px))); width:min(340px, calc(100% - 24px)); max-height:calc(var(--vbot, 100vh) - 150px);
    display:flex; flex-direction:column; background:var(--bg, #fff); color:var(--ink, #202124); border-radius:20px; box-shadow:0 4px 14px rgba(0,0,0,.35); outline:2px solid #1a73e8; outline-offset:-2px; overflow:hidden; }
  #msPage[hidden] { display:none; }
  #msPage .ms-h { display:flex; align-items:center; gap:10px; padding:6px 6px 6px 12px; border-bottom:1px solid var(--line, #dadce0); }
  #msPage .ms-h b { flex:1; font:600 17px/1.2 'MTFun', system-ui, sans-serif; } #msPage .ms-h svg { flex:none; }
  #msPage .ms-x { width:44px; height:44px; border:0; background:none; color:inherit; font-size:24px; }
  #msPage .ms-b { overflow-y:auto; overscroll-behavior:contain; padding:10px 14px 12px; }
  #msPage .ms-ex { margin:2px 0 14px; color:var(--muted, #5f6368); font-size:12.5px; line-height:1.4; }
  #msPage .ms-lab { display:block; font-weight:600; margin:0 0 4px; }
  #msPage select { width:100%; min-height:44px; border-radius:12px; border:1px solid var(--line, #dadce0); background:var(--bg, #fff); color:inherit; font:inherit; padding:0 10px; outline:2px solid #1a73e8; outline-offset:-2px; }
  #msPage .ms-sw { display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:40px; font-weight:600; }
  #msPage .ms-sw input { width:22px; height:22px; accent-color:#1a73e8; }
  #msPage .ms-sl .ms-slh { display:flex; justify-content:space-between; gap:8px; font-weight:700; color:var(--c); }
  #msPage .ms-sl input[type=range] { width:100%; accent-color:var(--c); margin:6px 0 0; }
  #msPage .ms-unit { display:flex; gap:6px; margin:0 0 10px; }
  #msPage .ms-unit button { flex:1; min-height:38px; border-radius:19px; border:2px solid var(--line, #dadce0); background:var(--bg, #fff); color:inherit; font-weight:600; }
  #msPage .ms-unit button[aria-checked="true"] { border-color:#ea7a00; color:#ea7a00; }
  #msPage .ms-btn { width:100%; min-height:44px; border:0; border-radius:22px; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--chip, rgba(127,127,127,.12)); color:inherit; font:600 15px/1 system-ui, sans-serif; }
  body.dark #msPage { background:#202124; color:#e8eaed; outline-color:#8ab4f8; }
  body.dark #msPage select { background:#202124; outline-color:#8ab4f8; } body.dark #msPage .ms-unit button { background:#202124; }
  body.dark #msPage .ms-sl[style*="#a0785a"] { --c:#c9a27e !important; } body.dark #msPage .ms-sl[style*="#188038"] { --c:#81c995 !important; } body.dark #msPage .ms-sl[style*="#0d9488"] { --c:#2dd4bf !important; } body.dark #msPage .ms-sl[style*="#ea7a00"] { --c:#ffa64d !important; }
  body.directions #msPage, body.navigating #msPage { display:none !important; }`;
  document.head.appendChild(css);
  window.MT_MODESET = { open, close, get, valhalla, transit };
})();
