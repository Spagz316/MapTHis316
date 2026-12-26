// MapTHis316 add-on: fuel economy (miles per gallon) from your fill-ups.
// A phone can't see how much fuel the engine burns, so this works the way a paper log does: at the pump you enter the
// gallons (and the price, if you like), and the map divides the miles it tracked since the last fill-up by them.
// - One switch in the layers menu (Trip planning, "Fuel economy (MPG)"), off until you turn it on. When it's on, one small MPG row
//   sits in the speedometer box, under the week, month and year miles: nothing new floats on the map.
// - Tap the MPG row to log a fill-up, see your last tank and your average, and the log.
// - The truck and the car each keep their own log and their own MPG: in Truck mode it's the truck's, otherwise the
//   car's. The same display shows on My Map and on the New England Trucking Map.
// - Miles come from the odometer (the speedometer's GPS), which only counts while the map is open (or, in the Android
//   app, while trip tracking runs). The miles box on the fill-up form can be corrected from the dash if they're short.
// - "Filled to the top" (on by default) gives a true tank-to-tank MPG. A part fill is carried into the next full one.
// - The fuel range ring uses your measured MPG for the truck or car.
// Everything stays on this phone (localStorage, keys myMapFuelLog and myMapFuelOn, so Back up / Restore includes it).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;   // Units in the three dots menu: MPG, gallons and miles, or L/100 km, litres and km (the log stays in gallons and miles)
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const K = { log: 'myMapFuelLog', on: 'myMapFuelOn' };
  const MI = 1609.344;
  const MAX_FILLS = 500;   // per vehicle; the oldest go past this
  // the truck's log on the New England Trucking Map or in Truck mode (Dec 20: the trucking map means the truck), the car's otherwise
  const profile = () => app.mode === 'truck' || app.curMap === 'trk' ? 'truck' : 'car';
  const NAME = { truck: 'truck', car: 'car' };

  // ---------- the log ----------
  // per vehicle: since = metres driven since the last fill-up; fills = [{t, gal, price, full, mi, st}], oldest first
  const blank = () => ({ since: 0, fills: [] });
  const db = (() => {
    try { const o = JSON.parse(store.get(K.log) || 'null'); if (o && typeof o === 'object') return { truck: { ...blank(), ...(o.truck || {}) }, car: { ...blank(), ...(o.car || {}) } }; } catch { }
    return { truck: blank(), car: blank() };
  })();
  let dirty = false, savedAt = 0;
  const save = () => { dirty = false; savedAt = Date.now(); store.set(K.log, JSON.stringify(db)); };

  // miles driven, as the odometer counts them, go to the vehicle you're in
  (app.mileHooks || (app.mileHooks = [])).push((d, truck) => {
    if (!(d > 0)) return;
    db[truck ? 'truck' : 'car'].since += d; dirty = true;
    if (Date.now() - savedAt > 20000) save();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) save(); });
  window.addEventListener('pagehide', () => { if (dirty) save(); });

  // tank to tank: each full fill-up after an earlier full one closes a tank. Part fills before it count toward it.
  function tanks(v) {
    const out = []; let started = false, mi = 0, gal = 0, cost = 0, priced = true, from = null;
    for (const f of db[v].fills) {
      if (!started) { if (f.full) { started = true; from = f.t; } continue; }   // the first full fill-up is the starting line
      mi += f.mi; gal += f.gal; if (f.price > 0) cost += f.price * f.gal; else priced = false;
      if (f.full) {
        if (gal > 0 && mi > 0) out.push({ from, to: f.t, mi, gal, mpg: mi / gal, cost: priced ? cost : null });
        mi = 0; gal = 0; cost = 0; priced = true; from = f.t;
      }
    }
    return out;
  }
  function stats(v) {
    const t = tanks(v), last = t[t.length - 1] || null;
    const mi = t.reduce((a, x) => a + x.mi, 0), gal = t.reduce((a, x) => a + x.gal, 0);
    const pt = t.filter(x => x.cost != null), pmi = pt.reduce((a, x) => a + x.mi, 0), pc = pt.reduce((a, x) => a + x.cost, 0);
    return { tanks: t.length, last: last ? last.mpg : null, avg: gal > 0 ? mi / gal : null, perMile: pmi > 0 ? pc / pmi : null, fills: db[v].fills.length };
  }
  const fmt = mpg => { const x = mpg == null ? null : U.econN(mpg); return x == null ? '--' : x >= 100 ? Math.round(x).toString() : x.toFixed(1); };   // mpg in, mpg or L/100 km out
  const EU = () => U.metric() ? 'L/100' : 'MPG';

  // ---------- the row in the speedometer box ----------
  const st = { on: store.get(K.on) === '1' };
  const row = document.createElement('button');
  row.type = 'button'; row.id = 'mpgRow'; row.title = 'Fuel economy: tap to log a fill-up';
  row.innerHTML = '<small>MPG</small><b>--</b><span class="mp-u">car</span>';
  function place() {
    const box = document.getElementById('spWrap');
    if (box && row.parentNode !== box) box.appendChild(row);
  }
  function paint() {
    place();
    const v = profile(), s = stats(v);
    row.hidden = !s.fills;   // Build I-1 (MJ, Dec 24): no switch any more; MPG shows once a fill-up is logged
    row.classList.toggle('truck', v === 'truck');
    row.querySelector('small').textContent = EU();
    row.querySelector('b').textContent = fmt(s.last);
    row.querySelector('.mp-u').textContent = NAME[v][0].toUpperCase() + NAME[v].slice(1);   // Title Case (MJ's rule)
    row.title = s.last == null ? `Fuel economy (${NAME[v]}): tap to log a fill-up. ${EU()} shows after two full fill-ups.` : `Fuel economy (${NAME[v]}): last tank ${fmt(s.last)} ${U.eu}, average ${fmt(s.avg)}. Tap to log a fill-up.`;
    btn.setAttribute('aria-pressed', String(st.on));
    const lbl = btn.lastChild, want = `Fuel economy (${U.metric() ? 'L/100 km' : 'MPG'})`;
    if (lbl && lbl.nodeType === 3 && lbl.textContent !== want) lbl.textContent = want;
  }
  row.addEventListener('click', e => { e.stopPropagation(); fillDialog(); });
  if (window.L && L.DomEvent) L.DomEvent.disableClickPropagation(row);

  // ---------- fill-up form ----------
  const num = (v, d) => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : d; };
  const day = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  async function fillDialog() {
    if (typeof app.openDialog !== 'function') return;
    const v = profile(), s = stats(v), L0 = db[v].fills, sinceMi = db[v].since / MI, sinceShown = U.distN(db[v].since), m = U.metric();
    const first = !L0.length;
    const recent = L0.slice(-5).reverse().map(f => `<li>${esc(day(f.t))}: ${U.vol(f.gal)}${f.price > 0 ? ` at $${U.perVol(f.price).toFixed(m ? 3 : 2)}${m ? '/L' : ''}` : ''}${f.full ? '' : ' (part fill)'}${first ? '' : `, ${U.fromMi(f.mi).toFixed(0)} ${U.du}`}${f.st ? ` in ${esc(f.st)}` : ''}</li>`).join('');
    const sum = s.last == null
      ? `<p class="hint">${first ? 'Fill the tank to the top and log it here. That\u2019s the starting line; your ${EU()} shows from the next full fill-up.' : `Your ${EU()} shows after your next full fill-up.`}</p>`
      : `<p><b>Last tank: ${fmt(s.last)} ${U.eu}</b><br>Average: ${fmt(s.avg)} ${U.eu} over ${s.tanks} tank${s.tanks === 1 ? '' : 's'}${s.perMile != null ? `<br>Fuel cost: about $${U.perDist(s.perMile).toFixed(2)} a ${m ? 'km' : 'mile'}` : ''}</p>`;
    const r = await app.openDialog(`<h2>Fill-Up (${NAME[v][0].toUpperCase() + NAME[v].slice(1)})</h2>${sum}
      <label for="fuGal">${m ? 'Liters' : 'Gallons'}</label><input type="number" id="fuGal" inputmode="decimal" min="0" step="any" placeholder="${m ? (v === 'truck' ? 'e.g. 450' : 'e.g. 45') : v === 'truck' ? 'e.g. 120' : 'e.g. 12'}">
      <label for="fuPrice">${m ? 'Price per liter' : 'Price per gallon'} (optional)</label><input type="number" id="fuPrice" inputmode="decimal" min="0" step="any" placeholder="${m ? 'e.g. 1.65' : 'e.g. 3.89'}">
      ${first ? '' : `<label for="fuMi">${m ? 'Kilometers' : 'Miles'} since the last fill-up</label><input type="number" id="fuMi" inputmode="decimal" min="0" step="any" value="${sinceShown.toFixed(1)}">
      <p class="hint">Tracked by the map. If it missed some driving, put in the ${U.duWord} from your trip meter.</p>`}
      <label class="pgrow"><input type="checkbox" id="fuFull" checked> <span>Filled to the Top</span></label>
      ${recent ? `<details><summary>Recent Fill-Ups</summary><ul class="fu-list">${recent}</ul><div class="row"><button type="button" id="fuCsv">Save as CSV</button><button value="undo" class="bad">Remove the Last One</button></div></details>` : ''}
      <p class="hint">The ${NAME[v]} keeps its own log${v === 'truck' ? ' (Truck mode)' : ' (Car mode)'}. Kept only on this phone.</p>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save Fill-Up</button></div>`,
      () => { const g = document.getElementById('fuGal'); g && g.focus(); const c = document.getElementById('fuCsv'); if (c) c.onclick = () => exportCsv(v); });
    if (r === 'undo') { undo(v); return; }
    if (r !== 'ok') return;
    const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
    const gal = U.toGal(num(val('fuGal'), 0));   // stored in gallons and miles whatever the Units
    if (!(gal > 0)) { toast(`Enter the ${U.vuWord} to log a fill-up`, 3000); return; }
    const full = !!(document.getElementById('fuFull') || {}).checked;
    const typedMi = num(val('fuMi'), NaN);
    add(v, { gal, price: U.toPerGal(num(val('fuPrice'), 0)), full, mi: first ? 0 : Math.max(0, isFinite(typedMi) ? U.toMi(typedMi) : sinceMi) });
    const s2 = stats(v);
    toast(s2.last != null && full ? `Last tank: ${fmt(s2.last)} ${U.eu}. Average ${fmt(s2.avg)} ${U.eu}.` : first ? `First fill-up logged. Your ${EU()} shows from the next full one.` : full ? 'Fill-up logged.' : 'Part fill logged. It counts toward the next full fill-up.', 4000);
  }
  function add(v, f) {
    const sl = app.stateLines && app.stateLines.gps;   // the state you're in, for IFTA fuel purchases
    const fill = { t: Date.now(), gal: +f.gal, price: f.price > 0 ? +f.price : 0, full: !!f.full, mi: +(f.mi || 0) };
    if (sl && typeof sl.cur === 'string') fill.st = sl.cur;
    db[v].fills.push(fill);
    while (db[v].fills.length > MAX_FILLS) db[v].fills.shift();
    db[v].since = 0; save(); paint();
    return fill;
  }
  function undo(v) {
    const f = db[v].fills.pop(); if (!f) return;
    db[v].since += f.mi * MI; save(); paint();
    toast('Last fill-up removed', 2500);
  }
  function csv(v) {
    const rows = [['Date', 'Vehicle', 'Gallons', 'Price per gallon', 'Filled to the top', 'Miles since last fill-up', 'State', 'MPG (this tank)']];
    const t = tanks(v), byTo = new Map(t.map(x => [x.to, x.mpg]));
    db[v].fills.forEach(f => rows.push([new Date(f.t).toISOString().slice(0, 16).replace('T', ' '), NAME[v], f.gal.toFixed(3), f.price > 0 ? f.price.toFixed(3) : '', f.full ? 'yes' : 'no', f.mi.toFixed(1), f.st || '', byTo.has(f.t) ? byTo.get(f.t).toFixed(2) : '']));
    return rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\n');
  }
  async function exportCsv(v) {
    const text = csv(v), name = `fuel-log-${v}-${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      const file = new File([text], name, { type: 'text/csv' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Fuel log' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- the switch (layers menu; menu-groups.js files it under Trip planning) ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'fuelEcoBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 20V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 14 5v15M3.5 20h12M7 7h5v4H7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 9h2l2 2v6.5a1.5 1.5 0 0 0 3 0V9l-2.5-2.5" fill="none" stroke="#00c853" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>Fuel Economy (MPG)';
  btn.title = 'An MPG row in the speedometer box, worked out from the fill-ups you log. Truck and car keep separate logs.';
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!st.on, true); });
  function setOn(on, tell) {
    st.on = on; store.set(K.on, on ? '1' : '0');
    // the row lives in the speedometer box, so that comes on with it
    if (on && app.driveAids && app.driveAids.speed && !app.driveAids.speed.on && app.driveAids.setSpeedo) app.driveAids.setSpeedo(true, false);
    paint();
    if (tell) toast(on ? `Fuel economy on: tap ${EU()} in the speedometer box to log a fill-up` : 'Fuel economy off. Your fill-up log is kept.', 3500);
  }
  // Build I-1 (MJ, Dec 24): Fuel Economy folds into the Fuel Range window (last tank, average, Log Fill-Up), so its own
  // switch is gone from the layers menu; the button stays off the page and the log is kept as before.

  // Car or Truck changed: show that vehicle's log
  document.addEventListener('mapthis316:mode', () => paint());
  document.addEventListener('mapthis316:map', () => paint());
  U.on(() => paint());

  const css = document.createElement('style');
  css.textContent = `
  #mpgRow { display:flex; flex-direction:column; justify-content:center; align-items:center; gap:1px; padding:4px 8px; margin:5px 0; border:0; border-left:1px solid var(--line, #dadce0);
    border-radius:0; background:transparent; color:inherit; font:inherit; cursor:pointer; min-width:44px; }
  #mpgRow[hidden] { display:none; }
  #mpgRow small { font:700 8.5px/1 system-ui, sans-serif; letter-spacing:.3px; color:var(--muted, #5f6368); }
  #mpgRow b { font:800 15px/1.1 system-ui, sans-serif; }
  #mpgRow .mp-u { font:600 9px/1 system-ui, sans-serif; color:var(--muted, #5f6368); }
  #mpgRow.truck .mp-u { color:#e65100; font-weight:800; }
  body.dark #mpgRow { border-left-color:#3c4043; }
  body.dark #mpgRow small, body.dark #mpgRow .mp-u { color:#9aa0a6; }
  body.dark #mpgRow.truck .mp-u { color:#ffab40; }
  body.hivis #mpgRow { background:#fff; border-left-color:#000; }
  body.hivis #mpgRow small, body.hivis #mpgRow .mp-u { color:#000; }
  body.dark.hivis #mpgRow { background:#262626; border-left-color:#00e5ff; }
  body.dark.hivis #mpgRow small, body.dark.hivis #mpgRow .mp-u { color:#b0bec5; }
  .fu-list { margin:4px 0 8px; padding-left:18px; font-size:14px; }
  .fu-list li { margin:2px 0; }`;
  document.head.appendChild(css);

  paint();
  app.fuelEco = { db, stats, tanks, add, undo, csv, setOn, paint, fillDialog, avg: v => stats(v || profile()).avg, get on() { return st.on; } };
})();
