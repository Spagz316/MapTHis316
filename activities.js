// MapTHis316 add-on: Activities (MJ, Dec 19). Record a trip with the record button in the tools bar (it was "Record a
// track"); when you stop, it's saved, and Activities in the three dots menu lists every recording on this map: name,
// date, distance and time. Each one can be shown on the map, shared as a GPX file, or deleted (it asks first).
// Everything stays on this phone. Older recordings (saved as "Track ...") show too.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !app.drawn || !window.L) return;
  const { map, drawn } = app, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]))), U = window.MT_UNITS;
  const rec = document.getElementById('tTrack');
  if (rec) { rec.title = 'Record: tap to start or pause recording your trip'; rec.setAttribute('aria-label', 'Record'); }

  const lenOf = l => { const p = l.getLatLngs().flat(Infinity); let d = 0; for (let i = 1; i < p.length; i++) d += p[i - 1].distanceTo(p[i]); return d; };
  function list() {
    const out = [];
    drawn.eachLayer(l => {
      if (!(l instanceof L.Polyline) || l instanceof L.Polygon) return;
      const p = (l.feature && l.feature.properties) || {};
      if (!p.activity && !/^Track /.test(p.name || '')) return;
      const a = p.activity || {};
      const m = /in (\d+):(\d\d)(?::(\d\d))?/.exec(p.desc || '');
      const ms = a.ms != null ? a.ms : m ? ((m[3] ? (+m[1] * 3600 + +m[2] * 60 + +m[3]) : (+m[1] * 60 + +m[2])) * 1000) : null;
      out.push({ l, name: p.name || 'Track', at: a.at || 0, dist: a.dist != null ? a.dist : lenOf(l), ms });
    });
    return out.sort((x, y) => (y.at - x.at) || y.name.localeCompare(x.name));
  }
  const D = m => U ? `${U.distTxt(m)} ${U.du}` : `${(m / 1609.344).toFixed(1)} mi`;
  const T = ms => { if (ms == null) return ''; const t = Math.round(ms / 60000), h = Math.floor(t / 60); return h ? `${h} h ${t % 60} min` : `${t} min`; };
  const day = t => t ? new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '';

  function gpx(a) {
    const x = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
    const pts = a.l.getLatLngs().flat(Infinity).map(p => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}"/>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MapTHis316" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(a.name)}</name>${a.at ? `<time>${new Date(a.at).toISOString()}</time>` : ''}</metadata><trk><name>${x(a.name)}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
  }
  async function shareGpx(a) {
    { const pv = window.mapthis316 && window.mapthis316.privacy; if (pv && pv.ghost && pv.ghost() && pv.blocked(null)) return; }   // Ghost Mode: nothing with your trips leaves the phone
    const file = (a.name.replace(/[^\w\- ]+/g, ' ').trim().replace(/\s+/g, ' ') || 'Activity') + '.gpx';
    const blob = new Blob([gpx(a)], { type: 'application/gpx+xml' });
    try { const f = new File([blob], file, { type: 'application/gpx+xml' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: a.name }); return; } }
    catch (e) { if (e && e.name === 'AbortError') return; }
    const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = file; document.body.appendChild(el); el.click();
    setTimeout(() => { URL.revokeObjectURL(el.href); el.remove(); }, 1500); toast(`Saved ${file}`, 2500);
  }

  async function open() {
    if (!app.openDialog) return;
    const items = list();
    const r = await app.openDialog(`<h2>Activities</h2>
      <p class="hint">Your recordings on this map. Start one with the Record button in the tools bar.</p>
      ${items.length ? `<ul class="act-list">${items.map((a, i) => `<li><div class="act-t"><b>${esc(a.name)}</b><small>${esc([day(a.at), D(a.dist), T(a.ms)].filter(Boolean).join(' \u00b7 '))}</small></div>
        <div class="act-b"><button value="show:${i}">Show</button><button value="gpx:${i}">GPX</button><button value="del:${i}" class="bad">Delete</button></div></li>`).join('')}</ul>`
        : '<p class="act-none">No recordings yet.</p>'}
      <div class="row"><button value="close" class="go">Done</button></div>`);
    const m = /^(show|gpx|del):(\d+)$/.exec(r || ''); if (!m) return;
    const a = items[+m[2]]; if (!a) return;
    if (m[1] === 'show') { map.fitBounds(a.l.getBounds(), { maxZoom: 16, padding: [40, 40] }); try { a.l.openPopup(); } catch { } return; }
    if (m[1] === 'gpx') { await shareGpx(a); return; }
    if (m[1] === 'del' && app.confirmBox && await app.confirmBox(`Delete ${a.name}? This can't be undone.`, 'Delete')) { drawn.removeLayer(a.l); if (app.save) app.save(); toast('Recording deleted', 2000); open(); }
  }

  // Activities: Build I-1 (MJ, Dec 24) moved it from More > Places to Layers > My Travels, above the Breadcrumb Trail
  // Options drop-down (menu-groups.js sorts it there). It opens a window, so it's a plain row, not an on/off switch.
  const menu = document.getElementById('menu'), lm = document.querySelector('.layers .lmenu');
  if (lm && !document.getElementById('activitiesBtn')) {
    const b = document.createElement('button'); b.type = 'button'; b.id = 'activitiesBtn';
    b.innerHTML = '<span class="aa" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="12" cy="12" r="8.5" stroke="#c2185b" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="#d93025"/></svg></span>Activities<small class="mh">Your recorded trips (Tools \u203a Record): show one on the map, share it as a GPX file or delete it.</small>';
    b.addEventListener('click', e => { e.stopPropagation(); lm.hidden = true; const lb = document.querySelector('.layers > button'); if (lb) lb.setAttribute('aria-expanded', 'false'); if (menu) menu.hidden = true; open(); });
    lm.appendChild(b);
  }
  const css = document.createElement('style');
  css.textContent = `.act-list { list-style:none; margin:8px 0; padding:0; max-height:55vh; overflow:auto; }
  .act-list li { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; padding:8px 0; border-bottom:1px solid var(--line, #eee); }
  .act-t { flex:1 1 60%; min-width:0; } .act-t small { display:block; color:var(--muted, #5f6368); font-size:13px; }
  .act-b { display:flex; gap:6px; } .act-b button { min-height:34px; padding:0 12px; border:1px solid var(--line, #dadce0); border-radius:17px; background:var(--bg, #fff); color:inherit; font-size:13px; }
  .act-b button.bad { background:#e00000; border-color:#e00000; color:#fff; font-weight:600; } .act-none { color:var(--muted, #5f6368); }`;
  document.head.appendChild(css);
  app.activities = { open, list, gpx };
})();
