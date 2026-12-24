// MapTHis316 Walkie-Talkie relay: a Cloudflare Worker with one Durable Object per channel.
// It passes voice between phones on the same channel, like a CB: one person talks at a time (the "floor"), everyone
// else on the channel hears them. No accounts, no sign-up: people pick a call sign on the phone. Nothing is stored and
// nothing is logged: voice is passed straight through and forgotten.
//
// Setup: see relay/README.md, "Walkie-Talkie relay". In short: npx wrangler deploy -c talk-wrangler.toml, then paste
// the workers.dev address into the map (Walkie-Talkie > Settings > Relay Address).
//
// What it understands (JSON text messages; binary messages are voice):
//   phone -> relay   {t:'hello', call, tag, key}   who I am (call sign, 4-character device tag, and a secret only this
//                                                  phone knows, so nobody else can take over its tag)
//                    {t:'key'}                      I want to talk
//                    {t:'unkey'}                    I'm done talking
//                    {t:'invite', to, n}            ask the phone with device tag `to` for a Private Call
//                    {t:'accept'|'decline', to, n}  answer an invite
//                    {t:'bye'}                      end a Private Call (sent on the call's own channel)
//                    binary                          voice (8 kHz u-law), passed on only from the one holding the floor
//   relay -> phone   {t:'here', list:[{call,tag}]}  who's on the channel
//                    {t:'floor', tag, call}         who's talking now (tag null: nobody)
//                    {t:'busy', tag, call}          someone else is talking; {t:'busy', slow:true}: wait a moment
//                    {t:'invite'|'accept'|'decline'|'bye', from, call, n}
//                    {t:'full'}                     the channel is full
//                    {t:'error', why:'tag'}         another phone holds that tag (the map picks a new one)

const PARROT_DELAY_MS = 700;   // Parrot Test: the pause before your own words come back
const ALLOW_ORIGINS = ['https://spagz316.github.io', 'https://localhost'];   // MJ's website and the Android app
const MAX_PEOPLE = 50;          // on one channel
const MAX_PEOPLE_DIRECT = 2;    // on a Private Call
const MAX_TALK_MS = 30000;      // one press of the talk button
const KEY_GAP_MS = 2000;        // at most one key-up every 2 seconds per phone
const MAX_TEXT = 512;           // bytes in a control message
const MAX_AUDIO = 4096;         // bytes in one voice frame (100 ms of 8 kHz u-law is 800)
const MAX_FRAMES_PER_SEC = 30;  // voice frames per second from one phone
// Build I-1 (relay limits, from the 1.0.19 security check): nobody who finds the relay address can fill channels or run
// up the free Cloudflare plan
const MAX_SOCKETS = 60;         // connections on one channel, named or not (people + a few still saying hello)
const HELLO_MS = 10000;         // a connection that doesn't say who it is within 10 seconds is closed
const FULL_TURN_GAP_MS = 10000; // after talking the whole 30 seconds, a 10 second wait before keying up again
const MAX_CLAIMS = 200;         // tag claims kept per channel; the oldest go first
const IP_PER_MIN = 30;          // new connections a minute from one phone (or one IPv6 /64 block)

