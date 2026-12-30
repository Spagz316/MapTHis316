// MapTHis316 add-on (Build G, MJ: truck safety): "Weight Limits and Bridges" on the New England Trucking Map.
// Posted weight limits, axle limits and clearances on roads and bridges, as small sign-style pins with the limit on them
// ("10 T", "13'6\""), red when your truck (Vehicle Size) is over the limit. Data: OpenStreetMap tags (maxweight,
// maxweight:hgv, maxweightrating, maxaxleload, maxheight, maxheight:physical) through the map's own Overpass helper,
// which rests busy servers. No keys, nothing from Google. The National Bridge Inventory isn't used: no free, keyless
// source that a web page can read was found, so this is OpenStreetMap only.
// Battery: off until switched on; asks only for the area on screen at zoom 11 and closer, one ask at a time, after the
// map stops moving, never while the app is in the background; each area is asked once per visit. Pins already loaded
// stay on when you zoom out, grouped into count bubbles.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L || typeof app.overpassJSON !== 'function') return;
  const { map } = app;
  const KEY = 'myMapWtBridges', LABEL = 'Weight Limits and Bridges', MIN_Z = 11, MAX_PINS = 3000, MAX_BOXES = 60;
  const U = window.MT_UNITS || { metric: () => false, on: () => { } };
  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const T_LB = 2204.62;
  // the map's own readers for limits (metres for heights, pounds for weights); small stand-ins if they're missing
  const htParse = app.htParse || (v => { const m = String(v || '').match(/^(\d+(?:\.\d+)?)\s*m?$/); return m && +m[1] > 0.5 && +m[1] < 10 ? +m[1] : null; });
  const wtParse = app.wtParse || (v => { const m = String(v || '').trim().toLowerCase().match(/^([\d.]+)\s*(t)?$/); return m ? Math.round(parseFloat(m[1]) * T_LB) : null; });
  const veh = () => { try { return app.veh ? app.veh() : { h: 4.11, wt: 36.29, ax: 9.07 }; } catch { return { h: 4.11, wt: 36.29, ax: 9.07 }; } };

  // ---------- how limits read ----------
  const trim = n => n.toLocaleString(undefined, { maximumFractionDigits: n < 10 ? 1 : 0 });
  const wShort = lb => U.metric() ? `${trim(lb * 0.45359237 / 1000)} t` : `${trim(lb / 2000)} T`;
  const wLong = lb => U.metric() ? `${trim(lb * 0.45359237 / 1000)} tonnes (${Math.round(lb * 0.45359237).toLocaleString()} kg)` : `${trim(lb / 2000)} tons (${Math.round(lb).toLocaleString()} lb)`;
  const hShort = m => { if (U.metric()) return `${m.toFixed(2)} m`; const i = Math.round(m * 39.3701); return `${Math.floor(i / 12)}'${i % 12}"`; };
  const hLong = m => { const i = Math.round(m * 39.3701), ft = `${Math.floor(i / 12)} ft ${i % 12} in`; return U.metric() ? `${m.toFixed(2)} m (${ft})` : `${ft} (${m.toFixed(2)} m)`; };

  function itemOf(el) {
    const t = el.tags || {}, lat = el.lat ?? (el.center && el.center.lat), lng = el.lon ?? (el.center && el.center.lon);
    if (lat == null || lng == null) return null;
    const wt = wtParse(t['maxweight:hgv']) ?? wtParse(t.maxweight) ?? wtParse(t.maxweightrating);
    const ax = wtParse(t.maxaxleload);
    const hs = [htParse(t.maxheight), htParse(t['maxheight:physical'])].filter(x => x != null), ht = hs.length ? Math.min(...hs) : null;
    const cond = t['maxweight:conditional'] ? String(t['maxweight:conditional']).slice(0, 120) : '';
    if (wt == null && ax == null && ht == null && !cond) return null;
    const bridge = !!t.bridge && t.bridge !== 'no', tunnel = !!t.tunnel && t.tunnel !== 'no';
    const name = String(t.name || t.ref || '').slice(0, 80);
    return { id: el.type + el.id, lat, lng, wt, ax, ht, cond, bridge, tunnel, name };
  }
  // is your truck over this limit? (height gets the same 3 inches of room the Low Bridges layer uses)
  function over(it) {
    const v = veh(), out = {};
    if (it.wt != null && it.wt < v.wt * T_LB) out.wt = true;
    if (it.ax != null && it.ax < v.ax * T_LB) out.ax = true;
    if (it.ht != null && it.ht < v.h + 0.0762) out.ht = true;
    return out;
  }
  // the one sign the pin shows: one your truck is over first, then weight, height, axle
  function signOf(it) {
    const o = over(it);
    const pick = [['wt', 'w'], ['ht', 'h'], ['ax', 'a']].find(([k]) => o[k]) || [['wt', 'w'], ['ht', 'h'], ['ax', 'a']].find(([k]) => it[k] != null);
    if (!pick) return { cls: 'w', text: 'Limit', bad: false };
    const [k, cls] = pick, text = k === 'ht' ? hShort(it.ht) : k === 'ax' ? 'Axle ' + wShort(it.ax) : wShort(it.wt);
    return { cls, text, bad: !!o[k] };
  }
  const iconOf = it => {
    const s = signOf(it);   // the text is built here from numbers, never from fetched words
    return L.divIcon({ className: 'wlb-pin', iconSize: null, iconAnchor: [0, 0], html: `<span class="wlb-s wlb-${s.cls}${s.bad ? ' bad' : ''}">${s.text.replace(/"/g, '&quot;')}</span>` });
  };

  function popup(it) {
    const d = document.createElement('div'); d.className = 'pop wlb-pop';
    const b = document.createElement('b'); b.textContent = it.name ? it.name + (it.bridge ? ' (Bridge)' : '') : it.bridge ? 'Bridge' : it.tunnel ? 'Tunnel' : 'Posted Limit';
    d.appendChild(b);
    const line = (txt, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = txt; d.appendChild(p); return p; };
    const o = over(it), v = veh();
    if (it.wt != null) line(`Weight Limit: ${wLong(it.wt)}`, o.wt ? 'wlb-bad' : '');
    if (it.ax != null) line(`Axle Limit: ${wLong(it.ax)}`, o.ax ? 'wlb-bad' : '');
    if (it.ht != null) line(`Height Limit: ${hLong(it.ht)}`, o.ht ? 'wlb-bad' : '');
    if (it.cond) line(`Seasonal or Conditional Limit: ${it.cond}`);
    const bad = Object.keys(o);
    line(bad.length ? `Your truck (${hShort(v.h)}, ${wShort(v.wt * T_LB)}) is over this limit.` : `Your truck (${hShort(v.h)}, ${wShort(v.wt * T_LB)}) is within this limit.`, bad.length ? 'wlb-bad' : 'wlb-ok');
    line('From OpenStreetMap. Some limits are missing or out of date, so posted signs always win.', 'wlb-note');
    if (typeof app.coordRow === 'function') { try { d.insertBefore(app.coordRow(L.latLng(it.lat, it.lng)), d.lastChild); } catch { } }
    return d;
  }

  // ---------- the layer ----------
  const s = { on: false, group: null, items: new Map(), boxes: [], busy: false, again: false, t: null, gen: 0, failed: false };
  async function group() {
    if (s.group) return s.group;
    try {
      if (app.ensureCluster) await app.ensureCluster();
      s.group = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 40, chunkedLoading: true, disableClusteringAtZoom: 14,
        iconCreateFunction: c => {
          const n = c.getChildCount(), bad = c.getAllChildMarkers().some(m => m.options.wlbBad);
          return L.divIcon({ html: `<div><span>${n}</span></div>`, className: 'marker-cluster wlb-cluster' + (bad ? ' bad' : ''), iconSize: [40, 40] });
        } });
    } catch { s.group = L.layerGroup(); }   // the cluster library didn't load: plain pins still work
    return s.group;
  }
  function addItem(it) {
    if (s.items.has(it.id)) return;
    const o = over(it), mk = L.marker([it.lat, it.lng], { icon: iconOf(it), pmIgnore: true, keyboard: false, title: LABEL, wlbBad: !!Object.keys(o).length });
    mk.bindPopup(() => popup(it));
    it.mk = mk; s.items.set(it.id, it);
    return mk;
  }
  const covered = b => s.boxes.some(x => x[0] <= b[0] && x[1] <= b[1] && x[2] >= b[2] && x[3] >= b[3]);
  async function load() {
    if (!s.on || document.hidden || map.getZoom() < MIN_Z) return;
    if (s.busy) { s.again = true; return; }
    const bb = map.getBounds().pad(0.1), g = 0.05, f = v => Math.floor(v / g) * g;
    const box = [f(bb.getSouth()), f(bb.getWest()), f(bb.getNorth()) + g, f(bb.getEast()) + g];
    if (covered(box)) return;
    s.busy = true; const gen = s.gen;
    const q = box.map(x => x.toFixed(3)).join(',');
    try {
      const j = await app.overpassJSON(`[out:json][timeout:25];(way["highway"]["maxweight"](${q});way["highway"]["maxweight:hgv"](${q});way["highway"]["maxweightrating"](${q});way["highway"]["maxaxleload"](${q});way["highway"]["maxweight:conditional"](${q});way["highway"]["maxheight"](${q});way["highway"]["maxheight:physical"](${q});way["bridge"]["maxweight"](${q});way["bridge"]["maxheight"](${q});node["maxweight"](${q});node["maxaxleload"](${q});node["maxheight"](${q});node["maxheight:physical"](${q}););out center tags;`);
      if (gen !== s.gen || !s.on) return;
      const grp = await group(), marks = [];
      ((j && j.elements) || []).forEach(el => { const it = itemOf(el); if (it) { const m = addItem(it); if (m) marks.push(m); } });
      if (grp.addLayers) grp.addLayers(marks); else marks.forEach(m => grp.addLayer(m));
      s.boxes.push(box); if (s.boxes.length > MAX_BOXES) s.boxes.shift();
      s.failed = false;
      if (s.items.size > MAX_PINS) {   // keep the phone light: start over with just this area next time
        grp.clearLayers(); s.items.clear(); s.boxes = [];
      }
    } catch {
      if (gen === s.gen && s.on && !s.failed) { s.failed = true; toast('Weight limits couldn\u2019t load just now. They\u2019ll try again when you move the map.', 3200); }
    } finally {
      if (gen === s.gen) s.busy = false;
      if (s.again && gen === s.gen) { s.again = false; soon(); }
    }
  }
  const soon = () => { clearTimeout(s.t); if (s.on) s.t = setTimeout(load, 600); };
  map.on('moveend', soon);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && s.on) soon(); });

  async function setOn(on) {
    s.on = on; store.set(KEY, on ? '1' : '0'); btn.setAttribute('aria-pressed', String(on));
    clearTimeout(s.t);
    if (!on) { s.gen++; s.busy = false; s.again = false; if (s.group) map.removeLayer(s.group); return; }
    const grp = await group(); if (!s.on) return;
    grp.addTo(map);
    if (map.getZoom() < MIN_Z) toast('Zoom in a bit to load weight limits and bridges', 2600); else load();
  }
  function repaint() {   // a new Vehicle Size or units: each pin's sign and colour again
    s.items.forEach(it => { if (!it.mk) return; it.mk.options.wlbBad = !!Object.keys(over(it)).length; it.mk.setIcon(iconOf(it)); });
    if (s.group && s.group.refreshClusters) s.group.refreshClusters();
  }
  document.addEventListener('mapthis316:vehicle', repaint);
  try { U.on && U.on(repaint); } catch { }

  // ---------- the switch, in the Trucking section of the layers menu ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'wlbBtn'; btn.setAttribute('aria-pressed', 'false'); btn.hidden = true;
  btn.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="4" width="18" height="12" rx="2" fill="#fff" stroke="#212121" stroke-width="2"/><text x="12" y="13.6" text-anchor="middle" font-size="7.5" font-weight="800" fill="#212121" font-family="system-ui,sans-serif">10 T</text><path d="M2 21c3-4 6-4 10-4s7 0 10 4" fill="none" stroke="#e65100" stroke-width="2.2" stroke-linecap="round"/></svg></span>' + LABEL;
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!s.on); });
  function place() {
    const menu = document.querySelector('.layers .lmenu'); if (!menu) return false;
    const wt = menu.querySelector('#wtBtn');
    if (wt) wt.after(btn); else menu.insertBefore(btn, menu.querySelector('#ctrBtn') || menu.querySelector('#legend'));
    return true;
  }
  // MJ (Dec 18): trucking layers live on the New England Trucking Map only; the switch is remembered for that map
  const onTrk = () => (app.curMap || 'main') === 'trk';
  function scope() {
    const trk = onTrk(); btn.hidden = !trk;
    if (trk) { if (store.get(KEY) === '1' && !s.on) setOn(true); }
    else if (s.on) { s.on = false; s.gen++; s.busy = false; clearTimeout(s.t); btn.setAttribute('aria-pressed', 'false'); if (s.group) map.removeLayer(s.group); }
  }
  document.addEventListener('mapthis316:map', scope);

  const css = document.createElement('style');
  css.textContent = `.wlb-pin{background:none;border:0;width:auto!important;height:auto!important}
.wlb-s{display:inline-block;transform:translate(-50%,-50%);padding:2px 5px;border:2px solid #212121;border-radius:4px;font:800 11px/1.15 system-ui,sans-serif;white-space:nowrap;box-shadow:0 0 0 2px #fff,0 1px 4px rgba(0,0,0,.5)}
.wlb-w,.wlb-a{background:#fff;color:#212121}
.wlb-h{background:#ffd600;color:#212121}
.wlb-s.bad{background:#c62828;color:#fff;border-color:#7f0000;font-size:12px}
.wlb-cluster{background:rgba(255,255,255,.55);border-radius:50%}
.wlb-cluster div{width:30px;height:30px;margin:5px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#e65100;color:#fff;font:700 12px/1 sans-serif;box-shadow:0 0 0 2px #fff}
.wlb-cluster.bad div{background:#c62828}
.wlb-pop p{margin:4px 0}
.wlb-pop .wlb-bad{color:#b71c1c;font-weight:700}
.wlb-pop .wlb-ok{color:#0d652d;font-weight:600}
.wlb-pop .wlb-note{font-size:12px;color:#666}
body.dark .wlb-pop .wlb-bad{color:#f28b82} body.dark .wlb-pop .wlb-ok{color:#81c995} body.dark .wlb-pop .wlb-note{color:#9aa0a6}`;
  document.head.appendChild(css);

  if (place()) scope();
  app.wtBridges = { label: LABEL, setOn, isOn: () => s.on, get count() { return s.items.size; } };
})();
