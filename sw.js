// MapTHis316 offline helper: lets the page open with no signal, and shows map tiles you kept.
importScripts('mlt-isolate.js');   // keeps the /mltest/ copy's data apart; at the top of the website (the live app) it changes nothing
const SHELL = 'mapthis316-shell-v149', TILES = 'mapthis316-tiles';
// Build 145 (Download an Area, offline-areas.js): U.S. government map tiles you downloaded for an area live in their own
// storage, and are answered from it first (Topographic Map, Satellite Imagery and Federal Lands), so they show with no signal
const AREAS = 'mapthis316-areas', AREA_HOSTS = /^(basemap\.nationalmap\.gov|gis\.blm\.gov)$/;
// map libraries, kept in the repo since Dec 20 (security review: no outside CDN can change the code)
const LIBS = [
  './vendor/leaflet-1.9.4/dist/leaflet.css', './vendor/leaflet-1.9.4/dist/leaflet.js',
  './vendor/leaflet-1.9.4/dist/images/layers.png', './vendor/leaflet-1.9.4/dist/images/layers-2x.png',
  './vendor/leaflet-1.9.4/dist/images/marker-icon.png', './vendor/leaflet-1.9.4/dist/images/marker-icon-2x.png', './vendor/leaflet-1.9.4/dist/images/marker-shadow.png',
  './vendor/leaflet-geoman-2.20.9/dist/leaflet-geoman.css', './vendor/leaflet-geoman-2.20.9/dist/leaflet-geoman.js',
  './vendor/markercluster-1.5.3/dist/MarkerCluster.css', './vendor/markercluster-1.5.3/dist/leaflet.markercluster.js',
  './lib/topojson-client-3.1.0.min.js', './lib/jsQR-1.4.0.js', './lib/qrcode-generator-1.4.4.js',
  // MapLibre test (stage 1): the map engine, the PMTiles reader and the Leaflet-shaped layer over them
  './vendor/maplibre-gl-5.24.2/maplibre-gl.js', './vendor/maplibre-gl-5.24.2/maplibre-gl.css', './vendor/pmtiles-4.5.0/pmtiles.js', './ml-leaflet.js',
  // stage 2: tile filters (sea-blue water, red street names) worked out off the main thread
  './ml-pix-worker.js',
  // stage 3: drawing and editing shapes (in place of leaflet-geoman)
  './ml-draw.js'
];
const TILE_HOSTS = /(^|\.)(tile\.openstreetmap\.org|tile\.opentopomap\.org)$/;
const tileKey = url => url.replace(/\/\/[a-c]\./, '//');

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', './index.html', './bridges.js', './weight-bridges.js', './view-tools.js', './coords.js', './drive-aids.js', './fuel.js', './trucking-tools.js', './state-lines.js', './trip-log.js', './pin-groups.js', './icons.js', './stop-cards.js', './trip-planning.js', './places.js', './headsup.js', './planes.js', './ships.js', './backup.js', './crumbs.js', './saver.js', './clean-screen.js', './follow-me.js', './menu-groups.js', './trk-photo.js', './privacy.js', './one-menu.js', './img/truck-trk.webp', './menu-fit.js', './per-map.js', './fonts/fredoka-600.woff2', './activities.js', './measure.js', './heatmap.js', './grid.js', './land-nav.js', './elevation.js', './hillshade.js', './hospitals.js', './public-safety.js', './mile-markers.js', './cameras.js', './keyserver.js', './cameras/all.json', './zoom-buttons.js', './auto-switch.js', './live-timer.js', './dir-tidy.js', './dir-sheet.js', './explored.js', './units.js', './tz/us-zones.json', './nav.js', './live-wx.js', './route-menu.js', './waypoints.js', './talk.js', './stores.js', './help.js', './fun.js', './lat-lines.js', './screen-bar.js', './live-routes.js', './route-places.js', './mode-settings.js', './speed-box.js', './pill-top.js', './truck-style.js', './map-bases.js', './indoor.js', './trk-defaults.js', './gps-panel.js', './night-red.js', './backpacker.js', './lanes.js', './avoid-road.js', './faster-route.js', './dead-reckon.js', './my-limit.js', './switch-notes.js', './landscape.js', './workzones.js', './truck-parking.js', './whats-ahead.js', './park-spot.js', './traffic-cams.js', './mbta.js', './info-menu.js', './route-look.js', './sos.js', './mm/index.json', './speed-sound.js', './trip-odo.js', './categories.js', './search-outline.js', './county-lines.js', './saved-routes.js', './configure-map.js', './backtrack.js', './waypoint-proj.js', './land-layers.js', './crow-flies.js', './off-trail.js', './at-shelters.json', './azimuth.js', './pace-counter.js', './range-finder.js', './pin-drag.js', './wiki-guide.js', './places-hub.js', './us-states.json', './at-trail.json', './fire/ma.json', './loc-card.js', './offline-areas.js', './offline-route-worker.js', './offline-route.js', './pm-keep.js', './mlt-isolate.js', ...LIBS] /* Jan 1: mlt-isolate.js is the saved-data helper; with no signal and no kept copy the app couldn't read anything saved */).catch(() => { })).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mapthis316-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (new URL(e.request.url).pathname.includes('/mltest/')) return;   // MJ (Dec 30): the MapLibre test copy has its own offline helper and saved data; leave it alone
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // the page itself: newest copy when online, kept copy when not
  if (req.mode === 'navigate') {
    // cache: 'no-cache' asks GitHub Pages whether the page changed, so a new version shows right away, not up to 10 minutes later
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (!r.ok) return fetch(req); const copy = r.clone(); caches.open(SHELL).then(c => c.put('./index.html', copy)); return r; })
      .catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }
  // add-on files (Low Clearance Bridges US; compass, 2D/3D view and high-visibility colours; live coordinates): newest copy when online, kept copy when not
  if (url.origin === location.origin && /\/(mlt-isolate\.js|ml-leaflet\.js|pm-keep\.js|ml-draw\.js|ml-pix-worker\.js|loc-card\.js|offline-areas\.js|offline-route\.js|offline-route-worker\.js|public-safety\.js|live-routes\.js|route-places\.js|mode-settings\.js|speed-box\.js|pill-top\.js|truck-style\.js|map-bases\.js|indoor\.js|trk-defaults\.js|gps-panel\.js|night-red\.js|backpacker\.js|lanes\.js|avoid-road\.js|faster-route\.js|dead-reckon\.js|my-limit\.js|switch-notes\.js|landscape\.js|workzones\.js|truck-parking\.js|whats-ahead\.js|park-spot\.js|traffic-cams\.js|mbta\.js|info-menu\.js|route-look\.js|sos\.js|speed-sound\.js|trip-odo\.js|categories\.js|search-outline\.js|county-lines\.js|saved-routes\.js|configure-map\.js|backtrack\.js|waypoint-proj\.js|land-layers\.js|crow-flies\.js|off-trail\.js|at-shelters\.json|azimuth\.js|pace-counter\.js|range-finder\.js|pin-drag\.js|wiki-guide\.js|places-hub\.js|bridges\.js|weight-bridges\.js|view-tools\.js|coords\.js|drive-aids\.js|fuel\.js|trucking-tools\.js|state-lines\.js|trip-log\.js|pin-groups\.js|icons\.js|stop-cards\.js|trip-planning\.js|places\.js|headsup\.js|planes\.js|ships\.js|backup\.js|crumbs\.js|saver\.js|clean-screen\.js|follow-me\.js|menu-groups\.js|trk-photo\.js|privacy\.js|one-menu\.js|img\/truck-trk\.webp|menu-fit\.js|per-map\.js|fonts\/fredoka-600\.woff2|activities\.js|measure\.js|heatmap\.js|grid\.js|land-nav\.js|live-wx\.js|route-menu\.js|waypoints\.js|elevation\.js|hillshade\.js|hospitals\.js|mile-markers\.js|cameras\.js|keyserver\.js|cameras\/(?:all|index)\.json|zoom-buttons\.js|auto-switch\.js|live-timer\.js|dir-tidy\.js|dir-sheet\.js|explored\.js|units\.js|tz\/us-zones\.json|nav\.js|talk\.js|stores\.js|stores\/[a-z]+\.json|help\.js|fun\.js|lat-lines\.js|screen-bar\.js|mm\/(?:index|[A-Z]{2}|MA-[IR])\.json|us-states\.json|us-counties\.json|us-rail\.json|us-water\.json|at-trail\.json|fire\/ma\.json|low-clearance-bridges\.json|trk\/ne\.json)$/.test(url.pathname)) {
    // cache: 'no-cache' asks GitHub Pages whether the file changed, so a new version shows on the next open instead of up to 10 minutes later
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(req, copy)); } return r; })
      .catch(() => caches.match(req).then(r => r || Response.error())));
    return;
  }
  // map libraries: kept copy first (their folder names carry the version, so a kept copy is never stale)
  if ((url.origin === location.origin && /\/(vendor|lib)\//.test(url.pathname)) || url.hostname === 'unpkg.com' || url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
      return r;
    })));
    return;
  }
  // Build 145: downloaded area tiles first, then the network
  if (AREA_HOSTS.test(url.hostname) && /\/MapServer\/tile\//.test(url.pathname)) {
    e.respondWith(caches.open(AREAS).then(c => c.match(req.url, { ignoreVary: true })).catch(() => null).then(hit => hit || fetch(req)));
    return;
  }
  // map tiles kept for offline use
  if (TILE_HOSTS.test(url.hostname)) {
    e.respondWith(caches.open(TILES).then(c => c.match(tileKey(req.url))).then(hit => hit || fetch(req)));
  }
});
// Walkie-Talkie: tapping an "Incoming" notification brings the map back and opens Here Now
self.addEventListener('notificationclick', e => {
  const d = e.notification && e.notification.data;
  if (!d || d.mt316 !== 'talk-here') return;
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(x => 'focus' in x);
    if (c) { c.postMessage({ mt316: 'talk-here' }); return c.focus(); }
    return self.clients.openWindow ? self.clients.openWindow('./') : null;
  }));
});
