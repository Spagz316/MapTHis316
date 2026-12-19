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
  pill.insertAdjacentElement('afterend', box);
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
  new MutationObserver(paint).observe(pill, { attributes: true, attributeFilter: ['hidden', 'style'] });
  new MutationObserver(paint).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  setInterval(paint, 800);
  paint();
  const css = document.createElement('style');
  css.textContent = `
  #trkPhoto { margin:6px 0 0 calc(50vw - 12px); transform:translateX(-50%); width:132px; display:flex; flex-direction:column; align-items:center; }
  #trkPhoto[hidden] { display:none; }
  #trkPhoto img { display:block; width:132px; height:auto; border-radius:12px; border:2px solid #fff; box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); transition:max-height .25s ease, opacity .2s ease; max-height:140px; }
  #trkPhoto.folded img { max-height:0; opacity:0; border-width:0; }
  #trkPhoto .tp-fold { margin-top:3px; width:36px; height:18px; padding:0; border:0; border-radius:9px; background:var(--bg, #fff); color:var(--muted, #5f6368); box-shadow:var(--shadow, 0 1px 4px rgba(0,0,0,.3)); display:grid; place-items:center; cursor:pointer; }
  #trkPhoto .tp-fold svg { transition:transform .2s; }
  #trkPhoto.folded .tp-fold svg { transform:rotate(180deg); }
  body.dark #trkPhoto img { border-color:#3c4043; }`;
  document.head.appendChild(css);
})();
