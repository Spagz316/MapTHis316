// MapTHis316 MapLibre test (stage 1): a Leaflet-shaped layer over MapLibre GL JS.
// It defines a global `L` with the part of Leaflet 1.9.4 this app uses, so the app's ~120 add-on files keep running
// while the map itself is drawn by MapLibre (vendor/maplibre-gl-5.24.2, BSD-3-Clause), with spin and tilt.
// - Zoom numbers keep Leaflet's meaning (256 px world at zoom 0): MapLibre zoom = app zoom - 1.
// - Tile layers become raster sources; custom tile layers (createTile / getTileUrl) go through the "mlt" protocol.
// - Lines, shapes and dots go into one GeoJSON source per pane; markers and popups are DOM elements kept in their pane.
// - Panes are real DOM elements (for the app's CSS and code); their z-index decides the drawing order.
// - Drawing (leaflet-geoman's map.pm, layer.pm) comes from ml-draw.js (stage 3), loaded after this file; the stub below
//   only answers when ml-draw.js is missing. See PORT-STATUS.md.
// No outside hosts, no eval, no innerHTML with outside data (popup and icon HTML come from the app's own code, as in Leaflet).
(function () {
  'use strict';
  const ml = window.maplibregl;
  if (!ml) { console.error('MapLibre GL JS did not load'); return; }
  const L = {}; const oldL = window.L; window.L = L;
  L.version = '1.9.4-maplibre'; L.maplibre = true; L.noConflict = () => { window.L = oldL; return L; };

  // ---------- Util ----------
  let lastId = 0;
  const stamp = o => { if (o._leaflet_id == null) o._leaflet_id = ++lastId; return o._leaflet_id; };
  const extend = (dest, ...src) => { for (const s of src) if (s) for (const k in s) dest[k] = s[k]; return dest; };
  const setOptions = (obj, options) => {
    if (!Object.prototype.hasOwnProperty.call(obj, 'options')) obj.options = obj.options ? Object.create(obj.options) : {};
    for (const k in options) obj.options[k] = options[k];
    return obj.options;
  };
  const splitWords = s => String(s).trim().split(/\s+/).filter(Boolean);
  const templateRe = /\{ *([\w_ -]+) *\}/g;
  const template = (str, data) => String(str).replace(templateRe, (m, key) => { let v = data[key]; if (v === undefined) return ''; if (typeof v === 'function') v = v(data); return v; });
  const raf = fn => requestAnimationFrame(fn);
  const Util = L.Util = {
    extend, stamp, setOptions, template, splitWords, create: Object.create,
    bind: (fn, obj, ...args) => fn.bind(obj, ...args),
    falseFn: () => false, isArray: Array.isArray, indexOf: (a, x) => a.indexOf(x), trim: s => String(s).trim(),
    formatNum: (n, p) => { const pow = Math.pow(10, p === undefined ? 6 : p); return Math.round(n * pow) / pow; },
    wrapNum: (x, range, includeMax) => { const max = range[1], min = range[0], d = max - min; return x === max && includeMax ? x : ((x - min) % d + d) % d + min; },
    requestAnimFrame: (fn, ctx) => requestAnimationFrame(ctx ? fn.bind(ctx) : fn), cancelAnimFrame: id => { if (id) cancelAnimationFrame(id); },
    throttle(fn, time, ctx) { let lock = false, args = null; const later = () => { lock = false; if (args) { wrapper.apply(ctx, args); args = null; } }; const wrapper = function (...a) { if (lock) args = a; else { fn.apply(ctx, a); setTimeout(later, time); lock = true; } }; return wrapper; },
    emptyImageUrl: 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',
    get lastId() { return lastId; }
  };
  L.extend = extend; L.stamp = stamp; L.setOptions = setOptions; L.bind = Util.bind;

  // ---------- Class ----------
  function Class() { }
  Class.extend = function (props) {
    const parent = this;
    const NewClass = function (...args) {
      setOptions(this, {});   // own options object, so instances never write on the prototype's
      if (this.initialize) this.initialize.apply(this, args);
      this.callInitHooks();
    };
    const parentProto = NewClass.__super__ = parent.prototype;
    const proto = Object.create(parentProto);
    proto.constructor = NewClass; NewClass.prototype = proto;
    for (const k in parent) if (Object.prototype.hasOwnProperty.call(parent, k) && k !== 'prototype' && k !== '__super__') NewClass[k] = parent[k];
    if (props.statics) extend(NewClass, props.statics);
    if (props.includes) (Array.isArray(props.includes) ? props.includes : [props.includes]).forEach(i => extend(proto, i));
    for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(props))) if (k !== 'statics' && k !== 'includes' && k !== 'options') Object.defineProperty(proto, k, d);
    proto.options = parentProto.options ? Object.create(parentProto.options) : {};
    if (props.options) extend(proto.options, props.options);
    proto._initHooks = [];
    proto.callInitHooks = function () {
      if (this._initHooksCalled) return;
      if (parentProto.callInitHooks) parentProto.callInitHooks.call(this);
      this._initHooksCalled = true;
      for (const h of proto._initHooks) h.call(this);
    };
    return NewClass;
  };
  Class.include = function (props) { const o = this.prototype.options; Object.defineProperties(this.prototype, Object.getOwnPropertyDescriptors(props)); if (props.options) { this.prototype.options = o; this.mergeOptions(props.options); } return this; };
  Class.mergeOptions = function (o) { extend(this.prototype.options, o); return this; };
  Class.addInitHook = function (fn, ...args) { const init = typeof fn === 'function' ? fn : function () { this[fn].apply(this, args); }; this.prototype._initHooks = this.prototype._initHooks || []; this.prototype._initHooks.push(init); return this; };
  Class.prototype.callInitHooks = function () { };
  L.Class = Class;

  // ---------- Events ----------
  const Events = {
    on(types, fn, context) {
      if (types && typeof types === 'object') { for (const t in types) splitWords(t).forEach(tt => this._on(tt, types[t], fn)); }
      else splitWords(types).forEach(t => this._on(t, fn, context));
      return this;
    },
    off(types, fn, context) {
      if (!arguments.length) { delete this._events; return this; }
      if (types && typeof types === 'object') { for (const t in types) splitWords(t).forEach(tt => this._off(tt, types[t], fn)); }
      else { const rm = arguments.length === 1; splitWords(types).forEach(t => rm ? this._off(t) : this._off(t, fn, context)); }
      return this;
    },
    _on(type, fn, ctx) {
      if (typeof fn !== 'function') return;
      this._events = this._events || {};
      const list = this._events[type] || (this._events[type] = []);
      if (ctx === this) ctx = undefined;
      for (const l of list) if (l.fn === fn && l.ctx === ctx) return;
      list.push({ fn, ctx });
      if (this._onListen) this._onListen(type);
    },
    _off(type, fn, ctx) {
      if (!this._events || !this._events[type]) return;
      if (!fn) { this._events[type] = []; return; }
      if (ctx === this) ctx = undefined;
      this._events[type] = this._events[type].filter(l => !(l.fn === fn && l.ctx === ctx));
    },
    fire(type, data, propagate) {
      if (!this.listens(type, propagate)) return this;
      const event = extend({}, data, { type, target: this, sourceTarget: (data && data.sourceTarget) || this });
      if (this._events && this._events[type]) {
        for (const l of this._events[type].slice()) l.fn.call(l.ctx || this, event);
      }
      if (propagate) this._propagateEvent(event);
      return this;
    },
    listens(type, propagate) {
      if (this._events && this._events[type] && this._events[type].length) return true;
      if (propagate && this._eventParents) for (const id in this._eventParents) if (this._eventParents[id].listens(type, propagate)) return true;
      return false;
    },
    once(types, fn, context) {
      if (types && typeof types === 'object') { for (const t in types) this.once(t, types[t], fn); return this; }
      const handler = () => { this.off(types, fn, context).off(types, handler, context); };
      return this.on(types, fn, context).on(types, handler, context);
    },
    addEventParent(obj) { this._eventParents = this._eventParents || {}; this._eventParents[stamp(obj)] = obj; return this; },
    removeEventParent(obj) { if (this._eventParents) delete this._eventParents[stamp(obj)]; return this; },
    _propagateEvent(e) { for (const id in this._eventParents) this._eventParents[id].fire(e.type, extend({ layer: e.target, propagatedFrom: e.target }, e), true); }
  };
  Events.addEventListener = Events.on; Events.removeEventListener = Events.off; Events.clearAllEventListeners = Events.off;
  Events.addOneTimeEventListener = Events.once; Events.fireEvent = Events.fire; Events.hasEventListeners = Events.listens;
  L.Mixin = { Events };
  L.Evented = Class.extend(Events);

  // ---------- geometry ----------
  // a DOM event seen through a line that was tapped: target is the line's stand-in element; everything else (flags set
  // on it, preventDefault, stopPropagation) goes to the real event
  function pathEvent(oe, el) {
    if (!oe || !el) return oe;
    return new Proxy(oe, { get(t, k) { if (k === 'target' || k === 'srcElement') return el; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set(t, k, v) { t[k] = v; return true; } });
  }
  function Point(x, y, round) { this.x = round ? Math.round(x) : x; this.y = round ? Math.round(y) : y; }
  Point.prototype = {
    clone() { return new Point(this.x, this.y); },
    add(p) { p = toPoint(p); return new Point(this.x + p.x, this.y + p.y); },
    subtract(p) { p = toPoint(p); return new Point(this.x - p.x, this.y - p.y); },
    multiplyBy(n) { return new Point(this.x * n, this.y * n); },
    divideBy(n) { return new Point(this.x / n, this.y / n); },
    scaleBy(p) { return new Point(this.x * p.x, this.y * p.y); },
    unscaleBy(p) { return new Point(this.x / p.x, this.y / p.y); },
    round() { return new Point(Math.round(this.x), Math.round(this.y)); },
    floor() { return new Point(Math.floor(this.x), Math.floor(this.y)); },
    ceil() { return new Point(Math.ceil(this.x), Math.ceil(this.y)); },
    trunc() { return new Point(Math.trunc(this.x), Math.trunc(this.y)); },
    distanceTo(p) { p = toPoint(p); return Math.hypot(p.x - this.x, p.y - this.y); },
    equals(p) { p = toPoint(p); return p.x === this.x && p.y === this.y; },
    contains(p) { p = toPoint(p); return Math.abs(p.x) <= Math.abs(this.x) && Math.abs(p.y) <= Math.abs(this.y); },
    toString() { return `Point(${Util.formatNum(this.x)}, ${Util.formatNum(this.y)})`; }
  };
  function toPoint(x, y, round) {
    if (x instanceof Point) return x;
    if (Array.isArray(x)) return new Point(x[0], x[1]);
    if (x === undefined || x === null) return x;
    if (typeof x === 'object' && 'x' in x && 'y' in x) return new Point(x.x, x.y);
    return new Point(x, y, round);
  }
  function Bounds(a, b) { if (!a) return; const pts = b ? [a, b] : a; for (const p of pts) this.extend(p); }
  Bounds.prototype = {
    extend(o) { let a, b; if (o instanceof Bounds) { a = o.min; b = o.max; } else { a = b = toPoint(o); } if (!a) return this;
      if (!this.min && !this.max) { this.min = a.clone(); this.max = b.clone(); } else { this.min.x = Math.min(a.x, this.min.x); this.max.x = Math.max(b.x, this.max.x); this.min.y = Math.min(a.y, this.min.y); this.max.y = Math.max(b.y, this.max.y); } return this; },
    getCenter(round) { return toPoint((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, round); },
    getBottomLeft() { return toPoint(this.min.x, this.max.y); }, getTopRight() { return toPoint(this.max.x, this.min.y); },
    getTopLeft() { return this.min; }, getBottomRight() { return this.max; }, getSize() { return this.max.subtract(this.min); },
    contains(o) { let min, max; if (o instanceof Bounds) { min = o.min; max = o.max; } else { min = max = toPoint(o); } return min.x >= this.min.x && max.x <= this.max.x && min.y >= this.min.y && max.y <= this.max.y; },
    intersects(b) { b = toBounds(b); return b.max.x >= this.min.x && b.min.x <= this.max.x && b.max.y >= this.min.y && b.min.y <= this.max.y; },
    overlaps(b) { b = toBounds(b); return b.max.x > this.min.x && b.min.x < this.max.x && b.max.y > this.min.y && b.min.y < this.max.y; },
    isValid() { return !!(this.min && this.max); },
    pad(r) { const dx = Math.abs(this.min.x - this.max.x) * r, dy = Math.abs(this.min.y - this.max.y) * r; return toBounds(toPoint(this.min.x - dx, this.min.y - dy), toPoint(this.max.x + dx, this.max.y + dy)); },
    equals(b) { return !!b && this.min.equals(b.getTopLeft()) && this.max.equals(b.getBottomRight()); }
  };
  const toBounds = (a, b) => (!a || a instanceof Bounds) ? a : new Bounds(a, b);

  function LatLng(lat, lng, alt) {
    if (isNaN(lat) || isNaN(lng)) throw new Error('Invalid LatLng object: (' + lat + ', ' + lng + ')');
    this.lat = +lat; this.lng = +lng; if (alt !== undefined) this.alt = +alt;
  }
  const R_EARTH = 6371000, D2R = Math.PI / 180;
  const havers = (a, b) => { const lat1 = a.lat * D2R, lat2 = b.lat * D2R, sDLat = Math.sin((b.lat - a.lat) * D2R / 2), sDLon = Math.sin((b.lng - a.lng) * D2R / 2);
    const h = sDLat * sDLat + Math.cos(lat1) * Math.cos(lat2) * sDLon * sDLon; return R_EARTH * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)); };
  LatLng.prototype = {
    equals(o, margin) { if (!o) return false; o = toLatLng(o); const m = Math.max(Math.abs(this.lat - o.lat), Math.abs(this.lng - o.lng)); return m <= (margin === undefined ? 1.0E-9 : margin); },
    toString(p) { return 'LatLng(' + Util.formatNum(this.lat, p) + ', ' + Util.formatNum(this.lng, p) + ')'; },
    distanceTo(o) { return havers(this, toLatLng(o)); },
    wrap() { return new LatLng(this.lat, Util.wrapNum(this.lng, [-180, 180], true), this.alt); },
    toBounds(size) { const lat = 180 * size / 40075017, lng = lat / Math.cos(Math.PI / 180 * this.lat); return toLatLngBounds([this.lat - lat, this.lng - lng], [this.lat + lat, this.lng + lng]); },
    clone() { return new LatLng(this.lat, this.lng, this.alt); }
  };
  function toLatLng(a, b, c) {
    if (a instanceof LatLng) return a;
    if (Array.isArray(a) && typeof a[0] !== 'object') { if (a.length === 3) return new LatLng(a[0], a[1], a[2]); if (a.length === 2) return new LatLng(a[0], a[1]); return null; }
    if (a === undefined || a === null) return a;
    if (typeof a === 'object' && 'lat' in a) return new LatLng(a.lat, 'lng' in a ? a.lng : a.lon, a.alt);
    if (b === undefined) return null;
    return new LatLng(a, b, c);
  }
  function LatLngBounds(c1, c2) { if (!c1) return; const pts = c2 ? [c1, c2] : c1; for (const p of pts) this.extend(p); }
  LatLngBounds.prototype = {
    extend(obj) {
      const sw = this._southWest, ne = this._northEast; let sw2, ne2;
      if (obj instanceof LatLng) { sw2 = obj; ne2 = obj; }
      else if (obj instanceof LatLngBounds) { sw2 = obj._southWest; ne2 = obj._northEast; if (!sw2 || !ne2) return this; }
      else return obj ? this.extend(toLatLng(obj) || toLatLngBounds(obj)) : this;
      if (!sw && !ne) { this._southWest = new LatLng(sw2.lat, sw2.lng); this._northEast = new LatLng(ne2.lat, ne2.lng); }
      else { sw.lat = Math.min(sw2.lat, sw.lat); sw.lng = Math.min(sw2.lng, sw.lng); ne.lat = Math.max(ne2.lat, ne.lat); ne.lng = Math.max(ne2.lng, ne.lng); }
      return this;
    },
    pad(r) { const sw = this._southWest, ne = this._northEast, h = Math.abs(sw.lat - ne.lat) * r, w = Math.abs(sw.lng - ne.lng) * r;
      return new LatLngBounds(new LatLng(sw.lat - h, sw.lng - w), new LatLng(ne.lat + h, ne.lng + w)); },
    getCenter() { return new LatLng((this._southWest.lat + this._northEast.lat) / 2, (this._southWest.lng + this._northEast.lng) / 2); },
    getSouthWest() { return this._southWest; }, getNorthEast() { return this._northEast; },
    getNorthWest() { return new LatLng(this.getNorth(), this.getWest()); }, getSouthEast() { return new LatLng(this.getSouth(), this.getEast()); },
    getWest() { return this._southWest.lng; }, getSouth() { return this._southWest.lat; }, getEast() { return this._northEast.lng; }, getNorth() { return this._northEast.lat; },
    contains(obj) {
      if (typeof obj[0] === 'number' || obj instanceof LatLng || 'lat' in obj) obj = toLatLng(obj); else obj = toLatLngBounds(obj);
      const sw = this._southWest, ne = this._northEast; let sw2, ne2;
      if (obj instanceof LatLngBounds) { sw2 = obj.getSouthWest(); ne2 = obj.getNorthEast(); } else { sw2 = ne2 = obj; }
      return sw2.lat >= sw.lat && ne2.lat <= ne.lat && sw2.lng >= sw.lng && ne2.lng <= ne.lng;
    },
    intersects(b) { b = toLatLngBounds(b); const sw = this._southWest, ne = this._northEast, sw2 = b.getSouthWest(), ne2 = b.getNorthEast();
      return ne2.lat >= sw.lat && sw2.lat <= ne.lat && ne2.lng >= sw.lng && sw2.lng <= ne.lng; },
    overlaps(b) { b = toLatLngBounds(b); const sw = this._southWest, ne = this._northEast, sw2 = b.getSouthWest(), ne2 = b.getNorthEast();
      return ne2.lat > sw.lat && sw2.lat < ne.lat && ne2.lng > sw.lng && sw2.lng < ne.lng; },
    toBBoxString() { return [this.getWest(), this.getSouth(), this.getEast(), this.getNorth()].join(','); },
    equals(b, m) { if (!b) return false; b = toLatLngBounds(b); return this._southWest.equals(b.getSouthWest(), m) && this._northEast.equals(b.getNorthEast(), m); },
    isValid() { return !!(this._southWest && this._northEast); }
  };
  function toLatLngBounds(a, b) { if (a instanceof LatLngBounds) return a; return new LatLngBounds(a, b); }
  L.Point = Point; L.point = toPoint; L.Bounds = Bounds; L.bounds = toBounds;
  L.LatLng = LatLng; L.latLng = toLatLng; L.LatLngBounds = LatLngBounds; L.latLngBounds = toLatLngBounds;

  // ---------- projection (Leaflet's EPSG:3857 maths, for project / unproject at any zoom) ----------
  const R_MERC = 6378137, MAX_LAT = 85.0511287798;
  const SphericalMercator = {
    R: R_MERC, MAX_LATITUDE: MAX_LAT,
    project(ll) { const lat = Math.max(Math.min(MAX_LAT, ll.lat), -MAX_LAT), s = Math.sin(lat * D2R); return new Point(R_MERC * ll.lng * D2R, R_MERC * Math.log((1 + s) / (1 - s)) / 2); },
    unproject(p) { return new LatLng((2 * Math.atan(Math.exp(p.y / R_MERC)) - Math.PI / 2) / D2R, p.x / D2R / R_MERC); },
    bounds: new Bounds([-R_MERC * Math.PI, -R_MERC * Math.PI], [R_MERC * Math.PI, R_MERC * Math.PI])
  };
  const scaleAt = z => 256 * Math.pow(2, z), TS = 0.5 / (Math.PI * R_MERC);
  const CRS3857 = {
    code: 'EPSG:3857', projection: SphericalMercator, infinite: false, wrapLng: [-180, 180], R: R_EARTH,
    latLngToPoint(ll, z) { const p = SphericalMercator.project(toLatLng(ll)), s = scaleAt(z); return new Point(s * (TS * p.x + 0.5), s * (-TS * p.y + 0.5)); },
    pointToLatLng(pt, z) { pt = toPoint(pt); const s = scaleAt(z); return SphericalMercator.unproject(new Point((pt.x / s - 0.5) / TS, (pt.y / s - 0.5) / -TS)); },
    project(ll) { return SphericalMercator.project(ll); }, unproject(p) { return SphericalMercator.unproject(p); },
    scale: scaleAt, zoom: s => Math.log(s / 256) / Math.LN2,
    distance: (a, b) => havers(toLatLng(a), toLatLng(b)),
    wrapLatLng(ll) { const lng = Util.wrapNum(ll.lng, [-180, 180], true); return new LatLng(ll.lat, lng, ll.alt); },
    getProjectedBounds(z) { const s = scaleAt(z); return new Bounds([0, 0], [s, s]); }
  };
  L.Projection = { SphericalMercator }; L.CRS = { EPSG3857: CRS3857, Earth: CRS3857, EPSG900913: CRS3857 };

  // ---------- DomUtil / DomEvent / Browser ----------
  const DomUtil = L.DomUtil = {
    get: id => typeof id === 'string' ? document.getElementById(id) : id,
    create(tag, className, container) { const el = document.createElement(tag); el.className = className || ''; if (container) container.appendChild(el); return el; },
    remove: el => { if (el && el.parentNode) el.parentNode.removeChild(el); },
    empty: el => { while (el.firstChild) el.removeChild(el.firstChild); },
    toFront: el => { const p = el.parentNode; if (p && p.lastChild !== el) p.appendChild(el); },
    toBack: el => { const p = el.parentNode; if (p && p.firstChild !== el) p.insertBefore(el, p.firstChild); },
    hasClass: (el, n) => el.classList.contains(n),
    addClass: (el, n) => { splitWords(n).forEach(c => el.classList.add(c)); },
    removeClass: (el, n) => { splitWords(n).forEach(c => el.classList.remove(c)); },
    setClass: (el, n) => { el.className = n; }, getClass: el => el.className,
    setOpacity: (el, v) => { el.style.opacity = v; },
    setTransform(el, offset, scale) { const p = offset || new Point(0, 0); el.style.transform = 'translate3d(' + p.x + 'px,' + p.y + 'px,0)' + (scale ? ' scale(' + scale + ')' : ''); },
    setPosition(el, point) { el._leaflet_pos = point; DomUtil.setTransform(el, point); },
    getPosition: el => el._leaflet_pos || new Point(0, 0),
    getStyle(el, s) { return el.style[s] || (getComputedStyle(el) || {})[s] || null; },
    disableTextSelection() { }, enableTextSelection() { }, disableImageDrag() { }, enableImageDrag() { },
    preventOutline() { }, restoreOutline() { },
    getScale(el) { const r = el.getBoundingClientRect(); return { x: r.width / el.offsetWidth || 1, y: r.height / el.offsetHeight || 1, boundingClientRect: r }; },
    TRANSFORM: 'transform', TRANSITION: 'transition', TRANSITION_END: 'transitionend'
  };
  const domHandlers = new WeakMap();
  const DomEvent = L.DomEvent = {
    on(obj, types, fn, ctx) {
      if (types && typeof types === 'object') { for (const t in types) DomEvent.on(obj, t, types[t], fn); return DomEvent; }
      splitWords(types).forEach(type => {
        let m = domHandlers.get(obj); if (!m) { m = []; domHandlers.set(obj, m); }
        if (m.some(h => h.type === type && h.fn === fn && h.ctx === ctx)) return;
        const handler = e => fn.call(ctx || obj, e || window.event);
        m.push({ type, fn, ctx, handler });
        obj.addEventListener(type === 'mousewheel' ? 'wheel' : type, handler, type === 'touchstart' || type === 'touchmove' || type === 'wheel' || type === 'mousewheel' ? { passive: false } : false);
      });
      return DomEvent;
    },
    off(obj, types, fn, ctx) {
      const m = domHandlers.get(obj); if (!m) return DomEvent;
      if (types && typeof types === 'object') { for (const t in types) DomEvent.off(obj, t, types[t], fn); return DomEvent; }
      const ts = types ? splitWords(types) : null;
      for (let i = m.length - 1; i >= 0; i--) { const h = m[i]; if ((!ts || ts.includes(h.type)) && (!fn || h.fn === fn) && (ctx === undefined || h.ctx === ctx)) { obj.removeEventListener(h.type === 'mousewheel' ? 'wheel' : h.type, h.handler, false); m.splice(i, 1); } }
      return DomEvent;
    },
    stopPropagation(e) { if (e.stopPropagation) e.stopPropagation(); else if (e.originalEvent) e.originalEvent._stopped = true; else e.cancelBubble = true; return DomEvent; },
    preventDefault(e) { if (e.preventDefault) e.preventDefault(); else if (e.originalEvent && e.originalEvent.preventDefault) e.originalEvent.preventDefault(); else e.returnValue = false; return DomEvent; },
    stop(e) { DomEvent.preventDefault(e); DomEvent.stopPropagation(e); return DomEvent; },
    disableScrollPropagation(el) { DomEvent.on(el, 'wheel', DomEvent.stopPropagation); return DomEvent; },
    disableClickPropagation(el) { DomEvent.on(el, 'mousedown touchstart dblclick contextmenu', DomEvent.stopPropagation); el._leaflet_disable_click = true; return DomEvent; },
    getMousePosition(e, container) { if (!container) return new Point(e.clientX, e.clientY); const r = container.getBoundingClientRect(), sx = r.width / container.offsetWidth || 1, sy = r.height / container.offsetHeight || 1; return new Point((e.clientX - r.left) / sx - container.clientLeft, (e.clientY - r.top) / sy - container.clientTop); },
    getWheelDelta(e) { return -e.deltaY / (e.deltaMode === 1 ? 0.05 : e.deltaMode === 2 ? 0.0017 : 1) / 3; },
    isExternalTarget(el, e) { let rel = e.relatedTarget; if (!rel) return true; try { while (rel && rel !== el) rel = rel.parentNode; } catch { return false; } return rel !== el; }
  };
  DomEvent.addListener = DomEvent.on; DomEvent.removeListener = DomEvent.off;
  const ua = navigator.userAgent.toLowerCase();
  L.Browser = { touch: true, touchNative: 'ontouchstart' in window, pointer: !!window.PointerEvent, mobile: /mobi|android/.test(ua), android: ua.includes('android'),
    safari: ua.includes('safari') && !ua.includes('chrome'), chrome: ua.includes('chrome'), retina: (window.devicePixelRatio || 1) > 1, any3d: true, webkit3d: true, gecko3d: false, ie: false, edge: false, mac: /mac/.test(ua), linux: /linux/.test(ua), canvas: true, svg: true, vml: false };

  // ---------- layers: base ----------
  const pmStub = (() => {   // leaflet-geoman is not ported yet (stage 3): every call answers "off" without throwing
    const no = () => false, nop = function () { return this; };
    const draw = () => ({ enabled: no, enable: nop, disable: nop, toggle: nop, _finishShape: nop, _removeLastVertex: nop, setOptions: nop });
    const base = { enabled: no, enable: nop, disable: nop, toggleEdit: nop, setOptions: nop, getOptions: () => ({}), remove: nop, hasSelfIntersection: no, layerDragEnabled: no, dragging: no };
    return { layer: () => new Proxy(extend({}, base), { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? nop : undefined)) }), draw };
  })();
  L.Layer = L.Evented.extend({
    options: { pane: 'overlayPane', attribution: null, bubblingMouseEvents: true },
    addTo(map) { map.addLayer(this); return this; },
    remove() { return this.removeFrom(this._map || this._mapToAdd); },
    removeFrom(obj) { if (obj) obj.removeLayer(this); return this; },
    getPane(name) { return this._map.getPane(name ? (this.options[name] || name) : this.options.pane); },
    addInteractiveTarget(el) { el._mlLayer = this; return this; },
    removeInteractiveTarget(el) { delete el._mlLayer; return this; },
    getAttribution() { return this.options.attribution; },
    _layerAdd() { },
    // tooltips are not ported yet: kept quiet
    bindTooltip(c, o) { this._tooltipContent = c; return this; }, unbindTooltip() { return this; }, openTooltip() { return this; }, closeTooltip() { return this; },
    toggleTooltip() { return this; }, isTooltipOpen() { return false; }, setTooltipContent(c) { this._tooltipContent = c; return this; }, getTooltip() { return null; }
  });
  Object.defineProperty(L.Layer.prototype, 'pm', { configurable: true, get() { return this._pmStub || (this._pmStub = pmStub.layer()); } });

  // ---------- the map ----------
  const DEF_Z = { mapPane: 0, tilePane: 200, overlayPane: 400, shadowPane: 500, markerPane: 600, tooltipPane: 650, popupPane: 700 };
  const ML_DPR_Z = 1;   // MapLibre zoom = app (Leaflet) zoom - 1
  L.Map = L.Evented.extend({
    options: { crs: CRS3857, center: undefined, zoom: undefined, minZoom: undefined, maxZoom: undefined, layers: [], maxBounds: undefined, renderer: undefined,
      zoomAnimation: true, zoomAnimationThreshold: 4, fadeAnimation: true, markerZoomAnimation: true, zoomSnap: 1, zoomDelta: 1, trackResize: true,
      dragging: true, touchZoom: true, doubleClickZoom: true, scrollWheelZoom: true, boxZoom: true, keyboard: true, tap: true, closePopupOnClick: true,
      attributionControl: true, zoomControl: true, rotate: true, pitch: true, maxPitch: 60 },
    initialize(id, options) {
      options = setOptions(this, options);
      const el = this._container = DomUtil.get(id);
      if (!el) throw new Error('Map container not found.');
      if (el._leaflet_id) throw new Error('Map container is already initialized.');
      stamp(el);
      this._layers = {}; this._panes = {}; this._paneRenderers = {}; this._vslots = {}; this._order = []; this._seq = 0; this._tilesById = {};
      this._handlers = []; this._popup = null; this._styleQ = []; this._mkSet = new Set(); this._zk = null;
      el.classList.add('leaflet-container', 'leaflet-touch', 'leaflet-grab', 'leaflet-touch-drag', 'leaflet-touch-zoom', 'mlt-map');
      if (L.Browser.retina) el.classList.add('leaflet-retina');
      const c = options.center ? toLatLng(options.center) : new LatLng(0, 0), z = options.zoom != null ? options.zoom : 1;
      const m = this._ml = new ml.Map({
        container: el, style: { version: 8, sources: {}, layers: [] }, center: [c.lng, c.lat], zoom: z - ML_DPR_Z,
        minZoom: Math.max(-2, (options.minZoom != null ? options.minZoom : 0) - ML_DPR_Z), maxZoom: (options.maxZoom != null ? options.maxZoom : 22) - ML_DPR_Z,
        maxPitch: options.maxPitch, attributionControl: false, dragRotate: options.rotate !== false, pitchWithRotate: options.pitch !== false,
        touchPitch: options.pitch !== false, touchZoomRotate: options.touchZoom !== false, dragPan: options.dragging !== false,
        scrollZoom: options.scrollWheelZoom !== false, doubleClickZoom: options.doubleClickZoom !== false, boxZoom: options.boxZoom !== false,
        keyboard: options.keyboard !== false, trackResize: options.trackResize !== false, clickTolerance: 3, fadeDuration: 150, renderWorldCopies: true,
        validateStyle: false, cancelPendingTileRequestsWhileZooming: true
      });
      if (options.rotate === false && m.touchZoomRotate) m.touchZoomRotate.disableRotation();
      this._initPanes();
      this._initControlPos();
      this._initEvents(); this._initTapHold();
      this._initHandlers();
      this._loaded = true; this._zReq = null;
      this.pm = new Proxy(this._pmMap(), { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? function () { return undefined; } : undefined)) });
      if (options.maxBounds) this.setMaxBounds(options.maxBounds);
      if (options.attributionControl) this.attributionControl = new L.Control.Attribution().addTo(this);
      if (options.zoomControl) this.zoomControl = new L.Control.Zoom().addTo(this);
      for (const l of options.layers || []) this.addLayer(l);
      this.callInitHooks();
    },
    // ----- style plumbing -----
    _styleReady() { const s = this._ml.style; return !!(s && s._loaded); },
    _whenStyle(fn) { if (this._styleReady()) { fn(); return; } if (!this._styleQ.length) this._ml.once('style.load', () => { const q = this._styleQ; this._styleQ = []; q.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }); this._styleQ.push(fn); },
    _paneOf(name) { return this._panes[name] || this._panes.overlayPane; },
    _paneZ(name) { const p = this._panes[name]; if (!p) return 400; const z = parseInt(p.style.zIndex, 10); return isNaN(z) ? (name in DEF_Z ? DEF_Z[name] : 400) : z; },
    _cmpOrder(a, b) { return a.z - b.z || a.k - b.k || a.seq - b.seq || a.sub - b.sub; },
    // add a MapLibre layer in the place its pane's z-index and kind say (k: 0 rasters / base, 1 fill, 2 line, 3 circle, 4 labels)
    _addMlLayer(spec, pane, k, seq, sub) {
      const ent = { id: spec.id, pane, k, seq: seq || 0, sub: sub || 0, z: this._paneZ(pane) };
      let i = 0; while (i < this._order.length && this._cmpOrder(this._order[i], ent) <= 0) i++;
      this._order.splice(i, 0, ent);
      const hidden = this._paneHidden(pane);
      if (hidden) spec.layout = extend({}, spec.layout, { visibility: 'none' });
      let before; for (let j = i + 1; j < this._order.length; j++) if (this._ml.getLayer(this._order[j].id)) { before = this._order[j].id; break; }
      this._ml.addLayer(spec, before);
      if (!this._ml.getLayer(spec.id)) { this._order.splice(this._order.indexOf(ent), 1); console.warn('MapLibre test: map layer not added', spec.id); }
    },
    _removeMlLayer(id) {
      const i = this._order.findIndex(e => e.id === id); if (i >= 0) this._order.splice(i, 1);
      if (this._ml.getLayer(id)) this._ml.removeLayer(id);
    },
    _reorderMl() {
      this._order.forEach(e => { e.z = this._paneZ(e.pane); });
      this._order.sort((a, b) => this._cmpOrder(a, b));
      const want = this._order.map(e => e.id).filter(id => this._ml.getLayer(id));
      const have = this._ml.getLayersOrder ? this._ml.getLayersOrder().filter(id => want.includes(id)) : null;
      if (have && have.join() === want.join()) return;
      for (let i = want.length - 1; i >= 0; i--) this._ml.moveLayer(want[i], want[i + 1]);
    },
    _moveEnt(id, seq) { const e = this._order.find(x => x.id === id); if (!e) return; e.seq = seq; this._reorderMl(); },
    _paneHidden(name) { const p = this._panes[name]; if (!p) return false; for (let n = p; n && n !== this._container; n = n.parentNode) if (n.style && (n.style.display === 'none' || n.style.visibility === 'hidden')) return true; return false; },
    _syncPaneVis() {
      for (const e of this._order) { if (!this._ml.getLayer(e.id)) continue; const v = this._paneHidden(e.pane) ? 'none' : 'visible'; if (this._ml.getLayoutProperty(e.id, 'visibility') !== v) this._ml.setLayoutProperty(e.id, 'visibility', v); }
    },
    // ----- panes -----
    _initPanes() {
      const cc = this._ml.getCanvasContainer();
      this._mapPane = this.createPane('mapPane', cc);
      this._mapPane.style.cssText = 'position:absolute; left:0; top:0; z-index:400; pointer-events:none;';
      ['tilePane', 'overlayPane', 'shadowPane', 'markerPane', 'tooltipPane', 'popupPane'].forEach(n => this.createPane(n));
      let q = 0;
      this._paneObs = new MutationObserver(ms => { if (ms.some(m => m.attributeName === 'class')) this._cssChanged(); if (q) return; q = raf(() => { q = 0; this._whenStyle(() => { this._reorderMl(); this._syncPaneVis(); }); }); });
    },
    createPane(name, container) {
      const pane = document.createElement('div');
      pane.className = 'leaflet-pane' + (name ? ' leaflet-' + name.replace('Pane', '') + '-pane' : '');
      if (name !== 'mapPane') pane.style.pointerEvents = '';
      (container || this._mapPane).appendChild(pane);
      if (name) this._panes[name] = pane;
      if (this._paneObs) this._paneObs.observe(pane, { attributes: true, attributeFilter: ['style', 'class'] });
      return pane;
    },
    getPane(p) { return typeof p === 'string' ? this._panes[p] : p; },
    getPanes() { return this._panes; },
    getContainer() { return this._container; },
    getRenderer(layer) { return (layer && layer.options.renderer) || this.options.renderer || null; },
    // ----- controls -----
    _initControlPos() {
      const corners = this._controlCorners = {}, c = this._controlContainer = DomUtil.create('div', 'leaflet-control-container', this._container);
      const mk = (v, h) => { corners[v + h] = DomUtil.create('div', 'leaflet-' + v + ' leaflet-' + h, c); };
      mk('top', 'left'); mk('top', 'right'); mk('bottom', 'left'); mk('bottom', 'right');
    },
    addControl(ctl) { ctl.addTo(this); return this; },
    removeControl(ctl) { ctl.remove(); return this; },
    // ----- events -----
    _evt(e) { const p = e.point ? new Point(e.point.x, e.point.y) : null; return { latlng: e.lngLat ? new LatLng(e.lngLat.lat, e.lngLat.lng) : null, containerPoint: p, layerPoint: p, originalEvent: e.originalEvent }; },
    _skipDom(oe) {
      if (!oe || !oe.target) return false;
      if (oe._mlHandled) return true;
      for (let n = oe.target; n && n !== this._container; n = n.parentNode) {
        if (n._leaflet_disable_click) return true;
        if (n.classList && (n.classList.contains('leaflet-control') || n.classList.contains('leaflet-popup'))) return true;
      }
      return false;
    },
    _initEvents() {
      const m = this._ml;
      m.on('error', e => {
        const sid = e && e.sourceId, lay = sid && this._tilesById[sid];
        if (lay) { lay.fire('tileerror', { error: e.error, coords: e.tile && e.tile.tileID ? e.tile.tileID.canonical : null }); return; }
        if (e && e.error && !/(AbortError|aborted)/i.test(String(e.error && (e.error.name || e.error.message)))) console.warn('MapLibre:', e.error && e.error.message || e.error);
      });
      m.on('data', e => { if (e.dataType === 'source' && e.tile && e.sourceId) { const lay = this._tilesById[e.sourceId]; if (lay && lay.listens('tileload')) lay.fire('tileload', { coords: e.tile.tileID ? e.tile.tileID.canonical : null }); } });
      for (const t of ['movestart', 'move', 'moveend', 'zoomstart', 'zoom', 'zoomend', 'dragstart', 'drag', 'dragend', 'rotatestart', 'rotate', 'rotateend', 'pitchstart', 'pitch', 'pitchend']) {
        m.on(t, e => { if (t === 'moveend' || t === 'zoomend') this._zReq = this._zReq && this._zReq.ml === m.getZoom() ? this._zReq : null; this.fire(t, { originalEvent: e.originalEvent, ml: true }); });
      }
      m.on('resize', () => this.fire('resize', { newSize: this.getSize() }));
      let rq = 0; m.on('moveend', () => { if (rq) return; rq = raf(() => { rq = 0; this._restack(); }); });
      const mouse = type => m.on(type, e => {
        const oe = e.originalEvent;
        if (this._skipDom(oe)) return;
        if (type === 'contextmenu' && oe) oe._mlCtxDone = true;
        const data = this._evt(e);
        if (type === 'click') this.fire('preclick', data);
        if (type === 'click' || type === 'contextmenu' || type === 'dblclick') {
          const hit = this._hitPath(e.point, type);
          if (hit) {
            // stage 4: as in Leaflet, the tap's target is the line itself (its stand-in element), so code that asks
            // "was this a tap on the other route's line?" (oe.target.closest('.mt-rt-alt')) gets the same answer
            if (oe) data.originalEvent = pathEvent(oe, hit.getElement());
            hit.fire(type, extend({}, data), true);
            if ((oe && oe._stopped) || hit.options.bubblingMouseEvents === false) return;
          }
        }
        if (type === 'contextmenu' && this.listens('contextmenu') && oe && oe.preventDefault) oe.preventDefault();
        this.fire(type, data);
      });
      ['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'mousemove'].forEach(mouse);
      // MapLibre only passes on a contextmenu that follows a mouse button press, so a long press with a finger (Android's
      // own, or the one made for iPhones below) never reached the map: those come here, like Leaflet's
      m.getCanvasContainer().addEventListener('contextmenu', oe => {
        if (oe._mlCtxDone || this._skipDom(oe)) return;
        oe._mlCtxDone = true;
        const p = DomEvent.getMousePosition(oe, this._container), data = { latlng: this.containerPointToLatLng(p), containerPoint: p, layerPoint: p, originalEvent: oe };
        const hit = this._hitPath(p, 'contextmenu');
        if (hit) { data.originalEvent = pathEvent(oe, hit.getElement()); hit.fire('contextmenu', extend({}, data), true); if (oe._stopped || hit.options.bubblingMouseEvents === false) return; }
        if (this.listens('contextmenu') && oe.preventDefault) oe.preventDefault();
        this.fire('contextmenu', data);
      });
      m.on('mouseout', e => this.fire('mouseout', this._evt(e)));
      // a pointer cursor over lines and shapes that answer taps
      let hov = 0;
      m.on('mousemove', e => { if (hov) return; hov = raf(() => { hov = 0; const h = this._hitPath(e.point, 'click'); m.getCanvas().style.cursor = h ? 'pointer' : ''; }); });
    },
    // A long press on the map (iPhone and iPad): Safari never sends a contextmenu event for it, so, as Leaflet's TapHold
    // does, one is made after 600 ms of a still finger and sent to whatever is under it (the map drops a pin, a pin opens
    // its own menu). Phones that send their own (Android) are left alone; a real one arriving later is not doubled.
    _initTapHold() {
      const ua = navigator.userAgent.toLowerCase(), ios = /iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      if (!(L.Browser.touchNative && (ios || (L.Browser.safari && L.Browser.mobile)))) return;
      const el = this._ml.getCanvasContainer(); let t = 0, st = null, firedAt = 0, held = false, quiet = 0;
      const stop = () => { clearTimeout(t); t = 0; st = null; };
      el.addEventListener('touchstart', e => {
        stop(); held = false; if (e.touches.length !== 1) return;
        const c = e.touches[0]; st = { x: c.clientX, y: c.clientY, sx: c.screenX, sy: c.screenY, target: e.target };
        t = setTimeout(() => {
          t = 0; if (!st || !st.target.isConnected) return; firedAt = Date.now(); held = true;
          st.target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, clientX: st.x, clientY: st.y, screenX: st.sx, screenY: st.sy }));
        }, 600);
      }, { passive: true });
      el.addEventListener('touchmove', e => { if (!st) return; const c = e.touches[0]; if (e.touches.length !== 1 || Math.hypot(c.clientX - st.x, c.clientY - st.y) > 15) stop(); }, { passive: true });
      el.addEventListener('touchend', () => { stop(); if (held) { held = false; quiet = Date.now() + 500; } }, { passive: true });
      el.addEventListener('touchcancel', () => { stop(); held = false; }, { passive: true });
      // after a long press: no tap from the same finger when it lifts, and no second menu from the phone itself
      el.addEventListener('click', e => { if (held || Date.now() < quiet) { e.stopPropagation(); e.preventDefault(); } }, true);
      el.addEventListener('contextmenu', e => { if (!e.isTrusted) return; if (Date.now() - firedAt < 1500) { e.stopImmediatePropagation(); e.preventDefault(); } else stop(); }, true);
    },
    _hitPath(pt, type) {
      const ids = []; for (const k in this._vslots) ids.push(...this._vslots[k].layerIds());
      if (!ids.length) return null;
      const r = 6, have = ids.filter(id => this._ml.getLayer(id));
      if (!have.length) return null;
      let fs; try { fs = this._ml.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: have }); } catch { return null; }
      for (const f of fs) {
        const p = f.properties || {}; if (!p._i) continue;
        const lay = PATHS.get(p._lid); if (!lay || !lay._map) continue;
        if (lay.listens(type, true)) return lay;
      }
      return null;
    },
    // pin stacking: worked out at a whole zoom and a whole degree of turn, so a pan changes nothing; a zoom or turn redoes it
    _stackK() {
      if (!this._zk) { const z = Math.min(20, Math.max(0, Math.round(this._ml.getZoom() + ML_DPR_Z))), b = Math.round(this._ml.getBearing()) * D2R; this._zk = { z, bq: Math.round(this._ml.getBearing()), s: 256 * Math.pow(2, z), c: Math.cos(b), sn: Math.sin(b) }; }
      return this._zk;
    },
    _restack() {
      const z = Math.min(20, Math.max(0, Math.round(this._ml.getZoom() + ML_DPR_Z))), bq = Math.round(this._ml.getBearing());
      if (this._zk && this._zk.z === z && this._zk.bq === bq) return;
      this._zk = null; for (const m of this._mkSet) m._updZ();
    },
    // ----- handlers (map.dragging, map.touchZoom...) -----
    _initHandlers() {
      const m = this._ml;
      const h = (mlh, opts) => ({ enable() { if (mlh) mlh.enable(opts && opts()); return this; }, disable() { if (mlh) mlh.disable(); return this; }, enabled() { return !!(mlh && mlh.isEnabled()); }, addHooks() { }, removeHooks() { } });
      const self = this;
      this.dragging = h(m.dragPan);
      this.touchZoom = h(m.touchZoomRotate, () => self.options.touchZoom === 'center' ? { around: 'center' } : undefined);
      this.scrollWheelZoom = h(m.scrollZoom, () => self.options.scrollWheelZoom === 'center' ? { around: 'center' } : undefined);
      this.doubleClickZoom = h(m.doubleClickZoom);
      this.boxZoom = h(m.boxZoom); this.keyboard = h(m.keyboard);
      this.touchRotate = h(m.touchZoomRotate); this.dragRotate = h(m.dragRotate); this.touchPitch = h(m.touchPitch);
      this.tap = { enable() { return this; }, disable() { return this; }, enabled: () => true };
      // follow-me and the drive view set touchZoom / scrollWheelZoom to 'center' (zoom around the middle): passed to MapLibre
      const o = this.options;
      for (const k of ['touchZoom', 'scrollWheelZoom']) {
        let v = o[k];
        Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => v, set: nv => { v = nv; const hh = this[k]; if (!hh) return; if (nv) hh.enable(); else hh.disable(); } });
      }
    },
    // ----- view: Leaflet zoom = MapLibre zoom + 1 -----
    _mlZ(z) { return z - ML_DPR_Z; },
    getZoom() { const z = this._ml.getZoom(); return this._zReq && this._zReq.ml === z ? this._zReq.l : z + ML_DPR_Z; },
    getCenter() { const c = this._ml.getCenter(); return new LatLng(c.lat, c.lng); },
    // while tilted MapLibre's box reaches toward the horizon; features that fetch "what's on screen" get a box capped at
    // two screen half-diagonals round the middle (the near and middle distance), so they don't ask for half a state
    getBounds() {
      const b = this._ml.getBounds(); let S = b.getSouth(), W = b.getWest(), N = b.getNorth(), E = b.getEast();
      if (this._ml.getPitch() > 0.5) {
        const c = this._ml.getCenter(), s = this.getSize(), k = 360 / (256 * Math.pow(2, this.getZoom())), hd = Math.hypot(s.x, s.y) / 2 * 2;
        const hx = hd * k, hy = hd * k * Math.cos(c.lat * D2R);
        S = Math.max(S, c.lat - hy); N = Math.min(N, c.lat + hy); W = Math.max(W, c.lng - hx); E = Math.min(E, c.lng + hx);
      }
      return new LatLngBounds(new LatLng(S, W), new LatLng(N, E));
    },
    getSize() { return new Point(this._container.clientWidth, this._container.clientHeight); },
    // is a spot on screen (with a margin in pixels)? Right while turned and tilted too
    _visTest(m) {
      const b = this._ml.getBounds(), s = this.getSize(), flat = !this._ml.getPitch() && !this._ml.getBearing();
      const kx = (b.getEast() - b.getWest()) / Math.max(1, s.x), ky = (b.getNorth() - b.getSouth()) / Math.max(1, s.y);
      const S = b.getSouth() - m * ky, N = b.getNorth() + m * ky, W = b.getWest() - m * kx, E = b.getEast() + m * kx;
      return ll => { if (!ll || ll.lat < S || ll.lat > N || ll.lng < W || ll.lng > E) return false; if (flat) return true;
        const p = this._ml.project([ll.lng, ll.lat]); return p.x > -m && p.x < s.x + m && p.y > -m && p.y < s.y + m; };
    },
    getMinZoom() { return this._ml.getMinZoom() + ML_DPR_Z; },
    getMaxZoom() { return this._ml.getMaxZoom() + ML_DPR_Z; },
    setMinZoom(z) { this.options.minZoom = z; this._ml.setMinZoom(Math.max(-2, z - ML_DPR_Z)); return this; },
    setMaxZoom(z) { this.options.maxZoom = z; this._ml.setMaxZoom(z - ML_DPR_Z); return this; },
    _limitZoom(z) { const min = this.getMinZoom(), max = this.getMaxZoom(), snap = this.options.zoomSnap; if (snap) z = Math.round(z / snap) * snap; return Math.max(min, Math.min(max, z)); },
    _animOpts(opts, center, zoom) {
      opts = opts || {};
      if (opts.animate === false || opts.reset) return null;
      const dur = opts.duration != null ? opts.duration * 1000 : opts.pan && opts.pan.duration != null ? opts.pan.duration * 1000 : 250;
      if (opts.animate === true || (opts.pan && opts.pan.animate === true)) return { duration: dur };
      // Leaflet animates only small moves (zoom change <= 4, target near the screen); bigger jumps are instant
      if (center && zoom != null) { const dz = Math.abs(zoom - this.getZoom()); if (dz > this.options.zoomAnimationThreshold) return null;
        const p = this.latLngToContainerPoint(center), s = this.getSize(); if (p.x < -s.x || p.x > 2 * s.x || p.y < -s.y || p.y > 2 * s.y) return null; }
      return { duration: dur };
    },
    _jump(center, zoom, anim) {
      const mz = this._mlZ(zoom), cam = { center: [center.lng, center.lat], zoom: mz };
      if (this._flatSoon()) { cam.pitch = 0; cam.bearing = 0; cam.padding = { top: 0, bottom: 0, left: 0, right: 0 }; }
      this._zReq = { ml: Math.max(this._ml.getMinZoom(), Math.min(this._ml.getMaxZoom(), mz)), l: zoom };
      if (anim) this._ml.easeTo(extend(cam, anim)); else { this._ml.jumpTo(cam); this.fire('viewreset'); }
    },
    setView(center, zoom, opts) {
      zoom = zoom === undefined ? this.getZoom() : this._limitZoom(zoom);
      center = toLatLng(center) || this.getCenter();
      this._ml.stop();
      this._jump(center, zoom, this._animOpts(opts, center, zoom));
      return this;
    },
    setZoom(z, opts) { return this.setView(this.getCenter(), z, { zoom: opts }); },
    zoomIn(d, opts) { d = d || this.options.zoomDelta; return this.setZoom(this.getZoom() + d, opts); },
    zoomOut(d, opts) { d = d || this.options.zoomDelta; return this.setZoom(this.getZoom() - d, opts); },
    setZoomAround(ll, z, opts) { const p = ll instanceof Point ? ll : this.latLngToContainerPoint(ll); this._ml.easeTo({ zoom: this._mlZ(this._limitZoom(z)), around: this._ml.unproject([p.x, p.y]), duration: opts && opts.animate === false ? 0 : 250 }); return this; },
    _pad(opts) {
      opts = opts || {};
      const tl = toPoint(opts.paddingTopLeft || opts.padding || [0, 0]), br = toPoint(opts.paddingBottomRight || opts.padding || [0, 0]);
      return { top: tl.y, left: tl.x, bottom: br.y, right: br.x };
    },
    _boundsCam(bounds, opts) {
      bounds = toLatLngBounds(bounds);
      if (!bounds.isValid()) throw new Error('Bounds are not valid.');
      const pad = this._pad(opts), s = this.getSize();
      if (pad.left + pad.right >= s.x) { pad.left = pad.right = 0; } if (pad.top + pad.bottom >= s.y) { pad.top = pad.bottom = 0; }
      // stage 4: a flat, north-up map (or one about to be: leaving the drive view) is fitted exactly as Leaflet does, zoom
      // and middle at the final (snapped) zoom, so the padding's offset is the same number of pixels as in the live app
      if (this._flatSoon() || (Math.abs(this._ml.getBearing()) < 0.01 && this._ml.getPitch() < 0.01)) {
        const z0 = this.getZoom(), nw = this.project(bounds.getNorthWest(), z0), se = this.project(bounds.getSouthEast(), z0);
        const sx = (s.x - pad.left - pad.right) / Math.max(1e-9, Math.abs(se.x - nw.x)), sy = (s.y - pad.top - pad.bottom) / Math.max(1e-9, Math.abs(se.y - nw.y));
        let z = this.getScaleZoom(Math.min(sx, sy), z0);
        const snap = this.options.zoomSnap; if (snap) { z = Math.round(z / (snap / 100)) * (snap / 100); z = Math.floor(z / snap) * snap; }
        if (opts && opts.maxZoom != null) z = Math.min(z, opts.maxZoom);
        z = Math.max(this.getMinZoom(), Math.min(this.getMaxZoom(), isFinite(z) ? z : this.getMaxZoom()));
        const sw = this.project(bounds.getSouthWest(), z), ne = this.project(bounds.getNorthEast(), z);
        const mid = new Point((sw.x + ne.x) / 2 + (pad.right - pad.left) / 2, (sw.y + ne.y) / 2 + (pad.bottom - pad.top) / 2);
        return { center: this.unproject(mid, z), zoom: z };
      }
      let cam = null;
      try { cam = this._ml.cameraForBounds([[bounds.getWest(), bounds.getSouth()], [bounds.getEast(), bounds.getNorth()]], { padding: pad, bearing: this._ml.getBearing() }); } catch { cam = null; }
      if (!cam) return { center: bounds.getCenter(), zoom: this.getZoom() };
      let z = cam.zoom + ML_DPR_Z;
      const snap = this.options.zoomSnap; if (snap) z = Math.floor(z / snap + 1e-9) * snap;
      if (opts && opts.maxZoom != null) z = Math.min(z, opts.maxZoom);
      z = Math.max(this.getMinZoom(), Math.min(this.getMaxZoom(), z));
      const c = cam.center; return { center: new LatLng(c.lat, c.lng), zoom: z };
    },
    // stage 4: the drive view is easing back to flat and north up (view-tools.js); a move asked for meanwhile (Route
    // Overview's fit, a search result) carries the flattening on instead of stopping it halfway
    _flatSoon() { return !!(this._flatGoal && performance.now() < this._flatGoal); },
    getBoundsZoom(bounds, inside, padding) { return this._boundsCam(bounds, { padding }).zoom; },
    fitBounds(bounds, opts) { const t = this._boundsCam(bounds, opts); return this.setView(t.center, t.zoom, opts); },
    fitWorld(opts) { return this.fitBounds([[-90, -180], [90, 180]], opts); },
    panTo(ll, opts) { return this.setView(ll, this.getZoom(), { pan: opts, animate: opts && opts.animate }); },
    panBy(off, opts) { off = toPoint(off).round(); if (!off.x && !off.y) return this.fire('moveend'); const anim = !(opts && opts.animate === false); this._ml.panBy([off.x, off.y], { duration: anim ? (opts && opts.duration != null ? opts.duration * 1000 : 250) : 0 }); return this; },
    _rawPanBy(off) { off = toPoint(off); this._ml.panBy([off.x, off.y], { duration: 0 }); return this; },
    flyTo(ll, zoom, opts) { opts = opts || {}; if (opts.animate === false) return this.setView(ll, zoom, opts); zoom = zoom === undefined ? this.getZoom() : this._limitZoom(zoom); ll = toLatLng(ll); this._zReq = null; this._ml.flyTo({ center: [ll.lng, ll.lat], zoom: this._mlZ(zoom), duration: opts.duration != null ? opts.duration * 1000 : undefined }); return this; },
    flyToBounds(b, opts) { const t = this._boundsCam(b, opts); return this.flyTo(t.center, t.zoom, opts); },
    panInsideBounds(b, opts) { b = toLatLngBounds(b); const c = this.getCenter(); const lat = Math.max(b.getSouth(), Math.min(b.getNorth(), c.lat)), lng = Math.max(b.getWest(), Math.min(b.getEast(), c.lng)); if (lat !== c.lat || lng !== c.lng) this.panTo([lat, lng], opts); return this; },
    setMaxBounds(b) { if (!b) { this._ml.setMaxBounds(null); return this; } b = toLatLngBounds(b); this._ml.setMaxBounds([[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]]); return this; },
    stop() { this._ml.stop(); return this; },
    _stop() { this._ml.stop(); return this; },
    invalidateSize() { this._ml.resize(); return this; },
    get _moving() { return this._ml.isMoving(); },
    get _animatingZoom() { return this._ml.isZooming(); },
    get _zoom() { return this.getZoom(); },
    whenReady(fn, ctx) { fn.call(ctx || this, { target: this }); return this; },
    // spin and tilt (new with MapLibre)
    getBearing() { return this._ml.getBearing(); },
    setBearing(b, opts) { if (opts && opts.animate) this._ml.rotateTo(b, { duration: opts.duration != null ? opts.duration * 1000 : 300 }); else this._ml.setBearing(b); return this; },
    getPitch() { return this._ml.getPitch(); },
    setPitch(p, opts) { if (opts && opts.animate) this._ml.easeTo({ pitch: p, duration: opts.duration != null ? opts.duration * 1000 : 400 }); else this._ml.setPitch(p); return this; },
    resetNorth(opts) { this._ml.easeTo({ bearing: 0, duration: opts && opts.animate === false ? 0 : 300 }); return this; },
    // ----- conversions -----
    project(ll, z) { return CRS3857.latLngToPoint(toLatLng(ll), z === undefined ? this.getZoom() : z); },
    unproject(p, z) { return CRS3857.pointToLatLng(toPoint(p), z === undefined ? this.getZoom() : z); },
    latLngToContainerPoint(ll) { ll = toLatLng(ll); const p = this._ml.project([ll.lng, ll.lat]); return new Point(p.x, p.y); },
    containerPointToLatLng(p) { p = toPoint(p); const ll = this._ml.unproject([p.x, p.y]); return new LatLng(ll.lat, ll.lng); },
    latLngToLayerPoint(ll) { return this.latLngToContainerPoint(ll).round(); },
    layerPointToLatLng(p) { return this.containerPointToLatLng(p); },
    containerPointToLayerPoint(p) { return toPoint(p); },
    layerPointToContainerPoint(p) { return toPoint(p); },
    mouseEventToContainerPoint(e) { return DomEvent.getMousePosition(e, this._container); },
    mouseEventToLayerPoint(e) { return this.mouseEventToContainerPoint(e); },
    mouseEventToLatLng(e) { return this.containerPointToLatLng(this.mouseEventToContainerPoint(e)); },
    getPixelOrigin() { return this.project(this.getCenter()).subtract(this.getSize().divideBy(2)).round(); },
    getPixelBounds(c, z) { const p = this.project(c || this.getCenter(), z), h = this.getSize().divideBy(2); return new Bounds(p.subtract(h), p.add(h)); },
    getPixelWorldBounds(z) { return CRS3857.getProjectedBounds(z === undefined ? this.getZoom() : z); },
    getZoomScale(to, from) { return Math.pow(2, to - (from === undefined ? this.getZoom() : from)); },
    getScaleZoom(s, from) { return (from === undefined ? this.getZoom() : from) + Math.log(s) / Math.LN2; },
    wrapLatLng(ll) { return CRS3857.wrapLatLng(toLatLng(ll)); },
    wrapLatLngBounds(b) { return toLatLngBounds(b); },
    distance(a, b) { return havers(toLatLng(a), toLatLng(b)); },
    // ----- layers -----
    addLayer(layer) {
      if (!layer || !layer._layerAdd) throw new Error('The provided object is not a Layer.');
      const id = stamp(layer); if (this._layers[id]) return this;
      this._layers[id] = layer; layer._mapToAdd = this;
      if (layer.beforeAdd) layer.beforeAdd(this);
      layer._map = this;
      try { layer.onAdd(this); } catch (e) { console.error(e); }
      if (layer.getEvents) this.on(layer.getEvents(), layer);
      layer.fire('add');
      this.fire('layeradd', { layer });
      return this;
    },
    removeLayer(layer) {
      if (!layer) return this;
      const id = stamp(layer); if (!this._layers[id]) return this;
      if (layer.onRemove) { try { layer.onRemove(this); } catch (e) { console.error(e); } }
      if (layer.getEvents) this.off(layer.getEvents(), layer);
      delete this._layers[id];
      layer.fire('remove');
      this.fire('layerremove', { layer });
      layer._map = layer._mapToAdd = null;
      return this;
    },
    hasLayer(layer) { return !!layer && (stamp(layer) in this._layers); },
    eachLayer(fn, ctx) { for (const i in this._layers) fn.call(ctx, this._layers[i]); return this; },
    // ----- popups -----
    openPopup(popup, latlng, options) {
      if (!(popup instanceof L.Popup)) popup = new L.Popup(options).setContent(popup);
      if (latlng) popup.setLatLng(latlng);
      if (this.hasLayer(popup)) return this;
      if (this._popup && this._popup.options.autoClose) this.closePopup();
      this._popup = popup;
      return this.addLayer(popup);
    },
    closePopup(popup) { popup = arguments.length ? popup : this._popup; if (popup) popup.close(); return this; },
    // ----- locate -----
    locate(o) {
      o = this._locateOptions = extend({ timeout: 10000, watch: false, setView: false, maxZoom: Infinity, maximumAge: 0, enableHighAccuracy: false }, o);
      if (!navigator.geolocation) { this.fire('locationerror', { code: 0, message: 'Geolocation not supported.' }); return this; }
      const ok = pos => {
        const c = pos.coords, ll = new LatLng(c.latitude, c.longitude), b = ll.toBounds(c.accuracy * 2);
        if (o.setView) this.setView(ll, Math.min(this.getBoundsZoom(b), o.maxZoom));
        const data = { latlng: ll, bounds: b, timestamp: pos.timestamp };
        for (const k in c) if (typeof c[k] === 'number') data[k] = c[k];
        this.fire('locationfound', data);
      };
      const err = e => { if (!o.watch) this.stopLocate(); this.fire('locationerror', { code: e.code, message: 'Geolocation error: ' + (e.message || '') + '.' }); };
      const go = { enableHighAccuracy: o.enableHighAccuracy, timeout: o.timeout, maximumAge: o.maximumAge };
      if (o.watch) this._locationWatchId = navigator.geolocation.watchPosition(ok, err, go); else navigator.geolocation.getCurrentPosition(ok, err, go);
      return this;
    },
    stopLocate() { if (navigator.geolocation && this._locationWatchId != null) navigator.geolocation.clearWatch(this._locationWatchId); this._locationWatchId = null; return this; },
    remove() { this.fire('unload'); for (const i in this._layers) this.removeLayer(this._layers[i]); this._ml.remove(); return this; },
    // ----- vector slots -----
    _vslot(pane) { return this._vslots[pane] || (this._vslots[pane] = new VSlot(this, pane)); },
    // ----- geoman (drawing) stub -----
    _pmMap() {
      const no = () => false, self = this, nop = function () { };
      const say = () => { const a = window.mapthis316; if (a && a.toast) a.toast('Drawing Isn\u2019t Ready in the MapLibre Test Yet', 2600); };
      return { setGlobalOptions: nop, getGlobalOptions: () => ({}), setPathOptions: nop, setLang: nop, addControls: nop, removeControls: nop, toggleControls: nop, controlsVisible: no,
        enableDraw() { say(); }, disableDraw: nop, globalDrawModeEnabled: no, globalEditModeEnabled: no, globalRemovalModeEnabled: no, globalDragModeEnabled: no,
        globalCutModeEnabled: no, globalRotateModeEnabled: no, enableGlobalEditMode() { say(); }, disableGlobalEditMode: nop, toggleGlobalEditMode() { say(); },
        enableGlobalRemovalMode() { say(); }, disableGlobalRemovalMode: nop, toggleGlobalRemovalMode() { say(); }, enableGlobalDragMode() { say(); }, disableGlobalDragMode: nop, toggleGlobalDragMode: nop,
        getGeomanLayers: () => [], getGeomanDrawLayers: () => [], Draw: { Line: pmStub.draw(), Polygon: pmStub.draw(), Marker: pmStub.draw(), Circle: pmStub.draw(), Rectangle: pmStub.draw(), CircleMarker: pmStub.draw(), Text: pmStub.draw(), Cut: pmStub.draw(), getShapes: () => [] },
        Toolbar: { changeControlOrder: nop, createCustomControl: nop, copyDrawControl: nop, setBlockPosition: nop }, map: self };
    }
  });
  L.map = (id, o) => new L.Map(id, o);

  // ---------- lines, shapes and dots: one GeoJSON source per pane ----------
  const PATHS = new Map();   // stamp -> path layer, for tap hits
  const safeId = s => String(s).replace(/[^\w-]/g, '_');
  function VSlot(map, pane) { this.map = map; this.pane = pane; this.items = new Map(); this.src = 'mlv-' + safeId(pane); this.made = false; this.q = 0; this.seq = ++map._seq; this.keys = new Set(); }
  VSlot.prototype = {
    layerIds() { return this.made ? [this.src + '-c', this.src + '-l', this.src + '-lb', this.src + '-f'] : []; },
    make() {
      if (this.made) return; this.made = true;
      const m = this.map._ml, s = this.src;
      m.addSource(s, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.2, buffer: 64 });
      const notPt = ['!=', ['geometry-type'], 'Point'];
      this.map._addMlLayer({ id: s + '-f', type: 'fill', source: s, filter: ['all', notPt, ['==', ['get', '_f'], 1], ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]]],
        paint: { 'fill-color': ['get', 'fc'], 'fill-opacity': ['get', 'fo'] } }, this.pane, 1, this.seq);
      const lp = { 'line-color': ['get', 'c'], 'line-width': ['get', 'w'], 'line-opacity': ['get', 'o'], 'line-dasharray': ['array', 'number', ['get', 'd']] };
      // line-cap can't change per line in MapLibre: round ends in one layer, flat ends (lineCap butt / square) in another
      this.map._addMlLayer({ id: s + '-lb', type: 'line', source: s, filter: ['all', notPt, ['==', ['get', '_s'], 1], ['==', ['get', 'cap'], 'butt']],
        layout: { 'line-join': ['coalesce', ['get', 'jn'], 'round'], 'line-cap': 'butt' }, paint: lp }, this.pane, 2, this.seq, 0);
      this.map._addMlLayer({ id: s + '-l', type: 'line', source: s, filter: ['all', notPt, ['==', ['get', '_s'], 1], ['!=', ['get', 'cap'], 'butt']],
        layout: { 'line-join': ['coalesce', ['get', 'jn'], 'round'], 'line-cap': 'round' }, paint: lp }, this.pane, 2, this.seq, 0);
      this.map._addMlLayer({ id: s + '-c', type: 'circle', source: s, filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': ['number', ['get', 'r'], 10], 'circle-color': ['get', 'fc'], 'circle-opacity': ['*', ['number', ['get', '_f'], 0], ['number', ['get', 'fo'], 0.2]],
          'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': ['*', ['number', ['get', '_s'], 1], ['number', ['get', 'w'], 3]], 'circle-stroke-opacity': ['get', 'o'], 'circle-pitch-alignment': 'viewport' } }, this.pane, 3, this.seq);
    },
    add(p) { this.items.delete(stamp(p)); this.items.set(stamp(p), p); PATHS.set(stamp(p), p); this.touch(); },
    remove(p) { this.items.delete(stamp(p)); PATHS.delete(stamp(p)); this.touch(); },
    front(p) { if (!this.items.has(stamp(p))) return; this.items.delete(stamp(p)); this.items.set(stamp(p), p); this.touch(); },
    back(p) { if (!this.items.has(stamp(p))) return; const rest = [...this.items.entries()].filter(([k]) => k !== stamp(p)); this.items = new Map([[stamp(p), p], ...rest]); this.touch(); },
    touch() { if (this.q) return; this.q = raf(() => { this.q = 0; this.map._whenStyle(() => this.flush()); }); },
    flush() {
      this.make();
      const fs = []; this.keys = new Set();
      for (const p of this.items.values()) { try { const f = p._feature(); if (f) fs.push(f); } catch (e) { console.warn('MapLibre test: a shape could not be drawn', e); } }
      const src = this.map._ml.getSource(this.src); if (src) src.setData({ type: 'FeatureCollection', features: fs });
    }
  };
  const dashOf = (d, w) => {
    if (!d) return [1, 0];
    const a = String(d).split(/[\s,]+/).map(parseFloat).filter(n => isFinite(n) && n >= 0);
    if (!a.length || a.every(n => !n)) return [1, 0];
    const ww = Math.max(0.5, +w || 1); const out = a.map(n => n / ww); if (out.length % 2) out.push(...out);
    return out;
  };
  const ll2c = ll => [ll.lng, ll.lat];
  const isFlat = a => !Array.isArray(a[0]) || (typeof a[0][0] !== 'object' && typeof a[0][0] !== 'undefined');
  const convLLs = a => isFlat(a) ? a.map(x => toLatLng(x)) : a.map(convLLs);

  L.Renderer = L.Layer.extend({ options: { padding: 0.1, tolerance: 0 }, initialize(o) { setOptions(this, o); stamp(this); }, onAdd() { }, onRemove() { } });
  L.Canvas = L.Renderer.extend({}); L.SVG = L.Renderer.extend({});
  L.canvas = o => new L.Canvas(o); L.svg = o => new L.SVG(o);

  L.Path = L.Layer.extend({
    options: { stroke: true, color: '#3388ff', weight: 3, opacity: 1, lineCap: 'round', lineJoin: 'round', dashArray: null, dashOffset: null, fill: false, fillColor: null, fillOpacity: 0.2, fillRule: 'evenodd', interactive: true, bubblingMouseEvents: true },
    _paneName() { const r = this.options.renderer; return (r && r.options && r.options.pane) || this.options.pane || 'overlayPane'; },
    onAdd(map) { this._slot = map._vslot(this._paneName()); this._slot.add(this); },
    onRemove() { if (this._slot) this._slot.remove(this); this._slot = null; },
    redraw() { if (this._slot) this._slot.touch(); return this; },
    setStyle(style) { setOptions(this, style); return this.redraw(); },
    bringToFront() { if (this._slot) this._slot.front(this); return this; },
    bringToBack() { if (this._slot) this._slot.back(this); return this; },
    // no SVG element on MapLibre: a stand-in whose class list feeds the CSS look (pg-hidden, sr-route, red-bold...)
    getElement() {
      if (this._pel) return this._pel;
      const self = this, has = c => self._xcls.has(c) || splitWords(self.options.className || '').includes(c) || (c === 'leaflet-interactive' && self.options.interactive !== false);
      // closest(): only simple class selectors ('.a', 'path.a.b', a list of those) can match the line itself
      const closest = sel => String(sel || '').split(',').some(part => { const m = /^\s*(?:path)?((?:\.[\w-]+)+)\s*$/.exec(part); return m && m[1].split('.').filter(Boolean).every(has); }) ? self._pel : null;
      this._xcls = new Set();
      const set = (cs, on) => { let ch = false; for (const c of cs) for (const w of splitWords(c)) { if (on && !has(w)) { self._xcls.add(w); ch = true; } else if (!on && self._xcls.has(w)) { self._xcls.delete(w); ch = true; } } if (ch) self.redraw(); };
      const nop = () => { };
      this._pel = { mlProxy: true, tagName: 'path', nodeName: 'path', style: {}, dataset: {}, parentNode: null, isConnected: false,
        classList: { add: (...c) => set(c, true), remove: (...c) => set(c, false), contains: has, toggle(c, f) { const want = f === undefined ? !has(c) : !!f; set([c], want); return want; } },
        setAttribute: nop, removeAttribute: nop, getAttribute: () => null, addEventListener: nop, removeEventListener: nop, closest, querySelector: () => null, querySelectorAll: () => [],
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }) };
      return this._pel;
    },
    _cls() { const o = this.options.className || ''; return this._xcls && this._xcls.size ? (o + ' ' + [...this._xcls].join(' ')).trim() : o; },
    _props() {
      const o = this.options, w = +o.weight || 0;
      const p = { _lid: stamp(this), _i: o.interactive === false ? 0 : 1, _s: o.stroke === false || w <= 0 ? 0 : 1, c: o.color || '#3388ff', w, o: o.opacity == null ? 1 : +o.opacity,
        _f: o.fill ? 1 : 0, fc: o.fillColor || o.color || '#3388ff', fo: o.fillOpacity == null ? 0.2 : +o.fillOpacity, d: dashOf(o.dashArray, w), cap: o.lineCap === 'butt' || o.lineCap === 'square' ? 'butt' : 'round', jn: o.lineJoin === 'miter' || o.lineJoin === 'bevel' ? o.lineJoin : 'round' };
      const map = this._map; if (map && map._pathLook) { const k = map._pathLook(this, p); if (k) { extend(p, k); if (this._slot) this._slot.keys.add(k._key); } }
      return p;
    },
    _feature() { const g = this._geom(); if (!g) return null; return { type: 'Feature', id: stamp(this), properties: this._props(), geometry: g }; }
  });
  L.Polyline = L.Path.extend({
    options: { smoothFactor: 1, noClip: false },
    initialize(latlngs, options) { setOptions(this, options); this._setLatLngs(latlngs || []); },
    _setLatLngs(ll) { this._latlngs = convLLs(ll); this._bounds = null; },
    getLatLngs() { return this._latlngs; },
    setLatLngs(ll) { this._setLatLngs(ll); this.redraw(); this.fire('move'); return this; },
    addLatLng(ll, target) { target = target || (isFlat(this._latlngs) ? this._latlngs : this._latlngs[0]); target.push(toLatLng(ll)); this._bounds = null; this.redraw(); return this; },
    isEmpty() { return !this._latlngs.length; },
    getBounds() { const b = new LatLngBounds(); const walk = a => a.forEach(x => (x instanceof LatLng ? b.extend(x) : walk(x))); walk(this._latlngs); return b; },
    getCenter() {
      const pts = isFlat(this._latlngs) ? this._latlngs : this._latlngs[0];
      if (!pts || !pts.length) throw new Error('Must add layer to map before using getCenter()');
      let total = 0; const d = []; for (let i = 1; i < pts.length; i++) { const s = havers(pts[i - 1], pts[i]); d.push(s); total += s; }
      if (!total) return pts[0];
      let half = total / 2; for (let i = 0; i < d.length; i++) { if (half <= d[i]) { const t = d[i] ? half / d[i] : 0, a = pts[i], b = pts[i + 1]; return new LatLng(a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t); } half -= d[i]; }
      return pts[pts.length - 1];
    },
    closestLayerPoint(p) { let best = null, bd = Infinity; const map = this._map; if (!map) return null; const pts = (isFlat(this._latlngs) ? this._latlngs : this._latlngs.flat(Infinity)).map(x => map.latLngToLayerPoint(x));
      for (let i = 1; i < pts.length; i++) { const c = closestOnSeg(p, pts[i - 1], pts[i]), dd = c.distanceTo(p); if (dd < bd) { bd = dd; best = c; best.distance = dd; } } return best; },
    _geom() {
      const a = this._latlngs; if (!a.length) return null;
      if (isFlat(a)) return a.length > 1 ? { type: 'LineString', coordinates: a.map(ll2c) } : null;
      const lines = a.filter(x => x.length > 1).map(x => x.map(ll2c)); return lines.length ? { type: 'MultiLineString', coordinates: lines } : null;
    },
    toGeoJSON(precision) { return geoFeature(this, { type: isFlat(this._latlngs) ? 'LineString' : 'MultiLineString', coordinates: latLngsToCoords(this._latlngs, isFlat(this._latlngs) ? 0 : 1, false, precision) }); }
  });
  function closestOnSeg(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return new Point(a.x + dx * t, a.y + dy * t); }
  L.Polygon = L.Polyline.extend({
    options: { fill: true },
    _setLatLngs(ll) {
      let a = convLLs(ll);
      if (isFlat(a)) a = [a];
      const trim = r => { if (r.length > 1 && r[0] instanceof LatLng && r[0].equals(r[r.length - 1])) r.pop(); return r; };
      const walk = x => (x.length && x[0] instanceof LatLng ? trim(x) : x.forEach(walk));
      walk(a); this._latlngs = a; this._bounds = null;
    },
    isEmpty() { return !this._latlngs.length || !this._latlngs[0].length; },
    getCenter() {
      const ring = this._latlngs[0] && this._latlngs[0][0] instanceof LatLng ? this._latlngs[0] : (this._latlngs[0] || [])[0] || [];
      if (!ring.length) throw new Error('Must add layer to map before using getCenter()');
      let a = 0, x = 0, y = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const p1 = ring[j], p2 = ring[i], f = p1.lat * p2.lng - p2.lat * p1.lng; x += (p1.lat + p2.lat) * f; y += (p1.lng + p2.lng) * f; a += f * 3; }
      return a ? new LatLng(x / a, y / a) : ring[0];
    },
    _geom() {
      const close = r => { const c = r.map(ll2c); if (c.length) c.push(c[0]); return c; };
      const a = this._latlngs; if (!a.length || !a[0].length) return null;
      if (a[0][0] instanceof LatLng) { const rings = a.filter(r => r.length > 2).map(close); return rings.length ? { type: 'Polygon', coordinates: rings } : null; }
      const polys = a.map(p => p.filter(r => r.length > 2).map(close)).filter(p => p.length); return polys.length ? { type: 'MultiPolygon', coordinates: polys } : null;
    },
    toGeoJSON(precision) { const multi = !(this._latlngs[0] && this._latlngs[0][0] instanceof LatLng); return geoFeature(this, { type: multi ? 'MultiPolygon' : 'Polygon', coordinates: latLngsToCoords(this._latlngs, multi ? 2 : 1, true, precision) }); }
  });
  L.Rectangle = L.Polygon.extend({
    initialize(b, o) { L.Polygon.prototype.initialize.call(this, this._boundsToLatLngs(b), o); },
    setBounds(b) { return this.setLatLngs(this._boundsToLatLngs(b)); },
    _boundsToLatLngs(b) { b = toLatLngBounds(b); return [b.getSouthWest(), b.getNorthWest(), b.getNorthEast(), b.getSouthEast()]; }
  });
  L.CircleMarker = L.Path.extend({
    options: { fill: true, radius: 10 },
    initialize(ll, o) { setOptions(this, o); this._latlng = toLatLng(ll); this._radius = this.options.radius; },
    setLatLng(ll) { const old = this._latlng; this._latlng = toLatLng(ll); this.redraw(); return this.fire('move', { oldLatLng: old, latlng: this._latlng }); },
    getLatLng() { return this._latlng; },
    setRadius(r) { this.options.radius = this._radius = r; return this.redraw(); },
    getRadius() { return this._radius; },
    setStyle(o) { const r = o && o.radius || this._radius; L.Path.prototype.setStyle.call(this, o); this.setRadius(r); return this; },
    getBounds() { return new LatLngBounds(this._latlng, this._latlng); },
    getCenter() { return this._latlng; },
    _geom() { return { type: 'Point', coordinates: ll2c(this._latlng) }; },
    _props() { const p = L.Path.prototype._props.call(this); p.r = +this._radius || 0; return p; },
    toGeoJSON(precision) { return geoFeature(this, { type: 'Point', coordinates: latLngToCoords(this._latlng, precision) }); }
  });
  L.Circle = L.CircleMarker.extend({
    initialize(ll, o, legacy) { if (typeof o === 'number') o = extend({}, legacy, { radius: o }); setOptions(this, o); this._latlng = toLatLng(ll); if (isNaN(this.options.radius)) throw new Error('Circle radius cannot be NaN'); this._mRadius = this.options.radius; },
    setRadius(r) { this._mRadius = r; this.options.radius = r; return this.redraw(); },
    getRadius() { return this._mRadius; },
    setStyle(o) { L.Path.prototype.setStyle.call(this, o); return this; },
    getBounds() { const r = this._mRadius, lat = r / 111320, lng = lat / Math.max(0.01, Math.cos(this._latlng.lat * D2R)); return new LatLngBounds([this._latlng.lat - lat, this._latlng.lng - lng], [this._latlng.lat + lat, this._latlng.lng + lng]); },
    _geom() {
      const c = this._latlng, r = this._mRadius, n = 64, out = [], lat1 = c.lat * D2R, lng1 = c.lng * D2R, d = r / R_EARTH;
      for (let i = 0; i <= n; i++) { const b = 2 * Math.PI * (i % n) / n, lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b)),
        lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)); out.push([lng2 / D2R, lat2 / D2R]); }
      return { type: 'Polygon', coordinates: [out] };
    },
    _props() { return L.Path.prototype._props.call(this); }
  });
  L.polyline = (a, o) => new L.Polyline(a, o); L.polygon = (a, o) => new L.Polygon(a, o); L.rectangle = (b, o) => new L.Rectangle(b, o);
  L.circleMarker = (a, o) => new L.CircleMarker(a, o); L.circle = (a, o, l) => new L.Circle(a, o, l);

  // ---------- GeoJSON helpers ----------
  const fmt = (n, p) => p === false ? n : Util.formatNum(n, p === undefined ? 6 : p);
  function latLngToCoords(ll, p) { return ll.alt !== undefined ? [fmt(ll.lng, p), fmt(ll.lat, p), fmt(ll.alt, p)] : [fmt(ll.lng, p), fmt(ll.lat, p)]; }
  function latLngsToCoords(lls, levels, close, p) { const out = []; for (const x of lls) out.push(levels ? latLngsToCoords(x, levels - 1, close, p) : latLngToCoords(x, p)); if (!levels && close && out.length) out.push(out[0].slice()); return out; }
  function coordsToLatLng(c) { return new LatLng(c[1], c[0], c[2]); }
  function coordsToLatLngs(cs, levels, c2l) { const out = []; for (const c of cs) out.push(levels ? coordsToLatLngs(c, levels - 1, c2l) : (c2l || coordsToLatLng)(c)); return out; }
  function asFeature(g) { return g.type === 'Feature' || g.type === 'FeatureCollection' ? g : { type: 'Feature', properties: {}, geometry: g }; }
  function geoFeature(layer, geometry) { return layer.feature ? extend({}, layer.feature, { geometry }) : asFeature(geometry); }
  function geometryToLayer(geojson, options) {
    const geometry = geojson.type === 'Feature' ? geojson.geometry : geojson, coords = geometry ? geometry.coordinates : null;
    const pointToLayer = options && options.pointToLayer, c2l = (options && options.coordsToLatLng) || coordsToLatLng;
    if (!coords && !geometry) return null;
    const pt = ll => pointToLayer ? pointToLayer(geojson, ll) : new L.Marker(ll, options && options.markersInheritOptions && options);
    switch (geometry.type) {
      case 'Point': return pt(c2l(coords));
      case 'MultiPoint': return new L.FeatureGroup(coords.map(c => pt(c2l(c))));
      case 'LineString': case 'MultiLineString': return new L.Polyline(coordsToLatLngs(coords, geometry.type === 'LineString' ? 0 : 1, c2l), options);
      case 'Polygon': case 'MultiPolygon': return new L.Polygon(coordsToLatLngs(coords, geometry.type === 'Polygon' ? 1 : 2, c2l), options);
      case 'GeometryCollection': return new L.FeatureGroup(geometry.geometries.map(g => geometryToLayer({ geometry: g, type: 'Feature', properties: geojson.properties }, options)).filter(Boolean));
      default: throw new Error('Invalid GeoJSON object.');
    }
  }

  // ---------- groups ----------
  L.LayerGroup = L.Layer.extend({
    initialize(layers, options) { setOptions(this, options); this._layers = {}; if (layers) for (const l of layers) this.addLayer(l); },
    addLayer(layer) { const id = this.getLayerId(layer); this._layers[id] = layer; if (this._map) this._map.addLayer(layer); return this; },
    removeLayer(layer) { const id = (typeof layer === 'number' || typeof layer === 'string') && layer in this._layers ? layer : this.getLayerId(layer); if (this._map && this._layers[id]) this._map.removeLayer(this._layers[id]); delete this._layers[id]; return this; },
    hasLayer(layer) { const id = typeof layer === 'number' ? layer : layer ? this.getLayerId(layer) : -1; return id in this._layers; },
    clearLayers() { return this.eachLayer(this.removeLayer, this); },
    invoke(name, ...args) { for (const i in this._layers) { const l = this._layers[i]; if (l[name]) l[name].apply(l, args); } return this; },
    onAdd(map) { this.eachLayer(map.addLayer, map); },
    onRemove(map) { this.eachLayer(map.removeLayer, map); },
    eachLayer(fn, ctx) { for (const i in this._layers) fn.call(ctx, this._layers[i]); return this; },
    getLayer(id) { return this._layers[id]; },
    getLayers() { return Object.values(this._layers); },
    setZIndex(z) { return this.invoke('setZIndex', z); },
    getLayerId(l) { return stamp(l); },
    toGeoJSON(p) { const fs = []; this.eachLayer(l => { if (l.toGeoJSON) { const j = l.toGeoJSON(p); if (j.type === 'FeatureCollection') fs.push(...j.features); else fs.push(asFeature(j)); } }); return { type: 'FeatureCollection', features: fs }; }
  });
  L.layerGroup = (l, o) => new L.LayerGroup(l, o);
  L.FeatureGroup = L.LayerGroup.extend({
    addLayer(layer) { if (this.hasLayer(layer)) return this; layer.addEventParent(this); L.LayerGroup.prototype.addLayer.call(this, layer); return this.fire('layeradd', { layer }); },
    removeLayer(layer) { if (!this.hasLayer(layer)) return this; if (layer in this._layers) layer = this._layers[layer]; layer.removeEventParent(this); L.LayerGroup.prototype.removeLayer.call(this, layer); return this.fire('layerremove', { layer }); },
    setStyle(s) { return this.invoke('setStyle', s); },
    bringToFront() { return this.invoke('bringToFront'); },
    bringToBack() { return this.invoke('bringToBack'); },
    getBounds() { const b = new LatLngBounds(); for (const i in this._layers) { const l = this._layers[i]; b.extend(l.getBounds ? l.getBounds() : l.getLatLng()); } return b; }
  });
  L.featureGroup = (l, o) => new L.FeatureGroup(l, o);
  L.GeoJSON = L.FeatureGroup.extend({
    initialize(geojson, options) { setOptions(this, options); this._layers = {}; if (geojson) this.addData(geojson); },
    addData(geojson) {
      const feats = Array.isArray(geojson) ? geojson : geojson.features;
      if (feats) { for (const f of feats) if (f.geometries || f.geometry || f.features || f.coordinates) this.addData(f); return this; }
      const o = this.options; if (o.filter && !o.filter(geojson)) return this;
      const layer = geometryToLayer(geojson, o); if (!layer) return this;
      layer.feature = asFeature(geojson); layer.defaultOptions = layer.options; this.resetStyle(layer);
      if (o.onEachFeature) o.onEachFeature(geojson, layer);
      return this.addLayer(layer);
    },
    resetStyle(layer) { if (layer === undefined) return this.eachLayer(this.resetStyle, this); layer.options = extend({}, layer.defaultOptions); this._setLayerStyle(layer, this.options.style); return this; },
    setStyle(style) { return this.eachLayer(l => this._setLayerStyle(l, style)); },
    _setLayerStyle(layer, style) { if (layer.setStyle) { if (typeof style === 'function') style = style(layer.feature); if (style) layer.setStyle(style); } }
  });
  extend(L.GeoJSON, { geometryToLayer, coordsToLatLng, coordsToLatLngs, latLngToCoords, latLngsToCoords, getFeature: (l, g) => geoFeature(l, g), asFeature });
  L.geoJSON = (g, o) => new L.GeoJSON(g, o); L.geoJson = L.geoJSON;
  // ---------- markers and icons ----------
  L.Icon = L.Class.extend({
    options: { popupAnchor: [0, 0], tooltipAnchor: [0, 0], crossOrigin: false },
    initialize(o) { setOptions(this, o); },
    createIcon(old) { return this._createIcon('icon', old); },
    createShadow(old) { return this._createIcon('shadow', old); },
    _createIcon(name, old) { const src = this.options[name + 'Url'] || (name === 'icon' && this._getIconUrl && this._getIconUrl()); if (!src) { if (name === 'icon') throw new Error('iconUrl not set in Icon options (see the docs).'); return null; }
      const img = old && old.tagName === 'IMG' ? old : document.createElement('img'); img.src = src; img.alt = ''; this._setIconStyles(img, name); return img; },
    _setIconStyles(img, name) {
      const o = this.options; let size = o[name + 'Size']; if (typeof size === 'number') size = [size, size];
      const sz = toPoint(size), anchor = toPoint(name === 'shadow' && o.shadowAnchor || o.iconAnchor || (sz && sz.divideBy(2, true)));
      img.className = 'leaflet-marker-' + name + ' ' + (o.className || '');
      img._mlAnchor = anchor ? anchor.round() : new Point(0, 0);
      if (sz) { img.style.width = sz.x + 'px'; img.style.height = sz.y + 'px'; }
    }
  });
  L.Icon.Default = L.Icon.extend({
    options: { iconUrl: 'marker-icon.png', iconRetinaUrl: 'marker-icon-2x.png', shadowUrl: 'marker-shadow.png', iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], tooltipAnchor: [16, -28], shadowSize: [41, 41] },
    _getIconUrl() { return 'vendor/leaflet-1.9.4/dist/images/' + (L.Browser.retina ? 'marker-icon-2x.png' : 'marker-icon.png'); },
    createIcon(old) { this.options.iconUrl = this._getIconUrl(); return L.Icon.prototype.createIcon.call(this, old); }
  });
  L.icon = o => new L.Icon(o);
  L.DivIcon = L.Icon.extend({
    options: { iconSize: [12, 12], html: false, bgPos: null, className: 'leaflet-div-icon' },
    createIcon(old) {
      const div = old && old.tagName === 'DIV' ? old : document.createElement('div'), o = this.options;
      if (o.html instanceof Element) { DomUtil.empty(div); div.appendChild(o.html); } else div.innerHTML = o.html !== false ? o.html : '';
      if (o.bgPos) { const p = toPoint(o.bgPos); div.style.backgroundPosition = -p.x + 'px ' + -p.y + 'px'; }
      this._setIconStyles(div, 'icon');
      return div;
    },
    createShadow() { return null; }
  });
  L.divIcon = o => new L.DivIcon(o);
  let defIcon = null;
  L.Marker = L.Layer.extend({
    options: { icon: null, interactive: true, keyboard: true, title: '', alt: 'Marker', zIndexOffset: 0, opacity: 1, riseOnHover: false, riseOffset: 250, pane: 'markerPane', shadowPane: 'shadowPane', bubblingMouseEvents: false, autoPanOnFocus: true, draggable: false },
    initialize(ll, o) {
      setOptions(this, o); this._latlng = toLatLng(ll);
      const self = this;
      this.dragging = { enable() { self.options.draggable = true; if (self._mk) self._mk.setDraggable(true); return this; }, disable() { self.options.draggable = false; if (self._mk) self._mk.setDraggable(false); return this; },
        enabled() { return !!self.options.draggable; }, moved: () => false, addHooks() { }, removeHooks() { } };
      this._moving = false;
    },
    _iconObj() { return this.options.icon || defIcon || (defIcon = new L.Icon.Default()); },
    onAdd(map) { this._initIcon(); this._place(); },
    onRemove() { this._unplace(); if (this._icon) this.removeInteractiveTarget(this._icon); },
    _initIcon() {
      const old = this._icon, icon = this._iconObj().createIcon(old);
      icon.classList.add('leaflet-zoom-animated'); if (this.options.interactive) icon.classList.add('leaflet-interactive');
      if (this.options.keyboard) { icon.tabIndex = 0; icon.setAttribute('role', 'button'); }
      if (this.options.title) icon.title = this.options.title;
      if (icon.tagName === 'IMG') icon.alt = this.options.alt || '';
      if (this.options.opacity < 1) icon.style.opacity = this.options.opacity;
      if (icon !== old) { if (old) this._unbindDom(old); this._bindDom(icon); }
      this._icon = icon; this.addInteractiveTarget(icon);
    },
    _bindDom(el) {
      const h = this._domH = e => {
        const type = e.type;
        if (type === 'click' && this._dragJustEnded) return;
        const map = this._map; if (!map) return;
        const data = { originalEvent: e, latlng: this._latlng, containerPoint: map.mouseEventToContainerPoint(e) };
        if (type === 'click') { if (this.listens('preclick')) this.fire('preclick', data); else map.fire('preclick', data); if (this.listens('click', true)) { e._mlHandled = true; this.fire('click', data, true); } return; }
        if (type === 'contextmenu') { if (this.listens('contextmenu', true)) { e._mlHandled = true; e.preventDefault(); this.fire('contextmenu', data, true); } return; }
        if (type === 'dblclick') { if (this.listens('dblclick', true)) { e._mlHandled = true; e.stopPropagation(); this.fire('dblclick', data, true); } return; }
        if (type === 'keypress' || type === 'keydown') { if (e.key === 'Enter' && this.listens('click', true)) { this.fire('click', data, true); } return; }
        if (type === 'mouseover' && this.options.riseOnHover) this._rise(true); else if (type === 'mouseout' && this.options.riseOnHover) this._rise(false);
        this.fire(type, data, true);
      };
      ['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown'].forEach(t => el.addEventListener(t, h));
    },
    _unbindDom(el) { if (this._domH) ['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown'].forEach(t => el.removeEventListener(t, this._domH)); },
    _place() {
      const map = this._map, el = this._icon, a = el._mlAnchor || new Point(0, 0);
      const mk = this._mk = new ml.Marker({ element: el, anchor: 'top-left', offset: [-a.x, -a.y], draggable: !!this.options.draggable, subpixelPositioning: true });
      mk.setLngLat(ll2c(this._latlng)).addTo(map._ml);
      el.removeAttribute('aria-label'); if (!this.options.keyboard) el.removeAttribute('role');   // MapLibre makes every pin a button; Leaflet only the ones with keyboard: true
      const pane = map.getPane(this.options.pane) || map.getPane('markerPane'); if (pane && el.parentNode !== pane) pane.appendChild(el);
      map._mkSet.add(this); this._updZ();
      mk.on('dragstart', () => { this._moving = true; this._oldLL = this._latlng; this.fire('movestart').fire('dragstart'); });
      mk.on('drag', () => { const p = mk.getLngLat(), old = this._latlng; this._latlng = new LatLng(p.lat, p.lng); this.fire('move', { oldLatLng: old, latlng: this._latlng }).fire('drag', { oldLatLng: old, latlng: this._latlng }); });
      mk.on('dragend', () => { this._moving = false; this._updZ(); this._dragJustEnded = true; setTimeout(() => { this._dragJustEnded = false; }, 50); this.fire('moveend').fire('dragend', { distance: this._oldLL ? havers(this._oldLL, this._latlng) : 0 }); });
    },
    _unplace() { if (this._map) this._map._mkSet.delete(this); if (this._mk) { this._mk.remove(); this._mk = null; } },
    // stacking as in Leaflet: lower pins on top (by height on the screen, also when the map is turned), plus zIndexOffset
    _updZ() { const el = this._icon, map = this._map; if (!el || !map) return; if (this._mlLL !== this._latlng) { this._mlXY = mercXY(this._latlng); this._mlLL = this._latlng; }
      const k = map._stackK(), z = Math.round(this._mlXY.y * k.s * k.c - this._mlXY.x * k.s * k.sn) + (+this.options.zIndexOffset || 0) + (this._risen ? (+this.options.riseOffset || 250) : 0);
      const v = String(z); if (el.style.zIndex !== v) el.style.zIndex = v; },
    _rise(on) { this._risen = on; this._updZ(); },
    getLatLng() { return this._latlng; },
    setLatLng(ll) { const old = this._latlng; this._latlng = toLatLng(ll); if (this._mk) { this._mk.setLngLat(ll2c(this._latlng)); if (!this._moving) this._updZ(); } return this.fire('move', { oldLatLng: old, latlng: this._latlng }); },
    setZIndexOffset(o) { this.options.zIndexOffset = o; this._updZ(); return this; },
    getIcon() { return this._iconObj(); },
    setIcon(icon) { this.options.icon = icon; if (this._map) { this._unplace(); const old = this._icon; this._icon = null; if (old) { this._unbindDom(old); old.remove(); } this._initIcon(); this._place(); } if (this._popup) this.bindPopup(this._popup, this._popup.options); return this; },
    getElement() { return this._icon; },
    update() { if (this._mk) this._mk.setLngLat(ll2c(this._latlng)); return this; },
    setOpacity(o) { this.options.opacity = o; if (this._icon) this._icon.style.opacity = o; return this; },
    toGeoJSON(p) { return geoFeature(this, { type: 'Point', coordinates: latLngToCoords(this._latlng, p) }); },
    _getPopupAnchor() { return this._iconObj().options.popupAnchor; },
    _getTooltipAnchor() { return this._iconObj().options.tooltipAnchor; },
    _layerAdd() { }
  });
  L.marker = (ll, o) => new L.Marker(ll, o);

  // ---------- marker clusters (stage 2): count bubbles like leaflet.markercluster 1.5.3 ----------
  // Same options, events and look (the app's own iconCreateFunction and CSS). Clusters are worked out for the zoom in
  // view only (greedy distance grid, as markercluster does it), kept per zoom until pins are added or removed, and only
  // the bubbles and pins on screen are DOM elements. Work happens on moveend, at most once per frame.
  const MC_CAP = 1500;   // most bubbles and pins one group puts on screen at once (a tilted view can reach far)
  function mcCluster(pts, z, radius) {   // pts: [{l, x, y}] world 0..1; returns [{ms:[layer...], anchor}] and singles
    const s = 256 * Math.pow(2, z), cell = Math.max(1, radius), sq = radius * radius;
    const gC = new Map(), gU = new Map(), out = [];
    const key = (cx, cy) => cx * 1e7 + cy;
    const near = (g, px, py) => { const cx = Math.floor(px / cell), cy = Math.floor(py / cell); let best = null, bd = sq;
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) { const a = g.get(key(i, j)); if (!a) continue;
        for (const o of a) { const dx = o.px - px, dy = o.py - py, d = dx * dx + dy * dy; if (d < bd || (d <= bd && !best)) { bd = d; best = o; } } }
      return best; };
    const put = (g, o) => { const k = key(Math.floor(o.px / cell), Math.floor(o.py / cell)); const a = g.get(k); if (a) a.push(o); else g.set(k, [o]); };
    const drop = (g, o) => { const k = key(Math.floor(o.px / cell), Math.floor(o.py / cell)); const a = g.get(k); if (!a) return; const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); };
    for (const p of pts) {
      const px = p.x * s, py = p.y * s;
      const c = near(gC, px, py); if (c) { c.ms.push(p.l); continue; }
      const u = near(gU, px, py);
      if (u) { drop(gU, u); u.done = true; const cl = { px: u.px, py: u.py, ms: [u.l, p.l] }; put(gC, cl); out.push(cl); continue; }
      const o = { px, py, l: p.l, single: true }; put(gU, o); out.push(o);
    }
    return out.filter(o => !o.done);
  }
  const mercXY = ll => { const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, ll.lat)), sn = Math.sin(lat * D2R); return { x: (ll.lng + 180) / 360, y: 0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI) }; };
  L.MarkerCluster = L.Marker.extend({
    options: { popupAnchor: [0, 0], tooltipAnchor: [0, 0] },
    initialize(group, zoom, markers) {
      let la = 0, ln = 0; const b = new LatLngBounds();
      for (const m of markers) { const ll = m.getLatLng(); la += ll.lat; ln += ll.lng; b.extend(ll); }
      L.Marker.prototype.initialize.call(this, new LatLng(la / markers.length, ln / markers.length), { icon: this, pane: group.options.clusterPane || 'markerPane' });
      this._group = group; this._zoom = zoom; this._markers = markers.slice(); this._childCount = markers.length; this._bounds = b; this._childClusters = [];
      this._wLatLng = this._cLatLng = this._latlng;
      this.addEventParent(group);
      this.on('click', group._clusterTap, group);
    },
    getAllChildMarkers(arr, ignoreDragged) { arr = arr || []; for (const m of this._markers) if (!(ignoreDragged && m.__dragStart)) arr.push(m); return arr; },
    getChildCount() { return this._childCount; },
    getBounds() { return new LatLngBounds(this._bounds.getSouthWest(), this._bounds.getNorthEast()); },
    // the bubble's icon is kept as _clIcon: L.Marker's _iconObj() is a method, and overwriting it made a bubble fail to come
    // back (TypeError, nothing drawn) when the zoom returned to one already seen, since bubbles are kept per zoom
    createIcon(old) { this._clIcon = this._group.options.iconCreateFunction(this); return this._clIcon.createIcon(old); },
    createShadow() { return null; },
    _getPopupAnchor() { return (this._clIcon && this._clIcon.options.popupAnchor) || [0, 0]; },
    getConvexHull() { return this._markers.map(m => m.getLatLng()); },
    zoomToBounds(fitOpts) {
      const g = this._group, map = g._map; if (!map) return;
      const bz = map.getBoundsZoom(this._bounds), mz = map.getZoom();
      let z = this._zoom + 1; while (z < bz && g._anyClusterAt(this._markers, z)) z++;
      if (z < bz) map.setView(this._latlng, z); else if (bz <= mz) map.setView(this._latlng, mz + 1); else map.fitBounds(this._bounds, fitOpts);
    },
    spiderfy() {
      const g = this._group, map = g._map; if (!map || g._spiderfied === this) return;
      const ms = this.getAllChildMarkers(null, true), c = map.latLngToContainerPoint(this._latlng);
      g._unspiderfy(); g._spiderfied = this;
      const n = ms.length, TAU = 2 * Math.PI, mult = g.options.spiderfyDistanceMultiplier || 1; let pts = [];
      if (g.options.spiderfyShapePositions) pts = g.options.spiderfyShapePositions(n, c);
      else if (n >= 9) { let leg = mult * 11, ang = 0; const sep = mult * 28, fac = mult * 5 * TAU; pts.length = n;
        for (let i = n; i >= 0; i--) { if (i < n) pts[i] = new Point(c.x + leg * Math.cos(ang), c.y + leg * Math.sin(ang)).round(); ang += sep / leg + i * 0.0005; leg += fac / ang; } }
      else { const cy = c.y + 10, r = Math.max(35, mult * 25 * (2 + n) / TAU), step = TAU / n; for (let i = 0; i < n; i++) pts.push(new Point(c.x + r * Math.cos(i * step), cy + r * Math.sin(i * step)).round()); }
      g._ignoreMove = true;
      ms.forEach((m, i) => { const ll = map.containerPointToLatLng(pts[i]); const leg = new L.Polyline([this._latlng, ll], g.options.spiderLegPolylineOptions); map.addLayer(leg);
        m._spiderLeg = leg; m._preSpiderfyLatlng = m._latlng; m.setLatLng(ll); if (m.setZIndexOffset) m.setZIndexOffset(1e6); g._show(m); });
      this.setOpacity(0.3); g._ignoreMove = false;
      g.fire('spiderfied', { cluster: this, markers: ms });
    },
    unspiderfy() { if (this._group._spiderfied === this) this._group._unspiderfy(); }
  });
  L.MarkerClusterGroup = L.FeatureGroup.extend({
    options: { maxClusterRadius: 80, iconCreateFunction: null, clusterPane: 'markerPane', spiderfyOnMaxZoom: true, showCoverageOnHover: true, zoomToBoundsOnClick: true,
      singleMarkerMode: false, disableClusteringAtZoom: null, removeOutsideVisibleBounds: true, animate: true, spiderfyDistanceMultiplier: 1,
      spiderLegPolylineOptions: { weight: 1.5, color: '#222', opacity: 0.5, interactive: false }, chunkedLoading: false, polygonOptions: {} },
    initialize(layers, options) {
      setOptions(this, options); if (!this.options.iconCreateFunction) this.options.iconCreateFunction = this._defaultIcon;
      this._layers = {}; this._pts = new Map(); this._non = new Map(); this._cache = new Map(); this._shown = new Map(); this._q = 0; this._ver = 0;
      this._childH = { dragstart: this._childDragStart, move: this._childMoved, dragend: this._childDragEnd };
      if (layers) this.addLayers(layers);
    },
    _defaultIcon(c) { const n = c.getChildCount(); return new L.DivIcon({ html: '<div><span>' + n + ' <span aria-label="markers"></span></span></div>', className: 'marker-cluster marker-cluster-' + (n < 10 ? 'small' : n < 100 ? 'medium' : 'large'), iconSize: new Point(40, 40) }); },
    // ----- children -----
    addLayer(layer) {
      if (layer instanceof L.LayerGroup && !(layer instanceof L.MarkerClusterGroup)) return this.addLayers(layer.getLayers());
      const id = stamp(layer); if (this._layers[id]) return this;
      this._layers[id] = layer; layer.addEventParent(this);
      if (!layer.getLatLng) { this._non.set(id, layer); if (this._map) this._map.addLayer(layer); }
      else { this._pts.set(id, layer); layer.on(this._childH, this); if (this.options.singleMarkerMode) layer.options.icon = this.options.iconCreateFunction({ getChildCount: () => 1, getAllChildMarkers: () => [layer] }); this._dirty(); }
      return this.fire('layeradd', { layer });
    },
    addLayers(ls, skipEvent) { for (const l of ls || []) { if (skipEvent && !(l instanceof L.LayerGroup)) { const f = this.fire; this.fire = function () { return this; }; this.addLayer(l); this.fire = f; } else this.addLayer(l); } return this; },
    removeLayer(layer) {
      if (layer == null) return this;
      if ((typeof layer === 'number' || typeof layer === 'string') && layer in this._layers) layer = this._layers[layer];
      if (layer instanceof L.LayerGroup && !(layer instanceof L.MarkerClusterGroup)) return this.removeLayers(layer.getLayers());
      const id = stamp(layer); if (!this._layers[id]) return this;
      if (this._spiderfied && this._spiderfied._markers.includes(layer)) this._unspiderfy();
      delete this._layers[id]; layer.removeEventParent(this);
      if (this._non.has(id)) { this._non.delete(id); if (this._map) this._map.removeLayer(layer); }
      else { this._pts.delete(id); layer.off(this._childH, this); this._hide(layer); this._dirty(); }
      return this.fire('layerremove', { layer });
    },
    removeLayers(ls) { for (const l of (ls || []).slice()) this.removeLayer(l); return this; },
    clearLayers() {
      this._unspiderfy();
      for (const id in this._layers) { const l = this._layers[id]; l.removeEventParent(this); if (this._pts.has(+id)) l.off(this._childH, this); }
      for (const l of this._shown.values()) if (this._map) this._map.removeLayer(l);
      if (this._map) for (const l of this._non.values()) this._map.removeLayer(l);
      this._layers = {}; this._pts.clear(); this._non.clear(); this._shown.clear(); this._dirty();
      return this;
    },
    hasLayer(l) { if (!l) return false; const id = typeof l === 'number' ? l : stamp(l); return id in this._layers; },
    eachLayer(fn, ctx) { for (const i in this._layers) fn.call(ctx, this._layers[i]); return this; },
    getLayers() { return Object.values(this._layers); },
    getLayer(id) { return this._layers[parseInt(id, 10)] || null; },
    getBounds() { const b = new LatLngBounds(); this.eachLayer(l => b.extend(l.getBounds ? l.getBounds() : l.getLatLng())); return b; },
    refreshClusters() { this._dirty(); return this; },
    _childDragStart(e) { e.target.__dragStart = e.target._latlng; },
    _childDragEnd(e) { delete e.target.__dragStart; this._dirty(); },
    _childMoved(e) { if (this._ignoreMove || e.target.__dragStart || e.target._moving) return; this._dirty(); },
    // ----- on the map -----
    onAdd(map) {
      this._map = map;
      for (const l of this._non.values()) map.addLayer(l);
      map.on('moveend', this._sched, this); map.on('zoomstart', this._unspiderfy, this); map.on('click', this._unspiderfy, this);
      this._update();
    },
    onRemove(map) {
      map.off('moveend', this._sched, this); map.off('zoomstart', this._unspiderfy, this); map.off('click', this._unspiderfy, this);
      this._unspiderfy();
      for (const l of this._shown.values()) map.removeLayer(l);
      for (const l of this._non.values()) map.removeLayer(l);
      this._shown.clear(); if (this._q) { cancelAnimationFrame(this._q); this._q = 0; }
      this._map = null;
    },
    _dirty() { this._cache.clear(); this._ver++; this._sched(); },
    _sched() { if (this._q || !this._map) return; this._q = raf(() => { this._q = 0; this._update(); }); },
    _radius(z) { const r = this.options.maxClusterRadius; return typeof r === 'function' ? r(z) : r; },
    _zoomRange() {
      const map = this._map; let max = Math.ceil(map.getMaxZoom()); const min = Math.floor(map.getMinZoom());
      if (this.options.disableClusteringAtZoom != null) max = this.options.disableClusteringAtZoom - 1;
      return { min, max };
    },
    _ptsOf(list) { return list.map(l => { if (!l._mcXY || l._mcLL !== l._latlng) { l._mcXY = mercXY(l.getLatLng()); l._mcLL = l._latlng; } return { l, x: l._mcXY.x, y: l._mcXY.y }; }); },
    _itemsAt(z) {
      let it = this._cache.get(z); if (it) return it;
      const { max } = this._zoomRange(), all = [...this._pts.values()];
      if (z > max) it = all;
      else it = mcCluster(this._ptsOf(all), z, this._radius(z)).map(o => o.single ? o.l : new L.MarkerCluster(this, z, o.ms));
      this._cache.set(z, it);
      return it;
    },
    _anyClusterAt(ms, z) { const { max } = this._zoomRange(); if (z > max) return false; return mcCluster(this._ptsOf(ms), z, this._radius(z)).some(o => !o.single); },
    _oneClusterAt(ms, z) { const { max } = this._zoomRange(); if (z > max) return false; const r = mcCluster(this._ptsOf(ms), z, this._radius(z)); return r.length === 1 && !r[0].single; },
    _show(l) { const id = stamp(l); if (this._shown.has(id)) return; this._shown.set(id, l); if (this._map && !this._map.hasLayer(l)) this._map.addLayer(l); },
    _hide(l) { const id = stamp(l); if (!this._shown.has(id)) return; this._shown.delete(id); if (this._map) this._map.removeLayer(l); },
    _update() {
      const map = this._map; if (!map) return;
      const t0 = performance.now(), { min } = this._zoomRange();
      const z = Math.max(min, Math.round(map.getZoom()));
      const items = this._itemsAt(z), vis = this.options.removeOutsideVisibleBounds ? map._visTest(80) : () => true;
      const want = new Map(); let n = 0;
      for (const l of items) { if (n >= MC_CAP) break; if (vis(l._latlng)) { want.set(stamp(l), l); n++; } }
      const sp = this._spiderfied;
      if (sp) { want.set(stamp(sp), sp); for (const m of sp._markers) want.set(stamp(m), m); }
      for (const [id, l] of [...this._shown]) if (!want.has(id) && !l._moving && !l.__dragStart) this._hide(l);
      for (const l of want.values()) this._show(l);
      this._lastMs = performance.now() - t0;
    },
    // ----- taps on a bubble -----
    _clusterTap(e) {
      const c = e.target; if (!this._map) return;
      const { max } = this._zoomRange();
      if (this.options.spiderfyOnMaxZoom && (c._zoom >= max || this._oneClusterAt(c._markers, max))) c.spiderfy();
      else if (this.options.zoomToBoundsOnClick) c.zoomToBounds();
    },
    _shownClusterOf(m) { for (const l of this._shown.values()) if (l instanceof L.MarkerCluster && l._markers.includes(m)) return l; return null; },
    _unspiderfy() {
      const c = this._spiderfied; if (!c) return; this._spiderfied = null;
      const map = this._map, ms = c.getAllChildMarkers(null, true);
      this._ignoreMove = true;
      for (const m of ms) { this._hide(m); if (m._preSpiderfyLatlng) { m.setLatLng(m._preSpiderfyLatlng); delete m._preSpiderfyLatlng; } if (m.setZIndexOffset) m.setZIndexOffset(0); if (m._spiderLeg) { if (map) map.removeLayer(m._spiderLeg); delete m._spiderLeg; } }
      c.setOpacity(1); this._ignoreMove = false;
      this.fire('unspiderfied', { cluster: c, markers: ms });
      this._sched();
    },
    getVisibleParent(m) { if (!m) return null; if (this._shown.has(stamp(m))) return m; return this._shownClusterOf(m); },
    zoomToShowLayer(m, cb) {
      const map = this._map; cb = typeof cb === 'function' ? cb : () => { };
      if (!map || !m.getLatLng) { cb(); return this; }
      const ll = m.getLatLng();
      if (this._shown.has(stamp(m)) && map.getBounds().contains(ll)) { cb(); return this; }
      const { max } = this._zoomRange(); let z = Math.max(Math.round(map.getZoom()), 0);
      const hit = zz => { const it = this._itemsAt(zz); return it.includes(m); };
      while (z <= max && !hit(z)) z++;
      const done = () => setTimeout(() => { this._update(); if (this._shown.has(stamp(m))) cb(); else { const c = this._shownClusterOf(m); if (c) { this.once('spiderfied', cb); c.spiderfy(); } else cb(); } }, 30);
      map.once('moveend', done); map.setView(ll, Math.min(z, map.getMaxZoom()));
      return this;
    },
    spiderfy() { return this; }, unspiderfy() { this._unspiderfy(); return this; },
    // events from bubbles go out as clusterclick, clustermouseover... as in markercluster
    fire(type, data, propagate) {
      if (data && data.layer instanceof L.MarkerCluster) { if (data.originalEvent && data.layer._icon && data.originalEvent.relatedTarget && data.layer._icon.contains(data.originalEvent.relatedTarget)) return this; type = 'cluster' + type; }
      return L.FeatureGroup.prototype.fire.call(this, type, data, propagate);
    },
    listens(type, propagate) { return L.FeatureGroup.prototype.listens.call(this, type, propagate) || L.FeatureGroup.prototype.listens.call(this, 'cluster' + type, propagate); }
  });
  L.markerClusterGroup = o => new L.MarkerClusterGroup(null, o);
  L.DistanceGrid = function (cell) { this._cellSize = cell; };   // name kept for code that checks for it


  // ---------- popups ----------
  L.DivOverlay = L.Layer.extend({});
  L.Popup = L.DivOverlay.extend({
    options: { pane: 'popupPane', offset: [0, 7], maxWidth: 300, minWidth: 50, maxHeight: null, autoPan: true, autoPanPaddingTopLeft: null, autoPanPaddingBottomRight: null, autoPanPadding: [5, 5], keepInView: false, closeButton: true, autoClose: true, closeOnEscapeKey: true, className: '', interactive: false },
    initialize(options, source) {
      if (options instanceof LatLng || Array.isArray(options)) { this._latlng = toLatLng(options); setOptions(this, source); }
      else { setOptions(this, options); this._source = source; }
      if (this.options.content) this._content = this.options.content;
    },
    openOn(map) { map = arguments.length ? map : this._source._map; map.openPopup(this); return this; },
    close() { if (this._map) this._map.removeLayer(this); return this; },
    toggle(layer) { if (this._map) this.close(); else { if (arguments.length) this._source = layer; else layer = this._source; this._prepareOpen(); this.openOn(layer._map); } return this; },
    getLatLng() { return this._latlng; },
    setLatLng(ll) { this._latlng = toLatLng(ll); if (this._mk) this._mk.setLngLat(ll2c(this._latlng)); return this; },
    getContent() { return this._content; },
    setContent(c) { this._content = c; this.update(); return this; },
    getElement() { return this._container; },
    isOpen() { return !!this._map && this._map.hasLayer(this); },
    bringToFront() { if (this._container) DomUtil.toFront(this._container); return this; },
    bringToBack() { if (this._container) DomUtil.toBack(this._container); return this; },
    update() { if (!this._map) return; if (this._container) this._container.style.visibility = 'hidden'; this._updateContent(); this._updateLayout(); this._updatePosition(); if (this._container) this._container.style.visibility = ''; this._adjustPan(); },
    _initLayout() {
      const pre = 'leaflet-popup', c = this._container = DomUtil.create('div', pre + ' ' + (this.options.className || '') + ' leaflet-zoom-animated');
      c.style.pointerEvents = 'auto';   // stage 3 fix: the map pane lets taps through to MapLibre, so a card takes its own taps (its buttons were untappable)
      const w = this._wrapper = DomUtil.create('div', pre + '-content-wrapper', c);
      this._contentNode = DomUtil.create('div', pre + '-content', w);
      DomEvent.disableClickPropagation(c); DomEvent.disableScrollPropagation(this._contentNode);
      DomEvent.on(c, 'contextmenu', DomEvent.stopPropagation);
      this._tipContainer = DomUtil.create('div', pre + '-tip-container', c);
      this._tip = DomUtil.create('div', pre + '-tip', this._tipContainer);
      if (this.options.closeButton) {
        const b = this._closeButton = DomUtil.create('a', pre + '-close-button', c);
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', 'Close popup'); b.href = '#close';
        const s = document.createElement('span'); s.setAttribute('aria-hidden', 'true'); s.textContent = '\u00d7'; b.appendChild(s);
        DomEvent.on(b, 'click', e => { DomEvent.preventDefault(e); this.close(); });
      }
    },
    _updateContent() {
      if (!this._content || !this._contentNode) return;
      const node = this._contentNode, c = typeof this._content === 'function' ? this._content(this._source || this) : this._content;
      if (typeof c === 'string') node.innerHTML = c; else { while (node.hasChildNodes()) node.removeChild(node.firstChild); node.appendChild(c); }
      this.fire('contentupdate');
    },
    _updateLayout() {
      const container = this._contentNode, s = container.style; if (!container) return;
      s.width = ''; s.whiteSpace = 'nowrap';
      let width = container.offsetWidth; width = Math.min(width, this.options.maxWidth); width = Math.max(width, this.options.minWidth);
      s.width = (width + 1) + 'px'; s.whiteSpace = ''; s.height = '';
      const h = container.offsetHeight, mh = this.options.maxHeight;
      if (mh && h > mh) { s.height = mh + 'px'; container.classList.add('leaflet-popup-scrolled'); } else container.classList.remove('leaflet-popup-scrolled');
    },
    _anchorPt() { const src = this._source; return toPoint(src && src._getPopupAnchor ? src._getPopupAnchor() : [0, 0]); },
    _updatePosition() { if (!this._mk) return; const a = this._anchorPt(), off = toPoint(this.options.offset); this._mk.setOffset([a.x + off.x, a.y + off.y - 20]); },
    _prepareOpen(latlng) {
      let source = this._source; if (!source || !source._map) return false;
      if (source instanceof L.FeatureGroup) { source = null; const ls = this._source._layers; for (const id in ls) if (ls[id]._map) { source = ls[id]; break; } if (!source) return false; this._source = source; }
      if (!latlng) { if (source.getCenter) latlng = source.getCenter(); else if (source.getLatLng) latlng = source.getLatLng(); else if (source.getBounds) latlng = source.getBounds().getCenter(); else throw new Error('Unable to get source layer LatLng.'); }
      this.setLatLng(latlng);
      if (this._map) this.update();
      return true;
    },
    onAdd(map) {
      if (!this._container) this._initLayout();
      this._mk = new ml.Marker({ element: this._container, anchor: 'bottom', subpixelPositioning: true });
      this._mk.setLngLat(ll2c(this._latlng || map.getCenter())).addTo(map._ml);
      this._container.removeAttribute('aria-label'); this._container.removeAttribute('role'); this._container.removeAttribute('tabindex');
      const pane = this.getPane() || map.getPane('popupPane'); if (pane) pane.appendChild(this._container);
      this.update();
      map.fire('popupopen', { popup: this });
      if (this._source) { this._source.fire('popupopen', { popup: this }, true); if (!(this._source instanceof L.Path)) this._source.on('preclick', DomEvent.stopPropagation); }
      this._escH = e => { if (e.key === 'Escape' && this.options.closeOnEscapeKey) this.close(); };
      document.addEventListener('keydown', this._escH);
    },
    onRemove(map) {
      if (this._mk) { this._mk.remove(); this._mk = null; }
      if (this._escH) document.removeEventListener('keydown', this._escH);
      if (map._popup === this) map._popup = null;
      map.fire('popupclose', { popup: this });
      if (this._source) { this._source.fire('popupclose', { popup: this }, true); if (!(this._source instanceof L.Path)) this._source.off('preclick', DomEvent.stopPropagation); }
    },
    getEvents() { const close = this.options.closeOnClick !== undefined ? this.options.closeOnClick : this._map && this._map.options.closePopupOnClick; return close ? { preclick: this.close } : {}; },
    _adjustPan() {
      if (!this.options.autoPan || !this._map || !this._container) return;
      const map = this._map, cr = this._container.getBoundingClientRect(), mr = map.getContainer().getBoundingClientRect();
      const tl = toPoint(this.options.autoPanPaddingTopLeft || this.options.autoPanPadding), br = toPoint(this.options.autoPanPaddingBottomRight || this.options.autoPanPadding);
      let dx = 0, dy = 0;
      if (cr.right + br.x > mr.right) dx = cr.right + br.x - mr.right; if (cr.left - tl.x - dx < mr.left) dx = cr.left - tl.x - mr.left;
      if (cr.bottom + br.y > mr.bottom) dy = cr.bottom + br.y - mr.bottom; if (cr.top - tl.y - dy < mr.top) dy = cr.top - tl.y - mr.top;
      if (dx || dy) { map.fire('autopanstart'); map.panBy([dx, dy]); }
    }
  });
  L.popup = (o, s) => new L.Popup(o, s);
  L.Tooltip = L.DivOverlay.extend({}); L.tooltip = o => new L.Tooltip(o);
  L.Layer.include({
    bindPopup(content, options) {
      this.unbindPopup();
      if (content instanceof L.Popup) { setOptions(content, options); this._popup = content; content._source = this; }
      else this._popup = new L.Popup(options, this).setContent(content);
      if (!this._popupHandlersAdded) { this.on({ click: this._openPopup, keypress: this._onKeyPress, remove: this.closePopup, move: this._movePopup }); this._popupHandlersAdded = true; }
      return this;
    },
    unbindPopup() { if (this._popup) { this.off({ click: this._openPopup, keypress: this._onKeyPress, remove: this.closePopup, move: this._movePopup }); this._popupHandlersAdded = false; this._popup = null; } return this; },
    openPopup(latlng) { if (this._popup) { if (!(this instanceof L.FeatureGroup)) this._popup._source = this; if (this._popup._prepareOpen(latlng || this._latlng)) this._popup.openOn(this._map); } return this; },
    closePopup() { if (this._popup) this._popup.close(); return this; },
    togglePopup() { if (this._popup) this._popup.toggle(this); return this; },
    isPopupOpen() { return this._popup ? this._popup.isOpen() : false; },
    setPopupContent(c) { if (this._popup) this._popup.setContent(c); return this; },
    getPopup() { return this._popup; },
    _openPopup(e) {
      if (!this._popup || !this._map) return;
      DomEvent.stop(e);
      const target = e.layer || e.target;
      if (this._popup._source === target && !(target instanceof L.Path)) { if (this._map.hasLayer(this._popup)) this.closePopup(); else this.openPopup(e.latlng); return; }
      this._popup._source = target; this.openPopup(e.latlng);
    },
    _movePopup(e) { if (this._popup) this._popup.setLatLng(e.latlng); },
    _onKeyPress(e) { if (e.originalEvent && e.originalEvent.keyCode === 13) this._openPopup(e); }
  });

  // ---------- layer looks (stage 2): the app's CSS for tiles, panes and SVG paths, measured and turned into map paint ----------
  // Leaflet drew tiles as <img> and lines as SVG paths, so the app styles them with CSS (night colours, High-Visibility,
  // the Truck style, hidden saved routes, dimmed panes...). Here a hidden copy of the element is put in a copy of its pane
  // for a moment and its computed style is read: colours, widths, dashes, opacity, display, and CSS filters. Filter
  // functions become raster paint or colour changes; SVG filters (url(#...)) are run on the tile pixels.
  const cssLook = (() => {
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const num = (a, def) => { a = String(a || '').trim(); if (!a) return def; const n = parseFloat(a); if (!isFinite(n)) return def; return /%$/.test(a) ? n / 100 : n; };
    const ang = a => { a = String(a || '0').trim(); const n = parseFloat(a) || 0; return /rad$/.test(a) ? n * 180 / Math.PI : /grad$/.test(a) ? n * 0.9 : /turn$/.test(a) ? n * 360 : n; };
    const parseFilter = str => { const out = []; if (!str || str === 'none') return out; const re = /([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/g; let m; while ((m = re.exec(str))) out.push({ f: m[1], a: m[2].trim() }); return out; };
    // colour matrices for the CSS filter functions (Filter Effects spec), 3x3 + offset, on 0..1 sRGB
    function fnMatrix(f, a) {
      const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], o = [0, 0, 0];
      switch (f) {
        case 'brightness': { const b = num(a, 1); return { m: [b, 0, 0, 0, b, 0, 0, 0, b], o }; }
        case 'contrast': { const c = num(a, 1), k = 0.5 - 0.5 * c; return { m: [c, 0, 0, 0, c, 0, 0, 0, c], o: [k, k, k] }; }
        case 'invert': { const v = clamp(num(a, 1), 0, 1), d = 1 - 2 * v; return { m: [d, 0, 0, 0, d, 0, 0, 0, d], o: [v, v, v] }; }
        case 'grayscale': { const v = 1 - clamp(num(a, 1), 0, 1); return { m: [0.2126 + 0.7874 * v, 0.7152 - 0.7152 * v, 0.0722 - 0.0722 * v, 0.2126 - 0.2126 * v, 0.7152 + 0.2848 * v, 0.0722 - 0.0722 * v, 0.2126 - 0.2126 * v, 0.7152 - 0.7152 * v, 0.0722 + 0.9278 * v], o }; }
        case 'sepia': { const v = 1 - clamp(num(a, 1), 0, 1); return { m: [0.393 + 0.607 * v, 0.769 - 0.769 * v, 0.189 - 0.189 * v, 0.349 - 0.349 * v, 0.686 + 0.314 * v, 0.168 - 0.168 * v, 0.272 - 0.272 * v, 0.534 - 0.534 * v, 0.131 + 0.869 * v], o }; }
        case 'saturate': { const v = num(a, 1); return { m: [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v], o }; }
        case 'hue-rotate': { const r = ang(a) * D2R, c = Math.cos(r), n = Math.sin(r);
          return { m: [0.213 + c * 0.787 - n * 0.213, 0.715 - c * 0.715 - n * 0.715, 0.072 - c * 0.072 + n * 0.928, 0.213 - c * 0.213 + n * 0.143, 0.715 + c * 0.285 + n * 0.140, 0.072 - c * 0.072 - n * 0.283, 0.213 - c * 0.213 - n * 0.787, 0.715 - c * 0.715 + n * 0.715, 0.072 + c * 0.928 + n * 0.072], o }; }
        default: return { m: I, o };
      }
    }
    const colorFns = new Set(['brightness', 'contrast', 'invert', 'grayscale', 'sepia', 'saturate', 'hue-rotate']);
    function applyFns(rgba, fns) {   // one colour through a list of filter functions
      let [r, g, b, al] = rgba;
      for (const { f, a } of fns) {
        if (f === 'opacity') { al *= clamp(num(a, 1), 0, 1); continue; }
        if (!colorFns.has(f)) continue;
        const { m, o } = fnMatrix(f, a);
        const R = m[0] * r + m[1] * g + m[2] * b + o[0], G = m[3] * r + m[4] * g + m[5] * b + o[1], B = m[6] * r + m[7] * g + m[8] * b + o[2];
        r = clamp(R, 0, 1); g = clamp(G, 0, 1); b = clamp(B, 0, 1);
      }
      return [r, g, b, al];
    }
    const cv1 = document.createElement('canvas').getContext('2d');
    function parseColor(c) {
      c = String(c || '').trim(); if (!c || c === 'none' || c === 'transparent') return null;
      let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(c);
      if (!m) { cv1.fillStyle = '#000'; cv1.fillStyle = c; const v = cv1.fillStyle; if (v[0] === '#') return [parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255, 1]; m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v); if (!m) return null; }
      return [+m[1] / 255, +m[2] / 255, +m[3] / 255, m[4] == null ? 1 : num(m[4], 1)];
    }
    const hex2 = v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
    const toCss = c => '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
    // ----- the hidden copy -----
    function probe(map, paneName, build) {
      const real = map.getPane(paneName) || map.getPane('overlayPane'), root = document.createElement('div');
      root.style.cssText = 'display:none !important;'; root.setAttribute('aria-hidden', 'true');
      const pane = document.createElement('div'); pane.className = real.className; root.appendChild(pane);
      const el = build(pane); map._mapPane.appendChild(root);
      try { return el(); } finally { root.remove(); }
    }
    const chainOf = els => { const fns = [], urls = []; let op = 1, hidden = false;
      for (const e of els) { const cs = getComputedStyle(e); op *= num(cs.opacity, 1); if (cs.display === 'none' || cs.visibility === 'hidden') hidden = true; for (const x of parseFilter(cs.filter)) fns.push(x); }
      return { fns, op, hidden }; };
    // ----- SVG filters and filter functions on tile pixels (feColorMatrix, feComposite, feFlood, feMorphology, feMerge,
    // feOffset), worked out in ml-pix-worker.js off the main thread; here the filter is read from the page into a plain list -----
    const progs = new Map();
    const mat20 = (m, o) => [m[0], m[1], m[2], 0, o[0], m[3], m[4], m[5], 0, o[1], m[6], m[7], m[8], 0, o[2], 0, 0, 0, 1, 0];
    function svgProgram(id) {
      const el = document.getElementById(id); if (!el || el.tagName.toLowerCase() !== 'filter') return null;
      const sig = id + ':' + el.innerHTML.length + ':' + el.innerHTML.slice(0, 200); const hit = progs.get(id); if (hit && hit.sig === sig) return hit;
      const steps = [...el.children].map(c => {
        const t = c.tagName.replace(/^.*:/, ''), at = n => c.getAttribute(n), s = { t, in: at('in'), result: at('result') };
        if (t === 'feColorMatrix') { const type = at('type') || 'matrix', vs = (at('values') || '').trim().split(/[\s,]+/).map(Number);
          if (type === 'matrix' && vs.length === 20) s.m = vs;
          else if (type === 'saturate') { const f = fnMatrix('saturate', vs.length && isFinite(vs[0]) ? vs[0] : 1); s.m = mat20(f.m, f.o); }
          else if (type === 'hueRotate') { const f = fnMatrix('hue-rotate', (vs[0] || 0) + 'deg'); s.m = mat20(f.m, f.o); }
          else if (type === 'luminanceToAlpha') s.m = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.2125, 0.7154, 0.0721, 0, 0];
          else s.m = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]; }
        else if (t === 'feFlood') { const col = parseColor(at('flood-color') || '#000') || [0, 0, 0, 1]; col[3] *= at('flood-opacity') == null ? 1 : num(at('flood-opacity'), 1); s.color = col; }
        else if (t === 'feComposite') { s.in2 = at('in2'); s.op = at('operator') || 'over'; s.k = ['k1', 'k2', 'k3', 'k4'].map(x => num(at(x), 0)); }
        else if (t === 'feMorphology') { const rr = (at('radius') || '0').trim().split(/[\s,]+/).map(Number); s.rx = Math.round(rr[0] || 0); s.ry = Math.round(rr.length > 1 ? rr[1] : rr[0] || 0); s.dil = at('operator') === 'dilate'; }
        else if (t === 'feMerge') s.kids = [...c.children].map(k => k.getAttribute('in'));
        else if (t === 'feOffset') { s.dx = Math.round(num(at('dx'), 0)); s.dy = Math.round(num(at('dy'), 0)); }
        return s;
      });
      const prog = { sig, steps }; progs.set(id, prog); return prog;
    }
    const pool = { ws: [], next: 0, seq: 0, wait: new Map(), broken: false };
    function worker() {
      if (pool.broken) return null;
      if (!pool.ws.length) {
        try { for (let i = 0; i < 2; i++) { const w = new Worker('ml-pix-worker.js'); w.onmessage = e => { const j = pool.wait.get(e.data.id); if (!j) return; pool.wait.delete(e.data.id); e.data.err ? j.no(new Error(e.data.err)) : j.ok(e.data); };
          w.onerror = () => { pool.broken = true; for (const j of pool.wait.values()) j.no(new Error('pixel worker failed')); pool.wait.clear(); }; pool.ws.push(w); } }
        catch (e) { pool.broken = true; return null; }
      }
      pool.next = (pool.next + 1) % pool.ws.length; return pool.ws[pool.next];
    }
    async function pixels(img, pix) {
      const w = img.width, h = img.height, c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const id = g.getImageData(0, 0, w, h), wk = worker();
      if (wk) {
        const desc = { steps: pix.steps.map(st => st.svg ? { svg: (svgProgram(st.svg) || { steps: [] }).steps } : { m: st.m }) };
        try { const r = await new Promise((ok, no) => { const jid = ++pool.seq; pool.wait.set(jid, { ok, no }); wk.postMessage({ id: jid, desc, buf: id.data.buffer, w, h }, [id.data.buffer]); });
          g.putImageData(new ImageData(new Uint8ClampedArray(r.buf), w, h), 0, 0); } catch (e) { g.clearRect(0, 0, w, h); g.drawImage(img, 0, 0); }
      }
      if (img.close) img.close();
      const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/png' }) : await new Promise(r => c.toBlob(r, 'image/png'));
      return blob.arrayBuffer();
    }
    // filter functions -> MapLibre raster paint (brightness range, contrast, saturation, hue turn) and an opacity factor
    function paintOf(fns) {
      let a = 0, sl = 1, sat = 1, hue = 0, con = 1, op = 1;
      for (const { f, a: v } of fns) {
        if (f === 'invert') { const x = clamp(num(v, 1), 0, 1); a = x + (1 - 2 * x) * a; sl = (1 - 2 * x) * sl; }
        else if (f === 'brightness') { const b = num(v, 1); a *= b; sl *= b; }
        else if (f === 'contrast') con *= Math.max(0, num(v, 1));
        else if (f === 'saturate') sat *= Math.max(0, num(v, 1));
        else if (f === 'grayscale') sat *= 1 - clamp(num(v, 1), 0, 1);
        else if (f === 'sepia') sat *= 1 - 0.8 * clamp(num(v, 1), 0, 1);
        else if (f === 'hue-rotate') hue += ang(v);
        else if (f === 'opacity') op *= clamp(num(v, 1), 0, 1);
      }
      const r3 = x => Math.round(x * 1000) / 1000;
      return { paint: { 'raster-brightness-min': r3(clamp(a, 0, 1)), 'raster-brightness-max': r3(clamp(a + sl, 0, 1)), 'raster-saturation': r3(sat <= 1 ? sat - 1 : clamp(1.001 - 1 / sat, 0, 0.999)),
        'raster-contrast': r3(con >= 1 ? clamp(1 - 1 / con, 0, 0.999) : clamp(con - 1, -1, 0)), 'raster-hue-rotate': r3(((hue % 360) + 360) % 360) }, op };
    }
    function raster(map, layer) {
      const o = layer.options, ch = probe(map, o.pane || 'tilePane', pane => {
        const box = document.createElement('div'); box.className = ('leaflet-layer ' + (o.className || '')).trim(); pane.appendChild(box);
        const lev = document.createElement('div'); lev.className = 'leaflet-tile-container leaflet-zoom-animated'; box.appendChild(lev);
        const img = document.createElement('img'); img.className = 'leaflet-tile leaflet-tile-loaded'; lev.appendChild(img);
        return () => chainOf([img, lev, box, pane]);
      });
      let lastUrl = -1; ch.fns.forEach((x, i) => { if (x.f === 'url') lastUrl = i; });
      const gpu = ch.fns.slice(lastUrl + 1), cpu = lastUrl >= 0 ? ch.fns.slice(0, lastUrl + 1) : [];
      const steps = cpu.map(x => { if (x.f === 'url') return { svg: (/#([\w-]+)/.exec(x.a) || [])[1] || null, f: 'url', a: x.a };
        if (x.f === 'opacity') { const v = clamp(num(x.a, 1), 0, 1); return { f: x.f, a: x.a, m: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, v, 0] }; }
        if (colorFns.has(x.f)) { const q = fnMatrix(x.f, x.a); return { f: x.f, a: x.a, m: mat20(q.m, q.o) }; } return null; }).filter(x => x && (x.f !== 'url' || x.svg));
      const pix = steps.some(x => x.svg) ? { key: steps.map(x => x.svg ? 'url#' + x.svg + ':' + ((svgProgram(x.svg) || {}).sig || '').length : x.f + '(' + x.a + ')').join(' '), steps } : null;
      const pt = paintOf(gpu);
      return { paint: pt.paint, op: (ch.hidden ? 0 : ch.op) * pt.op, pix };
    }
    // ----- paths -----
    function pathKey(map, path, p) {
      const o = path.options, canvas = !!(o.renderer instanceof L.Canvas || (map.options.preferCanvas && !(o.renderer instanceof L.SVG)));
      return [path._paneName(), canvas ? 'C' : 'S', canvas ? '' : path._cls(), p._i, p._s, p.c, p.w, p.o, o.dashArray || '', p._f, p.fc, p.fo, p.cap, p.jn, o.fillRule || ''].join('|');
    }
    function measurePath(map, key) {
      const [pane, kind, cls, inter, stroke, color, weight, opacity, dash, fill, fc, fo, cap, jn, rule] = key.split('|');
      const r = probe(map, pane, pn => {
        if (kind === 'C') return () => chainOf([pn]);
        const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), g = document.createElementNS(NS, 'g'), el = document.createElementNS(NS, 'path');
        svg.setAttribute('class', 'leaflet-zoom-animated'); pn.appendChild(svg); svg.appendChild(g); g.appendChild(el);
        const c = ((inter === '1' ? 'leaflet-interactive ' : '') + cls).trim(); if (c) el.setAttribute('class', c);
        if (stroke === '1') { el.setAttribute('stroke', color); el.setAttribute('stroke-opacity', opacity); el.setAttribute('stroke-width', weight); el.setAttribute('stroke-linecap', cap === 'butt' ? 'butt' : 'round'); el.setAttribute('stroke-linejoin', jn); if (dash) el.setAttribute('stroke-dasharray', dash); }
        else el.setAttribute('stroke', 'none');
        if (fill === '1') { el.setAttribute('fill', fc); el.setAttribute('fill-opacity', fo); el.setAttribute('fill-rule', rule || 'evenodd'); } else el.setAttribute('fill', 'none');
        el.setAttribute('d', 'M0 0L10 10');
        return () => { const cs = getComputedStyle(el), up = chainOf([el, g, svg, pn]);
          return { stroke: cs.stroke, sw: cs.strokeWidth, so: cs.strokeOpacity, sd: cs.strokeDasharray, lc: cs.strokeLinecap, lj: cs.strokeLinejoin, fill: cs.fill, fop: cs.fillOpacity, up }; };
      });
      const out = {};
      if (kind === 'C') { const ch = r; if (ch.hidden) { out._s = 0; out._f = 0; } out.o = +opacity * ch.op; out.fo = +fo * ch.op;
        const sc = parseColor(color), sf = parseColor(fc); if (sc && ch.fns.length) out.c = toCss(applyFns(sc, ch.fns)); if (sf && ch.fns.length) out.fc = toCss(applyFns(sf, ch.fns)); }
      else {
        const ch = r.up, sc = parseColor(r.stroke), sf = parseColor(r.fill), w = parseFloat(r.sw);
        if (ch.hidden) { out._s = 0; out._f = 0; }
        else {
          if (stroke === '1' || sc) { if (!sc) out._s = 0; else { const c2 = applyFns(sc, ch.fns); out._s = 1; out.c = toCss(c2); out.o = clamp(num(r.so, 1) * c2[3] * ch.op, 0, 1); if (isFinite(w)) out.w = w; } }
          if (fill === '1' || sf) { if (!sf) out._f = 0; else { const f2 = applyFns(sf, ch.fns); out._f = 1; out.fc = toCss(f2); out.fo = clamp(num(r.fop, 1) * f2[3] * ch.op, 0, 1); } }
          if (r.sd && r.sd !== 'none') out.d = dashOf(r.sd, out.w != null ? out.w : +weight); else if (dash) out.d = [1, 0];
          if (r.lc) out.cap = r.lc === 'round' ? 'round' : 'butt'; if (r.lj && /^(round|miter|bevel)$/.test(r.lj)) out.jn = r.lj;
        }
      }
      out.sig = JSON.stringify(out); out._key = key;
      return out;
    }
    function pathByKey(map, key) { let v = map._lookCache.get(key); if (!v) { if (map._lookCache.size > 4000) map._lookCache.clear(); try { v = measurePath(map, key); } catch (e) { v = { sig: 'x', _key: key }; } map._lookCache.set(key, v); } return v; }
    function path(map, pathLayer, p) {
      const k = pathByKey(map, pathKey(map, pathLayer, p)), o = {};
      for (const x in k) if (x !== 'sig') o[x] = k[x];
      return o;
    }
    return { raster, path, pathByKey, pixels, parseFilter, applyFns, paintOf, svgProgram };
  })();
  L.MapLibreLook = cssLook;   // for tests

  // ---------- tile layers ----------
  const TILE_REG = new Map();   // stamp -> tile layer, for the mlt:// protocol
  L.GridLayer = L.Layer.extend({
    options: { tileSize: 256, opacity: 1, updateWhenIdle: false, updateWhenZooming: true, updateInterval: 200, zIndex: 1, bounds: null, minZoom: 0, maxZoom: undefined, maxNativeZoom: undefined, minNativeZoom: undefined, noWrap: false, pane: 'tilePane', className: '', keepBuffer: 2 },
    initialize(o) { setOptions(this, o); },
    onAdd(map) { this._tileZoom = Math.round(map.getZoom()); map._whenStyle(() => { if (this._map === map) this._mlAdd(map); }); },
    onRemove(map) { this._mlRemove(map); },
    getEvents() { return { zoomend: this._noteZoom }; },
    _noteZoom() { if (this._map) this._tileZoom = Math.round(this._map.getZoom()); },
    bringToFront() { if (this._map && this._mlid) this._map._moveEnt(this._mlid, ++this._map._seq + 1e6); this._front = true; return this; },
    bringToBack() { this._back = true; if (this._map && this._mlid) this._map._moveEnt(this._mlid, -(++this._map._seq) - 1e6); return this; },
    getContainer() { return null; },
    setOpacity(o) { this.options.opacity = o; if (this._map && this._mlid && this._map._ml.getLayer(this._mlid)) this._map._ml.setPaintProperty(this._mlid, 'raster-opacity', this._map._rasterLook(this)['raster-opacity']); return this; },
    setZIndex(z) { this.options.zIndex = z; if (this._map && this._mlid) this._map._moveEnt(this._mlid, z); return this; },
    isLoading() { return false; },
    redraw() { if (this._map && this._mlid) { const map = this._map; this._mlRemove(map); this._ver = (this._ver || 0) + 1; map._whenStyle(() => { if (this._map === map) this._mlAdd(map); }); } return this; },
    getTileSize() { const s = this.options.tileSize; return s instanceof Point ? s : new Point(s, s); },
    createTile() { return document.createElement('div'); },
    _tileOnLoad(done, tile) { if (done) done(null, tile); },
    _tileOnError(done, tile, e) { if (done) done(e, tile); },
    _resetGrid() { },
    _custom() { return true; },
    _mlTiles() { return ['mlt://' + stamp(this) + '/{z}/{x}/{y}' + (this._ver ? '?v=' + this._ver : '')]; },
    _mlAdd(map) {
      if (this._mlid) return;
      const id = 'mlr-' + stamp(this), o = this.options, look = map._rasterLook(this);   // first: it may send the tiles through the pixel step
      TILE_REG.set(String(stamp(this)), this);
      // Map Magnifier (configure-map.js) asks for 512 px tiles: MapLibre then draws tiles from one zoom out at double size
      const ts = this instanceof L.TileLayer && this.getTileSize().x >= 512 ? 512 : 256, dz = ts === 512 ? 1 : 0; this._mlTs = ts;
      const srcSpec = { type: 'raster', tiles: this._mlTiles(), tileSize: ts, minzoom: Math.max(0, (o.minNativeZoom != null ? o.minNativeZoom : 0) - dz), maxzoom: Math.min(24, (o.maxNativeZoom != null ? o.maxNativeZoom : (o.maxZoom != null ? o.maxZoom : 18)) - dz) };
      if (o.tms) srcSpec.scheme = 'tms';
      if (o.bounds) { const b = toLatLngBounds(o.bounds); srcSpec.bounds = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; }
      map._ml.addSource(id, srcSpec);
      const lay = { id, type: 'raster', source: id, paint: extend({ 'raster-fade-duration': 150 }, look) };
      const minz = (o.minZoom || 0) - ML_DPR_Z; if (minz > 0) lay.minzoom = minz;
      if (o.maxZoom != null) lay.maxzoom = Math.min(24, o.maxZoom);
      map._tilesById[id] = this; this._mlid = id;
      const seq = this._back ? -(++map._seq) - 1e6 : this._front ? ++map._seq + 1e6 : (o.zIndex != null && o.zIndex !== 1 ? o.zIndex : ++map._seq);
      map._addMlLayer(lay, o.pane || 'tilePane', 0, seq);
      map._updateZoomLevels();
    },
    _mlRemove(map) {
      const id = this._mlid; if (!id) return; this._mlid = null;
      map._whenStyle(() => { map._removeMlLayer(id); if (map._ml.getSource(id)) map._ml.removeSource(id); delete map._tilesById[id]; map._updateZoomLevels(); });
    }
  });
  L.TileLayer = L.GridLayer.extend({
    options: { minZoom: 0, maxZoom: 18, subdomains: 'abc', errorTileUrl: '', zoomOffset: 0, tms: false, zoomReverse: false, detectRetina: false, crossOrigin: false, referrerPolicy: false },
    initialize(url, o) { this._url = url; o = setOptions(this, o); if (typeof o.subdomains === 'string') o.subdomains = o.subdomains.split(''); },
    setUrl(url, noRedraw) { if (this._url === url && noRedraw === undefined) noRedraw = true; this._url = url; if (!noRedraw) this.redraw(); return this; },
    getTileUrl(coords) {
      const data = extend({}, this.options, { r: L.Browser.retina ? '@2x' : '', s: this._getSubdomain(coords), x: coords.x, y: coords.y, z: this._getZoomForUrl(coords.z) });
      if (this.options.tms) data.y = Math.pow(2, coords.z) - coords.y - 1; data['-y'] = data.y;
      return template(this._url, data);
    },
    _getZoomForUrl(z) { if (z === undefined) z = this._tileZoom || 0; const o = this.options; if (o.zoomReverse) z = o.maxZoom - z; return z + (o.zoomOffset || 0); },
    _getSubdomain(c) { const s = this.options.subdomains; return s && s.length ? s[Math.abs(c.x + c.y) % s.length] : ''; },
    createTile(coords, done) {
      const img = document.createElement('img');
      DomEvent.on(img, 'load', Util.bind(this._tileOnLoad, this, done, img)); DomEvent.on(img, 'error', Util.bind(this._tileOnError, this, done, img));
      img.alt = ''; img.src = this.getTileUrl(coords); return img;
    },
    // a plain URL template goes straight to MapLibre; anything custom goes through the mlt:// protocol
    _custom() { const P = L.TileLayer.prototype, o = this.options; return !!this._mlPix || this.createTile !== P.createTile || this.getTileUrl !== P.getTileUrl || this._getZoomForUrl !== P._getZoomForUrl || !!o.zoomOffset || !!o.zoomReverse; },
    _mlTiles() {
      if (this._custom() || !this._url) return L.GridLayer.prototype._mlTiles.call(this);
      const o = this.options, subs = /\{s\}/.test(this._url) && o.subdomains && o.subdomains.length ? o.subdomains : [''];
      const base = this._url.replace(/\{([\w-]+)\}/g, (m, k) => (k === 'x' || k === 'y' || k === 'z' || k === 's' ? m : k === '-y' ? '{y}' : k === 'r' ? (L.Browser.retina ? '@2x' : '') : (k in o ? String(o[k]) : '')));
      if (/\{-y\}/.test(this._url)) o.tms = true;
      return subs.map(s => base.replace('{s}', s));
    }
  });
  L.tileLayer = (url, o) => new L.TileLayer(url, o);
  L.gridLayer = o => new L.GridLayer(o);
  L.TileLayer.WMS = L.TileLayer.extend({});
  // MapLibre asks for custom tiles here; the layer's own createTile / getTileUrl gives an image or a canvas
  function captureTile(layer, coords) {
    return new Promise((resolve, reject) => {
      const orig = document.createElement; let settled = false;
      const ok = v => { if (!settled) { settled = true; resolve(v); } }, bad = e => { if (!settled) { settled = true; reject(e || new Error('tile failed')); } };
      document.createElement = function (tag, opt) {
        const el = orig.call(document, tag, opt);
        if (String(tag).toLowerCase() === 'img') { let src = ''; Object.defineProperty(el, 'src', { configurable: true, get: () => src, set: v => { src = String(v); if (src) ok({ url: src }); } }); }
        return el;
      };
      let tile;
      const done = (err, t) => { if (t && t.tagName === 'CANVAS') ok({ canvas: t }); else if (err) bad(err); };
      try { tile = layer.createTile(coords, done); } catch (e) { bad(e); } finally { document.createElement = orig; }
      if (tile && tile.tagName === 'CANVAS' && layer.createTile.length < 2) ok({ canvas: tile });
      if (tile && tile.tagName !== 'IMG' && tile.tagName !== 'CANVAS' && layer.createTile.length < 2) ok({ empty: true });
    });
  }
  const EMPTY_PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0)).buffer;
  ml.addProtocol('mlt', async (params, abort) => {
    const m = /^mlt:\/\/(\d+)\/(\d+)\/(\d+)\/(\d+)/.exec(params.url); if (!m) throw new Error('bad tile address');
    const layer = TILE_REG.get(m[1]); if (!layer) throw new Error('tile layer gone');
    const coords = new Point(+m[3], +m[4]); coords.z = +m[2] + (layer._mlTs === 512 ? 1 : 0);   // magnified: Leaflet's 512 px grid gave the zoom in view
    // Leaflet's getTileUrl reads the zoom from the layer (_getZoomForUrl() with no argument gives _tileZoom), and so does the
    // Map Magnifier patch in configure-map.js. Leaflet only makes tiles at _tileZoom, but MapLibre also asks for tiles of
    // other zooms (in-between zooms while a pinch or zoom-out runs, parent tiles): without this the Street map got tiles
    // of the old zoom put in the new zoom's places, so the base map slid away from the pins and lines when zoomed out.
    const keepZ = layer._tileZoom; layer._tileZoom = coords.z;
    let got, pending;
    try {
      if (layer instanceof L.TileLayer && layer.createTile === L.TileLayer.prototype.createTile) got = { url: layer.getTileUrl(coords) };
      else pending = captureTile(layer, coords);   // createTile runs now, inside the promise
    } finally { layer._tileZoom = keepZ; }
    if (pending) got = await pending;
    if (got.empty) return { data: EMPTY_PNG.slice(0) };
    const pix = layer._mlPix;
    if (got.canvas) { if (pix) return { data: await cssLook.pixels(got.canvas, pix) }; const b = await new Promise(r => got.canvas.toBlob(r, 'image/png')); if (!b) return { data: EMPTY_PNG.slice(0) }; return { data: await b.arrayBuffer() }; }
    const r = await fetch(got.url, { signal: abort && abort.signal, mode: 'cors', credentials: 'omit' });
    if (got.url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(got.url), 0);
    if (!r.ok) throw new Error('tile ' + r.status);
    const buf = await r.arrayBuffer();
    if (pix) { try { return { data: await cssLook.pixels(await createImageBitmap(new Blob([buf])), pix) }; } catch (e) { return { data: buf }; } }
    return { data: buf, cacheControl: r.headers.get('cache-control'), expires: r.headers.get('expires') };
  });
  // the map follows its tile layers' zoom limits, as Leaflet does (unless the app set them)
  L.Map.include({
    _updateZoomLevels() {
      if (this.options.maxZoom != null) return;
      let max = -Infinity; for (const id in this._tilesById) { const l = this._tilesById[id]; if (l.options.maxZoom != null) max = Math.max(max, l.options.maxZoom); }
      if (!isFinite(max)) max = 22;
      if (max - ML_DPR_Z !== this._ml.getMaxZoom()) this._ml.setMaxZoom(max - ML_DPR_Z);
    },
    // the app's CSS on tiles and panes (night darkening, High-Visibility, Truck colours, dimmed panes...) as raster paint;
    // SVG filters (sea-blue water, red street names) are run on each tile's pixels as it comes in
    _rasterLook(layer) {
      const lk = cssLook.raster(this, layer), op = (layer.options.opacity == null ? 1 : +layer.options.opacity) * lk.op;
      const pixKey = lk.pix ? lk.pix.key : '';
      if ((layer._mlPix ? layer._mlPix.key : '') !== pixKey) { layer._mlPix = lk.pix; if (layer._mlid && !layer._pixRedrawing) { layer._pixRedrawing = true; Promise.resolve().then(() => { layer._pixRedrawing = false; layer.redraw(); }); } }
      return extend({ 'raster-opacity': op }, lk.paint);
    },
    _syncRasterLook() {
      for (const id in this._tilesById) { if (!this._ml.getLayer(id)) continue; const look = this._rasterLook(this._tilesById[id]); for (const k in look) if (this._ml.getPaintProperty(id, k) !== look[k]) this._ml.setPaintProperty(id, k, look[k]); }
      if (this._vbase) this._vbase._syncLook();
    },
    // lines and shapes: what the app's CSS does to an SVG path with these settings (cached by settings)
    _pathLook(path, p) { return cssLook.path(this, path, p); },
    _cssChanged() {
      if (this._cssQ) return;
      this._cssQ = raf(() => { this._cssQ = 0; this._whenStyle(() => {
        const old = this._lookCache; this._lookCache = new Map(); this._paneLookCache = new Map();
        this._syncRasterLook();
        for (const k in this._vslots) { const sl = this._vslots[k]; for (const key of sl.keys) { const was = old && old.get(key), now = cssLook.pathByKey(this, key); if (!was || !now || was.sig !== now.sig) { sl.touch(); break; } } }
      }); });
    }
  });
  L.Map.addInitHook(function () {
    this._lookCache = new Map(); this._paneLookCache = new Map();
    // inline style changes count only when they aren't the compass, heading or layout numbers the app updates all the time
    const styleKey = () => [document.body, document.documentElement].map(e => (e.getAttribute('style') || '').replace(/--(mt-[\w-]+|vbot|gp-[\w-]+)\s*:[^;]*;?/g, '')).join('|');
    let lastStyle = styleKey();
    this._bodyObs = new MutationObserver(ms => { if (ms.every(m => m.attributeName === 'style')) { const k = styleKey(); if (k === lastStyle) return; lastStyle = k; } this._cssChanged(); });
    this._bodyObs.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    this._bodyObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    this._headObs = new MutationObserver(() => this._cssChanged());   // the add-on files add their CSS as they load
    this._headObs.observe(document.head, { childList: true, subtree: true, characterData: true });
  });

  // ---------- controls ----------
  L.Control = L.Class.extend({
    options: { position: 'topright' },
    initialize(o) { setOptions(this, o); },
    getPosition() { return this.options.position; },
    setPosition(pos) { const map = this._map; if (map) map.removeControl(this); this.options.position = pos; if (map) map.addControl(this); return this; },
    getContainer() { return this._container; },
    addTo(map) {
      this.remove(); this._map = map;
      const c = this._container = this.onAdd(map), pos = this.getPosition(), corner = map._controlCorners[pos];
      c.classList.add('leaflet-control');
      if (pos.indexOf('bottom') !== -1) corner.insertBefore(c, corner.firstChild); else corner.appendChild(c);
      map.on('unload', this.remove, this);
      return this;
    },
    remove() { if (!this._map) return this; DomUtil.remove(this._container); if (this.onRemove) this.onRemove(this._map); this._map.off('unload', this.remove, this); this._map = null; return this; },
    _refocusOnMap() { }
  });
  L.control = o => new L.Control(o);
  L.Control.Zoom = L.Control.extend({
    options: { position: 'topleft', zoomInText: '<span aria-hidden="true">+</span>', zoomInTitle: 'Zoom in', zoomOutText: '<span aria-hidden="true">&#x2212;</span>', zoomOutTitle: 'Zoom out' },
    onAdd(map) {
      const c = DomUtil.create('div', 'leaflet-control-zoom leaflet-bar'), o = this.options;
      const btn = (html, title, cls, fn) => { const a = DomUtil.create('a', cls, c); a.innerHTML = html; a.href = '#'; a.title = title; a.setAttribute('role', 'button'); a.setAttribute('aria-label', title); DomEvent.disableClickPropagation(a); DomEvent.on(a, 'click', e => { DomEvent.stop(e); fn(); }); return a; };
      this._in = btn(o.zoomInText, o.zoomInTitle, 'leaflet-control-zoom-in', () => map.zoomIn(1, { animate: true }));
      this._out = btn(o.zoomOutText, o.zoomOutTitle, 'leaflet-control-zoom-out', () => map.zoomOut(1, { animate: true }));
      this._upd = () => { this._in.classList.toggle('leaflet-disabled', map.getZoom() >= map.getMaxZoom()); this._out.classList.toggle('leaflet-disabled', map.getZoom() <= map.getMinZoom()); };
      map.on('zoomend', this._upd); this._upd();
      return c;
    },
    onRemove(map) { map.off('zoomend', this._upd); }
  });
  L.control.zoom = o => new L.Control.Zoom(o);
  L.Control.Scale = L.Control.extend({
    options: { position: 'bottomleft', maxWidth: 100, metric: true, imperial: true, updateWhenIdle: false },
    onAdd(map) {
      const c = DomUtil.create('div', 'leaflet-control-scale'), o = this.options;
      if (o.metric) this._mScale = DomUtil.create('div', 'leaflet-control-scale-line', c);
      if (o.imperial) this._iScale = DomUtil.create('div', 'leaflet-control-scale-line', c);
      this._ev = o.updateWhenIdle ? 'moveend' : 'move';
      this._upd = () => { if (this._q) return; this._q = raf(() => { this._q = 0; this._update(); }); };
      map.on(this._ev, this._upd); map.whenReady(this._update, this);
      return c;
    },
    onRemove(map) { map.off(this._ev, this._upd); },
    _update() {
      const map = this._map; if (!map) return;
      const y = map.getSize().y / 2, maxMeters = map.distance(map.containerPointToLatLng([0, y]), map.containerPointToLatLng([this.options.maxWidth, y]));
      if (this._mScale) { const m = this._round(maxMeters), label = m < 1000 ? m + ' m' : (m / 1000) + ' km'; this._set(this._mScale, label, m / maxMeters); }
      if (this._iScale) { const f = maxMeters * 3.2808399; if (f > 5280) { const mi = this._round(f / 5280); this._set(this._iScale, mi + ' mi', mi / (f / 5280)); } else { const ft = this._round(f); this._set(this._iScale, ft + ' ft', ft / f); } }
    },
    _set(el, text, ratio) { el.style.width = Math.round(this.options.maxWidth * ratio) + 'px'; el.textContent = text; },
    _round(n) { const p = Math.pow(10, (Math.floor(n) + '').length - 1); let d = n / p; d = d >= 10 ? 10 : d >= 5 ? 5 : d >= 3 ? 3 : d >= 2 ? 2 : 1; return p * d; }
  });
  L.control.scale = o => new L.Control.Scale(o);
  L.Control.Attribution = L.Control.extend({
    options: { position: 'bottomright', prefix: 'MapLibre' },
    initialize(o) { setOptions(this, o); this._attributions = {}; },
    onAdd(map) {
      map.attributionControl = this;
      this._container = DomUtil.create('div', 'leaflet-control-attribution'); DomEvent.disableClickPropagation(this._container);
      for (const i in map._layers) { const l = map._layers[i]; if (l.getAttribution) this.addAttribution(l.getAttribution()); }
      this._update();
      map.on('layeradd', this._addAttr, this); map.on('layerremove', this._rmAttr, this);
      return this._container;
    },
    onRemove(map) { map.off('layeradd', this._addAttr, this); map.off('layerremove', this._rmAttr, this); },
    _addAttr(e) { if (e.layer.getAttribution) { this.addAttribution(e.layer.getAttribution()); e.layer.once('remove', () => this.removeAttribution(e.layer.getAttribution())); } },
    _rmAttr() { },
    setPrefix(p) { this.options.prefix = p; this._update(); return this; },
    addAttribution(t) { if (!t) return this; if (!this._attributions[t]) this._attributions[t] = 0; this._attributions[t]++; this._update(); return this; },
    removeAttribution(t) { if (!t) return this; if (this._attributions[t]) { this._attributions[t]--; this._update(); } return this; },
    _update() {
      if (!this._map) return;
      // a credit already inside a longer one (OpenStreetMap inside "Protomaps, OpenStreetMap") shows once
      const txt = h => h.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), live = Object.keys(this._attributions).filter(k => this._attributions[k]);
      const attribs = live.filter(k => !live.some(o => o !== k && txt(o).length > txt(k).length && txt(o).includes(txt(k)))), parts = [];
      if (this.options.prefix) parts.push(this.options.prefix); if (attribs.length) parts.push(attribs.join(', '));
      this._container.innerHTML = parts.join(' <span aria-hidden="true">|</span> ');   // app-authored credit strings, as in Leaflet
    }
  });
  L.control.attribution = o => new L.Control.Attribution(o);
  L.Control.Layers = L.Control.extend({ onAdd() { return DomUtil.create('div', 'leaflet-control-layers'); }, addBaseLayer() { return this; }, addOverlay() { return this; }, removeLayer() { return this; } });
  L.control.layers = (b, o, opt) => new L.Control.Layers(opt);

  // ---------- image overlays (simple: an image source) ----------
  L.ImageOverlay = L.Layer.extend({
    options: { opacity: 1, pane: 'overlayPane', interactive: false },
    initialize(url, bounds, o) { this._url = url; this._bounds = toLatLngBounds(bounds); setOptions(this, o); },
    onAdd(map) { map._whenStyle(() => { if (this._map !== map) return; const id = this._mlid = 'mli-' + stamp(this), b = this._bounds;
      map._ml.addSource(id, { type: 'image', url: this._url, coordinates: [[b.getWest(), b.getNorth()], [b.getEast(), b.getNorth()], [b.getEast(), b.getSouth()], [b.getWest(), b.getSouth()]] });
      map._addMlLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': +this.options.opacity, 'raster-fade-duration': 0 } }, this.options.pane, 0, ++map._seq); }); },
    onRemove(map) { const id = this._mlid; this._mlid = null; if (id) map._whenStyle(() => { map._removeMlLayer(id); if (map._ml.getSource(id)) map._ml.removeSource(id); }); },
    setOpacity(o) { this.options.opacity = o; if (this._map && this._mlid) this._map._ml.setPaintProperty(this._mlid, 'raster-opacity', +o); return this; },
    setUrl(u) { this._url = u; if (this._map && this._mlid) { const s = this._map._ml.getSource(this._mlid); if (s) s.updateImage({ url: u }); } return this; },
    setBounds(b) { this._bounds = toLatLngBounds(b); if (this._map) { const m = this._map; this.onRemove(m); this.onAdd(m); } return this; },
    getBounds() { return this._bounds; }, getElement() { return null; }, bringToFront() { return this; }, bringToBack() { return this; }
  });
  L.imageOverlay = (u, b, o) => new L.ImageOverlay(u, b, o);

  // ---------- a canvas drawn in map space (Explored fog): MapLibre warps it with the map when turned or tilted ----------
  L.MLCanvasLayer = L.Layer.extend({
    options: { pane: 'overlayPane', opacity: 1 },
    initialize(canvas, o) { this._cv = canvas; setOptions(this, o); },
    onAdd(map) { map._whenStyle(() => { if (this._map === map && !this._mlid && this._b) this._mk(map); }); },
    onRemove(map) { const id = this._mlid; this._mlid = null; if (id) map._whenStyle(() => { map._removeMlLayer(id); if (map._ml.getSource(id)) map._ml.removeSource(id); }); },
    _coords(b) { const S = Math.max(-MAX_LAT, b.getSouth()), N = Math.min(MAX_LAT, b.getNorth()), W = b.getWest(), E = b.getEast(); return [[W, N], [E, N], [E, S], [W, S]]; },
    _mk(map) { const id = this._mlid = 'mlcv-' + stamp(this);
      map._ml.addSource(id, { type: 'canvas', canvas: this._cv, coordinates: this._coords(this._b), animate: false });
      map._addMlLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': +this.options.opacity, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, this.options.pane, 0, ++map._seq); },
    // after drawing on the canvas: where it sits on the map, and send the new picture to the map
    setBounds(b) { this._b = toLatLngBounds(b); const map = this._map; if (!map) return this;
      map._whenStyle(() => { if (this._map !== map) return; if (!this._mlid) { this._mk(map); return; } const src = map._ml.getSource(this._mlid); if (src) { src.setCoordinates(this._coords(this._b)); this._push(map, src); } });
      return this; },
    _push(map, src) { if (src.play) { src.play(); map._ml.triggerRepaint(); map._ml.once('render', () => { if (src.pause) src.pause(); }); } },
    getBounds() { return this._b; }
  });
  L.mlCanvasLayer = (c, o) => new L.MLCanvasLayer(c, o);

  // ---------- the Explored fog as one MapLibre custom layer (phone fix, Dec 30) ----------
  // A picture for a box round the view (the cleared paths cut out of the grey) and a plain grey everywhere else, both
  // drawn by one WebGL draw on every frame. The picture, its box and the grey colour are swapped together inside that
  // draw, so the picture and the grey round it can never sit in different places, not even for one frame of a pinch
  // (before, the canvas moved at once while the grey sheet's hole followed a few frames later from MapLibre's worker:
  // dark blocks where both were drawn and bare blocks where neither was, edges straight across the screen).
  // update(canvas, [x0, y0, x1, y1] in MapLibre's 0..1 world units, [r, g, b, a] with a 0..1); off by removing the layer.
  const FOG_K = 16384;   // the plain grey reaches this many boxes past the picture's box on every side
  L.MLFogLayer = L.Layer.extend({
    options: { pane: 'overlayPane' },
    initialize(o) { setOptions(this, o); this._next = null; this._box = null; },
    onAdd(map) { map._whenStyle(() => { if (this._map === map && !this._mlid) this._mk(map); }); },
    onRemove(map) { const id = this._mlid; this._mlid = null; if (id) map._whenStyle(() => map._removeMlLayer(id)); },
    update(canvas, box, color) { this._next = { canvas, box: box.slice(), color: color.slice() }; const m = this._map; if (m && m._ml) m._ml.triggerRepaint(); return this; },
    getBox() { return this._next ? this._next.box : this._box; },
    _mk(map) {
      const self = this, id = this._mlid = 'mlfog-' + stamp(this);
      map._addMlLayer({ id, type: 'custom', renderingMode: '2d',
        onAdd(m, gl) { self._setup(gl); }, onRemove(m, gl) { self._free(gl); }, render(gl, args) { self._render(gl, args); } }, this.options.pane, 0, ++map._seq);
      if (this._box && !this._next) this._next = { canvas: this._cv, box: this._box, color: this._col };   // added again (pane or map style): upload the picture again
    },
    _setup(gl) {
      if (this._prog) return;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const vs = sh(gl.VERTEX_SHADER, 'precision highp float; uniform mat4 u_m; attribute vec3 a_p; varying vec2 v_uv; varying float v_in;' +
        'void main() { v_uv = a_p.xy; v_in = a_p.z; gl_Position = u_m * vec4(a_p.xy, 0.0, 1.0); }');
      const fs = sh(gl.FRAGMENT_SHADER, 'precision highp float; uniform sampler2D u_tex; uniform vec4 u_col; varying vec2 v_uv; varying float v_in;' +
        'void main() { gl_FragColor = v_in > 0.5 ? texture2D(u_tex, v_uv) : u_col; }');
      const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'a_p'); gl.linkProgram(p);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('MapLibre test: Explored fog shader', gl.getProgramInfoLog(p)); gl.deleteProgram(p); return; }
      this._prog = p; this._uM = gl.getUniformLocation(p, 'u_m'); this._uTex = gl.getUniformLocation(p, 'u_tex'); this._uCol = gl.getUniformLocation(p, 'u_col');
      // the box (two triangles, picture) and the ring round it out to FOG_K boxes (eight triangles, plain grey); the ring's inner
      // corners are the box's own corners, so the two meet with no gap and no overlap
      const K = FOG_K, A = [0, 0], B = [1, 0], C = [1, 1], D = [0, 1], oA = [-K, -K], oB = [1 + K, -K], oC = [1 + K, 1 + K], oD = [-K, 1 + K];
      const tri = (inside, ...ps) => ps.flatMap(q => [q[0], q[1], inside]);
      const v = [...tri(1, A, B, C, A, C, D),
        ...tri(0, oA, oB, B, oA, B, A), ...tri(0, oB, oC, C, oB, C, B), ...tri(0, oC, oD, D, oC, D, C), ...tri(0, oD, oA, A, oD, A, D)];
      this._n = v.length / 3; this._buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this._buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
      this._tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this._tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    _free(gl) { if (this._prog) gl.deleteProgram(this._prog); if (this._buf) gl.deleteBuffer(this._buf); if (this._tex) gl.deleteTexture(this._tex); this._prog = this._buf = this._tex = null; },
    _render(gl, args) {
      if (!this._prog) { this._setup(gl); if (!this._prog) return; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this._tex);
      const n = this._next;
      if (n) {   // the new picture, its box and colour, all at once
        this._next = null;
        const pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), fy = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, n.canvas); this._cv = n.canvas; this._box = n.box; this._col = n.color; }
        catch (e) { console.warn('MapLibre test: Explored fog picture', e); }
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, fy);
      }
      if (!this._box) return;
      let [x0, y0, x1, y1] = this._box;
      // the world copy nearest the middle of the view
      const c = this._map && this._map._ml ? this._map._ml.getCenter() : null;
      if (c) { const dx = Math.round((c.lng + 180) / 360 - (x0 + x1) / 2); x0 += dx; x1 += dx; }
      // box units to clip space: the map's matrix times move-and-scale, worked out in full precision here (like MapLibre's per-tile matrices),
      // so the corners sit exactly right at any zoom
      // (MapLibre 5: defaultProjectionData.mainMatrix takes 0..1 world units; modelViewProjectionMatrix takes world pixels)
      const pd = args.defaultProjectionData, ws = pd && pd.mainMatrix ? 1 : this._map._ml.transform.worldSize, M = pd && pd.mainMatrix ? pd.mainMatrix : args.modelViewProjectionMatrix;
      x0 *= ws; x1 *= ws; y0 *= ws; y1 *= ws;
      const sx = x1 - x0, sy = y1 - y0, P = new Float32Array(16);
      for (let r = 0; r < 4; r++) { P[r] = M[r] * sx; P[4 + r] = M[4 + r] * sy; P[8 + r] = M[8 + r]; P[12 + r] = M[r] * x0 + M[4 + r] * y0 + M[12 + r]; }
      const col = this._col, a = col[3];
      gl.useProgram(this._prog);
      gl.uniformMatrix4fv(this._uM, false, P); gl.uniform1i(this._uTex, 0); gl.uniform4f(this._uCol, col[0] * a, col[1] * a, col[2] * a, a);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      gl.drawArrays(gl.TRIANGLES, 0, this._n);
      gl.disableVertexAttribArray(0);
    }
  });
  L.mlFogLayer = o => new L.MLFogLayer(o);

  // ---------- vector base map from a local PMTiles file (Protomaps basemap layers) ----------
  let pmProto = null;
  const pmProtocol = () => { if (!pmProto && window.pmtiles) { pmProto = new window.pmtiles.Protocol(); ml.addProtocol('pmtiles', pmProto.tile); } return pmProto; };
  // stage 5 (Jan 1, 2027): several map files read as one map (MJ's six full-detail New England files on Cloudflare R2).
  // One vector source, pmset://<set>/{z}/{x}/{y}: each tile comes from the first file that holds it, files whose box
  // covers the tile's middle asked first. The files are cut from the same build, so a tile two files share is the same.
  const pmSets = {}; let pmSetOn = false;
  function pmSetProtocol() {
    if (pmSetOn) return true; if (!window.pmtiles) return false; pmSetOn = true;
    ml.addProtocol('pmset', async (params, ac) => {
      const m = /^pmset:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/.exec(params.url), set = m && pmSets[m[1]];
      if (!set) return { data: new Uint8Array(0) };
      const z = +m[2], x = +m[3], y = +m[4], n = 2 ** z, lon = (x + 0.5) / n * 360 - 180, lat = 180 / Math.PI * Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / n)));
      await Promise.all(set.files.map(f => f.hp || (f.hp = f.p.getHeader().then(h => { f.h = h; }, () => { f.h = null; }))));
      const inB = (h, pad) => h && lon >= h.minLon - pad && lon <= h.maxLon + pad && lat >= h.minLat - pad && lat <= h.maxLat + pad, pad = 360 / n;
      const order = set.files.filter(f => inB(f.h, 0)).concat(set.files.filter(f => !inB(f.h, 0) && inB(f.h, pad)));
      for (const f of order) {
        if (z > f.h.maxZoom) continue;
        try { const t = await f.p.getZxy(z, x, y, ac && ac.signal); if (t && t.data) return { data: t.data, cacheControl: t.cacheControl, expires: t.expires }; }
        catch (e) { if (ac && ac.signal && ac.signal.aborted) throw e; set.fail(); }
      }
      if (!set.files.some(f => f.h)) set.fail();
      return { data: new Uint8Array(0) };
    });
    return true;
  }
  const FONT = ['Noto Sans Regular'], FONT_B = ['Noto Sans Bold'];   // no glyph server: MapLibre draws these letters on the phone (TinySDF, system sans-serif)
  function protomapsLight(src, dark) {
    const C = dark ? { earth: '#2b2d31', water: '#1d3a4f', park: '#263a2c', wood: '#24362a', urban: '#303236', ind: '#34303a', bld: '#3a3c40', minor: '#4a4d52', major: '#5d6168', hwy: '#8a6d3b', casing: '#1f2023', path: '#6b6f76', rail: '#55585e', bnd: '#6c6a7a', text: '#d6d9de', halo: '#1f2023', wtext: '#8fb6d4' }
      : { earth: '#f2efe9', water: '#a9d3f0', park: '#d5e8c8', wood: '#c9dfb9', urban: '#ebe7e0', ind: '#e8e2ee', bld: '#ddd6cc', minor: '#ffffff', major: '#fff7e0', hwy: '#f8c66a', casing: '#cfc7b8', path: '#a89f90', rail: '#b4b0aa', bnd: '#a29fb3', text: '#3b3f45', halo: '#ffffff', wtext: '#3d6f96' };
    const kind = (...k) => ['in', ['get', 'kind'], ['literal', k]];
    const w = (a, b) => ['interpolate', ['exponential', 1.6], ['zoom'], 5, a, 18, b];
    const L0 = [
      { id: 'bg', type: 'background', paint: { 'background-color': C.earth } },
      { id: 'earth', type: 'fill', source: src, 'source-layer': 'earth', paint: { 'fill-color': C.earth } },
      { id: 'landcover', type: 'fill', source: src, 'source-layer': 'landcover', paint: { 'fill-color': ['match', ['get', 'kind'], ['forest', 'wood'], C.wood, ['grassland', 'scrub', 'farmland'], C.park, C.earth], 'fill-opacity': 0.6 } },
      { id: 'landuse-park', type: 'fill', source: src, 'source-layer': 'landuse', filter: kind('park', 'national_park', 'nature_reserve', 'protected_area', 'golf_course', 'cemetery', 'grass', 'garden', 'playground', 'pitch', 'recreation_ground'), paint: { 'fill-color': C.park } },
      { id: 'landuse-wood', type: 'fill', source: src, 'source-layer': 'landuse', filter: kind('forest', 'wood'), paint: { 'fill-color': C.wood } },
      { id: 'landuse-urban', type: 'fill', source: src, 'source-layer': 'landuse', filter: kind('residential', 'hospital', 'school', 'university', 'college', 'commercial', 'retail'), paint: { 'fill-color': C.urban, 'fill-opacity': 0.7 } },
      { id: 'landuse-ind', type: 'fill', source: src, 'source-layer': 'landuse', filter: kind('industrial', 'railway', 'landfill', 'quarry', 'military'), paint: { 'fill-color': C.ind, 'fill-opacity': 0.7 } },
      { id: 'water', type: 'fill', source: src, 'source-layer': 'water', filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]], paint: { 'fill-color': C.water } },
      { id: 'water-line', type: 'line', source: src, 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': C.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 16, 3] } },
      { id: 'buildings', type: 'fill', source: src, 'source-layer': 'buildings', minzoom: 13, paint: { 'fill-color': C.bld, 'fill-opacity': 0.8 } },
      { id: 'boundaries', type: 'line', source: src, 'source-layer': 'boundaries', paint: { 'line-color': C.bnd, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 12, 1.6], 'line-dasharray': [3, 2] } },
      { id: 'roads-path', type: 'line', source: src, 'source-layer': 'roads', minzoom: 12, filter: kind('path'), paint: { 'line-color': C.path, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 18, 2], 'line-dasharray': [2, 1.5] } },
      { id: 'roads-rail', type: 'line', source: src, 'source-layer': 'roads', minzoom: 9, filter: kind('rail'), paint: { 'line-color': C.rail, 'line-width': 1.2, 'line-dasharray': [4, 2] } },
      { id: 'roads-minor-case', type: 'line', source: src, 'source-layer': 'roads', minzoom: 12, filter: kind('minor_road', 'other'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.casing, 'line-width': w(0.8, 16) } },
      { id: 'roads-major-case', type: 'line', source: src, 'source-layer': 'roads', minzoom: 7, filter: kind('major_road'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.casing, 'line-width': w(1.2, 22) } },
      { id: 'roads-hwy-case', type: 'line', source: src, 'source-layer': 'roads', filter: kind('highway'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.casing, 'line-width': w(1.6, 26) } },
      { id: 'roads-minor', type: 'line', source: src, 'source-layer': 'roads', minzoom: 12, filter: kind('minor_road', 'other'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.minor, 'line-width': w(0.4, 13) } },
      { id: 'roads-major', type: 'line', source: src, 'source-layer': 'roads', minzoom: 7, filter: kind('major_road'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.major, 'line-width': w(0.8, 18) } },
      { id: 'roads-hwy', type: 'line', source: src, 'source-layer': 'roads', filter: kind('highway'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.hwy, 'line-width': w(1, 21) } },
      // lakes and ponds: one name in the middle, from the map file. Rivers and canals (plan item 7, MJ's Jan 1 screenshot): the
      // map file keeps a river or canal in many short pieces, and a name on a line sat at the start of every piece, so one canal
      // showed its name over and over. Their names now come from waterLabels() below: the pieces are joined up and each name
      // is put down about every 420 px along its water, never closer than 300 px to the same name.
      { id: 'label-water', type: 'symbol', source: src, 'source-layer': 'water', minzoom: 9, filter: ['all', ['has', 'name'], ['!', ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]]]], layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12, 'symbol-placement': 'point' }, paint: { 'text-color': C.wtext, 'text-halo-color': C.halo, 'text-halo-width': 1.2 } },
      { id: 'label-waterway', type: 'symbol', source: src + '-wl', minzoom: 9, layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12, 'symbol-placement': 'point', 'text-padding': 4 }, paint: { 'text-color': C.wtext, 'text-halo-color': C.halo, 'text-halo-width': 1.2 } },
      { id: 'label-roads', type: 'symbol', source: src, 'source-layer': 'roads', minzoom: 12, filter: ['has', 'name'], layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 17, 14], 'symbol-placement': 'line', 'text-max-angle': 30 }, paint: { 'text-color': C.text, 'text-halo-color': C.halo, 'text-halo-width': 1.5 } },
      { id: 'label-places', type: 'symbol', source: src, 'source-layer': 'places', filter: ['has', 'name'], layout: { 'text-field': ['get', 'name'], 'text-font': ['match', ['get', 'kind'], ['region', 'country'], ['literal', FONT_B], ['literal', FONT]],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, ['match', ['get', 'kind'], 'country', 15, 'region', 14, 'locality', 11, 11], 14, ['match', ['get', 'kind'], 'country', 15, 'region', 14, 'locality', 16, 12]], 'text-transform': ['match', ['get', 'kind'], ['region', 'country'], 'uppercase', 'none'], 'text-letter-spacing': ['match', ['get', 'kind'], ['region', 'country'], 0.1, 0], 'text-max-width': 8,
        'symbol-sort-key': ['coalesce', ['get', 'min_zoom'], ['get', 'population_rank'], 99] }, paint: { 'text-color': C.text, 'text-halo-color': C.halo, 'text-halo-width': 1.6 } }
    ];
    return L0;
  }
  // Plan item 7: river and canal names, spaced out. Reads the named water lines the map has loaded for this view, joins the
  // pieces that touch, and puts each name down along its water about every WL_STEP px, at least WL_GAP px from the same name.
  // Runs when the map stops moving or new map pieces load (not while it moves), and only while Protomaps (Test) is shown.
  const WL_STEP = 420, WL_GAP = 300, WL_LINES = ['all', ['has', 'name'], ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]]];
  function waterLabels(ml, src) {
    const wl = src + '-wl'; let t = 0, sig = '', dead = false;
    const put = fs => { const k = fs.map(f => f.properties.name + f.geometry.coordinates.map(v => v.toFixed(5)).join()).join('|'); if (k === sig) return; sig = k; const s = ml.getSource(wl); if (s) s.setData({ type: 'FeatureCollection', features: fs }); };
    function run() {
      t = 0; if (dead || !ml.getSource(wl) || !ml.getSource(src)) return;
      if (ml.getZoom() < 9) { put([]); return; }
      let feats; try { feats = ml.querySourceFeatures(src, { sourceLayer: 'water', filter: WL_LINES }); } catch { return; }
      const cv = ml.getCanvas(), W = cv.clientWidth, H = cv.clientHeight, M = 0.25, byName = new Map();
      for (const f of feats) {
        const n = f.properties && f.properties.name; if (!n) continue; const g = f.geometry;
        for (const part of g.type === 'MultiLineString' ? g.coordinates : [g.coordinates]) {
          const pts = part.map(c => ml.project(c)); if (pts.length < 2) continue;
          if (!pts.some(p => p.x > -W * M && p.x < W * (1 + M) && p.y > -H * M && p.y < H * (1 + M))) continue;
          let list = byName.get(n); if (!list) byName.set(n, list = []); list.push(pts);
        }
      }
      const out = [], near = (a, b) => Math.abs(a.x - b.x) < 1.5 && Math.abs(a.y - b.y) < 1.5;
      byName.forEach((parts, n) => {
        // join the pieces whose ends meet (the same piece can come from two map tiles: a copy adds nothing, so it's dropped)
        const chains = [];
        for (let rest = parts.slice(); rest.length;) {
          let c = rest.shift().slice(), grew = true;
          while (grew) { grew = false;
            for (let i = 0; i < rest.length; i++) { const q = rest[i], a = c[0], b = c[c.length - 1], qa = q[0], qb = q[q.length - 1];
              if (near(b, qa)) c = c.concat(q.slice(1)); else if (near(b, qb)) c = c.concat(q.slice(0, -1).reverse());
              else if (near(a, qb)) c = q.slice(0, -1).concat(c); else if (near(a, qa)) c = q.slice(1).reverse().concat(c); else continue;
              rest.splice(i, 1); i--; grew = true; } }
          chains.push(c);
        }
        // the parts of each joined line on screen (kept a little in from the edges, so a name isn't cut off there), then spots
        // along each: the middle of a short part, every WL_STEP px along a long one
        const IN = 36, IX = Math.max(IN, n.length * 3.5 + 8), inside = p => p.x > IX && p.y > IN && p.x < W - IX && p.y < H - IN, runs = [];   // half the name's width from the sides
        for (const c of chains) { let r = []; for (const p of c) { if (inside(p)) r.push(p); else { if (r.length > 1) runs.push(r); r = []; } } if (r.length > 1) runs.push(r); }
        const spots = [];
        for (const c of runs) {
          const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + Math.hypot(c[i].x - c[i - 1].x, c[i].y - c[i - 1].y));
          const L = cum[cum.length - 1]; if (L < 12) continue;
          const at = d => { let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const k = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return { x: c[i - 1].x + (c[i].x - c[i - 1].x) * k, y: c[i - 1].y + (c[i].y - c[i - 1].y) * k }; };
          const ds = L < WL_STEP ? [L / 2] : Array.from({ length: Math.floor(L / WL_STEP) }, (_, k) => WL_STEP / 2 + k * WL_STEP + (L % WL_STEP) / 2);
          ds.forEach(d => spots.push({ p: at(d), L }));
        }
        spots.sort((a, b) => b.L - a.L);
        const kept = [];
        for (const s of spots) { const p = s.p; if (kept.some(q => Math.hypot(q.x - p.x, q.y - p.y) < WL_GAP)) continue; kept.push(p); }
        kept.forEach(p => { const ll = ml.unproject([p.x, p.y]); out.push({ type: 'Feature', properties: { name: n }, geometry: { type: 'Point', coordinates: [ll.lng, ll.lat] } }); });
      });
      put(out);
    }
    // battery: while driving the map moves on every GPS fix, so the names are worked out at most every 2 seconds
    let last = 0; const soon = () => { clearTimeout(t); t = setTimeout(() => { last = Date.now(); run(); }, (window.mapthis316 && window.mapthis316.nav && window.mapthis316.nav.on) ? Math.max(300, 2000 - (Date.now() - last)) : 300); };   // once the map has stopped and its pieces are in, not on every move
    const onData = e => { if (e.sourceId === src && e.tile) soon(); };
    ml.on('moveend', soon); ml.on('sourcedata', onData); soon();
    return () => { dead = true; clearTimeout(t); ml.off('moveend', soon); ml.off('sourcedata', onData); };
  }
  L.MLVectorBase = L.Layer.extend({
    options: { pane: 'tilePane', attribution: null },
    initialize(url, o) { this._url = url; setOptions(this, o); this.available = null; this.ready = this.check(); },
    // each entry is one file's address, or a list of names it may have (a phone can save a download as .bin): the first that answers is used
    _raw() { const u = typeof this._url === 'function' ? this._url() : this._url; return (Array.isArray(u) ? u : [u]).filter(Boolean); },
    _urls() { return this._found || this._raw().map(e => Array.isArray(e) ? e[0] : e); },   // strings, or { source } for a saved copy
    check() {
      if (this._checking) return this._checking;
      this._found = null; this.missing = [];
      const head = u => fetch(u, { method: 'HEAD', cache: 'no-store' }).then(r => r.ok && r.status !== 204, () => false);
      // options.before: wait for it first (Jan 1 fix: the record of map files saved on the phone is read from storage,
      // which takes a moment; checking before it was read sent every state to the network, and with no signal none answered)
      const first = this.options.before ? Promise.resolve().then(() => this.options.before()).catch(() => { }) : Promise.resolve();
      this._checking = first.then(() => {
        const raw = this._raw();
        if (!raw.length) { this.available = false; return false; }
        // an entry with a source is a copy saved on the phone (no need to ask the network)
        return Promise.all(raw.map(async e => { if (e && e.source) return e; for (const u of (Array.isArray(e) ? e : [e])) if (await head(u)) return u; return null; })).then(hits => {
          this._found = hits.filter(Boolean); this.missing = raw.filter((e, i) => !hits[i]).map(e => Array.isArray(e) ? e[0] : e);
          this.available = this._found.length > 0; return this.available; });
      });
      return this._checking;
    },
    // a new address: look again, and if the map shows this layer, draw it from the new files
    recheck() { this._checking = null; this.ready = this.check(); const map = this._map; if (map) { this.onRemove(map); this._map = map; this.onAdd(map); } return this.ready; },
    onAdd(map) {
      this.ready.then(ok => {
        if (this._map !== map) return;
        if (!ok) { this.fire('missing'); return; }
        map._whenStyle(() => { if (this._map === map && !this._ids) this._mlAdd(map); });
      });
    },
    onRemove(map) { const ids = this._ids, src = this._src, set = this._set; this._ids = null; this._set = null; if (this._wlOff) { this._wlOff(); this._wlOff = null; } if (map._vbase === this) map._vbase = null; if (set) delete pmSets[set]; if (ids) map._whenStyle(() => { ids.forEach(id => map._removeMlLayer(id)); if (map._ml.getSource(src)) map._ml.removeSource(src); if (map._ml.getSource(src + '-wl')) map._ml.removeSource(src + '-wl'); }); },
    bringToBack() { this._back = true; return this; }, bringToFront() { return this; }, setOpacity() { return this; }, setZIndex() { return this; }, redraw() { return this; },
    _mlAdd(map) {
      const urls = this._urls(), multi = typeof this._url === 'function' || urls.length > 1;
      if (!(multi ? pmSetProtocol() : pmProtocol())) { this.fire('missing'); return; }
      const src = this._src = 'mlpm-' + stamp(this) + '-' + (this._gen = (this._gen || 0) + 1);
      if (multi) {
        const key = this._set = src; let failed = false;
        const set = pmSets[key] = { files: urls.map(u => ({ p: new window.pmtiles.PMTiles(u && u.source ? u.source : new URL(u, location.href).href) })), fail: () => { if (failed) return; failed = true; this.fire('failed'); } };
        // the files' own zoom range, so MapLibre draws past the deepest zoom from the last tiles (the single-file reader does the same)
        Promise.all(set.files.map(f => f.hp = f.p.getHeader().then(h => { f.h = h; }, () => { f.h = null; }))).then(() => {
          if (this._set !== key || this._map !== map) return;
          const hs = set.files.map(f => f.h).filter(Boolean); if (!hs.length) { set.fail(); return; }
          map._whenStyle(() => { if (this._set !== key) return;
            map._ml.addSource(src, { type: 'vector', tiles: ['pmset://' + key + '/{z}/{x}/{y}'], minzoom: Math.min(...hs.map(h => h.minZoom)), maxzoom: Math.max(...hs.map(h => h.maxZoom)) });
            this._mlLayers(map, src); });
        });
        return;
      }
      map._ml.addSource(src, { type: 'vector', url: 'pmtiles://' + new URL(urls[0], location.href).href });
      this._mlLayers(map, src);
    },
    _mlLayers(map, src) {
      this._dark = document.body.classList.contains('dark');
      if (!map._ml.getSource(src + '-wl')) map._ml.addSource(src + '-wl', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (this._wlOff) this._wlOff(); this._wlOff = waterLabels(map._ml, src);
      const layers = protomapsLight(src, this._dark), seq = -1e7;
      this._ids = layers.map((l, i) => { l.id = src + '-' + l.id; map._addMlLayer(l, this.options.pane, 0, seq, i); return l.id; });
      map._vbase = this;
    },
    _syncLook() { const map = this._map; if (!map || !this._ids) return; const dark = document.body.classList.contains('dark'); if (dark === this._dark) return; this._dark = dark;
      for (const l of protomapsLight(this._src, dark)) { const id = this._src + '-' + l.id; if (!map._ml.getLayer(id)) continue; for (const k in l.paint) map._ml.setPaintProperty(id, k, l.paint[k]); } }
  });
  L.mlProtomaps = (url, o) => new L.MLVectorBase(url, o);
})();
