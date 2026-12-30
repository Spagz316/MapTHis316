// MapTHis316 add-on: Info Menu (Build 134; MJ, Dec 23: "Info Menu, inside the Help & Suggestions button in More > Settings,
// not a menu of its own. Two parts. Layers and Keys: what each layer does, where its data comes from, which ones need a free
// key, and every key sign-up link in one place. How to Use the App: a plain-language guide to the whole app. Both in Title
// Case, alphabetized, one section open at a time.")
// - It sits at the top of the Help page (help.js) and folds: the two parts open one at a time, and inside each part one
//   section opens at a time. Help's search box finds these entries too.
// - Layers and Keys is built from the switches really in the Layers menu (and the search pull-up's Discover, My Places and
//   Store Pins by State), grouped the way the menu groups them, A to Z. A switch added later with no entry here still gets
//   one, from its own label and the short line under it, so nothing is ever missing.
// - Sign-up links are only the ones the app's own key boxes already use; where the app only names a web address in words
//   (TomTom, EIA), it is shown the same way, as words. No keys are ever shown here.
// Everything is in this file, so it works with no signal.
(() => {
  const app = window.mapthis316 || {};
  const box = document.getElementById('helpBox'), list = document.getElementById('helpList'), q = document.getElementById('helpQ');
  if (!box || !list || !q) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TN = 'New England Trucking Map', LN = 'Land Nav & Trails Map';
  const OSM = 'OpenStreetMap (free, made by volunteers)', PHONE = 'Worked out on this phone; nothing is sent anywhere.', YOURS = 'Your own, kept only on this phone.';
  const M_TRK = 'On the ' + TN + ' only.', M_MT = 'On My Map and the ' + TN + '.', M_LN = 'On the ' + LN + ' only.', M_ML = 'On My Map and the ' + LN + '.';

  // ---------- keys: each one, how to get it, and where to type it ----------
  // link: only addresses the app's own key boxes already use. web: an address the app names in words only.
  // need: a switch id the key belongs to; the key is listed only when that switch is in this copy of the map.
  const KEYS = {
    ct511: { name: 'CTroads (Connecticut 511)', for: '511 Traffic in Connecticut.', link: 'https://ctroads.org', how: 'Sign up on CTroads, then ask for a key on its Developers page.', where: 'Layers \u203a Traffic & Weather \u203a 511 Traffic (pick Connecticut)' },
    eia: { name: 'U.S. EIA', for: 'Diesel Price, and the gas price in the speed box.', web: 'eia.gov/opendata', how: 'Ask for a free key on the U.S. Energy Information Administration\u2019s open data page.', where: 'Layers \u203a Trucking \u203a Diesel Price (on the ' + TN + ')' },
    here: { name: 'HERE', for: 'Live Traffic (instead of TomTom) and Live-Traffic Routes.', link: 'https://platform.here.com/sign-up', web: 'developer.here.com', how: 'Sign up for a free HERE account and make a key. One HERE key works for both.', where: 'Layers \u203a Traffic & Weather \u203a Traffic Key, or Directions, drag up \u203a Live-Traffic Routes' },
    mapbox: { name: 'Mapbox', for: 'Live-Traffic Routes, as the backup when HERE can\u2019t answer (cars only).', link: 'https://account.mapbox.com/auth/signup/', how: 'Sign up for a free Mapbox account and copy your key.', where: 'Directions, drag up \u203a Live-Traffic Routes' },
    massdot: { name: 'MassDOT', for: 'Work Zones (Massachusetts road work). Without a key it tries MassDOT\u2019s open feed.', link: 'https://api-app.massdot-swzm.com/my-account', how: 'Make a free MassDOT account and copy your key.', where: 'Layers \u203a Traffic & Weather \u203a Work Zones Key' },
    // Build 134 (MBTA Transit, the other half of this build): listed once its switch is in the map
    mbta: { name: 'MBTA', for: 'MBTA Transit (Boston-area buses, subway and trains).', link: 'https://api-v3.mbta.com/portal', how: 'Sign up on the MBTA\u2019s developer portal and make a free key.', where: 'Layers › Transit › MBTA Key', need: 'mbta' },
    ne511: { name: 'New England 511', for: '511 Traffic in Maine, New Hampshire and Vermont, and Traffic Cameras (the same key does both).', link: 'https://newengland511.org', how: 'Sign up on New England 511, then ask for a key on its Developers page.', where: 'Layers \u203a Traffic & Weather \u203a 511 Traffic (pick Maine, New Hampshire or Vermont)' },
    openwaters: { name: 'Open Waters AIS (Optional)', for: 'Live Ships works without it; a free personal token gives a bigger area and more updates.', link: 'https://openwaters.io/ais/', how: 'Ask Open Waters AIS for a free personal token.', where: 'Layers \u203a Live Planes & Ships \u203a Ships Token (Optional)' },
    tomtom: { name: 'TomTom', for: 'Live Traffic (or use HERE instead).', web: 'developer.tomtom.com', how: 'Sign up for a free TomTom developer account and make a key.', where: 'Layers \u203a Traffic & Weather \u203a Traffic Key' } };
  // addresses you paste in: nothing to sign up for
  const ADDR = [
    { name: 'Key Server Address', for: 'Lets Live Traffic, 511, Work Zones and the diesel price work without keys of your own, if you were given one. Your own keys come first.', where: 'Layers \u203a Traffic & Weather \u203a Key Server Address' },
    { name: 'Planes Relay Address', for: 'Live Planes. A small relay on your own free Cloudflare account.', where: 'Layers \u203a Live Planes & Ships \u203a Planes Relay Address' },
    { name: 'Walkie-Talkie Relay Address', for: 'The Walkie-Talkie. A relay on your own free Cloudflare account.', where: 'Layers \u203a Radios and Repeaters \u203a Walkie-Talkie Relay Address' }];

  // ---------- layers: [switch id, group if the page doesn't say, title, what it shows, where the data comes from, keys, maps] ----------
  // 'base:street' and the like are the Map Style choices; 'mbta' is any switch whose id has mbta in it.
  const L = [
    ['open24Btn', 'Discover', '24-Hour Only', 'Shows only places open around the clock.', 'Opening hours listed in ' + OSM + '.'],
    ['funBtn', 'Discover', 'Fun Spots', 'Cartoon pins at famous fun places, like Area 51, plus old Route 66 with its landmarks.', 'The app\u2019s own list, built into the map, so it works with no signal.'],
    ['openBtn', 'Discover', 'Open Now', 'Search results and Nearby show only places open right now.', 'Opening hours listed in ' + OSM + '. ' + PHONE],
    ['pinGroupsBtn', 'Discover', 'POI Groups', 'Pick which groups of your saved places show on the map.', YOURS],
    ['wikiPicsBtn', 'Wikipedia', 'Article Pictures', 'Shows each article\u2019s small picture on its Wikipedia card. Off saves data.', 'Wikimedia\u2019s own picture server (free, no key).'],
    ['wikiGuideBtn', 'Wikipedia', 'Travel Guides', 'A Travel Guide tab from Wikivoyage on towns and cities: things to see, eat and do.', 'Wikivoyage and Wikidata (free, no key). Kept for the visit once opened.'],
    ['wikiBtn', 'Wikipedia', 'Wikipedia Nearby', 'Black W dots for Wikipedia articles about places near you. Tap one for its article card, with Read More for the whole article.', 'Wikipedia (free, no key). Kept for the visit once opened.'],

    ['mmBtn', 'Driving', 'Interstate Mile Markers', 'Green mile marker signs on the interstates, for the area you\u2019re looking at.', 'Built into the map from OpenStreetMap roads and posted markers; in Massachusetts, MassDOT\u2019s own milepost list (every 0.2 mile).', '', M_MT],
    ['speedoBtn', 'Driving', 'Speedometer', 'Your speed, with the posted limit of the road where it\u2019s known.', 'Your phone\u2019s GPS; speed limits from ' + OSM + '.'],
    ['camerasBtn', 'Driving', 'Speed Cameras', 'Speed and red-light cameras, with a spoken warning as you come up on one.', OSM + ', saved in the map so it works with no signal.', '', M_MT],
    ['stateAlertBtn', 'Driving', 'State Line Alert', 'Tells you when you cross into a new state.', 'US Census state outlines, built into the map; your phone\u2019s GPS.'],
    ['gradeBtn', 'Driving', 'Steep Downhill Warnings', 'Warns you before long steep downhill stretches on your route.', 'Heights along your route from Open-Meteo (free, no key).'],
    ['mmRtBtn', 'Driving', 'US and State Mile Markers', 'Mile marker signs on US and state highways, with the road\u2019s name on top. Zoom in to 11 or closer.', 'Massachusetts: MassDOT\u2019s own milepost list, built into the map (every half mile). Elsewhere: mile markers mapped in ' + OSM + ', kept on this phone once loaded.', '', M_MT],

    ['cemBtn', 'Land Areas', 'Cemeteries', 'Outlines cemeteries and graveyards in gray. Zoom in close.', OSM + '.'],
    ['golfBtn', 'Land Areas', 'Golf Courses', 'Outlines golf courses in green.', OSM + '.'],
    ['indoorBtn', 'Land Areas', 'Indoor Maps', 'Floor plans inside some malls, airports and hospitals, one floor at a time.', OSM + '.', '', 'Every map but the ' + LN + '.'],
    ['indBtn', 'Land Areas', 'Industrial Land and Landfills', 'Outlines factories, industrial parks and landfills in purple.', OSM + '.'],
    ['milBtn', 'Land Areas', 'Military Land', 'Bases and ranges: red shields that group into count bubbles when zoomed out, outlines up close.', OSM + '.'],

    ['backtrackBtn', 'Land Nav & Trails', 'Backtrack', 'Leads you back along your breadcrumb trail: an arrow to the next point behind you (north is up), its bearing and distance, and how far it is back to the start. Off at first.', 'Your breadcrumb trail and your phone\u2019s GPS. ' + PHONE, '', M_LN],   // Build 142
    ['atLineBtn', 'Land Nav & Trails', 'Appalachian Trail', 'The whole trail as a bold green line, with trail miles.', 'Built into the map from ' + OSM + '.', '', M_LN],
    ['atStopsBtn', 'Land Nav & Trails', 'AT Shelters and Campsites', 'Shelters and campsites along the Appalachian Trail, with about 290 shelters from a built-in list that show with no signal.', OSM + '; shelter list: Appalachian Trail Conservancy (2008), names and places only, built into the map.', '', M_LN],   // Build 144
    ['crowBtn', 'Land Nav & Trails', 'As the Crow Flies', 'Tap the map to add points: a straight line through them, with the distance and direction (degrees true) to the next point as you walk. Works with no signal.', PHONE, '', M_LN],   // Build 144
    ['fedLandsBtn', 'Land Nav & Trails', 'Federal Lands', 'Shades land managed by federal agencies, like national forests and BLM land, with a colour key. Not exact property lines.', 'Bureau of Land Management, Surface Management Agency map (U.S. government, free, no key).', '', M_LN],   // Build 144
    ['offTrailBtn', 'Land Nav & Trails', 'Off Trail Alert', 'Warns you with a banner, beep and buzz when you go farther than a set distance from the nearest trail. Only while the map is on screen.', OSM + ' paths and tracks near you, loaded once and kept on the phone; your phone\u2019s GPS.', '', M_LN],   // Build 144
    ['usgsTopoBtn', 'Land Nav & Trails', 'Topographic Map', 'The US government topo map with contour lines, trails and place names (United States only).', 'U.S. Geological Survey, The National Map (public domain, free, no key).', '', M_LN],   // Build 144
    ['atHeadsBtn', 'Land Nav & Trails', 'AT Trailheads', 'Where roads meet the Appalachian Trail, to get on or off it.', OSM + '.', '', M_LN],
    ['atWaterBtn', 'Land Nav & Trails', 'AT Water Sources', 'Springs and streams along the Appalachian Trail.', OSM + '.', '', M_LN],
    ['aziBtn', 'Land Nav & Trails', 'Azimuth', 'Lock a compass bearing (or type one) and follow it: how far to turn left or right, and a thin bearing line on the map. Declination only moves the line.', 'Your phone\u2019s compass, or GPS while you walk. ' + YOURS, '', M_LN],   // Build 142
    ['ctrBtn', 'Land Nav & Trails', 'Center Coordinates', 'A crosshair in the middle of the map, with its coordinates.', PHONE, '', M_LN],
    ['elevBtn', 'Land Nav & Trails', 'Elevation', 'A topo map with contour lines and hill shading, plus your elevation.', 'OpenTopoMap (free, built from OpenStreetMap and SRTM height data).', '', M_LN],
    ['grnBtn', 'Land Nav & Trails', 'Forests and Reserves', 'Shades forests, parks and nature reserves in green.', OSM + '.', '', M_LN],
    ['gridBtn', 'Land Nav & Trails', 'Grid', 'Tap to switch: off, latitude and longitude lines, or the military grid (MGRS).', PHONE, '', M_LN],
    ['trailsBtn', 'Land Nav & Trails', 'Hiking Trails', 'Marked hiking and walking routes.', 'Waymarked Trails, from ' + OSM + '.', '', M_LN],
    ['paceBtn', 'Land Nav & Trails', 'Pace Counter', 'Counts your paces from GPS with Ranger Beads (100 m and 1 km). Set your pace length or paces per 100 m. Keeps counting after a reload; Reset asks first.', 'Your phone\u2019s GPS. ' + YOURS, '', M_LN],   // Build 142
    ['wprojBtn', 'Land Nav & Trails', 'Waypoint Projection', 'Drops a pin a set bearing (degrees true) and distance from your location, the map center or a spot you tap, with its coordinates in your Live Coordinates format. Clear removes them.', PHONE, '', M_LN],   // Build 142
    ['liveLLBtn', 'Land Nav & Trails', 'Live Coordinates', 'Your own coordinates, updating as you move.', 'Your phone\u2019s GPS.', '', M_LN],

    ['bndBtn', 'Lines & Areas', 'Boundary Lines', 'State lines in purple with each part of the country lightly tinted, and county and city lines up close.', 'US Census outlines (us-atlas) for states; ' + OSM + ' for county and city lines.'],
    ['cntyBtn', 'Lines & Areas', 'County Lines', 'Every US county border in orange dots, with county names when you zoom in.', 'US Census Bureau county outlines (public domain), loaded only when switched on.'],
    ['latBtn', 'Lines & Areas', 'Equator, Tropics and Polar Circles', 'Thin gold dashed lines for the Equator, the two Tropics and the polar circles.', 'Fixed lines drawn on this phone.', '', 'On My Map and the ' + LN + '.'],
    ['powerBtn', 'Lines & Areas', 'Power Lines', 'Big power lines and towers. Zoom in close.', OSM + '.'],
    ['railBtn', 'Lines & Areas', 'Railroad Tracks', 'Railroad tracks. Zoom in close.', OSM + ' (main lines built into the map).'],

    ['planesBtn', 'Live Planes & Ships', 'Live Planes', 'Planes in the sky around you, updated every few seconds.', 'adsb.lol, with adsb.fi as the backup (free community feeds), through your own planes relay.', 'addr:Planes Relay Address'],
    ['planesSetBtn', 'Live Planes & Ships', 'Planes Relay Address', 'Where you paste your planes relay address. Saved on this phone only.', YOURS, 'addr:Planes Relay Address'],
    ['shipsBtn', 'Live Planes & Ships', 'Live Ships', 'Ships near the coast. Zoom in near the water.', 'Open Waters AIS (free for personal use). No key needed.', 'openwaters'],
    ['shipsSetBtn', 'Live Planes & Ships', 'Ships Token (Optional)', 'Where you paste an optional Open Waters token for a bigger area and more updates.', YOURS, 'openwaters'],

    // Build 141: Configure Map (a drop-down in Map Style)
    ['cfgCycleBtn', 'Map Style', 'Cycle Routes', 'Marked bike routes drawn over the map.', 'Waymarked Trails (free, CC BY-SA), from ' + OSM + '.', '', M_ML],
    ['cfgHikeBtn', 'Map Style', 'Hiking Routes', 'Marked hiking and walking routes drawn over the map.', 'Waymarked Trails (free, CC BY-SA), from ' + OSM + '.', '', M_ML],
    ['cfgMagBtn', 'Map Style', 'Map Magnifier', 'Street names and small map details twice as big; pins and buttons stay the same.', 'The map style you picked, drawn from one zoom level out. ' + PHONE],
    ['cfgMtbBtn', 'Map Style', 'MTB Routes', 'Marked mountain bike trails drawn over the map.', 'Waymarked Trails (free, CC BY-SA), from ' + OSM + '.', '', M_ML],
    ['cfgOverBtn', 'Map Style', 'Overlay Map', 'A second map style on top of yours, with a Transparency slider.', 'The same free map styles as Map Style (OpenStreetMap, Esri, OpenTopoMap).'],
    ['cfgUnderBtn', 'Map Style', 'Underlay Map', 'A second map style under yours; its slider makes your map see-through.', 'The same free map styles as Map Style (OpenStreetMap, Esri, OpenTopoMap).'],
    ['hillBtn', 'Map Style', 'Hillshade', 'Shaded hills and valleys over any map style.', 'Terrain Tiles (Mapzen, from SRTM and USGS height data); the shading is worked out on this phone.'],
    ['redStreetBtn', 'Map Style', 'Red Street Names at Night', 'Turns street names red at night, with the Truck style.', PHONE, '', M_TRK],
    ['base:satellite', 'Map Style', 'Satellite', 'Photos from above.', 'Esri imagery (Maxar, Earthstar Geographics and others).'],
    ['base:hybrid', 'Map Style', 'Satellite + Labels', 'Photos from above with road names, places and borders on top.', 'Esri imagery and labels.'],
    ['base:street', 'Map Style', 'Street', 'The everyday street map.', OSM + '.'],
    ['base:terrain', 'Map Style', 'Terrain', 'A topo map with contour lines.', 'OpenTopoMap (from OpenStreetMap and SRTM height data).'],
    ['truckStyleBtn', 'Map Style', 'Truck', 'Bold blue interstates, orange truck routes and faded side streets, light by day and dark at night.', 'Esri gray canvas map, with truck routes from ' + OSM + '.', '', M_TRK],

    ['savedPinsBtn', 'My Places', 'Saved Pins', 'Shows or hides the places you saved on this map.', YOURS],
    ['savedRoutesBtn', 'My Places', 'Show Saved Routes', 'Shows or hides the routes you saved on this map. Tap a route to open its card.', YOURS],
    ['catsBtn', 'My Places', 'My Categories', 'Your own categories for saved places: make, rename or delete them. Deleting one keeps its places in No Group.', YOURS],
    ['groupByBtn', 'My Places', 'Group By', 'Sorts My Places inside each category by state, or by state then town, from each place\u2019s address.', 'Each place\u2019s address; with no address, the state it sits in (outlines kept in the app). ' + YOURS],

    ['activitiesBtn', 'My Travels', 'Activities', 'Your recorded trips (Tools \u203a Record): show one, share it as a GPX file or delete it.', YOURS],
    ['crumbsSetBtn', 'My Travels', 'Breadcrumb Trail Options', 'Show the whole trail or clear it.', YOURS],
    ['crumbsRecBtn', 'My Travels', 'Breadcrumb Trail Record', 'Adds where you go on every map while the map is open.', 'Your phone\u2019s GPS. ' + YOURS],
    ['crumbsBtn', 'My Travels', 'Breadcrumb Trail Show', 'Shows or hides the purple line of where you\u2019ve been.', YOURS],
    ['crumbsSpdBtn', 'My Travels', 'Speed-Colored Tracks', 'Colours your breadcrumb trail by how fast you were going: green slow, yellow medium, red fast.', 'Your phone\u2019s GPS. ' + YOURS],   // Build 138
    ['tripOdoBtn', 'My Travels', 'Trip Odometer', 'Counts distance, moving time and speeds for a trip, by travel type.', 'Your phone\u2019s GPS. ' + YOURS],
    ['tripStatsBtn', 'My Travels', 'Trip Stats', 'The current or last trip, and your last 10 trips.', YOURS],
    ['exploredBtn', 'My Travels', 'Explored Map', 'Grays the map; where you go clears for good. It always records; the switch only shows or hides the gray.', 'Your phone\u2019s GPS. ' + YOURS],
    ['exploredSetBtn', 'My Travels', 'Explored Map Options', 'How much has been explored, and a way to start over.', YOURS],
    ['heatBtn', 'My Travels', 'Heat Map', 'Where you\u2019ve driven most glows warmer.', 'Your breadcrumb trail, Trip Log and recordings. ' + PHONE],

    ['goldBtn', 'Photography', 'Golden Hour', 'The best light for photos: golden hour and blue hour for a day and place, and where the sun is.', PHONE],

    ['fireBtn', 'Emergency Services', 'Fire Departments', 'Orange-red FD emblems. Tap one for its address and directions.', 'In Massachusetts, the state\u2019s own fire station list (MassGIS / MEMA), kept in the app so it works with no signal; elsewhere ' + OSM + '.', '', M_MT],
    ['hospBtn', 'Emergency Services', 'Hospitals', 'Red H pins, grounds outlined up close. Tap one for its address and phone.', OSM + '.', '', M_MT],
    ['policeBtn', 'Emergency Services', 'Police Stations', 'Blue badges. Tap one for its address and phone.', OSM + '.', '', M_MT],
    ['rangerBtn', 'Emergency Services', 'Ranger Stations', 'Green ranger-hat badges for park and forest ranger stations. Tap one for its address and directions.', OSM + '.', '', M_ML],

    ['radioBtn', 'Radios and Repeaters', 'Radio Repeaters', 'GMRS and ham radio repeaters near you. Check a current directory before you transmit.', OSM + ' (it lists only a few).'],
    ['talkBtn', 'Radios and Repeaters', 'Walkie-Talkie', 'Push to talk with others on a channel, like a CB.', 'Your own relay; nothing goes through anyone else\u2019s server.', 'addr:Walkie-Talkie Relay Address'],
    ['talkRelayBtn', 'Radios and Repeaters', 'Walkie-Talkie Relay Address', 'Where the Walkie-Talkie connects. Typed on this phone only.', YOURS, 'addr:Walkie-Talkie Relay Address'],

    ['storeDunkinBtn', 'Store Pins by State', 'Dunkin\u2019', 'Every Dunkin\u2019 in New England.', 'Built from ' + OSM + ' and saved in the map, so it works with no signal.', '', M_MT],
    ['storePinsBtn', 'Store Pins by State', 'Store Pins', 'Shows or hides every store list you added in Any Store in Any State, all at once. Nothing is deleted.', 'Your store lists, found in ' + OSM + ' when you added them.', '', 'On My Map only.'],
    ['storeHomeDepotBtn', 'Store Pins by State', 'Home Depot', 'Every Home Depot in New England.', 'Built from ' + OSM + ' and saved in the map, so it works with no signal.', '', M_MT],

    ['b511Btn', 'Traffic & Weather', '511 Traffic', 'State 511 reports: crashes, closures and roadwork. Massachusetts and Rhode Island link to their own 511 sites.', 'CTroads for Connecticut; New England 511 for Maine, New Hampshire and Vermont.', 'ct511 ne511'],
    ['keySrvBtn', 'Traffic & Weather', 'Key Server Address', 'Lets the live feeds work without keys of your own, if you were given an address.', 'The key server you were given.', 'addr:Key Server Address'],
    ['trafBtn', 'Traffic & Weather', 'Live Traffic', 'Colors the roads by how fast traffic is moving.', 'TomTom or HERE, on your own free key.', 'tomtom here'],
    ['tcamBtn', 'Traffic & Weather', 'Traffic Cameras', 'Road camera pictures; tap a camera pin to see its picture.', 'New England 511 (Maine, New Hampshire and Vermont).', 'ne511'],
    ['trafKeyBtn', 'Traffic & Weather', 'Traffic Key', 'Where you paste your TomTom or HERE key for Live Traffic.', YOURS, 'tomtom here'],
    ['radarBtn', 'Traffic & Weather', 'Weather Radar', 'Rain and snow over the map. Tap the radar chip at the top to play the last hour.', 'NOAA / National Weather Service. No key needed.'],
    ['wzBtn', 'Traffic & Weather', 'Work Zones', 'Massachusetts road work now (solid orange) and planned this week (dashed).', 'MassDOT.', 'massdot', M_MT],
    ['wzKeyBtn', 'Traffic & Weather', 'Work Zones Key', 'Where you paste your free MassDOT key.', YOURS, 'massdot', M_MT],
    ['mbtaKeyBtn', 'Transit', 'MBTA Key', 'Where you paste your free MBTA key, so the map can ask for updates more often.', YOURS, 'mbta', 'On My Map only.'],
    ['mbta', 'Transit', 'MBTA Transit', 'Live MBTA buses, subway and trains around Boston.', 'The MBTA (Massachusetts Bay Transportation Authority).', 'mbta', 'On My Map only.'],

    ['tpFuelBtn', 'Trip Planning', 'Fuel Range', 'How far you can go on what\u2019s in the tank, and your MPG.', 'Your own numbers. ' + PHONE, '', 'Every map but the ' + LN + '.'],
    ['geofBtn', 'Trip Planning', 'Geofence Places', 'Rings around spots you go to; the map notes when you arrive and leave.', 'Your phone\u2019s GPS. ' + YOURS, '', M_MT],
    ['tpExitBtn', 'Trip Planning', 'Last Good Exit', 'Warns you before a long stretch with no truck stop.', 'Truck stops from ' + OSM + '.', '', M_TRK],
    ['tpStopsBtn', 'Trip Planning', 'Stop Cards', 'Shipper and receiver notes for each stop.', YOURS, '', M_TRK],
    ['tpTripBtn', 'Trip Planning', 'Trip Log', 'Logs each drive as business or personal, with monthly and yearly miles.', 'Your phone\u2019s GPS. ' + YOURS, '', M_MT],
    ['hosBtn', 'Trip Planning', 'Truck Driving Hours', 'A countdown of your driving hours.', PHONE, '', M_TRK],
    ['tpAheadBtn', 'Trip Planning', 'Truck Stops and Parking Ahead', 'Truck stops, service plazas and rest areas along the rest of your route.', OSM + '.', '', M_TRK],

    ['dieselBtn', 'Trucking', 'Diesel Price', 'The weekly New England diesel average.', 'U.S. Energy Information Administration (EIA), on your own free key.', 'eia', M_TRK],
    ['headsUpBtn', 'Trucking', 'Heads-Up Alerts', 'A chime and a banner about 2 miles before a low bridge or a weigh station.', 'The app\u2019s own low bridge list; weigh stations from ' + OSM + '.', '', M_TRK],
    ['lowbBtn', 'Trucking', 'Low Bridges', 'Bridges lower than your vehicle show in red. Zoom in to see them.', 'Posted clearances from ' + OSM + ', checked against your Vehicle Size.', '', M_TRK],
    ['lcbBtn', 'Trucking', 'Low Clearance Bridges US', 'About 9,700 low bridges across the US, colored by clearance.', 'The app\u2019s own saved bridge list, downloaded the first time you switch it on.', '', M_TRK],
    ['notrBtn', 'Trucking', 'No-Truck Roads', 'Roads trucks aren\u2019t allowed on, in orange.', OSM + '.', '', M_TRK],
    ['headsUpVoiceBtn', 'Trucking', 'Speak Heads-Up Alerts', 'Reads the heads-up alerts out loud.', 'The phone\u2019s own voice.', '', M_TRK],
    ['tparkBtn', 'Trucking', 'Truck Parking', 'Places where trucks can park.', OSM + '.', '', M_TRK],
    ['lparkBtn', 'Trucking', 'Live Truck Parking', 'Open truck spaces right now where states count them; grey P pins have no live count.', 'State truck parking systems (TPIMS: Illinois, Kentucky, Minnesota; Ohio through a Key Server Address), and ' + OSM + ' where there\u2019s no live count.', 'addr:Key Server Address', M_TRK],
    ['dslStnBtn', 'Trucking', 'Diesel Stations', 'Plain fuel stations that sell diesel, as grey D pins.', OSM + '.', '', M_TRK],
    ['hgvBtn', 'Trucking', 'Truck Routes', 'Roads marked as truck routes.', OSM + '.', '', M_TRK],
    ['vehLyrBtn', 'Trucking', 'Vehicle Size', 'Your truck\u2019s height, weight and length, so the truck layers fit it.', YOURS, '', M_TRK],
    ['wtBtn', 'Trucking', 'Weight Limits', 'Roads and bridges with a weight limit, in red. Zoom in close.', OSM + '.', '', M_TRK],
    ['wlbBtn', 'Trucking', 'Weight Limits and Bridges', 'Signs with the posted weight, axle and height limits on roads and bridges; red when your truck is over.', OSM + ', checked against your Vehicle Size.', '', M_TRK],

    ['lakeBtn', 'Waterways', 'Lakes', 'Shades lakes in blue. Tap the shore for its name.', OSM + '.'],
    ['pondBtn', 'Waterways', 'Ponds', 'Shades ponds in teal. Zoom in close.', OSM + '.'],
    ['resBtn', 'Waterways', 'Reservoirs', 'Shades reservoirs, the lakes held back by a dam, in blue with a dashed edge.', OSM + '.'],
    ['waterBtn', 'Waterways', 'Water in Sea Blue', 'Rivers, streams, the coast and big lakes in a clear sea blue.', OSM + ' (the big ones built into the map).']];

  // ---------- How to Use the App: one short section per area, A to Z (from Help's own cards, so it stays true) ----------
  const USE = [
    ['Directions and Navigation', ['Tap any pin or place, then Directions. The route shows in a slim bar at the bottom with a big Start button.',
      'Drag the bar up for the turn list, Weather Along the Way, Save and Share.',
      'Tap Start for turn-by-turn: the map follows you, a banner shows the next turn and the phone\u2019s voice calls it out.',
      'The round button beside the search bar picks how you travel: Bike, Car, Transit or Walk (and Truck on the ' + TN + ').']],
    ['Driving', ['Layers \u203a Driving holds the Speedometer, Speed Cameras, State Line Alert, Steep Downhill Warnings, Interstate Mile Markers and US and State Mile Markers.',
      'The speed box sits above Recenter. Tap its tab to fold it; tap the miles for this week, month and year.',
      'Recenter, the round target at the bottom right, puts the blue dot back on you and follows you.']],
    ['Files and Backup', ['Tools \u203a More \u203a Files & Backup: Export makes a Backup or a map file (CSV, GeoJSON, GPX, KML or KMZ); Import brings one in.',
      'Back up before moving to a new phone, then use Restore from a Backup there.',
      'Clear Map removes every pin and shape from the map you\u2019re on. It asks first.']],
    ['Layers', ['Tap Layers at the top of the pill. Switches sit in sections, A to Z, and one section opens at a time.',
      'Each switch has a short line under it saying what it does. A section\u2019s heading shows how many of its switches are on.',
      'Each map keeps its own layers. Live feeds start off to save battery, and turn off by themselves after 30 minutes.',
      'Layers and Keys, in this Info Menu, says where each layer\u2019s data comes from and which need a free key.']],
    ['Maps', ['Each saved map keeps its own pins and shapes: My Map, the ' + TN + ', the ' + LN + ' and Materials Suppliers.',
      'Switch maps from the search bar under Saved Maps, or tap the colored map name at the top.',
      'Layers \u203a Map Style picks Street, Satellite, Satellite + Labels or Terrain (and Truck on the ' + TN + ').',
      'Offline Maps, at the bottom of Saved Maps, keeps the map pictures you look at so they show with no signal.']],
    ['Privacy', ['Tools \u203a More \u203a Privacy: App Lock (a PIN), Ghost Mode (stops all location sharing except SOS), Home Zones, Trip History Auto-Wipe and Panic Wipe.',
      'Panic Wipe erases everything the map keeps on the phone. It can\u2019t be undone, so back up first.',
      'Keys and addresses you type stay only on this phone.']],
    ['Saved Places and Pins', ['Press and hold the map, or tap a search result, to drop a pin. Tap it to save it, share it or get directions.',
      'Saved Pins (Search Bar \u203a My Places) shows or hides your saved places; zoomed out they group into count bubbles.',
      'POI Groups (Search Bar \u203a Discover) picks which groups of saved places show.',
      'Clear Pins in Tools removes dropped pins. Your saved places stay.']],
    ['Search', ['The search bar at the bottom finds your saved places first, then any address, ZIP code or coordinates, including the military grid.',
      'Three tabs at the top of the panel narrow it down: Nearby, Categories and Address.',
      'The gold clock in the search bar holds Home, Work, recent routes and recent searches.']],
    ['Settings', ['Tools \u203a More \u203a Settings holds Units, Screen & Battery, Auto Car/Truck Switch and Help & Suggestions.',
      'Screen & Battery: Night Mode, bigger text, Battery Saver, Clean Screen While Driving, the GPS Readout Panel, Zoom Buttons and Auto-Off After 30 Minutes.',
      'Help & Suggestions has this Info Menu, a card for every feature with Show Me, and Send a Suggestion.']],
    ['Tools', ['The three-line button at the bottom left opens Tools, A to Z: Point, Line and Area, Edit, Delete, Record, Corridor, Clear Pins and More.',
      'Pick a color first with Color. Record saves where you go as a line, listed in Layers \u203a My Travels \u203a Activities.',
      'Delete buttons are red, and anything that wipes everything asks first.']],
    ['Trip Planning', ['Layers \u203a Trip Planning: Fuel Range (with MPG), Geofence Places and Trip Log, plus the trucking items on the ' + TN + '.',
      'Trip Log logs each drive as business or personal, with monthly and yearly miles.']],
    ['Trucking', ['Open the ' + TN + ' from Saved Maps. It adds the Trucking section, Truck directions and the trucking tools.',
      'Set Vehicle Size so low bridges and weight limits fit your truck. Heads-Up Alerts warn about 2 miles before a low bridge or a weigh station.',
      'Truck Driving Hours, Stop Cards, Last Good Exit and Truck Stops and Parking Ahead sit in Layers \u203a Trip Planning.']],
    ['Walkie-Talkie', ['Layers \u203a Radios and Repeaters \u203a Walkie-Talkie: push to talk on a channel, like a CB. Pick a call sign; no account.',
      'It needs your own relay address (Walkie-Talkie Relay Address).',
      'Channel 9 is Emergency (it reaches other drivers, it doesn\u2019t call 911) and Channel 19 is Truckers.']]];

  const KEYS_SEC = 'Keys and Sign-Up Links';
  const az = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });

  // ---------- the switches really in the page, each with its entry ----------
  const SEARCH_GROUPS = { myplaces: 'My Places', discover: 'Discover', stores: 'Store Pins by State', wikipedia: 'Wikipedia' };
  const findEl = id => id.startsWith('base:') ? document.querySelector(`.lmenu button[data-base="${id.slice(5)}"]`)
    : id === 'mbta' ? (bs => bs.find(b => !/key|set/i.test(b.id)) || bs[0] || null)([...document.querySelectorAll('.lgrp button[id*="mbta" i], .lmenu button[id*="mbta" i]')]) : document.getElementById(id);
  const lab = el => [...el.childNodes].filter(n => !(n.classList && (n.classList.contains('aa') || n.classList.contains('mh') || n.classList.contains('lg-n'))) && n.nodeName !== 'svg').map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
  function groupOf(el, fallback) {
    const g = el.closest('.lgrp'), t = g && g.querySelector('.lg-t');
    if (t && t.textContent.trim()) return { name: t.textContent.trim(), search: !!(g.dataset.g && SEARCH_GROUPS[g.dataset.g]) || !!el.closest('#mgHold, #results, .mg-hb') };
    const h = el.closest('.mg-hb');
    if (h) return { name: SEARCH_GROUPS[h.dataset.host] || fallback, search: true };
    return { name: fallback, search: false };
  }
  // every switch button in the Layers menu groups and the search pull-up groups
  const allSwitches = () => [...document.querySelectorAll('.lgrp .lg-b > button, .mg-hb > button, .lmenu button[data-base]')].filter(b => !b.classList.contains('lg-fold'));
  function layerEntries() {
    const seen = new Set(), out = [];
    L.forEach(([id, g, t, w, d, k, m]) => {
      const el = findEl(id); if (!el || seen.has(el)) return; seen.add(el);
      const grp = groupOf(el, g);
      out.push({ id: el.id || '', key: id, group: grp.name, search: grp.search, t, w, d, k: k || '', m: m || '' });
    });
    allSwitches().forEach(el => {   // a switch added later with no entry above: its own label and micro explanation
      if (seen.has(el)) return; seen.add(el);
      const t = lab(el); if (!t) return;
      const mh = el.querySelector('.mh'), grp = groupOf(el, 'More');
      out.push({ id: el.id || '', key: el.id || t, group: grp.name, search: grp.search, t, w: mh ? mh.textContent.trim() : '', d: '', k: '', m: '', auto: true });
    });
    return out;
  }
  const keyOn = k => { const K = KEYS[k]; return K && (!K.need || !!findEl(K.need)); };
  function keyLine(e) {
    if (!e.k) return e.auto ? '' : 'No key needed.';
    const ks = e.k.split(' '), opt = ks.includes('openwaters');
    if (opt) return 'No key needed. A free Open Waters AIS token is optional: see ' + KEYS_SEC + '.';
    const keys = ks.filter(k => !k.startsWith('addr:') && keyOn(k)).map(k => KEYS[k].name.replace(/ \(.*\)$/, ''));
    const addr = ks.filter(k => k.startsWith('addr:')).map(k => k.slice(5));
    const parts = [];
    if (keys.length) parts.push('Needs your own free key from ' + keys.join(' or ') + '. Sign-up links: ' + KEYS_SEC + '.');
    if (addr.length) parts.push('Needs your own ' + addr.join(' or ') + ' (nothing to sign up for).');
    return parts.join(' ');
  }
  function keyCard(K) {
    const link = K.link ? `<a href="${esc(K.link)}" target="_blank" rel="noopener">${esc(K.link.replace(/^https:\/\//, '').replace(/\/$/, ''))}</a>` : '';
    const web = K.web && !(K.link && K.link.includes(K.web)) ? `<span class="im-web">${esc(K.web)}</span>` : '';
    return `<div class="im-e"><b>${esc(K.name)}</b><p>${esc(K.for)}</p><p class="im-k">${esc(K.how)}${link || web ? ' Sign up: ' : ''}${[link, web].filter(Boolean).join(' or ')}</p><p class="im-w">Type it in: ${esc(K.where)}</p></div>`;
  }
  function entryCard(e, path) {
    const where = e.search ? 'Search Bar \u203a ' + e.group : 'Layers \u203a ' + e.group;
    const kl = keyLine(e);
    return `<div class="im-e"><b>${esc(e.t)}</b>${path ? `<p class="im-path">${esc(path)}</p>` : ''}${e.w ? `<p>${esc(e.w)}</p>` : ''}${e.d ? `<p class="im-d"><span>Data From:</span> ${esc(e.d)}</p>` : ''}${kl ? `<p class="im-k"><span>Key:</span> ${esc(kl)}</p>` : ''}<p class="im-w">${esc(where)}${e.m ? ' \u00b7 ' + esc(e.m) : ''}</p>${e.id ? `<button type="button" data-show="${esc(e.id)}">Show Me</button>` : ''}</div>`;
  }
  // the sections of each part, A to Z: [name, html]
  function layerSections() {
    const ents = layerEntries(), by = new Map();
    ents.forEach(e => { if (!by.has(e.group)) by.set(e.group, []); by.get(e.group).push(e); });
    const secs = [...by.entries()].map(([g, es]) => [g, es.sort((a, b) => az(a.t, b.t)).map(e => entryCard(e)).join(''), es.length]);
    const ks = Object.keys(KEYS).filter(keyOn).map(k => KEYS[k]).sort((a, b) => az(a.name, b.name));
    secs.push([KEYS_SEC, `<p class="im-n">Each free key is your own: sign up once, then paste it in the box named under it. Keys stay only on this phone and are never part of the map\u2019s files, plain backups or shared links.</p>${ks.map(keyCard).join('')}<div class="im-sub">Addresses You Paste In (No Sign-Up)</div>${[...ADDR].sort((a, b) => az(a.name, b.name)).map(a => `<div class="im-e"><b>${esc(a.name)}</b><p>${esc(a.for)}</p><p class="im-w">Type it in: ${esc(a.where)}</p></div>`).join('')}`, ks.length + ADDR.length]);
    return secs.sort((a, b) => az(a[0], b[0]));
  }
  const useSections = () => USE.map(([n, ls]) => [n, `<ul class="im-ul">${ls.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`, 0]).sort((a, b) => az(a[0], b[0]));
  const PARTS = [{ id: 'use', name: 'How to Use the App', secs: useSections, icon: '<circle cx="12" cy="12" r="9.5" fill="#188038"/><path d="M8 8.5h8M8 12h8M8 15.5h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/>' },
    { id: 'layers', name: 'Layers and Keys', secs: layerSections, icon: '<path d="m12 3 9 5-9 5-9-5Z" fill="#1a73e8"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5" fill="none" stroke="#1a73e8" stroke-width="2" stroke-linejoin="round"/>' }]
    .sort((a, b) => az(a.name, b.name));

  // ---------- drawing it ----------
  const st = { part: '', sec: '' };   // one part, and one section in it, open at a time
  const CHEV = '<svg class="im-c" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m8 10 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function browseHtml() {
    return `<div class="im-title">Info Menu</div>` + PARTS.map(p => {
      const open = st.part === p.id, secs = open ? p.secs() : [];
      return `<div class="im-p" data-p="${p.id}"><button type="button" class="im-h" data-part="${p.id}" aria-expanded="${open}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${p.icon}</svg><span>${esc(p.name)}</span>${CHEV}</button>`
        + `<div class="im-b"${open ? '' : ' hidden'}>${secs.map(([n, html, c]) => { const so = st.sec === n; return `<div class="im-s"><button type="button" class="im-sh" data-sec="${esc(n)}" aria-expanded="${so}"><span>${esc(n)}</span>${c ? `<span class="im-cnt">${c}</span>` : ''}${CHEV}</button><div class="im-sb"${so ? '' : ' hidden'}>${so ? html : ''}</div></div>`; }).join('')}</div></div>`;
    }).join('');
  }
  const words = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
  const hit = (terms, hay) => { hay = hay.toLowerCase(); return terms.every(t => hay.includes(t) || (t.length > 3 && t.endsWith('s') && hay.includes(t.slice(0, -1)))); };
  function searchHtml(terms) {
    const out = [];
    USE.forEach(([n, ls]) => ls.forEach(l => { if (hit(terms, n + ' ' + l)) out.push([n, `<div class="im-e"><b>${esc(n)}</b><p class="im-path">How to Use the App</p><p>${esc(l)}</p></div>`]); }));
    layerEntries().forEach(e => { if (hit(terms, [e.t, e.w, e.d, e.group, e.m, e.k.split(' ').map(k => KEYS[k] ? KEYS[k].name + ' key' : k.replace('addr:', '')).join(' ')].join(' '))) out.push([e.t, entryCard(e, 'Layers and Keys \u203a ' + e.group)]); });
    Object.keys(KEYS).filter(keyOn).forEach(k => { const K = KEYS[k]; if (hit(terms, K.name + ' key sign up ' + K.for + ' ' + K.how)) out.push([K.name, keyCard(K).replace('</b>', `</b><p class="im-path">Layers and Keys \u203a ${esc(KEYS_SEC)}</p>`)]); });
    if (!out.length) return '';
    return `<div class="im-title">In the Info Menu</div>` + out.sort((a, b) => az(a[0], b[0])).map(x => x[1]).join('');
  }
  let painting = false;
  function paint() {
    painting = true;
    let el = list.querySelector('#infoMenu');
    const terms = words(q.value);
    if (!el) { el = document.createElement('div'); el.id = 'infoMenu'; }
    el.innerHTML = terms.length ? searchHtml(terms) : browseHtml();
    el.hidden = !el.innerHTML;
    el.dataset.mode = terms.length ? 'search' : 'browse';
    if (terms.length) { list.appendChild(el); const none = list.querySelector(':scope > .none'); if (none) none.hidden = !el.hidden; }   // after Help's cards
    else if (list.firstChild !== el) list.insertBefore(el, list.firstChild);   // at the top while browsing
    painting = false;
  }
  // Help redraws its list on open and on every search; put the Info Menu back each time
  new MutationObserver(() => { if (painting) return; const el = list.querySelector('#infoMenu'); if (!el || el.dataset.mode !== (words(q.value).length ? 'search' : 'browse')) paint(); }).observe(list, { childList: true });
  list.addEventListener('click', e => {
    const ph = e.target.closest('#infoMenu .im-h'), sh = e.target.closest('#infoMenu .im-sh');
    if (ph) { e.stopPropagation(); const id = ph.dataset.part; st.part = st.part === id ? '' : id; st.sec = ''; paint(); return; }
    if (sh) { e.stopPropagation(); const n = sh.dataset.sec; st.sec = st.sec === n ? '' : n; paint(); const b = list.querySelector(`#infoMenu .im-sh[aria-expanded="true"]`); if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); }
  });
  paint();

  const CSS = `
  #infoMenu { margin:10px 0 6px; }
  #infoMenu[hidden] { display:none; }
  #infoMenu .im-title { margin:14px 0 6px; font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; color:var(--muted, #5f6368); }
  #infoMenu .im-p { margin:0 0 8px; border:2px solid var(--blue, #1a73e8); border-radius:12px; overflow:hidden; background:var(--bg, #fff); }
  #infoMenu .im-h { display:flex; align-items:center; gap:10px; width:100%; min-height:46px; padding:8px 12px; border:0; background:none; color:var(--ink, #202124); font:700 16px/1.25 system-ui, sans-serif; text-align:left; }
  #infoMenu .im-h span { flex:1; }
  #infoMenu .im-c { flex:none; transition:transform .15s; }
  #infoMenu [aria-expanded="true"] > .im-c { transform:rotate(180deg); }
  #infoMenu .im-b { padding:0 10px 8px; }
  #infoMenu .im-b[hidden], #infoMenu .im-sb[hidden] { display:none; }
  #infoMenu .im-s { margin:6px 0 0; border:1px solid var(--blue, #1a73e8); border-radius:10px; }
  #infoMenu .im-sh { display:flex; align-items:center; gap:8px; width:100%; min-height:42px; padding:6px 10px; border:0; background:none; color:var(--ink, #202124); font:600 15px/1.25 system-ui, sans-serif; text-align:left; }
  #infoMenu .im-sh span:first-child { flex:1; }
  #infoMenu .im-cnt { min-width:22px; padding:1px 7px; border-radius:11px; background:#e8f0fe; color:#174ea6; font-size:12.5px; font-weight:700; text-align:center; }
  #infoMenu .im-sb { padding:0 8px 8px; }
  #infoMenu .im-e { border:1px solid var(--line, #dadce0); border-radius:10px; padding:8px 10px; margin:8px 0 0; background:var(--bg, #fff); color:var(--ink, #202124); }
  #infoMenu .im-e b { display:block; font-size:15.5px; }
  #infoMenu .im-e p { margin:4px 0 0; font-size:14px; line-height:1.4; }
  #infoMenu .im-e p span { font-weight:700; }
  #infoMenu .im-path { color:var(--muted, #5f6368); font-size:12.5px !important; }
  #infoMenu .im-w { color:#1a5bc4; font-weight:600; font-size:13px !important; }
  #infoMenu .im-web { font-weight:700; }
  #infoMenu a { color:#1a5bc4; font-weight:700; word-break:break-all; }
  #infoMenu .im-e button { margin-top:8px; min-height:34px; padding:0 14px; border:1px solid var(--blue, #1a73e8); border-radius:17px; background:none; color:#1a5bc4; font-size:14px; }
  #infoMenu .im-n { margin:8px 2px 0; font-size:13.5px; line-height:1.4; color:var(--muted, #5f6368); }
  #infoMenu .im-sub { margin:14px 2px 0; font-size:13px; font-weight:700; color:var(--muted, #5f6368); }
  #infoMenu .im-ul { margin:6px 0 2px; padding-left:20px; font-size:14px; line-height:1.45; color:var(--ink, #202124); }
  #infoMenu .im-ul li { margin:0 0 5px; }
  body.dark #infoMenu .im-p { border-color:#8ab4f8; }
  body.dark #infoMenu .im-s, body.dark #infoMenu .im-e button { border-color:#8ab4f8; }
  body.dark #infoMenu .im-w, body.dark #infoMenu a, body.dark #infoMenu .im-e button { color:#8ab4f8; }
  body.dark #infoMenu .im-cnt { background:#174ea6; color:#e8f0fe; }
  body.hivis #infoMenu .im-h, body.hivis #infoMenu .im-sh { color:#000; }
  body.dark.hivis #infoMenu .im-h, body.dark.hivis #infoMenu .im-sh { color:#fff; }`;
  const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);

  app.infoMenu = { paint, layerEntries, keys: KEYS, addresses: ADDR, use: USE, parts: () => PARTS.map(p => p.name), open(part, sec) { st.part = part || ''; st.sec = sec || ''; paint(); } };
})();
