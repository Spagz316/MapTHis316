/* Directions as a bottom sheet: a slim bar with the route's time and distance,
   drag or tap it up for the full list, down to tuck it away. While it's slim or
   half open the map fits the whole route, with its choices, above the sheet. */
(function () {
  const app = window.mapthis316; if (!app) return;
  const bar = document.getElementById('dirbar'); if (!bar) return;
  // own escaper so the code scanner can see these strings are made safe before going into the page
  const escH = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  const css = `
  html body #dirbar.ds { top:auto; left:0; right:0; bottom:0; width:auto; border-radius:16px 16px 0 0;
    padding:0 12px calc(10px + env(safe-area-inset-bottom)); max-height:46%; overflow:auto; overscroll-behavior:contain;
    transition:max-height .22s ease; touch-action:pan-y; }
  @media (min-width: 700px) { html body #dirbar.ds { left:12px; right:auto; width:400px; bottom:12px; border-radius:16px; padding-bottom:10px; } }
  html body.ds-min #dirbar.ds { overflow:hidden; }
  html body.ds-full #dirbar.ds { max-height:calc(100% - 76px - env(safe-area-inset-top)); }
  body.ds-min #dirbar.ds > :not(.ds-grab):not(.dh):not(#dsSum):not(#dsApp):not(#dsRoutes):not(#dsFoot):not(#rchkCard) { display:none !important; }   /* Build G: the truck Route Check line stays in the slim bar, above Start */
  #dirbar .ds-grab { display:block; width:100%; height:22px; margin:0; padding:0; border:0; background:none; cursor:grab; position:sticky; top:0; z-index:1; }
  #dirbar .ds-grab::before { content:""; display:block; width:42px; height:5px; border-radius:3px; margin:8px auto 9px; background:var(--muted, #888); opacity:.55; }
  #dirbar.ds .ds-grab { background:var(--bg); }
  #dsSum { margin:2px 0 2px; font-size:15px; color:var(--muted); min-height:20px; }
  #dsSum b { color:var(--fg, inherit); font-size:17px; margin-right:6px; }
  body:not(.ds-min) #dsSum { display:none; }
  #dirbar .dh { display:flex; align-items:center; gap:8px; }
  /* Dec 21 check (plan, Friday): the full destination name shows, on two or three lines if it's long, instead of being cut off */
  #dirbar .dh #dirTo { flex:1; min-width:0; white-space:normal; overflow-wrap:anywhere; line-height:1.3; }
  #dirbar .ds-save { border:1px solid var(--line, #dadce0); background:var(--bg); color:var(--accent, #1a73e8); border-radius:16px; padding:4px 12px; font-weight:600; }
  #dirbar .ds-save[hidden] { display:none; }
  #dsRoutes { display:flex; gap:6px; overflow-x:auto; margin:4px 0 2px; padding-bottom:2px; scrollbar-width:none; }
  #dsRoutes[hidden], body:not(.ds-min) #dsRoutes { display:none; }
  #dsRoutes button { flex:none; display:flex; align-items:center; gap:6px; border:1px solid var(--line, #dadce0); background:var(--bg); border-radius:16px; padding:5px 10px; font-size:13px; color:inherit; }
  #dsRoutes button[aria-pressed="true"] { border-color:var(--accent, #1a73e8); box-shadow:0 0 0 1px var(--accent, #1a73e8) inset; font-weight:600; }
  #dsRoutes .ds-slow { color:#d93025; font-weight:700; } body.dark #dsRoutes .ds-slow { color:#f28b82; }
  #dsRoutes i { width:12px; height:12px; border-radius:50%; display:inline-block; }
  #dsApp { display:flex; align-items:center; gap:6px; margin:4px 0 2px; padding:5px 4px 5px 10px; border-radius:10px; background:var(--chip, rgba(127,127,127,.12)); font-size:13px; color:var(--muted); }
  #dsApp[hidden] { display:none; }
  #dsApp span { flex:1; } #dsApp a { font-weight:600; }
  #dsApp .x { border:0; background:none; font-size:18px; line-height:1; padding:2px 6px; color:var(--muted); }
  body.directions .dock, body.directions .pop-up { display:none !important; }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const grab = document.createElement('button');
  grab.type = 'button'; grab.className = 'ds-grab'; grab.setAttribute('aria-label', 'Show more of the directions');
  bar.insertBefore(grab, bar.firstChild);
  const sum = document.createElement('div'); sum.id = 'dsSum'; sum.setAttribute('aria-live', 'polite');
  const dh = bar.querySelector('.dh'); dh.after(sum);
  bar.classList.add('ds');
  // Build 131 (MJ's v8 mock-up): no Save button up in the bar any more; Save sits in the two rows of two by the big Start
  const sh = document.createElement('button'); sh.type = 'button'; sh.id = 'dsShare'; sh.className = 'ds-save'; sh.textContent = 'Share'; sh.hidden = true;
  sh.setAttribute('aria-label', 'Share these directions'); sh.onclick = () => app.shareRoute && app.shareRoute();
  dh.insertBefore(sh, dh.querySelector('#dirClose'));
  // For someone who opened a shared trip in the browser: a small, dismissible note about the Android app
  const RELEASES = 'https://github.com/Spagz316/MapTHis316/releases/latest', NOTE_OFF = 'myMapAppNoteOff';
  const note = document.createElement('div'); note.id = 'dsApp'; note.hidden = true;
  note.innerHTML = `<span>Like this map? <a href="${RELEASES}" target="_blank" rel="noopener">Get the App</a> for Android, free.</span><button type="button" class="x" aria-label="Hide this note">&times;</button>`;
  note.querySelector('button').onclick = () => { note.hidden = true; try { mltLS.setItem(NOTE_OFF, '1'); } catch { } };
  sum.after(note);
  // the route choices as small buttons right in the slim bar, so the other routes are easy to see and pick
  const chips = document.createElement('div'); chips.id = 'dsRoutes'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Route choices'); chips.hidden = true;
  note.before(chips);
  chips.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; const t = bar.querySelector(`#routes [data-r="${b.dataset.pick}"]`); if (t) t.click(); });
  function appNote() {
    if (document.documentElement.classList.contains('in-android-app')) return;
    try { if (mltLS.getItem(NOTE_OFF)) return; } catch { }
    note.hidden = false;
  }

  const STATES = ['min', 'half', 'full'];
  let state = 'min';
  function set(s, refit) {
    state = s;
    STATES.forEach(k => document.body.classList.toggle('ds-' + k, !bar.hidden && k === s));
    grab.setAttribute('aria-label', s === 'full' ? 'Tuck the directions away' : 'Show more of the directions');
    if (s === 'min') bar.scrollTop = 0;
    if (refit && (s !== 'full' || (app.landscape && app.landscape.on()))) setTimeout(() => app.dirRefit && app.dirRefit(), 240);
  }
  app.dirSheet = { get state() { return state; }, set: s => set(s, true), appNote };

  // Room the route needs above the sheet, used when the map fits the route.
  app.dirFitPad = function () {
    const land = !!(app.landscape && app.landscape.on());   // Build 132: held sideways the sheet is a side column, even opened all the way
    if (bar.hidden || (state === 'full' && !land)) return null;
    const r = bar.getBoundingClientRect(), wide = innerWidth >= 700 || land;
    // Jan 1 (landscape v3): sideways the slim panel hangs from the top; the route sits right of it, clear of SOS and the speed box
    if (land) return { paddingTopLeft: [r.right + 30, 30], paddingBottomRight: [100, 30] };
    if (wide) return { paddingTopLeft: [r.right + 16, 80], paddingBottomRight: [60, 30] };
    return { paddingTopLeft: [24, 80], paddingBottomRight: [60, Math.max(0, innerHeight - r.top) + 20] };
  };

  function updSum() {
    const on = bar.querySelector('#routes [aria-pressed="true"]');
    if (sh.hidden !== !on) sh.hidden = !on;
    const all = [...bar.querySelectorAll('#routes [data-r]')];
    const ch = all.length > 1 ? all.map(b => { const sw = b.querySelector('.sw2'), col = sw ? sw.style.background : '#888';
      return `<button type="button" data-pick="${escH(b.dataset.r)}" aria-pressed="${b.getAttribute('aria-pressed') === 'true'}"><i style="background:${escH(col)}"></i>${escH(b.querySelector('.tm')?.textContent || '')}${b.querySelector('.tag-slow') ? `<b class="ds-slow">${escH(b.querySelector('.tag-slow').textContent)}</b>` : ''}</button>`; }).join('') : '';
    if (chips.dataset.sig !== ch) { chips.dataset.sig = ch; chips.innerHTML = ch; }
    if (chips.hidden !== !ch) chips.hidden = !ch;
    if (on) {
      const n = bar.querySelectorAll('#routes [data-r]').length;
      const tm = on.querySelector('.tm')?.textContent || '', ds = on.querySelector('.ds')?.textContent || '';
      const more = n > 1 ? ` · ${n} routes` : '';
      const h = `<b>${escH(tm)}</b>${escH(ds)}${escH(more)}`;
      if (sum.dataset.sig !== h) { sum.dataset.sig = h; sum.innerHTML = h; }
    } else {
      const m = document.getElementById('dirMsg'), t = m && !m.hidden ? m.textContent : '';
      if (sum.dataset.sig !== 't:' + t) { sum.dataset.sig = 't:' + t; sum.textContent = t; }
    }
  }
  new MutationObserver(updSum).observe(bar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-pressed', 'hidden'] });

  // Opening directions starts slim; closing clears the sheet.
  new MutationObserver(() => { if (bar.hidden) STATES.forEach(k => document.body.classList.remove('ds-' + k)); else set('min'); })
    .observe(bar, { attributes: true, attributeFilter: ['hidden'] });
  if (!bar.hidden) set('min');
  if (document.documentElement.classList.contains('shared-route')) appNote();

  // Tap the handle (or the bar while slim) to step up; drag up or down to move between sizes.
  let y0 = null, moved = 0, fromHead = false;
  function down(e) {
    const onGrab = e.target.closest('.ds-grab');
    const onHead = state === 'min' ? !e.target.closest('button:not(.ds-grab), a, input, select') : e.target.closest('.dh') && !e.target.closest('button, a');
    if (!onGrab && !onHead) return;
    y0 = e.clientY; moved = 0; fromHead = true;
  }
  function move(e) { if (y0 != null) moved = e.clientY - y0; }
  function up(e) {
    if (y0 == null) return; y0 = null; if (!fromHead) return;
    const i = STATES.indexOf(state);
    // Friday build (MJ's plan): the whole route in one tap: a tap opens the full sheet (dragging still stops halfway)
    if (Math.abs(moved) < 8) { set(state === 'full' ? 'min' : 'full', true); return; }
    if (moved < 0) set(STATES[Math.min(2, i + (moved < -160 ? 2 : 1))], true);
    else set(STATES[Math.max(0, i - (moved > 160 ? 2 : 1))], true);
  }
  bar.addEventListener('pointerdown', down);
  addEventListener('pointermove', move, { passive: true });
  addEventListener('pointerup', up); addEventListener('pointercancel', () => { y0 = null; });
  grab.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp') { e.preventDefault(); set(STATES[Math.min(2, STATES.indexOf(state) + 1)], true); }
    if (e.key === 'ArrowDown') { e.preventDefault(); set(STATES[Math.max(0, STATES.indexOf(state) - 1)], true); }
  });
  grab.addEventListener('click', e => { if (e.detail === 0) set(state === 'full' ? 'min' : 'full', true); });
  // Picking a route on the map while the list is open keeps the route in view.
  updSum();
})();
