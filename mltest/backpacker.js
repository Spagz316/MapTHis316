// MapTHis316 add-on: the backpacker you can tap (MJ, Dec 24). On the Land Nav & Trails Map, every menu with the dotted
// trails background gets one small backpacker in its bottom right corner: the same backpacker as the menu background and
// My Travels (316 on the pack lid, compass on the hip belt), not a new drawing. Tap him and he opens big, like a Fun
// Spot's tap picture, so both Easter eggs are easy to see; tap anywhere or press Escape to close. Nothing on other maps.
// Battery: drawn here, no downloads, no timers; menus are only checked when they're redrawn or the map changes.
(() => {
  const app = window.mapthis316;
  if (!app) return;
  const body = document.body;
  // the backpacker from My Travels / the trails background (menu-groups.js, menu-fit.js), at full strength
  const art = (c, belt, face, egg) => `<svg viewBox="8 6 82 120" aria-hidden="true"><g fill="${c}"><path d="M38 12c10-8 26-8 36 0h-36Z"/><circle cx="56" cy="22" r="10"/><rect x="14" y="34" width="26" height="38" rx="9"/><rect x="16" y="24" width="26" height="12" rx="6"/><path d="M40 34l22-1 2 40-22 1Z"/><path d="M62 40l12 13 8 5-3 4-9-5-10-11Z"/><path d="M46 74l-8 26-10 18 7 3 11-19 7-24Z"/><path d="M56 74l10 18 4 26h8l-4-28-10-18Z"/></g>`
    + `<path d="M80 50l5 66" stroke="${c}" stroke-width="3" stroke-linecap="round"/><rect x="42" y="68" width="22" height="4" rx="2" fill="${belt}"/><path d="M47 72l-1 6" stroke="${belt}" stroke-width="1.4"/>`
    + `<circle cx="46" cy="82" r="5" fill="${face}" stroke="${egg}" stroke-width="1.8"/><path d="M46 78.5l1.4 3.5h-2.8Z" fill="#d32f2f"/><path d="M46 85.5l1.4-3.5h-2.8Z" fill="#1a237e"/>`
    + `<text x="29" y="33.5" font-family="Arial,sans-serif" font-size="9" font-weight="800" text-anchor="middle" fill="${egg}">316</text></svg>`;
  const DAY = art('#2e7d32', '#2c3e5c', '#fff', '#c45100'), NIGHT = art('#81c784', '#d0dbef', '#e8eef9', '#ffab70');
  // the menus with the trails background on this map (menu-fit.js), less the folded Screen & Battery block inside More
  const SEL = ['#menu', '#rpHist', '#mtTools', '#results', '#helpList', '#routeMenu', '.layers .lmenu', '#dlg'];   // Help: its scrolling list, so he sits clear of Send a Suggestion
  const onAt = () => (app.curMap || 'main') === 'at';
  const watched = new WeakSet();
  let big = null, from = null;
  function make(host) {
    const li = host.tagName === 'UL' || host.tagName === 'OL';
    const el = document.createElement(li ? 'li' : 'div');
    el.className = 'mt-bp';
    if (host.classList.contains('lmenu')) el.classList.add('lm-note');   // the Layers menu leaves notes where they are (menu-groups.js)
    const t = li ? document.createElement('div') : el;
    if (li) { el.setAttribute('role', 'none'); el.appendChild(t); t.className = 'mt-bp-i'; }
    t.setAttribute('role', 'button'); t.tabIndex = 0;
    t.setAttribute('aria-label', 'Backpacker: tap to see him big'); t.title = 'Backpacker';
    t.innerHTML = `<span class="bp-d">${DAY}</span><span class="bp-n">${NIGHT}</span>`;
    const go = e => { e.preventDefault(); e.stopPropagation(); open(host, t); };
    t.addEventListener('click', go);
    t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(e); });
    t.addEventListener('pointerdown', e => e.stopPropagation());
    // scrolling menus keep him in the corner as they scroll; the rest pin him to the corner
    const sc = /(auto|scroll)/.test(getComputedStyle(host).overflowY);
    el.classList.add(sc ? 'bp-st' : 'bp-ab');
    return el;
  }
  function ensure() {
    if (!onAt()) return;
    SEL.forEach(s => document.querySelectorAll(s).forEach(h => {
      if (h.id === 'bpBig' || h.closest('#bpBig')) return;
      if (!h.querySelector(':scope > .mt-bp')) h.appendChild(make(h));
      // a menu that redraws its insides gets him back (at most a few times a second, so two add-ons can never ping-pong)
      if (!watched.has(h)) { watched.add(h); let n = 0, t0 = 0;
        new MutationObserver(() => { if (!onAt() || h.querySelector(':scope > .mt-bp')) return; const now = Date.now(); if (now - t0 > 1000) { t0 = now; n = 0; } if (++n > 3) { if (!h._bpLater) h._bpLater = setTimeout(() => { h._bpLater = 0; if (onAt() && !h.querySelector(':scope > .mt-bp')) h.appendChild(make(h)); }, 1100); return; } h.appendChild(make(h)); }).observe(h, { childList: true }); }
    }));
  }
  function open(host, t) {
    close();
    from = t;
    big = document.createElement('dialog');
    big.id = 'bpBig'; big.setAttribute('aria-label', 'The trail backpacker, big');
    big.innerHTML = `<div class="bp-card"><span class="bp-d">${DAY}</span><span class="bp-n">${NIGHT}</span><p>Tap anywhere to close</p></div>`;
    // inside the menu he came from, so the menu doesn't take the tap as a tap outside it
    (host.tagName === 'UL' || host.tagName === 'OL' ? t.parentNode : host).appendChild(big);
    big.addEventListener('click', e => { e.stopPropagation(); close(); });
    big.addEventListener('pointerdown', e => e.stopPropagation());
    big.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
    big.addEventListener('cancel', e => { e.preventDefault(); close(); });
    try { big.showModal(); } catch { big.setAttribute('open', ''); }
  }
  function close() {
    if (!big) return;
    const b = big; big = null;
    try { b.close(); } catch { }
    b.remove();
    if (from && from.isConnected) { try { from.focus({ preventScroll: true }); } catch { } }
    from = null;
  }
  document.addEventListener('mapthis316:map', () => setTimeout(ensure, 0));
  ensure();

  const css = document.createElement('style');
  css.textContent = `
  .mt-bp { display:none; }
  body.mt-on-at .mt-bp { display:block; }
  .mt-bp, .mt-bp-i { width:34px; height:40px; box-sizing:border-box; padding:2px 4px; border-radius:10px; cursor:pointer; list-style:none; z-index:3; }
  .mt-bp.bp-st { position:sticky; bottom:4px; order:9999; flex:none; align-self:flex-end; margin:2px 2px 0 auto; }
  .mt-bp.bp-ab { position:absolute; right:6px; bottom:6px; }
  .layers .lmenu .mt-bp.bp-st { margin:2px 2px 0 auto; }
  li.mt-bp { padding:0; border:0 !important; background:none !important; }
  .mt-bp svg, #bpBig svg { display:block; width:100%; height:100%; }
  .mt-bp .bp-d, .mt-bp .bp-n, #bpBig .bp-d, #bpBig .bp-n { display:block; width:100%; height:100%; }
  .mt-bp .bp-n, #bpBig .bp-n, body.dark .mt-bp .bp-d, body.dark #bpBig .bp-d { display:none; }
  body.dark .mt-bp .bp-n, body.dark #bpBig .bp-n { display:block; }
  .mt-bp:focus-visible, .mt-bp-i:focus-visible { outline:2px solid #1a73e8; outline-offset:1px; }
  #bpBig { padding:0; border:0; background:transparent !important; background-image:none !important; outline:0 !important; max-width:none; max-height:none; overflow:visible; }
  #bpBig::backdrop { background:rgba(0,0,0,.55); }
  #bpBig .bp-card { width:min(250px, 76vw); padding:16px 16px 10px; border-radius:22px; background:#fff; outline:3px solid #1a73e8; outline-offset:-3px; box-shadow:0 6px 24px rgba(0,0,0,.5); text-align:center; cursor:pointer; }
  #bpBig .bp-card > span { height:min(300px, 50vh); }
  #bpBig p { margin:8px 0 0; font:600 13px/1.2 system-ui, sans-serif; color:#5f6368; }
  body.dark #bpBig .bp-card { background:#172238; outline-color:#8ab4f8; }
  body.dark #bpBig p { color:#bdc1c6; }
  @media (prefers-reduced-motion: no-preference) { #bpBig[open] .bp-card { animation:bpPop .22s ease-out 1; } }
  @keyframes bpPop { from { transform:scale(.6); opacity:.4; } to { transform:none; opacity:1; } }`;
  document.head.appendChild(css);
  app.backpacker = { ensure, open, close, get isOpen() { return !!big; } };
})();
