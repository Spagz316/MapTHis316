// MapTHis316 add-on: "Low Clearance Bridges US" overlay.
// The bridge list (low-clearance-bridges.json, made from MJ's Low Clearance Bridges KML) is only
// downloaded the first time the layer is switched on, so the map stays quick on a phone.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app;
  const DATA_URL = 'low-clearance-bridges.json';
  const MC_JS = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js';
  const KEY = 'myMapLowBridges';
  const LABEL = 'Low Clearance Bridges US';
  const TRAILER = 162;   // 13' 6" in inches, the usual trailer height
  const BANDS = [
    { max: TRAILER, color: '#d50000', label: 'Under 13\u2032 6\u2033' },
    { max: 174, color: '#ff6d00', label: '13\u2032 6\u2033 to 14\u2032 5\u2033' },
    { max: Infinity, color: '#ffc400', label: '14\u2032 6\u2033 and up' }
  ];
  const UNKNOWN = '#757575';
  const U = window.MT_UNITS;   // Units in the three dots menu: feet and inches, or metres first
  const mOf = inches => `${(inches * 0.0254).toFixed(2)} m`;
  const METRIC_BANDS = ['Under ' + mOf(162), mOf(162) + ' to ' + mOf(173), mOf(174) + ' and up'];
  const bandLabel = (b, k) => U.metric() ? METRIC_BANDS[k] : b.label;

  const store = app.store || { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const loadScript = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  const ensureCluster = app.ensureCluster || (() => L.markerClusterGroup ? Promise.resolve() : loadScript(MC_JS));

  const colorOf = inches => inches == null ? UNKNOWN : BANDS.find(b => inches < b.max).color;
  const ftIn = inches => { const f = Math.floor(inches / 12), i = inches - f * 12; return `${f}\u2032 ${i}\u2033`; };
  const icon = c => L.divIcon({ className: 'lcb-pin', iconSize: [22, 20], iconAnchor: [11, 18], popupAnchor: [0, -16],
    html: `<svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true"><path d="M11 1.5 21 18.5H1Z" fill="${c}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M11 7v5.5" stroke="#000" stroke-width="2.2" stroke-linecap="round"/><circle cx="11" cy="15.4" r="1.3"/></svg>` });
  const icons = new Map();
  const iconFor = c => icons.get(c) || (icons.set(c, icon(c)), icons.get(c));

  const s = { on: false, group: null, rows: null, loading: null };

  // the data, fetched once; other features (for example a route check) can reuse it
  function loadRows() {
    if (s.rows) return Promise.resolve(s.rows);
    if (!s.loading) s.loading = fetch(DATA_URL).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(j => { if (!j || !Array.isArray(j.rows)) throw new Error('bad data'); s.rows = j.rows; return s.rows; })
      .catch(e => { s.loading = null; throw e; });
    return s.loading;
  }

  function popup(row, mk) {
    const [lat, lng, inches, name, state, where] = row;
    const el = document.createElement('div'); el.className = 'pop lcb-pop';
    const clr = inches == null ? 'Clearance not listed' : U.metric() ? `Clearance ${mOf(inches)} (${ftIn(inches)})` : `Clearance ${ftIn(inches)} (${mOf(inches)})`;
    const warn = inches != null && inches < TRAILER ? `<p class="lcb-warn">Lower than a standard ${U.metric() ? mOf(TRAILER) + ' (13\u2032 6\u2033)' : '13\u2032 6\u2033'} trailer</p>` : '';
    el.innerHTML = `<b>${esc(name || 'Low clearance bridge')}</b>`
      + `<p class="lcb-clr" style="border-left-color:${colorOf(inches)}">${esc(clr)}</p>${warn}`
      + (where ? `<p>${esc(where)}</p>` : '') + (state ? `<p>${esc(state)}</p>` : '')
      + '<p class="lcb-note">From your Low Clearance Bridges list. The posted sign always wins.</p>';
    if (typeof app.coordRow === 'function') { try { el.appendChild(app.coordRow(L.latLng(lat, lng))); } catch { } }
    if (typeof app.openDirections === 'function') {
      const acts = document.createElement('div'); acts.className = 'acts';
      acts.innerHTML = '<button type="button">Directions</button>';
      acts.firstChild.onclick = () => { mk.closePopup(); app.openDirections(L.latLng(lat, lng), name || 'Low clearance bridge'); };
      el.appendChild(acts);
    }
    return el;
  }

  async function build() {
    const rows = await loadRows();
    let group;
    try {
      await ensureCluster();
      group = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 55, chunkedLoading: true, disableClusteringAtZoom: 15,
        iconCreateFunction: c => {
          const low = c.getAllChildMarkers().some(m => m.options.lcbLow);
          return L.divIcon({ html: `<div style="background:${low ? '#d50000' : '#ff6d00'}"><span>${c.getChildCount()}</span></div>`, className: 'marker-cluster lcb-cluster', iconSize: [40, 40] });
        } });
    } catch {
      group = L.layerGroup();   // cluster library didn't load: plain pins still work
    }
    const marks = rows.map(row => {
      const c = colorOf(row[2]);
      const mk = L.marker([row[0], row[1]], { icon: iconFor(c), pmIgnore: true, keyboard: false, title: row[3] || LABEL, lcbLow: row[2] != null && row[2] < TRAILER });
      mk.bindPopup(() => popup(row, mk));
      return mk;
    });
    if (group.addLayers) group.addLayers(marks); else marks.forEach(m => group.addLayer(m));
    return group;
  }

  // ---------- the switch in the layers menu ----------
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'lcbBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 22 20" width="22" height="20"><path d="M11 1.5 21 18.5H1Z" fill="#d50000" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><path d="M11 7v5.5" stroke="#000" stroke-width="2.2" stroke-linecap="round"/><circle cx="11" cy="15.4" r="1.3"/></svg></span>${LABEL}`;
  const legend = document.createElement('div');
  legend.className = 'legend lcb-legend'; legend.hidden = true;
  const paintLegend = () => { legend.innerHTML = BANDS.concat([{ color: UNKNOWN, label: 'Clearance not listed' }]).map((b, k) =>
    `<div><svg viewBox="0 0 34 10" aria-hidden="true"><path d="M17 0.5 22.5 9.5H11.5Z" fill="${b.color}" stroke="#fff" stroke-width="1"/></svg>${k < BANDS.length ? bandLabel(b, k) : b.label}</div>`).join('')
    + '<p>Tap a triangle for the clearance. Low clearance data has gaps, so posted signs always win.</p>'; };
  paintLegend(); U.on(paintLegend);
  function placeSwitch() {
    const menu = document.querySelector('.layers .lmenu');
    if (!menu) return false;
    const before = menu.querySelector('#ctrBtn') || menu.querySelector('#legend');
    menu.insertBefore(btn, before); menu.insertBefore(legend, before);
    return true;
  }
  btn.addEventListener('click', e => { e.stopPropagation(); setOn(!s.on); });

  async function setOn(on) {
    s.on = on; store.set(KEY, on ? '1' : '0');
    btn.setAttribute('aria-pressed', on); legend.hidden = !on;
    if (!on) { if (s.group) map.removeLayer(s.group); return; }
    if (s.group) { s.group.addTo(map); return; }
    btn.disabled = true; toast('Loading low clearance bridges\u2026', 2000);
    try {
      const g = await build();
      s.group = g;
      if (s.on) { g.addTo(map); toast(`${s.rows.length.toLocaleString()} low clearance bridges on the map`, 2600); }
    } catch {
      s.on = false; store.set(KEY, '0'); btn.setAttribute('aria-pressed', 'false'); legend.hidden = true;
      toast(app.inClaude ? 'The bridge list loads at your GitHub Pages address.' : 'The bridge list couldn\u2019t load just now. Try again in a moment.', 3600);
    } finally { btn.disabled = false; }
  }

  const css = document.createElement('style');
  css.textContent = `.lcb-pin{background:none;border:0}
.lcb-cluster{background:rgba(255,255,255,.55);border-radius:50%}
.lcb-cluster div{width:30px;height:30px;margin:5px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:700 12px/1 sans-serif;box-shadow:0 0 0 2px #fff}
.lcb-pop .lcb-clr{font-weight:700;font-size:15px;border-left:5px solid;padding-left:7px;margin:6px 0}
.lcb-pop .lcb-warn{color:#b71c1c;font-weight:600;margin:4px 0}
.lcb-pop .lcb-note{font-size:12px;color:#666}
.layers .lmenu .lcb-legend svg{width:34px;height:10px}`;
  document.head.appendChild(css);

  // MJ (Dec 18): on the New England Trucking Map only; the switch is remembered for that map
  const onTrk = () => (app.curMap || 'main') === 'trk';
  function scope() {
    if (onTrk()) { if (store.get(KEY) === '1' && !s.on) setOn(true); }
    else if (s.on) { s.on = false; btn.setAttribute('aria-pressed', 'false'); legend.hidden = true; if (s.group) map.removeLayer(s.group); }
  }
  document.addEventListener('mapthis316:map', scope);
  if (placeSwitch()) scope();
  app.bridges = { label: LABEL, load: loadRows, setOn, isOn: () => s.on };
})();
