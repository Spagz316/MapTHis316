// MapTHis316 add-on: each map keeps its own layers running (MJ, Dec 19). Whatever is switched on in Layers only runs
// while you're looking at that map. Switch to another map and those feeds and layers pause (switched off, so their
// downloads, timers and live feeds stop); come back and they pick up right where you left them.
// - Settings that are about you or the phone rather than the map keep going everywhere: Screen & Battery, the
//   speedometer and miles, the breadcrumb trail and Explored Map recorders, driving alerts (steep grades, state lines,
//   speed cameras, heads-up), geofence places and the Walkie-Talkie. Trip Planning's shortcuts (tp...) only open tools, so they're left alone too.
// - Remembered for this visit only, so Remember Live Feeds still decides what comes back on when the app opens.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !menu || typeof window.switchMap !== 'function') return;
  const KEEP = new Set(['wikiPicsBtn', 'wikiGuideBtn', 'bigText', 'nightBtn', 'hivisBtn', 'saverBtn', 'cleanDriveBtn', 'screenOnBtn', 'bgTrackBtn',
    'speedoBtn', 'gradeBtn', 'stateAlertBtn', 'camerasBtn', 'headsUpBtn', 'headsUpVoiceBtn', 'crumbsBtn', 'crumbsRecBtn', 'exploredBtn',
    'geofBtn', 'talkBtn', 'liveTimerBtn', 'zoomBtnsBtn', 'savedPinsBtn', 'redStreetBtn', 'groupByBtn', 'storePinsBtn', 'savedRoutesBtn']);   // Build 140: Show Saved Routes is a look, like Saved Pins   // Build 139: Group By is how My Places is sorted, and Store Pins already shows only on My Map   // Build 130: Red Street Names at Night is a look, not a feed
  const kept = {};   // map id -> ids of the layer switches that were on when you left it
  // only switches that belong to the map you're on: a section this map doesn't show (like Land Nav & Trails away from
  // its map) keeps its own state for its own map
  // (Build I-1: the switches that moved to the search pull-up, like Discover's, pause the same way)
  const onNow = () => [...menu.querySelectorAll('button[aria-pressed="true"]'), ...document.querySelectorAll('.mg-hb button[aria-pressed="true"]')].filter(b => b.id && !KEEP.has(b.id) && !/^tp/.test(b.id) && !b.dataset.base && !b.hidden && !(b.closest('.lgrp') || {}).hidden);
  const orig = window.switchMap;
  window.switchMap = function (id) {
    const from = curMapNow();
    if (id === from) return orig.apply(this, arguments);
    const leaving = onNow();
    kept[from] = leaving.map(b => b.id);
    leaving.forEach(b => b.click());                         // pause the map you're leaving
    const r = orig.apply(this, arguments);
    const to = curMapNow();
    if (app.tripPlanning) app.tripPlanning.sync();   // the trucking-only entries follow the map straight away
    if (to !== from) {
      (kept[to] || []).forEach(idb => { const b = document.getElementById(idb); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
      const n = leaving.length;
      if (typeof app.toast === 'function') app.toast(`Now on ${mapName(to)}${n ? `. ${n} layer${n === 1 ? '' : 's'} paused on the other map.` : ''}`, 3000);
    } else (kept[from] || []).forEach(idb => { const b = document.getElementById(idb); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
    return r;
  };
  function curMapNow() { try { return window.mapthis316.curMap || 'main'; } catch { return 'main'; } }
  function mapName(id) { try { return (app.mapNames && app.mapNames[id]) || id; } catch { return id; } }

  // the one-line note at the top of Layers
  const note = document.createElement('p');
  note.id = 'lmNote'; note.className = 'lm-note';
  note.textContent = 'Layers pause when you switch maps, and resume when you come back.';
  const css = document.createElement('style');
  css.textContent = `.layers .lmenu .lm-note { margin:2px 8px 6px; font-size:12px; line-height:1.35; color:var(--muted, #5f6368); white-space:normal; }`;
  document.head.appendChild(css);
  menu.insertBefore(note, menu.firstChild);
  app.perMap = { kept, keep: KEEP };
})();
