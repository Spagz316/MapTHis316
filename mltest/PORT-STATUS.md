# MapLibre Port Status (Test Copy, Branch maplibre-test)

Stage 1 done on Dec 30, 2026; stages 2 and 3 on Dec 30 and 31; stage 4 (routing and navigation) on Dec 31. The app in `mltest/` now runs on **MapLibre GL JS 5.24.2** through
`ml-leaflet.js`, a layer that gives the app's ~120 add-on files the part of Leaflet 1.9.4 they use.
Leaflet, leaflet-geoman and markercluster are no longer loaded (their files stay in `vendor/` for now;
`leaflet.css` is still loaded because it styles the controls, pins and cards).

Words used below:

- **Working**: behaves like Leaflet, covered by `test-ml-stage1.mjs`.
- **Basic**: runs and does the main job; known gaps listed.
- **Stubbed**: answers without throwing, does nothing yet.
- **Not started**: not ported.

## How it fits together

| Part | How it is done |
| --- | --- |
| Zoom numbers | App zoom = MapLibre zoom + 1, so every zoom number means the same scale as in Leaflet (tested at 15). |
| Tile layers | Each `L.tileLayer` is a raster source and layer (256 px tiles, `{s}` expanded, `maxNativeZoom` = source max zoom). |
| Custom tile layers | `createTile` / `getTileUrl` overrides go through the `mlt://` protocol: the layer's own code makes the image or canvas. While it runs, the layer's `_tileZoom` is the zoom MapLibre asked for (Leaflet code reads the zoom from there). |
| Lines, shapes, dots | One GeoJSON source per pane, with fill, line and circle layers styled from each shape's Leaflet options. |
| Pins and cards | DOM elements (MapLibre markers) kept inside their pane, with Leaflet's class names, so the app's CSS still applies. |
| Panes | Real DOM elements inside the map; a pane's z-index orders its MapLibre layers, and hiding a pane hides them. |
| Layer looks (stage 2) | The app's CSS for tiles, panes and SVG paths is measured on a hidden copy of the element in a copy of its pane (getComputedStyle), so every existing rule keeps working: CSS filter functions become raster paint (brightness range, contrast, saturation, hue) or colour changes on lines; stroke, width, dash, opacity, line ends and `display:none` become line and fill paint; SVG filters (`url(#...)`) run on each tile's pixels in `ml-pix-worker.js`, off the main thread. Re-measured when the page's classes, inline style (`--hv`) or style sheets change; only layers whose look changed are redrawn. |
| Labels on vector maps | No glyph server: MapLibre draws the letters on the phone (TinySDF, system sans-serif). |

## Leaflet API

