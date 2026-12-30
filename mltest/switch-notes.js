// MapTHis316 add-on: switch explanations (Build 132 tweak). Every switch in Layers and in More > Settings > Screen & Battery
// gets a short plain "micro explanation" under it, the same <small class="mh"> the other switches use. A switch that already
// has one keeps its own. Some switches rewrite their own words (Grid: Off / Lat-Long / MGRS, Clean Screen: On...), which
// would wipe the note, so each one is watched for that and the note goes straight back. Battery: no timers, no polling;
// the watchers only wake when a switch's own words change.
(() => {
  const NOTES = {
    // Layers
    atHeadsBtn: 'Where roads meet the Appalachian Trail, to get on or off it.',
    atLineBtn: 'The whole trail as a bold green line, with trail miles.',
    atStopsBtn: 'Shelters and campsites along the Appalachian Trail.',
    atWaterBtn: 'Springs and streams along the Appalachian Trail.',
    aziBtn: 'Lock a compass bearing, then the card says how far to turn left or right, with a thin line on the map.',   // Build 142
    // Build 142: Land Nav Tools (Land Nav & Trails Map)
    backtrackBtn: 'Leads you back along your breadcrumb trail: an arrow to the next point behind you (north is up) and the distance back to the start.',
    // Build 144 (Build F-1): Land Nav & Trails Map
    crowBtn: 'Tap the map to add points: a straight line through them, with the distance and direction to the next point as you walk. Works with no signal.',
    b511Btn: 'State 511 reports: crashes, closures and roadwork.',
    catsBtn: 'Make, rename or delete your own categories for saved places. Deleting one keeps its places in No Group.',
    groupByBtn: 'Tap to switch how My Places is sorted inside each category: Off, by state, or by state then town, from each place\u2019s address.',
    // Build 141: Configure Map (Map Style)
    cfgCycleBtn: 'Marked bike routes from Waymarked Trails, drawn over the map. Off to start; uses data only while on.',
    cfgHikeBtn: 'Marked hiking and walking routes from Waymarked Trails, drawn over the map. Off to start.',
    cfgMagBtn: 'Makes street names and small map details twice as big. Your pins, lines and buttons stay the same size.',
    cfgMtbBtn: 'Marked mountain bike trails from Waymarked Trails, drawn over the map. Off to start.',
    cfgOverBtn: 'Draws a second map style on top of yours. Pick the style, then slide to make it more see-through.',
    cfgUnderBtn: 'Shows a second map style under yours. Slide to make your map see-through so it shows.',
    camerasBtn: 'Speed and red-light cameras, with a spoken warning as you come up on one.',
    cntyBtn: 'Every US county border in orange dots, with county names when you zoom in. Loads only when you switch it on.',
    crumbsSpdBtn: 'Colors your breadcrumb trail by how fast you went: green slow, yellow medium, red fast.',
    ctrBtn: 'A crosshair in the middle of the map, with its coordinates.',
    dslStnBtn: 'Plain fuel stations that sell diesel, as grey D pins. Real truck stops keep the orange T.',
    fedLandsBtn: 'Shades land managed by federal agencies, like national forests and BLM land. Not exact property lines.',   // Build 144
    elevBtn: 'A topo map with contour lines and hill shading, plus your elevation.',
    geofBtn: 'Rings around spots you go to; the map notes when you arrive and leave.',
    gradeBtn: 'Warns you before long steep downhill stretches on your route.',
    gridBtn: 'Tap to switch: off, latitude and longitude lines, or the military grid (MGRS).',
    grnBtn: 'Shades forests, parks and nature reserves in green.',
    headsUpBtn: 'A chime and a banner about 2 miles before a low bridge or a weigh station.',
    headsUpVoiceBtn: 'Reads the heads-up alerts out loud.',
    heatBtn: 'Where you\u2019ve driven most glows warmer. Worked out on this phone only.',
    hgvBtn: 'Roads marked as truck routes.',
    hillBtn: 'Shaded hills and valleys over any map style.',
    lcbBtn: 'About 9,700 low bridges across the US, colored by clearance.',
    lparkBtn: 'Open truck spaces right now where states count them: green Plenty, amber Few, red Full. Grey P pins have no live count.',
    liveLLBtn: 'Your own coordinates, updating as you move.',
    liveTimerBtn: 'Planes, ships, traffic, 511, radar, work zones, traffic cameras and MBTA Transit turn themselves off after 30 minutes on, to save battery and data.',
    lowbBtn: 'Bridges lower than your vehicle show in red. Zoom in to see them.',
    mbtaBtn: 'Live Boston-area trains, buses and ferries in each line\u2019s colour, pointing the way they\u2019re going. Buses show when zoomed in. Tap one for where it\u2019s headed.',
    mbtaKeyBtn: 'Optional. Works without one at the MBTA\u2019s low free limit; your own free key, typed on this phone only, raises it.',
    mmBtn: 'Green mile marker signs on the interstates, for the area you\u2019re looking at.',
    mmRtBtn: 'Mile marker signs on US and state highways. Massachusetts uses MassDOT\u2019s own list.',
    paceBtn: 'Counts your paces from GPS as you walk, with Ranger Beads every 100 m. Shows or hides its card.',   // Build 142
    offTrailBtn: 'Beeps and buzzes when you go farther than a set distance from the nearest trail. Works only while the map is on screen.',   // Build 144
    notrBtn: 'Roads trucks aren\u2019t allowed on, in orange.',
    planesBtn: 'Planes in the sky around you. Needs your own planes relay address.',
    powerBtn: 'Big power lines and towers. Zoom in close to see them.',
    radarBtn: 'Rain and snow over the map. Tap the radar chip at the top to play the last hour.',
    railBtn: 'Railroad tracks. Zoom in close to see them.',
    rangerBtn: 'Park and forest ranger stations, as green ranger-hat badges. Tap one for its address and directions.',
    savedRoutesBtn: 'Shows or hides the routes you saved on this map. Tap a route to open its card. Nothing is deleted.',
    shipsBtn: 'Ships near the coast. Zoom in near the water.',
    speedoBtn: 'Your speed, with the posted limit of the road where it\u2019s known.',
    storePinsBtn: 'Shows or hides every store list you added, all at once. Nothing is deleted. Zoomed out, they group into badges in each store\u2019s color.',
    stateAlertBtn: 'Tells you when you cross into a new state. Works with no signal.',
    tparkBtn: 'Places where trucks can park.',
    tpExitBtn: 'Warns you before a long stretch with no truck stop.',
    tpFuelBtn: 'How far you can go on what\u2019s in the tank, and your MPG.',
    tpStopsBtn: 'Shipper and receiver notes for each stop.',
    trafBtn: 'Colors the roads by how fast traffic is moving.',
    trailsBtn: 'Marked hiking and walking routes.',
    usgsTopoBtn: 'Government topo map with contour lines, trails and place names (United States only).',   // Build 144
    // Build 141: the Wikipedia section in the search pull-up
    wprojBtn: 'Drops a pin a set bearing (degrees true) and distance from your location, the map center or a spot you tap, with its coordinates.',
    wikiGuideBtn: 'Adds a Travel Guide tab from Wikivoyage on towns and cities: things to see, eat and do.',
    wikiPicsBtn: 'Shows the article\u2019s small picture on Wikipedia cards. Off saves data.',
    wzBtn: 'Massachusetts road work now (solid orange) and planned this week (dashed). Tap one for the road, lanes and times.',
    wzKeyBtn: 'Your own free MassDOT key, typed on this phone only.',
    wtBtn: 'Roads and bridges with a weight limit, in red. Zoom in close to see them.',
    wlbBtn: 'Signs with the posted weight, axle and height limits on roads and bridges; red when your truck is over. Zoom in close to load them.',
    // More
    // Build 140: the Corridor panel's Corridor/Radius switch and its radius slider
    corrMode: 'Corridor finds places along a route or line. Radius finds them inside a circle around a spot you tap.',
    corrRad: 'Slide to make the circle bigger or smaller. Move Center picks a new spot.',
    placesHubBtn: 'Your categories, favorites, tracks, notes and map edits in one window, in tabs.',
    rangeBtn: 'Shades how far you can get on real roads in a set time or distance, then finds places inside that area.',
    // Screen & Battery
    bigText: 'Larger words on the map, easier to read while driving.',
    cleanDriveBtn: 'Hides the buttons while you\u2019re moving. Tap the screen to peek.',
    hivisBtn: 'Stronger colors at night, so roads and labels stand out.',
    saverBtn: 'Shares one GPS, turns it down when parked and refreshes live layers less often.'
  };
  const watched = new WeakSet();
  const hasNote = b => !!b.querySelector(':scope > .mh, :scope .mh');
  function note(b) {
    if (!b || hasNote(b)) return;
    const s = document.createElement('small'); s.className = 'mh sw-note'; s.textContent = NOTES[b.id];
    b.appendChild(s);
  }
  function wire(b) {
    if (!b || watched.has(b)) return;
    watched.add(b); note(b);
    new MutationObserver(() => note(b)).observe(b, { childList: true });
  }
  function all() { for (const id in NOTES) wire(document.getElementById(id)); }
  all();
  // add-ons that make their switch a little later (after a key is entered, or on a map switch) are picked up here: the
  // layers menu and the More menu are watched for new buttons only (not their words)
  const pick = muts => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) { if (NOTES[n.id]) wire(n); else if (n.querySelector) n.querySelectorAll('button[id]').forEach(x => { if (NOTES[x.id]) wire(x); }); } };
  for (const sel of ['.layers .lmenu', '#menu', '#mgHold']) { const el = document.querySelector(sel); if (el) new MutationObserver(pick).observe(el, { childList: true, subtree: true }); }
  document.addEventListener('mapthis316:map', all);
  const app = window.mapthis316; if (app) app.switchNotes = { NOTES, all };
})();
