# MapLibre Port Status (Test Copy, Branch maplibre-test)

Stage 1 done on Dec 30, 2026. The app in `mltest/` now runs on **MapLibre GL JS 5.24.2** through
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
| Custom tile layers | `createTile` / `getTileUrl` overrides go through the `mlt://` protocol: the layer's own code makes the image or canvas. |
| Lines, shapes, dots | One GeoJSON source per pane, with fill, line and circle layers styled from each shape's Leaflet options. |
| Pins and cards | DOM elements (MapLibre markers) kept inside their pane, with Leaflet's class names, so the app's CSS still applies. |
| Panes | Real DOM elements inside the map; a pane's z-index orders its MapLibre layers, and hiding a pane hides them. |
| Night mode | The tile pane's CSS darkening is turned into raster paint (invert, hue turn, less colour). |
| Labels on vector maps | No glyph server: MapLibre draws the letters on the phone (TinySDF, system sans-serif). |

## Leaflet API

| Feature | Status | Notes |
| --- | --- | --- |
| `L.map`, `setView`, `fitBounds`, `getZoom`, `getCenter`, `getBounds`, `panTo`, `panBy`, `flyTo`, `zoomIn/Out` | Working | Same zoom scale; small moves animate, big jumps are instant, as in Leaflet. |
| `project`, `unproject`, `latLngToContainerPoint`, `containerPointToLatLng`, `distance` | Working | Also right while turned and tilted. |
| `latLngToLayerPoint`, `containerPointToLayerPoint`, `getPixelOrigin` | Basic | Layer points equal container points (the map pane never moves). |
| Map events (`moveend`, `zoomend`, `click`, `contextmenu`, `move`, `dragstart`, `resize`, `layeradd`...) | Working | `click` gives `latlng`, `containerPoint`, `originalEvent`. |
| `createPane`, `getPane`, pane z-index and `display:none` | Working | |
| `map.dragging`, `touchZoom`, `scrollWheelZoom`, `doubleClickZoom`, `boxZoom`, `keyboard` | Working | `touchZoom = 'center'` zooms around the middle (follow-me, drive view). |
| `map.locate`, `locationfound`, `locationerror` | Basic | Not checked against a moving GPS yet. |
| Spin and tilt (`getBearing`, `setBearing`, `getPitch`, `setPitch`, `resetNorth`) | Working | New. Two fingers turn and tilt; max tilt 60. |
| `L.tileLayer` | Working | Street, satellite, hybrid labels, terrain, topo, trails, Federal Lands. |
| `L.TileLayer.extend` (street `SavingTiles`, `AreaTiles`, `RadarTiles`) | Working | Street tiles still kept for offline through the old cache code. |
| `L.GridLayer.extend` (hillshade, heat map) | Working | Canvas tiles made by the app's own code. |
| Tile layer `className` CSS filters (sea-blue water, hybrid road filters, high-visibility) | Not started | WebGL tiles can't take CSS filters; needs raster paint or vector styling (stage 2). |
| Map Magnifier (`getTileSize` / `_getZoomForUrl` patches in configure-map.js) | Not started | No effect yet; could become a 512 px tile trick (stage 2). |
| `L.marker`, `L.divIcon`, `L.icon`, default icon | Working | Click, drag (`dragstart`, `drag`, `dragend`), `setLatLng`, `setIcon`, `getElement`. |
| Marker stacking (lower pins on top), `zIndexOffset`, `riseOnHover`, `setZIndexOffset` | Working | Stage 2. Lower pins sit on top, also while the map is turned; worked out at whole zooms and degrees, so a pan costs nothing. Panes order pins by their z-index. |
| `L.polyline`, `L.polygon`, `L.rectangle`, `L.circle`, `L.circleMarker`, `L.geoJSON` | Working | Colour, weight, opacity, fill, dash. Circles in metres are 64-point polygons. |
| Path `className` CSS (animations, filters on SVG paths) | Not started | Lines are WebGL now. |
| `getElement()` on lines and shapes | Stubbed | Returns null (no SVG element). |
| `L.canvas`, `L.svg` renderers | Basic | Accepted; their pane is used, the rest is ignored. |
| `L.layerGroup`, `L.featureGroup` | Working | Events pass up to the group as in Leaflet. |
| `L.markerClusterGroup` | Working | Stage 2. Count bubbles like markercluster 1.5.3: the app's own `iconCreateFunction` and CSS, `maxClusterRadius` (number or function), `disableClusteringAtZoom`, tap to zoom in (`zoomToBounds`), spiderfy for pins on one spot (legs, faded bubble), `clusterclick` and other `cluster*` events, `getVisibleParent`, `zoomToShowLayer`, `refreshClusters`, `singleMarkerMode`. Only bubbles and pins on screen are on the page (cap 1,500 per group); worked out on moveend, once per frame. 3,000 pins: first pass under 40 ms, a move under 30 ms in the test browser. No zoom animation of bubbles (they swap at the end of a zoom); `showCoverageOnHover` outline not drawn. |
| `bindPopup`, `L.popup`, `openPopup`, `closePopup`, `popupopen` / `popupclose` | Working | Leaflet's popup DOM (`.leaflet-popup-content`), tip, close button, closes on map tap, auto-pan. |
| Tooltips (`bindTooltip`) | Stubbed | Not used by the app today. |
| `L.control.zoom`, `L.control.scale`, attribution, `L.Control.extend` | Working | Leaflet corners and class names; every credit string kept (OpenStreetMap tested). |
| `L.DomUtil`, `L.DomEvent`, `L.Util`, `L.Browser`, `L.stamp`, `L.point`, `L.latLng`, `L.latLngBounds` | Working | `disableClickPropagation` stops the map from seeing taps on panels. |
| `L.imageOverlay` | Basic | Not used by the app today. |
| leaflet-geoman (`map.pm`, `layer.pm`): draw, edit, delete, drag | Stubbed | Every call answers "off". Draw, Edit and Delete show "Drawing Isn't Ready in the MapLibre Test Yet". |
| `map._rawPanBy`, `map._stop`, `_moving`, `_animatingZoom`, `_controlContainer` | Basic | Kept for the few files that use them. |

