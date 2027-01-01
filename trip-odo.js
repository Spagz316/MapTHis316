// MapTHis316 add-on (Build 138, MJ's Build 8: trips and tracks): Trip Odometer and Trip Stats.
// - Trip Odometer (Layers > My Travels): pick how you travel (Car, Horse, Mountain Bike, Off-Road Vehicle, On Foot,
//   A to Z), then Start, Pause or Reset. It shows the distance (miles or km, per Units in the three dots menu), moving
//   time, average speed (while moving) and top speed. It carries on after the page reloads.
// - Trip Stats (Layers > My Travels): a small card for the trip going now (or the last one) and the last 10 trips. Reset
//   puts the trip in that list. Clear History (red) asks first.
// Distance goes through the same drift rule as the weekly miles and the Trip Log (app.makeDriftGate, drive-aids.js), so a
// parked phone adds nothing; On Foot, Horse, Mountain Bike and Off-Road Vehicle count from a slower "you're moving" speed.
// GPS: it uses the fixes the map already gets for your location dot (follow-me.js); it starts no GPS of its own and no
// timer runs while nothing new comes in. It keeps no places, only numbers (myMapTripOdo, on this phone only).
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const store = app.store || { get: k => { try { return mltLS.getItem(k); } catch { return null; } }, set: (k, v) => { try { mltLS.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const U = window.MT_UNITS;
  const KEY = 'myMapTripOdo', HIST_MAX = 10, SAVE_EVERY = 10000;
  // A to Z; minV is the speed (metres a second) that counts as moving; Car keeps the odometer's own
  const TYPES = [
    { id: 'car', name: 'Car' },
    { id: 'horse', name: 'Horse', minV: 0.9 },
    { id: 'mtb', name: 'Mountain Bike', minV: 1.2 },
    { id: 'orv', name: 'Off-Road Vehicle', minV: 1.5 },
    { id: 'foot', name: 'On Foot', minV: 0.7 }];
  const typeOf = id => TYPES.find(t => t.id === id) || TYPES[0];
  const fresh = () => ({ state: 'idle', dist: 0, movMs: 0, max: 0, start: null, end: null });
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : d);
  const o = (() => {
    const base = { v: 1, type: 'car', seen: 0, hist: [], ...fresh() };
    try {
      const s = JSON.parse(store.get(KEY) || 'null');
      if (s && typeof s === 'object') {
        const t = { ...base, type: typeOf(s.type).id, state: ['run', 'pause', 'idle'].includes(s.state) ? s.state : 'idle', dist: num(s.dist), movMs: num(s.movMs), max: num(s.max),
          start: num(s.start, null), end: num(s.end, null), seen: num(s.seen) };
        t.hist = (Array.isArray(s.hist) ? s.hist : []).filter(h => h && typeof h === 'object').slice(0, HIST_MAX)
          .map(h => ({ type: typeOf(h.type).id, dist: num(h.dist), movMs: num(h.movMs), max: num(h.max), start: num(h.start, null), end: num(h.end, null) }));
        return t;
      }
    } catch { }
    return base;
  })();
  let dirty = false, saveT = null, gate = null, prev = null, prevV = null;
  function save() { clearTimeout(saveT); saveT = null; dirty = false; store.set(KEY, JSON.stringify(o)); }
  function saveSoon() { dirty = true; if (!saveT) saveT = setTimeout(save, SAVE_EVERY); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) save(); });
  window.addEventListener('pagehide', () => { if (dirty) save(); });

  // ---------- counting, from the map's own GPS fixes ----------
  const minV = () => typeOf(o.type).minV || 3.0;
  function onFix(p) {
    if (o.state !== 'run') return;
    const c = p && p.coords; if (!c || !isFinite(c.latitude) || !isFinite(c.longitude)) return;
    const at = p.timestamp || Date.now();
    if (at <= o.seen) return;   // a fix replayed after a reload: already counted up to here
    o.seen = at;
    const ll = L.latLng(c.latitude, c.longitude), acc = c.accuracy, good = acc == null || acc <= 20;
    if (!gate && app.makeDriftGate) gate = app.makeDriftGate({ minV: () => typeOf(o.type).minV });
    let v = c.speed != null && c.speed >= 0 ? c.speed : null;
    if (v == null && prev && good) { const dt = (at - prev.at) / 1000; if (dt > 0) v = prev.ll.distanceTo(ll) / dt; }
    // moving time: the time between two fixes close together while you're going at least walking (or driving) pace
    if (prev && at - prev.at <= 30000 && v != null && v >= minV()) o.movMs += at - prev.at;
    // top speed: the lower of two readings in a row, so one wild reading isn't kept
    if (good && v != null && v <= 75) { if (prevV != null) o.max = Math.max(o.max, Math.min(v, prevV)); prevV = v; }
    if (good) prev = { ll, at };
    const m = gate ? gate.feed(ll, acc, at, c.speed) : 0;
    if (m > 0) o.dist += m;
    saveSoon(); paint();
  }
  document.addEventListener('mapthis316:fix', e => onFix(e.detail));
  const restartCount = () => { gate = null; prev = null; prevV = null; };   // after a pause, nothing between counts

  // review: a trip left running before a reload needs the location dot back on
  setTimeout(() => { if (o.state === 'run' && app.followMe && !app.followMe.on) { try { app.followMe.start(false); } catch { } } }, 1500);
  function start() {
    if (o.state === 'run') return;
    if (o.state === 'idle') { Object.assign(o, fresh()); o.start = Date.now(); }
    o.state = 'run'; o.end = null; restartCount(); save(); paint();
    // the odometer needs your location: turn the location dot on if it's off (it asks for permission the first time)
    if (app.followMe && !app.followMe.on) { try { app.followMe.start(true); } catch { } }
  }
  function pause() { if (o.state !== 'run') return; o.state = 'pause'; o.end = Date.now(); restartCount(); save(); paint(); }
  function reset() {   // the trip goes into Trip Stats' history, then everything goes back to zero
    if (o.dist > 0 || o.movMs > 0) {
      o.hist.unshift({ type: o.type, dist: o.dist, movMs: o.movMs, max: o.max, start: o.start, end: o.end || Date.now() });
      o.hist = o.hist.slice(0, HIST_MAX);
    }
    Object.assign(o, fresh()); restartCount(); save(); paint();
  }
  function setType(id) { o.type = typeOf(id).id; save(); paint(); }
  function clearHist() { o.hist = []; save(); paint(); }

  // ---------- words ----------
  const dTxt = m => U ? `${U.distN(m).toFixed(2)} ${U.du}` : `${(m / 1609.344).toFixed(2)} mi`;
  const sTxt = ms => U ? `${U.speedMs(ms)} ${U.su}` : `${Math.round(ms * 2.236936)} mph`;
  const tTxt = ms => { const s = Math.round(ms / 1000), h = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return h ? `${h} h ${mm} min` : `${mm} min ${String(ss).padStart(2, '0')} s`; };
  const avg = t => t.movMs > 0 ? t.dist / (t.movMs / 1000) : 0;
  const day = ts => ts ? new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const stateWord = () => o.state === 'run' ? 'Running' : o.state === 'pause' ? 'Paused' : 'Ready';
  const fill = (root, sel, t) => { const el = root.querySelector(sel); if (el && el.textContent !== t) el.textContent = t; };
  function fillCard(root, t, title) {   // a stats card: Distance, Moving Time, Average Speed, Max Speed, Travel Type
    fill(root, '.tc-title', title);
    fill(root, '[data-k="dist"]', dTxt(t.dist)); fill(root, '[data-k="time"]', tTxt(t.movMs));
    fill(root, '[data-k="avg"]', sTxt(avg(t))); fill(root, '[data-k="max"]', sTxt(t.max)); fill(root, '[data-k="type"]', typeOf(t.type).name);
  }
  const CARD = `<div class="trip-card"><b class="tc-title"></b><dl>
    <div><dt>Distance</dt><dd data-k="dist"></dd></div><div><dt>Moving Time</dt><dd data-k="time"></dd></div>
    <div><dt>Average Speed</dt><dd data-k="avg"></dd></div><div><dt>Max Speed</dt><dd data-k="max"></dd></div>
    <div><dt>Travel Type</dt><dd data-k="type"></dd></div></dl></div>`;

  // ---------- the menu rows (Layers > My Travels) ----------
  const ODO_ICO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M4 16a8 8 0 1 1 16 0" stroke="#1a73e8" stroke-width="2.2" stroke-linecap="round"/><path d="M12 16l4-5" stroke="#d93025" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16" r="1.8" fill="currentColor"/></svg>';
  const STATS_ICO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M5 20V12M10 20V6M15 20v-9M20 20V9" stroke="#188038" stroke-width="2.6" stroke-linecap="round"/><path d="M3 20h18" stroke="currentColor" stroke-width="1.6"/></svg>';
  function row(id, ico, label, onClick) {
    const b = document.createElement('button'); b.type = 'button'; b.id = id;
    b.innerHTML = `<span class="aa" aria-hidden="true">${ico}</span><span class="to-l"></span><small class="mh"></small>`;
    b.querySelector('.to-l').textContent = label;
    b.addEventListener('click', e => {
      e.stopPropagation();
      const lm = document.querySelector('.layers .lmenu'); if (lm) lm.hidden = true;
      const lb = document.querySelector('.layers > button'); if (lb) lb.setAttribute('aria-expanded', 'false');
      onClick();
    });
    return b;
  }
  const odoBtn = row('tripOdoBtn', ODO_ICO, 'Trip Odometer', () => openOdo());
  const statsBtn = row('tripStatsBtn', STATS_ICO, 'Trip Stats', () => openStats());
  fill(statsBtn, '.mh', 'Your trip now (or the last one) and your last 10 trips from the Trip Odometer.');
  { const lm = document.querySelector('.layers .lmenu'); if (lm) { lm.appendChild(odoBtn); lm.appendChild(statsBtn); } }

  // ---------- Trip Odometer window ----------
  const dlgForm = () => document.getElementById('dlgForm');
  function paint() {
    const t = o.state === 'idle' ? 'Distance, moving time and speed for one trip, by car, horse, bike, off-road or on foot.'
      : `${stateWord()}: ${dTxt(o.dist)}, ${typeOf(o.type).name}.`;
    fill(odoBtn, '.mh', t);
    const f = dlgForm(), live = f && f.querySelector('#toLive');
    if (live) {
      fillCard(live, o, `${stateWord()}${o.start ? ` \u00b7 Started ${day(o.start)}` : ''}`);
      const go = f.querySelector('#toGo'); if (go) { const w = o.state === 'run' ? 'Pause' : o.state === 'pause' ? 'Resume' : 'Start'; if (go.textContent !== w) go.textContent = w; go.classList.toggle('go', o.state !== 'run'); }
      const rs = f.querySelector('#toReset'); if (rs) rs.disabled = o.state === 'idle' && !(o.dist > 0);
      const sel = f.querySelector('#toType'); if (sel && sel.value !== o.type) sel.value = o.type;
    }
  }
  async function openOdo() {
    if (typeof app.openDialog !== 'function') return;
    const opts = TYPES.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
    await app.openDialog(`<h2>Trip Odometer</h2>
      <label for="toType">Travel Type</label><select id="toType" class="full">${opts}</select>
      <small class="mh to-ex">How you\u2019re getting there. On foot, horse and bike count slower moves than a car does.</small>
      <div id="toLive">${CARD}</div>
      <p class="hint">Counts while the map is open, using your location dot. It stays on this phone.</p>
      <div class="row"><button type="button" id="toReset" class="bad">Reset</button><button type="button" id="toGo" class="go">Start</button><button value="close">Close</button></div>`, () => {
      const f = dlgForm();
      f.querySelector('#toType').addEventListener('change', e => setType(e.target.value));
      f.querySelector('#toGo').addEventListener('click', () => { if (o.state === 'run') { pause(); toast('Trip Odometer paused', 1800); } else { start(); toast('Trip Odometer running', 1800); } });
      f.querySelector('#toReset').addEventListener('click', () => { const had = o.dist > 0 || o.movMs > 0; reset(); toast(had ? 'Trip saved to Trip Stats and reset' : 'Trip Odometer reset', 2200); });
      paint();
    });
  }

  // ---------- Trip Stats window ----------
  async function openStats() {
    if (typeof app.openDialog !== 'function') return;
    const cur = o.state !== 'idle' || o.dist > 0 ? o : o.hist[0] || null;
    const title = cur === o ? `Current Trip (${stateWord()})` : 'Last Trip';
    const n = o.hist.length;
    const r = await app.openDialog(`<h2>Trip Stats</h2>
      ${cur ? `<div id="tsCard">${CARD}</div>` : '<p class="to-none">No trips yet. Start one with Trip Odometer.</p>'}
      <h3 class="to-h3">Recent Trips</h3>
      ${n ? `<ul class="to-hist">${o.hist.map(() => '<li><b></b><small></small></li>').join('')}</ul>` : '<p class="to-none">No saved trips yet. Reset on the Trip Odometer saves a trip here.</p>'}
      <div class="row">${n ? '<button value="clear" class="bad">Clear History</button>' : ''}<button value="close" class="go">Done</button></div>
      ${n ? '<p class="wipe-note">Clear History erases every saved trip in this list. It can\u2019t be undone.</p>' : ''}`, () => {
      const f = dlgForm();
      const card = f.querySelector('#tsCard'); if (card && cur) fillCard(card, cur, title);
      f.querySelectorAll('.to-hist li').forEach((li, i) => {
        const h = o.hist[i];
        li.querySelector('b').textContent = `${day(h.start)} \u00b7 ${typeOf(h.type).name}`;
        li.querySelector('small').textContent = `${dTxt(h.dist)} \u00b7 ${tTxt(h.movMs)} \u00b7 Avg ${sTxt(avg(h))} \u00b7 Max ${sTxt(h.max)}`;
      });
    });
    if (r !== 'clear') return;
    if (typeof app.confirmBox === 'function' && !(await app.confirmBox('Clear all saved trips from Trip Stats? This can\u2019t be undone.', 'Clear History'))) return;
    clearHist(); toast('Trip history cleared', 2200);
  }

  const css = document.createElement('style');
  css.textContent = `
  .trip-card { margin:10px 0; padding:10px 12px; border-radius:12px; outline:2px solid #1a73e8; outline-offset:-2px; background:var(--bg, #fff); }
  .trip-card .tc-title { display:block; font-size:13px; margin-bottom:6px; color:var(--muted, #5f6368); }
  .trip-card dl { display:grid; grid-template-columns:1fr 1fr; gap:8px 12px; margin:0; }
  .trip-card dl div { min-width:0; } .trip-card dt { font-size:12px; color:var(--muted, #5f6368); } .trip-card dd { margin:0; font-size:20px; font-weight:700; overflow-wrap:anywhere; }
  /* the row's name keeps room for its longest word (the page's * { min-width:0 } let it shrink under its explanation) */
  .layers .lmenu button > .to-l { min-width:auto; overflow-wrap:normal; }
  .to-ex { display:block; margin:2px 0 8px; font-size:12px; color:var(--muted, #5f6368); }
  .to-h3 { margin:12px 0 4px; font-size:15px; }
  .to-hist { list-style:none; margin:0; padding:0; max-height:40vh; overflow:auto; }
  .to-hist li { padding:7px 0; border-bottom:1px solid var(--line, #eee); } .to-hist li b { display:block; font-size:14px; } .to-hist li small { color:var(--muted, #5f6368); font-size:13px; }
  .to-none { color:var(--muted, #5f6368); }`;
  document.head.appendChild(css);
  document.addEventListener('mapthis316:units', paint);
  paint();
  app.tripOdo = { o, TYPES, start, pause, reset, setType, clearHist, openOdo, openStats, save };
})();
