// MapTHis316 add-on: Help (MJ, Dec 18). A Help item in the More menu opens a search box and one short card per feature:
// what it does and exactly where to tap. Everything is in this file, so Help works with no signal. A card whose switch
// isn't in this copy of the map is left out; "Show Me" opens the right menu (and folded section) and flashes the switch.
(() => {
  const app = window.mapthis316;
  const menu = document.getElementById('menu');
  if (!app || !menu) return;
  const esc = app.esc || (s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  const LAY = 'Layers (top of the pill, top right)', MORE = 'Tools (three-line button, bottom left) \u203a More';
  const TN = 'New England Trucking Map', LN = 'Land Nav & Trails Map';
  // [section, title, what it does, where to tap, element id for Show me (optional), extra search words]
  // Sections and the cards in each show A to Z (MJ's rule), titles in Title Case.
  const C = [
    ['Getting Around', 'Finding Things on This Page', 'Type a word in the box above and the matching cards show. Tap Show Me on a card and the map opens the right menu and flashes the switch.', MORE + ' \u203a Settings \u203a Help & Suggestions', 'helpBtn', 'help manual instructions how suggestion idea problem email'],
    ['Getting Around', 'Going Back to an Older Version', 'Every version of the website is saved, so a change can be undone quickly. The Android app\u2019s older versions stay on its GitHub Releases page, which ObtainX reads. Android won\u2019t install an older version over a newer one: first tap Back Up My Map Data, then uninstall the app, install the older version and tap Restore from a Backup. Without the backup, uninstalling removes your saved places, logs and settings.', MORE + ' \u203a Files & Backup \u203a Back Up My Map Data', 'backupBtn', 'older version roll back downgrade undo update uninstall reinstall restore'],
    ['Getting Around', 'Layers Pause on Other Maps', 'Each map keeps its own layers. When you switch maps, the live feeds and layers you had on pause, so they stop downloading and save battery, and they come back on when you return to that map. Things about you or the phone keep going on every map: Screen & Battery, the speedometer and miles, the breadcrumb trail, driving alerts, geofence places and the Walkie-Talkie. Remember Live Feeds in Settings \u203a Screen & Battery still decides what is on when the app opens.', LAY, '', 'pause resume switch maps battery layers each map'],
    ['Getting Around', 'Map View and Map Style', 'Every switchable layer sits in sections you open with a tap, A to Z. Street, Satellite, Satellite + Labels and Terrain are in Map Style. Switches stay how you left them.', LAY, '', 'layers menu sections satellite terrain street style'],
    ['Getting Around', 'One Menu at a Time', 'Opening a menu closes the one that was open, so nothing is ever stuck underneath. Tap the map to close a menu, or use the phone\u2019s Back button or gesture, which closes the menu or box first before it leaves the map.', LAY, '', 'menu close back button stuck two menus overlap tap outside'],
    ['Getting Around', 'Tools and the More Menu', 'Drawing, measuring, recording and the More menu are in one A to Z list. Tap the three-line button to open it, and again (or the \u00d7) to put it away. The More menu opens in folded sections: Files & Backup, Places, Privacy, Settings, Share (and Trucking on the ' + TN + ').', 'Three-line button, bottom left, above the mode button', 'csTools', 'clean screen hidden buttons dock toolbar more menu'],
    ['Getting Around', 'Search', 'Finds your saved places first, by group, then any address. Tap a result to go there.', 'Search bar, bottom of the screen. The gold clock in it shows your recent searches.', 'q', 'address find place'],
    ['Getting Around', 'Recenter', 'Puts the blue dot on you and follows you again. The map finds you each time it opens. Tap it while it\u2019s following to turn live location off. While a route is running it goes back to the drive view.', 'Round target button, bottom right, under the speed box', 'locate', 'gps where am i blue dot follow show my location recentre'],
    ['Getting Around', 'Transportation Mode', 'Shows the way you\u2019re getting around: Bike, Car, Transit or Walk (Car or Truck on the ' + TN + '). Tap it to pick another; directions use it. The settings button beside each mode opens its own settings: bike type, hills and rough roads; the avoid switches; truck weight in pounds or kilos; transit changes and step-free routes.', 'Round button, bottom left, beside the search bar', 'mtMode', 'car truck walk bike transit mode vehicle'],
    ['Getting Around', 'Directions Arrow', 'With a place\u2019s card open, it opens that place\u2019s directions. Otherwise it asks where to: pick a place in the search and its directions open.', 'Green arrow, bottom right, beside the search bar', 'mtDirGo', 'directions route go arrow'],
    ['Getting Around', 'Directions', 'Tap any pin or place, then Directions. Routes show in a slim bar at the bottom with the big Start; drag it up for the turn list, route weather, and Route Overview, Save, Share As GPX and Share Route by Start. Open In sends the trip to Magic Earth or Apple Maps. Arrival times are in the local time where you\u2019ll be.', 'Tap a place \u203a Directions', '', 'navigate route go time zone arrival weather share open in magic earth apple'],
    ['Getting Around', 'Stops in Directions', 'Your waypoints and the destination sit in one list. Drag the \u2261 handle to change the order; the stop that ends up last is the destination. Every stop but the top one has an \u00d7 to take it out.', 'Directions, drag up, under My Position', '', 'waypoint stop reorder drag remove destination order'],
    ['Getting Around', 'Live-Traffic Routes', 'Routes that know about today\u2019s traffic, from HERE, with Mapbox as the backup. Each needs your own free key, typed on this phone only. With no key, routes work as before.', 'Directions, drag up, near the bottom above the credits', 'lrBtn', 'traffic here mapbox key live route faster'],
    ['Getting Around', 'Avoid Dirt Roads', 'Leaves unpaved roads out of car and truck routes where it can. If no way there avoids them all, the usual route shows with a note saying so.', 'Directions, drag up, beside Avoid Ferries', 'avDirt', 'dirt gravel unpaved road avoid'],
    ['Getting Around', 'Home and Work', 'Set Home and Work once, then one tap gives directions there. The pencil changes the place. Kept only on this phone.', 'The gold clock in the search bar', 'qHist', 'home work shortcut favorite'],
    ['Getting Around', 'Recent Routes', 'The routes you looked up, newest first. Tap one to go again, or Reverse to go back the other way through the same stops. Recent Searches is just below.', 'The gold clock in the search bar', 'qHist', 'recent history reverse back again route'],
    ['Getting Around', 'Resume Trip', 'If the page closes or reloads in the middle of a drive, the map offers Resume Trip when it opens again, for 12 hours.', 'Top of the map, after a reload', '', 'resume trip reload restart continue interrupted'],
    ['Getting Around', 'Turn-by-Turn Navigation', 'Tap Start in the directions bar: the map follows you, a banner shows the next turn, the phone\u2019s own voice calls the turns, and a new route is found if you leave this one. At a place with several entrances it takes the shortest way in, and you\u2019ve arrived once you\u2019re beside the place. Mute and Voice are at the bottom; Voice has Keep Screen On (on to start). On the website the turn calls stop while the screen is off or another app is open, since the browser pauses the map.', 'Directions \u203a Start', '', 'navigation voice mute turn by turn drive'],
    ['Getting Around', 'Compass and 3D', 'Compass turns the map with your heading; tap again for north up. 3D tilts the map. In 3D, twist two fingers to turn the map by hand; tap the compass to turn it back. While a route runs, the pill folds into the turn banner: tap the Layers tab there to open it.', 'The pill at the top middle: Layers, Compass, 3D', 'mtCompass', 'north heading tilt rotate twist turn'],
    ['Getting Around', 'Zoom Buttons and Recenter', 'The + and - buttons sit bottom right in one pill, above the speed box. This switch keeps them on screen on phones; off to start, since you can pinch to zoom. Recenter is its own round button and always shows.', MORE + ' \u203a Settings \u203a Screen & Battery \u203a Zoom Buttons', 'zoomBtnsBtn', 'plus minus zoom in out pinch recentre recenter center'],

    ['Getting Around', 'Map Credits', 'Who the map, imagery, weather and search data come from. The credits show for a few seconds at the bottom left when the map opens; satellite imagery and live traffic keep theirs while those layers are on.', 'Help \u203a Map Credits', '', 'credits attribution copyright license license openstreetmap esri', '<ul class="hc-cr"><li><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Map data &copy; OpenStreetMap contributors (ODbL)</a></li><li><a href="https://opentopomap.org/about" target="_blank" rel="noopener">Topo style &copy; OpenTopoMap (CC BY-SA), SRTM</a></li><li><a href="https://hiking.waymarkedtrails.org/help/legal" target="_blank" rel="noopener">Trails &copy; Waymarked Trails (CC BY-SA)</a></li><li><a href="https://www.esri.com/en-us/legal/terms/full-master-agreement" target="_blank" rel="noopener">Satellite imagery and hillshade: Esri, Maxar, Earthstar Geographics, HERE, Garmin, USGS, NASA and the GIS User Community</a></li><li><a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Elevation: Terrain Tiles (Mapzen, SRTM, USGS 3DEP and others)</a></li><li><a href="https://www.weather.gov/" target="_blank" rel="noopener">Radar and weather alerts: NOAA / National Weather Service</a></li><li><a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather forecast: Open-Meteo.com (CC BY 4.0)</a></li><li><a href="https://photon.komoot.io/" target="_blank" rel="noopener">Address search: Photon by komoot, OpenStreetMap data</a></li><li><a href="https://www.tomtom.com/" target="_blank" rel="noopener">Live traffic (with your key): &copy; TomTom or &copy; HERE</a></li><li><a href="https://leafletjs.com/" target="_blank" rel="noopener">Map engine: Leaflet</a></li></ul>'],
    ['Saved Maps', 'Auto Car/Truck Switch', 'Switches between Car and Truck by itself: Truck opens the ' + TN + ' with Truck directions and Truck Miles, Car goes back to My Map with Car Miles. Four ways, each off until you turn it on: Bluetooth Device and NFC Tag (in the Android app), QR Code (print a Truck and a Car code, then scan one with the Scan Code tool or the phone\u2019s camera) and Truck Yard (leaving your yard after a stop switches over).', MORE + ' \u203a Settings \u203a Auto Car/Truck Switch', 'autoSwBtn', 'automatic car truck mode switch bluetooth nfc tag qr code scan yard geofence miles'],
    ['Saved Maps', 'Saved Maps', 'Each map keeps its own pins and shapes: My Map, ' + TN + ', ' + LN + ' and Materials Suppliers. Tap the search bar and pick one under Saved Maps, or tap the colored map name at the top. Offline Maps is at the bottom of that list.', 'Search Bar \u203a Saved Maps', 'q', 'switch map trucking land nav trails suppliers pill'],
    ['Saved Maps', TN, 'The map for driving a truck. Only here: the Trucking section (truck routes, weight limits, low bridges, heads-up alerts, diesel price, vehicle size, Walkie-Talkie), Truck directions, driving hours and the trucking tools.', 'Search Bar \u203a Saved Maps \u203a ' + TN, 'q', 'truck trucking cdl driver'],
    ['Saved Maps', LN, 'The outdoors map: the Appalachian Trail with shelters, trailheads and water, hiking trails, elevation, grid and coordinates, in its own Land Nav & Trails section.', 'Search Bar \u203a Saved Maps \u203a ' + LN, 'q', 'at appalachian hiking shelters campsites springer katahdin land nav'],
    ['Saved Maps', 'Export and Import a File', 'Export asks what to make: a Backup for restoring on this app, or the map you\u2019re on as CSV, GeoJSON, GPX, KML (ATAK, Google Earth) or KMZ. Import brings in any of those map files.', MORE + ' \u203a Files & Backup', 'export', 'kml kmz gpx geojson csv file google earth import export'],
    ['Saved Maps', 'Back Up and Restore', 'Saves one file with your pins, logs, stop cards and settings. Keep it somewhere safe, and use Restore from a Backup on a new phone.', MORE + ' \u203a Files & Backup \u203a Export \u203a Backup', 'export', 'backup restore new phone save file'],
    ['Saved Maps', 'Offline Maps', 'Keeps the map tiles you look at, so they show with no signal.', 'Search Bar \u203a Saved Maps \u203a Offline Maps (at the bottom)', 'q', 'no signal download cache offline'],
    ['Saved Maps', 'Share My Location or This Spot', 'Sends a link to where you are, or to the spot in the middle of the map.', MORE + ' \u203a Share', 'shareMe', 'send link text'],
    ['Saved Maps', 'Clear Map', 'Removes every pin and shape from the map you\u2019re on. It asks first.', MORE + ' \u203a Files & Backup \u203a Clear Map', 'clear', 'delete everything erase'],
    ['Getting Around', 'Units', '\u00b0F or \u00b0C, miles or kilometers, 12-Hour or 24-Hour clock, for the whole map.', MORE + ' \u203a Settings \u203a Units', 'unitsBtn', 'metric imperial celsius fahrenheit km clock 24 hour'],

    ['Drawing', 'Point, Line and Area', 'Drop a pin, draw a line or outline an area. Pick the color first with Color.', 'Tools \u203a Point, Line or Area', 'tPoint', 'pin marker draw polygon shape color color'],
    ['Drawing', 'Clear Pins', 'Removes dropped pins, like one from a search, a shared link or pressing and holding the map. Your saved places stay.', 'Tools \u203a Clear Pins', 'tClearPins', 'remove dropped pin delete temporary pins clear'],
    ['Drawing', 'Edit and Delete', 'Edit lets you move or reshape. Delete removes the shapes you tap.', 'Tools \u203a Edit or Delete', 'tEdit', 'move reshape remove'],
    ['Drawing', 'Record', 'Records where you go with GPS, then saves it as a line. Keep the map open while recording. Your recordings are listed in Layers \u203a My Travels \u203a Activities.', 'Tools \u203a Record', 'tTrack', 'record track gps path activities'],
    ['Drawing', 'Corridor', 'Finds your pins along a route or line.', 'Tools \u203a Corridor', 'tCorr', 'along route nearby pins'],
    ['Drawing', 'Radius Circle', 'Draws a circle of any size around a point: tap a pin, a place you searched for, a spot you pressed and held, or your blue dot, then Radius.', 'Tap a place or your blue dot \u203a Radius', '', 'circle distance ring radius'],
    ['Drawing', 'Store Pins by State', 'Adds pins for a chain in a state. To find places near you by type, tap the search bar and pick one under Nearby.', MORE + ' \u203a Places \u203a Store Pins by State', 'brandBtn', 'stores brands nearby shops'],

    ['Screen & Battery', 'Bigger Map Text, Night Mode, High-Visibility Colors', 'Make labels easier to read, switch to dark colors at night, and use stronger colors while it\u2019s dark.', MORE + ' \u203a Settings \u203a Screen & Battery', 'bigText', 'text size dark mode night contrast'],
    ['Screen & Battery', 'Battery Saver', 'Shares one GPS between features, turns GPS down after 2 minutes parked, and refreshes live layers less often.', MORE + ' \u203a Settings \u203a Screen & Battery \u203a Battery Saver', 'saverBtn', 'battery power'],
    ['Screen & Battery', 'Clean Screen While Driving', 'Hides the buttons while you\u2019re moving so you only see the map. Tap the screen to peek.', MORE + ' \u203a Settings \u203a Screen & Battery \u203a Clean Screen While Driving', 'cleanDriveBtn', 'hide buttons driving clutter'],
    ['Screen & Battery', 'Keep Screen On and Background Tracking (App)', 'In the Android app, keeps the screen awake and keeps counting miles with the screen off.', MORE + ' \u203a Settings \u203a Screen & Battery', 'screenOnBtn', 'android app awake background'],

    ['Trip Planning', 'Trip Log', 'Logs each drive as business or personal, with monthly and yearly miles.', LAY + ' \u203a Trip Planning \u203a Trip Log', 'tpTripBtn', 'mileage log business personal irs csv start trip'],
    ['Trip Planning', 'Geofence Places', 'Put a ring around a spot you go to, like a dock, a yard or home, and the map notes when you arrive and leave. On the trucking map it can run a detention clock.', LAY + ' \u203a Trip Planning \u203a Geofence Places', 'geofBtn', 'arrive leave alert'],
    ['Trip Planning', 'Fuel Economy (MPG)', 'In the Fuel Range window: your last tank and average MPG, and Log Fill-Up. MPG also shows in the speed box once you log a fill-up. Truck and car keep separate logs.', LAY + ' \u203a Trip Planning \u203a Fuel Range', 'tpFuelBtn', 'mpg gas fill up gallons fuel economy'],
    ['Trip Planning', 'Fuel Range', 'Enter the fuel you have left and your miles per gallon, and a circle shows how far that reaches; the range shows in the speed box too. Fuel Economy (last tank, average, Log Fill-Up) is in the same window. Straight-line distance, not road miles. Every map but the ' + LN + '.', LAY + ' \u203a Trip Planning \u203a Fuel Range', 'tpFuelBtn', 'tank range'],
    ['Trip Planning', 'Stop Cards and Last Good Exit (Trucking)', 'Stop cards keep shipper and receiver notes. Last Good Exit warns you before a long stretch with no truck stop.', LAY + ' \u203a Trip Planning (on the ' + TN + ')', 'tpStopsBtn', 'shipper receiver exit'],
    ['Trip Planning', 'Truck Stops and Parking Ahead', 'The truck stops, service plazas and rest areas along the rest of your route, in order with the distance to each, or the nearest ones when you have no route. Tap one to see it on the map.', LAY + ' \u203a Trip Planning \u203a Truck Stops and Parking Ahead (on the ' + TN + ')', 'tpAheadBtn', 'truck stop parking rest area plaza ahead along route'],
    ['Privacy', 'App Lock', 'Set a PIN of 4 to 12 digits and the map asks for it when it opens and after you\u2019ve been away for the time you pick. Only a scrambled copy of the PIN is kept on the phone. After 5 wrong tries it waits 30 seconds. Forgot the PIN? The lock screen offers Panic Wipe, which erases everything so you can start over.', MORE + ' \u203a Privacy \u203a App Lock', 'appLockBtn', 'app lock pin passcode lock screen secure'],
    ['Privacy', 'Ghost Mode', 'One tap stops the map sharing your location with anyone: Share My Location, Share My Spot and sharing a route that starts where you are all stop until you turn it off.', MORE + ' \u203a Privacy \u203a Ghost Mode', 'ghostBtn', 'ghost mode hide location stop sharing private'],
    ['Privacy', 'Home Zones', 'Mark places like home or work. Your location is never shared while you\u2019re inside one, even with Ghost Mode off. Pick a small, medium or large circle, and add your spot or the middle of the map. They stay on this phone.', MORE + ' \u203a Privacy \u203a Home Zones', 'homeZonesBtn', 'home zones home work private area hide location'],
    ['Privacy', 'Locked Backups', 'When you pick Backup in Export you can add a passphrase. The backup file is then locked, and only that passphrase opens it when you restore. Leave it blank for a plain file. The passphrase is never kept, so it can\u2019t be recovered if you forget it.', MORE + ' \u203a Files & Backup \u203a Back Up My Map Data', 'backupBtn', 'encrypted backup passphrase password lock backup file restore'],
    ['Privacy', 'Panic Wipe', 'Press and hold for 3 seconds to erase everything this map keeps on the phone: places, trips, recordings, settings, keys and saved map pictures. It can\u2019t be undone, so back up first if you might want it back.', MORE + ' \u203a Privacy \u203a Panic Wipe', 'panicBtn', 'panic wipe erase everything delete all reset'],
    ['Privacy', 'Trip History Auto-Wipe', 'Pick 7, 30 or 90 days and trips, recordings, place visits and the breadcrumb trail older than that are erased by themselves. Off keeps everything until you delete it.', MORE + ' \u203a Privacy \u203a Trip History Auto-Wipe', 'autoWipeBtn', 'auto wipe delete history trips old erase automatically'],
    ['Trip Planning', 'Truck Driving Hours', 'A countdown of your driving hours.', LAY + ' \u203a Trip Planning \u203a Truck Driving Hours (on the ' + TN + ')', 'hosBtn', 'hos hours of service clock'],

    ['Driving', 'Speedometer', 'Your GPS speed, with the posted limit of the road you\u2019re on where OpenStreetMap lists it, and a GPS Strong, Weak or Lost label. It stands above Recenter: tap the tab at its top to fold it down to just the speed; open, it stacks your miles, MPG (once you log a fill-up) and fuel range. Hold and drag it anywhere and it lies flat there; drag it back above Recenter to stand it up. On My Map it also shows the weekly New England regular gas price, and on the New England Trucking Map diesel and regular; with the speedometer off they sit in one small pill in that corner.', LAY + ' \u203a Driving \u203a Speedometer', 'speedoBtn', 'speed mph limit fold gas diesel fuel price'],
    ['Driving', 'Weekly, Monthly and Yearly Miles', 'Counts the miles you drive from GPS: Truck Miles while the New England Trucking Map is open, Car Miles on the other maps, and All Driving for both. Standing still never counts: the phone has to show you rolling steadily for a few fixes in a row, heading somewhere. If miles were counted that you didn\u2019t drive, tap the miles and use Take Off Miles. If miles ever go down that you didn\u2019t take off, the miles box offers Bring Back Miles.', LAY + ' \u203a Driving \u203a Speedometer', 'speedoBtn', 'odometer miles parked drift take off correct reset truck miles car miles'],
    ['Driving', 'Speed Cameras', 'Speed, red-light and average-speed cameras from OpenStreetMap, saved in the map so they show with no signal. While it\u2019s on and your location is on, you get a beep, a banner and a spoken warning as you come up on one. Volunteers map these, so some are missing. My Map and the trucking map only.', LAY + ' \u203a Driving \u203a Speed Cameras', 'camerasBtn', 'speed camera red light enforcement warning'],
    ['Driving', 'Steep Downhill Warnings', 'When you pick a route, warns you before long steep downhill stretches on it. Off to start; turn it on here.', LAY + ' \u203a Driving \u203a Steep Downhill Warnings', 'gradeBtn', 'grade hill'],
    ['Driving', 'State Line Alert', 'Tells you when you cross into a new state. Works with no signal. Off to start; turn it on here.', LAY + ' \u203a Driving \u203a State Line Alert', 'stateAlertBtn', 'border state'],
    ['Driving', 'Interstate Mile Markers', 'Green mile marker signs with the state\u2019s shape on top, every state, loaded only for the area you are looking at.', LAY + ' \u203a Driving \u203a Interstate Mile Markers', 'mmBtn', 'mile marker mm interstate highway'],
    ['Driving', 'Miles Counter', 'Counts your miles this week, month and year. Tap it for resets.', 'Miles box, bottom right', 'odo', 'odometer mileage week month year'],

    ['Land Nav & Trails', 'Grid', 'Tap to switch: off, latitude and longitude lines, or the military grid (MGRS / US National Grid).', LAY + ' \u203a Land Nav & Trails \u203a Grid (on the ' + LN + ')', 'gridBtn', 'mgrs utm lat long coordinates grid'],
    ['Land Nav & Trails', 'Live and Center Coordinates', 'Shows your coordinates live, or the coordinates of the crosshair in the middle of the map.', LAY + ' \u203a Land Nav & Trails (on the ' + LN + ')', 'liveLLBtn', 'coordinates lat long crosshair'],
    ['Land Nav & Trails', 'Hiking Trails', 'Marked hiking and walking routes from OpenStreetMap.', LAY + ' \u203a Land Nav & Trails \u203a Hiking Trails (on the ' + LN + ')', 'trailsBtn', 'hike trail path'],
    ['Land Nav & Trails', 'Elevation', 'Turns the map into a topo map with contour lines and hill shading, and adds your elevation to the coordinates box.', LAY + ' \u203a Land Nav & Trails \u203a Elevation (on the ' + LN + ')', 'elevBtn', 'topo contour altitude height feet'],
    ['Land Nav & Trails', 'Forests and Reserves', 'Shades forests, parks and reserves.', LAY + ' \u203a Land Nav & Trails \u203a Forests and Reserves (on the ' + LN + ')', 'grnBtn', 'park forest green'],
    ['Land Nav & Trails', 'Appalachian Trail', 'The whole trail as a bold green line with trail miles, plus AT shelters and campsites, trailheads and water as their own switches.', LAY + ' \u203a Land Nav & Trails (on the ' + LN + ')', 'atLineBtn', 'at appalachian springer katahdin shelters water'],

    ['My Travels', 'Breadcrumb Trail', 'Records a line of where you go, on every map, while the map is open (Breadcrumb Trail Record is on at first). Breadcrumb Trail Show puts the line on the map, and Breadcrumb Trail Options shows the whole trail or clears it. It pauses while Ghost Mode is on and stays on this phone.', LAY + ' \u203a My Travels \u203a Breadcrumb Trail Options', 'crumbsBtn', 'breadcrumbs back track record'],
    ['My Travels', 'Activities', 'Your recordings from Tools \u203a Record, newest first: show one on the map, share it as a GPX file or delete it.', LAY + ' \u203a My Travels \u203a Activities', 'activitiesBtn', 'recordings recorded trips gpx activities'],
    ['My Travels', 'Explored Map', 'Greys the map over and clears it for good wherever you go. It always records where you go on every map, using the location the map already has, whether the switch is on or off: the switch only shows or hides the gray. Nothing is recorded while Ghost Mode is on or inside a Home Zone. Explored Map Options imports GPX files and exports what you\u2019ve uncovered. Kept only on this phone.', LAY + ' \u203a My Travels \u203a Explored Map', 'exploredBtn', 'fog of war game explored uncovered gpx'],

    ['Trucking', 'Truck Routes, Weight Limits, Low Bridges, No-Truck Roads', 'Shows roads and bridges that matter for a truck.', LAY + ' \u203a Trucking (on the ' + TN + ')', 'hgvBtn', 'hgv weight bridge clearance restriction'],
    ['Trucking', 'Low Clearance Bridges US', 'About 9,700 low bridges, colored by clearance. Tap one for the height.', LAY + ' \u203a Trucking \u203a Low Clearance Bridges US (on the ' + TN + ')', 'lcbBtn', 'bridge clearance height'],
    ['Trucking', 'Heads-Up Alerts and Truck Parking', 'A banner, a chime and a spoken warning about 2 miles before a low bridge lower than your truck, or a weigh station. Truck Parking shows where you can park.', LAY + ' \u203a Trucking (on the ' + TN + ')', 'headsUpBtn', 'alerts parking voice'],
    ['Trucking', 'Vehicle Size', 'Set your truck\u2019s height, weight and length so the truck layers fit it.', LAY + ' \u203a Trucking \u203a Vehicle Size (on the ' + TN + ')', 'vehLyrBtn', 'height weight length size'],
    ['Radios and Repeaters', 'Walkie-Talkie', 'Push-to-talk with other people on a channel, like a CB, or a private call. No account: you pick a call sign so people see who they\u2019re talking to. Works with a Bluetooth headset. Works on every map. Needs your own relay address, set in its Settings or under Walkie-Talkie Relay Address.', LAY + ' \u203a Radios and Repeaters \u203a Walkie-Talkie (every map)', 'talkBtn', 'walkie talkie cb radio push to talk ptt call sign channel bluetooth'],
    ['Radios and Repeaters', 'Walkie-Talkie Parrot Test', 'A radio check: hold to talk, let go, and your own words play back through your relay a moment later, so you hear yourself the way others do. Nobody else hears it. End Parrot Test takes you back to your channel.', 'Walkie-Talkie chip \u203a Channel \u203a Parrot Test (or Settings \u203a Test Audio)', '', 'parrot test radio check echo hear myself mic test test audio'],
    ['Radios and Repeaters', 'Walkie-Talkie Mic Level', 'Auto Mic Level lets the phone keep your voice even. Turn it off and Mic Gain sets your level from -6 to +18 dB, with a bar that moves while you talk: keep it out of the red. Noise Suppression cuts road noise; turn it off if you sound choppy.', 'Walkie-Talkie chip \u203a Settings', '', 'mic gain microphone level loud quiet auto mic level noise suppression'],
    ['Radios and Repeaters', 'Walkie-Talkie PTT Button', 'In the Android app, a headset, remote or push-to-talk button works press and hold: talk while you hold it. Button Mode switches to Tap to Talk. Set PTT Button learns any button you press. On the website, one press starts and the next stops. Bluetooth Button Talks has to be on.', 'Walkie-Talkie chip \u203a Settings \u203a Bluetooth Button Talks', '', 'ptt push to talk button bluetooth headset remote press and hold set ptt button'],
    ['Radios and Repeaters', 'Walkie-Talkie Channels 9 and 19', 'Channel 9 (Emergency) shows in red and Channel 19 (Truckers) in green. Channel 9 reaches other MapTHis316 drivers on it; it doesn\u2019t call 911.', 'Walkie-Talkie chip \u203a Channel', '', 'channel 9 emergency channel 19 truckers red green'],

    ['Discover', 'Open Now and 24-Hour Only', 'Shows only places that are open now, or open around the clock.', 'Search Bar \u203a Discover', 'openBtn', 'hours open'],
    ['Discover', 'POI Groups and Wikipedia Nearby', 'Group your pins, or see Wikipedia articles near you as black W dots. Tap a dot for its summary.', 'Search Bar \u203a Discover', 'pinGroupsBtn', 'wikipedia groups poi'],
    ['Discover', 'Fun Spots', 'Cartoon pins at famous fun places, like Area 51, the Florida gators and Amelia Earhart\u2019s possible landing spot, plus old Route 66 from Chicago to the Santa Monica pier. Tap one for its card and a surprise.', 'Search Bar \u203a Discover \u203a Fun Spots', 'funBtn', 'fun spots area 51 route 66 amelia earhart'],
    ['Discover', 'Saved Pins', 'Shows or hides the places you saved on this map. Zoomed out, nearby pins group into a bubble with a count.', 'Search Bar \u203a My Places \u203a Saved Pins (at the top)', 'savedPinsBtn', 'saved pins hide show bubbles'],
    ['Discover', 'Store Pins by State', 'One switch per brand (Dunkin\u2019, Home Depot) for New England, saved in the map so it works with no signal. On My Map and the ' + TN + '.', 'Search Bar \u203a Store Pins by State', 'storeDunkinBtn', 'stores dunkin home depot coffee hardware brand'],
    ['Public Safety', 'Hospitals', 'A red circle with a white H for each hospital, its grounds outlined in red up close. Zoomed out they group into bubbles with a count. Tap one for its address, phone number and directions.', LAY + ' \u203a Public Safety \u203a Hospitals', 'hospBtn', 'hospital emergency er medical'],
    ['Public Safety', 'Police Stations and Fire Departments', 'Blue badges for police stations and orange-red FD emblems for fire stations, from OpenStreetMap. Zoomed out they group into bubbles with a count. Tap one for its address, phone and directions. For an emergency, call 911.', LAY + ' \u203a Public Safety', 'policeBtn', 'police station fire department firehouse cops sheriff emergency'],
    ['Radios and Repeaters', 'Radio Repeaters', 'GMRS and ham radio repeaters near you.', LAY + ' \u203a Radios and Repeaters \u203a Radio Repeaters', 'radioBtn', 'radio repeaters ham gmrs'],
    ['Radios and Repeaters', 'Walkie-Talkie Relay Address', 'Where the Walkie-Talkie connects: paste the address of your relay. Typed on this phone only.', LAY + ' \u203a Radios and Repeaters \u203a Walkie-Talkie Relay Address', 'talkRelayBtn', 'relay address walkie talkie cloudflare'],
    ['Lines & Areas', 'Lines & Areas', 'Boundary lines (with a key right under the switch), latitude lines, railroad tracks and power lines.', LAY + ' \u203a Lines & Areas', 'bndBtn', 'boundary rail power lines key'],
    ['Lines & Areas', 'Land Areas', 'Cemeteries, golf courses, industrial land and landfills, and military land, each its own switch. Military land shows at any zoom: red shields that group into count bubbles when zoomed out, outlines up close.', LAY + ' \u203a Land Areas', 'milBtn', 'cemetery golf industrial landfill military base outlined areas'],
    ['Lines & Areas', 'Waterways', 'Lakes, ponds and reservoirs, each its own switch, plus Water in Sea Blue for the coast, rivers and streams.', LAY + ' \u203a Waterways', 'lakeBtn', 'lake pond reservoir water river sea blue'],
    ['Photography', 'Golden Hour', 'Shows the best light for photos: golden hour and blue hour for the day and place you pick, and where the sun is.', LAY + ' \u203a Photography \u203a Golden Hour', 'goldBtn', 'golden hour blue hour sunrise sunset photo light'],

    ['Live Feeds and Keys', 'Live Feeds That Need Your Own Key', 'Live Traffic needs a free TomTom or HERE key, 511 Traffic a free key from the state 511 site, Diesel Price a free U.S. EIA key, and Live Planes your own relay address. Each asks when you set it up, and keys stay on your phone only.', LAY + ' \u203a Traffic & Weather, Trucking, or Live Planes & Ships', 'trafKeyBtn', 'key api tomtom here eia 511 relay planes traffic diesel'],
    ['Live Feeds and Keys', 'Key Server Address', 'Paste the key server address you were given and live traffic, the diesel price and 511 work without keys of your own. Your own keys come first. Saved on this phone only.', LAY + ' \u203a Traffic & Weather \u203a Traffic \u203a Key Server Address (under 511)', 'keySrvBtn', 'key server keys proxy traffic diesel 511 friends beta'],
    ['Live Feeds and Keys', 'Live Traffic and 511', 'Traffic colors on the roads and 511 traffic reports.', LAY + ' \u203a Traffic & Weather', 'trafBtn', 'traffic 511 jams'],
    ['Live Feeds and Keys', 'Weather Radar', 'Radar needs no key; tap the radar chip at the top to play the last hour.', LAY + ' \u203a Traffic & Weather \u203a Weather Radar', 'radarBtn', 'rain radar weather'],
    ['Live Feeds and Keys', 'Diesel Price (Trucking)', 'The weekly New England diesel average, once you add your EIA key.', LAY + ' \u203a Trucking \u203a Diesel Price (on the ' + TN + ')', 'dieselBtn', 'diesel fuel price eia'],
    ['Live Feeds and Keys', 'Live Planes and Live Ships', 'Planes in the sky around you (needs your own planes relay address) and ships near the coast (no key; zoom in near the water). They turn off after 30 minutes unless you switch that off.', LAY + ' \u203a Live Planes & Ships', 'planesBtn', 'planes aircraft adsb relay ships boats ais'],
    ['Live Feeds and Keys', 'Getting the App on Another Phone', 'Install ObtainX, tap Add App, paste github.com/Spagz316/MapTHis316, tap Add, then Install. It then checks for updates on its own. Any Android phone works.', 'ObtainX app on the phone', '', 'install android obtainx share friend update app']];
  // A to Z: sections, then the cards in each section
  C.sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));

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
  #helpList .hc-cr { margin:6px 0 0; padding-left:18px; font-size:13.5px; line-height:1.45; }
  #helpList .hc .where { margin-top:6px; font-size:13.5px; color:var(--blue, #1a73e8); font-weight:600; }
  #helpList .hc button { margin-top:8px; min-height:34px; padding:0 14px; border:1px solid var(--blue, #1a73e8); border-radius:17px; background:none; color:var(--blue, #1a73e8); font-size:14px; }
  #helpBox .help-contact { margin:0; padding:10px 14px calc(12px + env(safe-area-inset-bottom)); border-top:1px solid var(--line, #dadce0); font-size:14px; color:var(--muted, #5f6368); }
  #helpBox .help-contact a { color:#1a73e8; }
  #helpBox .help-sug { display:flex; align-items:center; justify-content:center; gap:8px; width:100%; min-height:44px; margin:0 0 8px; border:0; border-radius:22px; background:#1a73e8; color:#fff; font:600 15px/1 system-ui, sans-serif; outline:2px solid #1a73e8; outline-offset:-2px; }
  body.dark #helpBox .help-sug { background:#8ab4f8; color:#202124; outline-color:#8ab4f8; }
  #helpList .none { margin:24px 4px; color:var(--muted, #5f6368); }
  .help-flash { outline:3px solid #f9ab00 !important; outline-offset:2px; animation:helpFlash .5s 5 alternate; }
  @keyframes helpFlash { from { outline-color:#f9ab00; } to { outline-color:transparent; } }`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'helpBtn';
  // the Help icon (Dec 21 check: Help was the one item in More with no picture)
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#1a73e8"/><path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.3 1-1.3 1.9v.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.3" fill="#fff"/></svg>Help & Suggestions<small class="mh">What each feature does and where to tap, and a button to send us an idea or a problem</small>';
  const clearBtn = document.getElementById('clear');
  clearBtn ? menu.insertBefore(btn, clearBtn) : menu.appendChild(btn);
  // MJ (Dec 19): the public contact address, on the Help page and behind Send a Suggestion
  // Build I-1 (MJ, Dec 23): Help and Suggestions are one Settings button, Help & Suggestions; the Help page has a Send a
  // Suggestion button at the bottom in place of the separate Suggestions row
  const CONTACT = 'panel.whale.pine@staycloaked.com';
  const sug = document.createElement('button');
  sug.type = 'button'; sug.id = 'suggestBtn'; sug.className = 'help-sug';
  sug.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M4 5h16v11H9l-5 4Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 9h8M8 12h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Send a Suggestion';
  sug.addEventListener('click', () => { location.href = `mailto:${CONTACT}?subject=${encodeURIComponent('MapTHis316 Suggestion')}`; });

  const box = document.createElement('div');
  box.id = 'helpBox'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Help');
  box.innerHTML = '<div class="hh"><h2>Help</h2><button type="button" class="x" aria-label="Close help">&times;</button></div><input type="search" id="helpQ" placeholder="Search, like hospitals or diesel" aria-label="Search help" autocomplete="off"><div id="helpList"></div><p class="help-contact">Contact: <a href="mailto:panel.whale.pine@staycloaked.com">panel.whale.pine@staycloaked.com</a></p>';
  document.body.appendChild(box);
  { const f = box.querySelector('.help-contact'); f.insertBefore(sug, f.firstChild); }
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
      html += `<div class="hc"><b>${esc(c[1])}</b><p>${esc(c[2])}</p>${c[6] || ''}<p class="where">${esc(c[3])}</p>${c[4] ? `<button type="button" data-show="${esc(c[4])}">Show Me</button>` : ''}</div>`;   // c[6]: fixed links written here (Map Credits), never user or fetched text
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
    if (tools && !document.body.classList.contains('cs-open') && getComputedStyle(tools).display !== 'none' && (el.closest('.dock') || el.closest('#trkTools') || el.closest('#menu'))) tools.click();
    if (el.closest('.lmenu')) {
      const lay = document.querySelector('.layers > button');
      if (lay && lay.getAttribute('aria-expanded') !== 'true') lay.click();
      const grp = el.closest('.lgrp'), head = grp && grp.querySelector('.lg-h');
      if (head && head.getAttribute('aria-expanded') !== 'true') head.click();
      if (el.dataset.lsub) { const fh = grp && grp.querySelector(`.lg-fold[data-lsub-h="${el.dataset.lsub}"]`); if (fh && fh.getAttribute('aria-expanded') !== 'true') fh.click(); }   // a drop-down inside the section
    } else if (el.closest('.mg-hb')) {   // Build I-1: a switch in the search pull-up (Saved Pins, Discover, Store Pins by State)
      const qb = document.getElementById('q'); if (qb) qb.focus();
      const k = el.closest('.mg-hb').dataset.host, fk = k === 'myplaces' ? 'places' : k;
      const fb = document.querySelector(`#results button[data-fold="${fk}"]`);
      if (fb && fb.getAttribute('aria-expanded') !== 'true') fb.click();
    } else if (el.closest('#menu')) {
      const mb = document.getElementById('moreBtn'); if (mb && menu.hidden) mb.click();
      const sec = el.closest('.mf-g'), sh = sec && sec.querySelector('.mf-h');   // the More menu's folded sections (menu-fit.js)
      if (sh && sh.getAttribute('aria-expanded') !== 'true') sh.click();
      const ss = el.closest('.mf-sub'), ssh = ss && ss.querySelector('.mf-sh');   // Screen & Battery inside Settings
      if (ssh && ss.querySelector('.mf-sb').hidden) ssh.click();
    }
    setTimeout(() => {
      if (el.hidden || el.offsetParent === null) { (app.toast || (() => { }))('That one isn\u2019t on this map. Switch maps from the search bar, under Saved Maps.', 3500); return; }
      flash(el); if (id === 'q') el.focus();   // the search bar opens its panel (Saved Maps, Nearby, My Places)
    }, 250);
  }
  app.help = { open, close, showMe, cards: C };
})();
