// MapTHis316, MapLibre test copy (stage 3, part A): drawing, editing, moving and deleting shapes on the MapLibre map, in
// place of leaflet-geoman 2.20.9 (which needs real Leaflet). Loaded right after ml-leaflet.js. It gives the app the part of
// geoman it uses: map.pm (draw, edit, remove and drag modes, global options), layer.pm, and geoman's pm: events.
// - Draw: Marker, CircleMarker, Line, Polygon, Rectangle, Circle. Tap to add points; tap the last point of a line, or the
//   first corner of an area, to finish (or the app's Finish button, which calls _finishShape). Undo calls _removeLastVertex.
// - Edit: corner and point handles (36 px, sized for a finger) drag to reshape; the small handles between corners add a
//   corner (drag or tap); press and hold a corner (or right-click it) to take it out (a line keeps 2, an area 3).
//   Pins drag. A shape's own line or area drags it whole, as in geoman's edit mode. Snapping to other places' points (20 px).
// - Remove: a tap on a place deletes it. Edit and Remove act on the places in the app's drawing group (setGlobalOptions
//   layerGroup), never on layer pins, and skip anything marked pmIgnore.
// - The map pans as usual: only a finger that starts on a handle, or on a shape while Edit is on, moves that instead.
// Battery: nothing runs until a mode is switched on; handles are only on the page while Edit is on.
(() => {
  'use strict';
  const L = window.L;
  if (!L || !L.maplibre || !L.Map) return;
  const HIT = 36, HOLD_MS = 600, TOL = 6, MAX_VERTS = 1000, MAX_MIDS = 300, MAX_SNAP = 6000;
  const DEFAULTS = { snappable: true, snapDistance: 20, continueDrawing: false, layerGroup: null, markerStyle: { draggable: false }, editable: true, draggable: true,
    pathOptions: null, templineStyle: { color: '#3388ff' }, hintlineStyle: { color: '#3388ff', dashArray: [5, 5] }, removeVertexOn: 'contextmenu', preventMarkerRemoval: false,
    allowSelfIntersection: true, finishOn: null, markerEditable: true, limitMarkersToCount: -1 };

  const css = document.createElement('style');
  css.textContent = `
  .leaflet-marker-icon.mld-h { width:${HIT}px !important; height:${HIT}px !important; margin:0 !important; padding:0; border:0 !important; background:none !important; display:grid !important; place-items:center; touch-action:none; cursor:move; outline:0; }
  .mld-h::after { content:''; box-sizing:border-box; width:16px; height:16px; border-radius:50%; background:#fff; border:2.5px solid #1a73e8; box-shadow:0 1px 3px rgba(0,0,0,.4); }
  .mld-h.mld-mid::after { width:11px; height:11px; border-width:2px; opacity:.8; }
  .mld-h.mld-draw { cursor:pointer; }
  .mld-h.mld-first::after { width:20px; height:20px; border-width:3px; }
  .mld-h.mld-hold::after { background:#d32f2f; border-color:#fff; transform:scale(1.25); transition:transform .12s; }
  .mld-h.mld-snap::after { background:#1a73e8; }
  body.dark .mld-h::after { border-color:#8ab4f8; }
  .geoman-draw-cursor .maplibregl-canvas { cursor:crosshair; }`;
  (document.head || document.documentElement).appendChild(css);

  const isTemp = l => !!(l && l._pmTempLayer);
  const ignored = l => !l || isTemp(l) || !!(l.options && l.options.pmIgnore);
  const shapeOf = l => !l ? null : l instanceof L.Marker ? 'Marker' : l instanceof L.Circle ? 'Circle' : l instanceof L.CircleMarker ? 'CircleMarker'
    : l instanceof L.Rectangle ? 'Rectangle' : l instanceof L.Polygon ? 'Polygon' : l instanceof L.Polyline ? 'Line' : l instanceof L.LayerGroup ? 'LayerGroup' : null;
  const editable = l => !ignored(l) && !!shapeOf(l) && shapeOf(l) !== 'LayerGroup';
  const fine = () => { try { return matchMedia('(pointer: fine)').matches; } catch { return false; } };
  const nop = function () { return this; };
  const ll = (a, b) => L.latLng(a, b);

  // a finger-sized handle, on its own pane above the pins and below cards
  function paneOf(map) {
    if (!map.getPane('mlDraw')) { const p = map.createPane('mlDraw'); p.style.zIndex = 645; }
    return 'mlDraw';
  }
  function handle(map, at, cls, drag) {
    const m = L.marker(at, { icon: L.divIcon({ className: 'mld-h ' + (cls || ''), iconSize: [HIT, HIT] }), draggable: false, keyboard: false, interactive: true,
      pmIgnore: true, snapIgnore: true, pane: paneOf(map), zIndexOffset: 3000, title: '' });
    m._pmTempLayer = true;
    if (drag) m.once('add', () => ownDrag(map, m));
    return m;
  }
  // a handle follows the finger itself, so the map's own pan, double-tap zoom and one-finger zoom never start on it;
  // it fires dragstart, drag (with latlng) and dragend like a dragged pin
  function ownDrag(map, m) {
    const el = m.getElement(); if (!el) return;
    let st = null;
    ['touchstart', 'touchend', 'mousedown', 'mouseup', 'dblclick'].forEach(t => el.addEventListener(t, e => e.stopPropagation()));
    el.addEventListener('pointerdown', e => {
      if (st || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.stopPropagation();
      const p = map.mouseEventToContainerPoint(e), at = map.latLngToContainerPoint(m.getLatLng());
      st = { id: e.pointerId, p0: p, off: at.subtract(p), on: false };
      try { el.setPointerCapture(e.pointerId); } catch { }
    });
    el.addEventListener('pointermove', e => {
      if (!st || e.pointerId !== st.id) return;
      const p = map.mouseEventToContainerPoint(e);
      if (!st.on) { if (p.distanceTo(st.p0) < 4) return; st.on = true; m._moving = true; if (el._mldCancelHold) el._mldCancelHold(); m.fire('dragstart'); }
      e.preventDefault(); e.stopPropagation();
      const ll2 = map.containerPointToLatLng(p.add(st.off)); m.setLatLng(ll2); m.fire('drag', { latlng: ll2 });
    });
    const end = e => {
      if (!st || e.pointerId !== st.id) return;
      const was = st.on; st = null; m._moving = false;
      try { el.releasePointerCapture(e.pointerId); } catch { }
      if (was) { m._dragJustEnded = true; setTimeout(() => { m._dragJustEnded = false; }, 60); m.fire('dragend'); }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  // press and hold (or right-click) on a handle: calls fn once. A press counts as a hold when the finger stayed put for
  // HOLD_MS (measured from the events' own times, so a busy phone can't turn a drag into a hold); the handle turns red at
  // HOLD_MS and fn runs when the finger lifts. The tap that ends it does nothing else (not even on the handle that takes its
  // place, such as the in-between handle where a corner was taken out).
  let swallowUntil = 0;
  document.addEventListener('click', e => { if (Date.now() < swallowUntil && e.target && e.target.closest && e.target.closest('.mld-h')) { swallowUntil = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  function onHold(m, fn) {
    const el = m.getElement && m.getElement(); if (!el) return;
    let t = 0, s = null, kind = '';
    const clear = () => { clearTimeout(t); t = 0; el.classList.remove('mld-hold'); };
    el._mldCancelHold = () => { if (s) s.moved = true; clear(); };
    el.addEventListener('pointerdown', e => {
      kind = e.pointerType;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clear(); s = { id: e.pointerId, x: e.clientX, y: e.clientY, ts: e.timeStamp, moved: false };
      t = setTimeout(() => { t = 0; if (s && !s.moved) { el.classList.add('mld-hold'); try { if (navigator.vibrate) navigator.vibrate(15); } catch { } } }, HOLD_MS);
    });
    el.addEventListener('pointermove', e => { if (s && e.pointerId === s.id && !s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) > TOL) { s.moved = true; clear(); } });
    el.addEventListener('pointerup', e => {
      if (!s || e.pointerId !== s.id) return;
      const held = !s.moved && e.timeStamp - s.ts >= HOLD_MS && el.isConnected; s = null; clear();
      if (held) { swallowUntil = Date.now() + 600; fn(); }
    });
    el.addEventListener('pointercancel', () => { s = null; clear(); });
    // a right-click takes it out at once; a phone's own long-press menu is left to the hold above
    el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); if (kind === 'mouse') { s = null; clear(); swallowUntil = Date.now() + 600; fn(); } });
  }
  // the rings of a line or area, each as the array the layer keeps (so a change to the array is a change to the shape)
  function ringsOf(lay) {
    const out = [], walk = (a, path) => { if (!Array.isArray(a) || !a.length) return; if (a[0] instanceof L.LatLng) { out.push({ ring: a, path }); return; } a.forEach((x, i) => walk(x, path.concat(i))); };
    walk(lay._latlngs, []);
    return out;
  }
  const redraw = lay => { lay._bounds = null; lay.redraw(); };
  const mapLL = (a, f) => Array.isArray(a) ? a.map(x => mapLL(x, f)) : f(a);
  const fireL = (lay, type, data) => lay.fire(type, Object.assign({ layer: lay, shape: shapeOf(lay) }, data || {}), true);

  // ---------- snapping: to another place's point within snapDistance pixels, else to the nearest spot on its edge ----------
  function snapTargets(pm, self) {
    const map = pm.map, s = map.getSize(), pts = [], segs = [], rings = [], M = 40;
    const C = p => map.latLngToContainerPoint(p), inView = c => c.x >= -M && c.y >= -M && c.x <= s.x + M && c.y <= s.y + M;
    const add = p => { if (pts.length >= MAX_SNAP) return; const c = C(p); if (inView(c)) pts.push({ c, p }); };
    pm._eligible().forEach(l => {
      if (l === self || (l.options && l.options.snapIgnore)) return;
      if (l instanceof L.Marker) add(l.getLatLng());
      else if (l instanceof L.Circle) { const c = C(l.getLatLng()), e = C(ll(l.getLatLng().lat + l.getRadius() / 111320, l.getLatLng().lng)); rings.push({ c, r: Math.abs(c.y - e.y) }); add(l.getLatLng()); }
      else if (l instanceof L.CircleMarker) add(l.getLatLng());
      else if (l._latlngs) {
        const closed = l instanceof L.Polygon;
        ringsOf(l).forEach(({ ring }) => {
          const cs = ring.map(C); ring.forEach(add);
          for (let i = 1; i < cs.length + (closed ? 1 : 0) && segs.length < MAX_SNAP; i++) { const a = cs[i - 1], b = cs[i % cs.length]; if (inView(a) || inView(b)) segs.push([a, b]); }
        });
      }
    });
    return { pts, segs, rings };
  }
  function snapAt(map, t, at, dist) {
    if (!t) return null;
    const c = map.latLngToContainerPoint(at); let best = null, bd = dist;
    for (const x of t.pts) { const d = Math.hypot(x.c.x - c.x, x.c.y - c.y); if (d <= bd) { bd = d; best = x.p; } }
    if (best) return ll(best.lat, best.lng);
    let bp = null;
    for (const [a, b] of t.segs) {
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, k = l2 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2)) : 0;
      const q = L.point(a.x + dx * k, a.y + dy * k), d = q.distanceTo(c); if (d <= bd) { bd = d; bp = q; }
    }
    for (const r of t.rings) {
      const v = c.subtract(r.c), n = Math.hypot(v.x, v.y); if (!n) continue;
      const d = Math.abs(n - r.r); if (d <= bd) { bd = d; bp = r.c.add(v.multiplyBy(r.r / n)); }
    }
    return bp ? map.containerPointToLatLng(bp) : null;
  }

  // =====================================================================================================================
  // drawing
  // =====================================================================================================================
  function Draw(pm, shape) { this._pm = pm; this._map = pm.map; this._shape = shape; this.options = {}; this._enabled = false; }
  Draw.prototype = {
    setOptions(o) { Object.assign(this.options, o || {}); this.setStyle(); return this; },
    getOptions() { return this._o(); },
    _o() { return Object.assign({}, DEFAULTS, this._pm.globalOptions, this.options); },
    enabled() { return this._enabled; },
    toggle(o) { if (this._enabled) this.disable(); else this.enable(o); return this; },
    enable(o) {
      if (o) Object.assign(this.options, o);
      if (this._enabled) return this;
      this._enabled = true;
      this._map.getContainer().classList.add('geoman-draw-cursor');
      this._start();
      this._map.fire('pm:drawstart', { shape: this._shape, workingLayer: this._layer });
      this._pm._drawMode(true, this._shape);
      return this;
    },
    disable() {
      if (!this._enabled) return this;
      this._enabled = false;
      this._map.getContainer().classList.remove('geoman-draw-cursor');
      this._stop();
      this._map.fire('pm:drawend', { shape: this._shape });
      this._pm._drawMode(false, this._shape);
      return this;
    },
    setStyle() { },
    _start() { }, _stop() { },
    _put(layer) {
      layer._drawnByGeoman = true;
      layer.addTo(this._pm._getContainingLayer());
      this._map.fire('pm:create', { shape: this._shape, layer, marker: layer instanceof L.Marker ? layer : undefined });
    },
    _again() { if (this._o().continueDrawing) { this.disable(); this.enable(); } else this.disable(); },
    _finishShape() { }, _removeLastVertex() { this.disable(); }
  };
  const draws = {};
  // ----- one point: a pin, or a dot -----
  draws.Marker = function (pm) { Draw.call(this, pm, 'Marker'); };
  draws.Marker.prototype = Object.assign(Object.create(Draw.prototype), {
    _start() { this._map.on('click', this._click, this); },
    _stop() { this._map.off('click', this._click, this); },
    _make(at) { const ms = Object.assign({}, this._o().markerStyle); delete ms.draggable; const m = L.marker(at, ms); m.dragging.disable(); return m; },
    _click(e) { if (!e || !e.latlng || !this._enabled) return; this._put(this._make(e.latlng)); this._again(); }
  });
  draws.CircleMarker = function (pm) { Draw.call(this, pm, 'CircleMarker'); };
  draws.CircleMarker.prototype = Object.assign(Object.create(draws.Marker.prototype), {
    _make(at) { const o = this._o(); return L.circleMarker(at, Object.assign({}, o.pathOptions || {}, o.markerStyle && o.markerStyle.radius ? { radius: o.markerStyle.radius } : {})); }
  });
  // ----- a line: tap to add points; tap the last point (or any point) to finish -----
  draws.Line = function (pm) { Draw.call(this, pm, 'Line'); this._min = 2; };
  draws.Line.prototype = Object.assign(Object.create(Draw.prototype), {
    _start() {
      const o = this._o(), map = this._map;
      this._markers = [];
      this._group = L.layerGroup().addTo(map); this._group._pmTempLayer = true;
      this._layer = L.polyline([], Object.assign({}, o.templineStyle, { interactive: false, pmIgnore: true })); this._layer._pmTempLayer = true;
      this._hint = L.polyline([], Object.assign({}, o.hintlineStyle, { interactive: false, pmIgnore: true })); this._hint._pmTempLayer = true;
      this._group.addLayer(this._layer).addLayer(this._hint);
      map.on('click', this._createVertex, this);
      if (fine()) map.on('mousemove', this._syncHint, this);
    },
    _stop() {
      this._map.off('click', this._createVertex, this).off('mousemove', this._syncHint, this);
      if (this._group) this._map.removeLayer(this._group);
      this._group = null; this._markers = [];
    },
    setStyle() {
      if (!this._enabled || !this._layer) return;
      const o = this._o(); this._layer.setStyle(Object.assign({}, o.templineStyle, { interactive: false })); this._hint.setStyle(Object.assign({}, o.hintlineStyle, { interactive: false }));
    },
    _pts() { return this._layer.getLatLngs(); },
    _syncHint(e) { const p = this._pts(); if (p.length && e && e.latlng) this._hint.setLatLngs([p[p.length - 1], e.latlng]); },
    _createVertex(e) {
      if (!this._enabled || !e || !e.latlng) return;
      const at = ll(e.latlng.lat, e.latlng.lng), p = this._pts();
      if (p.length && (at.equals(p[0]) || at.equals(p[p.length - 1]))) { this._finishShape(); return; }
      this._layer.addLatLng(at);
      const m = this._vertexMarker(at);
      this._hint.setLatLngs([]);
      this._layer.fire('pm:vertexadded', { layer: this._layer, workingLayer: this._layer, latlng: at, marker: m, indexPath: [p.length - 1], shape: this._shape });
      this._layer.fire('pm:change', { layer: this._layer, latlngs: this._pts(), shape: this._shape });
    },
    _vertexMarker(at) {
      const m = handle(this._map, at, 'mld-draw' + (this._markers.length === 0 && this._shape === 'Polygon' ? ' mld-first' : ''), false);
      m.on('click', this._markerTap(this._markers.length), this);
      this._group.addLayer(m); this._markers.push(m);
      // the map's own double-tap zoom and pan never start on a drawn point, so a quick tap on the last point finishes
      const el = m.getElement(); if (el) ['touchstart', 'touchend', 'mousedown', 'mouseup', 'dblclick'].forEach(t => el.addEventListener(t, e => e.stopPropagation()));
      return m;
    },
    _markerTap() { return function () { this._finishShape(); }; },
    _removeLastVertex() {
      if (!this._enabled) return;
      if (this._markers.length <= 1) { this.disable(); return; }
      const m = this._markers.pop(); this._group.removeLayer(m);
      const p = this._pts(); p.pop(); redraw(this._layer); this._hint.setLatLngs([]);
      this._layer.fire('pm:vertexremoved', { layer: this._layer, workingLayer: this._layer, marker: m, indexPath: [p.length], shape: this._shape });
      this._layer.fire('pm:change', { layer: this._layer, latlngs: p, shape: this._shape });
    },
    _build(pts, o) { return L.polyline(pts, o.pathOptions || {}); },
    _finishShape() {
      if (!this._enabled) return;
      const p = this._pts().map(x => ll(x.lat, x.lng));
      if (p.length < this._min) return;
      const o = this._o(), lay = this._build(p, o);
      this._put(lay); this._again();
    }
  });
  // ----- an area: tap corners; tap the first corner to finish -----
  draws.Polygon = function (pm) { Draw.call(this, pm, 'Polygon'); this._min = 3; };
  draws.Polygon.prototype = Object.assign(Object.create(draws.Line.prototype), {
    _markerTap(i) { return i === 0 ? function () { this._finishShape(); } : function () { }; },
    _build(pts, o) { return L.polygon(pts, o.pathOptions || {}); },
    _finishShape() {
      if (!this._enabled) return;
      const p = this._pts();
      if (p.length < 3) return;
      // three points in a row on one line make no area
      const a = p.map(x => this._map.project(x, 20)); let area = 0; for (let i = 0, j = a.length - 1; i < a.length; j = i++) area += a[j].x * a[i].y - a[i].x * a[j].y;
      if (Math.abs(area) < 1e-6) return;
      draws.Line.prototype._finishShape.call(this);
    }
  });
  // ----- a box: two taps for opposite corners -----
  draws.Rectangle = function (pm) { Draw.call(this, pm, 'Rectangle'); };
  draws.Rectangle.prototype = Object.assign(Object.create(Draw.prototype), {
    _start() {
      const o = this._o(); this._a = null;
      this._group = L.layerGroup().addTo(this._map); this._group._pmTempLayer = true;
      this._layer = L.rectangle([[0, 0], [0, 0]], Object.assign({}, o.templineStyle, { interactive: false, pmIgnore: true })); this._layer._pmTempLayer = true;
      this._map.on('click', this._click, this); if (fine()) this._map.on('mousemove', this._move, this);
    },
    _stop() { this._map.off('click', this._click, this).off('mousemove', this._move, this); if (this._group) this._map.removeLayer(this._group); this._group = null; },
    _move(e) { if (this._a && e.latlng) { this._layer.setBounds(L.latLngBounds(this._a, e.latlng)); if (!this._group.hasLayer(this._layer)) this._group.addLayer(this._layer); } },
    _click(e) {
      if (!this._enabled || !e || !e.latlng) return;
      if (!this._a) { this._a = ll(e.latlng.lat, e.latlng.lng); const m = handle(this._map, this._a, 'mld-draw', false); m.on('click', () => { }); this._group.addLayer(m); return; }
      if (this._a.equals(e.latlng)) return;
      const lay = L.rectangle(L.latLngBounds(this._a, e.latlng), this._o().pathOptions || {});
      this._put(lay); this._again();
    },
    _finishShape() { }, _removeLastVertex() { this.disable(); }
  });
  // ----- a circle: tap the middle, then tap the edge -----
  draws.Circle = function (pm) { Draw.call(this, pm, 'Circle'); };
  draws.Circle.prototype = Object.assign(Object.create(draws.Rectangle.prototype), {
    _start() {
      const o = this._o(); this._a = null;
      this._group = L.layerGroup().addTo(this._map); this._group._pmTempLayer = true;
      this._layer = L.circle([0, 0], Object.assign({}, o.templineStyle, { radius: 1, interactive: false, pmIgnore: true })); this._layer._pmTempLayer = true;
      this._map.on('click', this._click, this); if (fine()) this._map.on('mousemove', this._move, this);
    },
    _move(e) { if (this._a && e.latlng) { this._layer.setLatLng(this._a); this._layer.setRadius(this._a.distanceTo(e.latlng)); if (!this._group.hasLayer(this._layer)) this._group.addLayer(this._layer); } },
    _click(e) {
      if (!this._enabled || !e || !e.latlng) return;
      if (!this._a) { this._a = ll(e.latlng.lat, e.latlng.lng); const m = handle(this._map, this._a, 'mld-draw', false); m.on('click', () => { }); this._group.addLayer(m); return; }
      const r = this._a.distanceTo(e.latlng); if (!(r > 0)) return;
      const lay = L.circle(this._a, Object.assign({}, this._o().pathOptions || {}, { radius: r }));
      this._put(lay); this._again();
    }
  });
  // shapes geoman has that the app doesn't use: they answer, and draw nothing
  const quiet = shape => function (pm) { Draw.call(this, pm, shape); };
  ['Text', 'Cut', 'Rotate'].forEach(s => { draws[s] = quiet(s); draws[s].prototype = Object.assign(Object.create(Draw.prototype), { enable() { return this; } }); });

  // =====================================================================================================================
  // editing one layer (layer.pm)
  // =====================================================================================================================
  function LayerPM(layer) {
    this._layer = layer; this.options = {}; this._enabled = false; this._dragOn = false; this._h = null; this._edited = false;
    this._mdOn = false; this._wasDraggable = false; this._mdH = null; this._onRemove = null; this._dragSt = null; this._snap = null;
  }
  LayerPM.prototype = {
    getShape() { return shapeOf(this._layer); },
    setOptions(o) { Object.assign(this.options, o || {}); return this; },
    getOptions() { return this.options; },
    enabled() { return this._enabled; },
    toggleEdit(o) { return this._enabled ? this.disable() : this.enable(o); },
    _pm() { const m = this._layer._map; return m && m.pm; },
    enable(o) {
      const lay = this._layer, map = lay._map;
      if (o) Object.assign(this.options, o);
      if (!map || ignored(lay)) return this;
      if (this._enabled) this._clear();
      this._enabled = true; this._edited = false;
      if (lay instanceof L.Marker) this._markerDrag(true);
      else { this._build(); if (this.options.draggable !== false) this.enableLayerDrag(); }
      if (!this._onRemove) { this._onRemove = () => { if (this._enabled) this.disable(); if (this._dragOn) this.disableLayerDrag(); }; lay.on('remove', this._onRemove); }
      fireL(lay, 'pm:enable');
      return this;
    },
    disable() {
      if (!this._enabled) return this;
      const lay = this._layer, pm = this._pm();
      this._enabled = false;
      this._clear();
      if (lay instanceof L.Marker) { if (!(pm && pm._drag)) this._markerDrag(false); }
      else if (!(pm && pm._drag)) this.disableLayerDrag();
      if (this._edited) { this._edited = false; fireL(lay, 'pm:update'); }
      fireL(lay, 'pm:disable');
      return this;
    },
    hasSelfIntersection() { return false; },
    remove() { const pm = this._pm(); if (pm) pm._removeLayer(this._layer); else this._layer.remove(); return this; },
    // ----- pins: dragged by MapLibre's own marker drag -----
    _markerDrag(on) {
      const m = this._layer;
      if (on) {
        if (this._mdOn) return; this._mdOn = true; this._wasDraggable = m.dragging.enabled();
        m.dragging.enable();
        this._mdH = { dragstart: () => fireL(m, 'pm:dragstart'), drag: e => fireL(m, 'pm:drag', { latlng: e.latlng }),
          dragend: () => { fireL(m, 'pm:dragend'); if (this._enabled) { this._edited = true; fireL(m, 'pm:edit'); } fireL(m, 'pm:change', { latlng: m.getLatLng() }); } };
        m.on(this._mdH);
      } else {
        if (!this._mdOn) return; this._mdOn = false;
        if (!this._wasDraggable) m.dragging.disable();
        m.off(this._mdH); this._mdH = null;
      }
    },
    // ----- lines, areas and circles: handles -----
    _clear() { if (this._h) { this._h.clearLayers(); if (this._h._map) this._h._map.removeLayer(this._h); } this._h = null; },
    _build() {
      const lay = this._layer, map = lay._map; if (!map) return;
      this._clear();
      this._h = L.layerGroup().addTo(map); this._h._pmTempLayer = true;
      if (lay instanceof L.CircleMarker) { this._buildCircle(); return; }
      const rings = ringsOf(lay), closed = lay instanceof L.Polygon, total = rings.reduce((n, r) => n + r.ring.length, 0);
      if (total > MAX_VERTS) return;   // a long imported track: it still moves whole, without a handle on every point
      const mids = total <= MAX_MIDS;
      rings.forEach(({ ring, path }) => {
        const min = closed ? 3 : 2, vs = [], ms = [];
        const midAt = i => { const a = ring[i], b = ring[(i + 1) % ring.length]; return ll((a.lat + b.lat) / 2, (a.lng + b.lng) / 2); };
        const placeMids = i => { [i - 1, i].forEach(k => { const j = (k + ring.length) % ring.length; if (ms[j]) ms[j].setLatLng(midAt(j)); }); };
        ring.forEach((p, i) => {
          const h = handle(map, p, '', true); let snaps = null;
          h.on('dragstart', () => { snaps = this._snapOn() ? snapTargets(this._pm(), lay) : null; fireL(lay, 'pm:markerdragstart', { indexPath: path.concat(i), markerEvent: {} }); });
          h.on('drag', e => {
            const at = e.latlng, sn = snapAt(map, snaps, at, this._snapDist());
            ring[i] = sn || ll(at.lat, at.lng); h.getElement() && h.getElement().classList.toggle('mld-snap', !!sn);
            placeMids(i); redraw(lay);
            fireL(lay, 'pm:markerdrag', { indexPath: path.concat(i), latlng: ring[i] }); fireL(lay, 'pm:change', { latlngs: lay.getLatLngs() });
          });
          h.on('dragend', () => {
            h.setLatLng(ring[i]); h.getElement() && h.getElement().classList.remove('mld-snap'); snaps = null;
            fireL(lay, 'pm:markerdragend', { indexPath: path.concat(i) }); this._changed();
          });
          this._h.addLayer(h); vs.push(h);
          onHold(h, () => {
            if (ring.length <= min || !this._enabled) return;
            ring.splice(i, 1); redraw(lay); fireL(lay, 'pm:vertexremoved', { indexPath: path.concat(i), marker: h });
            this._changed(); this._build();
          });
        });
        if (!mids) return;
        const n = closed ? ring.length : ring.length - 1;
        for (let i = 0; i < n; i++) {
          const h = handle(map, midAt(i), 'mld-mid', true); let at = -1;
          const insert = p => { at = i + 1; ring.splice(at, 0, p); redraw(lay); fireL(lay, 'pm:vertexadded', { indexPath: path.concat(at), latlng: p, marker: h }); };
          h.on('dragstart', () => insert(ll(h.getLatLng().lat, h.getLatLng().lng)));
          h.on('drag', e => { if (at < 0) return; ring[at] = ll(e.latlng.lat, e.latlng.lng); redraw(lay); fireL(lay, 'pm:change', { latlngs: lay.getLatLngs() }); });
          h.on('dragend', () => { this._changed(); setTimeout(() => { if (this._enabled) this._build(); }, 0); });
          h.on('click', () => { insert(midAt(i)); this._changed(); this._build(); });
          this._h.addLayer(h); ms[i] = h;
        }
      });
    },
    _buildCircle() {
      const lay = this._layer, map = lay._map, isC = lay instanceof L.Circle;
      const edge = () => { const c = lay.getLatLng(), r = lay.getRadius(); return ll(c.lat, c.lng + r / (111320 * Math.max(0.01, Math.cos(c.lat * Math.PI / 180)))); };
      const mid = handle(map, lay.getLatLng(), '', true); let rim = null, snaps = null;
      mid.on('dragstart', () => { snaps = this._snapOn() ? snapTargets(this._pm(), lay) : null; fireL(lay, 'pm:markerdragstart', { indexPath: [0] }); });
      mid.on('drag', e => { const sn = snapAt(map, snaps, e.latlng, this._snapDist()); lay.setLatLng(sn || ll(e.latlng.lat, e.latlng.lng)); if (rim) rim.setLatLng(edge()); fireL(lay, 'pm:change', { latlng: lay.getLatLng() }); });
      mid.on('dragend', () => { mid.setLatLng(lay.getLatLng()); snaps = null; fireL(lay, 'pm:markerdragend', { indexPath: [0] }); this._changed(); });
      this._h.addLayer(mid);
      if (!isC) return;
      rim = handle(map, edge(), '', true);
      rim.on('drag', e => { const r = lay.getLatLng().distanceTo(e.latlng); if (r > 0.5) lay.setRadius(r); fireL(lay, 'pm:change', { radius: lay.getRadius() }); });
      rim.on('dragend', () => { rim.setLatLng(edge()); this._changed(); });
      this._h.addLayer(rim);
    },
    _snapOn() { const o = Object.assign({}, DEFAULTS, this._pm() ? this._pm().globalOptions : {}, this.options); return o.snappable !== false; },
    _snapDist() { const o = Object.assign({}, DEFAULTS, this._pm() ? this._pm().globalOptions : {}, this.options); return +o.snapDistance || 20; },
    _changed() { this._edited = true; fireL(this._layer, 'pm:edit'); },
    // ----- moving a whole line, area or circle by its body (edit mode, or drag mode) -----
    layerDragEnabled() { return this._dragOn; },
    dragging() { return !!(this._dragSt && this._dragSt.moved); },
    enableLayerDrag() {
      const lay = this._layer, map = lay._map; if (!map || this._dragOn || lay instanceof L.Marker) { if (lay instanceof L.Marker && map) this._markerDrag(true); return this; }
      this._dragOn = true; lay.on('pm:hit', nop); bodyDrag(map);
      return this;
    },
    disableLayerDrag() {
      const lay = this._layer;
      if (lay instanceof L.Marker) { if (!this._enabled) this._markerDrag(false); return this; }
      if (!this._dragOn) return this; this._dragOn = false; lay.off('pm:hit', nop);
      return this;
    },
    _dragStart() {
      const lay = this._layer;
      this._snap = lay instanceof L.CircleMarker ? lay.getLatLng() : mapLL(lay._latlngs, p => p);
      if (this._h) { this._h.clearLayers(); }
      fireL(lay, 'pm:dragstart');
    },
    _dragTo(dLat, dLng) {
      const lay = this._layer, sh = p => ll(p.lat + dLat, p.lng + dLng);
      if (lay instanceof L.CircleMarker) lay.setLatLng(sh(this._snap));
      else { lay._latlngs = mapLL(this._snap, sh); redraw(lay); }
      fireL(lay, 'pm:drag'); fireL(lay, 'pm:change');
    },
    _dragEnd() {
      const lay = this._layer; this._snap = null;
      fireL(lay, 'pm:dragend');
      if (this._enabled) { this._changed(); this._build(); }
    }
  };
  // one listener per map: a finger that goes down on a shape whose body drags moves it (and the map doesn't pan)
  function bodyDrag(map) {
    if (map._mldBody) return; map._mldBody = true;
    const ctr = map.getContainer(); let st = null, down = 0;
    const cpt = e => map.mouseEventToContainerPoint(e);
    function end(cancel) {
      if (!st) return; const s = st; st = null;
      document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', cc, true);
      if (s.re) map.dragging.enable();
      s.lay.pm._dragSt = null;
      if (s.moved) { if (cancel) s.lay.pm._dragTo(0, 0); s.lay.pm._dragEnd(); }
    }
    function move(e) {
      if (!st || e.pointerId !== st.id) return;
      const p = cpt(e);
      if (!st.moved) { if (p.distanceTo(st.p0) < 3) return; st.moved = true; st.lay.pm._dragStart(); }
      e.preventDefault(); e.stopPropagation();
      const at = map.containerPointToLatLng(p); st.lay.pm._dragTo(at.lat - st.ll0.lat, at.lng - st.ll0.lng);
    }
    const up = e => { if (st && e.pointerId === st.id) end(false); };
    const cc = e => { if (st && e.pointerId === st.id) end(true); };
    ctr.addEventListener('pointerdown', e => {
      down = e.isPrimary ? 1 : down + 1;
      if (st) { end(false); return; }   // a second finger: the map pinches as usual
      if (down > 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target && e.target.closest && e.target.closest('.leaflet-marker-icon, .leaflet-popup, .leaflet-control, .maplibregl-marker')) return;
      const p = cpt(e), lay = map._hitPath ? map._hitPath(p, 'pm:hit') : null;
      if (!lay || !lay.pm || !lay.pm._dragOn) return;
      st = { lay, id: e.pointerId, p0: p, ll0: map.containerPointToLatLng(p), moved: false, re: false };
      lay.pm._dragSt = st;
      if (map.dragging.enabled()) { map.dragging.disable(); st.re = true; }
      document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', cc, true);
    }, true);
    const lift = () => { down = Math.max(0, down - 1); };
    document.addEventListener('pointerup', lift, true); document.addEventListener('pointercancel', lift, true);
  }

  // =====================================================================================================================
  // the map's pm: modes and global options
  // =====================================================================================================================
  function MapPM(map) {
    this.map = map; this.globalOptions = {}; this._edit = false; this._remove = false; this._drag = false; this._watching = false; this._editOpt = {};
    const D = this.Draw = {};
    Object.keys(draws).forEach(s => { D[s] = new draws[s](this); });
    D.getShapes = () => ['Marker', 'CircleMarker', 'Line', 'Polygon', 'Rectangle', 'Circle'];
    D.getActiveShape = () => D.getShapes().find(s => D[s].enabled());
    D.enable = (s, o) => this.enableDraw(s, o);
    D.disable = () => this.disableDraw();
    D.setPathOptions = (o, merge) => this.setPathOptions(o, merge);
    this.Toolbar = { changeControlOrder: nop, createCustomControl: nop, copyDrawControl: nop, setBlockPosition: nop, toggleButton: nop, getControlOrder: () => [] };
    this.Keyboard = {};
  }
  MapPM.prototype = {
    // ----- options -----
    setGlobalOptions(o) {
      Object.assign(this.globalOptions, o || {});
      this.Draw.getShapes().forEach(s => this.Draw[s].setStyle());
      return this;
    },
    getGlobalOptions() { return Object.assign({}, DEFAULTS, this.globalOptions); },
    applyGlobalOptions() { return this; },
    setPathOptions(o, merge) { this.globalOptions.pathOptions = merge ? Object.assign({}, this.globalOptions.pathOptions, o) : o; return this; },
    setLang: nop, addControls: nop, removeControls: nop, toggleControls: nop, controlsVisible: () => false,
    _getContainingLayer() { const g = this.globalOptions.layerGroup; return g instanceof L.LayerGroup ? g : this.map; },
    // the places the modes act on: the drawing group when the app gave one, else every shape and pin not marked pmIgnore
    _eligible() {
      const g = this.globalOptions.layerGroup, out = [];
      const walk = grp => grp.eachLayer(l => { if (ignored(l)) return; if (l instanceof L.LayerGroup) walk(l); else if (editable(l) && l._map) out.push(l); });
      if (g instanceof L.LayerGroup) walk(g); else this.map.eachLayer(l => { if (editable(l)) out.push(l); });
      return out;
    },
    getGeomanLayers(asGroup) { const a = this._eligible(); return asGroup ? L.featureGroup(a) : a; },
    getGeomanDrawLayers(asGroup) { const a = this._eligible().filter(l => l._drawnByGeoman); return asGroup ? L.featureGroup(a) : a; },
    _inScope(l) { if (!editable(l)) return false; const g = this.globalOptions.layerGroup; if (!(g instanceof L.LayerGroup)) return true; let ok = false; const walk = grp => grp.eachLayer(x => { if (ok) return; if (x === l) ok = true; else if (x instanceof L.LayerGroup && !ignored(x)) walk(x); }); walk(g); return ok; },
    // ----- draw -----
    enableDraw(shape, o) {
      if (shape === 'Poly') shape = 'Polygon';
      const d = this.Draw[shape]; if (!d || typeof d.enable !== 'function') return this;
      this.disableDraw();
      d.enable(o);
      return this;
    },
    disableDraw() { this.Draw.getShapes().forEach(s => this.Draw[s].disable()); return this; },
    globalDrawModeEnabled() { return !!this.Draw.getActiveShape(); },
    // while drawing, a tap on a place adds a point instead of opening its card (as in geoman)
    _drawMode(on, shape) {
      this.map.fire('pm:globaldrawmodetoggled', { enabled: on, shape, map: this.map });
      this.map.eachLayer(l => {
        if (isTemp(l) || !(l instanceof L.Path || l instanceof L.Marker)) return;
        if (on) { if (l.getPopup && l.getPopup() && !l._mldPop) { l._mldPop = l.getPopup(); l.unbindPopup(); } }
        else if (l._mldPop) { const p = l._mldPop; delete l._mldPop; if (!l.getPopup()) l.bindPopup(p); }
      });
      if (!on) this._popsBack();
    },
    _popsBack() { const g = this.globalOptions.layerGroup; if (g instanceof L.LayerGroup) g.eachLayer(l => { if (l._mldPop && !this._remove) { const p = l._mldPop; delete l._mldPop; if (!l.getPopup()) l.bindPopup(p); } }); },
    // ----- edit -----
    globalEditModeEnabled() { return this._edit; },
    enableGlobalEditMode(o) {
      if (this._edit) return this;
      this._edit = true; this._editOpt = Object.assign({}, this.globalOptions, o || {});
      this._eligible().forEach(l => l.pm.enable(this._editOpt));
      this._watch();
      this.map.fire('pm:globaleditmodetoggled', { enabled: true, map: this.map });
      return this;
    },
    disableGlobalEditMode() {
      if (!this._edit) return this;
      this._edit = false;
      this._eligible().forEach(l => l.pm.disable());
      this._watch();
      this.map.fire('pm:globaleditmodetoggled', { enabled: false, map: this.map });
      return this;
    },
    toggleGlobalEditMode(o) { return this._edit ? this.disableGlobalEditMode() : this.enableGlobalEditMode(o); },
    // ----- remove -----
    globalRemovalModeEnabled() { return this._remove; },
    enableGlobalRemovalMode() {
      if (this._remove) return this;
      this._remove = true;
      this._eligible().forEach(l => this._arm(l, true));
      this._watch();
      this.map.fire('pm:globalremovalmodetoggled', { enabled: true, map: this.map });
      return this;
    },
    disableGlobalRemovalMode() {
      if (!this._remove) return this;
      this._remove = false;
      this._eligible().forEach(l => this._arm(l, false));
      this._watch();
      this.map.fire('pm:globalremovalmodetoggled', { enabled: false, map: this.map });
      return this;
    },
    toggleGlobalRemovalMode() { return this._remove ? this.disableGlobalRemovalMode() : this.enableGlobalRemovalMode(); },
    _arm(l, on) {
      if (on) {
        if (l._mldRm) return; l._mldRm = true;
        if (l.getPopup && l.getPopup() && !l._mldPop) { l._mldPop = l.getPopup(); l.unbindPopup(); }
        l.on('click', this._rmClick, this);
      } else {
        if (!l._mldRm) return; delete l._mldRm;
        l.off('click', this._rmClick, this);
        if (l._mldPop && !this.globalDrawModeEnabled()) { const p = l._mldPop; delete l._mldPop; if (!l.getPopup()) l.bindPopup(p); }
      }
    },
    _rmClick(e) {
      const l = e && (e.sourceTarget || e.target); if (!l || !this._remove) return;
      if (e.originalEvent) e.originalEvent._stopped = true;
      this._removeLayer(l);
    },
    _removeLayer(l) {
      this._arm(l, false);
      if (l.pm && l.pm._enabled) l.pm.disable();
      const g = this._getContainingLayer();
      if (g !== this.map && g.hasLayer && g.hasLayer(l)) g.removeLayer(l);
      if (l._map) l.remove();
      const shape = shapeOf(l);
      l.fire('pm:remove', { layer: l, shape }, true);
      this.map.fire('pm:remove', { layer: l, shape });
    },
    // ----- drag -----
    globalDragModeEnabled() { return this._drag; },
    enableGlobalDragMode() {
      if (this._drag) return this;
      this._drag = true;
      this._eligible().forEach(l => l.pm.enableLayerDrag());
      this._watch();
      this.map.fire('pm:globaldragmodetoggled', { enabled: true, map: this.map });
      return this;
    },
    disableGlobalDragMode() {
      if (!this._drag) return this;
      this._drag = false;
      this._eligible().forEach(l => { if (!l.pm._enabled) l.pm.disableLayerDrag(); });
      this._watch();
      this.map.fire('pm:globaldragmodetoggled', { enabled: false, map: this.map });
      return this;
    },
    toggleGlobalDragMode() { return this._drag ? this.disableGlobalDragMode() : this.enableGlobalDragMode(); },
    globalCutModeEnabled: () => false, enableGlobalCutMode: nop, disableGlobalCutMode: nop, toggleGlobalCutMode: nop,
    globalRotateModeEnabled: () => false, enableGlobalRotateMode: nop, disableGlobalRotateMode: nop, toggleGlobalRotateMode: nop,
    // a place added while a mode is on (a load, an import) joins that mode
    _watch() {
      const any = this._edit || this._remove || this._drag;
      if (any && !this._watching) { this._watching = true; this.map.on('layeradd', this._added, this); }
      else if (!any && this._watching) { this._watching = false; this.map.off('layeradd', this._added, this); }
    },
    _added(e) {
      const l = e && e.layer; if (!l || !this._inScope(l)) return;
      setTimeout(() => {
        if (!l._map) return;
        if (this._edit && !l.pm._enabled) l.pm.enable(this._editOpt);
        if (this._drag) l.pm.enableLayerDrag();
        if (this._remove) this._arm(l, true);
      }, 0);
    }
  };

  // answer anything else geoman has with "off" instead of throwing
  const soft = t => new Proxy(t, { get: (o, k) => (k in o ? o[k] : (typeof k === 'string' && k[0] !== '_' ? function () { return undefined; } : undefined)) });
  L.Map.prototype._pmMap = function () { return new MapPM(this); };
  Object.defineProperty(L.Layer.prototype, 'pm', { configurable: true, get() { return this._pmReal || (this._pmReal = soft(new LayerPM(this))); } });
  L.PM = { version: '2.20.9-maplibre', Map: MapPM, Draw: draws, Edit: LayerPM, setOptIn: nop, reInitLayer: nop, initialize: nop,
    Utils: { findLayers: map => (map.pm ? map.pm._eligible() : []), disablePopup(l) { if (l.getPopup && l.getPopup()) { l._tempPopupCopy = l.getPopup(); l.unbindPopup(); } }, enablePopup(l) { if (l._tempPopupCopy) { l.bindPopup(l._tempPopupCopy); delete l._tempPopupCopy; } } } };
})();