| Feature | Status | Notes |
| --- | --- | --- |
| `L.map`, `setView`, `fitBounds`, `getZoom`, `getCenter`, `getBounds`, `panTo`, `panBy`, `flyTo`, `zoomIn/Out` | Working | Same zoom scale; small moves animate, big jumps are instant, as in Leaflet. Stage 4: on a flat, north-up map `fitBounds` works out the zoom and the middle exactly as Leaflet does (the middle at the final, snapped zoom), so the whole trip and Route Overview land on the same spot as the live app (they were up to 180 m off at zoom 14 with the directions panel's padding). A move asked for while the drive view flattens (Route Overview's fit) carries the flattening on instead of stopping it halfway. |
| `project`, `unproject`, `latLngToContainerPoint`, `containerPointToLatLng`, `distance` | Working | Also right while turned and tilted. |
| `latLngToLayerPoint`, `containerPointToLayerPoint`, `getPixelOrigin` | Basic | Layer points equal container points (the map pane never moves). |
| Map events (`moveend`, `zoomend`, `click`, `contextmenu`, `move`, `dragstart`, `resize`, `layeradd`...) | Working | `click` gives `latlng`, `containerPoint`, `originalEvent`. Stage 4: a tap on a line that answers taps has that line as its target (`originalEvent.target`, a stand-in with the line's classes and `closest()`), as in Leaflet, so a tap on the other route's line picks it without also offering Avoid This Road. |
| `createPane`, `getPane`, pane z-index and `display:none` | Working | |
| `map.dragging`, `touchZoom`, `scrollWheelZoom`, `doubleClickZoom`, `boxZoom`, `keyboard` | Working | `touchZoom = 'center'` zooms around the middle (follow-me, drive view). |
| `map.locate`, `locationfound`, `locationerror` | Basic | Not checked against a moving GPS yet. |
| Spin and tilt (`getBearing`, `setBearing`, `getPitch`, `setPitch`, `resetNorth`) | Working | New. Two fingers turn and tilt; max tilt 60. |
| `L.tileLayer` | Working | Street, satellite, hybrid labels, terrain, topo, trails, Federal Lands. |
| `L.TileLayer.extend` (street `SavingTiles`, `AreaTiles`, `RadarTiles`) | Working | Street tiles still kept for offline through the old cache code. |
| `L.GridLayer.extend` (hillshade, heat map) | Working | Canvas tiles made by the app's own code. |
| Tile layer `className` and pane CSS (night darkening, High-Visibility and its strength slider, sea-blue water, Truck style day and night, red street names, dimmed hillshade at night) | Working | Stage 2, through the layer looks above. Sea-blue water and red street names are SVG filters run on the tile pixels (day water about 18 ms a tile, night water about 40 ms, in a worker). Raster paint can't make brightness above 1, so `brightness(1.3)` stays at 1 (contrast and colour still apply); `sepia` is close, not exact; `mix-blend-mode: multiply` on the hillshade pane isn't possible on WebGL rasters (it draws normally at its opacity). |
| Map Magnifier (`getTileSize` / `_getZoomForUrl` patches in configure-map.js) | Working | Stage 2. A layer that reports 512 px tiles becomes a 512 px MapLibre source: tiles from one zoom out, drawn twice as big; same switch, name and explanation. |
| `L.marker`, `L.divIcon`, `L.icon`, default icon | Working | Click, drag (`dragstart`, `drag`, `dragend`), `setLatLng`, `setIcon`, `getElement`. Stage 3: pins with `keyboard: false` are not buttons for screen readers (MapLibre made every pin one). |
| Marker stacking (lower pins on top), `zIndexOffset`, `riseOnHover`, `setZIndexOffset` | Working | Stage 2. Lower pins sit on top, also while the map is turned; worked out at whole zooms and degrees, so a pan costs nothing. Panes order pins by their z-index. |
| `L.polyline`, `L.polygon`, `L.rectangle`, `L.circle`, `L.circleMarker`, `L.geoJSON` | Working | Colour, weight, opacity, fill, dash. Circles in metres are 64-point polygons. |
| Path `className` CSS (colours, widths, dashes, line ends, opacity, `display:none`, attribute selectors like `path[stroke="#ffea00"]`) | Working | Stage 2, through the layer looks. CSS animations, `drop-shadow` and `filter: url()` on lines are not drawn. Canvas-renderer lines take only their pane's CSS, as in Leaflet. Flat line ends (`lineCap: 'butt'`) get their own map layer. |
| `getElement()` on lines and shapes | Basic | Stage 2: a stand-in element; its `classList` (add, remove, toggle, contains) feeds the CSS look, so `pg-hidden`, `sr-route` / `sr-off`, `red-bold` work. Other DOM calls answer harmlessly. |
| `L.canvas`, `L.svg` renderers | Basic | Accepted; their pane is used, the rest is ignored. |
| `L.layerGroup`, `L.featureGroup` | Working | Events pass up to the group as in Leaflet. |
| `L.markerClusterGroup` | Working | Stage 2. Count bubbles like markercluster 1.5.3: the app's own `iconCreateFunction` and CSS, `maxClusterRadius` (number or function), `disableClusteringAtZoom`, tap to zoom in (`zoomToBounds`), spiderfy for pins on one spot (legs, faded bubble), `clusterclick` and other `cluster*` events, `getVisibleParent`, `zoomToShowLayer`, `refreshClusters`, `singleMarkerMode`. Only bubbles and pins on screen are on the page (cap 1,500 per group); worked out on moveend, once per frame. 3,000 pins: first pass under 40 ms, a move under 30 ms in the test browser. No zoom animation of bubbles (they swap at the end of a zoom); `showCoverageOnHover` outline not drawn. |
| `bindPopup`, `L.popup`, `openPopup`, `closePopup`, `popupopen` / `popupclose` | Working | Leaflet's popup DOM (`.leaflet-popup-content`), tip, close button, closes on map tap, auto-pan. Stage 3 fix: the buttons on a card (Directions, Radius, Delete...) took no finger taps, because the map pane lets taps through to MapLibre and the card inherited that; the card now takes its own taps. |
| `bindPopup`, `L.popup`, `openPopup`, `closePopup`, `popupopen` / `popupclose` | Working | Leaflet's popup DOM (`.leaflet-popup-content`), tip, close button, closes on map tap, auto-pan. Stage 3: a card takes its own taps (before, a finger on a card button went through to the map and only closed the card). |
| Long press on the map (`contextmenu`) | Working | Stage 3. MapLibre passes on a contextmenu only after a mouse button press, so a finger's long press never reached the map; those now go to the map as in Leaflet, and on iPhones and iPads (Safari sends none) one is made after a still 600 ms press, like Leaflet's TapHold. No tap after it, no doubles with a phone's own. |
| Tooltips (`bindTooltip`) | Stubbed | Not used by the app today. |
| `L.control.zoom`, `L.control.scale`, attribution, `L.Control.extend` | Working | Leaflet corners and class names; every credit string kept (OpenStreetMap tested). |
| `L.DomUtil`, `L.DomEvent`, `L.Util`, `L.Browser`, `L.stamp`, `L.point`, `L.latLng`, `L.latLngBounds` | Working | `disableClickPropagation` stops the map from seeing taps on panels. |
| `L.imageOverlay` | Basic | Not used by the app today. |
| leaflet-geoman (`map.pm`, `layer.pm`, `L.PM`): draw, edit, delete, drag | Working | Stage 3 part A, in `ml-draw.js` (see Drawing below). |
| `map._rawPanBy`, `map._stop`, `_moving`, `_animatingZoom`, `_controlContainer` | Basic | Kept for the few files that use them. |

## View and the four maps

| Item | Status | Notes |
| --- | --- | --- |
| My Map, Land Nav & Trails Map, Materials map, Trucking Map | Working | All four open with zero page errors. Stage 2: every Layers switch shown on each map (My Map 34, Land Nav & Trails 25, Materials 24, Trucking 43, plus the ones that open a box) switched on and off with outside feeds mocked (Overpass, planes, work zones, MBTA, tiles): pins show, pin cards open on a tap, bubbles when zoomed out, no doubled pins or map layers after 10 moves, nothing left after off, zero page errors. Ships need their live stream, which the test can't give (stubbed: no ships drawn, no errors). |
| Compass in the top pill | Working | Turns with the map; a tap puts north up (in 3D, a second tap goes back to heading up). |
| 3D / 2D button | Working | 3D tilts to 53 (stage 4; was 60) and follows you with the drive camera; 2D flattens and turns north up. No CSS 3D stage any more. |
| Heading-up turning in 3D | Working | Stage 4: the drive camera (see Stage 4 below) turns smoothly between fixes. |
| Map styles: Street, Satellite, Satellite + Labels, Terrain | Working | |
| Map style: Truck | Working | Stage 2: warm base and stronger names by day, its own dark base at night (no colour flip), orange truck routes, Red Street Names at Night. |
| Protomaps (Test) | Working | Vector map from `tiles/new-england.pmtiles` (PMTiles 4.5.0). The file isn't in the repo yet: the choice says "Protomaps Test Map File Not Added Yet" and the map stays on Street. Tested with a tiny stand-in file: water, roads and place names draw. The host must answer byte-range requests (GitHub Pages does). |
| `getBounds()` while tilted | Working | Stage 2: capped at two screen half-diagonals round the middle while tilted, so features that fetch "what's on screen" ask for the near and middle distance, not the horizon. Count bubbles and pins use their own on-screen test, right to the far edge. |

## App add-on files

All files load and run with no page errors. Files with special Leaflet needs:

| File | Status | What's left |
| --- | --- | --- |
| view-tools.js | Working | Ported for spin and tilt; old CSS swipe and twist handlers sit out on MapLibre. High-visibility CSS filters on tiles have no effect (see tile filters). |
| explored.js | Working | The grey is one map layer (`L.mlFogLayer` in ml-leaflet.js, a MapLibre custom layer in the explored pane): a picture of the area in view plus a margin (at most 2048 px, the cleared paths cut out) and a plain grey everywhere past it, drawn together by one WebGL draw on every frame. Right while turned, tilted and moving, under labels, route lines and pins as in the live app. Redrawn after a move, and during a pinch, zoom or pan once the view leaves the picture's box or the zoom drifts by more than about half a step (at most once a frame and about 8 times a second; nothing redrawn while still). |
| heatmap.js, hillshade.js | Working | Through the `mlt://` protocol. |
| offline-areas.js | Basic | Saved-area tiles come from Cache Storage through the protocol; download flow not re-checked. |
| configure-map.js | Working | Overlay, underlay, route layers and Map Magnifier. |
| truck-style.js, county-lines.js, crumbs.js, index.html water and rail lines | Working | Canvas renderers become shared vector sources; the Truck style's day and night colours, orange truck routes and red street names come through the layer looks. |
| bridges.js, hospitals.js, mbta.js, pin-groups.js, public-safety.js, stores.js, traffic-cams.js, truck-parking.js, weight-bridges.js, workzones.js | Working | Count bubbles back (stage 2), with each file's own bubble colour. |
| index.html drawing, measure.js, crow-flies.js, pin-drag.js, saved-routes.js, pin-groups.js | Working | Stage 3 part A: through `ml-draw.js`; checked with finger taps against the live app in `test-ml-draw.mjs`. |
| avoid-road.js, waypoints.js | Working | Stage 3 part A: Avoid This Road from a tap on the route line, Avoided Roads (N) with its red Clear; waypoint pins added by a tap, reordered by their handle, removed by X (routing answers mocked in the test). |
| nav.js, route-*.js, live-routes.js, dead-reckon.js, whats-ahead.js, lanes.js, crumbs.js, speed limit sign | Working | Stage 4 (see below): `test-ml-nav.mjs`. |
| faster-route.js | Basic | Needs a HERE or Mapbox key on the phone, so not run in the tests; it uses no map calls of its own. |
| saver.js, offline-route.js, sw.js | Basic | sw.js keeps MapLibre, PMTiles and ml-leaflet.js; offline vector map file and glyph-free labels ready for stage 5. |
| All other files | Basic | Load and run; their pins, lines and cards use the layers above. Not checked one by one yet. |

## Phone Fixes (Dec 30, 2026)

Found on the iPhone in the test copy; checked in `test-ml-bugs1.mjs` (phone-like browser: DPR 3, mobile, touch, 393x660).

- **Pins and lines off the base map when zoomed out:** the Street map (and saved offline areas) build their tile
  address with Leaflet's `_getZoomForUrl()`, which reads the layer's `_tileZoom` (also through the Map Magnifier patch in
  configure-map.js). Leaflet only makes tiles at that zoom; MapLibre also asks for the in-between zooms while a pinch or
  zoom-out runs, so those places got tiles of the old zoom and the base map slid north-west of the pins and lines (300 px
  at a 1000 km scale) and stayed wrong in MapLibre's tile memory. Fixed in the `mlt://` protocol. The live app (Leaflet)
  doesn't do this.
- **Count bubbles gone after zooming back:** a bubble kept for a zoom failed to come back (TypeError) when that zoom was
  shown again, because the bubble's icon was stored over L.Marker's `_iconObj()` method. Fixed (stored as `_clIcon`).
- **High-Visibility at night:** no change. As in the live app, Night Mode (Auto / Always Dark / Always Light) makes the
  map dark; High-Visibility Colors at Night only adds its stronger look while the map is dark.
- **Search box X:** MJ (Dec 30): with words in the box the X clears them and the list and keyboard stay; with the box empty it closes them. Same change went live (v147).
- **Explored Map cover in blocks while pinching:** the grey was two map layers: a canvas picture round the view and a grey
  sheet (a GeoJSON polygon with a hole for the picture) past it. After every pinch, zoom or pan the picture moved at once but
  the sheet's hole only followed when MapLibre's worker had rebuilt it, a few frames later (longer on a phone). In between,
  the screen showed dark blocks where both were drawn (measured in the test browser: 69% of the map twice as dark for
  about 230 ms after each pinch) or bare blocks where neither was, with edges straight across the screen, day and night.
  Fixed: the cover is now one MapLibre custom layer that draws the picture and the grey past it in one WebGL draw, and
  takes a new picture, its box and the grey's colour in the same frame, so the two can't come apart. The picture is also
  redrawn during a long gesture (see explored.js above), so the cleared paths keep showing past the old box. Checked
  frame by frame in `test-ml-explored.mjs`. The live app doesn't do this: it hides the cover while the fingers are on the
  glass (since MJ's Dec 21 shadow fix) and draws it again when they lift. Seen in both apps and not changed: while zooming
  out, the map's own background shows where the new zoom's tiles haven't come in yet; in the test copy the cover stays over it.

## Drawing (Stage 3 Part A, Dec 31, 2026)

`ml-draw.js` (loaded right after `ml-leaflet.js`, kept by the offline helper) gives the app the part of leaflet-geoman 2.20.9 it uses.

| Item | Status | Notes |
| --- | --- | --- |
| Point, Line, Area (the tools bar) | Working | Tap to add points. A line finishes on a tap on its last point (any of its points, as in geoman), an area on a tap on its first corner, or with Finish; Undo takes the last point back; Cancel and Escape stop. Each point being drawn is a 36 px handle. While drawing, a tap on a place adds a point instead of opening its card (as in geoman), and the map's double-tap zoom never starts on a drawn point, so a quick tap on the last point finishes the line. The colour picked is used, red drawn bolder. |
| Rectangle, Circle, CircleMarker draw modes | Basic | Two taps (corner and corner, middle and edge). The app doesn't use them; there for completeness. |
| Edit | Working | 36 px handles on every corner, small handles between corners (drag or tap one to add a corner), press and hold a corner (or right-click it) to take it out: it turns red at 0.6 s and comes out when the finger lifts (a line keeps 2, an area 3). Circles: a middle handle moves, an edge handle resizes. Pins drag. A finger on a line or area (not a handle) drags the whole shape, as in geoman's edit mode; anywhere else the map pans as usual. Snapping on, 20 px, as in geoman: to another place's point first, else to the nearest spot on its edge (lines, areas and radius circles). Handles follow the finger themselves, so MapLibre's pan, double-tap zoom and one-finger zoom never start on one. |
| Delete | Working | A tap on a place deletes it, no card opens; cards come back when Delete is switched off. The dropped pin keeps its own delete. |
| Drag mode (`enableGlobalDragMode`) | Basic | Works the same way as edit's whole-shape drag; the app has no button for it. |
| Events | Working | `pm:drawstart`, `pm:drawend`, `pm:create`, `pm:remove`, `pm:globaldrawmodetoggled`, `pm:globaleditmodetoggled`, `pm:globalremovalmodetoggled`, `pm:globaldragmodetoggled`, and on the shape `pm:edit`, `pm:update`, `pm:change`, `pm:dragstart`, `pm:drag`, `pm:dragend`, `pm:markerdragstart`, `pm:markerdrag`, `pm:markerdragend`, `pm:vertexadded`, `pm:vertexremoved`, `pm:enable`, `pm:disable`. |
| Which places the modes touch | Different on purpose | Edit, Delete and Drag act on the places in the app's drawing group (`setGlobalOptions({ layerGroup })`, your saved places, routes, circles) and skip `pmIgnore`. Geoman also took any other shape on the map not marked `pmIgnore`; none of the app's layers needs that, and this keeps layer pins and route lines safe from Delete. |
| Long imported tracks | Basic | Over 1,000 points: no corner handles (the shape still drags whole); over 300 points: no between-corner handles. Geoman put a handle on every point, which was slow in the live app too. |
| Not ported | | Cut, Rotate and Text modes (the app doesn't use them), self-intersection checks (geoman's default allows them), geoman's toolbar (the app has its own). An area squashed flat (all its corners on one line) can't be picked by a tap on the map; open it from My Places in the search panel instead. |
| Route dragging | Not in the live app | The live app has no dragging of the route line or its stops on the map; stops are reordered by their handle in the stop list (checked above). |
## Stage 3 Part B: Toolbars and Menus (Dec 31, 2026)

Every toolbar, menu, panel and pill on all four maps opened side by side with the live app (`test-ml-menus.mjs`): the
bottom bar (Tools, mode, search, directions, Recenter), the Tools column and its colours, the trucking tools, More with
each section and settings page (Screen & Battery, Privacy, Units, Help and its Info Menu...), Layers with each group and
Configure Map, the search pull-up (tabs, history), the mode list, the directions panel, the top pill, speed box, GPS
Readout Panel, SOS chip, zoom buttons and scale bars. Upright and sideways, Bigger Map Text on and off, day and night.

| Item | Status | Notes |
| --- | --- | --- |
| Toolbars, menus, panels and pills | Working | Same buttons in the same places as the live app (within 4 px), nothing over them (no MapLibre canvas or credit line), one menu at a time, same colours and blue trim day and night, also sideways and with Bigger Map Text off. Zero page errors. The Layers menu's Map Style is taller by the Protomaps (Test) entry (copy only). |
| Every menu button | Working | 190 to 290 taps on each map (100 to 140 menu buttons, the rest inside the boxes and settings pages they open), like a finger: Tools, colours, More and each settings page's own buttons, Layers switches, search pull-up, mode list, directions panel, history. Zero page errors; the same box opens and the same menus stay open as in the live app. |
| Layers menu, top pill, cards, credits, scale bar | Working | maplibre-gl.css set the map box to 12px/20px, so these sat 2 px taller per line than in the live app; back to Leaflet's 12px/1.5. |
| Pin cards and their buttons | Working | Fixed: a finger on Directions, Save, Radius, Share, Geofence, Copy, All Formats or Location Card went through to the map and only closed the card. |
| Dropped pin by long press | Working | Fixed on phones (see Long press above). |
| Base maps from Layers, Configure Map overlay and underlay with transparency | Working | Checked by pixel colour with coloured test tiles: Street, Satellite, Terrain, underlay Satellite at 50% and 80%, overlay Terrain at 50%, all match the live app. |
| per-map.js, map switching from the Saved Maps pills | Working | Each map's switches pause and come back as in the live app; the right base map and tools on each map. |
| clean-screen.js, menu-fit.js, one-menu.js, screen-bar.js, zoom-buttons.js, follow-me.js, coords.js, SOS readout | Working | Same as the live app: tools tuck away when driving in 3D, a drag stops following and Recenter brings it back, zoom buttons, scale bars at zooms 15, 10 and 5, SOS readout and coordinates. |
| Drawing buttons (Draw, Edit, Delete), Corridor's line, Measure | Part A | Left to the drawing tools work. |

Seen in both apps and not changed (not the map engine): the Layers menu's width is set from where the tools bar was at
menu-fit.js's last check (every 2.5 s or after a tap), so right after the tools close it can open a little narrower for a
moment. The Layers menu is sometimes pushed down about 100 px and then runs behind the search bar, so its lowest switches
sit under the bar or past the bottom of the screen (menu-fit.js counts the bottom search bar as a bar at the top; seen
more often in the copy, which is a little slower to start). On the trucking map, which comes first decides the first
view: its places loading (whole New England) or the GPS fix (your spot).

## Stage 4: Routing and Navigation (Dec 31, 2026)

Checked in `test-ml-nav.mjs` by simulated drives (a fake GPS sending every watch the same fixes, routes mocked: OSRM for
car, Valhalla for truck) in a phone-like browser, side by side with the live app where the two can be compared.

| Item | Status | Notes |
| --- | --- | --- |
| Drive camera (view-tools.js) | Working | New. In the 3D view one smooth camera move per GPS fix: it glides at an even speed from where it is to the new fix over about the time between fixes (measured, plus 15%), so at one fix a second it never stops and starts, and it turns toward the new heading in the same move instead of jumping. Your dot glides with it (index.html's `showMe` hands it over), so it stays on its spot (within 2 px in the test). The accuracy ring is left out in the drive view, as in the big GPS apps, so it can't jump ahead of the gliding dot. One finished move per fix reaches the app (like the live app's one pan a fix), not one per frame. |
| Tilt and where you sit | Working | Tilt 53 (asked for); your dot sits at 66% of the height while navigating (just above the driving panel), 62% otherwise (the live app's spot), in the middle across; sideways while navigating, in the middle of the map part (landscape.js's spot). Done with MapLibre's camera padding, so taps, pins and lines all stay right. |
| Heading up, north up | Working | Heading comes from the route line on a route (looks ahead along it, as before), else GPS heading, else the last heading (10 min), else the compass if its cone is on: the same rules as the live app. A compass tap in the drive view puts north up while still following and tilted; a second tap goes back to heading up. |
| Zoom while driving | Working | nav.js's automatic zoom goes through the drive camera, in the same smooth move. A pinch or two-finger tilt by you is kept; turn-by-turn's snap back sets its zoom again after 10 s, as before. |
| A finger on the map | Working | A drag or twist stops following until Recenter, or turn-by-turn's own snap back about 10 s after the finger lifts (checked: 10.1 s). Nothing fights a finger while it is on the glass. |
| Parked | Working | The same fix each second, or GPS wandering a few metres while stopped: no camera move and no redraw (0 moves, 0 redraws in 5 s). The grey driven part of the route is no longer redrawn every 2 s while parked (route-look.js). |
| Start, banner, distances, time left, voice, lanes, speed limit sign, arrival, End Navigation | Working | Same as the live app at every fix of a drive with a left turn, car and truck (62 fixes each): banner text and distances, the then-line, time and miles left, lane arrows, limit sign, and the same voice lines at the same fixes. End Navigation leaves the view flat, north up, with no padding, and closes the directions. |
| Wrong turn, new route | Working | Asked at the same fix as the live app; the new route is followed and the drive view stays on you. |
| Route Overview and Resume | Working | Flat, north up, the rest of the trip in view, the same zoom and middle as the live app; Resume (a tap on the arrival panel) goes back to the drive view on you. |
| Route lines and alternatives | Working | Colours, casing, alternatives, day and night, car and truck: the same pixels as the live app at points along each line. A finger tap on the other route's line, or its bubble, picks it, flat and turned/tilted. While driving: the road ahead in the route colour and the driven part grey in the tilted, turned view, day, night and truck. |
| Breadcrumb trail | Working | Records while driving (one fix a second). |
| Faster route offers | Not tested | Need a HERE or Mapbox key (no keys in tests). |

Seen and fixed on the way:

- coords.js: "Live coordinates off" could pop up on its own about 15 s after the map opened, when menu-groups.js quietly
  turned Live Coordinates off for a map it doesn't belong to (coords.js kept its own copy of the toast). It now looks the
  toast up each time, so the quiet switch stays quiet. The live app has the same thing.
- test-ml-draw.mjs: its truck (Valhalla) route lay exactly on top of the car route, so a tap on the line picked the other
  route (as the live app does) instead of offering Avoid This Road; the mock's Valhalla route now runs a little north.

Different from the live app on purpose: tilt 53 (the live app leans its CSS view 35 degrees), the dot a little lower while
navigating, no accuracy ring in the drive view, and the map really glides and turns between fixes (the live app pans per
fix with a 0.8 s animation and turns with a 0.6 s CSS transition).

## Stages Left

1. **Stage 2, pins and layers:** done Dec 30, 2026 (see the tables above; test `test-ml-stage2.mjs`).
2. **Stage 3, toolbars and menus:** part A (drawing, editing, deleting and dragging shapes, Avoid a Road, waypoint pins) done Dec 31, 2026 (see Drawing above; test `test-ml-draw.mjs`). Left: menus and panels that measure the map, landscape and bigger-text layouts with turn and tilt.
2. **Stage 3, toolbars and menus:** part B (toolbars, menus, panels, cards) done Dec 31, 2026 (see above). Part A: drawing, editing, deleting and dragging shapes (a geoman replacement).
3. **Stage 4, routing and navigation:** done Dec 31, 2026 (see Stage 4 above). Left: a real drive on the phone (smoothness
   and battery at a phone's frame rate; the test browser runs about 17 frames a second), sideways while navigating, the
   faster-route offers with a key, offline routing (offline-route.js) on a phone.
   Earlier notes:
   Seen in stage 2 (test browser, OSRM answer mocked): a route is found and drawn with its time badge, and Start goes to the drive
   view (tilt 53, zoom 16, `navigating`) with no page errors, so the phone problem is not in routing itself. Things to check there:
   the page says "Directions work at your GitHub Pages address" when it runs inside Claude's preview (by design); Avoid a Road
   taps, waypoint pins, Start, a reroute and End Navigation checked in stage 3 (`test-ml-draw.mjs`); heading-up turning
   between fixes is still per fix.
4. **Stage 5, offline:** part A done Jan 1, 2027: Protomaps (Test) draws from MJ's six full-detail New England files
   (zoom 0 to 15, cut from the Protomaps build of Dec 31, 2026) on MJ's Cloudflare storage (R2). The address is typed on
   the phone in Offline Maps (Map File Address, saved as `mlt:myMapPmAddr`), never in the code. One vector source reads
   the six files as one map (`pmset://`, ml-leaflet.js): each tile comes from the first file that holds it, the files
   whose box covers the tile asked first; the source takes the files' zoom range, so zoom 16 and up draw larger from the
   zoom 15 tiles. Picking the style with no address asks for it; a wrong address keeps Street and says the files didn't
   answer. Test `test-ml-stage5.mjs` (port 9760, the real files served from disk under a stand-in address). Part B done Jan 1, 2027 (pm-keep.js): in Offline Maps, Save Map Files on This Phone lists the six
   states with their size; Save downloads a state in 4 MB pieces (two at a time, screen kept awake, space checked first) into
   this copy's own storage, with progress, Pause and Resume (kept pieces are never fetched again, also after the page was
   closed), a red Delete per state and a red Delete All Saved Map Files that asks with a second tap. A saved state is read
   from the phone (only the bytes a tile needs), online and with no signal; labels need no glyph server, so they draw with
   no signal too. If the file on the storage changes partway, it starts over. Test `test-ml-stage5b.mjs` (port 9770).
   The map credit now sits in the bottom left corner under the search bar for its few seconds (it was above the GPS Readout
   Panel, mid-screen), and a credit inside a longer one shows once.
   Fix Jan 1, 2027 (MJ on the iPhone in Safari: Save did nothing): Save was switched off when this browser had no saved
   Map File Address (Safari keeps its own storage, apart from the chat app's browser where the address was typed). Save now
   always answers a tap: it uses the address typed in the box (no need to tap Done first), or says to type it and puts the
   cursor there; messages show in a line inside Offline Maps, since a toast sits under the open box.

## Tests

- `node /home/claude/pw-q1/test-ml-stage1.mjs /tmp/wt-ml/mltest` (port 9480).
- `node /home/claude/pw-q1/test-ml-stage2.mjs /tmp/wt-ml/mltest` (port 9482; about 15 minutes, most of it the switch checks; a section name such as `cluster`, `looks`, `fog` or a map id as a second argument runs one part).
- `node /home/claude/pw-q1/test-mlt-isolate.mjs /tmp/wt-swg /tmp/wt-ml/mltest` (the test copy keeps its own saved data).
- `node /home/claude/pw-q1/test-ml-bugs1.mjs /tmp/wt-ml/mltest /tmp/wt-swg` (ports 9610 and 9611; the phone fixes above, plus "same as the live app" checks when the live folder is given).
- `node /home/claude/pw-q1/test-ml-explored.mjs /tmp/wt-ml/mltest /tmp/wt-swg` (ports 9630 and 9640; the Explored cover read from MapLibre's own frame on every frame through pinches, zooms, pans, turns and tilts, day and night, then screenshots of both apps side by side; about 8 minutes).
- `node /home/claude/pw-q1/test-ml-draw.mjs /tmp/wt-ml/mltest /tmp/wt-swg` (ports 9700, 9701 and 9702; stage 3 part A: drawing, editing, Delete, Delete All, reload, KML and GPX export and import, Measure, Draggable Pins, Avoid a Road, waypoint pins and the drive view, by finger taps in a phone-like browser, the drawing flows also run on the live app and compared; a desktop mouse pass; about 5 minutes; `draw`, `route` or `desktop` as a third argument runs one part).
- `node /home/claude/pw-q1/test-ml-menus.mjs /tmp/wt-ml/mltest /tmp/wt-swg` (ports 9720 and 9721; stage 3 part B, toolbars and menus side by side with the live app; a part name `layout`, `buttons` or `engine`, or a map id, as a third argument runs one part).
- `node /home/claude/pw-q1/test-ml-nav.mjs /tmp/wt-ml/mltest /tmp/wt-swg` (ports 9740 and 9741; stage 4: simulated drives, about 20 minutes; a part name `start`, `smooth`, `banner`, `reroute`, `snap`, `overview`, `alt`, `looks` or `parked` as a third argument runs one part).
- `node /home/claude/pw-q1/test-ml-stage5.mjs /tmp/wt-ml/mltest [filesDir]` (port 9760; stage 5: the Map File Address in Offline Maps and the six files drawn as one map).
- `node /home/claude/pw-q1/test-ml-stage5c.mjs /tmp/wt-ml/mltest` (port 9775; stage 5 part B by real finger taps in a phone-like browser: Save with and without a saved address, Pause, Resume, Delete).
- `node /home/claude/pw-q1/test-ml-stage5b.mjs /tmp/wt-ml/mltest [filesDir]` (port 9770; stage 5 part B: saving state map files on the phone, Pause and Resume, no signal, Delete).
- The old Leaflet-based tests aren't expected to pass on this copy.

## Jan 1 offline fix (14:40Z relay; MJ's iPhone, six states saved, airplane mode reload failed)
- Cause: the browser's small settings store for the site (about 5 MB, shared with the live app) was full, so the record
  of which states are saved was lost on reload; every state went to the network, none answered, the map fell to Street
  and the choice was lost. The same full store gave the Explored Map's false "out of room" message.
- pm-keep.js: the record is also kept in Cache Storage (pmkeep/manifest.json); a state whose pieces are all kept but
  has no record gets it back from the pieces. The check waits for that record (ml-leaflet `before` option).
- index.html: picking Protomaps (Test) after a failed look looks again; with no files the choice stays; no-signal wording.
- explored.js: kept in Cache Storage when the settings store is full, read back at start.
- Red Delete and Delete All Saved Map Files; the yellow note sits under the pill at full width, hides under the Layers
  menu and dialogs, and goes away when the style changes.
- Tests: test-ml-offline.mjs 19/19; stage5 36/36, 5b 24/24, 5c 10/10, stage1 67/67, bugs1 31/31, isolate 12/12.
