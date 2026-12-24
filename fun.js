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
    katahdin: `<path d="M3 25 12 10l4 5 3-4 10 14Z" fill="#5d4037"/><path d="M12 10l-2.2 3.6 2.2-1 1.6 1.6L16 15Z" fill="#fff"/><path d="M3 25h26" stroke="#2e7d32" stroke-width="2.4"/><path d="M5 25l2-4 2 4M22 25l2-4 2 4" fill="#2e7d32"/><circle cx="24" cy="8" r="2.8" fill="#ffb300"/>`,
    choc: `<rect x="7" y="8" width="18" height="17" rx="2" fill="#5d4037" stroke="#3e2723" stroke-width="1"/><path d="M13 8v17M19 8v17M7 14h18M7 20h18" stroke="#3e2723" stroke-width="1"/><path d="M7 8h18v5H7z" fill="#c0c0c0" opacity=".9"/><path d="M11 7c0-2 2-3 3-1M17 6c1-2 3-1 3 1" fill="none" stroke="#a1887f" stroke-width="1.2" stroke-linecap="round"/>`,
    quarter: `<path d="M7 26V12h18v14" fill="#f8bbd0" stroke="#880e4f" stroke-width="1"/><path d="M6 12h20M6 17.5h20" stroke="#212121" stroke-width="1.4"/><path d="M8 17.5v-4M11 17.5v-4M14 17.5v-4M18 17.5v-4M21 17.5v-4M24 17.5v-4" stroke="#212121" stroke-width=".9"/><rect x="10" y="19.5" width="4" height="6.5" fill="#2e7d32"/><rect x="18" y="19.5" width="4" height="6.5" fill="#2e7d32"/><path d="M16 4c-1.5 2-1.5 4 0 6 1.5-2 1.5-4 0-6Zm-3 3.5c1 0 2 .8 3 2.5-1.6.2-3-.5-3-2.5Zm6 0c-1 0-2 .8-3 2.5 1.6.2 3-.5 3-2.5Z" fill="#c9a227"/>`,
    glacier: `<path d="M3 24 10 11l4 6 3-5 12 12Z" fill="#cfd8dc"/><path d="M10 11l-2 4 2-1 2 2 2 1Z" fill="#fff"/><path d="M9 24c2-4 5-6 7-6s6 2 7 6Z" fill="#81d4fa" stroke="#0277bd" stroke-width=".9"/><path d="M12 22l1.5-2M16 21v-2M20 22l-1.5-2" stroke="#e1f5fe" stroke-width="1.1" stroke-linecap="round"/><path d="M3 26h26" stroke="#0288d1" stroke-width="2"/>`,
    pole: `<rect x="14" y="9" width="4" height="18" fill="#fff" stroke="#b71c1c" stroke-width=".8"/><path d="M14 11l4-2M14 15l4-2M14 19l4-2M14 23l4-2M14 27l4-2" stroke="#d32f2f" stroke-width="1.6"/><circle cx="16" cy="7" r="3" fill="#ffd54f" stroke="#f9a825" stroke-width=".8"/><path d="M7 27h18" stroke="#90caf9" stroke-width="2.2" stroke-linecap="round"/><circle cx="8" cy="11" r=".9" fill="#90caf9"/><circle cx="24" cy="13" r="1" fill="#90caf9"/><circle cx="22" cy="6" r=".8" fill="#90caf9"/>`,
    museum: `<circle cx="16" cy="16" r="14" fill="#0d1b3e" stroke="#c9a227" stroke-width="2"/><path d="M7 24 16 7l9 17Z" fill="#cfd8dc" stroke="#c9a227" stroke-width="1.2"/>`
      + `<path d="M16 7v-3" stroke="#c9a227" stroke-width="1.6" stroke-linecap="round"/>${eyes(13.3, 18.7, 17.5, 1.9)}<circle cx="18.7" cy="17.5" r="2.5" fill="none" stroke="#c9a227" stroke-width=".9"/>`
      + `<path d="M13.4 21.3l2.6 1.3 2.6-1.3v2.6l-2.6-1.3-2.6 1.3Z" fill="#c62828"/>`
  };
  // Build I-1 (MJ, Dec 24): Amelia Earhart, an original cartoon: a woman pilot in a brown flying cap and goggles, a few wavy
  // strands of hair, in the cockpit of a silver twin-engine, twin-tail Lockheed Electra 10E with NR16020 on the nose
  ART.amelia = `<circle cx="16" cy="16" r="15" fill="#bbdefb" stroke="#1565c0" stroke-width="2"/><path d="M2.5 22.5c4-1.2 8 .8 13.5-.2s9.5-1.2 13.5-.1" stroke="#fff" stroke-width="1.3" fill="none" opacity=".85"/>`
    + `<ellipse cx="8.6" cy="11.6" rx="1.5" ry="3.4" fill="#b0bec5" stroke="#455a64" stroke-width=".6"/><path d="M3.6 14.6h7l.6.9H4.2Z" fill="#b0bec5" stroke="#455a64" stroke-width=".5"/><ellipse cx="5.6" cy="11.4" rx="1.7" ry="3.7" fill="#cfd8dc" stroke="#455a64" stroke-width=".6"/>`
    + `<path d="M18 13.2c.6-3.6 2.6-5.2 4.8-5.2s3.9 1.6 4.4 5.4Z" fill="#e1f5fe" stroke="#455a64" stroke-width=".6"/>`
    + `<path d="M20.3 13.2c0-1.6.9-2.9 2.6-2.9s2.6 1.3 2.6 2.9Z" fill="#8d6e63"/><circle cx="22.9" cy="9.9" r="1.75" fill="#ffccbc" stroke="#5d4037" stroke-width=".4"/>`
    + `<path d="M21 9.8c0-1.7.8-2.6 1.9-2.6s2 .9 2 2.5c-.6-.5-1.3-.7-2-.7s-1.4.3-1.9.8Z" fill="#6d4c41" stroke="#3e2723" stroke-width=".4"/><path d="M21.1 9.7v1.5" stroke="#6d4c41" stroke-width=".8" stroke-linecap="round"/>`
    + `<rect x="21.6" y="7.9" width="1.1" height=".8" rx=".35" fill="#ffca28" stroke="#5d4037" stroke-width=".25"/><rect x="23" y="7.9" width="1.1" height=".8" rx=".35" fill="#ffca28" stroke="#5d4037" stroke-width=".25"/>`
    + `<circle cx="22.4" cy="10" r=".25" fill="#3e2723"/><circle cx="23.5" cy="10" r=".25" fill="#3e2723"/><path d="M22.3 10.9q.6.4 1.2 0" stroke="#bf360c" stroke-width=".3" fill="none" stroke-linecap="round"/>`
    + `<path d="M20.9 10.4c-.5.5-.4 1 .1 1.4M20.5 9.5c-.6.3-.8.8-.5 1.3M24.8 10.1c.4.4.4.9 0 1.3" stroke="#795548" stroke-width=".4" fill="none" stroke-linecap="round"/>`
    + `<path d="M4.6 15.1c4-1.7 10.5-2.3 17-2.2 3.6.1 6 .9 7 2.1.5.6.3 1.3-.4 1.6-1.4.6-3.8.9-6.6.9H9.5c-2.2 0-4-.8-4.9-2.4Z" fill="#cfd8dc" stroke="#455a64" stroke-width=".7"/><path d="M6 15.7c5 .5 13 .6 22.4-.1" stroke="#90a4ae" stroke-width=".45" fill="none"/>`
    + `<path d="M10.5 16.6h12.5l1.2 1H9.8Z" fill="#b0bec5" stroke="#455a64" stroke-width=".5"/><rect x="14.2" y="15.9" width="5" height="2.8" rx="1.3" fill="#b0bec5" stroke="#455a64" stroke-width=".55"/>`
    + `<path d="M19.2 16.1v2.4" stroke="#37474f" stroke-width=".7"/><ellipse cx="19.9" cy="17.3" rx=".55" ry="2.6" fill="#90a4ae" fill-opacity=".55" stroke="#455a64" stroke-width=".35"/>`
    + `<text x="24" y="16" font-family="Arial,sans-serif" font-size="2" font-weight="700" fill="#263238" text-anchor="middle">NR16020</text>`;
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
    { id: 'katahdin', art: 'katahdin', name: 'Mount Katahdin', ll: [45.9044, -68.9213], fact: 'Maine\u2019s highest peak and the northern end of the Appalachian Trail, about 2,200 miles from Springer Mountain in Georgia. It sits in Baxter State Park, and the climb is steep and rocky.', addr: 'Baxter State Park, 64 Balsam Dr, Millinocket, ME 04462', act: 'wiggle' },
    { id: 'hershey', art: 'choc', name: 'Hershey\u2019s Chocolate World', ll: [40.2877, -76.6533], fact: 'The chocolate town\u2019s free visitor center, with a chocolate-making tour ride. The streetlights on Chocolate Avenue are shaped like candy.', addr: '101 Chocolate World Way, Hershey, PA 17033', act: 'wiggle' },
    { id: 'frenchquarter', art: 'quarter', name: 'French Quarter, New Orleans', ll: [29.9574, -90.0629], fact: 'The oldest part of New Orleans, with iron-lace balconies, jazz on the corners and beignets at the old French Market. Jackson Square is its heart.', addr: 'Jackson Square, New Orleans, LA 70116', act: 'wiggle' },
    { id: 'mendenhall', art: 'glacier', name: 'Mendenhall Glacier', ll: [58.4161, -134.5459], fact: 'A 13-mile river of ice just outside Juneau, Alaska, with a visitor center, trails and a waterfall beside it. It has been shrinking back for many years.', addr: '6000 Glacier Spur Rd, Juneau, AK 99801', act: 'wiggle' },
    { id: 'northpole', art: 'pole', name: 'Toward the North Pole', ll: [84.8, 0], fact: 'The North Pole itself is past the top edge of this map, out on the frozen Arctic Ocean, about 360 miles farther north. No land, just moving sea ice.', act: 'wave' },
    { id: 'usmc', art: 'museum', name: 'National Museum of the Marine Corps', ll: [38.54411, -77.34332], fact: 'The museum with the tall slanted spire that recalls the Iwo Jima flag raising, beside Marine Corps Base Quantico. Free to visit.', addr: '1775 Semper Fidelis Way, Triangle, VA 22172', act: 'wave',
      photo: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Marine_Corp_Museum_Exterior_View.jpg?width=320', credit: 'Photo: Bobt54, Wikimedia Commons, CC BY 3.0', link: 'https://commons.wikimedia.org/wiki/File:Marine_Corp_Museum_Exterior_View.jpg' } },
    // Build I-1 (MJ, Dec 24): in honor of Amelia Earhart. Nikumaroro (OpenStreetMap's position for the island)
    { id: 'amelia', art: 'amelia', name: 'Amelia Earhart: Nikumaroro, Kiribati', ll: [-4.6756, -174.5374], act: 'wiggle',
      fact: 'In July 1937 Amelia Earhart and her navigator Fred Noonan vanished in her Lockheed Electra 10E (NR16020) while flying to Howland Island on her round-the-world flight. The leading theory is that they came down on this small atoll, then called Gardner Island. It is unconfirmed: the plane has never been found, and a search here in 2026 ruled out one object people hoped was the Electra.',
      addr: 'Nikumaroro, Phoenix Islands, Kiribati (uninhabited)' }
  ];
  const css = document.createElement('style');
  css.textContent = `
  .fun-pin { display:block; width:32px; height:32px; border-radius:50%; box-shadow:0 1px 3px rgba(0,0,0,.45); background:center / 32px 32px no-repeat; transform-origin:50% 50%; }   /* no filter: on phones it redrew the pin after each zoom, so it seemed to jump */
  .fun-card .fun-prof { display:block; width:76px; height:76px; margin:2px auto 6px; border-radius:50%; box-shadow:0 1px 4px rgba(0,0,0,.35); background:#fff; max-width:none; }
  .fun-card .fun-prof.r66 { border-radius:8px; box-shadow:none; background:none; width:64px; height:70px; }
  .fun-pin svg { width:32px; height:32px; display:block; overflow:visible; }
  .fun-pin.go-wiggle { animation:funWig .7s ease-in-out 1; }
  .fun-pin.go-wave { animation:funWig .9s ease-in-out 1; }
  .fun-pin.go-snap { animation:funSnap .25s ease-in-out 3; }
  .fun-pin img { width:32px; height:32px; display:block; pointer-events:none; -webkit-user-select:none; user-select:none; }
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
  const RING = { ufo: '#00897b', alien: '#33691e', gator: '#1b5e20', croc: '#827717', fudge: '#4e342e', oldman: '#546e7a', katahdin: '#2e7d32', choc: '#5d4037', quarter: '#6a1b9a', glacier: '#0277bd', pole: '#c62828' };
  const svg = (a, bare) => `<svg viewBox="0 0 32 32" aria-hidden="true">${bare || !RING[a] ? '' : `<circle cx="16" cy="16" r="15" fill="#fffde7" stroke="${RING[a]}" stroke-width="2"/>`}`
    + (/gator|croc/.test(a) && !bare ? `<g transform="translate(-1.5 -1) scale(1.1)">${ART[a]}</g>` : ART[a]) + '</svg>';
  // MJ (Dec 23): the pins seemed to jump while pinch-zooming on the iPhone. Each pin is now a picture (like the map's
  // own pins) instead of drawing inside the page, which iPhone browsers can redraw late while the map scales
  // Build I-1 (MJ, Dec 24): they still lagged behind the map while zooming and snapped back, and the Wikipedia dots didn't.
  // Each pin is now drawn the way those dots are: a plain round box whose picture is its background, centered on the spot
  // (the old anchor sat 10 px below the middle of a round badge), with no picture element inside it
  const uri = a => `data:image/svg+xml,${encodeURIComponent(svg(a).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" ')).replace(/'/g, '%27')}`;
  const URI = {}; const uriOf = a => URI[a] || (URI[a] = uri(a));
  // the same picture, profile size, at the top of each card (MJ, Dec 24)
  const prof = (a, name) => `<img class="fun-prof" src="${uriOf(a)}" width="76" height="76" alt="${esc(name)}" draggable="false">`;
  const layer = L.layerGroup();
  const play = (el, act) => { if (!el) return; el.classList.remove('go-' + act); void el.offsetWidth; el.classList.add('go-' + act); setTimeout(() => el.classList.remove('go-' + act), 1200); };
  function saucer() {
    if (document.querySelector('.fun-saucer')) return;
    const s = document.createElement('div'); s.className = 'fun-saucer'; s.innerHTML = svg('ufo', true); document.body.appendChild(s);
    setTimeout(() => s.remove(), 2600);
  }
  // MJ (Dec 23): Route 66 on the same Fun Spots switch: a retro two-tone line drawn town to town from Chicago to Santa
  // Monica (a guide to the old road, not every bend of it), with Route 66 shields at the big stops. Drawn once, no server
  const R66 = [[41.8789,-87.6247],[41.525,-88.0817],[41.0945,-88.4256],[40.8809,-88.6298],[40.4842,-88.9937],[40.1484,-89.3648],[39.7817,-89.6501],
    [39.1753,-89.654],[38.8114,-89.9532],[38.627,-90.1994],[38.482,-90.7413],[38.0628,-91.4035],[37.9514,-91.7713],[37.6806,-92.6638],[37.209,-93.2923],
    [37.1765,-94.3102],[37.0842,-94.5133],[37.0759,-94.6394],[36.8745,-94.8775],[36.6387,-95.1541],[36.3126,-95.6161],[36.154,-95.9928],[35.9987,-96.1142],
    [35.7487,-96.6589],[35.7017,-96.8809],[35.6528,-97.4781],[35.4676,-97.5164],[35.5323,-97.955],[35.5156,-98.9673],[35.412,-99.4043],[35.2148,-100.249],
    [35.2023,-101.1063],[35.222,-101.8313],[35.2428,-102.4285],[35.2745,-102.6646],[35.1717,-103.725],[34.9387,-104.6825],[34.9901,-106.0492],[35.0844,-106.6504],
    [35.1473,-107.8514],[35.5281,-108.7426],[34.9022,-110.1582],[35.0242,-110.6974],[35.1983,-111.6513],[35.2495,-112.191],[35.3255,-112.8741],[35.5292,-113.4255],
    [35.1894,-114.053],[35.0264,-114.3838],[34.8481,-114.6141],[34.5583,-115.7442],[34.7211,-116.1636],[34.8958,-117.0173],[34.5362,-117.2928],[34.1083,-117.2898],
    [34.1478,-118.1445],[34.0928,-118.3287],
    // Build I-1 (MJ, Dec 24): in town it follows Santa Monica Boulevard west to Ocean Avenue, then Ocean Avenue to the pier,
    // and ends at the Route 66 End of the Trail sign on the pier (OpenStreetMap positions)
    [34.09087,-118.36236],[34.08899,-118.37667],[34.06649,-118.41124],[34.04511,-118.45211],[34.01665,-118.50138],[34.0110,-118.4951],[34.00956,-118.49718]];
  const R66_STOPS = [[0, 'Chicago, Illinois', 'The start: Adams Street by Michigan Avenue, where the Begin Route 66 sign stands.'], [9, 'St. Louis, Missouri', 'The Chain of Rocks Bridge, with its famous bend over the Mississippi, carried Route 66 here.'],
    [21, 'Tulsa, Oklahoma', 'Home of the Route 66 neon signs and the Blue Whale of Catoosa just up the road.'], [26, 'Oklahoma City, Oklahoma', 'Route 66 runs right through the middle of the state capital.'],
    [32, 'Amarillo, Texas', 'Cadillac Ranch, the row of half-buried cars, sits just west of town.'], [38, 'Albuquerque, New Mexico', 'Central Avenue is old Route 66, lined with neon motels.'],
    [43, 'Flagstaff, Arizona', 'Mountain town on the old road, near the Grand Canyon turnoff.'], [47, 'Kingman, Arizona', 'The Route 66 museum, and the steep old road over Sitgreaves Pass to Oatman.'],
    [52, 'Barstow, California', 'Desert rail town with a Route 66 museum in the old Harvey House.'], [R66.length - 1, 'Santa Monica Pier, California', 'The end: the Route 66 End of the Trail sign stands here on the pier, by the Pacific.']];
  map.createPane('r66').style.zIndex = 395;
  L.polyline(R66, { pane: 'r66', color: '#fff3e0', weight: 7, opacity: .95, lineJoin: 'round', interactive: false }).addTo(layer);
  L.polyline(R66, { pane: 'r66', color: '#8d2e0f', weight: 3.4, opacity: 1, dashArray: '10 5', lineJoin: 'round', interactive: false }).addTo(layer);
  const SHIELD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 30" width="26" height="28"><path d="M3 2h22c0 3 1 4 2 5-1 10-6 18-13 21C7 25 2 17 1 7c1-1 2-2 2-5Z" fill="#fff" stroke="#1a1a1a" stroke-width="1.8"/><path d="M3 9h22" stroke="#1a1a1a" stroke-width="1.1"/><text x="14" y="7.6" font-family="Arial,sans-serif" font-size="5" font-weight="700" text-anchor="middle" fill="#1a1a1a">ROUTE</text><text x="14" y="20" font-family="Arial,sans-serif" font-size="11" font-weight="800" text-anchor="middle" fill="#1a1a1a">66</text></svg>`;
  const shieldIcon = L.divIcon({ className: '', iconSize: [26, 28], iconAnchor: [13, 14], popupAnchor: [0, -12], html: `<img class="r66-shield" src="data:image/svg+xml,${encodeURIComponent(SHIELD)}" width="26" height="28" alt="" draggable="false">` });
  R66_STOPS.forEach(([i, name, fact]) => L.marker(R66[i], { icon: shieldIcon, title: `Route 66: ${name}`, keyboard: false, pmIgnore: true, zIndexOffset: 150 })
    .bindPopup(() => `<div class="pop fun-card"><img class="fun-prof r66" src="data:image/svg+xml,${encodeURIComponent(SHIELD)}" width="64" height="70" alt="Route 66 shield" draggable="false"><b>Route 66: ${esc(name)}</b><p>${esc(fact)}</p><p>Historic Route 66 ran about 2,400 miles from Chicago to Santa Monica. The line is drawn town to town, so follow the brown Historic Route 66 signs on the road.</p></div>`).addTo(layer));
  SPOTS.forEach(p => {
    const m = L.marker(p.ll, { icon: L.divIcon({ className: '', iconSize: [32, 32], popupAnchor: [0, -14], html: `<span class="fun-pin" data-fun="${p.id}" style="background-image:url('${uriOf(p.art)}')"></span>` }),
      title: p.name, keyboard: false, pmIgnore: true, zIndexOffset: 200 });
    m.bindPopup(() => `<div class="pop fun-card">${prof(p.art, p.name)}<b>${esc(p.name)}</b><p>${esc(p.fact)}</p>${p.addr ? `<p>${esc(p.addr)}</p>` : ''}`
      + (p.photo ? `<img src="${p.photo.src}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer"><a class="cr" href="${p.photo.link}" target="_blank" rel="noopener">${esc(p.photo.credit)}</a>` : '') + '</div>');
    m.on('click', () => { const el = m.getElement() && m.getElement().querySelector('.fun-pin'); play(el, p.act === 'saucer' ? 'saucer' : p.act); if (p.act === 'saucer') saucer(); });
    m.addTo(layer);
  });
  let on = store.get(KEY) !== '0';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'funBtn';
  function paint() {
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = `<span class="aa" aria-hidden="true"><svg viewBox="0 0 32 32" width="22" height="22">${ART.ufo}</svg></span>Fun Spots<small class="mh">Cartoon pins at famous fun places, like Area 51, the Florida gators and Amelia Earhart\u2019s possible landing spot, plus old Route 66 from Chicago to the Santa Monica pier. Tap one for its card and a surprise.</small>`;
  }
  function set(v) { on = v; store.set(KEY, v ? '1' : '0'); if (v) layer.addTo(map); else map.removeLayer(layer); paint(); }
  btn.addEventListener('click', e => { e.stopPropagation(); set(!on); });
  const menu = document.querySelector('.layers .lmenu');
  if (menu) { const a = menu.querySelector('#hospBtn') || menu.querySelector('#openBtn'); a ? a.after(btn) : menu.appendChild(btn); }
  set(on);
  app.fun = { SPOTS, layer, set, get on() { return on; }, saucer };
})();
