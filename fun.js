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
    jungle: `<g transform="translate(16 16) scale(.075)"><circle r="200" fill="#1b1446" stroke="#d4af37" stroke-width="14"/> <circle cx="70" cy="-100" r="46" fill="#f6f0c4"/><circle cx="92" cy="-112" r="42" fill="#1b1446"/> <g fill="#ffe98a"><circle cx="-110" cy="-90" r="6"/><circle cx="-50" cy="-140" r="4"/><circle cx="130" cy="-30" r="5"/><circle cx="-140" cy="-20" r="4"/><circle cx="10" cy="-60" r="3"/></g> <path d="M-185 60 Q-150 -40 -95 20 Q-80 -60 -20 0 Q10 -70 60 5 Q110 -45 135 30 Q175 0 188 60 Q150 180 0 190 Q-150 180 -185 60Z" fill="#14603a"/> <path d="M-170 90 Q-120 30 -70 85 Q-30 35 20 90 Q80 30 120 90 Q150 60 176 85 Q130 190 0 188 Q-130 185 -170 90Z" fill="#1f8a50"/> <path d="M-25 188 C40 160 -50 135 10 110 C40 98 30 85 18 78" fill="none" stroke="#6fe3e1" stroke-width="16" stroke-linecap="round"/> <g><ellipse cx="-68" cy="58" rx="22" ry="17" fill="#fff"/><ellipse cx="62" cy="58" rx="22" ry="17" fill="#fff"/><ellipse cx="-68" cy="58" rx="7" ry="15" fill="#e8a100"/><ellipse cx="62" cy="58" rx="7" ry="15" fill="#e8a100"/></g></g>`,
    falls: `<g transform="translate(16 16) scale(.075)"><clipPath id="fc-niagara"><circle r="193"/></clipPath> <g clip-path="url(#fc-niagara)"> <rect x="-200" y="-200" width="400" height="400" fill="#8fd0ff"/> <path d="M-180 -20 A180 180 0 0 1 180 -20" fill="none" stroke="#e53935" stroke-width="12"/> <path d="M-168 -20 A168 168 0 0 1 168 -20" fill="none" stroke="#ffb300" stroke-width="12"/> <path d="M-156 -20 A156 156 0 0 1 156 -20" fill="none" stroke="#43a047" stroke-width="12"/> <path d="M-200 -40 Q0 20 200 -40 L200 110 L-200 110Z" fill="#1976d2"/> <g stroke="#eaf7ff" stroke-width="13" stroke-linecap="round"><path d="M-150 -15V95M-105 -5V80M-60 5V100M-15 8V75M30 8V100M75 2V82M120 -8V96M165 -25V70"/></g> <rect x="-200" y="105" width="400" height="100" fill="#0d5fa8"/> <g fill="#fff"><circle cx="-140" cy="108" r="34"/><circle cx="-90" cy="120" r="42"/><circle cx="-30" cy="104" r="36"/><circle cx="30" cy="118" r="44"/><circle cx="90" cy="106" r="38"/><circle cx="145" cy="115" r="36"/></g> <g fill="#fff"><circle cx="-60" cy="55" r="9"/><circle cx="55" cy="45" r="7"/><circle cx="110" cy="60" r="10"/></g> </g> <circle r="200" fill="none" stroke="#d4af37" stroke-width="14"/></g>`,
    canyon: `<g transform="translate(16 16) scale(.075)"><clipPath id="fc-canyon"><circle r="193"/></clipPath> <g clip-path="url(#fc-canyon)"> <rect x="-200" y="-200" width="400" height="400" fill="#2a1650"/> <rect x="-200" y="-70" width="400" height="80" fill="#6b2a6e"/> <circle cx="0" cy="-45" r="70" fill="#f08a3c"/> <g fill="#ffe98a"><circle cx="-110" cy="-120" r="5"/><circle cx="-30" cy="-160" r="4"/><circle cx="90" cy="-135" r="6"/><circle cx="140" cy="-80" r="3"/></g> <path d="M-200 -30H-95L-80 10H-60L-20 90L0 200H-200Z" fill="#a8431f"/> <path d="M200 -45H105L92 -5H68L28 85L0 200H200Z" fill="#b8501f"/> <path d="M-200 25H-85L-70 45H-48L-25 95H-200Z M200 15H85L70 40H50L30 90H200Z" fill="#d9772e"/> <path d="M-200 105H-25L-15 130H-200Z M200 100H30L18 128H200Z" fill="#7d2f1c"/> <path d="M-20 92C25 115 -30 140 5 165C30 182 -5 195 0 205" fill="none" stroke="#6fe3e1" stroke-width="15" stroke-linecap="round"/> <ellipse cx="0" cy="50" rx="34" ry="34" fill="#6fe3e1" opacity=".22"/> <g fill="#eafffd"><ellipse cx="-11" cy="50" rx="7" ry="10"/><ellipse cx="11" cy="50" rx="7" ry="10"/></g> <path d="M-140 -88q18 -20 36 0q18 -20 36 0q-18 -6 -36 12q-18 -18 -36 -12Z" fill="#140a26"/> </g> <circle r="200" fill="none" stroke="#d4af37" stroke-width="14"/></g>`,
    geyser: `<g transform="translate(16 16) scale(.075)"><clipPath id="fc-yellowstone"><circle r="193"/></clipPath> <g clip-path="url(#fc-yellowstone)"> <rect x="-200" y="-200" width="400" height="400" fill="#10233f"/> <path d="M-200 -110C-90 -175 -20 -70 80 -140S180 -130 200 -160V-100C150 -80 100 -110 40 -75S-110 -110 -200 -55Z" fill="#35d9a0" opacity=".55"/> <g fill="#ffe98a"><circle cx="-120" cy="-150" r="5"/><circle cx="110" cy="-70" r="4"/><circle cx="-135" cy="-30" r="4"/><circle cx="140" cy="-30" r="5"/></g> <path d="M-200 80L-110 -10L-55 55L10 -5L90 65L140 15L200 75V200H-200Z" fill="#14603a"/> <rect x="-200" y="90" width="400" height="110" fill="#8a6a3a"/> <ellipse cx="0" cy="135" rx="140" ry="46" fill="#f08a3c"/><ellipse cx="0" cy="135" rx="112" ry="36" fill="#ffd23f"/><ellipse cx="0" cy="135" rx="82" ry="27" fill="#43c6b4"/><ellipse cx="0" cy="135" rx="46" ry="16" fill="#1467a8"/> <g fill="#eef8ff"><path d="M-14 130C-22 60 -30 10 -12 -60H12C30 10 22 60 14 130Z"/><circle cx="0" cy="-72" r="34"/><circle cx="-32" cy="-52" r="22"/><circle cx="34" cy="-50" r="24"/><circle cx="-10" cy="-104" r="20"/><circle cx="20" cy="-96" r="17"/></g> <g transform="translate(-118,62)" fill="#3a2415"><path d="M-48 40V10C-48 -28 -5 -42 18 -20C35 -18 52 -8 52 14L42 30H30V44H18V28H-22V44H-34V30Z"/><path d="M26 -16q4 -16 16 -18q-8 10 -4 20Z" fill="#e8dcc0"/><circle cx="34" cy="0" r="5" fill="#ffd23f"/></g> </g> <circle r="200" fill="none" stroke="#d4af37" stroke-width="14"/></g>`,
    ice: `<g transform="scale(.2)"><defs><radialGradient id="fc-ant-s" cx="50%" cy="40%" r="65%"><stop offset="0" stop-color="#2b2a63"/><stop offset="1" stop-color="#0b0a1c"/></radialGradient></defs> <circle cx="80" cy="80" r="74" fill="url(#fc-ant-s)" stroke="#c9a227" stroke-width="5"/> <g fill="#fff" opacity=".8"><circle cx="34" cy="50" r="1.4"/><circle cx="124" cy="42" r="1.8"/><circle cx="116" cy="70" r="1.1"/><circle cx="46" cy="28" r="1.2"/><circle cx="102" cy="22" r="1"/></g> <path d="M62 52 L40 108 H120 L98 52 Z" fill="#7dfcc0" opacity=".2"/> <ellipse cx="80" cy="40" rx="15" ry="11" fill="#7dfcc0"/> <ellipse cx="80" cy="47" rx="31" ry="9" fill="#9aa3b8"/> <g fill="#ffe27a"><circle cx="62" cy="48" r="2.4"/><circle cx="80" cy="51" r="2.4"/><circle cx="98" cy="48" r="2.4"/></g> <path d="M80 66 L122 118 H38 Z" fill="#c9a227"/><path d="M80 66 L122 118 H80 Z" fill="#8a6d18"/> <path d="M68 96 Q80 86 92 96 Q80 106 68 96 Z" fill="#0b0a1c"/><circle cx="80" cy="96" r="3.6" fill="#7dfcc0"/> <path d="M18 116 L34 108 L48 118 L66 112 L82 121 L100 113 L116 119 L130 108 L142 116 Q128 146 80 154 Q32 146 18 116 Z" fill="#dff3ff"/> <path d="M34 108 L40 128 L48 118 Z M100 113 L108 134 L116 119 Z" fill="#a9d6f2"/></g>`,
    oldman: `<path d="M6 27V18l3-4 2-6 4-3 4 2 1 3-2 2 2 2-2 1 1 2-3 1 1 2-3 2 1 3-1 2Z" fill="#9e9e9e" stroke="#424242" stroke-width="1"/><path d="M17 10l-2 1M18 15l-3 .5M16 19l-2 .5" stroke="#424242" stroke-width="1" stroke-linecap="round"/><circle cx="16" cy="12.5" r=".9" fill="#212121"/><path d="M19 27l4-7 4 7Z" fill="#66bb6a" stroke="#2e7d32" stroke-width=".8"/>`,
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
    { id: 'amazon', art: 'jungle', name: 'The Amazon Rainforest', ll: [-3.4653, -62.2159], fact: 'The largest rainforest on Earth, spread across nine countries in South America and home to about one in ten of all known kinds of plants and animals.', act: 'wiggle' },
    { id: 'niagara', art: 'falls', name: 'Niagara Falls', ll: [43.0799, -79.0747], fact: 'Three waterfalls on the Niagara River between New York and Ontario. Horseshoe Falls is the biggest; on a sunny day you often see a rainbow in the spray.', addr: '332 Prospect St, Niagara Falls, NY 14303', act: 'wiggle' },
    { id: 'canyon', art: 'canyon', name: 'Grand Canyon', ll: [36.0619, -112.1076], fact: 'A mile-deep canyon carved by the Colorado River over millions of years. Mather Point by the South Rim visitor center is the classic first look; sunset turns the rock walls purple and gold.', addr: 'Grand Canyon Visitor Center, S Entrance Rd, Grand Canyon Village, AZ 86023', act: 'wiggle' },
    { id: 'yellowstone', art: 'geyser', name: 'Old Faithful, Yellowstone', ll: [44.4605, -110.8281], fact: 'The first national park in the world, full of geysers and hot springs. Old Faithful erupts about every hour and a half; stay on the boardwalks, the ground and water are scalding.', addr: 'Old Faithful, Yellowstone National Park, WY 82190', act: 'wiggle' },
    { id: 'antarctica', art: 'ice', name: 'Antarctica', ll: [-64.7743, -64.0538], fact: 'The coldest, windiest and driest continent, almost all of it under ice. Nobody lives there for good: only scientists at research stations, like Palmer Station here on the Antarctic Peninsula.', act: 'wiggle' },
    { id: 'oldman', art: 'oldman', name: 'Old Man of the Mountain Memorial', ll: [44.1607, -71.6828], fact: 'New Hampshire\u2019s famous rock face on Cannon Mountain, the state symbol. The face fell in 2003; at the memorial by Profile Lake, steel profilers line up to show you where he looked out over the notch.', addr: 'Profile Lake, Franconia Notch Pkwy, Franconia, NH 03580', act: 'wiggle' },
    { id: 'usmc', art: 'museum', name: 'National Museum of the Marine Corps', ll: [38.54411, -77.34332], fact: 'The museum with the tall slanted spire that recalls the Iwo Jima flag raising, beside Marine Corps Base Quantico. Free to visit.', addr: '1775 Semper Fidelis Way, Triangle, VA 22172', act: 'wave',
      photo: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Marine_Corp_Museum_Exterior_View.jpg?width=320', credit: 'Photo: Bobt54, Wikimedia Commons, CC BY 3.0', link: 'https://commons.wikimedia.org/wiki/File:Marine_Corp_Museum_Exterior_View.jpg' } }
  ];
  const css = document.createElement('style');
  css.textContent = `
  .fun-pin { width:32px; height:32px; border-radius:50%; box-shadow:0 1px 3px rgba(0,0,0,.45); transform-origin:50% 80%; }   /* no filter: on phones it redrew the pin after each zoom, so it seemed to jump */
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
  const RING = { ufo: '#00897b', alien: '#33691e', gator: '#1b5e20', croc: '#827717', fudge: '#4e342e', oldman: '#546e7a' };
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
