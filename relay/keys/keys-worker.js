// MapTHis316 key server (MJ, Dec 19): lets friends and beta testers use the keyed feeds (diesel price, live traffic,
// 511, Work Zones) without keys of their own, and passes on Live Truck Parking (public, no key) where a web page can't read it. The keys are Cloudflare secrets only (EIA_KEY, TOMTOM_KEY, HERE_KEY, CT511_KEY,
// NE511_KEY, WZ_KEY); they never leave this Worker and are never sent back. Only the exact requests the map makes are passed
// on, only for MJ's website and the Android app, with a per-phone rate limit. A feed works only when it's listed in
// FEEDS (wrangler.toml) and its secret is set. GET /status says which feeds are on (no keys in it).
// Caching follows each provider's terms: the weekly diesel price is shared for 12 hours (EIA allows it); traffic tiles
// and 511 events are passed straight through and only the phone that asked may keep them (TomTom and HERE don't allow
// one answer to be shared between users).
const ALLOW_ORIGINS = ['https://spagz316.github.io', 'https://localhost', 'capacitor://localhost'];
const FEED_KEY = { eia: 'EIA_KEY', here: 'HERE_KEY', tomtom: 'TOMTOM_KEY', ct511: 'CT511_KEY', ne511: 'NE511_KEY', wz: 'WZ_KEY' };
const EIA_SERIES = 'PET.EMD_EPD2D_PTE_R1X_DPG.W';   // weekly New England on-highway diesel
const GAS_SERIES = 'PET.EMM_EPMR_PTE_R1X_DPG.W';   // weekly New England regular gasoline (MJ, Dec 20); the only two series the map uses
const TT_STYLES = { flow: ['relative0', 'relative0-dark'], incidents: ['s3', 'night'] };
const memHits = new Map();   // fallback rate limit when the Cloudflare limiter isn't bound (per Worker copy, best effort)

const corsFor = origin => ({ 'Access-Control-Allow-Origin': ALLOW_ORIGINS.includes(origin) ? origin : ALLOW_ORIGINS[0], 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' });
const text = (msg, status, cors) => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...cors } });

function originOf(req) {
  const o = req.headers.get('Origin');
  if (o) return o;
  const ref = req.headers.get('Referer');   // map tiles load as images, which send a Referer instead of an Origin
  if (ref) { try { return new URL(ref).origin; } catch { return 'bad'; } }
  return '';
}
// Build 136: feeds that need no key (only the address is passed on, so a web page can read it); on once listed in FEEDS
const NO_KEY = ['tpims'];
// Live Truck Parking (TPIMS): each state's own public files, exactly as the states publish them (Ohio's is plain http,
// which a web page can't read; the others are passed on when their server doesn't let a web page read them)
const TPIMS = {
  il: { dynamic: 'https://truckparking.travelmidwest.com/TPIMS_Dynamic.json', static: 'https://truckparking.travelmidwest.com/TPIMS_Static.json' },
  ky: { dynamic: 'http://trimarc.org/dat/tpims/TPIMS_Dynamic.json', static: 'http://trimarc.org/dat/tpims/TPIMS_Static.json' },
  mn: { dynamic: 'http://iris.dot.state.mn.us/iris/TPIMS_dynamic', static: 'http://iris.dot.state.mn.us/iris/TPIMS_static' },
  oh: { dynamic: 'http://ipsens.webhop.biz/ODOT/MaastoDataFeeds/TPIMS/Dynamic', static: 'http://ipsens.webhop.biz/ODOT/MaastoDataFeeds/TPIMS/Static' } };
