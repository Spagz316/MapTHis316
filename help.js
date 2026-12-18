// MapTHis316 add-on: Help (MJ, Dec 18). A Help item in the More menu opens a search box and one short card per feature:
// what it does and exactly where to tap. Everything is in this file, so Help works with no signal. A card whose switch
// isn't in this copy of the map is left out; "Show me" opens the right menu and flashes the switch.
(() => {
  const app = window.mapthis316;
  const menu = document.getElementById('menu');
  if (!app || !menu) return;
  const esc = app.esc || (s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  const LAY = 'Map view button (top right)', MORE = 'More (bottom bar)';
  const TN = 'New England Trucking Map';
  // [section, title, what it does, where to tap, element id for Show me (optional), extra search words, which maps]
  const C = [
    ['Getting around', 'Finding things on this page', 'Type a word in the box above and the matching cards show. Tap Show me on a card and the map opens the right menu and flashes the switch.', 'More (bottom bar) › Help', '', 'help manual instructions how'],
    ['Getting around', 'Map view and switches', 'Street, Satellite, Satellite + labels and Terrain are at the top. Under them, every switchable layer sits in sections you open with a tap. Switches stay how you left them.', LAY, '', 'layers menu sections satellite terrain street style'],
    ['Getting around', 'The bottom bar and Tools', 'Drawing, tracking and the More menu live in the bottom bar. With clean screen on, they fold away; tap Tools at the bottom to bring them back, and they fold away again after a while.', 'Tools (bottom of the screen)', '', 'clean screen hidden buttons dock toolbar'],
    ['Getting around', 'Search', 'Finds your saved places first, then any address. Tap a result to go there.', 'Search box (top of the screen)', 'q', 'address find place'],
    ['Getting around', 'Show my location', 'Puts the blue dot on you and follows you. Your phone asks once for location permission.', 'Round button at the right end of the search box', 'locate', 'gps where am i blue dot follow'],
    ['Getting around', 'Directions', 'Tap any pin or place, then Directions. The map finds routes from where you are, and can hand off to Google Maps, Apple Maps or Waze if you prefer.', 'Tap a place › Directions', '', 'navigate route go'],
    ['Getting around', 'Compass and 3D', 'Compass turns the map with your heading; tap again for north up. 3D tilts the map.', 'Buttons at the right side of the map', 'mtCompass', 'north heading tilt rotate'],
    ['Getting around', 'Zoom buttons', 'Keeps the + and - buttons on screen on phones. Off to start, since you can pinch to zoom.', LAY + ' › Screen and battery › Zoom buttons', 'zoomBtnsBtn', 'plus minus zoom in out pinch'],

    ['Saved maps', 'Saved maps', 'Each map keeps its own pins and shapes: My map, ' + TN + ', Appalachian Trail map and Materials suppliers. Switch between them here, or with the coloured map name at the top.', MORE + ' › Saved maps', 'mapsBtn', 'switch map trucking appalachian trail suppliers pill'],
    ['Saved maps', TN, 'The map for driving a truck. It adds the trucking tools panel (Start trip, Fuel range, Share my spot, Last good exit, Stop cards, State miles), driving hours, truck parking, heads-up alerts and the diesel price.', MORE + ' › Saved maps › ' + TN, 'mapsBtn', 'truck trucking cdl driver'],
    ['Saved maps', 'Appalachian Trail map', 'Shows the whole trail as a bold green line, with trail miles from Springer Mountain. Shelters and campsites show once you zoom in.', MORE + ' › Saved maps › Appalachian Trail map', 'mapsBtn', 'at hiking shelters campsites springer katahdin'],
    ['Saved maps', 'Import and export', 'Bring in KML, KMZ, GPX or GeoJSON files, or save your map out as one.', MORE + ' › Import a file, or Export', 'export', 'kml kmz gpx geojson file google earth'],
    ['Saved maps', 'Back up and restore', 'Saves one file with your pins, logs, stop cards and keys. Keep it somewhere safe, and use Restore to put it back on a new phone.', MORE + ' › Back up my map data, or Restore from a backup', 'backupBtn', 'backup restore new phone save file'],
    ['Saved maps', 'Offline maps', 'Keeps the map tiles you look at, so they show with no signal.', MORE + ' › Offline maps', 'offlineBtn', 'no signal download cache'],
    ['Saved maps', 'Share my location or this spot', 'Sends a link to where you are, or to the spot in the middle of the map.', MORE + ' › Share my location, or Share link to this spot', 'shareMe', 'send link text'],
    ['Saved maps', 'Clear map', 'Removes every pin and shape from the map you\u2019re on. It asks first.', MORE + ' › Clear map', 'clear', 'delete everything erase'],

    ['Drawing', 'Point, Line and Area', 'Drop a pin, draw a line or outline an area. Pick the colour first with Colour.', 'Bottom bar › Point, Line or Area', 'tPoint', 'pin marker draw polygon shape colour color'],
    ['Drawing', 'Edit and Delete', 'Edit lets you move or reshape. Delete removes the shapes you tap.', 'Bottom bar › Edit or Delete', 'tEdit', 'move reshape remove'],
    ['Drawing', 'Track', 'Records where you go with GPS, then saves it as a line. Keep the map open while recording.', 'Bottom bar › Track', 'tTrack', 'record gps path'],
    ['Drawing', 'Corridor', 'Finds your pins along a route or line.', 'Bottom bar › Corridor', 'tCorr', 'along route nearby pins'],
    ['Drawing', 'Radius circle', 'Draws a circle of any size around a point.', MORE + ' › Radius circle', 'radiusBtn', 'circle distance ring'],
    ['Drawing', 'Store pins by state and Nearby places', 'Adds pins for a chain in a state (for example every Dunkin\u2019 in Massachusetts), or finds places near you by type.', MORE + ' › Store pins by state, or Nearby places', 'brandBtn', 'stores brands nearby shops'],

    ['Screen and battery', 'Bigger map text, night mode, high-visibility colours', 'Make labels easier to read, switch to dark colours at night, or use stronger colours in bright sun.', LAY + ' › Screen and battery', 'bigText', 'text size dark mode night contrast'],
    ['Screen and battery', 'Battery saver', 'Shares one GPS between features, turns GPS down after 2 minutes parked, and refreshes live layers less often.', LAY + ' › Screen and battery › Battery saver', 'saverBtn', 'battery power'],
    ['Screen and battery', 'Clean screen while driving', 'Hides the buttons while you\u2019re moving so you only see the map. Tap the screen to peek.', LAY + ' › Screen and battery › Clean screen while driving', 'cleanDriveBtn', 'hide buttons driving clutter'],
    ['Screen and battery', 'Keep screen on and background tracking (app)', 'In the Android app, keeps the screen awake and keeps counting miles with the screen off.', LAY + ' › Screen and battery', 'screenOnBtn', 'android app awake background'],

    ['Trip planning', 'Route to a place', 'Puts you in the search box. Pick the place, then tap Directions.', LAY + ' › Trip planning › Route to a place', 'tpRouteBtn', 'route plan'],
    ['Trip planning', 'Trip Log', 'Logs each drive as business or personal, with monthly and yearly miles. On the ' + TN + ', Start trip is also in the trucking tools panel.', LAY + ' › Trip planning › Trip Log', 'tpTripBtn', 'mileage log business personal irs csv start trip'],
    ['Trip planning', 'Geofence places', 'Put a ring around a spot you go to, like a dock, a yard or home, and the map notes when you arrive and leave. On the trucking map it can run a detention clock. You can also add one with the Geofence button on a pin.', LAY + ' › Trip planning › Geofence places', 'geofBtn', 'arrive leave alert'],
    ['Trip planning', 'Fuel economy (MPG)', 'Log your fill-ups and an MPG row shows in the speedometer box. Truck and car keep separate logs.', LAY + ' › Trip planning › Fuel economy (MPG)', 'fuelEcoBtn', 'mpg gas fill up gallons'],
    ['Trip planning', 'Fuel range', 'Enter the fuel you have left and your miles per gallon, and a circle shows how far that reaches. It\u2019s straight-line distance, not road miles.', LAY + ' › Trip planning › Fuel range', 'tpFuelBtn', 'tank range'],
    ['Trip planning', 'Stop cards and Last good exit (trucking)', 'Stop cards keep shipper and receiver notes. Last good exit warns you before the last truck stop or service plaza ahead of a long stretch with none.', LAY + ' › Trip planning (on the ' + TN + ')', 'tpStopsBtn', 'shipper receiver exit'],
    ['Trip planning', 'Driving hours (trucking)', 'A countdown of your driving hours.', MORE + ' › Driving hours (on the ' + TN + ')', 'hosBtn', 'hos hours of service clock'],

    ['Driving', 'Speedometer', 'Your GPS speed in mph, with the posted limit of the road you\u2019re on where OpenStreetMap lists it.', LAY + ' › Driving › Speedometer', 'speedoBtn', 'speed mph limit'],
    ['Driving', 'Steep downhill warnings', 'When you pick a route, warns you before long steep downhill stretches on it.', LAY + ' › Driving › Steep downhill warnings', 'gradeBtn', 'grade hill'],
    ['Driving', 'State line alert', 'Tells you when you cross into a new state. Works with no signal.', LAY + ' › Driving › State line alert', 'stateAlertBtn', 'border state'],
    ['Driving', 'Interstate mile markers', 'Green mile marker signs with the state\u2019s shape on top. Every fifth mile from a medium zoom, every mile up close.', LAY + ' › Driving › Interstate mile markers', 'mmBtn', 'mile marker mm interstate highway'],
    ['Driving', 'Miles counter', 'Counts your miles this week, month and year. Tap it for resets.', 'Miles box on the map', 'odo', 'odometer mileage week month year'],

    ['Land Nav & Trails', 'Grid', 'Tap to switch: off, latitude and longitude lines, or the military grid (MGRS / US National Grid).', LAY + ' › Land Nav & Trails › Grid', 'gridBtn', 'mgrs utm lat long coordinates grid'],
    ['Land Nav & Trails', 'Live and centre coordinates', 'Shows your coordinates live, or the coordinates of the crosshair in the middle of the map.', LAY + ' › Land Nav & Trails', 'liveLLBtn', 'coordinates lat long crosshair'],
    ['Land Nav & Trails', 'Breadcrumb trail', 'Leaves a trail of dots behind you so you can find your way back.', LAY + ' › Land Nav & Trails › Breadcrumb trail', 'crumbsBtn', 'breadcrumbs back track'],
    ['Land Nav & Trails', 'Hiking trails', 'Marked hiking and walking routes from OpenStreetMap.', LAY + ' › Land Nav & Trails › Hiking trails', 'trailsBtn', 'hike trail path'],
    ['Land Nav & Trails', 'Elevation', 'Turns the map into a topo map with contour lines and hill shading, and adds your elevation in feet to the coordinates box.', LAY + ' › Land Nav & Trails › Elevation', 'elevBtn', 'topo contour altitude height feet'],
    ['Land Nav & Trails', 'Forests and reserves', 'Shades forests, parks and reserves.', LAY + ' › Land Nav & Trails › Forests and reserves', 'grnBtn', 'park forest green'],

    ['Trucking', 'Truck routes, weight limits, low bridges, no-truck roads', 'Shows roads and bridges that matter for a truck.', LAY + ' › Trucking', 'hgvBtn', 'hgv weight bridge clearance restriction'],
    ['Trucking', 'Low Clearance Bridges US', 'About 9,700 low bridges, coloured by clearance. Tap one for the height.', LAY + ' › Trucking › Low Clearance Bridges US', 'lcbBtn', 'bridge clearance height'],
    ['Trucking', 'Heads-up alerts and truck parking', 'A banner, a chime and a spoken warning about 2 miles before a low bridge lower than your truck, or a weigh station. Truck parking shows where you can park.', LAY + ' › Trucking (on the ' + TN + ')', 'headsUpBtn', 'alerts parking voice'],
    ['Trucking', 'Vehicle size', 'Set your truck\u2019s height, weight and length so the truck layers fit it.', LAY + ' › Trucking › Vehicle size', 'vehLyrBtn', 'height weight length size'],

    ['Places', 'Open now and 24-hour only', 'Shows only places that are open now, or open around the clock.', LAY + ' › Places', 'openBtn', 'hours open'],
    ['Places', 'Hospitals', 'A red circle with a white H for each hospital, with its grounds outlined in red when you zoom in. Tap one for the phone number and directions.', LAY + ' › Places › Hospitals', 'hospBtn', 'hospital emergency er medical'],
    ['Places', 'Place groups, Wikipedia nearby, radio repeaters', 'Group your pins, see Wikipedia articles near you, or find GMRS and ham radio repeaters.', LAY + ' › Places', 'pinGroupsBtn', 'wikipedia radio ham groups'],
    ['Places', 'Lines and areas', 'Boundary lines, railroad tracks, power lines and other outlined areas.', LAY + ' › Lines and areas', 'bndBtn', 'boundary rail power lines'],

    ['Live feeds and keys', 'Live feeds that need your own key', 'Live traffic needs a free TomTom or HERE key. 511 traffic needs a free key from the state 511 site. The diesel price needs a free U.S. EIA key. Live planes need your own relay address. Each one asks for it when you set it up, and keys stay on your phone only.', LAY + ' › Traffic and weather, Trucking, or Live planes and ships', 'trafKeyBtn', 'key api tomtom here eia 511 relay planes traffic diesel'],
    ['Live feeds and keys', 'Live traffic and 511', 'Traffic colours on the roads and 511 traffic reports.', LAY + ' › Traffic and weather', 'trafBtn', 'traffic 511 jams'],
    ['Live feeds and keys', 'Weather radar and golden hour', 'Radar needs no key; tap the radar chip at the top to play the last hour. Golden hour shows the best light for photos.', LAY + ' › Traffic and weather', 'radarBtn', 'rain radar weather sunrise sunset'],
    ['Live feeds and keys', 'Diesel price (trucking)', 'The weekly New England diesel average, once you add your EIA key.', LAY + ' › Trucking › Diesel price (on the ' + TN + ')', 'dieselBtn', 'diesel fuel price eia'],
    ['Live feeds and keys', 'Live planes', 'Planes in the sky around you. Needs your own planes relay address, set under Planes relay address.', LAY + ' › Live planes and ships', 'planesBtn', 'planes aircraft adsb relay'],
    ['Live feeds and keys', 'Live ships', 'Ships near the coast. Needs no key; zoom in near the water.', LAY + ' › Live planes and ships › Live ships', 'shipsBtn', 'ships boats ais'],
    ['Live feeds and keys', 'Getting the app on another phone', 'Install ObtainX, tap Add App, paste github.com/Spagz316/MapTHis316, tap Add, then Install. It then checks for updates on its own. Any Android phone works.', 'ObtainX app on the phone', '', 'install android obtainx share friend update app']];

  const CSS = `
  #helpBox { position:fixed; inset:0; z-index:3000; background:var(--bg, #fff); color:var(--ink, #202124); display:flex; flex-direction:column; }
  #helpBox[hidden] { display:none; }
  #helpBox .hh { display:flex; align-items:center; gap:8px; padding:10px 12px 8px; border-bottom:1px solid var(--line, #dadce0); }
  #helpBox .hh h2 { margin:0; font-size:19px; flex:1; }
  #helpBox .hh .x { width:40px; height:40px; border:0; background:none; font-size:26px; line-height:1; color:inherit; }
  #helpBox input { margin:8px 12px; padding:10px 12px; font-size:16px; border:1px solid var(--line, #dadce0); border-radius:10px; background:inherit; color:inherit; }
  #helpList { flex:1; overflow:auto; padding:0 12px 24px; -webkit-overflow-scrolling:touch; }
  #helpList h3 { margin:14px 0 6px; font-size:13px; text-transform:uppercase; letter-spacing:.04em; color:var(--muted, #5f6368); }
  #helpList .hc { border:1px solid var(--line, #dadce0); border-radius:12px; padding:10px 12px; margin:0 0 8px; }
  #helpList .hc b { display:block; font-size:16px; }
  #helpList .hc p { margin:4px 0 0; font-size:14.5px; line-height:1.4; }
  #helpList .hc .where { margin-top:6px; font-size:13.5px; color:var(--blue, #1a73e8); font-weight:600; }
  #helpList .hc button { margin-top:8px; min-height:34px; padding:0 14px; border:1px solid var(--blue, #1a73e8); border-radius:17px; background:none; color:var(--blue, #1a73e8); font-size:14px; }
  #helpList .none { margin:24px 4px; color:var(--muted, #5f6368); }
  .help-flash { outline:3px solid #f9ab00 !important; outline-offset:2px; animation:helpFlash .5s 5 alternate; }
  @keyframes helpFlash { from { outline-color:#f9ab00; } to { outline-color:transparent; } }`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'helpBtn';
  btn.innerHTML = 'Help<small class="mh">What each feature does and where to tap</small>';
  const clearBtn = document.getElementById('clear');
  clearBtn ? menu.insertBefore(btn, clearBtn) : menu.appendChild(btn);

  const box = document.createElement('div');
  box.id = 'helpBox'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Help');
  box.innerHTML = '<div class="hh"><h2>Help</h2><button type="button" class="x" aria-label="Close help">&times;</button></div><input type="search" id="helpQ" placeholder="Search, like hospitals or diesel" aria-label="Search help" autocomplete="off"><div id="helpList"></div>';
  document.body.appendChild(box);
  const list = box.querySelector('#helpList'), q = box.querySelector('#helpQ');

  // a card shows if it has no switch, or its switch is in this copy of the map
  const present = c => !c[4] || !!document.getElementById(c[4]);
  const words = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
  function render() {
    const terms = words(q.value), cards = C.filter(present).filter(c => { const hay = (c[0] + ' ' + c[1] + ' ' + c[2] + ' ' + c[3] + ' ' + c[5]).toLowerCase(); return terms.every(t => hay.includes(t) || (t.length > 3 && t.endsWith('s') && hay.includes(t.slice(0, -1)))); });
    if (terms.length) { const sc = c => terms.filter(t => c[1].toLowerCase().includes(t)).length; const order = [...new Set(cards.map(c => c[0]))].sort((x, y) => Math.max(...cards.filter(c => c[0] === y).map(sc)) - Math.max(...cards.filter(c => c[0] === x).map(sc))); cards.sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0]) || sc(y) - sc(x)); }
    let html = '', sec = '';
    cards.forEach((c, i) => {
      if (c[0] !== sec) { sec = c[0]; html += `<h3>${esc(sec)}</h3>`; }
      html += `<div class="hc"><b>${esc(c[1])}</b><p>${esc(c[2])}</p><p class="where">${esc(c[3])}</p>${c[4] ? `<button type="button" data-show="${esc(c[4])}">Show me</button>` : ''}</div>`;
    });
    list.innerHTML = html || '<p class="none">Nothing matches. Try another word, like map, trip or truck.</p>';
  }
  q.addEventListener('input', render);
  list.addEventListener('click', e => { const b = e.target.closest('button[data-show]'); if (b) showMe(b.dataset.show); });
  function open() { menu.hidden = true; const mb = document.getElementById('moreBtn'); if (mb) mb.setAttribute('aria-expanded', 'false'); q.value = ''; render(); box.hidden = false; list.scrollTop = 0; }
  function close() { box.hidden = true; }
  box.querySelector('.x').addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) close(); });
  btn.addEventListener('click', e => { e.stopPropagation(); open(); });

  function flash(el) {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('help-flash'); setTimeout(() => el.classList.remove('help-flash'), 2800);
  }
  function showMe(id) {
    const el = document.getElementById(id); close(); if (!el) return;
    const tools = document.getElementById('csTools');
    if (tools && getComputedStyle(tools).display !== 'none' && (el.closest('.dock') || el.closest('#menu'))) tools.click();
    if (el.closest('.lmenu')) {
      const lay = document.querySelector('.layers > button');
      if (lay && lay.getAttribute('aria-expanded') !== 'true') lay.click();
      const grp = el.closest('.lgrp'), head = grp && grp.querySelector('.lg-h');
      if (head && head.getAttribute('aria-expanded') !== 'true') head.click();
    } else if (el.closest('#menu')) {
      const mb = document.getElementById('moreBtn'); if (mb && menu.hidden) mb.click();
    }
    setTimeout(() => {
      if (el.hidden || el.offsetParent === null) { (app.toast || (() => { }))('That one isn\u2019t on this map. Switch maps under More \u203a Saved maps.', 3500); return; }
      flash(el);
    }, 250);
  }
  app.help = { open, close, showMe, cards: C };
})();
