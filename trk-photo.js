// MapTHis316 add-on: MJ's truck photo under the New England Trucking Map's banner (MJ, Dec 19).
// "Not an icon, but so right below that trucking banner. Just a smaller image of a truck." ... "keep the scenery".
// - Shows only on the New England Trucking Map, centred under the map name, whenever the banner shows.
// - It folds away: the small arrow under the photo tucks it up, and the same arrow brings it back (myMapTrkPhoto).
// - The licence plate is taken out of the image file itself (MJ, Dec 19), since the website is public.
(() => {
  const KEY = 'myMapTrkPhoto';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const pill = document.getElementById('mapPill');
  if (!pill) return;
  const box = document.createElement('div');
  box.id = 'trkPhoto'; box.hidden = true;
  box.innerHTML = '<img src="img/truck-trk.webp" width="132" height="128" alt="A white Peterbilt dump truck on a New England road, with the sun behind it" decoding="async"><button type="button" class="tp-fold" aria-expanded="true" aria-label="Hide the truck photo"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  // MJ (Dec 19): "remove the photo under the banner for now." The small photo is not put on the page; the title card below stays.
  const UNDER_BANNER = false;
  if (UNDER_BANNER) pill.insertAdjacentElement('afterend', box);
  const fold = box.querySelector('.tp-fold');
  let folded = ls.get(KEY) === '0';
  function paint() {
    const m = (window.mapthis316 && window.mapthis316.curMap) || 'main';
    const pillShown = !pill.hidden && getComputedStyle(pill).display !== 'none';
    const show = m === 'trk' && pillShown;
    if (box.hidden !== !show) box.hidden = !show;
    box.classList.toggle('folded', folded);
    fold.setAttribute('aria-expanded', String(!folded));
    fold.setAttribute('aria-label', folded ? 'Show the truck photo' : 'Hide the truck photo');
  }
  fold.addEventListener('click', e => { e.stopPropagation(); folded = !folded; ls.set(KEY, folded ? '0' : '1'); paint(); });
  box.addEventListener('click', e => e.stopPropagation());
  if (UNDER_BANNER) {
    new MutationObserver(paint).observe(pill, { attributes: true, attributeFilter: ['hidden', 'style'] });
    new MutationObserver(paint).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('mapthis316:map', () => setTimeout(paint, 0));
    setInterval(() => { if (!document.hidden) paint(); }, 5000);
    paint();
  }

  // Title card (MJ, Dec 19: "Let's do that, but change it to 3 seconds."): switching to the trucking map shows the whole
  // photo full screen for 3 seconds, then it fades into the map. A tap anywhere skips it. The map keeps loading underneath.
  let card = null, cardT = 0;
  function titleCard() {
    if (card) return;
    card = document.createElement('div'); card.id = 'trkCard'; card.setAttribute('role', 'img');
    card.setAttribute('aria-label', 'MJ\u2019s truck photo. Tap to skip.');
    card.innerHTML = '<i></i><img src="img/truck-trk.webp" alt="">';
    const done = () => { if (!card) return; clearTimeout(cardT); const c = card; card = null; c.classList.add('out'); setTimeout(() => c.remove(), 650); };
    card.addEventListener('pointerdown', e => { e.preventDefault(); done(); });
    document.body.appendChild(card);
    cardT = setTimeout(done, 3000);
  }
  let lastMap = null;
  document.addEventListener('mapthis316:map', e => { const id = e.detail; if (id === 'trk' && lastMap && lastMap !== 'trk') titleCard(); lastMap = id; });
  setTimeout(() => { if (lastMap == null) lastMap = (window.mapthis316 && window.mapthis316.curMap) || 'main'; }, 0);
  const css = document.createElement('style');
  css.textContent = `
  #trkPhoto { margin:6px 0 0 calc(50vw - 12px); transform:translateX(-50%); width:132px; display:flex; flex-direction:column; align-items:center; }
  #trkPhoto[hidden] { display:none; }
  #trkPhoto img { display:block; width:132px; height:auto; border-radius:12px; border:2px solid #fff; box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); transition:max-height .25s ease, opacity .2s ease; max-height:140px; }
  #trkPhoto.folded img { max-height:0; opacity:0; border-width:0; }
  #trkPhoto .tp-fold { margin-top:3px; width:36px; height:18px; padding:0; border:0; border-radius:9px; background:var(--bg, #fff); color:var(--muted, #5f6368); box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); display:grid; place-items:center; cursor:pointer; }
  #trkPhoto .tp-fold svg { transition:transform .2s; }
  #trkPhoto.folded .tp-fold svg { transform:rotate(180deg); }
  body.dark #trkPhoto img { border-color:#3c4043; }
  #trkCard { position:fixed; inset:0; z-index:5000; background:#0c1f3a; display:grid; place-items:center; overflow:hidden; animation:trkIn .35s ease; cursor:pointer; }
  #trkCard i { position:absolute; inset:-30px; background:url("img/truck-trk.webp") center/cover no-repeat; filter:blur(22px) brightness(.55); }
  #trkCard img { position:relative; width:100%; height:100%; object-fit:contain; }
  #trkCard.out { opacity:0; transition:opacity .6s ease; pointer-events:none; }
  @keyframes trkIn { from { opacity:0; } to { opacity:1; } }
  @media (prefers-reduced-motion: reduce) { #trkCard, #trkCard.out { animation:none; transition:none; } }`;
  document.head.appendChild(css);
})();
