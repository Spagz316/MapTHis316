// MapTHis316 add-on (Build 137, safety; MJ, Dec 20: "make sure you add options to mute both"): the speed warning sound.
// - When your speed goes over the limit (the moment the speed box turns red: the posted limit, or My Top Speed when
//   that's lower), a short two-note chime plays once. It doesn't repeat while you stay over. It plays again only after
//   you drop back under and go over again, and never sooner than 30 seconds after the last one.
// - Switch: Speed Warning Sound, in Car Settings and Truck Settings (the settings button beside each mode), with
//   My Top Speed. On to start. Kept on this phone (myMapSpeedSound).
// - The sound is made on the phone (Web Audio), so there's no sound file to download. The navigation voice's Mute is
//   for the spoken voice only, so it doesn't silence this; this switch does.
// Battery: no timers and no polling. It wakes only when the speed box's over-the-limit colour flips, and stays quiet
// while the page is hidden. The speed box itself only runs while the Speedometer is on.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const store = app.store, $ = id => document.getElementById(id), KEY = 'myMapSpeedSound';
  const W = { on: store.get(KEY) !== '0', plays: 0, lastAt: 0, armed: true, cool: 30000 };

  // ---------- the chime ----------
  let actx = null;
  function unlock() { if (!W.on) return; try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); clearTimeout(W.sleepT); W.sleepT = setTimeout(() => { try { if (actx && actx.state === 'running') actx.suspend(); } catch { } }, 1200); } catch { } }
  document.addEventListener('pointerdown', unlock, { capture: true });   // phones only allow sound after a tap
  function chime() {
    W.plays++; W.lastAt = Date.now();
    try {
      unlock(); if (!actx) return;
      [[880, 0], [660, 0.2]].forEach(([f, t]) => {
        const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = f;
        const s = actx.currentTime + t;
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.25, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.22);
        o.connect(g).connect(actx.destination); o.start(s); o.stop(s + 0.25);
      });
      clearTimeout(W.sleepT); W.sleepT = setTimeout(() => { try { if (actx && actx.state === 'running') actx.suspend(); } catch { } }, 1200);   // review: rest the sound system between chimes to save battery
    } catch { }
  }

  // ---------- going over: once, then only after dropping back under, and not within 30 seconds ----------
  const speedo = $('speedo');
  let wasOver = !!(speedo && speedo.classList.contains('over'));
  function check() {
    const over = !!(speedo && speedo.classList.contains('over') && !speedo.hidden);
    if (over === wasOver) return;
    wasOver = over;
    if (!over) { W.armed = true; return; }
    if (!W.armed) return;
    W.armed = false;
    if (!W.on || document.hidden) return;
    if (W.lastAt && Date.now() - W.lastAt < W.cool) return;
    chime();
  }
  if (speedo) new MutationObserver(check).observe(speedo, { attributes: true, attributeFilter: ['class', 'hidden'] });

  // ---------- the switch, under My Top Speed on the Car and Truck Settings pages ----------
  function set(on) { W.on = !!on; store.set(KEY, on ? '1' : '0'); if (on) unlock(); }
  function addRow() {
    const pg = $('msPage'), b = pg && pg.querySelector('.ms-b'), lab = pg && pg.getAttribute('aria-label');
    if (!b || !/^(Car|Truck) Settings$/.test(lab || '') || b.querySelector('#ssSound')) return;
    const w = document.createElement('div'); w.className = 'ss-set';
    w.innerHTML = '<label class="ms-sw"><span>Speed Warning Sound</span><input type="checkbox" role="switch" id="ssSound"></label><p class="ms-ex">A short chime once when you go over the speed limit (or My Top Speed). Off keeps it silent; the speed still turns red.</p>';
    const box = w.querySelector('#ssSound'); box.checked = W.on;
    box.addEventListener('change', e => { e.stopPropagation(); set(box.checked); (app.toast || (() => { }))(box.checked ? 'Speed Warning Sound on' : 'Speed Warning Sound off', 1800); });
    // A to Z with the switches beside it: ... Faster Route Offers, My Top Speed, Speed Warning Sound, Stop Lights
    const ml = b.querySelector(':scope > .ml-set'), sl = b.querySelector(':scope > .sl-set');
    if (sl) { sl.before(w); if (ml) w.before(ml); } else if (ml) ml.after(w); else b.appendChild(w);
  }
  // after my-limit.js adds its slider (both watch the same page)
  { const pg = $('msPage'); if (pg) new MutationObserver(() => Promise.resolve().then(addRow)).observe(pg, { childList: true, attributes: true, attributeFilter: ['hidden', 'aria-label'] }); }
  app.speedSound = { set, chime, check, state: W, get on() { return W.on; } };
})();
