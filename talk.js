// MapTHis316 add-on: Walkie-Talkie (MJ, Dec 19), on every map since Build I-1 (Dec 24; it was trucking only).
// Push-to-talk voice with other people on the same channel, like a CB: public Channels 1 to 40 (19 to start), a
// Private Channel anyone with the same join code can use, and a one-to-one Private Call with anyone on your channel.
// - No accounts, no sign-up, no email or phone number. You pick a call sign; a short tag made once on this phone
//   (like "SPAGZ · 7K2Q") tells two people with the same call sign apart.
// - Voice goes through MJ's own relay on Cloudflare (relay/talk-worker.js). Its address is typed on the phone
//   (Settings > Relay Address, localStorage myMapTalkRelay) and is never in the code.
// - Sound: the phone's microphone, cleaned up (echo, noise, level), cut to 8 kHz and sent as small u-law frames, the
//   same on iPhone and Android. What you hear plays through whatever the phone plays through, so a Bluetooth headset
//   or the truck's Bluetooth works for listening, and for talking when the phone uses the headset's microphone
//   (Settings > Microphone). Settings > Bluetooth Button Talks lets one press of the headset or steering-wheel
//   play/pause button start talking and the next press stop.
// - Android app: the app itself routes sound to Bluetooth (AudioManager.setCommunicationDevice for Bluetooth SCO).
//   That native part belongs on the android-app branch; this page calls window.mapthis316.talk.onBluetooth(event)
//   when the Walkie-Talkie comes on, goes off, starts and stops talking, if the app has set it.
// - Incoming alert (MJ: "make it an obnoxious one"): when someone starts talking after a quiet spell, a loud two-tone
//   CB squawk plays first (made on the spot, no sound files), the phone buzzes and a small notice shows who it is.
//   A quick back-and-forth only gets the short roger beep. Settings > Phone Notifications adds a notification while
//   the map is open but out of sight.
// - Android app: Settings > Stay On Air (app only) keeps listening with the screen off, through the app's own
//   foreground service (the Walkie plugin, or window.mapthis316.talk.native if the app sets that). The website can't
//   do that: out of sight, the page hangs up after 2 minutes.
// Everything here follows MJ's rules: every part folds away, labels in Title Case, lists A to Z.
(() => {
  const app = window.mapthis316;
  const menu = document.querySelector('.layers .lmenu');
  if (!app || !menu) return;
  const toast = app.toast || (() => { });
  const esc = app.esc || (s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])));
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { } },
    del: k => { try { localStorage.removeItem(k); } catch { } }
  };
  const K = { pttSet: 'myMapTalkPttSet', on: 'myMapTalkOn', call: 'myMapTalkCall', tag: 'myMapTalkTag', ch: 'myMapTalkCh', relay: 'myMapTalkRelay', mic: 'myMapTalkMic',
    bt: 'myMapTalkBt', vol: 'myMapTalkVol', muteIn: 'myMapTalkMuteIn', muted: 'myMapTalkMuted', sec: 'myMapTalkSec',
    alert: 'myMapTalkAlert', alertVol: 'myMapTalkAlertVol', notify: 'myMapTalkNotify', air: 'myMapTalkAir',
    agc: 'myMapTalkAgc', gainDb: 'myMapTalkGainDb', ns: 'myMapTalkNs', btMode: 'myMapTalkBtMode' };
  const cfg = { maxMs: 30000, jitter: 0.2, hiddenMs: 120000, frameMs: 100, alertGapMs: 10000, noticeMs: 4000 };
  const RATE = 8000, FRAME = RATE * cfg.frameMs / 1000;
  // Build I-1 (MJ, Dec 24): the Walkie-Talkie works on every map now, in Layers > Radios and Repeaters (it was trucking only)
  const isTrk = () => true;
  let api = null;   // window.mapthis316.talk, set at the end

  // ---------- who you are: a call sign and this phone's tag ----------
  const cleanCall = s => { const c = String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim(); return c.length >= 2 ? c : ''; };
  let tag = ls.get(K.tag);
  if (!/^[0-9A-Z]{4}$/.test(tag || '')) {
    const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', r = new Uint8Array(4); (crypto.getRandomValues ? crypto.getRandomValues(r) : r.forEach((_, i) => r[i] = Math.random() * 256));
    tag = [...r].map(b => A[b % A.length]).join(''); ls.set(K.tag, tag);
  }
  // a secret only this phone knows, sent with the tag so nobody else can take the tag over (security review, Dec 20)
  const rndHex = n => { const r = new Uint8Array(n); crypto.getRandomValues(r); return [...r].map(b => b.toString(16).padStart(2, '0')).join(''); };
  let tagKey = ls.get('myMapTalkKey');
  if (!/^[0-9a-f]{32}$/.test(tagKey || '')) { tagKey = rndHex(16); ls.set('myMapTalkKey', tagKey); }
  const newTag = () => { const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', r = new Uint8Array(4); crypto.getRandomValues(r); tag = [...r].map(b => A[b % A.length]).join(''); ls.set(K.tag, tag); };
  let call = cleanCall(ls.get(K.call));
  const who = (c, t) => `${c} \u00b7 ${t}`;

  // ---------- the relay address, typed on the phone ----------
  function normRelay(s) {
    let v = String(s || '').trim().replace(/\/+$/, '');
    if (!v) return '';
    if (/^https:\/\//i.test(v)) v = 'wss://' + v.slice(8);
    else if (/^wss:\/\//i.test(v)) v = 'wss://' + v.slice(6);
    else if (/^[a-z]+:\/\//i.test(v)) return '';          // http, ws: not private enough for voice
    else v = 'wss://' + v;
    try { const u = new URL(v); if (!u.hostname || u.username || u.password) return ''; return (u.origin + u.pathname).replace(/\/+$/, ''); } catch { return ''; }
  }
  const relay = () => normRelay(ls.get(K.relay));

  // ---------- channels ----------
  // chan: { kind:'pub', n } | { kind:'priv', hash } | { kind:'direct', id, peer:{call,tag}, back, seen }
  function loadChan() {
    const v = ls.get(K.ch) || '19';
    if (/^p:[0-9a-f]{64}$/.test(v)) return { kind: 'priv', hash: v.slice(2) };
    const n = parseInt(v, 10); return { kind: 'pub', n: n >= 1 && n <= 40 ? n : 19 };
  }
  let chan = loadChan();
  const saveChan = () => { if (chan.kind === 'pub') ls.set(K.ch, String(chan.n)); else if (chan.kind === 'priv') ls.set(K.ch, 'p:' + chan.hash); };
  const roomOf = c => c.kind === 'pub' ? 'ch' + c.n : c.kind === 'priv' ? 'p-' + c.hash : c.kind === 'echo' ? 'e-' + c.id : 'd-' + c.id;
  // MJ (Dec 19): Channel 19 (Truckers) shows green and Channel 9 (Emergency) red, wherever the channel shows
  const chanCls = c => c && c.kind === 'pub' ? (c.n === 19 ? 'tk-c19' : c.n === 9 ? 'tk-c9' : '') : '';
  const chanName = c => c.kind === 'pub' ? `Ch ${c.n}` : c.kind === 'priv' ? 'Private Channel' : c.kind === 'echo' ? 'Parrot Test' : `Private Call \u00b7 ${c.peer.call}`;
  async function sha256hex(s) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const normCode = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const nonce = () => { const r = new Uint8Array(6); crypto.getRandomValues(r); return [...r].map(b => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4); };

  // ---------- muted call signs (kept on this phone) ----------
  let muted = new Set(); try { muted = new Set(JSON.parse(ls.get(K.muted) || '[]').filter(t => /^[0-9A-Z]{4}$/.test(t))); } catch { }
  const saveMuted = () => ls.set(K.muted, JSON.stringify([...muted]));

  // ---------- sound ----------
  let ac = null, outGain = null;
  function audio() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      try { ac = new AC({ latencyHint: 'interactive' }); } catch { try { ac = new AC(); } catch { return null; } }
      outGain = ac.createGain(); outGain.connect(ac.destination); setVol();
    }
    if (ac.state === 'suspended') ac.resume().catch(() => { });
    return ac;
  }
  const vol = () => { const v = parseInt(ls.get(K.vol) || '80', 10); return isFinite(v) ? Math.max(0, Math.min(100, v)) : 80; };
  // ---------- your own level (MJ, Dec 19: set up like the radio apps drivers know) ----------
  // Auto Mic Level on: the phone sets your level (its automatic gain). Off: Mic Gain sets it, -6 to +18 dB.
  const agcOn = () => ls.get(K.agc) !== '0', nsOn = () => ls.get(K.ns) !== '0';
  const gainDb = () => { const v = parseInt(ls.get(K.gainDb) || '0', 10); return isFinite(v) ? Math.max(-6, Math.min(18, v)) : 0; };
  const gainLin = () => agcOn() ? 1 : Math.pow(10, gainDb() / 20);
  let micGainNow = gainLin(), micPeak = 0;
  function setVol() { if (outGain) outGain.gain.value = ls.get(K.muteIn) === '1' ? 0 : Math.pow(vol() / 100, 1.5) * 1.6; }
  // a short chirp at the start and end of each transmission (the "roger beep"). MJ (Dec 20): sending and incoming
  // sound different, so you can tell by ear. Yours: a rising two-note "go" when you key up, one low note when you let
  // go. Someone else: a quick double chirp when they start, the classic falling roger when they finish.
  const TONES = {
    txStart: [[880, 0.05], [1320, 0.07]],        // you: rising, you're on the air
    txEnd: [[660, 0.09]],                        // you: one low note, you let go
    rxStart: [[1500, 0.04], [0, 0.035], [1500, 0.04]],   // them: double chirp, someone's talking
    rxEnd: [[1300, 0.05], [900, 0.07]],          // them: falling roger, they're done
    busy: [[400, 0.12]] };
  TONES.start = TONES.rxStart; TONES.end = TONES.rxEnd;
  function beep(kind) {
    const a = audio(); if (!a || ls.get(K.muteIn) === '1') return;
    const t = a.currentTime + 0.01, tones = TONES[kind] || TONES.rxEnd;
    let at = t;
    tones.forEach(([f, d]) => {
      if (!f) { at += d; return; }   // a short gap between chirps
      const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.18, at + 0.005); g.gain.setValueAtTime(0.18, at + d - 0.01); g.gain.linearRampToValueAtTime(0, at + d);
      o.connect(g); g.connect(outGain); o.start(at); o.stop(at + d + 0.02); at += d;
    });
  }
  // ---------- incoming alert: a loud two-tone squawk, then the voice ----------
  const alertOn = () => ls.get(K.alert) !== '0';
  const alertVol = () => { const v = parseInt(ls.get(K.alertVol) == null ? '100' : ls.get(K.alertVol), 10); return isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; };
  const notifyOn = () => ls.get(K.notify) === '1';
  const alerts = { squawks: 0, oscillators: 0, notices: 0, notifications: 0, vibrations: 0, skipped: 0, last: null };
  const lastHeard = new Map();   // tag -> when that call sign last had the floor
  // ~0.66 s of 880 / 1320 Hz swapping every 110 ms, square and sawtooth together: harsh on purpose, cuts through road
  // noise. Its own level (Alert Volume), not tied to Incoming Volume. Answers when it ends (AudioContext time) or 0.
  function squawk() {
    const a = audio(); if (!a) return 0;
    const v = alertVol() / 100; if (v <= 0) return 0;
    const seg = 0.11, n = 6, t0 = a.currentTime + 0.02, end = t0 + seg * n, peak = 0.5 * Math.pow(v, 1.3);
    const g = a.createGain(); g.connect(a.destination);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.006);
    g.gain.setValueAtTime(peak, end - 0.02); g.gain.linearRampToValueAtTime(0, end);
    ['square', 'sawtooth'].forEach((type, k) => {
      const o = a.createOscillator(); o.type = type; alerts.oscillators++;
      for (let i = 0; i < n; i++) o.frequency.setValueAtTime((i % 2 ? 1320 : 880) * (k ? 1.006 : 1), t0 + i * seg);
      const og = a.createGain(); og.gain.value = k ? 0.45 : 0.55;
      o.connect(og); og.connect(g); o.start(t0); o.stop(end + 0.03);
    });
    alerts.squawks++;
    return end;
  }
  function buzz() {
    const p = natCall('vibrate'); if (p) { p.catch(() => { }); alerts.vibrations++; return; }   // the app buzzes for the page
    try { if (navigator.vibrate && navigator.vibrate([250, 90, 250, 90, 400])) alerts.vibrations++; } catch { }
  }
  // someone else just keyed up: answers true if the squawk played (then the roger beep is left out)
  function incoming(f) {
    const now = Date.now(), last = lastHeard.get(f.tag) || 0;
    lastHeard.set(f.tag, now);
    if (muted.has(f.tag)) return false;
    if (now - last < cfg.alertGapMs) { alerts.skipped++; return false; }   // a back-and-forth: the roger beep is enough
    alerts.last = { call: f.call, tag: f.tag, at: now };
    showNotice(f); osNotify(f);
    if (ls.get(K.muteIn) === '1' || !alertOn()) return false;
    buzz();
    const end = squawk(); if (!end) return false;
    playHead = Math.max(playHead, end + 0.05);   // their voice starts right after the squawk
    return true;
  }
  // a notification when the map is open but out of sight (another tab or app); only if you turned it on
  async function osNotify(f) {
    if (!notifyOn() || document.visibilityState === 'visible') return;
    const title = 'Walkie-Talkie', text = `Incoming \u00b7 ${who(f.call, f.tag)} on ${chanName(chan)}`;
    const n = nat();
    if (n && typeof n.incoming === 'function') { try { await n.incoming({ title, text }); alerts.notifications++; } catch { } return; }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opts = { body: text, tag: 'mt316-talk', renotify: true, vibrate: [250, 90, 250, 90, 400], data: { mt316: 'talk-here' } };
    try {
      const reg = navigator.serviceWorker && navigator.serviceWorker.getRegistration && await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) { await reg.showNotification(title, opts); alerts.notifications++; return; }
    } catch { }
    try { const x = new Notification(title, opts); x.onclick = () => { try { window.focus(); } catch { } openHere(); x.close(); }; alerts.notifications++; } catch { }
  }
  // G.711 u-law
  function mulawEnc(x) {
    let s = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
    const sign = s < 0 ? 0x80 : 0; if (sign) s = -s; if (s > 32635) s = 32635; s += 0x84;
    let exp = 7; for (let mask = 0x4000; (s & mask) === 0 && exp > 0; exp--, mask >>= 1);
    return (~(sign | (exp << 4) | ((s >> (exp + 3)) & 0x0f))) & 0xff;
  }
  const DEC = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const u = ~i & 0xff, e = (u >> 4) & 7; let s = (((u & 0x0f) << 3) + 0x84) << e; s -= 0x84; DEC[i] = ((u & 0x80) ? -s : s) / 32768; }

  // what others say: decoded, brought up to the phone's rate, and played through a small jitter buffer (~200 ms)
  let playHead = 0;
  function playFrame(buf) {
    const a = audio(); if (!a) return;
    const u = new Uint8Array(buf); if (!u.length) return;
    const k = a.sampleRate / RATE, n = Math.max(1, Math.round(u.length * k));
    const ab = a.createBuffer(1, n, a.sampleRate), d = ab.getChannelData(0);
    for (let i = 0; i < n; i++) { const p = i / k, j = Math.floor(p), f = p - j, x0 = DEC[u[Math.min(j, u.length - 1)]], x1 = DEC[u[Math.min(j + 1, u.length - 1)]]; d[i] = x0 + (x1 - x0) * f; }
    const src = a.createBufferSource(); src.buffer = ab; src.connect(outGain);
    const now = a.currentTime;
    if (playHead < now + 0.02 || playHead > now + 1.5) playHead = now + cfg.jitter;
    src.start(playHead); playHead += n / a.sampleRate;
    stats.played++;
  }

  // ---------- the microphone ----------
  const mic = { stream: null, src: null, node: null, sink: null, devId: null, stopT: null, wl: null };
  const down = { phase: 0, acc: 0, n: 0, frame: new Uint8Array(FRAME), fill: 0 };
  const TAP = `class Tap extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(1024); this.n = 0; }
    process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) { for (let i = 0; i < c.length; i++) { this.b[this.n++] = c[i]; if (this.n === this.b.length) { this.port.postMessage(this.b.slice(0)); this.n = 0; } } } return true; } }
    registerProcessor('mt316-tap', Tap);`;
  async function tapNode(a) {
    if (a.audioWorklet && window.AudioWorkletNode) {
      try {
        if (mic.wl !== a) { const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); await a.audioWorklet.addModule(url); URL.revokeObjectURL(url); mic.wl = a; }
        const n = new AudioWorkletNode(a, 'mt316-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
        n.port.onmessage = e => onSamples(e.data, a.sampleRate); return n;
      } catch { }
    }
    const n = a.createScriptProcessor(2048, 1, 1);
    n.onaudioprocess = e => onSamples(e.inputBuffer.getChannelData(0), a.sampleRate); return n;
  }
  // cut down to 8 kHz (averaging each step, which also smooths off the highs), u-law, 100 ms frames
  function onSamples(x, rate) {
    if (!tx.want) return;
    const step = rate / RATE;
    for (let i = 0; i < x.length; i++) {
      down.acc += x[i]; down.n++; down.phase += 1;
      if (down.phase >= step) {
        let v = (down.acc / down.n) * micGainNow; if (v > 1) v = 1; else if (v < -1) v = -1;
        const av = v < 0 ? -v : v; if (av > micPeak) micPeak = av;
        down.phase -= step; down.frame[down.fill++] = mulawEnc(v); down.acc = 0; down.n = 0;
        if (down.fill === FRAME) { frameOut(down.frame.slice(0)); down.fill = 0; }
      }
    }
  }
  async function micStart() {
    clearTimeout(mic.stopT);
    const want = ls.get(K.mic) || '';
    if (mic.stream && mic.devId === want && mic.stream.getAudioTracks().some(t => t.readyState === 'live')) return;
    micStopNow();
    const a = audio(); if (!a) throw new Error('noaudio');
    const base = { echoCancellation: true, noiseSuppression: nsOn(), autoGainControl: agcOn(), channelCount: 1 };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: want ? { ...base, deviceId: { exact: want } } : base }); }
    catch (e) {
      if (!want || (e && e.name === 'NotAllowedError')) throw e;
      stream = await navigator.mediaDevices.getUserMedia({ audio: base });   // the picked headset isn't there now: use the phone's
    }
    mic.stream = stream; mic.devId = want;
    mic.src = a.createMediaStreamSource(stream);
    mic.node = await tapNode(a);
    mic.sink = a.createGain(); mic.sink.gain.value = 0;     // keeps the tap running without playing your own voice back
    mic.src.connect(mic.node); mic.node.connect(mic.sink); mic.sink.connect(a.destination);
    listMics();
  }
  function micStopNow() {
    clearTimeout(mic.stopT);
    try { mic.src && mic.src.disconnect(); mic.node && mic.node.disconnect(); mic.sink && mic.sink.disconnect(); } catch { }
    if (mic.node && mic.node.port) mic.node.port.onmessage = null;
    if (mic.stream) mic.stream.getTracks().forEach(t => { try { t.stop(); } catch { } });
    mic.stream = mic.src = mic.node = mic.sink = null;
  }
  // kept open a few seconds after you let go, so a quick answer starts right away; then the phone's mic light goes off
  const micStopSoon = () => { clearTimeout(mic.stopT); mic.stopT = setTimeout(micStopNow, 8000); };

  // ---------- the connection ----------
  let ws = null, conn = 'off', retry = 0, retryT = null, full = false;
  let here = [], floor = null;
  const stats = { sent: 0, played: 0, dropped: 0 };
  function setConn(v) { conn = v; render(); }
  function connect() {
    clearTimeout(retryT); retryT = null;
    if (!on || !isTrk() || !call || hiddenLong) { if (!ws) setConn('off'); return; }
    const base = relay();
    if (!base) { closeWs(); setConn('norelay'); return; }
    closeWs(); full = false;
    let s; try { s = new WebSocket(base + '/ch/' + roomOf(chan)); } catch { schedule(); return; }
    s.binaryType = 'arraybuffer'; ws = s; setConn(retry ? 'reconnecting' : 'connecting');
    s.onopen = () => { if (ws !== s) return; retry = 0; setConn('open'); try { s.send(JSON.stringify({ t: 'hello', call, tag, key: tagKey })); } catch { } };
    s.onmessage = e => { if (ws === s) onMsg(e.data); };
    s.onclose = () => {
      if (ws !== s) return;
      ws = null; endTx(true); here = []; setFloor(null, true);
      if (full) { setConn('full'); return; }
      if (on && isTrk() && !hiddenLong && relay()) schedule(); else setConn(relay() ? 'off' : 'norelay');
    };
    s.onerror = () => { };
  }
  function schedule() { const d = Math.min(30000, 1000 * Math.pow(2, retry)); retry++; setConn('reconnecting'); clearTimeout(retryT); retryT = setTimeout(connect, d); }
  function closeWs() { const s = ws; ws = null; if (s) { s.onclose = s.onmessage = s.onopen = null; try { s.close(1000); } catch { } } }
  function disconnect() {
    clearTimeout(retryT); retryT = null; retry = 0; endTx(true); closeWs(); here = []; setFloor(null, true); hideInvite(); hideNotice();
    setConn(relay() ? 'off' : 'norelay'); hook('off'); natBtOff();
  }
  const sendJ = o => { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(o)); return true; } catch { } } return false; };
  // move to another channel: leaves the one you're on and joins the new one
  function moveTo(c) { endTx(true); chan = c; saveChan(); retry = 0; here = []; setFloor(null, true); if (on && isTrk()) connect(); render(); }

  function onMsg(d) {
    if (typeof d !== 'string') {
      if (chan.kind === 'echo') { if (!tx.want) { if (d instanceof ArrayBuffer) playFrame(d); else if (d && d.arrayBuffer) d.arrayBuffer().then(playFrame); } return; }   // your own words, back from the relay
      if (!floor || floor.tag === tag) return;
      if (muted.has(floor.tag) || ls.get(K.muteIn) === '1') { stats.dropped++; return; }
      if (d instanceof ArrayBuffer) playFrame(d); else if (d && d.arrayBuffer) d.arrayBuffer().then(playFrame);
      return;
    }
    let m; try { m = JSON.parse(d); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'here' && Array.isArray(m.list)) {
      here = m.list.filter(p => p && typeof p.call === 'string' && typeof p.tag === 'string').map(p => ({ call: cleanCall(p.call) || '?', tag: String(p.tag).slice(0, 4) }));
      if (chan.kind === 'direct') {
        const there = here.some(p => p.tag === chan.peer.tag);
        if (there) chan.seen = true; else if (chan.seen) { toast(`${who(chan.peer.call, chan.peer.tag)} left the Private Call`, 3000); endCall(false); return; }
      }
      render(); return;
    }
    if (m.t === 'floor') { setFloor(m.tag ? { tag: String(m.tag), call: cleanCall(m.call) || '?' } : null); return; }
    if (m.t === 'busy') {
      if (m.slow) { if (tx.want) { endTx(true); toast('Wait a moment before talking again', 2200); } return; }
      if (m.tag) setFloor({ tag: String(m.tag), call: cleanCall(m.call) || '?' }, true);
      if (tx.want) { endTx(true); beep('busy'); flashBusy(); }
      return;
    }
    if (m.t === 'invite') { showInvite(m); return; }
    if (m.t === 'accept') { if (pendingInvite && pendingInvite.tag === m.from && pendingInvite.n === m.n) { const p = pendingInvite; pendingInvite = null; startDirect(p, m.n); } return; }
    if (m.t === 'decline') { if (pendingInvite && pendingInvite.tag === m.from && pendingInvite.n === m.n) { toast(m.gone ? `${who(pendingInvite.call, pendingInvite.tag)} isn\u2019t on the channel now` : `${who(pendingInvite.call, pendingInvite.tag)} didn\u2019t take the Private Call`, 3000); pendingInvite = null; render(); } return; }
    if (m.t === 'bye') { if (chan.kind === 'direct') { toast(`${who(chan.peer.call, chan.peer.tag)} ended the Private Call`, 3000); endCall(false); } return; }
    if (m.t === 'parrot') { parrotPlaying = !!m.on; render(); return; }
    if (m.t === 'full') { full = true; toast(`${chanName(chan)} is full right now. Try another channel.`, 3500); return; }
    if (m.t === 'error' && m.why === 'tag') { const was = tag; newTag(); toast(`Another phone was using tag ${was}, so this phone is ${tag} now. Friends who saved your old tag need the new one.`, 5000); retry = 0; connect(); return; }   // another phone holds this tag: pick a new one and join again
    if (m.t === 'error' && m.why === 'call') { toast('The relay didn\u2019t take that call sign. Change it under Call Sign.', 3500); }
  }
  function setFloor(f, quiet) {
    const prev = floor; floor = f;
    if (f && f.tag === tag) { if (tx.want && !tx.granted) granted(); }
    else if (!quiet) {
      if (f && (!prev || prev.tag !== f.tag) && !incoming(f) && !muted.has(f.tag)) beep('rxStart');
      if (!f && prev && prev.tag !== tag && !muted.has(prev.tag)) beep('rxEnd');
    }
    if (prev && prev.tag !== tag && (!f || f.tag !== prev.tag)) lastHeard.set(prev.tag, Date.now());   // the quiet spell counts from when they let go
    if (!f || f.tag !== tag) { if (tx.want && tx.granted) endTx(true); }
    render();
  }

  // ---------- talking ----------
  const tx = { want: false, granted: false, pending: [], t0: 0, capT: null, tickT: null, latched: false };
  async function startTalk(latched) {
    audio();
    if (tx.want) return;
    if (!ws || ws.readyState !== 1 || conn !== 'open') { flashMsg(conn === 'norelay' ? 'Needs Relay' : 'Not Connected'); return; }
    if (floor && floor.tag !== tag) { beep('busy'); flashBusy(); return; }
    Object.assign(tx, { want: true, granted: false, pending: [], t0: Date.now(), latched: !!latched });
    down.fill = 0; down.acc = 0; down.n = 0; down.phase = 0;
    sendJ({ t: 'key' });
    render();
    await natBt(true);     // Android app: the headset's microphone, if a Bluetooth headset is connected
    try { await micStart(); }
    catch (e) {
      const was = tx.want; endTx(true);
      if (was) toast(e && e.name === 'NotAllowedError' ? 'The microphone isn\u2019t allowed, so the Walkie-Talkie can only listen. Allow it in the phone\u2019s settings for this site.' : 'The microphone couldn\u2019t start', 4500);
      return;
    }
    if (!tx.want) { micStopSoon(); return; }
    clearTimeout(tx.capT); tx.capT = setTimeout(() => { if (tx.want) { endTx(); toast('30 seconds is the most for one go', 2200); } }, cfg.maxMs);
    clearInterval(tx.tickT); tx.tickT = setInterval(render, 500);
  }
  function granted() {
    tx.granted = true; beep('txStart'); hook('key');
    const q = tx.pending.splice(0); q.forEach(sendFrame);
    render();
  }
  function frameOut(f) { meter(micPeak); micPeak = 0; if (!tx.want) return; if (tx.granted) sendFrame(f); else { tx.pending.push(f); if (tx.pending.length > 10) tx.pending.shift(); } }
  function sendFrame(f) { if (ws && ws.readyState === 1 && tx.granted) { try { ws.send(f.buffer); stats.sent++; } catch { } } }
  // let go: what's left of the last frame goes out, then the floor is handed back
  function endTx(quiet) {
    if (!tx.want) return;
    const was = tx.granted;
    if (was && down.fill > 0) { sendFrame(down.frame.slice(0, down.fill)); }
    down.fill = 0;
    tx.want = false; tx.granted = false; tx.pending = []; tx.latched = false;
    clearTimeout(tx.capT); clearInterval(tx.tickT);
    sendJ({ t: 'unkey' });
    if (was) { if (!quiet) beep('txEnd'); hook('unkey'); }
    micStopSoon(); natBtSoon(); render();
  }
  const stopTalk = () => endTx(false);
  let flashT = null, flash = '';
  function flashMsg(t) { flash = t; clearTimeout(flashT); flashT = setTimeout(() => { flash = ''; render(); }, 1800); render(); }
  const flashBusy = () => flashMsg(floor && floor.tag !== tag ? floor.call : 'Busy');

  // ---------- Weather Radio (MJ, Dec 19): NWS alerts and forecast, read aloud ----------
  // NOAA's radio stations don't stream on the internet themselves, so this reads the same National Weather Service
  // alerts and forecast (api.weather.gov, free open data, no key) in the phone's voice. Nothing runs until you tap Play.
  const wx = { busy: false, playing: false, t: null };
  function wxSay(text) {
    if (typeof app.speak === 'function') { app.speak(text); return; }
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; { let want = null; try { want = localStorage.getItem('myMapNavVoice'); } catch { } const v = want && speechSynthesis.getVoices().find(x => x.name === want); if (v) u.voice = v; }   /* the voice picked for turn-by-turn (MJ, Dec 20) */ u.onend = () => { wx.playing = false; render(); }; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  }
  function wxStop() { wx.playing = false; clearTimeout(wx.t); try { window.speechSynthesis && speechSynthesis.cancel(); } catch { } if (typeof app.stopSpeaking === 'function') app.stopSpeaking(); render(); }   // the app cuts its own speech off mid-sentence
  const wxWhere = () => new Promise(res => {
    const lc = app.liveCoords && app.liveCoords.state && app.liveCoords.state.fix; if (lc) return res(lc);
    try { navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(app.map ? app.map.getCenter() : null), { timeout: 8000, maximumAge: 300000 }); }
    catch { res(app.map ? app.map.getCenter() : null); }
  });
  async function wxPlay() {
    if (wx.playing) { wxStop(); return; }
    if (wx.busy) return;
    wx.busy = true; render();
    const out = $('.tk-wxt');
    try {
      const ll = await wxWhere(); if (!ll) throw new Error('where');
      const lat = (+ll.lat).toFixed(4), lng = (+ll.lng).toFixed(4), H = { headers: { Accept: 'application/geo+json' } };
      const pt = await (await fetch(`https://api.weather.gov/points/${lat},${lng}`, H)).json();
      const p = pt && pt.properties; if (!p || !p.forecast) throw new Error('us');
      const rl = p.relativeLocation && p.relativeLocation.properties, place = rl ? `${rl.city}, ${rl.state}` : 'your area';
      const [fc, al] = await Promise.all([fetch(p.forecast, H).then(r => r.json()).catch(() => null), fetch(`https://api.weather.gov/alerts/active?point=${lat},${lng}`, H).then(r => r.json()).catch(() => null)]);
      const alerts = (al && al.features || []).map(f => f.properties).filter(Boolean);
      const periods = (fc && fc.properties && fc.properties.periods || []).slice(0, 3);
      const parts = [`MapTHis316 Weather Radio, for ${place}.`];
      parts.push(alerts.length ? `${alerts.length} active alert${alerts.length === 1 ? '' : 's'}. ` + alerts.slice(0, 3).map(a => `${a.event}. ${(a.headline || '').replace(/\s+/g, ' ')}`).join(' ') : 'No active weather alerts.');
      periods.forEach(q => parts.push(`${q.name}: ${q.detailedForecast}`));
      const text = parts.join(' ');
      if (out) out.textContent = text;
      wx.playing = true; wxSay(text);
      clearTimeout(wx.t); wx.t = setTimeout(() => { wx.playing = false; render(); }, Math.min(240000, text.length * 75));
    } catch (e) {
      if (out) out.textContent = e && e.message === 'us' ? 'Weather Radio covers the United States only.' : navigator.onLine === false ? 'Weather Radio needs a signal.' : 'The weather service didn\u2019t answer. Try again in a minute.';
    } finally { wx.busy = false; render(); }
  }

  // ---------- Parrot Test: your own transmission played back by the relay (MJ, Dec 19) ----------
  let parrotPlaying = false;
  function startParrot() {
    if (chan.kind === 'echo') return;
    if (chan.kind === 'direct') { toast('End this Private Call first', 2200); return; }
    if (!relay()) { toast('Add your Relay Address in Settings first', 3000); return; }
    parrotPlaying = false;
    moveTo({ kind: 'echo', id: nonce(), back: chan });
    setSec('chan');
    toast('Parrot Test: hold to talk, then let go to hear yourself', 3500);
  }
  function endParrot() { if (chan.kind !== 'echo') return; parrotPlaying = false; moveTo(chan.back || { kind: 'pub', n: 19 }); }
  function meter(p) {
    const m = ui.querySelector('.tk-meter i'); if (!m || panel.hidden) return;
    m.style.width = Math.round(Math.min(1, p) * 100) + '%';
    m.classList.toggle('hot', p > 0.9);
  }

  // ---------- one-to-one: Private Call ----------
  let pendingInvite = null, inviteIn = null, inviteT = null;
  function privateCall(p) {
    if (chan.kind === 'direct') { toast('End this Private Call first', 2200); return; }
    if (!ws || conn !== 'open') { toast('Not connected', 2000); return; }
    pendingInvite = { call: p.call, tag: p.tag, n: nonce() };
    sendJ({ t: 'invite', to: p.tag, n: pendingInvite.n });
    toast(`Calling ${who(p.call, p.tag)}\u2026`, 3000);
    const mine = pendingInvite; setTimeout(() => { if (pendingInvite === mine) { pendingInvite = null; toast(`No answer from ${who(p.call, p.tag)}`, 2600); render(); } }, 30000);
    render();
  }
  async function startDirect(p, n) {
    const id = (await sha256hex('mt316d:' + [tag, p.tag].sort().join(':') + ':' + n)).slice(0, 32);
    const back = chan.kind === 'direct' ? chan.back : chan;
    moveTo({ kind: 'direct', id, peer: { call: p.call, tag: p.tag }, back, seen: false });
    toast(`Private Call with ${who(p.call, p.tag)}`, 2600);
  }
  function endCall(tell) {
    if (chan.kind !== 'direct') return;
    if (tell) sendJ({ t: 'bye' });
    const back = chan.back || { kind: 'pub', n: 19 };
    moveTo(back);
  }
  const inv = document.createElement('div'); inv.id = 'tkInvite'; inv.hidden = true; inv.setAttribute('role', 'alertdialog');
  inv.innerHTML = '<div class="tk-iv-t"></div><div class="tk-iv-b"><button type="button" class="tk-go" data-a="accept">Accept</button><button type="button" data-a="decline">Decline</button></div>';
  function showInvite(m) {
    const from = String(m.from || ''), c = cleanCall(m.call) || '?';
    if (!/^[0-9A-Z]{4}$/.test(from) || muted.has(from) || chan.kind === 'direct') { sendJ({ t: 'decline', to: from, n: m.n }); return; }
    inviteIn = { tag: from, call: c, n: m.n };
    inv.querySelector('.tk-iv-t').textContent = `${who(c, from)} Wants a Private Call`;
    inv.hidden = false; beep('start');
    clearTimeout(inviteT); inviteT = setTimeout(() => answerInvite(false), 30000);
  }
  function hideInvite() { inv.hidden = true; inviteIn = null; clearTimeout(inviteT); }
  function answerInvite(yes) {
    const i = inviteIn; hideInvite(); if (!i) return;
    sendJ({ t: yes ? 'accept' : 'decline', to: i.tag, n: i.n });
    if (yes) startDirect(i, i.n);
  }
  inv.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) answerInvite(b.dataset.a === 'accept'); });

  // ---------- the Android app's own part (nothing of this runs on the website) ----------
  // The app's Walkie plugin (or window.mapthis316.talk.native, if the app sets it): startOnAir/stopOnAir for the
  // Stay On Air foreground service, bluetooth({on}) to use a Bluetooth headset's microphone, incoming() for a phone
  // notification, requestNotifications(). Missing methods are simply skipped.
  function nat() {
    if (api && api.native) return api.native;
    const C = window.Capacitor, P = C && C.Plugins;
    return C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() && P && P.Walkie && typeof P.Walkie.startOnAir === 'function' ? P.Walkie : null;
  }
  const natCall = (m, o) => { const n = nat(); if (!n || typeof n[m] !== 'function') return null; try { return Promise.resolve(n[m](o || {})); } catch (e) { return Promise.reject(e); } };
  // Bluetooth microphone: switched on when you key up, let go 8 seconds after you stop (a quick answer needs no wait)
  let btRouted = false, btRouteT = null;
  async function natBt() {
    clearTimeout(btRouteT);
    if (btRouted) return;
    const p = natCall('bluetooth', { on: true }); if (!p) return;
    btRouted = true;
    await Promise.race([p.catch(() => { btRouted = false; }), new Promise(r => setTimeout(r, 800))]);
  }
  function natBtOff() { clearTimeout(btRouteT); if (!btRouted) return; btRouted = false; const p = natCall('bluetooth', { on: false }); if (p) p.catch(() => { }); }
  const natBtSoon = () => { clearTimeout(btRouteT); if (btRouted) btRouteT = setTimeout(natBtOff, 8000); };
  // Stay On Air: the app keeps running with the screen off, with a notification the whole time
  const airWanted = () => ls.get(K.air) === '1';
  let airUp = false, airKey = '';
  function airSync() {
    natListen();
    const n = nat(), want = !!n && airWanted() && on && isTrk() && !!call;
    if (want) {
      const k = chanName(chan) + '|' + who(call, tag);
      if (airUp && k === airKey) return;
      airUp = true; airKey = k;
      const p = natCall('startOnAir', { channel: chanName(chan), call: who(call, tag) });
      if (p) p.catch(() => { if (airKey === k) { airUp = false; airKey = ''; ls.set(K.air, '0'); toast('Android wouldn\u2019t start Stay On Air', 3000); render(); } });
    } else if (airUp) {
      airUp = false; airKey = '';
      const p = natCall('stopOnAir'); if (p) p.catch(() => { });
    }
  }
  function natListen() {
    const n = nat(); if (!n || typeof n.addListener !== 'function' || natListen.done) return;
    natListen.done = true;
    try {
      // Stop on the notification: Stay On Air goes off, the Walkie-Talkie stays on while the map is open
      n.addListener('onAirStopped', () => { airUp = false; airKey = ''; ls.set(K.air, '0'); render(); toast('Stay On Air stopped', 2500); if (document.visibilityState === 'hidden') hiddenTimer(); });
      n.addListener('openHere', () => openHere());
      n.addListener('ptt', e => onPtt(e));
      n.addListener('pttLearned', e => { ls.set(K.pttSet, '1'); pb.learning = false; pb.name = (e && e.name) || ''; pb.t = 0; btSync(); toast(`PTT Button set: ${pb.name}`, 2600); render(); });
    } catch { }
  }

  // ---------- Bluetooth: headset and steering-wheel buttons ----------
  // Web pages only hear single presses of play/pause (no press-and-hold), so one press starts talking and the next
  // press stops. A silent sound plays on a loop while this is on, so the phone sends those presses to this page.
  let btEl = null;
  function silentWav() {
    const n = 4000, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  function btToggle() { if (!on || !isTrk()) return; if (tx.want) stopTalk(); else startTalk(true); keepBt(); }
  function keepBt() { if (btEl && btEl.paused) btEl.play().catch(() => { }); if (navigator.mediaSession) try { navigator.mediaSession.playbackState = 'playing'; } catch { } }
  function btOn() {
    const ms = navigator.mediaSession;
    if (!btEl) { btEl = document.createElement('audio'); btEl.id = 'tkSilence'; btEl.loop = true; btEl.src = silentWav(); btEl.setAttribute('playsinline', ''); btEl.hidden = true; document.body.appendChild(btEl); }
    btEl.play().catch(() => { });
    if (ms) {
      try { ms.metadata = new MediaMetadata({ title: 'Walkie-Talkie', artist: `MapTHis316 \u00b7 ${chanName(chan)}` }); } catch { }
      ['play', 'pause', 'stop'].forEach(a => { try { ms.setActionHandler(a, btToggle); } catch { } });
      try { ms.playbackState = 'playing'; } catch { }
    }
  }
  function btOff() {
    const ms = navigator.mediaSession;
    if (ms) ['play', 'pause', 'stop'].forEach(a => { try { ms.setActionHandler(a, null); } catch { } });
    if (btEl) { try { btEl.pause(); } catch { } }
  }
  const btWanted = () => ls.get(K.bt) === '1';
  // In the Android app the phone itself reads the button, so a press-and-hold works (MJ, Dec 19), and any button can be
  // taught with Set PTT Button. The website keeps the one-press way above.
  const natPtt = () => { const n = nat(); return !!(n && typeof n.setPtt === 'function'); };
  const btMode = () => ls.get(K.btMode) === 'tap' ? 'tap' : 'hold';
  let pb = { name: '', learning: false, on: false, t: 0 };
  function pttSync() {
    // MJ (Dec 20): a button set with Set PTT Button works on its own, without the Bluetooth Button Talks switch
    const want = on && isTrk() && (btWanted() || ls.get(K.pttSet) === '1');
    if (want === pb.on && pb.t) return; pb.on = want; pb.t = Date.now();
    const p = natCall('setPtt', { on: want }); if (p) p.then(r => { if (r) pb.name = r.name || ''; render(); }).catch(() => { });
  }
  function onPtt(e) {
    if (!on || !isTrk()) return;
    const down = !!(e && e.down);
    if (btMode() === 'hold') { if (down) startTalk(false); else if (tx.want) stopTalk(); }
    else if (down) btToggle();
  }
  // a button set before this version (kept by the app) counts as set too
  let pttAsked = false;
  function pttKnown() { if (pttAsked || ls.get(K.pttSet)) return; pttAsked = true; const p = natCall('pttStatus'); if (p) p.then(r => { if (r && r.code >= 0) { ls.set(K.pttSet, '1'); pb.name = r.name || ''; pb.t = 0; btSync(); render(); } }).catch(() => { }); }
  function btSync() { if (natPtt()) { pttKnown(); btOff(); pttSync(); return; } if (on && isTrk() && btWanted()) btOn(); else btOff(); }
  // the Android app sets window.mapthis316.talk.onBluetooth to route sound to a Bluetooth headset (SCO)
  function hook(ev) { const f = api && api.onBluetooth; if (typeof f === 'function') { try { f({ event: ev, channel: roomOf(chan), call, tag }); } catch { } } }

  // ---------- microphones to pick from (A to Z, Phone Default first) ----------
  let mics = [];
  async function listMics() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      let k = 0;
      mics = all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map(d => ({ id: d.deviceId, label: d.label || `Microphone ${++k}` }))
        .sort((a, b) => a.label.localeCompare(b.label));
    } catch { mics = []; }
    fillMics();
  }
  function fillMics() {
    const sel = ui.querySelector('#tkMic'); if (!sel) return;
    const cur = ls.get(K.mic) || '';
    const opts = [{ id: '', label: 'Phone Default' }].concat(mics);
    if (cur && !mics.some(m => m.id === cur)) opts.push({ id: cur, label: 'Picked Microphone (Not Connected)' });
    sel.innerHTML = opts.map(o => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('');
    sel.value = cur;
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (on) listMics(); });

  // ---------- the switch in the layers menu (Radios and Repeaters) ----------
  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 1.5v5" stroke="#263238" stroke-width="2" stroke-linecap="round"/><rect x="5.5" y="6" width="13" height="16.5" rx="3" fill="#e65100"/><rect x="8" y="8.5" width="8" height="4.5" rx="1" fill="#fff3e0"/><circle cx="12" cy="17.5" r="2.6" fill="#fff3e0"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'talkBtn'; btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = `<span class="aa" aria-hidden="true">${ICON}</span><span class="tk-l crl">Walkie-Talkie</span><small class="mh">Push to talk with others on a channel, like a CB. Needs the relay address below.</small>`;
  btn.title = 'Push-to-talk with other people on a channel, using call signs';
  btn.hidden = !isTrk();
  btn.addEventListener('click', async e => { e.stopPropagation(); audio(); if (!on) { if (!call && !(await askCall())) return; setOn(true, true); } else setOn(false, true); });
  const lg = menu.querySelector('#legend'); lg ? menu.insertBefore(btn, lg) : menu.appendChild(btn);

  async function askCall() {
    if (!app.openDialog) return false;
    let val = call;
    const r = await app.openDialog(`<h2>Your Call Sign</h2>
      <p>People on the Walkie-Talkie see your call sign with this phone\u2019s tag, so they know who they\u2019re talking to. No account, no sign-up.</p>
      <label for="tkCallIn">Call Sign</label><input type="text" id="tkCallIn" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(call)}">
      <p class="attr" id="tkCallMsg">2 to 16 letters, numbers, spaces or dashes. This phone\u2019s tag: ${esc(tag)}</p>
      <div class="row"><button value="cancel">Cancel</button><button value="ok" class="go" id="tkCallOk">Save</button></div>`, () => {
      const i = document.getElementById('tkCallIn'), msg = document.getElementById('tkCallMsg');
      const upd = () => { val = i.value; const c = cleanCall(val); msg.textContent = c ? `You\u2019ll show as ${who(c, tag)}` : `2 to 16 letters, numbers, spaces or dashes. This phone\u2019s tag: ${tag}`; };
      i.addEventListener('input', upd); upd(); i.focus();
      document.getElementById('tkCallOk').addEventListener('click', e => { if (!cleanCall(i.value)) { e.preventDefault(); msg.textContent = 'Pick a call sign of 2 to 16 letters or numbers first'; i.focus(); } });
    });
    const c = cleanCall(val);
    if (r !== 'ok' || !c) return false;
    const changed = c !== call; call = c; ls.set(K.call, c);
    if (changed && ws) connect();     // tell the channel the new call sign
    render(); return true;
  }

  // ---------- on screen: the talk button, a folded chip that opens into sections, and who's talking ----------
  const ui = document.createElement('div'); ui.id = 'tkUi'; ui.hidden = true;
  const SECS = [   // A to Z
    { id: 'call', name: 'Call Sign' },
    { id: 'chan', name: 'Channel' },
    { id: 'here', name: 'Here Now' },
    { id: 'set', name: 'Settings' },
    { id: 'wx', name: 'Weather Radio' }];
  const chev = '<svg class="tk-c" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m8 10 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const chOpts = Array.from({ length: 40 }, (_, i) => `<option value="${i + 1}"${i + 1 === 19 ? ' class="tk-c19"' : i + 1 === 9 ? ' class="tk-c9"' : ''}>Channel ${i + 1}${i + 1 === 19 ? ' (Truckers)' : i + 1 === 9 ? ' (Emergency)' : ''}</option>`).join('') + '<option value="p">Private Channel</option>';
  const swBtn = (id, label) => `<button type="button" class="tk-sw" id="${id}" aria-pressed="false"><span>${label}</span><i aria-hidden="true"></i></button>`;
  const body = {
    call: `<p class="tk-me"></p><button type="button" class="tk-act" id="tkCallChange">Change Call Sign</button>`,
    chan: `<div class="tk-direct" hidden><p class="tk-dw"></p><button type="button" class="tk-act tk-bad" id="tkEndCall">End Call</button></div>
      <div class="tk-pick"><label for="tkChSel">Channel</label><select id="tkChSel">${chOpts}</select>
      <div class="tk-priv" hidden><label for="tkCode">Join Code</label><div class="tk-rowi"><input type="text" id="tkCode" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Same code as your group"><button type="button" class="tk-act" id="tkJoin">Join</button></div>
      <p class="tk-help">Anyone who types the same code is on the same Private Channel. The code itself never leaves this phone.</p></div>
      <p class="tk-help tk-ch9" hidden>Channel 9 reaches other MapTHis316 drivers on it. It doesn\u2019t call 911.</p>
      <button type="button" class="tk-act" id="tkParrot">Parrot Test</button><p class="tk-help">Hear yourself the way others do: hold to talk, let go, and it plays back.</p></div>`,
    here: `<ul class="tk-list"></ul>`,
    wx: `<p class="tk-help">The latest National Weather Service alerts and forecast for where you are, read aloud like weather radio. It only downloads when you tap Play.</p>
      <button type="button" class="tk-act" id="tkWxPlay">Play Weather Radio</button><p class="tk-wxt" aria-live="polite"></p>`,
    set: `<div class="tk-set">${swBtn('tkAlertOn', 'Alert Sound')}
      <p class="tk-help">A loud two-tone squawk and a buzz when someone starts talking after a quiet spell. In a back-and-forth (the same call sign again within 10 seconds) only the short beep plays. Someone else starting sounds like a quick double chirp; your own key-up is a rising two-note tone, so you can tell them apart.</p></div>
      <div class="tk-set"><label for="tkAlertVol">Alert Volume</label><input type="range" id="tkAlertVol" min="0" max="100" step="5"></div>
      <div class="tk-set">${swBtn('tkAgc', 'Auto Mic Level')}<p class="tk-help">The phone keeps your voice at an even level. Turn it off to set your own with Mic Gain.</p></div>
      <div class="tk-set">${swBtn('tkBt', 'Bluetooth Button Talks')}
      <p class="tk-help">One press of your headset or steering-wheel play/pause button starts talking, the next press stops (30 seconds at most). Web pages can\u2019t see a press-and-hold, so it works on, then off. A Bluetooth headset or the truck\u2019s Bluetooth plays what you hear; pick the headset under Microphone to talk through it.</p>
      <p class="tk-help tk-webptt" hidden>Hardware buttons (Set PTT Button, volume keys, press and hold on a headset) work in the Android app only.</p></div>
      <div class="tk-set tk-natptt" hidden><label for="tkBtMode">Button Mode</label><select id="tkBtMode"><option value="hold">Hold to Talk</option><option value="tap">Tap to Talk</option></select>
      <p class="tk-help">Hold to Talk: talk while you hold the button, like a radio. Tap to Talk: one press on, the next press off.</p></div>
      <div class="tk-set"><label for="tkVol">Incoming Volume</label><input type="range" id="tkVol" min="0" max="100" step="5"></div>
      <div class="tk-set tk-gainset"><label for="tkGain">Mic Gain <b class="tk-gv"></b></label><input type="range" id="tkGain" min="-6" max="18" step="1">
      <div class="tk-meter" aria-hidden="true"><i></i></div><p class="tk-help" id="tkGainHelp"></p></div>
      <div class="tk-set"><label for="tkMic">Microphone</label><select id="tkMic"></select><p class="tk-help">Names show after the first time you talk.</p></div>
      <div class="tk-set">${swBtn('tkMuteIn', 'Mute Incoming')}<p class="tk-help">Silences voices and the alert.</p></div>
      <div class="tk-set">${swBtn('tkNs', 'Noise Suppression')}<p class="tk-help">Cuts road and engine noise from your voice. Turn it off if you sound choppy.</p></div>
      <div class="tk-set">${swBtn('tkNotify', 'Phone Notifications')}<p class="tk-help" id="tkNotifyHelp"></p></div>
      <div class="tk-set"><label for="tkRelay">Relay Address</label><div class="tk-rowi"><input type="url" id="tkRelay" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="wss://mapthis316-talk.yourname.workers.dev"><button type="button" class="tk-act" id="tkRelaySave">Save</button></div>
      <p class="tk-help">Your own Walkie-Talkie relay on Cloudflare. Kept only on this phone. How to set one up: relay/README.md in the MapTHis316 repo, \u201cWalkie-Talkie relay\u201d.</p></div>
      <div class="tk-set tk-natptt" hidden><button type="button" class="tk-act" id="tkSetPtt">Set PTT Button</button> <button type="button" class="tk-act" id="tkClearPtt" hidden>Use Headset Button</button>
      <p class="tk-help" id="tkPttHelp"></p></div>
      <div class="tk-set tk-air" hidden>${swBtn('tkAir', 'Stay On Air')}
      <p class="tk-help">Keeps the Walkie-Talkie listening, with its alert, when the screen is off or you\u2019re in another app. A notification shows the whole time, with Stop on it. Uses more battery.</p></div>
      <div class="tk-set"><button type="button" class="tk-act" id="tkTestAudio">Test Audio</button><p class="tk-help">Starts the Parrot Test: hold to talk, let go, and your own words play back through your relay. Nobody else hears it.</p></div>`
  };
  ui.innerHTML = `<div id="tkBox"><div id="tkPanel" hidden>
      <p class="tk-note" hidden></p>
      ${SECS.map(s => `<div class="tk-sec" data-s="${s.id}"><button type="button" class="tk-h" aria-expanded="false"><span class="tk-t">${s.name}</span><span class="tk-n"></span>${chev}</button><div class="tk-b" hidden>${body[s.id]}</div></div>`).join('')}
    </div><button type="button" id="tkChip" aria-expanded="false"><span class="tk-ct">Walkie-Talkie</span>${chev}</button></div>
    <div id="tkBanner" hidden aria-live="polite"></div>
    <button type="button" id="tkNotice" hidden aria-live="assertive"></button>
    <button type="button" id="tkPtt" aria-label="Hold To Talk"><span class="tk-pi" aria-hidden="true">${ICON}</span><span class="tk-pt">Hold to Talk</span></button>`;
  ui.appendChild(inv);
  document.body.appendChild(ui);
  const $ = s => ui.querySelector(s);
  const panel = $('#tkPanel'), chip = $('#tkChip'), banner = $('#tkBanner'), ptt = $('#tkPtt'), box = $('#tkBox');
  let openSec = ls.get(K.sec) || '';
  function setSec(id) { openSec = id; ls.set(K.sec, id); render(); }
  ui.querySelectorAll('.tk-sec').forEach(s => s.querySelector('.tk-h').addEventListener('click', () => setSec(openSec === s.dataset.s ? '' : s.dataset.s)));
  const setPanel = v => { panel.hidden = !v; chip.setAttribute('aria-expanded', String(v)); box.classList.toggle('open', v); if (v) { listMics(); $('#tkRelay').value = ls.get(K.relay) || ''; } render(); };
  chip.addEventListener('click', () => setPanel(panel.hidden));
  $('#tkCallChange').addEventListener('click', () => askCall());
  $('#tkEndCall').addEventListener('click', () => chan.kind === 'echo' ? endParrot() : endCall(true));
  $('#tkParrot').addEventListener('click', () => startParrot());
  $('#tkTestAudio').addEventListener('click', () => startParrot());
  $('#tkWxPlay').addEventListener('click', () => wxPlay());
  $('#tkBtMode').addEventListener('change', e => { ls.set(K.btMode, e.target.value); render(); });
  $('#tkSetPtt').addEventListener('click', () => {
    natListen(); pb.learning = true; render();
    const p = natCall('learnPtt', { on: true }); if (p) p.catch(() => { });
    toast('Press the button you want to use', 4000);
    setTimeout(() => { if (pb.learning) { pb.learning = false; const q = natCall('learnPtt', { on: false }); if (q) q.catch(() => { }); pb.t = 0; btSync(); render(); } }, 15000);
  });
  $('#tkClearPtt').addEventListener('click', () => { ls.set(K.pttSet, '0'); const p = natCall('clearPtt'); if (p) p.then(() => { pb.name = ''; }).catch(() => { }).finally(() => { btSync(); render(); }); toast('Back to the headset\u2019s own button', 2200); });
  const micChanged = () => { micGainNow = gainLin(); if (mic.stream && !tx.want) micStopNow(); render(); };   // picked up on the next press
  $('#tkAgc').addEventListener('click', () => { ls.set(K.agc, agcOn() ? '0' : '1'); micChanged(); });
  $('#tkNs').addEventListener('click', () => { ls.set(K.ns, nsOn() ? '0' : '1'); micChanged(); });
  $('#tkGain').addEventListener('input', e => { ls.set(K.gainDb, e.target.value); micGainNow = gainLin(); render(); });
  $('#tkChSel').addEventListener('change', e => {
    const v = e.target.value;
    if (v === 'p') { $('.tk-priv').hidden = false; $('#tkCode').focus(); return; }
    $('.tk-priv').hidden = true; moveTo({ kind: 'pub', n: parseInt(v, 10) });
  });
  async function joinPrivate() {
    const code = normCode($('#tkCode').value);
    if (code.length < 4) { toast('Use a join code of at least 4 characters', 2600); return; }
    const hash = await sha256hex('mt316:' + code);
    $('#tkCode').value = '';
    moveTo({ kind: 'priv', hash }); toast('On your Private Channel', 2200);
  }
  $('#tkJoin').addEventListener('click', joinPrivate);
  $('#tkCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); joinPrivate(); } });
  $('#tkBt').addEventListener('click', () => { ls.set(K.bt, btWanted() ? '0' : '1'); btSync(); render(); if (btWanted()) toast('Bluetooth Button Talks on: press play/pause on your headset to talk, again to stop', 3500); });
  $('#tkMuteIn').addEventListener('click', () => { ls.set(K.muteIn, ls.get(K.muteIn) === '1' ? '0' : '1'); setVol(); render(); });
  $('#tkAlertOn').addEventListener('click', () => { ls.set(K.alert, alertOn() ? '0' : '1'); render(); if (alertOn()) { audio(); squawk(); } });
  $('#tkAlertVol').addEventListener('input', e => { ls.set(K.alertVol, e.target.value); });
  $('#tkAlertVol').addEventListener('change', () => { if (alertOn() && ls.get(K.muteIn) !== '1') { audio(); squawk(); } });   // a sample at the new level
  // Phone Notifications: permission is asked only here, when you turn it on
  $('#tkNotify').addEventListener('click', async () => {
    if (notifyOn()) { ls.set(K.notify, '0'); render(); return; }
    let okN = false;
    const p = natCall('requestNotifications');
    if (p) { try { const r = await p; okN = !r || r.notifications !== 'denied'; } catch { } if (!okN) toast('Notifications are off for MapTHis316. Allow them in the phone\u2019s settings for the app.', 4000); }
    else if ('Notification' in window) {
      let perm = Notification.permission;
      if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch { } }
      okN = perm === 'granted';
      if (!okN) toast('Notifications are blocked for this site. Allow them in the browser\u2019s site settings.', 4000);
    } else toast('This browser can\u2019t show notifications', 3000);
    ls.set(K.notify, okN ? '1' : '0'); render();
  });
  $('#tkAir').addEventListener('click', () => {
    ls.set(K.air, airWanted() ? '0' : '1'); render();
    if (airWanted()) toast(on && isTrk() ? 'Stay On Air: listening with the screen off' : 'Stay On Air comes on with the Walkie-Talkie', 3000);
  });
  $('#tkVol').addEventListener('input', e => { ls.set(K.vol, e.target.value); setVol(); });
  $('#tkMic').addEventListener('change', e => { if (e.target.value) ls.set(K.mic, e.target.value); else ls.del(K.mic); if (mic.stream && !tx.want) micStopNow(); });
  function saveRelay() {
    const raw = $('#tkRelay').value.trim();
    if (!raw) { ls.del(K.relay); disconnect(); toast('Relay address removed', 2200); return; }
    const v = normRelay(raw);
    if (!v) { toast('That doesn\u2019t look like a relay address. It starts with https:// or wss://', 3500); return; }
    ls.set(K.relay, v); $('#tkRelay').value = v; retry = 0; toast('Relay address saved on this phone', 2200);
    if (on && isTrk()) connect();
  }
  $('#tkRelaySave').addEventListener('click', saveRelay);
  // the same address from the Layers menu, right under Planes Relay Address (MJ, Dec 19: easier to find than the panel)
  const relayRow = document.createElement('button');
  relayRow.type = 'button'; relayRow.id = 'talkRelayBtn'; relayRow.className = 'shset';
  // sorted A to Z by its own label like every other row (MJ: everything is alphabetized)
  relayRow.innerHTML = '<span class="aa" aria-hidden="true">\u2699</span><span class="crl">Walkie-Talkie Relay Address</span><small class="mh">Where the Walkie-Talkie connects. Typed on this phone only.</small>';
  relayRow.addEventListener('click', async e => {
    e.stopPropagation(); if (!app.openDialog) return;
    const cur = ls.get(K.relay) || '';
    const r = await app.openDialog(`<h2>Walkie-Talkie Relay Address</h2>
      <p>Paste the address of your Walkie-Talkie relay on Cloudflare, for example https://walkie.yourname.workers.dev</p>
      <label for="tkRelay2">Relay Address</label><input id="tkRelay2" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://\u2026workers.dev" value="${esc(cur)}">
      <p class="n">Saved on this phone only. Everyone you want to talk to puts the same address in their map.</p>
      <div class="row">${cur ? '<button value="clear" class="bad">Remove</button>' : ''}<button value="cancel">Cancel</button><button value="ok" class="go">Save</button></div>`,
      () => { const i = document.getElementById('tkRelay2'); i && i.focus(); });
    if (r === 'clear') { $('#tkRelay').value = ''; saveRelay(); return; }
    if (r !== 'ok') return;
    const raw = ((document.getElementById('tkRelay2') || {}).value || '').trim();
    if (!raw) { $('#tkRelay').value = ''; saveRelay(); return; }
    $('#tkRelay').value = raw; saveRelay();
  });
  { const lm = document.querySelector('.layers .lmenu'); if (lm) { const p = lm.querySelector('#planesSetBtn'); p ? p.after(relayRow) : lm.appendChild(relayRow); } }
  $('#tkRelay').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveRelay(); } });
  $('.tk-list').addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const p = here.find(x => x.tag === b.dataset.t); if (!p) return;
    if (b.dataset.a === 'mute') { if (muted.has(p.tag)) muted.delete(p.tag); else muted.add(p.tag); saveMuted(); render(); }
    if (b.dataset.a === 'pcall') privateCall(p);
  });

  // who's calling: a small notice that fades after a few seconds; tap it for Here Now
  const notice = $('#tkNotice'); let noticeT = null, noticeT2 = null;
  function showNotice(f) {
    if (!on || !isTrk()) return;
    clearTimeout(noticeT); clearTimeout(noticeT2);
    notice.textContent = `Incoming \u00b7 ${who(f.call, f.tag)}`;
    notice.setAttribute('aria-label', `Incoming call from ${who(f.call, f.tag)}. Open Here Now`);
    notice.hidden = false; notice.classList.remove('fade'); void notice.offsetWidth; notice.classList.add('in');
    alerts.notices++; render();
    noticeT = setTimeout(() => { notice.classList.add('fade'); noticeT2 = setTimeout(hideNotice, 600); }, cfg.noticeMs);
  }
  function hideNotice() { clearTimeout(noticeT); clearTimeout(noticeT2); notice.hidden = true; notice.classList.remove('in', 'fade'); render(); }
  function openHere() { hideNotice(); if (!on || !isTrk()) return; setPanel(true); setSec('here'); }
  notice.addEventListener('click', openHere);
  if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.mt316 === 'talk-here') openHere(); });

  // hold to talk: press and hold, let go to stop (or tap once with Bluetooth Button Talks)
  let held = null;
  ptt.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); try { ptt.setPointerCapture(e.pointerId); } catch { } held = e.pointerId; startTalk(false); });
  const letGo = e => { if (held == null || (e && e.pointerId !== held)) return; held = null; if (!tx.latched) stopTalk(); };
  ptt.addEventListener('pointerup', letGo); ptt.addEventListener('pointercancel', letGo); ptt.addEventListener('lostpointercapture', letGo);
  ptt.addEventListener('contextmenu', e => e.preventDefault());
  ptt.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); startTalk(false); } });
  ptt.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); stopTalk(); } });

  const setT = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function render() {
    airSync();
    const show = on && isTrk();
    btn.hidden = !isTrk();
    btn.setAttribute('aria-pressed', String(on));
    ui.hidden = !show;
    if (!show) return;
    const n = here.length;
    const st = conn === 'open' ? `${chanName(chan)} \u00b7 ${n} Here` : conn === 'norelay' ? 'Needs Relay' : conn === 'reconnecting' ? 'Reconnecting\u2026' : conn === 'connecting' ? 'Connecting\u2026' : conn === 'full' ? `${chanName(chan)} Is Full` : 'Off';
    { const cls = (conn === 'open' || conn === 'full') ? chanCls(chan) : '', ct = $('.tk-ct'), key = st + '|' + cls;
      if (ct._k !== key) { ct._k = key; ct.innerHTML = `Walkie-Talkie \u00b7 ${cls ? `<span class="${cls}">${esc(st)}</span>` : esc(st)}`; } }
    chip.setAttribute('aria-label', `Walkie-Talkie, ${st}, ${panel.hidden ? 'closed' : 'open'}`);
    const note = $('.tk-note');
    const noteT = conn === 'norelay' ? 'The Walkie-Talkie needs your relay address. Put it in Settings > Relay Address. The steps to set up your own free relay on Cloudflare are in relay/README.md in the MapTHis316 repo.'
      : conn === 'reconnecting' ? 'Reconnecting\u2026 Check the phone\u2019s signal and the relay address.' : conn === 'full' ? 'This channel is full. Pick another one under Channel.' : '';
    note.hidden = !noteT; setT(note, noteT);
    // sections: one open at a time
    ui.querySelectorAll('.tk-sec').forEach(s => {
      const isOpen = s.dataset.s === openSec, b = s.querySelector('.tk-b'), h = s.querySelector('.tk-h');
      if (b.hidden === isOpen) b.hidden = !isOpen;
      h.setAttribute('aria-expanded', String(isOpen)); s.classList.toggle('open', isOpen);
    });
    setT(ui.querySelector('.tk-sec[data-s="call"] .tk-n'), call || '');
    setT(ui.querySelector('.tk-sec[data-s="chan"] .tk-n'), chanName(chan));
    setT(ui.querySelector('.tk-sec[data-s="here"] .tk-n'), conn === 'open' ? String(n) : '');
    setT($('.tk-me'), call ? who(call, tag) : 'No call sign yet');
    const pe = chan.kind === 'echo', d = chan.kind === 'direct' || pe;
    $('.tk-direct').hidden = !d; $('.tk-pick').hidden = d;
    if (pe) setT($('.tk-dw'), parrotPlaying ? 'Parrot Test: Playing It Back' : 'Parrot Test: Hold to Talk, Let Go to Hear It');
    else if (d) setT($('.tk-dw'), `Private Call With ${who(chan.peer.call, chan.peer.tag)}`);
    setT($('#tkEndCall'), pe ? 'End Parrot Test' : 'End Call');
    $('.tk-ch9').hidden = !(chan.kind === 'pub' && chan.n === 9);
    setT($('#tkWxPlay'), wx.busy ? 'Getting the Weather\u2026' : wx.playing ? 'Stop Weather Radio' : 'Play Weather Radio');
    const sel = $('#tkChSel'), sv = chan.kind === 'pub' ? String(chan.n) : 'p';
    { const want = chanCls(chan); sel.classList.toggle('tk-c19', want === 'tk-c19'); sel.classList.toggle('tk-c9', want === 'tk-c9');
      const hn = ui.querySelector('.tk-sec[data-s="chan"] .tk-n'); hn.classList.toggle('tk-c19', want === 'tk-c19'); hn.classList.toggle('tk-c9', want === 'tk-c9'); }
    if (document.activeElement !== sel && sel.value !== sv && !(sel.value === 'p' && chan.kind !== 'priv' && !$('.tk-priv').hidden)) sel.value = sv;
    if (chan.kind === 'priv') $('.tk-priv').hidden = false;
    // who's here, A to Z
    const list = [...here].sort((a, b) => a.call.localeCompare(b.call) || a.tag.localeCompare(b.tag));
    const html = !list.length ? `<li class="tk-empty">${conn === 'open' ? 'Nobody here yet' : 'Not connected'}</li>` : list.map(p => {
      const me = p.tag === tag, mu = muted.has(p.tag), talking = floor && floor.tag === p.tag;
      return `<li class="${mu ? 'muted' : ''}${talking ? ' talking' : ''}" data-t="${esc(p.tag)}"><span class="tk-who">${esc(who(p.call, p.tag))}${me ? ' <small>(You)</small>' : ''}${talking ? ' <small class="tk-on">Talking</small>' : ''}</span>${me ? '' : `<button type="button" data-a="mute" data-t="${esc(p.tag)}">${mu ? 'Unmute' : 'Mute'}</button><button type="button" data-a="pcall" data-t="${esc(p.tag)}"${d || (pendingInvite && pendingInvite.tag === p.tag) ? ' disabled' : ''}>${pendingInvite && pendingInvite.tag === p.tag ? 'Calling\u2026' : 'Private Call'}</button>`}</li>`;
    }).join('');
    const ul = $('.tk-list'); if (ul._h !== html) { ul.innerHTML = html; ul._h = html; }
    // settings
    $('#tkBt').setAttribute('aria-pressed', String(btWanted()));
    $('#tkMuteIn').setAttribute('aria-pressed', String(ls.get(K.muteIn) === '1'));
    { const np = natPtt(); ui.querySelectorAll('.tk-natptt').forEach(el => { el.hidden = !np; }); ui.querySelectorAll('.tk-webptt').forEach(el => { el.hidden = np; });
      if (np) { const bm = $('#tkBtMode'); if (document.activeElement !== bm) bm.value = btMode();
        setT($('#tkSetPtt'), pb.learning ? 'Press Your Button Now\u2026' : 'Set PTT Button');
        $('#tkClearPtt').hidden = !pb.name;
        setT($('#tkPttHelp'), pb.name ? `Your PTT button: ${pb.name}. It works whenever the Walkie-Talkie is on. Headset and volume buttons work with the screen off too.` : 'Using your headset\u2019s play/pause button. Tap Set PTT Button, then press any button on a headset, remote or PTT accessory to use that one instead.'); } }
    $('#tkAgc').setAttribute('aria-pressed', String(agcOn())); $('#tkNs').setAttribute('aria-pressed', String(nsOn()));
    { const g = $('#tkGain'), db = gainDb(); if (document.activeElement !== g) g.value = String(db); g.disabled = agcOn();
      setT($('.tk-gv'), agcOn() ? 'Auto' : (db > 0 ? '+' : '') + db + ' dB');
      setT($('#tkGainHelp'), agcOn() ? 'Turn off Auto Mic Level to set this yourself.' : 'The bar moves while you talk. Keep it out of the red, then check with Test Audio.'); }
    const vs = $('#tkVol'); if (document.activeElement !== vs) vs.value = String(vol());
    $('#tkAlertOn').setAttribute('aria-pressed', String(alertOn()));
    const av = $('#tkAlertVol'); if (document.activeElement !== av) av.value = String(alertVol());
    $('#tkNotify').setAttribute('aria-pressed', String(notifyOn()));
    const hasNat = !!nat();
    $('.tk-air').hidden = !hasNat; $('#tkAir').setAttribute('aria-pressed', String(airWanted()));
    setT($('#tkNotifyHelp'), 'A notification when someone starts talking while the map is open but not on screen (another tab or app). Out of sight, the map hangs up after 2 minutes' + (hasNat ? ', unless Stay On Air is on.' : '.'));
    // who's talking
    const other = floor && floor.tag !== tag;
    banner.hidden = !other || !notice.hidden;
    if (other) setT(banner, `${who(floor.call, floor.tag)} Talking${muted.has(floor.tag) ? ' (Muted)' : ''}`);
    banner.classList.toggle('muted', !!(other && muted.has(floor.tag)));
    // the talk button
    const secs = tx.want ? Math.min(cfg.maxMs / 1000, Math.floor((Date.now() - tx.t0) / 1000)) : 0;
    const pt = flash || (tx.want ? (tx.granted ? `Talking 0:${String(secs).padStart(2, '0')}` : 'Wait\u2026') : other ? floor.call : conn === 'open' ? (btWanted() ? 'Tap To Talk' : 'Hold To Talk') : conn === 'norelay' ? 'Needs Relay' : conn === 'full' ? 'Full' : 'Connecting\u2026');
    setT($('.tk-pt'), pt);
    ptt.setAttribute('aria-label', other ? `${who(floor.call, floor.tag)} is talking` : pt);
    ptt.classList.toggle('live', tx.want && tx.granted);
    ptt.classList.toggle('busy', !!other || flash === 'Busy');
    ptt.classList.toggle('off', conn !== 'open');
  }

  // ---------- on and off ----------
  let on = ls.get(K.on) === '1';
  function setOn(v, say) {
    on = v; ls.set(K.on, v ? '1' : '0');
    if (v) {
      audio();
      if (isTrk()) { connect(); hook('on'); }
      if (!relay()) { setPanel(true); setSec('set'); }
      if (say) toast(relay() ? `Walkie-Talkie on as ${who(call, tag)}` : 'Walkie-Talkie on. It needs your relay address first.', 3000);
    } else {
      disconnect(); setPanel(false);
      if (say) toast('Walkie-Talkie off', 2000);
    }
    btSync(); render();
  }
  // leaving the trucking map, or the page out of sight for 2 minutes, hangs up; coming back connects again
  let hiddenLong = false, hideT = null;
  // (with Stay On Air in the app, it keeps listening)
  function hiddenTimer() { clearTimeout(hideT); hideT = setTimeout(() => { if (airUp) return; hiddenLong = true; if (ws || retryT) disconnect(); }, cfg.hiddenMs); }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { endTx(true); hiddenTimer(); }
    else { clearTimeout(hideT); if (hiddenLong) { hiddenLong = false; if (on && isTrk() && call) connect(); } }
  });
  let lastTrk = null;
  const trkCheck = () => {
    const t = isTrk();
    if (t !== lastTrk) {
      lastTrk = t;
      if (!t) { if (ws || retryT || conn !== 'off') { disconnect(); } }
      else if (on && call) { connect(); hook('on'); }
      btSync(); render();
    }
  };
  // a map switch announces itself (mapthis316:map); the slow check is a safety net (was every 0.8 s)
  document.addEventListener('mapthis316:map', () => setTimeout(trkCheck, 0));
  document.addEventListener('mapthis316:mode', () => setTimeout(trkCheck, 0));
  setInterval(() => { if (!document.hidden) trkCheck(); }, 10000);
  setTimeout(trkCheck, 800);

  const css = document.createElement('style');
  css.textContent = `
  #tkUi[hidden], #tkUi [hidden] { display:none !important; }
  #tkBox { position:absolute; z-index:998; left:12px; bottom:calc(152px + env(safe-area-inset-bottom)); width:max-content; max-width:calc(100% - 24px);
    max-height:calc(100% - 292px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); display:flex; flex-direction:column; align-items:flex-start; gap:6px; }
  #tkBox.open { z-index:1002; width:min(366px, calc(100% - 24px)); }
  #tkChip { flex:none; display:flex; align-items:center; gap:6px; border:0; border-radius:16px; padding:6px 10px 6px 12px; background:var(--bg); color:var(--ink);
    box-shadow:var(--shadow); font:600 13px/1.2 system-ui, sans-serif; max-width:100%; }
  #tkChip { max-width:100%; min-width:0; }
  #tkChip .tk-ct { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #tkChip .tk-c, .tk-h .tk-c { flex:none; transition:transform .15s; }
  #tkBox.open #tkChip .tk-c { transform:rotate(180deg); }
  #tkPanel { flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain; width:100%; background:var(--bg); color:var(--ink); border-radius:14px; box-shadow:var(--shadow); padding:4px 0; font-size:14px; }
  .tk-note { margin:6px 12px; padding:8px 10px; border-radius:10px; background:#fff3e0; color:#5d4037; font-size:13px; }
  body.dark .tk-note { background:#3e2723; color:#ffccbc; }
  .tk-sec + .tk-sec { border-top:1px solid var(--line); }
  .tk-h { display:flex; align-items:center; gap:8px; width:100%; min-height:42px; padding:0 12px; border:0; background:none; text-align:left; font-weight:700; }
  .tk-h .tk-t { flex:1; } .tk-h .tk-n { color:var(--muted); font-weight:600; font-size:12px; max-width:45%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .tk-sec.open .tk-h .tk-c { transform:rotate(180deg); }
  .tk-b { padding:2px 12px 10px; }
  .tk-b label { display:block; font-size:12px; color:var(--muted); margin:6px 0 3px; }
  .tk-b select, .tk-b input[type=text], .tk-b input[type=url] { width:100%; padding:8px; border:1px solid var(--line); border-radius:8px; background:var(--bg); color:var(--ink); font-size:14px; }
  .tk-b input[type=range] { width:100%; }
  .tk-rowi { display:flex; gap:6px; } .tk-rowi input { flex:1; }
  .tk-act { border:1px solid var(--line); border-radius:8px; background:var(--bg); padding:7px 12px; font-weight:600; font-size:13px; white-space:nowrap; }
  .tk-bad { color:#c62828; } .tk-go { background:var(--blue) !important; color:#fff !important; border-color:var(--blue) !important; }
  .tk-me { margin:4px 0 8px; font-weight:700; font-size:16px; letter-spacing:.3px; }
  .tk-dw { margin:4px 0 8px; font-weight:700; }
  .tk-c19 { color:#188038 !important; font-weight:700; } .tk-c9 { color:#d93025 !important; font-weight:700; }
  body.dark .tk-c19 { color:#81c995 !important; } body.dark .tk-c9 { color:#f28b82 !important; }
  #tkChSel option { color:var(--text, inherit); font-weight:400; } #tkChSel option.tk-c19 { color:#188038; font-weight:700; } #tkChSel option.tk-c9 { color:#d93025; font-weight:700; }
  .tk-wxt { margin:6px 0 0; font-size:13px; line-height:1.35; max-height:30vh; overflow:auto; }
  .tk-wxt:empty { display:none; }
  .tk-gv { font-weight:700; margin-left:6px; color:var(--accent, #1a73e8); }
  .tk-meter { height:8px; border-radius:4px; background:var(--line, #dadce0); overflow:hidden; margin:6px 0 2px; }
  .tk-meter i { display:block; height:100%; width:0; background:#1e8e3e; transition:width .1s linear; }
  .tk-meter i.hot { background:#d93025; }
  #tkGain:disabled { opacity:.45; }
  .tk-help { margin:4px 0 0; font-size:11.5px; color:var(--muted); }
  .tk-set + .tk-set { margin-top:10px; }
  .tk-sw { display:flex; align-items:center; justify-content:space-between; width:100%; min-height:38px; border:0; background:none; padding:0; text-align:left; font-weight:600; font-size:14px; }
  .tk-sw i { flex:none; width:38px; height:22px; border-radius:11px; background:#bdc1c6; position:relative; transition:background .15s; }
  .tk-sw i::after { content:''; position:absolute; left:2px; top:2px; width:18px; height:18px; border-radius:50%; background:#fff; transition:left .15s; }
  .tk-sw[aria-pressed="true"] i { background:var(--blue); } .tk-sw[aria-pressed="true"] i::after { left:18px; }
  .tk-list { list-style:none; margin:0; padding:0; }
  .tk-list li { display:flex; align-items:center; gap:6px; padding:6px 0; border-bottom:1px solid var(--line); }
  .tk-list li:last-child { border-bottom:0; }
  .tk-list .tk-who { flex:1; font-weight:600; overflow:hidden; text-overflow:ellipsis; }
  .tk-list li.muted .tk-who { opacity:.45; }
  .tk-list li.talking .tk-who { color:#e65100; }
  .tk-list small { font-weight:500; color:var(--muted); } .tk-list .tk-on { color:#e65100; }
  .tk-list button { border:1px solid var(--line); border-radius:8px; background:var(--bg); padding:5px 8px; font-size:12px; font-weight:600; white-space:nowrap; }
  .tk-list button[disabled] { opacity:.5; }
  .tk-empty { color:var(--muted); }
  #tkBanner, #tkInvite { position:absolute; z-index:1002; left:50%; transform:translateX(-50%); top:calc(112px + env(safe-area-inset-top)); max-width:calc(100% - 150px);
    border-radius:14px; box-shadow:var(--shadow); font:700 13px/1.25 system-ui, sans-serif; }
  #tkBanner { background:#e65100; color:#fff; padding:6px 12px; pointer-events:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #tkBanner.muted { background:#5f6368; }
  #tkNotice { position:absolute; z-index:1003; left:50%; transform:translateX(-50%); top:calc(112px + env(safe-area-inset-top)); max-width:calc(100% - 150px);
    border:2px solid #fff; border-radius:14px; box-shadow:0 3px 14px rgba(0,0,0,.4); background:#c62828; color:#fff; padding:7px 14px;
    font:800 14px/1.25 system-ui, sans-serif; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; opacity:1; transition:opacity .6s; }
  #tkNotice.in { animation:tkPulse .5s ease-out 2; }
  #tkNotice.fade { opacity:0; }
  @keyframes tkPulse { 0% { box-shadow:0 0 0 0 rgba(198,40,40,.7); } 100% { box-shadow:0 0 0 14px rgba(198,40,40,0); } }
  body.dark #tkNotice { border-color:#202124; }
  #tkInvite { background:var(--bg); color:var(--ink); padding:8px 10px; width:calc(100% - 150px); }
  #tkInvite .tk-iv-b { display:flex; gap:6px; margin-top:6px; } #tkInvite .tk-iv-b button { flex:1; border:1px solid var(--line); border-radius:8px; background:var(--bg); padding:6px; font-weight:700; }
  #tkPtt { position:absolute; z-index:998; left:12px; bottom:calc(56px + env(safe-area-inset-bottom)); width:88px; height:88px; border-radius:50%; border:3px solid #fff;
    background:#e65100; color:#fff; box-shadow:0 3px 12px rgba(0,0,0,.35); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; padding:4px;
    font:800 11.5px/1.1 system-ui, sans-serif; text-align:center; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }
  #tkPtt .tk-pi svg { width:28px; height:28px; } #tkPtt .tk-pi rect:first-of-type { fill:#fff; } #tkPtt .tk-pi rect + rect, #tkPtt .tk-pi circle { fill:#e65100; }
  #tkPtt .tk-pt { max-width:76px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #tkPtt.live { background:#c62828; transform:scale(1.06); box-shadow:0 0 0 6px rgba(198,40,40,.3), 0 3px 12px rgba(0,0,0,.35); }
  #tkPtt.busy { background:#5f6368; }
  #tkPtt.off { background:#616161; }
  body.dark #tkPtt { border-color:#202124; }`;
  document.head.appendChild(css);

  api = window.mapthis316.talk = {
    get on() { return on; }, setOn, connect, disconnect, askCall, startTalk, stopTalk, moveTo, privateCall, endCall, answerInvite, normRelay, cleanCall,
    mulawEnc, mulawDec: u => DEC[u & 0xff], setPanel, setSec, btToggle, listMics, cfg, stats, alerts, squawk, openHere,
    get state() { return { conn, call, tag, room: roomOf(chan), chan: { ...chan }, here: here.map(p => ({ ...p })), floor: floor && { ...floor }, talking: tx.want, granted: tx.granted, muted: [...muted], open: openSec, panel: !panel.hidden, relay: relay() }; },
    onBluetooth: null,
    native: null     // the Android app may set this; otherwise the app's Walkie plugin is used when it's there
  };
  // MJ (Dec 20): on the trucking map the open tools bar (and its trucking column) covered the talk button and the
  // folded chip. While the tools are out, both slide right of the columns, and go back when the tools are put away.
  // Only runs when the body's classes change or the screen turns (battery).
  // MJ (Dec 23): the speed box and the round arrow button covered Hold To Talk and the Walkie-Talkie bar, also with both
  // tool menus open. So the talk button and the folded bar also keep clear of the buttons on the right (zoom, the round
  // arrow, the speed box) and the coordinates box: the bar gets narrower first, and moves up only when it can't fit.
  const vis = e => e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none';
  const hits = (a, c) => c.left < a.right + 6 && c.right > a.left - 6 && c.top < a.bottom + 6 && c.bottom > a.top - 6;
  function clearOfTools() {
    const cols = [], obs = [];
    for (const sel of ['.dock', '#trkTools']) {
      const e = document.querySelector(sel); if (!vis(e)) continue;
      const r = e.getBoundingClientRect(); if (r.width && r.height) cols.push(r);
    }
    for (const sel of ['#spWrap', '#zpIn', '#zpOut', '#zpRe', '#liveLL', '#csPeek', '#mtBar .mt-row', '#csTools', '#locate', '#mtTools', '#gpsPanel']) {   // #gpsPanel: the GPS Readout Panel (MJ, Dec 24)
      const e = document.querySelector(sel); if (!vis(e)) continue;
      const r = e.getBoundingClientRect(); if (r.width && r.height) obs.push(r);
    }
    let floorTop = innerHeight;   // the bar never sits lower than the talk button's top
    for (const el of [ptt, box]) {
      const open = el === box && box.classList.contains('open');
      if (open) {
        // the open panel sits above the talk button and anything else along the bottom it would cover (Friday build:
        // the talk button moved up above the new bottom buttons, and the speed box sits higher)
        for (const k of ['left', 'maxWidth', 'bottom', 'maxHeight']) if (el.style[k]) el.style[k] = '';
        const r0 = el.getBoundingClientRect(), pr = vis(ptt) ? ptt.getBoundingClientRect() : null;
        const under = obs.concat(pr ? [pr] : []).filter(c => c.left < r0.right && c.right > r0.left && c.bottom > r0.bottom - 4);
        if (under.length) {
          const b = Math.round(innerHeight - Math.min(...under.map(c => c.top)) + 8);
          if (b > innerHeight - r0.bottom) { el.style.bottom = b + 'px'; el.style.maxHeight = `calc(100% - ${b + 140}px - env(safe-area-inset-top))`; }
        }
        continue;
      }
      if (el.hidden || !vis(el)) continue;
      el.style.bottom = ''; if (el === box) el.style.maxWidth = '';
      let bottomPx = innerHeight - el.getBoundingClientRect().bottom;
      if (el === box && floorTop < innerHeight) bottomPx = Math.max(bottomPx, innerHeight - floorTop + 8);
      let left = 0, maxW = 0;
      for (let pass = 0; pass < 4; pass++) {
        el.style.bottom = Math.round(bottomPx) + 'px';
        // sideways: right of a tool column that reaches down beside it
        const r0 = el.getBoundingClientRect(), w = r0.width || 88;
        const hit = cols.filter(c => c.bottom > r0.top && c.top < r0.bottom && c.left < 12 + w);
        const edge = hit.length ? Math.max(...hit.map(c => c.right)) : 0;
        left = edge > 40 ? Math.round(edge + 8) : 0;
        el.style.left = left ? left + 'px' : '';
        if (el === box) el.style.maxWidth = left ? `calc(100% - ${left + 12}px)` : '';
        const r = el.getBoundingClientRect();
        const block = obs.filter(c => hits(r, c));
        if (!block.length) break;
        if (el === box) {   // narrower first: stop short of the buttons on its right
          const right = block.filter(c => c.left > r.left + 60);
          const room = right.length ? Math.min(...right.map(c => c.left)) - r.left - 8 : 0;
          if (right.length === block.length && room >= 150) { maxW = room; el.style.maxWidth = room + 'px'; if (!obs.some(c => hits(el.getBoundingClientRect(), c))) break; }
        }
        bottomPx = innerHeight - Math.min(...block.map(c => c.top)) + 8;   // then up, above what's in the way
      }
      if (el === ptt) floorTop = ptt.getBoundingClientRect().top;
      if (bottomPx === innerHeight - el.getBoundingClientRect().bottom && !left && !maxW && !el.style.bottom) continue;
    }
  }
  const soonClear = () => requestAnimationFrame(clearOfTools);
  new MutationObserver(soonClear).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(soonClear).observe(box, { attributes: true, attributeFilter: ['class'] });   // panel opened or folded
  addEventListener('resize', soonClear);
  document.addEventListener('mapthis316:map', soonClear);
  document.addEventListener('mapthis316:gpspanel', soonClear);   // the GPS Readout Panel showed or hid
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(soonClear); ['.dock', '#trkTools', '#spWrap', '#liveLL', '#zpRe', '#mtTools', '#locate'].forEach(sel => { const e = document.querySelector(sel); if (e) ro.observe(e); }); }
  { const tt = document.getElementById('trkTools'); if (tt) new MutationObserver(soonClear).observe(tt, { attributes: true, attributeFilter: ['hidden'] }); }
  natListen();
  render();
  btSync();
})();