const CHANNEL_RE = /^(ch(?:[1-9]|[1-3][0-9]|40)|p-[0-9a-f]{64}|d-[0-9a-f]{32}|e-[0-9a-z]{6,16})$/;   // e-: Parrot Test
const TAG_RE = /^[0-9A-Z]{4}$/;
const CLAIM_MS = 30 * 86400000;   // a tag stays tied to its phone's secret for 30 days after it was last used
async function keyHash(key) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mapthis316-walkie:' + key));
  return [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// a call sign: letters, digits, space and dash, 2 to 16 characters, upper case
export function cleanCall(s) {
  const c = String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
  return c.length >= 2 ? c : '';
}
export function cleanTag(s) { const t = String(s == null ? '' : s).toUpperCase(); return TAG_RE.test(t) ? t : ''; }
const cleanNonce = s => (typeof s === 'string' && /^[0-9a-z]{6,16}$/.test(s)) ? s : '';

// IPv6 phones get a whole block of addresses (/64), so the limit counts the block, not each address (as the key server)
const ipKey = ip => {
  if (!ip.includes(':')) return ip;
  const [h, t] = ip.split('::'), a = h ? h.split(':') : [], b = t === undefined ? [] : t ? t.split(':') : [];
  const g = t === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return g.slice(0, 4).map(x => (parseInt(x, 16) || 0).toString(16)).join(':') + '::/64';
};
const memHits = new Map();
export function limited(req, env) { return limitedNow(req, env); }   // (plain export: some tests load this file as a page script)
async function limitedNow(req, env) {
  const ip = ipKey(req.headers.get('CF-Connecting-IP') || 'x');
  if (env && env.LIMITER && typeof env.LIMITER.limit === 'function') { try { const { success } = await env.LIMITER.limit({ key: ip }); return !success; } catch { } }
  const now = Date.now(), h = memHits.get(ip) || { t: now, n: 0 };
  if (now - h.t > 60000) { h.t = now; h.n = 0; }
  h.n++; memHits.set(ip, h); if (memHits.size > 5000) memHits.clear();
  return h.n > IP_PER_MIN;
}
const text = (status, body) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (origin && !ALLOW_ORIGINS.includes(origin)) return text(403, 'This relay only serves the MapTHis316 map.');
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ch\/([a-z0-9-]{3,80})$/);
    if (!m || !CHANNEL_RE.test(m[1])) return text(200, 'MapTHis316 Walkie-Talkie relay is running. Put this address in the map: Walkie-Talkie > Settings > Relay Address.');
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return text(426, 'The Walkie-Talkie talks over a WebSocket. Open the map to use it.');
    if (await limited(request, env)) return text(429, 'Too many connections from this phone. Try again in a minute.');
    return env.TALK.get(env.TALK.idFromName(m[1])).fetch(request);
  }
};

export class TalkChannel {
  constructor(state, env) {
    this.state = state; this.env = env;
    this.floor = null;           // { ws, tag, call, since } while someone is talking
    this.floorTimer = null;
    this.now = () => Date.now();
  }

  async fetch(request) {
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return text(426, 'WebSocket only.');
    const name = new URL(request.url).pathname.slice(4);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.join(server, name);
    return new Response(null, { status: 101, webSocket: client });
  }

  // a new phone on this channel
  join(ws, name) {
    const direct = String(name || '').startsWith('d-');
    // Parrot Test (MJ, Dec 19): an e- room holds one phone, and plays its own transmission back to it after it lets go
    const echo = String(name || '').startsWith('e-');
    const full = this.people().length >= (echo ? 1 : direct ? MAX_PEOPLE_DIRECT : MAX_PEOPLE) || this.sockets().length >= (echo ? 2 : direct ? 4 : MAX_SOCKETS);
    this.state.acceptWebSocket(ws);
    ws.serializeAttachment({ call: '', tag: '', lastKey: 0, sec: 0, frames: 0, direct, echo, at: this.now() });
    if (full) { this.send(ws, { t: 'full' }); try { ws.close(4001, 'full'); } catch { } return; }
    setTimeout(() => this.dropQuiet(), HELLO_MS + 100);
  }
  // connections that never said who they are, after 10 seconds
  dropQuiet() {
    const now = this.now();
    this.sockets().forEach(w => { const i = this.info(w); if (!i.tag && !i.gone && now - (i.at || 0) >= HELLO_MS) { try { w.serializeAttachment({ ...i, gone: true }); w.close(4003, 'hello'); } catch { } } });
  }

