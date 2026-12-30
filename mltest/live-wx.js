// MapTHis316 add-on: Live Weather next to the speedometer (MJ, Dec 19). A small icon and the temperature where you
// are, shown only while you're driving a route: directions set with the directions panel tucked away, or
// turn-by-turn running. Hidden the rest of the time so the screen stays clear. It checks again every 10 minutes,
// or sooner once you've gone about 10 miles, and only while it shows. Weather from Open-Meteo (free, no key, no
// Google). Tap it for the details. Follows the °C / °F choice in Units.
(() => {
  const app = window.mapthis316, U = window.MT_UNITS;
  const wrap = document.getElementById('spWrap');
  if (!app || !wrap || !U) return;
  const toast = app.toast || (() => { }), body = document.body;
  const EVERY = () => (body.classList.contains('saver') || body.classList.contains('battery-saver') ? 20 : 10) * 60e3, MOVED = 16000;   // 10 minutes, or about 10 miles

  const el = document.createElement('button');
  el.type = 'button'; el.id = 'liveWx'; el.hidden = true;
  el.innerHTML = '<span class="lw-i" aria-hidden="true">\u2026</span><b class="lw-t">--</b>';
  const sp = document.getElementById('speedo');
  if (sp && sp.nextSibling) wrap.insertBefore(el, sp.nextSibling); else wrap.appendChild(el);

  // Open-Meteo weather codes: icon and word; a clear or mostly clear night gets the moon
  function look(c, day) {
    if (c === 0) return [day ? '\u2600\ufe0f' : '\ud83c\udf19', 'Clear'];
    if (c <= 2) return [day ? '\u26c5' : '\ud83c\udf19', 'Partly cloudy'];
    if (c === 3) return ['\u2601\ufe0f', 'Cloudy'];
    if (c <= 48) return ['\ud83c\udf2b\ufe0f', 'Fog'];
    if (c <= 57) return ['\ud83c\udf26\ufe0f', 'Drizzle'];
    if (c <= 67) return ['\ud83c\udf27\ufe0f', c === 66 || c === 67 ? 'Freezing rain' : 'Rain'];
    if (c <= 77) return ['\ud83c\udf28\ufe0f', 'Snow'];
    if (c <= 82) return ['\ud83c\udf26\ufe0f', 'Showers'];
    if (c <= 86) return ['\ud83c\udf28\ufe0f', 'Snow showers'];
    return ['\u26c8\ufe0f', 'Thunderstorms'];
  }

  const st = { now: null, at: 0, ll: null, busy: false, timer: null };
  const wanted = () => !wrap.hidden && (body.classList.contains('navigating') || (body.classList.contains('directions') && body.classList.contains('ds-min')));

  function here() {
    return new Promise(res => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { maximumAge: 120e3, timeout: 15000 });
    });
  }
  const far = (a, b) => { if (!a || !b) return true; const R = 6371008.8, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lng - a.lng) * r, h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) > MOVED; };

  async function check(force) {
    if (st.busy || !wanted() || document.hidden) return;   // battery: never while the screen is off or the page is hidden
    st.busy = true;
    try {
      const ll = await here();
      if (!ll) { if (!st.now) paint(); return; }
      if (!force && st.now && Date.now() - st.at < EVERY() && !far(st.ll, ll)) return;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${ll.lat.toFixed(3)}&longitude=${ll.lng.toFixed(3)}&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
      const r = await fetch(url); if (!r.ok) throw 0;
      const c = (await r.json()).current; if (!c || c.temperature_2m == null) throw 0;
      st.now = { f: c.temperature_2m, feels: c.apparent_temperature, code: c.weather_code, day: c.is_day !== 0, wind: c.wind_speed_10m };
      st.at = Date.now(); st.ll = ll;
    } catch { } finally { st.busy = false; paint(); }
  }

  function paint() {
    const show = wanted();
    el.hidden = !show;
    if (!show) return;
    const n = st.now;
    if (!n) { el.querySelector('.lw-i').textContent = '\u2026'; el.querySelector('.lw-t').textContent = '--'; el.title = 'Live weather: getting the weather where you are'; return; }
    const [icon, word] = look(n.code, n.day);
    el.querySelector('.lw-i').textContent = icon;
    el.querySelector('.lw-t').textContent = `${U.tempN(n.f)}\u00b0`;
    el.title = `Live weather: ${word}, ${U.temp(n.f)}`;
    el.setAttribute('aria-label', el.title);
  }

  el.addEventListener('click', e => {
    e.stopPropagation();
    const n = st.now;
    if (!n) { toast('Getting the weather where you are\u2026', 2000); check(true); return; }
    const [, word] = look(n.code, n.day);
    const mins = Math.max(0, Math.round((Date.now() - st.at) / 60e3));
    const wind = U.metric() ? `${Math.round(n.wind * 1.609344)} km/h` : `${Math.round(n.wind)} mph`;
    toast(`${word}, ${U.temp(n.f)}${n.feels != null && Math.abs(U.tempN(n.feels) - U.tempN(n.f)) >= 3 ? `, feels like ${U.temp(n.feels)}` : ''}. Wind ${wind}. Checked ${mins < 1 ? 'just now' : mins + ' min ago'}. Weather by Open-Meteo.com`, 4500);
  });

  // show and hide as directions and turn-by-turn come and go; check only while it shows
  let was = false;
  function sync() {
    const w = wanted();
    if (w !== was) {
      was = w;
      clearInterval(st.timer); st.timer = null;
      if (w) { st.timer = setInterval(() => check(false), 60e3); check(false); }
    }
    paint();
  }
  new MutationObserver(sync).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted()) check(false); });
  new MutationObserver(sync).observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  if (U.on) U.on(paint);
  sync();

  const css = document.createElement('style');
  css.textContent = `
  #liveWx { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1px; min-width:42px; padding:4px 7px; margin:5px 0;
    border:0; border-left:1px solid var(--line, #dadce0); border-radius:0; background:var(--bg, #fff); color:inherit; cursor:pointer; }
  #liveWx[hidden] { display:none !important; }
  #liveWx .lw-i { font-size:19px; line-height:1; }
  #liveWx .lw-t { font:700 13px/1 system-ui, sans-serif; font-variant-numeric:tabular-nums; }
  body.hivis #liveWx { background:#fff; color:#000; border-left-color:#000; }
  body.dark #liveWx { background:var(--bg, #202124); color:#e8eaed; }`;
  document.head.appendChild(css);
  app.liveWx = { check, get now() { return st.now; } };
})();
