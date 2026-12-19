// MapTHis316 planes relay: a Cloudflare Worker.
// The free plane feeds (adsb.lol, adsb.fi) don't let web pages on other sites read them, so the map asks this relay
// instead. It only answers plane questions, only lets MJ's map read the answers, and keeps each answer for a few
// seconds so several phones or quick refreshes share one request. No keys, no accounts, nothing stored.
//
// Setup: paste this whole file into a new Worker on Cloudflare, Deploy, then copy the workers.dev address into the map
// (Layers > Live planes > Planes relay address).

const ALLOW_ORIGINS = ['https://spagz316.github.io', 'https://localhost'];   // MJ's website and the Android app
const CACHE_SECONDS = 5;
const SOURCES = [
  { name: 'adsb.lol', url: (lat, lon, nm) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${nm}` },
  { name: 'adsb.fi', url: (lat, lon, nm) => `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${nm}` }
];

// answers go back to whichever allowed address asked (the website, or the app, which calls itself https://localhost)
const corsFor = origin => ({ 'Access-Control-Allow-Origin': ALLOW_ORIGINS.includes(origin) ? origin : ALLOW_ORIGINS[0], 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' });

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    if (origin && !ALLOW_ORIGINS.includes(origin)) return new Response('This relay only serves the MapTHis316 map.', { status: 403 });
    const cors = corsFor(origin);
    const reply = (status, body, extra = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body),
      { status, headers: { ...cors, 'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json', ...extra } });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return reply(405, 'Only GET is allowed.');

    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '') return reply(200, 'MapTHis316 planes relay is running.');
    // the only question it answers: /point/<lat>/<lon>/<radius in nautical miles>
    const m = url.pathname.match(/^\/point\/(-?\d{1,2}(?:\.\d{1,6})?)\/(-?\d{1,3}(?:\.\d{1,6})?)\/(\d{1,3})$/);
    if (!m) return reply(404, 'Not found.');
    const lat = +(+m[1]).toFixed(2), lon = +(+m[2]).toFixed(2), nm = Math.min(250, Math.max(5, Math.ceil(+m[3] / 5) * 5));
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return reply(400, 'Bad position.');

    // answers are rounded (about 1 km, 5 nm) so nearby questions share one cached answer
    const cache = caches.default, key = new Request(`${url.origin}/point/${lat}/${lon}/${nm}`);
    const hit = await cache.match(key);
    if (hit) return new Response(hit.body, { status: 200, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': `max-age=${CACHE_SECONDS}`, 'X-Relay-Cache': 'hit' } });

    for (const s of SOURCES) {
      try {
        const r = await fetch(s.url(lat, lon, nm), { headers: { 'Accept': 'application/json', 'User-Agent': 'MapTHis316-planes-relay (personal map)' }, cf: { cacheTtl: CACHE_SECONDS } });
        if (!r.ok) continue;
        const j = await r.json(), ac = j && (j.ac || j.aircraft);
        if (!Array.isArray(ac)) continue;
        const res = reply(200, { ac, src: s.name, now: j.now || Date.now() }, { 'Cache-Control': `max-age=${CACHE_SECONDS}` });
        ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      } catch { /* try the next feed */ }
    }
    return reply(502, { error: 'The plane feeds did not answer.' });
  }
};
