// MapTHis316 add-on: auto-off for Live planes and Live ships (MJ, Dec 18). Each turns itself off 30 minutes after it was
// switched on, with a short note, so a feed left on by mistake doesn't run the battery down. Tapping it again starts a
// fresh 30 minutes. A switch, "Live feeds off after 30 min", turns the timer itself on or off (on unless you switch it off).
// The start time is kept on the phone, so reopening the map later still counts the time it was on.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !menu) return;
  const store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapLiveTimer', LIMIT = 30 * 60 * 1000;
  let timerOn = store.get(KEY) !== '0';
  const feeds = [
    { name: 'Live planes', get: () => app.planes && app.planes.pl, off: () => app.planes.setOn(false, false), at: 'myMapPlanesOnAt' },
    { name: 'Live ships', get: () => app.ships && app.ships.sh, off: () => app.ships.setOn(false, false), at: 'myMapShipsOnAt' }];
  const was = {};
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'liveTimerBtn';
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg></span>Live Feeds Off After 30 Min';
  btn.title = 'Turns Live planes and Live ships off 30 minutes after you switch them on, to save battery';
  btn.addEventListener('click', e => { e.stopPropagation(); setTimer(!timerOn, true); });
  const legend = menu.querySelector('#legend');
  legend ? menu.insertBefore(btn, legend) : menu.appendChild(btn);
  function setTimer(on, say) {
    timerOn = on; store.set(KEY, on ? '1' : '0'); btn.setAttribute('aria-pressed', String(on));
    if (on) feeds.forEach(f => { const s = f.get(); if (s && s.on && !+store.get(f.at)) store.set(f.at, String(Date.now())); });
    if (say) toast(on ? 'Live planes and ships will turn off after 30 minutes' : 'Live planes and ships stay on until you turn them off', 2800);
    check();
  }
  function check() {
    const now = Date.now();
    feeds.forEach(f => {
      const s = f.get(); if (!s) return;
      if (s.on && !was[f.name]) { if (was.init || !+store.get(f.at)) store.set(f.at, String(now)); }   // just switched on
      if (!s.on) store.set(f.at, '0');
      was[f.name] = s.on;
      const since = +store.get(f.at) || 0;
      if (timerOn && s.on && since && now - since >= LIMIT) {
        f.off(); store.set(f.at, '0'); was[f.name] = false;
        toast(f.name + ' turned off after 30 minutes to save battery. Tap it to turn it back on.', 4500);
      }
    });
    was.init = true;
  }
  // on load, keep the start time of a feed that was left on, so the time it was on before still counts
  feeds.forEach(f => { const s = f.get(); was[f.name] = false; if (s && s.on && !+store.get(f.at)) store.set(f.at, String(Date.now())); });
  setTimer(timerOn, false);
  setInterval(() => { if (!document.hidden) check(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  app.liveTimer = { setTimer, check, LIMIT, get on() { return timerOn; } };
})();
