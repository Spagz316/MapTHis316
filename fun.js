// MapTHis316 add-on: Fun Spots (MJ, Dec 23). A few famous, fun places get their own small cartoon pin, about the size of the
// other map icons, on every map: Area 51 (a little flying saucer zips across the screen when you tap it), the UFO Museum in
// Roswell, a gator and a crocodile in South Florida (the only place in the US where both live wild; they snap when tapped),
// the Uranus Fudge Factory on Route 66 in Missouri, and the National Museum of the Marine Corps by Quantico (tap for a photo).
// A switch in Layers > Places shows or hides them (on unless switched off). All the art is drawn here, so nothing is
// downloaded except the museum photo, and that only when its card opens. Animations run once per tap; no timers otherwise.
(() => {
  const app = window.mapthis316;
  if (!app || !app.map || !window.L) return;
  const { map } = app, store = app.store, KEY = 'myMapFun';
  const esc = app.esc || (s => String(s));
  const eyes = (x1, x2, y, r = 2.6) => `<circle cx="${x1}" cy="${y}" r="${r}" fill="#fff" stroke="#222" stroke-width=".9"/><circle cx="${x1 + .6}" cy="${y + .4}" r="${r * .45}" fill="#222"/>`
    + `<circle cx="${x2}" cy="${y}" r="${r}" fill="#fff" stroke="#222" stroke-width=".9"/><circle cx="${x2 + .6}" cy="${y + .4}" r="${r * .45}" fill="#222"/>`;
  const ART = {
    ufo: `<ellipse cx="16" cy="19" rx="13" ry="5" fill="#9e9e9e" stroke="#37474f" stroke-width="1.2"/><path d="M9 17c1-6 13-6 14 0Z" fill="#80deea" stroke="#37474f" stroke-width="1.2"/>`
      + `<circle cx="16" cy="12.5" r="2.6" fill="#76ff03" stroke="#33691e" stroke-width=".8"/><circle cx="15.3" cy="12" r=".7" fill="#000"/><circle cx="16.9" cy="12" r=".7" fill="#000"/>`
      + `<circle cx="8" cy="19.5" r="1.1" fill="#ffeb3b"/><circle cx="16" cy="21" r="1.1" fill="#ffeb3b"/><circle cx="24" cy="19.5" r="1.1" fill="#ffeb3b"/>`,
    alien: `<path d="M16 4c-6 0-9 4-9 9 0 6 5 12 9 14 4-2 9-8 9-14 0-5-3-9-9-9Z" fill="#8bc34a" stroke="#33691e" stroke-width="1.2"/>`
      + `<ellipse cx="12" cy="14" rx="2.8" ry="4" fill="#111" transform="rotate(-20 12 14)"/><ellipse cx="20" cy="14" rx="2.8" ry="4" fill="#111" transform="rotate(20 20 14)"/><path d="M13.5 22q2.5 1.6 5 0" stroke="#33691e" stroke-width="1.2" fill="none" stroke-linecap="round"/>`,
    gator: `<path d="M3 18c3-4 9-5 15-4l9-1c1.5 0 2 1.5 .5 2.2L19 17c-4 2-10 3-16 1Z" fill="#558b2f" stroke="#1b5e20" stroke-width="1.1"/>`
      + `<g class="jaw"><path d="M18 17.5l9 .3c1 .2 1 1.4 0 1.6L18 20Z" fill="#7cb342" stroke="#1b5e20" stroke-width="1"/></g>`
      + `<path d="M20 15.2l1 1 1-1 1 1 1-1" stroke="#fff" stroke-width=".8" fill="none"/>${eyes(15, 19.5, 11.5, 2.3)}`,
    croc: `<path d="M3 18c3-4 9-5 15-4l10-.5c1.2.1 1.4 1.3.2 1.8L19 17c-4 2-10 3-16 1Z" fill="#9e9d24" stroke="#5d4037" stroke-width="1.1"/>`
      + `<g class="jaw"><path d="M18 17.5l10 .2c1 .2 1 1.3 0 1.5L18 20Z" fill="#c0ca33" stroke="#5d4037" stroke-width="1"/></g>`
      + `<path d="M20 15.3l1 1.2 1-1.2 1 1.2 1-1.2 1 1.2" stroke="#fff" stroke-width=".8" fill="none"/>${eyes(15, 19.5, 11.5, 2.3)}`,
    fudge: `<rect x="6" y="11" width="20" height="15" rx="3" fill="#6d4c41" stroke="#3e2723" stroke-width="1.2"/><path d="M6 15h20" stroke="#8d6e63" stroke-width="1.5"/>`
      + `${eyes(12.5, 19.5, 19, 2.4)}<path d="M13.5 23q2.5 1.5 5 0" stroke="#efebe9" stroke-width="1.1" fill="none" stroke-linecap="round"/>`
      + `<circle cx="24" cy="7" r="3.2" fill="#4fc3f7" stroke="#01579b" stroke-width=".9"/><ellipse cx="24" cy="7" rx="5.5" ry="1.6" fill="none" stroke="#01579b" stroke-width=".9" transform="rotate(-18 24 7)"/>`,
    museum: `<circle cx="16" cy="16" r="14" fill="#0d1b3e" stroke="#c9a227" stroke-width="2"/><path d="M7 24 16 7l9 17Z" fill="#cfd8dc" stroke="#c9a227" stroke-width="1.2"/>`
      + `<path d="M16 7v-3" stroke="#c9a227" stroke-width="1.6" stroke-linecap="round"/>${eyes(13.3, 18.7, 17.5, 1.9)}<circle cx="18.7" cy="17.5" r="2.5" fill="none" stroke="#c9a227" stroke-width=".9"/>`
      + `<path d="M13.4 21.3l2.6 1.3 2.6-1.3v2.6l-2.6-1.3-2.6 1.3Z" fill="#c62828"/>`
  };
  const SPOTS = [
    { id: 'area51', art: 'ufo', name: 'Area 51', ll: [37.2431, -115.793], fact: 'The famous secret air base at Groom Lake, Nevada. The base is closed to the public: the nearest you can go is the guarded gate on public land, and the Extraterrestrial Highway (Nevada 375) runs nearby.', act: 'saucer' },
    { id: 'roswell', art: 'alien', name: 'International UFO Museum, Roswell', ll: [33.39369, -104.52296], fact: 'All about the 1947 Roswell UFO incident, on Main Street in Roswell, New Mexico.', addr: '114 N Main St, Roswell, NM 88203', act: 'wiggle' },
    { id: 'gator', art: 'gator', name: 'Alligator Country, Shark Valley', ll: [25.75693, -80.76536], fact: 'Alligators live across the Southeast. In the Everglades they share the water with crocodiles: South Florida is the only place in the US where both live wild.', addr: '36000 SW 8th St, Miami, FL 33194', act: 'snap' },
    { id: 'croc', art: 'croc', name: 'Crocodile Country, Flamingo', ll: [25.14128, -80.9239], fact: 'American crocodiles live wild in the US only here at the tip of Florida, around Florida Bay and the Keys.', addr: '1 Flamingo Lodge Hwy, Homestead, FL 33034', act: 'snap' },
    { id: 'uranus', art: 'fudge', name: 'Uranus Fudge Factory & General Store', ll: [37.82967, -92.10456], fact: 'The roadside fudge shop on old Route 66 off I-44 in Missouri, home of the jokes and the World\u2019s Largest Belt Buckle.', addr: '14400 State Hwy Z, St Robert, MO 65584', act: 'wiggle' },
    { id: 'usmc', art: 'museum', name: 'National Museum of the Marine Corps', ll: [38.54411, -77.34332], fact: 'The museum with the tall slanted spire that recalls the Iwo Jima flag raising, beside Marine Corps Base Quantico. Free to visit.', addr: '1775 Semper Fidelis Way, Triangle, VA 22172', act: 'wave',
      photo: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Marine_Corp_Museum_Exterior_View.jpg?width=320', credit: 'Photo: Bobt54, Wikimedia Commons, CC BY 3.0', link: 'https://commons.wikimedia.org/wiki/File:Marine_Corp_Museum_Exterior_View.jpg' } }
  ];
  const css = document.createElement('style');
  css.textContent = `
  .fun-pin { width:32px; height:32px; filter:drop-shadow(0 1px 2px rgba(0,0,0,.45)); transform-origin:50% 80%; }
  .fun-pin svg { width:32px; height:32px; display:block; overflow:visible; }
  .fun-pin.go-wiggle { animation:funWig .7s ease-in-out 1; }
  .fun-pin.go-wave { animation:funWig .9s ease-in-out 1; }
  .fun-pin.go-snap .jaw { animation:funSnap .25s ease-in-out 3; transform-origin:18px 18.5px; transform-box:view-box; }
  .fun-pin.go-saucer { animation:funHop .6s ease-in-out 1; }
  @keyframes funWig { 0%,100% { transform:rotate(0) } 20% { transform:rotate(-14deg) } 40% { transform:rotate(12deg) } 60% { transform:rotate(-8deg) } 80% { transform:rotate(5deg) } }
  @keyframes funSnap { 0%,100% { transform:rotate(0) } 50% { transform:rotate(22deg) } }
  @keyframes funHop { 0%,100% { transform:translateY(0) } 50% { transform:translateY(-8px) } }
  .fun-saucer { position:fixed; z-index:3000; width:34px; height:34px; left:-40px; top:30%; pointer-events:none; animation:funFly 2.4s ease-in-out 1 forwards; }
  @keyframes funFly { 0% { transform:translate(0,0) rotate(-8deg) } 35% { transform:translate(45vw,-6vh) rotate(6deg) } 55% { transform:translate(55vw,4vh) rotate(-6deg) } 100% { transform:translate(110vw,-14vh) rotate(10deg) } }
  @media (prefers-reduced-motion: reduce) { .fun-pin, .fun-pin .jaw, .fun-saucer { animation:none !important; } .fun-saucer { display:none; } }
  .fun-card img { width:100%; max-width:260px; border-radius:8px; margin:6px 0 2px; display:block; }
  .fun-card .cr { font-size:11px; color:var(--muted, #5f6368); }`;
  document.head.appendChild(css);
  // each pin sits on a small round badge in its own color, so it reads on any map, day or night
  const RING = { ufo: '#00897b', alien: '#33691e', gator: '#1b5e20', croc: '#827717', fudge: '#4e342e' };
  const svg = (a, bare) => `<svg viewBox="0 0 32 32" aria-hidden="true">${bare || !RING[a] ? '' : `<circle cx="16" cy="16" r="15" fill="#fffde7" stroke="${RING[a]}" stroke-width="2"/>`}`
    + (/gator|croc/.test(a) && !bare ? `<g transform="translate(-1.5 -1) scale(1.1)">${ART[a]}</g>` : ART[a]) + '</svg>';
  const layer = L.layerGroup();
  const play = (el, act) => { if (!el) return; el.classList.remove('go-' + act); void el.offsetWidth; el.classList.add('go-' + act); setTimeout(() => el.classList.remove('go-' + act), 1200); };
  function saucer() {
    if (document.querySelector('.fun-saucer')) return;
    const s = document.createElement('div'); s.className = 'fun-saucer'; s.innerHTML = svg('ufo', true); document.body.appendChild(s);
    setTimeout(() => s.remove(), 2600);
  }
  SPOTS.forEach(p => {
    const m = L.marker(p.ll, { icon: L.divIcon({ className: '', iconSize: [32, 32], iconAnchor: [16, 26], popupAnchor: [0, -24], html: `<div class="fun-pin" data-fun="${p.id}">${svg(p.art)}</div>` }),
      title: p.name, keyboard: false, pmIgnore: true, zIndexOffset: 200 });
    m.bindPopup(() => `<div class="pop fun-card"><b>${esc(p.name)}</b><p>${esc(p.fact)}</p>${p.addr ? `<p>${esc(p.addr)}</p>` : ''}`
      + (p.photo ? `<img src="${p.photo.src}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer"><a class="cr" href="${p.photo.link}" target="_blank" rel="noopener">${esc(p.photo.credit)}</a>` : '') + '</div>');
    m.on('click', () => { const el = m.getElement() && m.getElement().querySelector('.fun-pin'); play(el, p.act === 'saucer' ? 'saucer' : p.act); if (p.act === 'saucer') saucer(); });
    m.addTo(layer);
  });
  let on = store.get(KEY) !== '0';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'funBtn';
  function paint() {
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 32 32" width="22" height="22">${ART.ufo}</svg></span>Fun Spots<small class="mh">Cartoon pins at a few famous fun places, like Area 51 and the Florida gators. Tap one for a surprise.</small>`;
  }
  function set(v) { on = v; store.set(KEY, v ? '1' : '0'); if (v) layer.addTo(map); else map.removeLayer(layer); paint(); }
  btn.addEventListener('click', e => { e.stopPropagation(); set(!on); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#hospBtn') || menu.querySelector('#openBtn'); a ? a.after(btn) : menu.appendChild(btn); }
  set(on);
  app.fun = { SPOTS, layer, set, get on() { return on; }, saucer };
})();
