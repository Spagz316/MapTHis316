// MapTHis316 add-on: sorts the layers menu (the stacked-squares button) into short groups that open one at a time.
// - Street, Satellite, Satellite + labels and Terrain stay at the top, always in view.
// - Every other switch goes into a group with a heading. Tap a heading to open it; the one you opened last stays open
//   next time (myMapMenuGroup). A heading shows how many of its switches are on, so nothing is lost when it's closed.
// - Switches that add-ons put in later land in their group too; anything new and unknown goes under "More".
// Nothing about what a switch does changes: only where it sits.
// - MJ's rule (Dec 18): the menu is A to Z. Sections are in alphabetical order (More last), and the switches inside each
//   section are in alphabetical order of their labels; a key or note that belongs to a switch stays right under it.
(() => {
  const menu = document.querySelector('.layers .lmenu');
  if (!menu) return;
  const KEY = 'myMapMenuGroup';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const GROUPS = [
    { id: 'screen', name: 'Screen and battery', ids: ['bigText', 'nightBtn', 'hivisBtn', 'saverBtn', 'cleanDriveBtn', 'zoomBtnsBtn', 'screenOnBtn', 'bgTrackBtn'] },
    { id: 'trip', name: 'Trip planning', ids: ['tpRouteBtn', 'tpTripBtn', 'geofBtn', 'fuelEcoBtn', 'tpFuelBtn', 'tpStopsBtn', 'tpExitBtn'] },
    { id: 'drive', name: 'Driving', ids: ['speedoBtn', 'gradeBtn', 'stateAlertBtn', 'mmBtn'] },
    { id: 'landnav', name: 'Land Nav & Trails', ids: ['gridBtn', 'liveLLBtn', 'ctrBtn', 'crumbsBtn', 'crumbsSetBtn', 'trailsBtn', 'elevBtn', 'grnBtn', 'atLineBtn', 'atStopsBtn', 'atHeadsBtn', 'atWaterBtn'] },
    { id: 'truck', name: 'Trucking', ids: ['hgvBtn', 'wtBtn', 'lowbBtn', 'lcbBtn', 'headsUpBtn', 'headsUpVoiceBtn', 'notrBtn', 'tparkBtn', 'dieselBtn', 'vehLyrBtn'] },
    { id: 'traffic', name: 'Traffic and weather', ids: ['trafBtn', 'trafKeyBtn', 'b511Btn', 'radarBtn', 'goldBtn'] },
    { id: 'stores', name: 'Stores', ids: ['storeDunkinBtn', 'storeHomeDepotBtn'] },
    { id: 'places', name: 'Places', ids: ['openBtn', 'open24Btn', 'hospBtn', 'pinGroupsBtn', 'wikiBtn', 'radioBtn'] },
    { id: 'lines', name: 'Lines and areas', ids: ['bndBtn', 'railBtn', 'powerBtn', 'areaBtn', 'waterBtn'] },
    { id: 'live', name: 'Live planes and ships', ids: ['planesBtn', 'planesSetBtn', 'shipsBtn', 'shipsSetBtn', 'liveTimerBtn'] },
    { id: 'more', name: 'More', ids: [] }];
  const home = new Map(); GROUPS.forEach(g => g.ids.forEach((id, k) => home.set(id, { g, k })));
  const legend = menu.querySelector('#legend');
  const box = {};
  let open = ls.get(KEY) || '';

  [...GROUPS].sort((a, b) => a.id === 'more' ? 1 : b.id === 'more' ? -1 : a.name.localeCompare(b.name)).forEach(g => {
    const w = document.createElement('div'); w.className = 'lgrp'; w.dataset.g = g.id;
    w.innerHTML = `<button type="button" class="lg-h" aria-expanded="false"><span class="lg-t"></span><span class="lg-n" hidden></span><svg class="lg-c" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m8 10 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="lg-b" hidden></div>`;
    w.querySelector('.lg-t').textContent = g.name;
    w.querySelector('.lg-h').addEventListener('click', e => { e.stopPropagation(); setOpen(open === g.id ? '' : g.id); });
    box[g.id] = { w, body: w.querySelector('.lg-b'), head: w.querySelector('.lg-h'), g };
    if (legend) menu.insertBefore(w, legend); else menu.appendChild(w);
  });

  // where an item sits inside its group: in the order above; a block that follows a switch (like the clearance key
  // under Low Clearance Bridges) stays right after it
  // a switch's place is its label, A to Z (the little picture in front of it doesn't count)
  const label = el => [...el.childNodes].filter(n => !(n.classList && (n.classList.contains('aa') || n.tagName === 'svg'))).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim().toLowerCase();
  function rank(el) {
    if (el.dataset.lgr != null) return el.dataset.lgr;
    return label(el);
  }
  function place(el) {
    if (!el || el.parentNode !== menu || el.classList.contains('lgrp') || el === legend) return;
    if (el.tagName === 'HR' || (el.tagName === 'BUTTON' && el.dataset.base)) return;   // map styles stay on top
    let h = home.get(el.id), target, r;
    if (!h && el.tagName !== 'BUTTON') {
      // a key or note that belongs to the switch just above it
      const prev = el._lgPrev || el.previousElementSibling, ph = prev && (prev.dataset.lgr != null || home.get(prev.id)) ? prev : null;
      if (ph && ph.parentNode === menu) place(ph);
      const host = ph && ph.closest('.lg-b');
      target = host ? host : box.more.body; r = (ph ? rank(ph) : '\uffff') + '\u0001';
    } else { target = h ? box[h.g.id].body : box.more.body; r = label(el); }
    el.dataset.lgr = r;
    const after = [...target.children].find(c => rank(c) > r);
    target.insertBefore(el, after || null);
  }
  function sweep() {
    const kids = [...menu.children];
    kids.forEach(el => { if (el.tagName !== 'BUTTON' && el.tagName !== 'HR' && !el.id && !el.classList.contains('lgrp')) el._lgPrev = el.previousElementSibling; });
    kids.forEach(place); paint();
  }
  const setHidden = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  const setAttr = (el, k, v) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
  function paint() {
    GROUPS.forEach(g => {
      const b = box[g.id], items = [...b.body.children].filter(c => !c.hidden);
      setHidden(b.w, !items.length);
      const n = b.body.querySelectorAll('button[aria-pressed="true"]:not([hidden])').length;
      const ne = b.head.querySelector('.lg-n'), t = n ? `${n} on` : '';
      setHidden(ne, !n); if (ne.textContent !== t) ne.textContent = t;
      const isOpen = open === g.id && items.length > 0;
      setHidden(b.body, !isOpen); setAttr(b.head, 'aria-expanded', String(isOpen));
      if (b.w.classList.contains('open') !== isOpen) b.w.classList.toggle('open', isOpen);
      setAttr(b.head, 'aria-label', `${g.name}${n ? `, ${n} on` : ''}, ${isOpen ? 'open' : 'closed'}`);
    });
  }
  function setOpen(id) { open = id; ls.set(KEY, id); paint(); }

  // add-ons add their switches as they load, and some switches show or hide with the map you're on
  new MutationObserver(ms => {
    let move = false;
    let look = false;
    ms.forEach(m => {
      if (m.type === 'childList' && m.target === menu && m.addedNodes.length) move = true;
      else if (m.type === 'attributes' && !m.target.classList.contains('lgrp') && !m.target.classList.contains('lg-b') && !m.target.classList.contains('lg-n') && !m.target.classList.contains('lg-h')) look = true;
    });
    if (move) sweep(); else if (look) paint();
  }).observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'hidden'] });
  sweep();
  if (document.readyState !== 'complete') addEventListener('load', () => setTimeout(sweep, 0));

  const css = document.createElement('style');
  css.textContent = `
  .layers .lmenu .lgrp { border-top:1px solid var(--line, #dadce0); }
  .layers .lmenu .lgrp[hidden] { display:none; }
  .layers .lmenu .lg-h { font-weight:700; justify-content:space-between; min-height:40px; }
  .layers .lmenu .lg-h .lg-t { flex:1; }
  .layers .lmenu .lg-n { font:700 11px/1 system-ui, sans-serif; color:var(--blue, #1a73e8); background:rgba(26,115,232,.12); border-radius:9px; padding:3px 7px; }
  .layers .lmenu .lg-n[hidden] { display:none; }
  .layers .lmenu .lg-c { flex:none; transition:transform .15s; }
  .layers .lmenu .lgrp.open .lg-c { transform:rotate(180deg); }
  .layers .lmenu .lg-b { padding:0 0 4px 6px; }
  .layers .lmenu .lg-b[hidden] { display:none; }
  body.dark .layers .lmenu .lg-n { color:#8ab4f8; background:rgba(138,180,248,.16); }
  body.hivis .layers .lmenu .lg-h { color:#000; }
  body.dark.hivis .layers .lmenu .lg-h { color:#fff; }
  body:has(.layers .lmenu:not([hidden])) #spWrap { visibility:hidden; }`;
  document.head.appendChild(css);
  (window.mapthis316 = window.mapthis316 || {}).menuGroups = { groups: GROUPS, setOpen, sweep, get open() { return open; } };
})();
