// MapTHis316 add-on: 30-minute auto-off for the battery-heavy live feeds (MJ, Dec 18; widened in Build 133). Each feed
// turns itself off 30 minutes after it was switched on, with a short note, so a feed left on by mistake doesn't run the
// battery down. Tapping it again starts a fresh 30 minutes.
// - Build 133 (MJ): Live Planes, Live Ships, Live Traffic, 511 Traffic, Weather Radar and Work Zones; Build 134 adds MBTA Transit. (Weather Along the
//   Way isn't on the list: it's asked for once per route, with nothing running in the background to switch off.)
// - Build 133 (MJ): the switch is "Auto-Off After 30 Minutes" in More > Settings > Screen & Battery (on unless you switch
//   it off; myMapLiveTimer). It used to sit in Layers > Live Planes & Ships.
// - Each feed's start time is kept on the phone (myMap...OnAt), so reopening the map later still counts the time it was on.
//   Checked every 15 seconds while the screen is on, and again when the screen comes back on; nothing runs while it's off.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const store = app.store, toast = app.toast || (() => { });
  const KEY = 'myMapLiveTimer', LIMIT = 30 * 60 * 1000;
  let timerOn = store.get(KEY) !== '0';
  // get(): the feed's state ({ on }) or null when it isn't in this copy of the map; off(): switch it off the normal way
  const G = n => (typeof window[n] !== 'undefined' ? window[n] : null);
  const feeds = [
    { name: 'Live Planes', get: () => app.planes && app.planes.pl, off: () => app.planes.setOn(false, false), at: 'myMapPlanesOnAt' },
    { name: 'Live Ships', get: () => app.ships && app.ships.sh, off: () => app.ships.setOn(false, false), at: 'myMapShipsOnAt' },
    { name: 'Live Traffic', get: () => G('traf'), off: () => window.setTraf(false), at: 'myMapTrafficOnAt' },
    { name: '511 Traffic', get: () => G('l511'), off: () => window.set511(false), at: 'myMap511OnAt' },
    { name: 'Weather Radar', get: () => G('radar'), off: () => window.setRadar(false), at: 'myMapRadarOnAt' },
    { name: 'Work Zones', get: () => app.workZones || null, off: () => app.workZones.setOn(false, false), at: 'myMapWorkZonesOnAt' },
    { name: 'Traffic Cameras', get: () => app.trafficCams || null, off: () => app.trafficCams.setOn(false, false), at: 'myMapTrafficCamsOnAt' },
    { name: 'MBTA Transit', get: () => app.mbta || null, off: () => app.mbta.setOn(false, false), at: 'myMapMbtaOnAt' },   // Build 134
    { name: 'Live Truck Parking', get: () => app.liveParking || null, off: () => app.liveParking.setOn(false, false), at: 'myMapLiveParkingOnAt' }];   // Build 136   // Build 134
  const was = {};
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'liveTimerBtn';
  const paint = () => {
    btn.setAttribute('aria-pressed', String(timerOn));
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>Auto-Off After 30 Minutes'
      + '<small class="mh">Planes, ships, traffic, 511, radar, work zones, traffic cameras and MBTA Transit turn themselves off after 30 minutes on, to save battery and data.</small>';
  };
  paint();
  btn.addEventListener('click', e => { e.stopPropagation(); setTimer(!timerOn, true); });
  // in More > Settings > Screen & Battery (menu-fit.js moves it into that folded block, A to Z)
  { const sb = document.querySelector('#screenSub .mf-sb'), m = document.getElementById('menu');
    if (sb) { sb.appendChild(btn); if (app.menuFit && app.menuFit.moveScreen) app.menuFit.moveScreen(); }
    else if (m) m.appendChild(btn); }
  const state = f => { try { return f.get(); } catch { return null; } };
  function setTimer(on, say) {
    timerOn = on; store.set(KEY, on ? '1' : '0'); paint();
    if (on) feeds.forEach(f => { const s = state(f); if (s && s.on && !+store.get(f.at)) store.set(f.at, String(Date.now())); });
    if (say) toast(on ? 'Live feeds will turn themselves off after 30 minutes' : 'Live feeds stay on until you turn them off', 2800);
    check();
  }
  function check() {
    const now = Date.now(), stopped = [];
    feeds.forEach(f => {
      const s = state(f); if (!s) return;
      if (s.on && !was[f.name]) { if (was.init || !+store.get(f.at)) store.set(f.at, String(now)); }   // just switched on
      if (!s.on && +store.get(f.at)) store.set(f.at, '0');
      was[f.name] = !!s.on;
      const since = +store.get(f.at) || 0;
      if (timerOn && s.on && since && now - since >= LIMIT) {
        try { f.off(); } catch { }
        store.set(f.at, '0'); was[f.name] = false; stopped.push(f.name);
      }
    });
    was.init = true;
    if (stopped.length) {
      const names = stopped.length === 1 ? stopped[0] : stopped.slice(0, -1).join(', ') + ' and ' + stopped[stopped.length - 1];
      toast(`${names} turned off after 30 minutes to save battery. Tap ${stopped.length === 1 ? 'it' : 'one'} to turn it back on.`, 4500);
    }
  }
  // review fix: a feed brought back on when the app opens gets a fresh 30 minutes (an old start time from before the app
  // was closed would switch it straight off again)
  feeds.forEach(f => { was[f.name] = false; store.set(f.at, '0'); });
  setTimer(timerOn, false);
  setInterval(() => { if (!document.hidden) check(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  app.liveTimer = { setTimer, check, LIMIT, feeds, get on() { return timerOn; } };
})();
