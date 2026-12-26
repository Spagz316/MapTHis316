const store = new Map(); globalThis.caches = { default: { match: async r => store.get(r.url)?.clone(), put: async (r, res) => store.set(r.url, res) } };
const calls = []; globalThis.fetch = async (url) => { calls.push(url); if (url.includes('bad')) return new Response('nope', { status: 403 }); return new Response(url.includes('eia') ? '{"response":{"data":[{"period":"2026-12-14","value":3.9}]}}' : 'PNG', { status: 200, headers: { 'content-type': url.includes('eia') ? 'application/json' : 'image/png', 'x-secret': 'k' } }); };
const W = (await import('./keys-worker.js')).default;
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const ctx = { waitUntil: p => p };
const env = { FEEDS: 'eia,here', EIA_KEY: 'EIAK', HERE_KEY: 'HEREK', TOMTOM_KEY: 'TTK' };
const go = (path, h = { Origin: 'https://spagz316.github.io' }, e = env) => W.fetch(new Request('https://keys.x.workers.dev' + path, { headers: h }), e, ctx);
let r = await go('/status', {}); let j = await r.json();
ok(JSON.stringify(j.feeds) === '["eia","here"]', 'status lists only feeds switched on with a secret set (tomtom has a key but isn\u2019t listed): ' + j.feeds);
r = await go('/eia/diesel'); const b1 = await r.text();
ok(r.status === 200 && b1.includes('3.9') && !b1.includes('EIAK') && r.headers.get('access-control-allow-origin') === 'https://spagz316.github.io' && !r.headers.get('x-secret'), 'diesel passes through, no key or provider headers in the answer');
r = await go('/eia/gas'); ok(r.status === 200 && calls.some(u => u.includes('PET.EMM_EPMR_PTE_R1X_DPG.W')) && !(await r.text()).includes('EIAK'), 'regular gas passes through on the same EIA key');
const n = calls.length; await go('/eia/diesel'); ok(calls.length === n, 'second diesel request comes from the 12-hour shared cache');
r = await go('/traffic/here/10/300/380.png', { Referer: 'https://spagz316.github.io/MapTHis316/' });
ok(r.status === 200 && r.headers.get('cache-control') === 'private, max-age=240', 'HERE tile works from the website (Referer), kept only by the phone that asked');
r = await go('/traffic/tomtom/flow/relative0/10/300/380.png'); ok(r.status === 404, 'TomTom off until MJ lists it');
r = await go('/511/ct/events'); ok(r.status === 404, 'Connecticut 511 off until MJ lists it');
r = await go('/workzones'); ok(r.status === 404, 'Work Zones off until MJ lists it');
r = await go('/workzones', { Origin: 'https://spagz316.github.io' }, { ...env, FEEDS: 'eia,here,wz', WZ_KEY: 'WZK' }); const wzb = await r.text();
ok(r.status === 200 && calls.some(u => u.startsWith('https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed?apiKey=WZK')) && !wzb.includes('WZK') && r.headers.get('cache-control') === 'private, max-age=60', 'Work Zones passes through once listed with WZ_KEY set, key never in the answer');
r = await go('/status', {}, { ...env, FEEDS: 'eia,here,wz', WZ_KEY: 'WZK' }); ok(JSON.stringify((await r.json()).feeds) === '["eia","here","wz"]', 'status lists wz when switched on');
r = await go('/tpims/oh/dynamic'); ok(r.status === 404, 'Live Truck Parking off until MJ lists it');
r = await go('/tpims/oh/dynamic', { Origin: 'https://spagz316.github.io' }, { ...env, FEEDS: 'eia,here,tpims' });
ok(r.status === 200 && calls.includes('http://ipsens.webhop.biz/ODOT/MaastoDataFeeds/TPIMS/Dynamic') && r.headers.get('cache-control') === 'public, max-age=120', 'Live Truck Parking passes on Ohio\u2019s public http file once listed (no secret needed), shared 2 minutes');
r = await go('/status', {}, { ...env, FEEDS: 'eia,here,tpims' }); ok(JSON.stringify((await r.json()).feeds) === '["eia","here","tpims"]', 'status lists tpims when switched on, with no secret');
r = await go('/tpims/zz/dynamic', { Origin: 'https://spagz316.github.io' }, { ...env, FEEDS: 'eia,here,tpims' }); ok(r.status === 404, 'only the listed states are passed on');
r = await go('/eia/diesel', { Origin: 'https://evil.example' }); ok(r.status === 403, 'other websites turned away');
r = await go('/eia/diesel', {}); ok(r.status === 403, 'no website at all (a script) turned away for feeds');
r = await go('/eia/diesel', { Origin: 'https://localhost' }); ok(r.status === 200, 'Android app (https://localhost) allowed');
r = await go('/traffic/here/30/1/1.png'); ok(r.status === 400, 'out-of-range tile refused');
r = await go('/proxy?url=https://api.tomtom.com/x'); ok(r.status === 404, 'nothing but the map\u2019s own requests is passed on');
r = await go('/traffic/here/10/1/1.png', { Origin: 'https://spagz316.github.io' }, { ...env, HERE_KEY: 'bad' }); const t = await r.text();
ok(r.status === 502 && !t.includes('bad') && !t.includes('nope'), 'a turned-down key gives a plain message, not the provider\u2019s text: ' + t);
let lim = 0; for (let i = 0; i < 260; i++) { const x = await go('/traffic/here/10/2/2.png', { Origin: 'https://spagz316.github.io', 'CF-Connecting-IP': '1.2.3.4' }); if (x.status === 429) lim++; }
ok(lim === 20, `per-phone limit: 240 a minute, then "slow down" (${lim} refused of 260)`);
// daily HERE cap, through a stand-in for the Durable Object counter
const { Cap } = await import('./keys-worker.js');
const store2 = new Map(); const capObj = new Cap({ storage: { get: async k => store2.get(k), put: async (k, v) => { store2.set(k, v); }, list: async () => new Map(store2), delete: async k => store2.delete(k) } });
const CAP = { idFromName: () => 'id', get: () => ({ fetch: u => capObj.fetch(new Request(u)) }) };
const env2 = { ...env, HERE_DAILY_CAP: '60', CAP };
let okN = 0, capped = 0; for (let i = 0; i < 80; i++) { const x = await go('/traffic/here/10/3/3.png', { Origin: 'https://spagz316.github.io', 'CF-Connecting-IP': '9.9.' + (i % 50) + '.1' }, env2); if (x.status === 200) okN++; else if (x.status === 429) capped++; }
ok(okN === 60 && capped === 20, `daily HERE cap: 60 tiles, then "used up until tomorrow" (${okN} served, ${capped} refused)`);
ok([...store2.values()][0] === 60 && store2.size === 1, 'the counter keeps only today\u2019s count');
r = await go('/eia/diesel', { Origin: 'https://spagz316.github.io' }, env2); ok(r.status === 200, 'the cap only touches HERE tiles; diesel still works');
r = await go('/', {}); ok((await r.text()).includes('(v2)'), 'the front page says v2, so a deploy can be checked from outside');
const v6 = []; for (let i = 0; i < 245; i++) { const x = await go('/traffic/tomtom/flow/relative0/10/1/1.png', { Origin: 'https://spagz316.github.io', 'CF-Connecting-IP': '2001:db8:1:2:' + i.toString(16) + '::1' }); v6.push(x.status); }
ok(v6.filter(c => c === 429).length === 5, 'an IPv6 phone switching addresses inside its /64 still counts as one phone');
const v6b = []; for (let i = 0; i < 245; i++) { const x = await go('/traffic/tomtom/flow/relative0/10/1/1.png', { Origin: 'https://spagz316.github.io', 'CF-Connecting-IP': '2001:db8::' + (i + 1).toString(16) }); v6b.push(x.status); }
ok(v6b.filter(c => c === 429).length === 5, 'shortened IPv6 addresses (2001:db8::1, ::2 ...) in one /64 count as one phone too');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
