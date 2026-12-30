// MapTHis316 add-on: Key Server Address (MJ, Dec 19). A row in Layers, with the other relay addresses, for the address
// of MJ's key server on Cloudflare (relay/keys). With it, live traffic, the diesel price and 511 work for friends and
// beta testers who have no keys of their own. Your own key, where you have one, always comes first. The address is
// saved on this phone only (myMapKeyServer). Which feeds the server passes on comes from its /status, checked when you
// save and then at most once a day (myMapKeyServerFeeds, myMapKeyServerAt). No keys ever reach the phone.
(() => {
  const app = window.mapthis316, KS = window.mapthis316KS;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !KS || !menu) return;
  const store = app.store, toast = app.toast || (() => { }), esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const NAMES = { eia: 'Diesel Price', here: 'Live Traffic (HERE)', tomtom: 'Live Traffic (TomTom)', ct511: '511 Connecticut', ne511: '511 New Hampshire, Vermont and Maine', wz: 'Work Zones (Massachusetts)', tpims: 'Live Truck Parking' };
  const norm = raw => { let v = String(raw || '').trim(); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = 'https://' + v; try { const u = new URL(v); return u.protocol === 'https:' ? u.origin : ''; } catch { return ''; } };
  async function check(url) {
    const r = await fetch(url + '/status', { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status));
    const j = await r.json(); const feeds = (j.feeds || []).filter(f => NAMES[f]);
    store.set('myMapKeyServerFeeds', feeds.join(',')); store.set('myMapKeyServerAt', String(Date.now()));
    return feeds;
  }
  function refreshFeeds() {   // traffic, diesel and 511 pick the new list up straight away
    try { if (typeof traf !== 'undefined' && traf.on) trafBuild(); } catch { }
    try { if (typeof dieselChip === 'function') dieselChip(); } catch { }
    try { if (typeof l511 !== 'undefined' && l511.on && typeof load511 === 'function') load511(); } catch { }
    try { const w = app.workZones; if (w && w.on) w.load(true); } catch { }   // Build 133
    try { const p = app.liveParking; if (p && p.shown) p.load(true); } catch { }   // Build 136
    try { if (typeof updLegend === 'function') updLegend(); } catch { }
  }
  const row = document.createElement('button');
  row.type = 'button'; row.id = 'keySrvBtn'; row.className = 'shset';
  // sorted A to Z by its own label like every other row (MJ: everything is alphabetized)
  row.innerHTML = '<span class="aa" aria-hidden="true">\u2699</span><span>Key Server Address</span><small class="mh">Lets live traffic, 511 and the diesel price work without keys of your own. Typed on this phone only.</small>';
  row.addEventListener('click', async e => {
    e.stopPropagation(); if (!app.openDialog) return;
    const cur = KS.url(), on = KS.feeds();
    const r = await app.openDialog(`<h2>Key Server Address</h2>
      <p>Paste the key server address you were given, for example https://keys.yourname.workers.dev. It lets live traffic, the diesel price and 511 work without keys of your own.</p>
      <label for="ksAddr">Key Server Address</label><input id="ksAddr" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://\u2026workers.dev" value="${esc(cur)}">
      ${cur ? `<p class="n">${on.length ? 'It passes on: ' + on.map(f => esc(NAMES[f])).join(', ') + '.' : 'It isn\u2019t passing on any feeds yet.'}</p>` : ''}
      ${cur && on.includes('here') ? `<p class="n">HERE traffic comes under the <a href="https://www.here.com/en-gb/terms/here-end-user-terms" target="_blank" rel="noopener">HERE End User Terms</a>. The diesel price is from the U.S. Energy Information Administration.</p>` : ''}
      <p class="n">Saved on this phone only. Your own keys, where you have them, are used first.</p>
      <div class="row">${cur ? '<button value="clear" class="bad">Remove</button>' : ''}<button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`,
      () => { const i = document.getElementById('ksAddr'); i && i.focus(); });
    if (r === 'clear') { store.set('myMapKeyServer', ''); store.set('myMapKeyServerFeeds', ''); refreshFeeds(); toast('Key server address removed', 2200); return; }
    if (r !== 'ok') return;
    const raw = ((document.getElementById('ksAddr') || {}).value || '').trim();
    if (!raw) { store.set('myMapKeyServer', ''); store.set('myMapKeyServerFeeds', ''); refreshFeeds(); return; }
    const v = norm(raw); if (!v) { toast('That doesn\u2019t look like a key server address. It starts with https://', 3500); return; }
    store.set('myMapKeyServer', v);
    try { const f = await check(v); toast(f.length ? 'Key server saved. It passes on ' + f.map(x => NAMES[x]).join(', ') + '.' : 'Key server saved, but it isn\u2019t passing on any feeds yet.', 4500); }
    catch { store.set('myMapKeyServerFeeds', ''); toast('Saved, but the key server didn\u2019t answer. Check the address and your connection.', 4500); }
    refreshFeeds();
  });
  const anchor = menu.querySelector('#planesSetBtn');
  anchor ? anchor.before(row) : menu.appendChild(row);
  // at most once a day, and only with the screen on, see whether the server's list of feeds changed
  const at = +store.get('myMapKeyServerAt') || 0;
  // also straight away when an address is saved but its feed list was never read (a failed check at save time)
  if (KS.url() && (Date.now() - at > 864e5 || !at)) setTimeout(() => { if (!document.hidden) check(KS.url()).then(refreshFeeds).catch(() => { }); }, 8000);
  app.keyServer = { check, url: KS.url, feeds: KS.feeds };
})();
