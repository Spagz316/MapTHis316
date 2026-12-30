// MapTHis316 add-on: one shared set of small pictures (MJ, Dec 19), used for place groups now and for the Land Nav &
// Trails Map pins later. Each is drawn as simple lines on a 24 x 24 grid, so it reads in white on a coloured pin or in
// dark on a light button. Sections and the icons in them are A to Z.
(() => {
  const app = window.mapthis316 = window.mapthis316 || {};
  // [id, name, svg body]; drawn with stroke="currentColor" fill="none" unless a part sets its own fill
  const S = {
    Camp: [
      ['cabin', 'Cabin', '<path d="M3 11 12 4l9 7M5 10v10h14V10M10 20v-5h4v5"/>'],
      ['campfire', 'Campfire', '<path d="M12 3c2 3 4 4.5 4 7.5a4 4 0 0 1-8 0C8 8 10 7 12 3Z"/><path d="M4 20l16-3M4 17l16 3"/>'],
      ['picnic', 'Picnic Table', '<path d="M4 9h16M7 9l-2 10M17 9l2 10M3 14h18"/>'],
      ['rv', 'RV', '<path d="M2 16V7h15l4 5v4H2Z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="16" cy="17.5" r="1.8"/><path d="M5 10h4M12 10h3"/>'],
      ['shelter', 'Shelter', '<path d="M2 12 12 4l10 8M5 10v10M19 10v10M5 15h14"/>'],
      ['tent', 'Tent', '<path d="M2 20 12 4l10 16Z"/><path d="M12 4v16M9 20l3-6 3 6"/>']],
    Driving: [
      ['car', 'Car', '<path d="M4 16v-3l2-5h12l2 5v3Z"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/><path d="M6 12h12"/>'],
      ['diesel', 'Diesel', '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M3 20h13M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/><path d="M7.5 8h4"/><text x="9.5" y="17" font-size="6" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">D</text>'],
      ['ev', 'EV Charging', '<rect x="5" y="4" width="10" height="16" rx="1.5"/><path d="M11 8l-3 4h4l-3 4M15 10h2l2 2v4a1.5 1.5 0 0 0 3 0"/>'],
      ['fuel', 'Fuel', '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M3 20h13M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3M7.5 8h4"/>'],
      ['parking', 'Parking', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 17V7h3a3 3 0 0 1 0 6h-3"/>'],
      ['repair', 'Repair', '<path d="M14.5 5.5a4 4 0 0 0 5 5L12 18a2.1 2.1 0 0 1-3-3Z"/><path d="M6 21l3-3"/>'],
      ['restarea', 'Rest Area', '<path d="M4 9h16M7 9l-2 10M17 9l2 10M3 14h18"/><path d="M12 9V4"/>'],
      ['scale', 'Weigh Station', '<path d="M12 4v16M6 20h12M5 8h14M5 8l-3 6h6ZM19 8l-3 6h6Z"/>'],
      ['truck', 'Truck', '<path d="M2 16V6h11v10M13 9h4l4 4v3h-8"/><circle cx="6" cy="17" r="1.8"/><circle cx="17" cy="17" r="1.8"/>'],
      ['truckstop', 'Truck Stop', '<path d="M2 17V9h9v8M11 12h4l3 3v2h-7"/><circle cx="5" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/><path d="M15 3v5M17.5 3h-3"/><path d="M19 3h2v5"/>']],
    Everyday: [
      ['briefcase', 'Briefcase', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>'],
      ['coffee', 'Coffee', '<path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2M8 3c0 2 2 2 2 4M12 3c0 2 2 2 2 4"/>'],
      ['family', 'Family', '<circle cx="8" cy="6" r="2.5"/><circle cx="16" cy="6" r="2.5"/><circle cx="12" cy="12" r="1.8"/><path d="M4 20v-5a4 4 0 0 1 8 0M12 15a4 4 0 0 1 8 0v5M10 20v-3a2 2 0 0 1 4 0v3"/>'],
      ['food', 'Food', '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 2-2 6 0 8v10"/>'],
      ['heart', 'Favorite', '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/>'],
      ['home', 'Home', '<path d="M3 11 12 4l9 7M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'],
      ['hotel', 'Hotel', '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>'],
      ['shopping', 'Shopping', '<path d="M5 8h14l-1 12H6Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'],
      ['star', 'Star', '<path d="m12 3 2.7 5.6 6.1.8-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.8Z"/>'],
      ['handshake', 'Customer', '<path d="M2 11l4-4 4 2 3-2 4 1 5 3-4 5-4-1-3 3-3-2-3 1Z"/><path d="M10 9l4 4"/>']],
    Navigation: [
      ['compass', 'Compass', '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>'],
      ['flag', 'Flag', '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'],
      ['pin', 'Pin', '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12Z"/><circle cx="12" cy="9" r="2.5"/>'],
      ['route', 'Route', '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>'],
      ['target', 'Target', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'],
      ['waypoint', 'Waypoint', '<path d="M12 3 21 12 12 21 3 12Z"/><circle cx="12" cy="12" r="2"/>']],
    Safety: [
      ['danger', 'Danger', '<path d="M12 3 22 20H2Z"/><path d="M12 9v5M12 17v.5"/>'],
      ['firstaid', 'First Aid', '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M9 6V4h6v2M12 10v6M9 13h6"/>'],
      ['hospital', 'Hospital', '<circle cx="12" cy="12" r="9"/><path d="M9 8v8M15 8v8M9 12h6"/>'],
      ['phone', 'Phone', '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>'],
      ['police', 'Police', '<path d="M12 3 20 6v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z"/><path d="m12 8 1.2 2.4 2.6.4-1.9 1.8.5 2.6L12 14l-2.4 1.2.5-2.6-1.9-1.8 2.6-.4Z"/>'],
      ['sos', 'SOS', '<circle cx="12" cy="12" r="9"/><text x="12" y="15" font-size="7" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">SOS</text>']],
    Trail: [
      ['bike', 'Bike', '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9 8 6H6M15 9l-3 7"/>'],
      ['bridge', 'Bridge', '<path d="M2 16h20M4 16v-3a8 8 0 0 1 16 0v3M8 16v-4M12 16v-5M16 16v-4"/>'],
      ['hiking', 'Hiking', '<circle cx="13" cy="4" r="2"/><path d="M12 7l-2 6 3 3 1 5M10 13l-3 8M12 8l4 3M17 9v12"/>'],
      ['summit', 'Summit', '<path d="M2 20 9 7l4 6 3-4 6 11Z"/><path d="M9 7l1.5 3h-3Z"/>'],
      ['trailhead', 'Trailhead', '<path d="M6 21V4M6 5h11l-3 3 3 3H6"/><path d="M14 21l-2-5 3-2"/>'],
      ['viewpoint', 'Viewpoint', '<circle cx="7" cy="14" r="3.5"/><circle cx="17" cy="14" r="3.5"/><path d="M10.5 14h3M5 11l2-6h2l1 6M19 11l-2-6h-2l-1 6"/>']],
    Water: [
      ['boat', 'Boat Launch', '<path d="M3 15h18l-3 4H6ZM12 4v11M12 5l6 8h-6"/>'],
      ['fishing', 'Fishing', '<path d="M3 12c4-5 10-5 14 0-4 5-10 5-14 0Z"/><path d="m17 12 4-3v6Z"/><circle cx="7" cy="11.5" r=".8" fill="currentColor"/>'],
      ['kayak', 'Kayak', '<path d="M2 14c5 2 15 2 20 0-5-2-15-2-20 0Z"/><path d="M6 6l12 14"/>'],
      ['swim', 'Swimming', '<circle cx="16" cy="6" r="2"/><path d="M3 18c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0M6 14l4-4 3 3 4-2"/>'],
      ['water', 'Drinking Water', '<path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11Z"/>'],
      ['waterfall', 'Waterfall', '<path d="M4 4h16M7 4v10M12 4v12M17 4v10M3 20c3-2 6-2 9 0s6 2 9 0"/>']],
    Wildlife: [
      ['bear', 'Bear', '<circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="6.5" r="2.5"/><circle cx="12" cy="13" r="7"/><circle cx="12" cy="15" r="2.2"/>'],
      ['bird', 'Bird', '<path d="M3 13c3 0 5-1 7-4 1 4 4 6 8 6l3-3-3-1c0-3-3-5-6-3"/><path d="M10 15l-2 5M13 16l-1 4"/>'],
      ['deer', 'Deer', '<path d="M8 3v4l-3 2M8 5l2-2M16 3v4l3 2M16 5l-2-2M8 7c1 2 2 3 4 3s3-1 4-3M9 10l1 9h4l1-9"/>'],
      ['paw', 'Animal Tracks', '<circle cx="12" cy="15" r="4"/><circle cx="6" cy="10" r="2"/><circle cx="18" cy="10" r="2"/><circle cx="9.5" cy="6" r="2"/><circle cx="14.5" cy="6" r="2"/>'],
      ['tree', 'Tree', '<path d="M12 3 5 13h4l-3 5h12l-3-5h4Z"/><path d="M12 18v3"/>']]
  };
  const LIB = {}; Object.entries(S).forEach(([sec, list]) => list.sort((a, b) => a[1].localeCompare(b[1])).forEach(([id, name, body]) => { LIB[id] = { id, name, body, sec }; }));
  const sections = Object.keys(S).sort();
  const svg = (id, size = 24) => { const i = LIB[id] || LIB.pin; return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i.body}</svg>`; };
  // a map pin with the picture in white inside its head
  // MJ (Dec 23): colorful icons in POI Groups and the picker, one color per section, like the app's other menus
  const SEC_COLOR = { Camp: '#e65100', Driving: '#1a73e8', Everyday: '#5e35b1', Navigation: '#00897b', Safety: '#d93025', Trail: '#2e7d32', Water: '#0288d1', Wildlife: '#8d6e63' };
  const SEC_DARK = { Camp: '#ffb74d', Driving: '#8ab4f8', Everyday: '#b39ddb', Navigation: '#4db6ac', Safety: '#f28b82', Trail: '#81c784', Water: '#4fc3f7', Wildlife: '#bcaaa4' };
  const color = id => { const i = LIB[id] || LIB.pin; const dark = document.body.classList.contains('dark'); return ((dark ? SEC_DARK : SEC_COLOR)[i && i.sec]) || (dark ? '#8ab4f8' : '#1a73e8'); };
  const csvg = (id, size) => `<span class="ic-c" style="color:${color(id)}">${svg(id, size)}</span>`;
  // MJ (Friday build): small Apple-style pins (our own drawing): a round head with the group's picture in white, a short point
  const pinHtml = (id, color) => `<svg width="28" height="34" viewBox="0 0 26 32" xmlns="http://www.w3.org/2000/svg"><ellipse cx="13" cy="30.6" rx="4.2" ry="1.4" fill="rgba(0,0,0,.28)"/><path d="M9.2 20.5 13 30l3.8-9.5Z" fill="${color}" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/><circle cx="13" cy="12" r="10.6" fill="${color}" stroke="#fff" stroke-width="2"/><g transform="translate(5.8 4.8) scale(.6)" style="color:#fff">${svg(id).replace('<svg ', '<svg x="0" y="0" stroke-width="2.6" ').replace('stroke-width="1.9" ', '')}</g></svg>`;
  const pinIcon = (id, color) => window.L.divIcon({ className: 'pin pgi-pin', iconSize: [28, 34], iconAnchor: [14, 32], popupAnchor: [0, -28], html: pinHtml(id, color) });
  // a picker: sections with headings, icons A to Z; resolves with an icon id or null
  async function pick(current, title) {
    if (!app.openDialog) return null;
    const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
    const r = await app.openDialog(`<h2>${esc(title || 'Pick an Icon')}</h2><div class="icp">${sections.map(sec => `<p class="icp-h">${esc(sec)}</p><div class="icp-g">${
      Object.values(LIB).filter(i => i.sec === sec).map(i => `<button type="button" value="ic:${i.id}" class="icp-b${i.id === current ? ' on' : ''}" title="${esc(i.name)}" aria-label="${esc(i.name)}">${csvg(i.id, 26)}<span>${esc(i.name)}</span></button>`).join('')}</div>`).join('')}</div>
      <div class="row"><button value="cancel">Cancel</button></div>`, () => {
      document.querySelectorAll('.icp-b').forEach(b => b.onclick = () => { const f = b.closest('form') || b.closest('dialog'); window.__icpPick = b.value.slice(3); const d = b.closest('dialog'); if (d) d.close('ic'); });
    });
    const v = window.__icpPick; window.__icpPick = null;
    return r === 'cancel' || !v ? null : v;
  }
  const css = document.createElement('style');
  css.textContent = `.icp { max-height:60vh; overflow:auto; } .icp-h { margin:10px 0 4px; font-weight:800; }
  .icp-g { display:grid; grid-template-columns:repeat(auto-fill, minmax(72px, 1fr)); gap:6px; }
  .icp-b { display:flex; flex-direction:column; align-items:center; gap:3px; padding:8px 2px; border:1px solid var(--line, #dadce0); border-radius:10px; background:var(--bg, #fff); color:inherit; font-size:11px; line-height:1.15; }
  .icp-b.on { border-color:#1a73e8; box-shadow:0 0 0 2px #1a73e8 inset; }
  .pgi-pin { background:none; border:0; }`;
  document.head.appendChild(css);
  app.icons = { LIB, sections, svg, csvg, color, pinIcon, pinHtml, pick };
})();
