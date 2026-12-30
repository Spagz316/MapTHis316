// MapTHis316 add-on: back up and restore.
// Everything the map keeps on this phone (pins, groups and notes, saved maps, IFTA log, stop cards, trip log, settings and
// keys) lives in the browser's storage under names that start with "myMap", and is lost if the browser's data is cleared.
// "Back up my map data" saves all of it to one file on the phone; "Restore from a backup" puts a saved file back, after a
// confirm that shows what it will replace. Nothing is sent anywhere: the file only goes where the phone saves downloads.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const PREFIX = 'myMap', APP = 'MapTHis316', VERSION = 1;
  const NAMES = {   // what the main stored items hold, in plain words, for the restore summary
    myMap: 'My Map pins and shapes', myMapPinGroups: 'Your categories (POI Groups)', myMapGroupBy: 'Group By in My Places', myMapStorePins: 'Store Pins switch', myMapIfta: 'IFTA state miles log',
    myMapStops: 'Shipper and receiver stop cards', myMapTrips: 'Trip log', myMapBrands: 'Store pins', myMapHos: 'Driving hours', myMapOdometer: 'Weekly, monthly and yearly miles', myMapFuelLog: 'Fuel economy fill-ups', myMapFuelOn: 'Fuel economy switch', myMapTrails: 'Hiking trails switch', myMapHospitals: 'Hospitals switch', myMapElev: 'Elevation switch', myMapMileMarkers: 'Interstate mile markers switch', myMapCameras: 'Speed Cameras switch', myMapTrafficCams: 'Traffic Cameras switch', myMapKeyServer: 'Key Server Address', myMapZoomBtns: 'Zoom buttons switch', myMapAutoSw: 'Auto Car/Truck Switch settings', myMapLiveTimer: 'Auto-Off After 30 Minutes switch', myMapWorkZones: 'Work Zones switch', myMapWorkZonesKey: 'Work Zones key', myMapMbta: 'MBTA Transit switch', myMapMbtaKey: 'MBTA key', myMapAtLine: 'Appalachian Trail layer', myMapAtStops: 'AT shelters and campsites layer', myMapAtHeads: 'AT trailheads layer', myMapAtWater: 'AT water sources layer',
    myMapCrumbTrail: 'Breadcrumb trail', myMapNavMute: 'Navigation voice muted', myMapLaneMute: 'Lane words muted', myMapStopLights: 'Stop Lights switch', myMapFasterOffers: 'Faster Route Offers switch', myMapMyLimit: 'My Top Speed for each mode', myMapNavVoice: 'Navigation voice', myMapExplored: 'Explored Map', myMapExploredOn: 'Explored Map switch', myMapExploredPath: 'Explored Map traced path', myMapIndoor: 'Indoor Maps switch', myMapRedStreets: 'Red Street Names at Night switch', myMapTrkSafety: 'Trucking safety switches you set', myMapTruckStylePrev: 'Switches to put back after Truck style', myMapIndoorLevel: 'Indoor Maps floor', myMapGpsPanel: 'GPS Readout Panel switch', myMapBaseMaps: 'Map style for each map', myMapPlaces: 'Geofence places', myMapPlaceVisits: 'Place visits',
    myMapStoreDunkin: "Dunkin' stores layer", myMapStoreHomeDepot: 'Home Depot stores layer',
    myMapTripOdo: 'Trip Odometer and Trip Stats', myMapCrumbSpeed: 'Speed-Colored Tracks switch',
    myMapAzimuth: 'Azimuth bearing and declination', myMapPaceCount: 'Pace Counter', myMapWproj: 'Waypoint Projection last bearing and distance',   // Build 142
    myMapUsgsTopo: 'Topographic Map switch', myMapFedLands: 'Federal Lands switch', myMapCrow: 'As the Crow Flies points', myMapOffTrail: 'Off Trail Alert distance and Keep Screen On',   // Build 144
    myMapConfigure: 'Configure Map choices for each map', myMapUnitClock: 'Units: clock', myMapUnitMeas: 'Units: measurements', myMapUnitTemp: 'Units: temperature'
  };
  const MAPS = { at: 'Land Nav & Trails Map (was Appalachian Trail)', sup: 'Materials Suppliers', trk: 'New England Trucking Map', trip: 'Trip Log Itinerary (moves into New England Trucking Map)' };

  const KEY_OK = /^myMap[^<>"'`\\\u0000-\u001f]{0,80}$/, MAX_ONE = 5 * 1048576, MAX_ALL = 20 * 1048576;
  // stored items that are always a JSON object or list: pins on every map, groups, logs, stop cards, places
  const JSON_KEYS = new Set(['myMap', 'myMapPinGroups', 'myMapIfta', 'myMapStops', 'myMapTrips', 'myMapBrands', 'myMapHos', 'myMapOdometer', 'myMapTruckMiles', 'myMapCarMiles', 'myMapMilesKept', 'myMapFuelLog', 'myMapCrumbTrail', 'myMapTripOdo', 'myMapAzimuth', 'myMapPaceCount', 'myMapCrow', 'myMapOffTrail', 'myMapExplored', 'myMapExploredPath', 'myMapPlaces', 'myMapPlaceVisits', 'myMapRecent', 'myMapDiesel', 'myMapGas', 'myMapMyLimit']);
  const mustJson = k => k.startsWith('myMap@') || JSON_KEYS.has(k);
  // addresses the map sends your location, voice or key requests to: a restore never changes these without asking
  const ADDR = { myMapPlanesRelay: 'Planes relay', myMapTalkRelay: 'Walkie-Talkie relay', myMapKeyServer: 'Key Server' };
  const isAddrKey = (k, v) => !!ADDR[k] || (typeof v === 'string' && v.length < 600 && /^\s*(https?|wss?):\/\//i.test(v));
  JSON_KEYS.add('myMapOffAreas'); NAMES.myMapOffAreas = 'Offline Maps saved areas list (the maps and roads themselves stay on the phone; tap Update after a restore)';   // Build 145
  // MJ (Friday build): a plain (unlocked) backup leaves out every key, token, PIN and relay or server address, so a file
  // that's lost or shared can't be used to reach anyone's paid services or relays. A locked backup still carries them.
  // A restore keeps the phone's own ones whenever the backup doesn't have them.
  const SECRET_KEYS = new Set(['myMap511Keys', 'myMapEiaKey', 'myMapOwToken', 'myMapKeyServer', 'myMapPlanesRelay', 'myMapTalkRelay', 'myMapTalkKey', 'myMapLockPin', 'myMapWorkZonesKey', 'myMapMbtaKey']);
  const SECRET_NAME = /(key|keys|token|tokens|relay|secret|password|passphrase|pass|pin|cred|creds|credentials|apikey)$/i;
  const SECRET_FIELD = /^(key|keys|token|apikey|api_key|secret|password|pass|passphrase|relay|cred|creds|credentials|pin)$/i;
  const isSecretKey = (k, v) => SECRET_KEYS.has(k) || SECRET_NAME.test(k.replace(/^myMap/, '')) || isAddrKey(k, v);
  // JSON settings that hold a key inside them (the traffic provider and its key): the key field is dropped, the rest kept
  function stripFields(v) {
    if (!v || v[0] !== '{') return null;
    let j; try { j = JSON.parse(v); } catch { return null; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
    let hit = false;
    for (const f of Object.keys(j)) if (SECRET_FIELD.test(f) && typeof j[f] === 'string' && j[f]) { delete j[f]; hit = true; }
    return hit ? JSON.stringify(j) : null;
  }
  function plainSafe(items) {
    const out = {}; let left = 0;
    for (const [k, v] of Object.entries(items)) {
      if (k.startsWith('myMap@') || k === 'myMap') { out[k] = v; continue; }   // pins and shapes
      if (k === 'myMapWxTowns' || k === 'myMapRouteMMCache') continue;   // a cache of town names along past routes: not backed up
      if (isSecretKey(k, v)) { left++; continue; }
      const s = stripFields(v); if (s != null) { out[k] = s; left++; continue; }
      out[k] = v;
    }
    return { items: out, left };
  }
  const hostOf = v => { try { return new URL(String(v).trim()).host || String(v).slice(0, 60); } catch { return String(v).slice(0, 60); } };
  const ls = () => { try { return window.localStorage; } catch { return null; } };
  function ours() {
    const s = ls(), out = {}; if (!s) return out;
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(PREFIX)) out[k] = s.getItem(k); }
    return out;
  }
  const label = k => NAMES[k] || (k.startsWith('myMap@') ? `${MAPS[k.slice(6)] || k.slice(6)} pins and shapes` : null);
  const sizeOf = items => Object.values(items).reduce((n, v) => n + (v ? v.length : 0), 0);
  const kb = n => n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  function summary(items) {
    const named = Object.keys(items).map(label).filter(Boolean);
    const rest = Object.keys(items).length - named.length;
    return named.concat(rest ? [`${rest} settings and keys`] : []);
  }

  // Encrypted Backups (MJ, Dec 19): an optional passphrase locks the file, so it's no use to anyone who finds it.
  // Leave it blank for a plain file as before. The passphrase is never kept anywhere.
  async function backup() {
    const items = ours();
    if (!Object.keys(items).length) { toast('There\u2019s nothing saved on this phone yet', 2600); return; }
    const pv = app.privacy, canLock = !!(pv && pv.seal && window.crypto && crypto.subtle);
    let pass = '';
    if (canLock && app.openDialog) {
      const v = await app.openDialog(`<h2>Back Up</h2><p class="hint">Add a passphrase to lock the backup file, or leave it blank. You\u2019ll need the passphrase to restore it, and it can\u2019t be recovered if you forget it.</p>
        <p class="hint">Locked: your keys, tokens and relay addresses are saved too. Blank: they\u2019re left out, so a lost file can\u2019t be used to reach your services. Restoring keeps the ones already on this phone.</p>
        <p class="hint">Either way the file holds your saved places and your Breadcrumb Trail (where you\u2019ve driven), so a locked file is the safer choice.</p>
        <label>Passphrase <input type="password" id="bkPass1" autocomplete="new-password" maxlength="200"></label>
        <label>Passphrase Again <input type="password" id="bkPass2" autocomplete="new-password" maxlength="200"></label>
        <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save Backup</button></div>`);
      if (v !== 'ok') return;
      const a = (document.getElementById('bkPass1') || {}).value || '', b = (document.getElementById('bkPass2') || {}).value || '';
      if (a !== b) { toast('The two passphrases don\u2019t match, so nothing was saved', 3500); return; }
      if (a && a.length < 6) { toast('A passphrase needs at least 6 characters', 3500); return; }
      pass = a;
    }
    const now = new Date(), day = now.toISOString().slice(0, 10);
    const head = { app: APP, version: VERSION, saved: now.toISOString() };
    const plain = pass ? null : plainSafe(items);
    const file = pass ? JSON.stringify({ ...head, sealed: await pv.seal(JSON.stringify(items), pass) }, null, 1) : JSON.stringify({ ...head, plain: true, items: plain.items }, null, 1);
    const blob = new Blob([file], { type: 'application/json' }), url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `mapthis316-backup-${day}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(pass ? 'Locked backup saved to your downloads, keys included. Keep the passphrase somewhere safe.' : `Backup saved to your downloads. ${plain.left ? 'Your keys, tokens and relay addresses were left out, since it isn\u2019t locked. ' : ''}It holds your gate codes, so keep it somewhere safe.`, 6000);
  }

  function read(fileObj) {
    return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result || '')); r.onerror = () => bad(r.error); r.readAsText(fileObj); });
  }
  function parse(text) {
    let j; try { j = JSON.parse(text); } catch { return null; }
    if (j && j.app === APP && j.sealed && typeof j.sealed === 'object' && typeof j.sealed.data === 'string') return { sealed: j.sealed, saved: j.saved };
    if (!j || j.app !== APP || !j.items || typeof j.items !== 'object' || Array.isArray(j.items)) return null;
    const items = {};
    // checked before anything is restored (security review, Dec 20): only the map's own names, no oversized values,
    // and pins and lists that should be JSON must read as JSON, so a doctored file can't slip anything else in
    let total = 0, dropped = 0;
    for (const [k, v] of Object.entries(j.items)) {
      if (typeof k !== 'string' || !KEY_OK.test(k) || typeof v !== 'string' || v.length > MAX_ONE || (total += v.length) > MAX_ALL) { dropped++; continue; }
      if (mustJson(k)) { try { const x = JSON.parse(v); if (x === null || typeof x !== 'object') { dropped++; continue; } } catch { dropped++; continue; } }
      items[k] = v;
    }
    return Object.keys(items).length ? { items, saved: j.saved, dropped } : null;
  }
  async function restore(fileObj) {
    let text; try { text = await read(fileObj); } catch { toast('That file couldn\u2019t be opened', 3000); return; }
    let b = parse(text);
    if (!b) { toast('That file isn\u2019t a MapTHis316 backup', 3500); return; }
    if (b.sealed) {
      const pv = app.privacy;
      if (!pv || !pv.open || !app.openDialog) { toast('This backup is locked with a passphrase, and this browser can\u2019t open it', 4000); return; }
      const v = await app.openDialog(`<h2>Locked Backup</h2><p class="hint">This backup is locked. Type its passphrase to open it.</p>
        <label>Passphrase <input type="password" id="bkOpen" autocomplete="current-password" maxlength="200"></label>
        <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Open</button></div>`);
      if (v !== 'ok') return;
      const pass = (document.getElementById('bkOpen') || {}).value || '';
      let inner = null;
      try { inner = JSON.parse(await pv.open(b.sealed, pass)); } catch { toast('That passphrase didn\u2019t open the backup', 3500); return; }
      b = parse(JSON.stringify({ app: APP, saved: b.saved, items: inner }));
      if (!b) { toast('That file isn\u2019t a MapTHis316 backup', 3500); return; }
    }
    const when = b.saved && !isNaN(Date.parse(b.saved)) ? new Date(b.saved).toLocaleString() : 'an unknown date';
    const list = summary(b.items).slice(0, 8).map(t => `<li>${esc(t)}</li>`).join('');
    const now = ours(), nowCount = Object.keys(now).length;
    const html = `<h2>Restore this backup?</h2>
      <p>Backup from ${esc(when)}, ${kb(sizeOf(b.items))}. It holds:</p><ul class="bk-list">${list}</ul>
      <p>This replaces everything the map has saved on this phone now${nowCount ? ` (${nowCount} items)` : ''}. Anything saved since the backup will be lost. The page reloads when it\u2019s done.</p>
      <div class="row"><button value="no">Cancel</button><button value="yes" class="bad">Replace and Restore</button></div>`;
    const ok = app.openDialog ? (await app.openDialog(html)) === 'yes' : window.confirm('Replace everything saved on this phone with this backup?');
    if (!ok) return;
    // relay and key-server addresses: show any the backup would change, and keep the ones on this phone unless you say so
    const keep = {};
    const changes = Object.entries(b.items).filter(([k, v]) => isAddrKey(k, v) && v !== now[k]);
    if (changes.length) {
      const rows = changes.map(([k, v]) => `<li><b>${esc(ADDR[k] || k.replace(/^myMap/, ''))}:</b> ${esc(hostOf(v))}${now[k] ? ` <small>(now ${esc(hostOf(now[k]))})</small>` : ''}</li>`).join('');
      const pickA = app.openDialog ? await app.openDialog(`<h2>Addresses in This Backup</h2><p>The backup would point these at other servers. Your location, voice or key requests go to them, so only use them if you know them.</p><ul class="bk-list">${rows}</ul>
        <div class="row"><button value="keep" class="go">Keep My Current Addresses</button><button value="use">Use the Backup\u2019s</button></div>`) : 'keep';
      if (pickA !== 'use') changes.forEach(([k]) => { delete b.items[k]; if (now[k] != null) keep[k] = now[k]; });
    }
    // keys, tokens and addresses a plain backup left out: the ones on this phone stay (also a key inside a setting, like traffic)
    Object.entries(now).forEach(([k, v]) => {
      if (k in b.items) {
        const s = stripFields(v);
        if (s == null) return;
        try { const mine = JSON.parse(v), theirs = JSON.parse(b.items[k]); if (theirs && typeof theirs === 'object' && !Array.isArray(theirs)) { let add = false; for (const f of Object.keys(mine)) if (SECRET_FIELD.test(f) && mine[f] && !theirs[f]) { theirs[f] = mine[f]; add = true; } if (add) b.items[k] = JSON.stringify(theirs); } } catch { }
        return;
      }
      if (isSecretKey(k, v) && !(k in keep)) keep[k] = v;
    });
    // this phone's own Walkie-Talkie tag and its secret always stay as they are, so the relay still knows the phone
    ['myMapTalkKey', 'myMapTalkTag'].forEach(k => { delete b.items[k]; if (now[k] != null) keep[k] = now[k]; });
    // the miles safety copy stays as it is too, so miles that a restore lowers can be brought back from the miles box (Dec 23)
    ['myMapMilesKept'].forEach(k => { delete b.items[k]; if (now[k] != null) keep[k] = now[k]; });
    if (b.dropped) toast(`${b.dropped} item${b.dropped === 1 ? '' : 's'} in the backup didn\u2019t look right and were left out`, 4000);
    const s = ls(); if (!s) { toast('This browser won\u2019t let the map save anything', 3500); return; }
    try {
      Object.keys(now).forEach(k => s.removeItem(k));
      Object.entries(b.items).forEach(([k, v]) => s.setItem(k, v));
      Object.entries(keep).forEach(([k, v]) => s.setItem(k, v));
    } catch {
      // the phone ran out of room part way: put back what was there before
      try { Object.keys(ours()).forEach(k => s.removeItem(k)); Object.entries(now).forEach(([k, v]) => s.setItem(k, v)); } catch { }
      toast('The phone didn\u2019t have room for this backup, so nothing was changed', 5000); return;
    }
    toast('Backup restored. Reloading\u2026', 2000);
    setTimeout(() => { try { location.reload(); } catch { } }, 900);
  }

  // ---------- menu buttons (the More menu is shared by every map) ----------
  const menu = document.getElementById('menu');
  if (!menu) return;
  const pick = document.createElement('input');
  pick.type = 'file'; pick.accept = '.json,application/json'; pick.hidden = true; pick.id = 'restoreFile';
  pick.addEventListener('change', () => { const f = pick.files && pick.files[0]; pick.value = ''; if (f) restore(f); });
  const closeMenu = () => { menu.hidden = true; const mb = document.getElementById('moreBtn'); if (mb) mb.setAttribute('aria-expanded', 'false'); };
  const bBtn = document.createElement('button');
  bBtn.type = 'button'; bBtn.id = 'backupBtn'; bBtn.hidden = true;   // reached from Export > Backup now (MJ, Dec 20: one Export button)
  bBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 4h11l3 3v13H5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 4v5h7V4M8 20v-6h8v6" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Back Up My Map Data<small class="mh">Saves a file with your pins, logs and stop cards. Your keys and relay addresses go in only when you lock it with a passphrase.</small>';
  bBtn.addEventListener('click', () => { closeMenu(); backup(); });
  const rBtn = document.createElement('button');
  rBtn.type = 'button'; rBtn.id = 'restoreBtn';
  rBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 4v4.5h4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Restore from a Backup<small class="mh">Puts a backup file back on this phone</small>';
  rBtn.addEventListener('click', () => { closeMenu(); pick.click(); });
  const before = menu.querySelector('#clear');
  [bBtn, rBtn, pick].forEach(el => before ? menu.insertBefore(el, before) : menu.appendChild(el));
  const css = document.createElement('style');
  css.textContent = '.bk-list { margin:4px 0 8px; padding-left:20px; } .bk-list li { margin:2px 0; }';
  document.head.appendChild(css);

  app.backup = { backup, restore, parse, ours, summary, plainSafe };
})();