## View and the four maps

| Item | Status | Notes |
| --- | --- | --- |
| My Map, Land Nav & Trails Map, Materials map, Trucking Map | Working | All four open with zero page errors. On each map, 93 of the 99 Layers menu buttons were switched on and off with zero page errors (the six that open dialogs were left out; outside data blocked in the test). |
| Compass in the top pill | Working | Turns with the map; a tap puts north up (in 3D, a second tap goes back to heading up). |
| 3D / 2D button | Working | 3D tilts to 60 and follows you; 2D flattens and turns north up. No CSS 3D stage any more. |
| Heading-up turning in 3D | Basic | Turns with GPS heading on each fix; smooth turning between fixes is stage 4. |
| Map styles: Street, Satellite, Satellite + Labels, Terrain | Working | |
| Map style: Truck | Basic | Switches on without errors; its night colours came from CSS on SVG paths and aren't ported. |
| Protomaps (Test) | Working | Vector map from `tiles/new-england.pmtiles` (PMTiles 4.5.0). The file isn't in the repo yet: the choice says "Protomaps Test Map File Not Added Yet" and the map stays on Street. Tested with a tiny stand-in file: water, roads and place names draw. The host must answer byte-range requests (GitHub Pages does). |
| `getBounds()` while tilted | Basic | Covers the far part of the view, so features that fetch "what's on screen" fetch more when tilted (cap it in stage 4). |

## App add-on files

All files load and run with no page errors. Files with special Leaflet needs:

| File | Status | What's left |
| --- | --- | --- |
| view-tools.js | Working | Ported for spin and tilt; old CSS swipe and twist handlers sit out on MapLibre. High-visibility CSS filters on tiles have no effect (see tile filters). |
| explored.js | Basic | Its grey canvas draws north-up and redraws on `moveend`; it's wrong while turned or tilted, and it sits above route lines (they're WebGL now). |
| heatmap.js, hillshade.js | Working | Through the `mlt://` protocol. |
| offline-areas.js | Basic | Saved-area tiles come from Cache Storage through the protocol; download flow not re-checked. |
| configure-map.js | Basic | Overlay and underlay work as tile layers; Map Magnifier not started. |
| truck-style.js, county-lines.js, crumbs.js, index.html water and rail lines | Basic | Canvas renderers become shared vector sources; styling by SVG attribute CSS (e.g. truck road colours at night) not ported. |
| bridges.js, hospitals.js, mbta.js, pin-groups.js, public-safety.js, stores.js, traffic-cams.js, truck-parking.js, weight-bridges.js, workzones.js | Basic | Marker clusters are plain groups: all pins show (stage 2). |
| index.html drawing, measure.js, crow-flies.js, pin-drag.js, saved-routes.js | Stubbed | Need geoman's draw, edit and remove modes (stage 3). |
| nav.js, route-*.js, live-routes.js, faster-route.js, dead-reckon.js, whats-ahead.js, lanes.js | Basic | Route lines draw; turn-by-turn camera (follow, heading-up, tilt) not tuned (stage 4). |
| saver.js, offline-route.js, sw.js | Basic | sw.js keeps MapLibre, PMTiles and ml-leaflet.js; offline vector map file and glyph-free labels ready for stage 5. |
| All other files | Basic | Load and run; their pins, lines and cards use the layers above. Not checked one by one yet. |

## Stages Left

1. **Stage 2, pins and layers:** count bubbles for clusters, pin stacking, tile CSS filters as raster paint or vector styles, Map Magnifier, explored fog drawn in map space, per-file checks of every layer switch with live data.
2. **Stage 3, toolbars and menus:** drawing, editing, deleting and dragging shapes (a geoman replacement), menus and panels that measure the map, landscape and bigger-text layouts with turn and tilt.
3. **Stage 4, routing and navigation:** drive-view camera (heading-up turning between fixes, look-ahead, tilt), route line styling, `getBounds` cap while tilted.
4. **Stage 5, offline:** the New England PMTiles file, keeping it and its tiles offline, offline labels.

## Tests

- `node /home/claude/pw-q1/test-ml-stage1.mjs /tmp/wt-ml/mltest` (port 9480).
- `node /home/claude/pw-q1/test-mlt-isolate.mjs /tmp/wt-swg /tmp/wt-ml/mltest` (the test copy keeps its own saved data).
- The old Leaflet-based tests aren't expected to pass on this copy.
