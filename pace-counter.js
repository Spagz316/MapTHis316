// MapTHis316 add-on (Build 142, Land Nav tools): Pace Counter. On the Land Nav & Trails Map (Layers > Land Nav & Trails >
// Land Nav Tools > Pace Counter). The switch shows or hides its small card; the count itself keeps going until Pause.
// - Start counts your paces from the distance your location dot moves; Pause stops; Reset (red) asks first, then zeroes it.
// - A pace is two steps (every time the same foot lands). Settings: Pace Length in your Units (feet or metres, 5 ft or
//   1.5 m to start) or Paces per 100 m (like 62, from walking a known 100 m); set either and the other follows.
// - Ranger Beads: like the bead cord on a pack strap, the bottom row pulls one bead every 100 m (9 beads, then they go
//   back up) and the top row one big bead every kilometre. Tap the beads to pull one by hand (adds 100 m), for when you
//   count paces yourself under trees where GPS is poor; Undo Bead takes the last hand-pulled bead back.
// - GPS: it uses the fixes the map already gets for your location dot (follow-me.js), like the Trip Odometer, and starts no
//   GPS of its own. Small wobbles while standing still don't count, poor fixes (worse than 30 m) are skipped, and a jump
//   bigger than the fix's reported accuracy plus what you could cover on foot in that time is ignored.
// - It keeps going after the page reloads (myMapPaceCount: numbers only, never a place).
// Battery: no timers while nothing new comes in; saves at most every 10 seconds, and when the page is hidden.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const toast = app.toast || (() => { });
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const U = window.MT_UNITS;
  const KEY = 'myMapPaceCount', SAVE_EVERY = 10000, FT = 0.3048;
  const MAX_ACC = 30, MAX_V = 3;   // metres; metres a second (a quick jog), for the jump check
  const okNum = v => typeof v === 'number' && isFinite(v);
  const metric = () => !!(U && U.metric && U.metric());
  const defPace = () => metric() ? 1.5 : 5 * FT;
  const onAt = () => (app.curMap || 'main') === 'at';

  const o = (() => {
    const base = { v: 1, state: 'idle', dist: 0, hand: 0, seen: 0, show: false, paceM: defPace() };
    try {
      const s = JSON.parse(store.get(KEY) || 'null');
      if (s && typeof s === 'object') return {
        ...base, state: ['run', 'pause', 'idle'].includes(s.state) ? s.state : 'idle', dist: okNum(s.dist) && s.dist >= 0 ? s.dist : 0,
        hand: Number.isInteger(s.hand) && s.hand >= 0 ? s.hand : 0, seen: okNum(s.seen) ? s.seen : 0, show: s.show === true,
        paceM: okNum(s.paceM) && s.paceM >= 0.3 && s.paceM <= 3 ? s.paceM : base.paceM };
    } catch { }
    return base;
  })();
  let dirty = false, saveT = null, last = null, anchor = null, cand = null;
  function save() { clearTimeout(saveT); saveT = null; dirty = false; store.set(KEY, JSON.stringify(o)); }
  function saveSoon() { dirty = true; if (!saveT) saveT = setTimeout(save, SAVE_EVERY); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) save(); });
  window.addEventListener('pagehide', () => { if (dirty) save(); });

  // ---------- counting, from the map's own GPS fixes ----------
  const total = () => o.dist + o.hand * 100;
  const paces = () => Math.floor(total() / o.paceM + 1e-9);
  const per100 = () => 100 / o.paceM;
  function onFix(e) {
    if (o.state !== 'run') return;
    const p = e.detail, c = p && p.coords;
    if (!c || !okNum(c.latitude) || !okNum(c.longitude)) return;
    const at = okNum(p.timestamp) ? p.timestamp : Date.now();
    if (at <= o.seen) return;   // a fix replayed after a reload: already counted up to here
    o.seen = at;
    const acc = okNum(c.accuracy) ? c.accuracy : 10;
    if (acc > MAX_ACC) return;
    const ll = L.latLng(c.latitude, c.longitude);
    if (!last) { last = { ll, at }; anchor = ll; return; }
    const dt = Math.max(0.5, (at - last.at) / 1000), d = last.ll.distanceTo(ll);
    if (d > acc + MAX_V * dt) {
      // a jump: ignored. If the next fix agrees with it, GPS really moved (out from under cover): start again from there.
      if (cand && cand.ll.distanceTo(ll) <= acc + MAX_V * Math.max(0.5, (at - cand.at) / 1000)) { last = { ll, at }; anchor = ll; cand = null; }
      else cand = { ll, at };
      return;
    }
    cand = null; last = { ll, at };
    // standing still: the dot wobbles a few metres; only a move past the wobble counts
    const da = anchor.distanceTo(ll), th = Math.max(3, Math.min(10, acc * 0.5));
    if (da >= th) { o.dist += da; anchor = ll; saveSoon(); paint(); }
  }
  document.addEventListener('mapthis316:fix', onFix);
  const restartCount = () => { last = null; anchor = null; cand = null; };

  // a count left running before a reload needs the location dot back on (as the Trip Odometer does)
  setTimeout(() => { if (o.state === 'run' && app.followMe && !app.followMe.on) { try { app.followMe.start(false); } catch { } } }, 1500);
  function start() {
    if (o.state === 'run') return;
    o.state = 'run'; restartCount(); save(); paint();
    if (app.followMe && !app.followMe.on) { try { app.followMe.start(true); } catch { } }   // asks for location the first time
  }
  function pause() { if (o.state !== 'run') return; o.state = 'pause'; restartCount(); save(); paint(); }
  function reset() { o.state = 'idle'; o.dist = 0; o.hand = 0; restartCount(); save(); paint(); }
  async function askReset() {
    if (total() <= 0 && o.state === 'idle') return true;
    if (typeof app.confirmBox === 'function' && !(await app.confirmBox(`Reset the Pace Counter? ${paces().toLocaleString()} paces and the beads go back to zero. This can\u2019t be undone.`, 'Reset'))) return false;
    reset(); toast('Pace Counter reset', 2000); return true;
  }
  function addBead(n = 1) { o.hand = Math.max(0, o.hand + n); save(); paint(); }
  function setPaceM(m) { if (okNum(m) && m >= 0.3 && m <= 3) { o.paceM = m; save(); paint(); return true; } return false; }

  // ---------- words ----------
  const lenTxt = m => metric() ? `${m.toFixed(2)} m` : `${(m / FT).toFixed(1)} ft`;
  const distTxt = m => U && U.dist ? U.dist(m) : `${Math.round(m)} m`;
  const stateWord = () => o.state === 'run' ? 'Counting' : o.state === 'pause' ? 'Paused' : 'Ready';

  // ---------- the card ----------
  const ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 3.5c1.6 0 2.4 1.7 2.2 3.6-.2 1.8-1 3.2-2.4 3.2S5.7 8.9 5.8 7c.1-1.9.8-3.5 2.4-3.5ZM6.4 11.4h3.4l-.2 1.7c-.1.8-.8 1.3-1.6 1.2-.9-.1-1.5-.8-1.5-1.6Z" fill="#2e7d32"/><path d="M15.8 9.5c1.6 0 2.3 1.6 2.2 3.5-.1 1.8-1 3.2-2.4 3.2s-2.2-1.4-2.1-3.3c.1-1.9.7-3.4 2.3-3.4ZM14 17.4h3.4l-.2 1.7c-.1.8-.8 1.3-1.6 1.2-.9-.1-1.5-.8-1.5-1.6Z" fill="#1a73e8"/></svg>';
  const bead = (big, i) => `<i class="pc-b${big ? ' big' : ''}" data-i="${i}"></i>`;
  const card = document.createElement('section');
  card.className = 'ln-card'; card.id = 'paceCard'; card.hidden = true; card.setAttribute('aria-label', 'Pace Counter');
  const head = app.lnCardHead ? app.lnCardHead(ICO, 'Pace Counter', 'Hide Pace Counter (Keeps Counting)') : '<div class="ln-hd"><b class="ln-t">Pace Counter</b><span class="ln-mini"></span></div>';
  card.innerHTML = head + `<div class="ln-bd">
    <dl><div><dt>Paces</dt><dd data-k="paces">0</dd></div><div><dt>Distance</dt><dd data-k="dist">0</dd></div></dl>
    <small class="ln-note pc-state"></small>
    <div class="pc-beads" role="button" tabindex="0" aria-label="Ranger Beads. Tap to pull a bead by hand (100 m).">
      <div class="pc-row pc-km" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => bead(true, i)).join('')}<b class="pc-more"></b></div>
      <div class="pc-row pc-100" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => bead(false, i)).join('')}</div>
      <small class="pc-bl"><span>Ranger Beads: 100 m, Big 1 km</span><span class="pc-hand"></span></small>
    </div>
    <button type="button" class="pc-undo" data-a="undo" hidden>Undo Bead</button>
    <div class="ln-btns"><button type="button" class="go" data-a="go">Start</button><button type="button" data-a="set">Settings</button><button type="button" class="bad" data-a="reset">Reset</button></div>
    <small class="ln-note pc-warn">Reset erases the count and beads; it asks first.</small></div>`;
  ((app.lnDock && app.lnDock()) || document.body).appendChild(card);
  const q = s => card.querySelector(s);
  const fill = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  function paint() {
    const n = paces(), m = total();
    fill(q('[data-k="paces"]'), n.toLocaleString());
    fill(q('[data-k="dist"]'), distTxt(m));
    fill(q('.pc-state'), `${stateWord()} \u00b7 1 pace = ${lenTxt(o.paceM)} \u00b7 ${Math.round(per100() * 10) / 10} per 100 m`);
    fill(q('.ln-mini'), `${n.toLocaleString()} \u00b7 ${distTxt(m)}`);
    const small = Math.floor(m / 100 + 1e-9) % 10, km = Math.floor(m / 1000 + 1e-9);
    card.querySelectorAll('.pc-100 .pc-b').forEach((b, i) => { const v = i < small; if (b.classList.contains('on') !== v) b.classList.toggle('on', v); });
    card.querySelectorAll('.pc-km .pc-b').forEach((b, i) => { const v = i < Math.min(9, km); if (b.classList.contains('on') !== v) b.classList.toggle('on', v); });
    fill(q('.pc-more'), km > 9 ? `${km} km` : '');
    fill(q('.pc-hand'), o.hand ? ` \u00b7 ${o.hand} by Hand` : '');
    const go = q('[data-a="go"]'), w = o.state === 'run' ? 'Pause' : o.state === 'pause' ? 'Resume' : 'Start';
    fill(go, w); go.classList.toggle('go', o.state !== 'run');
    q('[data-a="reset"]').disabled = o.state === 'idle' && m <= 0;
    const un = q('.pc-undo'); if (un.hidden !== !o.hand) un.hidden = !o.hand;
    const vis = o.show && onAt(); if (card.hidden !== !vis) card.hidden = !vis;
    btn.setAttribute('aria-pressed', String(o.show));
  }
  async function openSettings() {
    if (typeof app.openDialog !== 'function') return;
    let lastEd = null;
    const lu = metric() ? 'm' : 'ft', lenVal = metric() ? o.paceM.toFixed(2) : (o.paceM / FT).toFixed(1);
    const r = await app.openDialog(`<h2>Pace Counter Settings</h2>
      <label for="pcLen">Pace Length (${lu})</label><input type="number" id="pcLen" class="full" inputmode="decimal" min="${metric() ? '0.3' : '1'}" max="${metric() ? '3' : '10'}" step="any" value="${lenVal}">
      <small class="mh pc-ex">How far you go in one pace (two steps). About ${metric() ? '1.5 m' : '5 ft'} for most people.</small>
      <label for="pcPer">Paces per 100 m</label><input type="number" id="pcPer" class="full" inputmode="decimal" min="34" max="333" step="any" value="${Math.round(per100() * 10) / 10}">
      <small class="mh pc-ex">Walk a known 100 m and count your paces. Change either box and the other follows.</small>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`, () => {
      const f = document.getElementById('dlgForm'), len = f.querySelector('#pcLen'), per = f.querySelector('#pcPer');
      const toM = x => metric() ? x : x * FT;
      len.addEventListener('input', () => { lastEd = 'len'; const x = parseFloat(len.value); if (x > 0) per.value = Math.round(100 / toM(x) * 10) / 10; });
      per.addEventListener('input', () => { lastEd = 'per'; const x = parseFloat(per.value); if (x > 0) { const mm = 100 / x; len.value = metric() ? mm.toFixed(2) : (mm / FT).toFixed(1); } });
    });
    if (r !== 'ok' || !lastEd) return;
    // the box you typed in last wins, so 62 per 100 m stays exactly 62 (the other box is rounded for show)
    const f = document.getElementById('dlgForm'), x = parseFloat(f.querySelector('#pcLen').value), per = parseFloat(f.querySelector('#pcPer').value);
    const m = lastEd === 'per' ? (per > 0 ? 100 / per : NaN) : metric() ? x : x * FT;
    if (!setPaceM(m)) toast(`Pace length must be between ${metric() ? '0.3 and 3 m' : '1 and 10 ft'}.`, 3000);
    else toast(`1 pace = ${lenTxt(o.paceM)} (${Math.round(per100() * 10) / 10} per 100 m)`, 2600);
  }
  card.addEventListener('click', e => {
    if (e.target.closest('.pc-beads')) { addBead(1); toast('Bead pulled by hand: +100 m', 1600); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('ln-fold')) { if (app.lnFold) app.lnFold(card, !card.classList.contains('folded')); return; }
    if (b.classList.contains('ln-x')) { setShow(false, true); return; }
    const a = b.dataset.a;
    if (a === 'go') { if (o.state === 'run') { pause(); toast('Pace Counter paused', 1800); } else { start(); toast('Pace Counter counting', 1800); } }
    else if (a === 'set') openSettings();
    else if (a === 'reset') askReset();
    else if (a === 'undo') { addBead(-1); toast('Last hand-pulled bead taken back', 1800); }
  });
  q('.pc-beads').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addBead(1); } });

  // ---------- the switch: Layers > Land Nav & Trails > Land Nav Tools ----------
  function setShow(v, say) {
    o.show = !!v; save(); paint();
    if (o.show && onAt() && app.lnFold) app.lnFold(card, false);
    if (say) toast(o.show ? 'Pace Counter shown' : (o.state === 'run' ? 'Pace Counter hidden; it keeps counting' : 'Pace Counter hidden'), 2200);
  }
  const menu = document.querySelector('.layers .lmenu');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'paceBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICO.replace('<svg ', '<svg width="22" height="22" ')}</span>Pace Counter`;
  btn.title = 'Count your paces and pull Ranger Beads';
  btn.addEventListener('click', e => { e.stopPropagation(); setShow(!o.show, true); });
  if (menu) { const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn); }
  document.addEventListener('mapthis316:map', () => setTimeout(paint, 0));
  document.addEventListener('mapthis316:units', paint);

  const css = document.createElement('style');
  css.textContent = `
  #paceCard .pc-beads { margin-top:5px; padding:4px 6px 3px; border-radius:10px; background:rgba(255,255,255,.75); outline:1px solid rgba(26,115,232,.35); cursor:pointer; touch-action:manipulation; }
  #paceCard .pc-beads:focus-visible { outline:2px solid #1a73e8; }
  #paceCard .pc-row { position:relative; display:flex; align-items:center; gap:3px; padding:2px 0; }
  #paceCard .pc-row::before { content:''; position:absolute; left:0; right:0; top:50%; border-top:1.5px solid #8d6e63; z-index:0; }
  #paceCard .pc-b { position:relative; z-index:1; flex:none; width:12px; height:12px; border-radius:50%; background:#fff; border:1.5px solid #9aa0a6; box-sizing:border-box; }
  #paceCard .pc-b.big { width:15px; height:15px; }
  #paceCard .pc-b.on { background:#1a73e8; border-color:#0d47a1; }
  #paceCard .pc-b.big.on { background:#2e7d32; border-color:#1b5e20; }
  #paceCard .pc-more { position:relative; z-index:1; margin-left:auto; font-size:12px; padding:0 3px; background:#fff; border-radius:6px; }
  #paceCard .pc-more:empty { display:none; }
  #paceCard .pc-bl { display:block; margin-top:3px; font-size:10.5px; line-height:1.25; color:#5f6368; }
  #paceCard .pc-warn { font-size:10.5px; }
  #paceCard .pc-undo { display:block; margin:4px 0 0 auto; padding:2px 8px; border:0; border-radius:10px; background:none; color:#1a73e8; font:700 12px/1.4 system-ui, sans-serif; text-decoration:underline; cursor:pointer; }
  body.dark #paceCard .pc-undo { color:#8ab4f8; }
  .pc-ex { display:block; margin:2px 0 8px; font-size:12px; color:var(--muted, #5f6368); }
  body.dark #paceCard .pc-beads { background:rgba(23,34,56,.8); outline-color:rgba(138,180,248,.45); }
  body.dark #paceCard .pc-b { background:#202124; border-color:#9aa0a6; } body.dark #paceCard .pc-b.on { background:#8ab4f8; border-color:#8ab4f8; } body.dark #paceCard .pc-b.big.on { background:#81c995; border-color:#81c995; }
  body.dark #paceCard .pc-bl { color:#bdc1c6; } body.dark #paceCard .pc-more { background:#202124; }`;
  document.head.appendChild(css);
  paint();
  app.paceCounter = { o, start, pause, reset, askReset, addBead, setPaceM, setShow, openSettings, paces, total, save, card, btn };
})();
