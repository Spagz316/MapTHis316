// MapTHis316 MapLibre test (stage 2): runs the app's SVG filters (sea-blue water, red street names at night) and CSS
// filter functions on a map tile's pixels, off the main thread. ml-leaflet.js reads each filter from the page and sends a
// plain description with the tile's pixels; this answers with the new pixels. No outside hosts, no eval, no storage.
'use strict';
(function () {
  const c01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  // all buffers: Float32Array, premultiplied RGBA 0..1
  function colorMatrix(A, M, n) {   // M: 20 values (feColorMatrix), on straight (not premultiplied) colour
    const out = new Float32Array(n), rgb0 = !M[0] && !M[1] && !M[2] && !M[3] && !M[4] && !M[5] && !M[6] && !M[7] && !M[8] && !M[9] && !M[10] && !M[11] && !M[12] && !M[13] && !M[14];
    for (let i = 0; i < n; i += 4) {
      const a = A[i + 3]; let r = 0, g = 0, b = 0;
      if (a > 0) { const ia = 1 / a; r = A[i] * ia; g = A[i + 1] * ia; b = A[i + 2] * ia; }
      let al = M[15] * r + M[16] * g + M[17] * b + M[18] * a + M[19]; al = al < 0 ? 0 : al > 1 ? 1 : al;
      out[i + 3] = al; if (rgb0 || al === 0) continue;
      out[i] = c01(M[0] * r + M[1] * g + M[2] * b + M[3] * a + M[4]) * al;
      out[i + 1] = c01(M[5] * r + M[6] * g + M[7] * b + M[8] * a + M[9]) * al;
      out[i + 2] = c01(M[10] * r + M[11] * g + M[12] * b + M[13] * a + M[14]) * al;
    }
    return out;
  }
  function flood(c, n) { const out = new Float32Array(n), a = c[3]; for (let i = 0; i < n; i += 4) { out[i] = c[0] * a; out[i + 1] = c[1] * a; out[i + 2] = c[2] * a; out[i + 3] = a; } return out; }
  function composite(A, B, op, k, n) {
    const out = new Float32Array(n);
    if (op === 'in') { for (let i = 0; i < n; i += 4) { const f = B[i + 3]; out[i] = A[i] * f; out[i + 1] = A[i + 1] * f; out[i + 2] = A[i + 2] * f; out[i + 3] = A[i + 3] * f; } }
    else if (op === 'out') { for (let i = 0; i < n; i += 4) { const f = 1 - B[i + 3]; out[i] = A[i] * f; out[i + 1] = A[i + 1] * f; out[i + 2] = A[i + 2] * f; out[i + 3] = A[i + 3] * f; } }
    else if (op === 'atop') { for (let i = 0; i < n; i += 4) { const fa = B[i + 3], fb = 1 - A[i + 3]; for (let j = 0; j < 4; j++) out[i + j] = A[i + j] * fa + B[i + j] * fb; } }
    else if (op === 'xor') { for (let i = 0; i < n; i += 4) { const fa = 1 - B[i + 3], fb = 1 - A[i + 3]; for (let j = 0; j < 4; j++) out[i + j] = A[i + j] * fa + B[i + j] * fb; } }
    else if (op === 'arithmetic') {
      const [k1, k2, k3, k4] = k;
      for (let i = 0; i < n; i += 4) {
        let al = c01(k1 * A[i + 3] * B[i + 3] + k2 * A[i + 3] + k3 * B[i + 3] + k4); out[i + 3] = al; if (al === 0) continue;
        let v = c01(k1 * A[i] * B[i] + k2 * A[i] + k3 * B[i] + k4); out[i] = v > al ? al : v;
        v = c01(k1 * A[i + 1] * B[i + 1] + k2 * A[i + 1] + k3 * B[i + 1] + k4); out[i + 1] = v > al ? al : v;
        v = c01(k1 * A[i + 2] * B[i + 2] + k2 * A[i + 2] + k3 * B[i + 2] + k4); out[i + 2] = v > al ? al : v;
      }
    } else { for (let i = 0; i < n; i += 4) { const f = 1 - A[i + 3]; out[i] = A[i] + B[i] * f; out[i + 1] = A[i + 1] + B[i + 1] * f; out[i + 2] = A[i + 2] + B[i + 2] * f; out[i + 3] = A[i + 3] + B[i + 3] * f; } }
    return out;
  }
  // dilate / erode: one pass along rows, one along columns; outside the tile counts as see-through
  function morph1(I, O, r, step, len, lines, lineStep, dil) {   // step: between neighbours; len: pixels per line
    for (let L0 = 0; L0 < lines; L0++) {
      const base = L0 * lineStep;
      for (let x = 0; x < len; x++) {
        const o = base + x * step, lo = x - r < 0 ? 0 : x - r, hi = x + r >= len ? len - 1 : x + r, out = !dil && (x - r < 0 || x + r >= len);
        let v0 = dil ? 0 : 1, v1 = v0, v2 = v0, v3 = v0;
        for (let k = lo; k <= hi; k++) { const q = base + k * step;
          if (dil) { if (I[q] > v0) v0 = I[q]; if (I[q + 1] > v1) v1 = I[q + 1]; if (I[q + 2] > v2) v2 = I[q + 2]; if (I[q + 3] > v3) v3 = I[q + 3]; }
          else { if (I[q] < v0) v0 = I[q]; if (I[q + 1] < v1) v1 = I[q + 1]; if (I[q + 2] < v2) v2 = I[q + 2]; if (I[q + 3] < v3) v3 = I[q + 3]; } }
        if (out) v0 = v1 = v2 = v3 = 0;
        O[o] = v0; O[o + 1] = v1; O[o + 2] = v2; O[o + 3] = v3;
      }
    }
  }
  function morph(A, rx, ry, dil, w, h) {
    const n = w * h * 4, tmp = new Float32Array(n), out = new Float32Array(n);
    morph1(A, tmp, rx, 4, w, h, w * 4, dil); morph1(tmp, out, ry, w * 4, h, w, 4, dil);
    return out;
  }
  function merge(list, n) { const out = new Float32Array(n); for (const L of list) for (let i = 0; i < n; i += 4) { const f = 1 - L[i + 3]; out[i] = L[i] + out[i] * f; out[i + 1] = L[i + 1] + out[i + 1] * f; out[i + 2] = L[i + 2] + out[i + 2] * f; out[i + 3] = L[i + 3] + out[i + 3] * f; } return out; }
  function offset(A, dx, dy, w, h) { const out = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = x - dx, sy = y - dy; if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue; const o = (y * w + x) * 4, s = (sy * w + sx) * 4; out[o] = A[s]; out[o + 1] = A[s + 1]; out[o + 2] = A[s + 2]; out[o + 3] = A[s + 3]; } return out; }
  function runSvg(prog, src, w, h) {
    const n = w * h * 4, res = new Map(); let last = src, srcA = null;
    const get = name => { if (!name) return last; if (name === 'SourceGraphic') return src; if (name === 'SourceAlpha') { if (!srcA) { srcA = new Float32Array(n); for (let i = 3; i < n; i += 4) srcA[i] = src[i]; } return srcA; } return res.get(name) || last; };
    for (const s of prog) {
      const A = get(s.in); let out;
      switch (s.t) {
        case 'feColorMatrix': out = colorMatrix(A, s.m, n); break;
        case 'feFlood': out = flood(s.color, n); break;
        case 'feComposite': out = composite(A, get(s.in2), s.op, s.k, n); break;
        case 'feMorphology': out = s.rx > 0 || s.ry > 0 ? morph(A, s.rx, s.ry, s.dil, w, h) : A; break;
        case 'feMerge': out = merge(s.kids.map(get), n); break;
        case 'feOffset': out = offset(A, s.dx, s.dy, w, h); break;
        default: out = A;   // blur and the rest: passed through
      }
      if (s.result) res.set(s.result, out); last = out;
    }
    return last;
  }
  // desc.steps: [{ svg: [...primitives] } | { m: 20 values }], inner to outer; u8: the tile's RGBA bytes (changed in place)
  function run(desc, u8, w, h) {
    const n = w * h * 4; let px = new Float32Array(n);
    for (let i = 0; i < n; i += 4) { const a = u8[i + 3] / 255; px[i] = u8[i] / 255 * a; px[i + 1] = u8[i + 1] / 255 * a; px[i + 2] = u8[i + 2] / 255 * a; px[i + 3] = a; }
    for (const st of desc.steps) px = st.svg ? runSvg(st.svg, px, w, h) : colorMatrix(px, st.m, n);
    for (let i = 0; i < n; i += 4) {
      const a = px[i + 3]; u8[i + 3] = Math.round(c01(a) * 255);
      if (a > 0) { const ia = 1 / a; u8[i] = Math.round(c01(px[i] * ia) * 255); u8[i + 1] = Math.round(c01(px[i + 1] * ia) * 255); u8[i + 2] = Math.round(c01(px[i + 2] * ia) * 255); }
      else u8[i] = u8[i + 1] = u8[i + 2] = 0;
    }
    return u8;
  }
  const api = { run };
  if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = e => { const { id, desc, buf, w, h } = e.data; let out = null, err = null; try { out = run(desc, new Uint8ClampedArray(buf), w, h); } catch (x) { err = String(x && x.message || x); }
      if (out) self.postMessage({ id, buf: out.buffer, w, h }, [out.buffer]); else self.postMessage({ id, err }); };
  } else self.mltPix = api;
})();