  sockets() { return this.state.getWebSockets(); }
  info(ws) { try { return ws.deserializeAttachment() || {}; } catch { return {}; } }
  people() { return this.sockets().filter(w => this.info(w).tag); }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch { } }
  all(obj, except) { const s = JSON.stringify(obj); this.people().forEach(w => { if (w !== except) { try { w.send(s); } catch { } } }); }
  byTag(tag) { return this.people().find(w => this.info(w).tag === tag); }
  hereList() { return this.people().map(w => { const i = this.info(w); return { call: i.call, tag: i.tag }; }).sort((a, b) => a.call.localeCompare(b.call) || a.tag.localeCompare(b.tag)); }

  // the floor goes back after 30 seconds, even if the phone never says it's done
  releaseIfExpired() {
    if (this.floor && this.now() - this.floor.since >= MAX_TALK_MS) {
      const w = this.floor.ws; try { w.serializeAttachment({ ...this.info(w), fullAt: this.now() }); } catch { }   // talked the whole turn: a short wait
      this.release();
    }
  }
  release() {
    if (!this.floor) return;
    this.floor = null;
    if (this.floorTimer) { clearTimeout(this.floorTimer); this.floorTimer = null; }
    this.all({ t: 'floor', tag: null, call: null });
  }
  floorMsg() { return this.floor ? { t: 'floor', tag: this.floor.tag, call: this.floor.call } : { t: 'floor', tag: null, call: null }; }

  webSocketMessage(ws, msg) {
    this.releaseIfExpired();
    const me = this.info(ws);
    if (typeof msg !== 'string') {
      // voice: only from the one holding the floor, only to everyone else, never kept
      const size = msg && (msg.byteLength != null ? msg.byteLength : msg.length);
      if (!me.tag || !this.floor || this.floor.ws !== ws || !size || size > MAX_AUDIO) return;
      const sec = Math.floor(this.now() / 1000);
      if (me.sec !== sec) { me.sec = sec; me.frames = 0; }
      if (++me.frames > MAX_FRAMES_PER_SEC) { ws.serializeAttachment(me); return; }
      ws.serializeAttachment(me);
      if (me.echo) {   // held here only until the phone lets go, then played back to it and dropped
        if (!this.parrot) this.parrot = [];
        if (this.parrot.length < (MAX_TALK_MS / 1000) * MAX_FRAMES_PER_SEC) this.parrot.push({ at: this.now(), data: msg.slice ? msg.slice(0) : msg });
        return;
      }
      this.people().forEach(w => { if (w !== ws) { try { w.send(msg); } catch { } } });
      return;
    }
    if (msg.length > MAX_TEXT) return;
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'hello') return this.hello(ws, me, m);
    if (!me.tag) return;   // nothing else until the phone says who it is
    return this.control(ws, me, m);
  }

  // Security review (Dec 20): a tag used to be enough to kick a phone off and take its call sign. Now each phone sends a
  // secret with its tag; the relay keeps only a hash of it, for this channel, for 30 days. Only the same secret can
  // replace a phone that's on, or reuse a tag that was claimed. Phones on the old map (no secret) can still join with
  // a tag nobody has claimed.
  async hello(ws, me, m) {
    const call = cleanCall(m.call), tag = cleanTag(m.tag);
    if (!call || !tag) { this.send(ws, { t: 'error', why: 'call' }); return; }
    // the people cap again, here: many connections could open at once and then all say hello
    if (!me.tag) { const others = this.people().filter(w => w !== ws && this.info(w).tag !== tag).length; if (others >= (me.echo ? 1 : me.direct ? MAX_PEOPLE_DIRECT : MAX_PEOPLE)) { this.send(ws, { t: 'full' }); try { ws.close(4001, 'full'); } catch { } return; } }
    const key = typeof m.key === 'string' && /^[0-9a-f]{32,64}$/.test(m.key) ? m.key : '';
    const kh = key ? await keyHash(key) : '';
    const old = this.byTag(tag), oldKh = old && old !== ws ? this.info(old).kh || '' : '';
    if (oldKh && oldKh !== kh) { this.send(ws, { t: 'error', why: 'tag' }); return; }
    // a phone on the old map (no secret) that's still on can't be pushed off by a hello that brings a secret
    if (old && old !== ws && !oldKh && kh) { this.send(ws, { t: 'error', why: 'tag' }); return; }
    const st = this.state.storage, now = this.now();
    if (st) {
      let claim = null; try { claim = await st.get('tag:' + tag); } catch { }
      const live = claim && claim.kh && now - (claim.at || 0) < CLAIM_MS;
      if (live && claim.kh !== kh) { this.send(ws, { t: 'error', why: 'tag' }); return; }
      if (kh && (!live || now - claim.at > 86400000)) { try { if (!live) await this.roomForClaim(st, now); await st.put('tag:' + tag, { kh, at: now }); } catch { } }
    }
    {
      // the same phone coming back (a quick reconnect): drop the old connection
      const old = this.byTag(tag);
      if (old && old !== ws) { if (this.floor && this.floor.ws === old) this.release(); try { old.close(4002, 'replaced'); } catch { } old.serializeAttachment({ ...this.info(old), tag: '' }); }
      Object.assign(me, { call, tag, kh }); ws.serializeAttachment(me);
      this.send(ws, this.floorMsg());
      this.all({ t: 'here', list: this.hereList() });
    }
  }

  // at most MAX_CLAIMS tag claims on a channel: old ones (past 30 days) go first, then the least recently used
  async roomForClaim(st, now) {
    if (!st.list) return;
    const all = await st.list({ prefix: 'tag:' }); if (!all || all.size < MAX_CLAIMS) return;
    const rows = [...all].map(([k, v]) => ({ k, at: (v && v.at) || 0 })).sort((a, b) => a.at - b.at);
    const drop = rows.filter(r => now - r.at >= CLAIM_MS).map(r => r.k);
    for (const r of rows) { if (all.size - drop.length < MAX_CLAIMS) break; if (!drop.includes(r.k)) drop.push(r.k); }
    if (drop.length) await st.delete(drop.slice(0, 128));
  }

  control(ws, me, m) {

    if (m.t === 'key') {
      if (this.floor && this.floor.ws === ws) { this.send(ws, this.floorMsg()); return; }
      if (this.floor) { this.send(ws, { t: 'busy', tag: this.floor.tag, call: this.floor.call }); return; }
      const now = this.now();
      if (now - (me.lastKey || 0) < KEY_GAP_MS || now - (me.fullAt || 0) < FULL_TURN_GAP_MS) { this.send(ws, { t: 'busy', slow: true }); return; }
      me.lastKey = now; ws.serializeAttachment(me);
      this.floor = { ws, tag: me.tag, call: me.call, since: now };
      if (this.floorTimer) clearTimeout(this.floorTimer);
      this.floorTimer = setTimeout(() => { this.floorTimer = null; this.releaseIfExpired(); }, MAX_TALK_MS + 50);
      this.all(this.floorMsg());
      return;
    }
    if (m.t === 'unkey') {
      if (this.floor && this.floor.ws === ws) this.release();
      if (me.echo) this.playBack(ws);
      return;
    }

    if (m.t === 'invite' || m.t === 'accept' || m.t === 'decline') {
      const to = cleanTag(m.to), n = cleanNonce(m.n);
      if (!to || !n || to === me.tag) return;
      const w = this.byTag(to); if (!w) { if (m.t === 'invite') this.send(ws, { t: 'decline', from: to, call: '', n, gone: true }); return; }
      this.send(w, { t: m.t, from: me.tag, call: me.call, n });
      return;
    }
    if (m.t === 'bye') { this.all({ t: 'bye', from: me.tag, call: me.call }, ws); return; }
  }

  // Parrot Test: the frames go back with the same spacing they came in, after a short pause
  playBack(ws) {
    const q = this.parrot || []; this.parrot = [];
    if (!q.length) return;
    const t0 = q[0].at, start = this.now() + PARROT_DELAY_MS;
    this.send(ws, { t: 'parrot', on: true, ms: q[q.length - 1].at - t0 });
    q.forEach((f, i) => setTimeout(() => {
      try { ws.send(f.data); } catch { }
      if (i === q.length - 1) this.send(ws, { t: 'parrot', on: false });
    }, Math.max(0, start + (f.at - t0) - this.now())));
  }

  webSocketClose(ws) { this.leave(ws); }
  webSocketError(ws) { this.leave(ws); }
  leave(ws) {
    const had = this.info(ws).tag;
    if (this.floor && this.floor.ws === ws) this.release();
    try { ws.serializeAttachment({ ...this.info(ws), tag: '' }); } catch { }
    try { ws.close(1000, 'bye'); } catch { }
    if (had) this.all({ t: 'here', list: this.hereList() }, ws);
  }
}
