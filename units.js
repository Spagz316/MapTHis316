// MapTHis316 add-on: Units (MJ, Dec 18). One setting in the three dots menu for people who don't use US units:
// - Temperature: °C or °F (route weather)
// - Measurements: Imperial (miles, feet, mph, gallons, pounds) or Metric (km, metres, km/h, litres, tonnes)
// - Clock: 12-Hour or 24-Hour, for every time the map shows (arrival times, route weather, radar, trips...)
// The first time, each choice follows the phone's own language and region (US: °F, Imperial and the US clock; most
// other places: °C, Metric and their own clock). Choices stay on this phone (myMapUnitTemp, myMapUnitMeas,
// myMapUnitClock). Only what's shown changes: logs, odometers and fill-ups keep being stored in their usual units, so
// switching back and forth never changes a number you saved. Interstate mile markers stay in miles: they are the posted
// signs. Nothing leaves the phone.
// Loads before the main script so the map's own formatters can use it from the start (window.MT_UNITS).
(() => {
  const K = { temp: 'myMapUnitTemp', meas: 'myMapUnitMeas', clock: 'myMapUnitClock' };
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch { } };
  const MI = 1609.344, FT = 3.28084, GAL = 3.785411784, LB_KG = 0.45359237, MPG_L100 = 235.214583;

  // ---------- defaults from the phone's language and region ----------
  const lang = () => { try { return (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US'; } catch { return 'en-US'; } };
  function region() {
    const l = lang();
    try { const x = new Intl.Locale(l); const r = x.region || (x.maximize && x.maximize().region); if (r) return r.toUpperCase(); } catch { }
    const m = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(l); return m ? m[1].toUpperCase() : 'US';
  }
  // places that use °F, and places that use miles and pounds day to day (US territories included)
  const F_PLACES = ['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH', 'LR'];
  const IMP_PLACES = ['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM', 'LR', 'MM'];
  function clockDefault() {
    try {
      const ro = new Intl.DateTimeFormat(lang(), { hour: 'numeric' }).resolvedOptions();
      if (ro.hourCycle) return /h2[34]/.test(ro.hourCycle) ? '24' : '12';
      return ro.hour12 === false ? '24' : '12';
    } catch { return '12'; }
  }
  const DEF = { temp: () => F_PLACES.includes(region()) ? 'F' : 'C', meas: () => IMP_PLACES.includes(region()) ? 'imperial' : 'metric', clock: clockDefault };
  const OK = { temp: ['C', 'F'], meas: ['imperial', 'metric'], clock: ['12', '24'] };
  const val = kind => { const v = get(K[kind]); return OK[kind].includes(v) ? v : DEF[kind](); };

  const listeners = [];
  function set(kind, v) {
    if (!OK[kind] || !OK[kind].includes(String(v))) return;
    const was = val(kind); put(K[kind], String(v));
    if (was !== String(v)) {
      listeners.slice().forEach(fn => { try { fn(kind, String(v)); } catch (e) { setTimeout(() => { throw e; }); } });
      try { document.dispatchEvent(new CustomEvent('mapthis316:units', { detail: { kind, value: String(v) } })); } catch { }
    }
  }
  const metric = () => val('meas') === 'metric';
  const celsius = () => val('temp') === 'C';
  const h24 = () => val('clock') === '24';
  const grp = n => n.toLocaleString();
  const fix1 = n => n.toFixed(1);

  const U = {
    KEYS: K, get: val, set, on: fn => { listeners.push(fn); }, metric, celsius, h24, defaults: () => ({ temp: DEF.temp(), meas: DEF.meas(), clock: DEF.clock() }),
    // ---- distance (input in metres) ----
    get du() { return metric() ? 'km' : 'mi'; },                         // short unit for long distances
    get duWord() { return metric() ? 'kilometers' : 'miles'; },
    get duOne() { return metric() ? 'Kilometer' : 'Mile'; },             // "Mile 12" along a route / "Kilometre 19"
    get su() { return metric() ? 'km/h' : 'mph'; },                      // speed
    get lu() { return metric() ? 'm' : 'ft'; },                          // short lengths and heights
    get vu() { return metric() ? 'L' : 'gal'; },                         // fuel volume
    get vuWord() { return metric() ? 'liters' : 'gallons'; },
    get eu() { return metric() ? 'L/100 km' : 'mpg'; },                  // fuel economy
    get tu() { return celsius() ? '\u00b0C' : '\u00b0F'; },
    // metres -> number in miles or km
    distN: m => metric() ? m / 1000 : m / MI,
    // miles -> number in miles or km (for values stored in miles)
    fromMi: mi => metric() ? mi * MI / 1000 : mi,
    // a number typed in miles or km -> miles (for settings stored in miles)
    toMi: x => metric() ? x * 1000 / MI : x,
    // "0.4 mi" / "650 ft" / "12 mi", or "650 m" / "1.2 km" / "19 km": the map's route and turn distances
    dist(m) {
      if (metric()) { if (m < 1000) return `${m < 100 ? Math.round(m) : Math.round(m / 10) * 10} m`; const k = m / 1000; return `${k < 10 ? fix1(k) : grp(Math.round(k))} km`; }
      const mi = m / MI; return mi < 0.2 ? `${Math.round(m * FT)} ft` : `${mi < 10 ? fix1(mi) : grp(Math.round(mi))} mi`;
    },
    // "12.3" with one decimal under 10 (or `dec` decimals), no unit: for "X mi" texts built by the add-ons
    distTxt(m, dec) { const x = U.distN(m); return dec != null ? x.toFixed(dec) : x.toFixed(x < 10 ? 1 : 0); },
    // odometers and logs: one decimal, thousands grouped above 1,000
    odo(m) { const x = U.distN(m); return x < 1000 ? fix1(x) : grp(Math.round(x)); },
    // ---- speed ----
    speedMs: ms => Math.round(metric() ? ms * 3.6 : ms * 2.236936),
    speed: mph => Math.round(metric() ? mph * 1.609344 : mph),
    // a posted limit kept in mph -> mph, or km/h to the nearest 5 (signs in km/h are posted in fives)
    limit: mph => mph == null ? null : metric() ? Math.round(mph * 1.609344 / 5) * 5 : mph,
    // ---- temperature (input °F) ----
    tempN: f => Math.round(celsius() ? (f - 32) * 5 / 9 : f),
    temp: f => `${U.tempN(f)}${U.tu}`,
    // ---- short lengths and heights (input metres) ----
    len: m => metric() ? `${grp(Math.round(m))} m` : `${grp(Math.round(m * FT))} ft`,
    lenN: m => Math.round(metric() ? m : m * FT),
    height(m) { if (metric()) return `${m.toFixed(2)} m`; const i = Math.round(m * 39.3701); return `${Math.floor(i / 12)} ft ${i % 12} in`; },
    inches: inch => metric() ? `${Math.round(inch * 2.54)} cm` : `${inch} in`,
    // ---- weight (input pounds) ----
    weight(lb) {
      if (metric()) { const kg = lb * LB_KG; return kg >= 1000 ? `${(kg / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} t (${grp(Math.round(kg))} kg)` : `${grp(Math.round(kg))} kg`; }
      return lb >= 2000 ? `${(lb / 2000).toLocaleString(undefined, { maximumFractionDigits: 1 })} tons (${grp(Math.round(lb))} lb)` : `${grp(Math.round(lb))} lb`;
    },
    // ---- fuel (input gallons, miles per gallon, price per gallon, cost per mile) ----
    volN: gal => metric() ? gal * GAL : gal,
    vol: (gal, dec = 1) => `${U.volN(gal).toFixed(dec)} ${U.vu}`,
    toGal: x => metric() ? x / GAL : x,
    econN: mpg => mpg > 0 ? (metric() ? MPG_L100 / mpg : mpg) : null,
    econ: mpg => { const x = U.econN(mpg); return x == null ? '--' : x.toFixed(1); },
    toMpg: x => x > 0 ? (metric() ? MPG_L100 / x : x) : 0,
    perVol: perGal => metric() ? perGal / GAL : perGal,               // price per gallon -> per litre
    toPerGal: x => metric() ? x * GAL : x,
    perDist: perMile => metric() ? perMile * 1000 / MI : perMile,      // cost per mile -> per km
    // ---- area (input square miles) ----
    area: sqmi => metric() ? `${grp(Math.round(sqmi * 2.589988))} km\u00b2` : `${grp(Math.round(sqmi))} sq mi`
  };
  window.MT_UNITS = U;

  // ---------- clock: every time of day the map shows follows the 12-Hour / 24-Hour choice ----------
  // toLocaleTimeString always shows an hour; toLocaleString does when it's given no options, an hour or a time style.
  // Dates alone (toLocaleDateString, or options with only a month or weekday) are left as they are.
  const P = Date.prototype, oTime = P.toLocaleTimeString, oBoth = P.toLocaleString;
  const clockOpts = o => {
    const c = Object.assign({}, o || {}); delete c.hour12; delete c.hourCycle;
    if (h24()) c.hourCycle = 'h23'; else c.hour12 = true;
    return c;
  };
  const showsHour = o => o == null || o.hour !== undefined || o.timeStyle !== undefined
    || (o.year === undefined && o.month === undefined && o.day === undefined && o.weekday === undefined && o.dateStyle === undefined
      && o.minute === undefined && o.second === undefined && o.era === undefined && o.dayPeriod === undefined && o.fractionalSecondDigits === undefined && o.timeZoneName === undefined);
  P.toLocaleTimeString = function (loc, o) { return oTime.call(this, loc, clockOpts(o)); };
  P.toLocaleString = function (loc, o) { return showsHour(o) ? oBoth.call(this, loc, clockOpts(o)) : oBoth.call(this, loc, o); };
  U.clockOpts = clockOpts;

  // ---------- the Units dialog (three dots menu) ----------
  function menuItem() {
    const menu = document.getElementById('menu');
    if (!menu || document.getElementById('unitsBtn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'unitsBtn';
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 8h18v8H3Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 8v3m4-3v4m4-4v3m4-3v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>Units<small class="mh">\u00b0C or \u00b0F, Imperial or Metric, 12-Hour or 24-Hour clock</small>';
    b.addEventListener('click', () => { menu.hidden = true; const mb = document.getElementById('moreBtn'); if (mb) mb.setAttribute('aria-expanded', 'false'); openUnits(); });
    place(menu, b);
  }
  // A to Z among the menu's items (Clear map, the red one, stays at the bottom); with menu-fit.js the item lands in Settings
  const label = el => { const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(); return t || el.textContent.trim(); };
  function place(menu, b) {
    const items = [...menu.children].filter(el => el !== b && (el.tagName === 'BUTTON' || el.tagName === 'LABEL') && !el.hidden && el.id !== 'clear');
    const me = 'Units', after = items.find(el => label(el).localeCompare(me, undefined, { sensitivity: 'base' }) > 0);
    const clear = [...menu.children].find(el => el.id === 'clear');   // the More menu's sections (menu-fit.js) take it from here and sort it A to Z
    menu.insertBefore(b, after || clear || null);
  }
  function pair(name, kind, opts) {
    const cur = val(kind);
    return `<fieldset class="un-set"><legend>${name}</legend><div class="un-pair" role="radiogroup" aria-label="${name}">${opts.map(([v, t]) =>
      `<label class="un-opt"><input type="radio" name="un-${kind}" value="${v}"${cur === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
  }
  async function openUnits() {
    const app = window.mapthis316 || {}, openDialog = app.openDialog, toast = app.toast || (() => { });
    if (typeof openDialog !== 'function') return;
    const r = await openDialog(`<h2>Units</h2>
      ${pair('Clock', 'clock', [['12', '12-Hour'], ['24', '24-Hour']])}
      ${pair('Measurements', 'meas', [['imperial', 'Imperial'], ['metric', 'Metric']])}
      ${pair('Temperature', 'temp', [['C', '\u00b0C'], ['F', '\u00b0F']])}
      <p class="hint">Imperial: miles, feet, mph, gallons and pounds. Metric: kilometers, meters, km/h, liters and tonnes. Your logs keep their numbers; only how they show changes. Interstate mile markers stay in miles, like the signs.</p>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`);
    if (r !== 'ok') return;
    const f = document.querySelector('dialog form') || document;
    const pick = kind => { const el = f.querySelector(`input[name="un-${kind}"]:checked`) || document.querySelector(`input[name="un-${kind}"]:checked`); return el ? el.value : val(kind); };
    const next = { temp: pick('temp'), meas: pick('meas'), clock: pick('clock') };
    const changed = Object.keys(next).filter(k => next[k] !== val(k));
    if (!changed.length) { toast('Units unchanged', 1800); return; }
    changed.forEach(k => set(k, next[k]));
    toast(`Units saved: ${celsius() ? '\u00b0C' : '\u00b0F'}, ${metric() ? 'Metric' : 'Imperial'}, ${h24() ? '24-Hour' : '12-Hour'} clock`, 3000);
  }
  U.open = openUnits;

  // ---------- Remember Live Feeds (MJ, Dec 19): live feeds start off each time the app opens, unless this is on ----------
  const FEEDS_KEY = 'myMapKeepFeeds';
  U.keepFeeds = () => get(FEEDS_KEY) === '1';
  function feedsItem() {
    const menu = document.getElementById('menu');
    if (!menu || document.getElementById('feedsBtn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'feedsBtn'; b.setAttribute('role', 'switch');
    const paintF = () => {
      const on = U.keepFeeds();
      b.setAttribute('aria-checked', String(on));
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 14v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Remember Live Feeds'
        + `<small class="mh">${on ? 'On: whatever you left running turns back on when you open the app.' : 'Off: live feeds like ships, planes and traffic start off each time to save battery.'}</small>`;
    };
    paintF();
    b.addEventListener('click', () => {
      const on = !U.keepFeeds(); put(FEEDS_KEY, on ? '1' : '0'); paintF();
      const t = (window.mapthis316 || {}).toast; if (t) t(on ? 'Live feeds will come back on as you left them' : 'Live feeds will start off each time the app opens', 2600);
    });
    place(menu, b);
  }
  const css = document.createElement('style');
  css.textContent = `.un-set { border:0; margin:10px 0 4px; padding:0; } .un-set legend { font-weight:700; padding:0; margin-bottom:6px; }
  .un-pair { display:flex; gap:8px; } .un-opt { flex:1; display:flex; } .un-opt input { position:absolute; opacity:0; pointer-events:none; }
  .un-opt span { flex:1; text-align:center; padding:10px 8px; border:1.5px solid var(--line, #dadce0); border-radius:10px; font-weight:600; cursor:pointer; }
  .un-opt input:checked + span { border-color:#1a73e8; background:rgba(26,115,232,.12); color:#1a73e8; }
  .un-opt input:focus-visible + span { outline:2px solid #1a73e8; outline-offset:2px; }
  body.dark .un-opt input:checked + span { color:#8ab4f8; border-color:#8ab4f8; background:rgba(138,180,248,.16); }
  body.hivis .un-opt input:checked + span { border-color:#000; background:#ffeb3b; color:#000; }`;
  (document.head || document.documentElement).appendChild(css);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { menuItem(); feedsItem(); }); else { menuItem(); feedsItem(); }
})();
