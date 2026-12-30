// MapLibre test copy (Dec 30): keeps everything this copy saves apart from the live app.
// The test copy lives in the /mltest/ folder of the same website, and a browser keeps saved data per website,
// not per folder. So every saved setting, pin, kept page, offline map and road graph here gets an "mlt" name,
// and this copy can never read, change or wipe the live app's saved data.
// Load this first, in the page and in any worker (importScripts) that saves data.
(function (g) {
  'use strict';
  const PFX = 'mlt:', CPFX = 'mlt-', DPFX = 'mlt-';

  // localStorage and sessionStorage: the copy's files call mltLS / mltSS instead (renamed when the copy was made)
  function wrapStorage(real) {
    if (!real) return null;
    const own = () => { const out = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k && k.startsWith(PFX)) out.push(k.slice(PFX.length)); } return out; };
    const api = {
      getItem: k => real.getItem(PFX + k),
      setItem: (k, v) => real.setItem(PFX + k, String(v)),
      removeItem: k => real.removeItem(PFX + k),
      clear: () => own().forEach(k => real.removeItem(PFX + k)),
      key: i => own()[i] ?? null,
      get length() { return own().length; }
    };
    return new Proxy(api, {
      get(t, k) { if (k in t) return t[k]; if (typeof k !== 'string') return undefined; const v = real.getItem(PFX + k); return v === null ? undefined : v; },
      set(t, k, v) { if (typeof k === 'string') real.setItem(PFX + k, String(v)); return true; },
      has(t, k) { return k in t || (typeof k === 'string' && real.getItem(PFX + k) !== null); },
      deleteProperty(t, k) { if (typeof k === 'string') real.removeItem(PFX + k); return true; },
      ownKeys() { return own(); },
      getOwnPropertyDescriptor(t, k) { if (typeof k === 'string' && real.getItem(PFX + k) !== null) return { value: real.getItem(PFX + k), writable: true, enumerable: true, configurable: true }; return undefined; }
    });
  }
  try { g.mltLS = wrapStorage(g.localStorage); } catch (e) { g.mltLS = null; }
  try { g.mltSS = wrapStorage(g.sessionStorage); } catch (e) { g.mltSS = null; }

  // Cache Storage: names get "mlt-"; listing and searching only ever see this copy's caches
  if (g.CacheStorage && g.caches) {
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
  if (g.IDBFactory && g.indexedDB) {
    const F = IDBFactory.prototype, op = F.open, dd = F.deleteDatabase, dbs = F.databases;
    const nm = n => (String(n).startsWith(DPFX) ? String(n) : DPFX + n);
    F.open = function (n, v) { return v === undefined ? op.call(this, nm(n)) : op.call(this, nm(n), v); };
    F.deleteDatabase = function (n) { return dd.call(this, nm(n)); };
    if (dbs) F.databases = function () { return dbs.call(this).then(l => l.filter(d => d.name && d.name.startsWith(DPFX)).map(d => ({ ...d, name: d.name.slice(DPFX.length) }))); };
  }
  g.mltIsolated = true;
})(typeof self !== 'undefined' ? self : this);
