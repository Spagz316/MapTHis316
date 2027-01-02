// MapLibre test copy (Dec 30): keeps everything this copy saves apart from the live app.
// The test copy lives in the /mltest/ folder of the same website, and a browser keeps saved data per website,
// not per folder. So every saved setting, pin, kept page, offline map and road graph here gets an "mlt" name,
// and this copy can never read, change or wipe the live app's saved data.
// Load this first, in the page and in any worker (importScripts) that saves data.
(function (g) {
  'use strict';
  // Jan 1, 2027 (MJ: "Whole test copy" goes live): the same files now run the live app at the top of the website. Only the
  // copy in the /mltest/ folder keeps its data apart; the live app reads and saves its own data exactly as it always has
  // (no "mlt" names, nothing moved or renamed).
  const TEST = /\/mltest\//.test((g.location && g.location.pathname) || '');
  const PFX = TEST ? 'mlt:' : '', CPFX = 'mlt-', DPFX = 'mlt-';

  // localStorage and sessionStorage: the copy's files call mltLS / mltSS instead (renamed when the copy was made)
  // Jan 1 (MJ "add the note"): when a save into the settings store fails, note the time and the browser's error, so the
  // Storage Check can show it. The save still fails as before (the error goes on to the code that asked); nothing else changes.
  const saveErrs = [];
  function noteFail(real, key, v, e) {
    let used = 0; try { for (let i = 0; i < real.length; i++) { const k = real.key(i) || ''; used += k.length + (real.getItem(k) || '').length; } } catch { }
    const rec = { at: Date.now(), key, name: (e && e.name) || 'Error', msg: String((e && e.message) || e || '').slice(0, 200), len: String(v).length, used, online: g.navigator ? g.navigator.onLine !== false : true };
    saveErrs.push(rec); if (saveErrs.length > 20) saveErrs.shift();
    try { if (g.caches) g.caches.open('mapthis316-savelog').then(async c => { const u = new URL('./savelog.json', g.location.href).href, r = await c.match(u);
      let list = []; try { list = r ? await r.json() : []; } catch { list = []; } list.push(rec); await c.put(u, new Response(JSON.stringify(list.slice(-10)))); }).catch(() => { }); } catch { }
  }
  g.mltSaveLog = () => (g.caches ? g.caches.open('mapthis316-savelog').then(c => c.match(new URL('./savelog.json', g.location.href).href)).then(r => r ? r.json() : []).then(l => { const seen = new Set(l.map(x => x.at + x.key)); return l.concat(saveErrs.filter(x => !seen.has(x.at + x.key))).slice(-10); }).catch(() => saveErrs.slice())   /* Jan 1 (fix batch, item 2): this visit's problems show even when the note couldn't be kept */ : Promise.resolve(saveErrs.slice()));
  function wrapStorage(real) {
    if (!real) return null;
    const put = (k, v) => { try { real.setItem(PFX + k, String(v)); } catch (e) { noteFail(real, PFX + k, v, e); throw e; } };
    const own = () => { const out = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k && k.startsWith(PFX)) out.push(k.slice(PFX.length)); } return out; };
    const api = {
      getItem: k => real.getItem(PFX + k),
      setItem: (k, v) => put(k, v),
      removeItem: k => real.removeItem(PFX + k),
      clear: () => own().forEach(k => real.removeItem(PFX + k)),
      key: i => own()[i] ?? null,
      get length() { return own().length; }
    };
    return new Proxy(api, {
      get(t, k) { if (k in t) return t[k]; if (typeof k !== 'string') return undefined; const v = real.getItem(PFX + k); return v === null ? undefined : v; },
      set(t, k, v) { if (typeof k === 'string') put(k, v); return true; },
      has(t, k) { return k in t || (typeof k === 'string' && real.getItem(PFX + k) !== null); },
      deleteProperty(t, k) { if (typeof k === 'string') real.removeItem(PFX + k); return true; },
      ownKeys() { return own(); },
      getOwnPropertyDescriptor(t, k) { if (typeof k === 'string' && real.getItem(PFX + k) !== null) return { value: real.getItem(PFX + k), writable: true, enumerable: true, configurable: true }; return undefined; }
    });
  }
  try { g.mltLS = wrapStorage(g.localStorage); } catch (e) { g.mltLS = null; }
  try { g.mltSS = wrapStorage(g.sessionStorage); } catch (e) { g.mltSS = null; }

  // Cache Storage: names get "mlt-"; listing and searching only ever see this copy's caches (test copy only)
  if (TEST && g.CacheStorage && g.caches) {
    const P = CacheStorage.prototype, open = P.open, del = P.delete, has = P.has, keys = P.keys;
    const nm = n => (String(n).startsWith(CPFX) ? String(n) : CPFX + n);
    P.open = function (n) { return open.call(this, nm(n)); };
    P.delete = function (n) { return del.call(this, nm(n)); };
    P.has = function (n) { return has.call(this, nm(n)); };
    P.keys = function () { return keys.call(this).then(ks => ks.filter(k => k.startsWith(CPFX)).map(k => k.slice(CPFX.length))); };
    P.match = function (req, opts) {
      const self = this;
      if (opts && opts.cacheName) return open.call(self, nm(opts.cacheName)).then(c => c.match(req, opts));
      return keys.call(self).then(async ks => { for (const k of ks.filter(k => k.startsWith(CPFX))) { const r = await (await open.call(self, k)).match(req, opts); if (r) return r; } return undefined; });
    };
  }

  // IndexedDB: database names get "mlt-"; the list (used by Wipe All) only shows this copy's
  if (TEST && g.IDBFactory && g.indexedDB) {
    const F = IDBFactory.prototype, op = F.open, dd = F.deleteDatabase, dbs = F.databases;
    const nm = n => (String(n).startsWith(DPFX) ? String(n) : DPFX + n);
    F.open = function (n, v) { return v === undefined ? op.call(this, nm(n)) : op.call(this, nm(n), v); };
    F.deleteDatabase = function (n) { return dd.call(this, nm(n)); };
    if (dbs) F.databases = function () { return dbs.call(this).then(l => l.filter(d => d.name && d.name.startsWith(DPFX)).map(d => ({ ...d, name: d.name.slice(DPFX.length) }))); };
  }
  g.mltIsolated = TEST;
})(typeof self !== 'undefined' ? self : this);
