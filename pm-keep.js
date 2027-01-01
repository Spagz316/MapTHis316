// MapLibre test, stage 5 part B (Jan 1, 2027): keep MJ's full-detail New England map files on this phone, so the
// Protomaps (Test) street map works with no signal. MJ picks the states in Offline Maps; nothing downloads on its own.
// - Each state's file comes from the Map File Address (MJ's Cloudflare storage) in 4 MB pieces, two at a time, kept in
//   this copy's own storage (Cache Storage, mlt-mapthis316-pmkeep). A piece that's already kept is never fetched again,
//   so a download that stopped (Pause, a closed page, a locked screen, lost signal) picks up where it left off.
// - If the file on the storage changes partway (its ETag or size differs), the kept pieces are dropped and it starts over.
// - Before a download the size and the space the browser says is left are checked; the screen is kept awake while saving.
// - A saved state is read straight from the phone (only the bytes a map tile needs), online too, to save data and battery.
// - Delete (red) per state; Delete All Saved Map Files (red) asks with a second tap first.
(() => {
  'use strict';
  const LS = window.mltLS || window.localStorage, KEY = 'myMapPmKeep', CACHE = 'mapthis316-pmkeep', CH = 4 * 1024 * 1024, LANES = 2;
  const STATES = [['connecticut', 'Connecticut'], ['maine', 'Maine'], ['massachusetts', 'Massachusetts'], ['new-hampshire', 'New Hampshire'], ['rhode-island', 'Rhode Island'], ['vermont', 'Vermont']];
  const NAME = Object.fromEntries(STATES);
  const SIZE_HINT = { connecticut: 178.5e6, maine: 184.5e6, massachusetts: 287.8e6, 'new-hampshire': 103.8e6, 'rhode-island': 60.9e6, vermont: 79.6e6 };   // Dec 31 build, until the storage answers
  const esc = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  const mb = n => (n / 1e6 >= 100 ? Math.round(n / 1e6) : (n / 1e6).toFixed(1)) + ' MB';
  const hasCache = typeof caches !== 'undefined';
  // the record of what's saved lives next to the pieces in Cache Storage (Jan 1 fix: on MJ's iPhone the browser's small
  // settings store, about 5 MB shared with the live app, was full, so a record kept only there was lost on reload);
  // the settings store keeps a copy when it has room
  let meta = {}; try { meta = JSON.parse(LS.getItem(KEY) || '{}') || {}; } catch { meta = {}; }
  const MANIFEST = () => new URL('./pmkeep/manifest.json', location.href).href;
  const saveMeta = () => { try { LS.setItem(KEY, JSON.stringify(meta)); } catch { }
    if (typeof caches !== 'undefined') caches.open(CACHE).then(c => c.put(MANIFEST(), new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }))).catch(() => { }); };
  // read the record from Cache Storage; a state whose pieces are all there but has no record (the settings store was full
  // when it finished) gets its record back from the pieces themselves: every piece but the last is exactly 4 MB
  const ready = (typeof caches === 'undefined' ? Promise.resolve() : (async () => {
    const c = await caches.open(CACHE);
    const r = await c.match(MANIFEST()); let m = null; try { m = r ? await r.json() : null; } catch { m = null; }
    let fix = false;
    if (m && typeof m === 'object') { const ls = meta; meta = m; for (const [st] of STATES) if (ls[st] && ls[st].done && !(m[st] && m[st].done)) { meta[st] = ls[st]; fix = true; } }
    else fix = Object.keys(meta).length > 0;
    const keys = await c.keys(), base = new URL('./pmkeep/', location.href).href;
    for (const [st] of STATES) {
      if (meta[st] && meta[st].done) continue;
      const idx = new Set(); for (const k of keys) if (k.url.startsWith(base + st + '/')) { const i = +k.url.slice(base.length + st.length + 1); if (Number.isInteger(i)) idx.add(i); }
      const n = idx.size; if (!n) continue; let whole = true; for (let i = 0; i < n; i++) if (!idx.has(i)) { whole = false; break; }
      if (!whole) continue;
      const last = await c.match(pieceUrl(st, n - 1)); const sz = last ? (await last.blob()).size : 0;
      if (sz > 0 && sz < CH) { meta[st] = Object.assign({}, meta[st], { size: (n - 1) * CH + sz, done: true, saved: (meta[st] && meta[st].saved) || Date.now() }); fix = true; }
    }
    if (fix) saveMeta();
  })().catch(() => { }));
  const jobs = {};   // state -> { stop: bool, done: bytes, total, err }
  const listeners = new Set(); const changed = st => listeners.forEach(f => { try { f(st); } catch { } });
  const notes = new Set(); const note = m => notes.forEach(f => { try { f(m); } catch { } });   // messages for the open Offline Maps box (a toast sits under it)
  const pieceUrl = (st, i) => new URL(`./pmkeep/${st}/${i}`, location.href).href;
  const pieces = m => Math.ceil(m.size / CH);
  const isSaved = st => !!(meta[st] && meta[st].done);

  // ---------- reading a saved file: only the bytes asked for, from the kept pieces ----------
  const blobs = new Map();   // "st/i" -> Blob (the browser keeps these on disk; slicing reads just that part)
  async function piece(st, i) {
    const k = st + '/' + i; let b = blobs.get(k); if (b) return b;
    const c = await caches.open(CACHE), r = await c.match(pieceUrl(st, i)); if (!r) throw new Error('map piece missing: ' + NAME[st] + ' ' + i);
    b = await r.blob(); blobs.set(k, b); if (blobs.size > 400) blobs.delete(blobs.keys().next().value); return b;
  }
  function source(st) {
    if (!isSaved(st)) return null;
    const m = meta[st];
    return {
      getKey: () => 'pmkeep:' + st + ':' + (m.etag || m.size),
      async getBytes(off, len) {
        const end = Math.min(off + len, m.size), out = new Uint8Array(Math.max(0, end - off));
        for (let p = off; p < end;) { const i = Math.floor(p / CH), a = p - i * CH, b = Math.min(CH, end - i * CH);
          const buf = new Uint8Array(await (await piece(st, i)).slice(a, b).arrayBuffer()); out.set(buf, p - off); p += buf.length; if (!buf.length) break; }
        return { data: out.buffer, etag: m.etag || undefined };
      }
    };
  }

  // ---------- the address for a state: the first name that answers (.pmtiles, or .bin as an iPhone saves it) ----------
  async function resolve(st) {
    const app = window.mapthis316 || {}, cands = typeof app.pmCands === 'function' ? app.pmCands(st) : [];
    for (const u of cands) { try { const r = await fetch(u, { method: 'HEAD', cache: 'no-store' }); if (r.ok) return { url: u, size: +r.headers.get('content-length') || 0, etag: r.headers.get('etag') || '' }; } catch { } }
    return null;
  }
  async function haveCount(st) {
    const m = meta[st]; if (!m || !m.size || !hasCache) return 0;
    const c = await caches.open(CACHE), keys = await c.keys(), pre = new URL(`./pmkeep/${st}/`, location.href).href;
    return keys.filter(k => k.url.startsWith(pre)).length;   // the manifest sits beside the state folders, not in them
  }

  // ---------- saving ----------
  async function save(st) {
    const toast = (window.mapthis316 || {}).toast || (() => { });
    if (!hasCache) { toast('This browser can\u2019t keep map files.', 3500); return; }
    if (jobs[st] && !jobs[st].stop) return;
    const job = jobs[st] = { stop: false, done: 0, total: 0, err: '' }; changed(st);
    let wake = null;
    try {
      const at = await resolve(st);
      if (!at) { job.err = 'The map file didn\u2019t answer. Check the Map File Address and your signal.'; toast(NAME[st] + ': ' + job.err, 4500); note(NAME[st] + ': ' + job.err); return; }
      const c = await caches.open(CACHE);
      if (meta[st] && (meta[st].size !== at.size || (at.etag && meta[st].etag && meta[st].etag !== at.etag))) { await drop(st, true); }   // the file changed: start over
      meta[st] = { ...(meta[st] || {}), url: at.url, size: at.size, etag: at.etag, done: false, started: meta[st] && meta[st].started || Date.now() }; saveMeta();
      const n = pieces(meta[st]); job.total = at.size;
      const have = new Set((await c.keys()).map(k => k.url));
      const todo = []; for (let i = 0; i < n; i++) { if (have.has(pieceUrl(st, i))) job.done += Math.min(CH, at.size - i * CH); else todo.push(i); }
      // enough room? (the browser's own estimate; a little spare on top)
      const need = at.size - job.done;
      try { const e = await navigator.storage.estimate(); if (e && e.quota && e.quota - e.usage < need * 1.05) { job.err = `Not enough space: it needs about ${mb(need)} and about ${mb(Math.max(0, e.quota - e.usage))} is free.`; toast(job.err, 5000); note(job.err); return; } } catch { }
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { }   // asks the browser not to clear it when space runs low
      try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch { }   // the phone would pause the download when the screen locks
      changed(st);
      let next = 0;
      const lane = async () => {
        while (!job.stop && next < todo.length) {
          const i = todo[next++], a = i * CH, b = Math.min(at.size, a + CH) - 1;
          let buf = null;
          for (let t = 0; t < 3 && !job.stop; t++) {
            try {
              const r = await fetch(at.url, { headers: { Range: `bytes=${a}-${b}` }, cache: 'no-store' });
              const et = r.headers.get('etag') || '';
              if (at.etag && et && et !== at.etag) { job.changedFile = true; job.stop = true; break; }
              if (r.status !== 206) throw new Error('HTTP ' + r.status);
              const got = await r.arrayBuffer(); if (got.byteLength !== b - a + 1) throw new Error('short piece');
              buf = got; break;
            } catch (e) { if (t === 2) throw e; await new Promise(res => setTimeout(res, 1500 * (t + 1))); }
          }
          if (!buf) break;
          await c.put(pieceUrl(st, i), new Response(buf, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(buf.byteLength) } }));
          job.done += buf.byteLength; changed(st);
        }
      };
      await Promise.all(Array.from({ length: LANES }, lane));
      if (job.changedFile) { await drop(st, true); job.err = 'The map file on your storage changed. Tap Save to start again.'; toast(NAME[st] + ': ' + job.err, 5000); return; }
      if (job.stop) return;   // paused: the kept pieces stay
      if ((await haveCount(st)) >= n) {
        meta[st].done = true; meta[st].saved = Date.now(); saveMeta();
        toast(`${NAME[st]} map saved on this phone (${mb(at.size)}).`, 3500); note(`${NAME[st]} map saved on this phone.`);
        refreshMap();
      }
    } catch (e) {
      job.err = (navigator.onLine === false ? 'No signal. ' : 'The download stopped. ') + 'Tap Resume to pick up where it left off.';
      if (e && e.name === 'QuotaExceededError') job.err = 'The phone ran out of space for this map. Delete something and tap Resume.';
      note(NAME[st] + ': ' + job.err);
    } finally {
      try { if (wake) wake.release(); } catch { }
      if (jobs[st] === job) { job.stop = true; job.finished = true; }
      changed(st);
    }
  }
  function pause(st) { if (jobs[st]) jobs[st].stop = true; changed(st); }
  async function drop(st, quiet) {
    if (jobs[st]) jobs[st].stop = true;
    const wasSaved = isSaved(st);
    if (hasCache) { const c = await caches.open(CACHE), pre = new URL(`./pmkeep/${st}/`, location.href).href; for (const k of await c.keys()) if (k.url.startsWith(pre)) await c.delete(k); }
    for (const k of [...blobs.keys()]) if (k.startsWith(st + '/')) blobs.delete(k);
    delete meta[st]; saveMeta(); delete jobs[st];
    if (wasSaved && !quiet) refreshMap();
    changed(st);
  }
  async function dropAll() { for (const [st] of STATES) await drop(st, true); if (hasCache) try { await caches.delete(CACHE); } catch { } refreshMap(); changed(null); }
  // the map switches a state between the storage and the phone copy
  function refreshMap() { try { const b = (window.mapthis316 || {}).bases; if (b && b.protomaps && b.protomaps.layer.recheck) b.protomaps.layer.recheck(); } catch { } }

  // ---------- Offline Maps section ----------
  const sizes = {};
  async function sectionSizes() { await Promise.all(STATES.map(async ([st]) => { if (sizes[st]) return; const r = await resolve(st); if (r && r.size) sizes[st] = r.size; })); }
  async function rowState(st) {
    const j = jobs[st], m = meta[st], size = (m && m.size) || sizes[st] || SIZE_HINT[st];
    if (j && !j.stop) { const pct = j.total ? Math.floor(j.done / j.total * 100) : 0; return { line: j.total ? `Saving ${pct}% (${mb(j.done)} of ${mb(j.total)})` : 'Starting\u2026', btn: 'pause', del: true, pct }; }
    if (isSaved(st)) return { line: `Saved on this phone \u00b7 ${mb(size)}`, btn: '', del: true, pct: 100 };
    const got = m ? await haveCount(st) : 0;
    if (m && got) { const d = Math.min(size, got * CH), pct = Math.floor(d / size * 100); return { line: (j && j.err ? j.err + ' ' : '') + `Paused at ${pct}% (${mb(d)} of ${mb(size)})`, btn: 'resume', del: true, pct }; }
    return { line: (j && j.err ? j.err + ' ' : '') + `Not saved \u00b7 ${mb(size)}`, btn: 'save', del: false, pct: 0 };
  }
  // ---------- Storage Check (Jan 1, MJ "Add the check"): read-only look at the browser's small settings store ----------
  // Every page at this web address shares one store of about 5 MB (the live app and this test copy included). This only
  // reads it: nothing is saved, changed or deleted, so it works when the store is full.
  const NICE = { CrumbTrail: 'Breadcrumb Trail', ExploredPath: 'Explored Map Line', Explored: 'Explored Map Squares', Brands: 'Store Pins',
    Trips: 'Trip Log', '': 'Pins and Drawings (My Map)', PmKeep: 'Saved Map Files List', RouteMMCache: 'Mile Marker Cache', WxTowns: 'Town Names Cache',
    Places: 'Geofence Places', PlaceVisits: 'Place Visits', FuelLog: 'Fuel Log', RecentRoutes: 'Recent Routes', Track: 'Track Recording' };
  // the limit is 5,242,880 units (5 x 1024 x 1024), keys included; Safari counts a letter outside Latin-1 as 2 (Jan 1 check)
  const LIMIT = 5 * 1024 * 1024, units = str => str.length + ((str.match(/[^\x00-\xff]/g) || []).length);
  const mbs = u => { const m = u / 1048576; return (m >= 1 ? m.toFixed(1) : m.toFixed(2)) + ' MB'; };
  const niceKey = k => { const test = k.startsWith('mlt:'), bare = test ? k.slice(4) : k, tail = bare.replace(/^myMap/, '');
    return (/^myMap/.test(bare) ? (NICE[tail] || tail.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, c => c.toUpperCase()) || bare) : bare) + (test ? ' (test copy)' : ''); };
  const hhmm = t => { const d = new Date(t); return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  async function paintFails(box) {
    const el = box.querySelector('#pmkFails'); if (!el) return;
    let list = []; try { list = typeof window.mltSaveLog === 'function' ? await window.mltSaveLog() : []; } catch { list = []; }
    if (!Array.isArray(list) || !list.length) { el.innerHTML = '<p class="n">No save problems recorded.</p>'; return; }
    el.innerHTML = `<ol class="pmk-top">${list.slice(-5).reverse().map(x => `<li>${esc(hhmm(x.at))}: ${esc(niceKey(String(x.key || '')))} didn\u2019t save. ${esc(x.name)}${x.msg ? ': ' + esc(x.msg) : ''} <small>(store held ${mbs(+x.used || 0)}${x.online === false ? ', no signal' : ''})</small></li>`).join('')}</ol>`;
  }
  function storeReport() {
    const real = window.localStorage, out = []; let total = 0;
    for (let i = 0; i < real.length; i++) {
      const k = real.key(i); if (k == null) continue; const v = real.getItem(k) || '', bytes = units(k) + units(v); total += bytes;
      const test = k.startsWith('mlt:'), bare = test ? k.slice(4) : k, mine = /^myMap/.test(bare), tail = bare.replace(/^myMap/, '');
      const name = mine ? (NICE[tail] || tail.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, c => c.toUpperCase()) || bare) : bare;
      out.push({ name, bytes, where: test ? 'test copy' : mine ? 'live app' : 'other page' });
    }
    out.sort((a, b) => b.bytes - a.bytes); return { total, top: out.slice(0, 5), count: out.length };
  }
  function paintCheck(box) {
    const el = box.querySelector('#pmkStore'); if (!el) return;
    let r; try { r = storeReport(); } catch { el.innerHTML = '<p class="n">This browser wouldn\u2019t let the check read its settings store.</p>'; return; }
    const pct = Math.min(100, Math.round(r.total / LIMIT * 100));
    el.innerHTML = `<p class="n"><b>${mbs(r.total)} of 5 MB used (${pct}%)</b> \u00b7 ${r.count} saved items</p>
      <span class="pmk-bar"><i style="width:${pct}%;background:${pct >= 90 ? '#c5221f' : '#1a73e8'}"></i></span>
      <ol class="pmk-top">${r.top.map(x => `<li>${esc(x.name)} <small>(${esc(x.where)})</small>: ${mbs(x.bytes)}</li>`).join('')}</ol>`;
  }
  async function section(box) {
    if (!box) return;
    const app = window.mapthis316 || {}, addrNow = () => (app.pmAddr || (() => ''))(), typed = () => ((document.getElementById('pmAddrIn') || {}).value || '').trim();
    if (!hasCache) { box.innerHTML = '<p class="n">This browser can\u2019t keep map files.</p>'; return; }
    box.innerHTML = `<h4 class="pmk-h">Save Map Files on This Phone</h4>
      <p class="n">Keeps a state\u2019s full-detail map on this phone, so Protomaps${window.mltIsolated ? ' (Test)' : ''} works with no signal. Downloads only when you tap Save; Wi-Fi is best. Pause any time and it picks up where it left off.</p>
      <p class="n pmk-space" id="pmkSpace"></p><p class="pmk-msg" id="pmkMsg" role="status" aria-live="polite" hidden></p><div id="pmkRows"></div>
      <div class="pmk-all"><button type="button" class="bad" id="pmkAll">Delete All Saved Map Files</button><small class="mh" id="pmkAllNote">Removes every saved state map from this phone. The map still works with signal.</small></div>
      <h4 class="pmk-h">Storage Check</h4>
      <p class="n">Shows how full this browser\u2019s small settings store is (about 5 MB, shared by every page at this address, the live app too) and its five biggest items. It only reads; nothing is changed or deleted.</p>
      <div id="pmkStore"></div>
      <h4 class="pmk-h">Save Problems</h4>
      <p class="n">If a setting ever fails to save, the time and the reason the browser gave are noted here.</p>
      <div id="pmkFails"></div><button type="button" id="pmkStoreAgain">Check Again</button>`;
    paintCheck(box); paintFails(box);
    const paint = async () => {
      if (!box.isConnected) { listeners.delete(paint); return; }
      const rows = box.querySelector('#pmkRows'); let html = '';
      for (const [st, nm] of STATES) {
        const s = await rowState(st);
        const main = s.btn === 'save' ? `<button type="button" class="go" data-pmk="save" data-st="${st}">Save</button>` : s.btn === 'pause' ? `<button type="button" data-pmk="pause" data-st="${st}">Pause</button>` : s.btn === 'resume' ? `<button type="button" class="go" data-pmk="save" data-st="${st}">Resume</button>` : '';
        html += `<div class="pmk-row" data-st="${st}"><div class="pmk-t"><b>${esc(nm)}</b><small class="mh">${esc(s.line)}</small>${s.pct > 0 && s.pct < 100 ? `<span class="pmk-bar"><i style="width:${s.pct}%"></i></span>` : ''}</div>
          <div class="pmk-b">${main}${s.del ? `<button type="button" class="bad" data-pmk="del" data-st="${st}">Delete</button>` : ''}</div></div>`;
      }
      if (!addrNow() && !typed()) html = '<p class="n">Type the Map File Address above first.</p>' + html;
      rows.innerHTML = html;
      const sp = box.querySelector('#pmkSpace'); let used = 0; for (const [st] of STATES) if (meta[st]) used += isSaved(st) ? meta[st].size : Math.min(meta[st].size || 0, (await haveCount(st)) * CH);
      let free = ''; try { const e = await navigator.storage.estimate(); if (e && e.quota) free = ` \u00b7 about ${mb(Math.max(0, e.quota - e.usage))} free for this app`; } catch { }
      sp.textContent = `Saved map files: ${mb(used)}${free}. All six states: about 895 MB.`;
      box.querySelector('#pmkAll').hidden = !STATES.some(([st]) => meta[st]); box.querySelector('#pmkAllNote').hidden = box.querySelector('#pmkAll').hidden;
    };
    const say = m => { const el = box.querySelector('#pmkMsg'); if (!el) return; el.textContent = m; el.hidden = !m; };
    let t = 0; const soon = () => { if (!t) t = setTimeout(() => { t = 0; paint(); }, 250); };
    listeners.add(soon); const onNote = m => { if (!box.isConnected) { notes.delete(onNote); return; } say(m); }; notes.add(onNote);
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-pmk]'), all = e.target.closest('#pmkAll');
      if (e.target.closest('#pmkStoreAgain')) { e.preventDefault(); paintCheck(box); paintFails(box); return; }
      if (all) { e.preventDefault(); if (all.dataset.sure) { all.disabled = true; await dropAll(); ((window.mapthis316 || {}).toast || (() => { }))('All saved map files deleted', 2500); paint(); } else { all.dataset.sure = '1'; all.textContent = 'Tap Again to Delete All'; setTimeout(() => { if (all.isConnected) { delete all.dataset.sure; all.textContent = 'Delete All Saved Map Files'; } }, 4000); } return; }
      if (!b) return; e.preventDefault();
      const st = b.dataset.st;
      if (b.dataset.pmk === 'save') {
        // the address typed in the box counts right away (Safari and the chat app's browser each keep their own saved address)
        if (typed() && typed() !== addrNow()) { if (!(app.pmUse && app.pmUse(typed()))) { say('That Map File Address doesn\u2019t look right. It starts with https://'); return; } }
        if (!addrNow()) { say('Type the Map File Address above first, then tap Save.'); const i = document.getElementById('pmAddrIn'); if (i) { i.focus(); i.scrollIntoView({ block: 'center' }); } return; }
        say(`Saving ${NAME[st]}\u2026 Keep this screen open.`); save(st);
      } else if (b.dataset.pmk === 'pause') pause(st); else if (b.dataset.pmk === 'del') { await drop(st); ((window.mapthis316 || {}).toast || (() => { }))(NAME[st] + ' map deleted from this phone', 2500); }
      soon();
    });
    paint(); if (addrNow() && navigator.onLine !== false) sectionSizes().then(soon);
  }
  const css = document.createElement('style');
  css.textContent = `.pmk-h{margin:14px 0 2px;font-size:15px}.pmk-row{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid rgba(26,115,232,.25)}
    .pmk-t{flex:1;min-width:0}.pmk-t small{display:block}.pmk-b{display:flex;gap:6px}.pmk-b button{min-width:64px}
    .pmk-bar{display:block;height:5px;border-radius:3px;background:rgba(26,115,232,.18);margin-top:4px;overflow:hidden}.pmk-bar i{display:block;height:100%;background:#1a73e8}
    .pmk-b button.bad,#pmkAll{background:#c5221f !important;border-color:#c5221f !important;color:#fff !important;font-weight:600}body.dark .pmk-b button.bad,body.dark #pmkAll{background:#e00000 !important;border-color:#e00000 !important}.pmk-msg{margin:6px 0;padding:6px 8px;border:1px solid #1a73e8;border-radius:8px;font-size:13px}.pmk-all{margin-top:8px}.pmk-top{margin:6px 0 8px;padding-left:20px;font-size:13px}.pmk-top li{margin:2px 0}#pmkStoreAgain{margin-bottom:6px}.pmk-all small{display:block;margin-top:2px}`;
  document.head.appendChild(css);
  window.MT_PM_KEEP = { ready, storeReport, source, isSaved, save, pause, drop, dropAll, section, states: STATES, _meta: () => meta, _jobs: jobs, CH };
})();