function feedsOn(env) {
  const listed = String(env.FEEDS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return listed.filter(f => NO_KEY.includes(f) || (FEED_KEY[f] && env[FEED_KEY[f]]));
}
// IPv6 phones get a whole block of addresses (/64), so the limit counts the block, not each address
const ipKey = ip => {
  if (!ip.includes(':')) return ip;
  const [h, t] = ip.split('::'), a = h ? h.split(':') : [], b = t === undefined ? [] : t ? t.split(':') : [];
  const g = t === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];   // '::' stands for runs of zero groups
  return g.slice(0, 4).map(x => (parseInt(x, 16) || 0).toString(16)).join(':') + '::/64';
};
async function limited(req, env) {
  const ip = ipKey(req.headers.get('CF-Connecting-IP') || 'x');
  if (env.LIMITER && typeof env.LIMITER.limit === 'function') { try { const { success } = await env.LIMITER.limit({ key: ip }); return !success; } catch { } }
  const now = Date.now(), h = memHits.get(ip) || { t: now, n: 0 };
  if (now - h.t > 60000) { h.t = now; h.n = 0; }
  h.n++; memHits.set(ip, h); if (memHits.size > 5000) memHits.clear();
  return h.n > 240;
}
// passes one request on and gives back only the body and its type, never the provider's headers or error text
async function pass(url, cors, { shareFor = 0, keepFor = 0, ctx, cacheKey } = {}) {
  const cache = caches.default;
  if (shareFor && cacheKey) { const hit = await cache.match(cacheKey); if (hit) return withCors(hit, cors); }
  let up;
  try { up = await fetch(url, { headers: { 'User-Agent': 'MapTHis316-keys' }, cf: { cacheTtl: 0 } }); } catch { return text('The feed didn\u2019t answer.', 502, cors); }
  if (!up.ok) return text(up.status === 401 || up.status === 403 ? 'The feed turned the key down.' : up.status === 429 ? 'The feed is busy. Try again in a minute.' : 'The feed didn\u2019t answer.', up.status === 429 ? 429 : 502, cors);
  const body = await up.arrayBuffer();
  const type = up.headers.get('content-type') || 'application/octet-stream';
  const res = new Response(body, { status: 200, headers: { 'content-type': type, 'Cache-Control': shareFor ? `public, max-age=${shareFor}` : `private, max-age=${keepFor}` } });
  if (shareFor && cacheKey && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return withCors(res, cors);
}
// Daily cap on HERE traffic tiles (security review, Dec 20): the Origin check only stops browsers, so a script could
// use up MJ's HERE quota. Every tile fetched from HERE counts toward HERE_DAILY_CAP (wrangler.toml, default 1000 a
// day, UTC). The count lives in one small Durable Object ("Cap"); each copy of this Worker takes tiles from it 25 at a
// time, so the counter is asked once per 25 tiles, not for every tile.
const LEASE = 25;
const lease = { day: '', left: 0 }, memCap = { day: '', used: 0 };
const dayNow = () => new Date().toISOString().slice(0, 10);
async function capOk(env) {
  const cap = Math.max(0, parseInt(env.HERE_DAILY_CAP, 10) || 1000), day = dayNow();
  if (lease.day !== day) { lease.day = day; lease.left = 0; }
  if (lease.left > 0) { lease.left--; return true; }
  if (env.CAP && typeof env.CAP.idFromName === 'function') {
    try {
      const stub = env.CAP.get(env.CAP.idFromName('here'));
      const r = await stub.fetch(`https://cap/lease?day=${day}&n=${LEASE}&cap=${cap}`);
      const { granted } = await r.json();
      if (granted > 0) { lease.left = granted - 1; return true; }
      return false;
    } catch { }
  }
  // no counter reachable: this copy of the Worker keeps its own count, so the cap still holds per copy
  if (memCap.day !== day) { memCap.day = day; memCap.used = 0; }
  return ++memCap.used <= cap;
}
export class Cap {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const u = new URL(req.url), day = String(u.searchParams.get('day') || '').slice(0, 10);
    const n = Math.min(100, Math.max(1, parseInt(u.searchParams.get('n'), 10) || 1)), cap = Math.max(0, parseInt(u.searchParams.get('cap'), 10) || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Response('{"granted":0}', { headers: { 'content-type': 'application/json' } });
    const st = this.state.storage, used = (await st.get(day)) || 0, granted = Math.max(0, Math.min(n, cap - used));
    if (granted) await st.put(day, used + granted);
    const keys = await st.list(); for (const k of keys.keys()) if (k !== day) await st.delete(k);   // only today's count is kept
    return new Response(JSON.stringify({ granted, used: used + granted }), { headers: { 'content-type': 'application/json' } });
  }
}
function withCors(res, cors) { const r = new Response(res.body, res); for (const [k, v] of Object.entries(cors)) r.headers.set(k, v); return r; }
const tileOk = (z, x, y) => z >= 3 && z <= 20 && x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z;

export default {
  async fetch(req, env, ctx) {
    const origin = originOf(req);
    if (origin && !ALLOW_ORIGINS.includes(origin)) return text('This key server only serves the MapTHis316 map.', 403, {});
    const cors = corsFor(origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'GET') return text('Only GET is allowed.', 405, cors);
    const u = new URL(req.url), p = u.pathname.replace(/\/+$/, '') || '/';
    const on = feedsOn(env);
    if (p === '/' ) return text('MapTHis316 key server is running (v2). Put this address in the map: Layers, Key Server Address.', 200, cors);
    if (p === '/status') return new Response(JSON.stringify({ feeds: on }), { headers: { 'content-type': 'application/json', 'Cache-Control': 'public, max-age=300', ...cors } });
    if (!origin) return text('This key server only serves the MapTHis316 map.', 403, cors);   // feeds need the map's own address
    if (await limited(req, env)) return text('Too many requests. Slow down a little.', 429, cors);
    const need = f => on.includes(f);
    let m;
    if (p === '/eia/diesel') {
      if (!need('eia')) return text('Diesel isn\u2019t switched on in this key server.', 404, cors);
      return pass(`https://api.eia.gov/v2/seriesid/${EIA_SERIES}?api_key=${encodeURIComponent(env.EIA_KEY)}`, cors, { shareFor: 43200, ctx, cacheKey: new Request('https://keys.cache/eia/diesel') });
    }
    if (p === '/eia/gas') {
      if (!need('eia')) return text('Gas prices aren\u2019t switched on in this key server.', 404, cors);
      return pass(`https://api.eia.gov/v2/seriesid/${GAS_SERIES}?api_key=${encodeURIComponent(env.EIA_KEY)}`, cors, { shareFor: 43200, ctx, cacheKey: new Request('https://keys.cache/eia/gas') });
    }
    if ((m = p.match(/^\/traffic\/here\/(\d+)\/(\d+)\/(\d+)\.png$/))) {
      if (!need('here')) return text('HERE traffic isn\u2019t switched on in this key server.', 404, cors);
      const [z, x, y] = m.slice(1).map(Number); if (!tileOk(z, x, y)) return text('Bad tile.', 400, cors);
      if (!(await capOk(env))) return text('Today\u2019s live traffic allowance on this key server is used up. It comes back tomorrow.', 429, cors);
      return pass(`https://traffic.maps.hereapi.com/v3/flow/mc/${z}/${x}/${y}/png?apiKey=${encodeURIComponent(env.HERE_KEY)}`, cors, { keepFor: 240 });
    }
    if ((m = p.match(/^\/traffic\/tomtom\/(flow|incidents)\/([a-z0-9-]+)\/(\d+)\/(\d+)\/(\d+)\.png$/))) {
      if (!need('tomtom')) return text('TomTom traffic isn\u2019t switched on in this key server.', 404, cors);
      const [, kind, style] = m, [z, x, y] = m.slice(3).map(Number);
      if (!TT_STYLES[kind].includes(style) || !tileOk(z, x, y)) return text('Bad tile.', 400, cors);
      return pass(`https://api.tomtom.com/traffic/map/4/tile/${kind}/${style}/${z}/${x}/${y}.png?key=${encodeURIComponent(env.TOMTOM_KEY)}`, cors, { keepFor: 240 });
    }
    if ((m = p.match(/^\/511\/(ct|ne)\/events$/))) {
      const f = m[1] + '511'; if (!need(f)) return text('This 511 feed isn\u2019t switched on in this key server.', 404, cors);
      const host = m[1] === 'ct' ? 'ctroads.org' : 'newengland511.org';
      return pass(`https://${host}/api/getevents?key=${encodeURIComponent(env[FEED_KEY[f]])}&format=json`, cors, { keepFor: 120 });
    }
    if (p === '/workzones') {   // Build 133: MassDOT Work Zones (Connected Work Zones feed); MassDOT itself caches it for a minute
      if (!need('wz')) return text('Work Zones isn\u2019t switched on in this key server.', 404, cors);
      return pass(`https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed?apiKey=${encodeURIComponent(env.WZ_KEY)}`, cors, { keepFor: 60 });
    }
    if ((m = p.match(/^\/tpims\/(il|ky|mn|oh)\/(dynamic|static)$/))) {   // Build 136: Live Truck Parking, public data with no key
      if (!need('tpims')) return text('Live Truck Parking isn\u2019t switched on in this key server.', 404, cors);
      const [, st, kind] = m;
      // the counts change every few minutes and are public, so one answer is shared for 2 minutes; the site lists for a day
      return pass(TPIMS[st][kind], cors, { shareFor: kind === 'dynamic' ? 120 : 86400, ctx, cacheKey: new Request(`https://keys.cache/tpims/${st}/${kind}`) });
    }
    return text('Not a feed this key server passes on.', 404, cors);
  }
};
