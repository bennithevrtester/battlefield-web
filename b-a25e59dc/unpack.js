// Unpacking of pictures and shapes. It runs on other threads (workers), so that the picture in the headset goes on while a battle loads; where a browser gives none, the page does it itself.
'use strict';
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
// Several hundred million bytes pass through here for one battle. A browser clears away what is done with only when it finds the time, so its memory would swell: what is no longer needed is given back at once. (Only a list that has its memory to itself.)
export function free(a) { try { const b = a && a.buffer; if (b && b.transfer && a.byteLength === b.byteLength && b.byteLength) b.transfer(0); } catch (e) { /* then the browser does it later */ } }
// a float as the 16 bits of a half float (values here are exact in both)
function half(v) {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112; let m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return s; m = (m | 0x800000) >>> (1 - e); return s | ((m + 0x1000) >>> 13); }
  if (e >= 31) return s | 0x7c00;
  return (s | (e << 10) | (m >>> 13)) + ((m >>> 12) & 1);
}
// a height field kept as whole steps, each less what its neighbours foretell: back to numbers
export function unstep(z, w, h, { step, v0 }) { const u = new Int32Array(w * h), out = new Float32Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const r = (z[i] >>> 1) ^ -(z[i] & 1), p = (x ? u[i - 1] : 0) + (y ? u[i - w] : 0) - (x && y ? u[i - w - 1] : 0); u[i] = r + p; out[i] = (u[i] + v0) * step; } free(u); return out; }
export function halves(a) { let m = 1e-6; for (let i = 0; i < a.length; i += 7) m = Math.max(m, Math.abs(a[i])); const q = Math.max(2 ** Math.ceil(Math.log2(m / 1500)), 2 ** -6), o = new Uint16Array(a.length * 2); for (let i = 0; i < a.length; i++) { const hi = Math.round(a[i] / q) * q; o[i * 2] = half(hi); o[i * 2 + 1] = half(a[i] - hi); } return o; }
// a stream that nobody holds on to may be swept away by a browser before it has come to its end: so it is held here
const held = new Set();
async function gunzip(z, n) {
  const ds = new DecompressionStream('gzip'), to = ds.writable.getWriter(), from = ds.readable.getReader(), hold = { ds, to, from }, out = new Uint8Array(n); held.add(hold); let at = 0, bad = null;
  try { hold.put = to.write(z).then(() => to.close()); hold.put.catch(e => { bad = e; }); for (;;) { hold.next = from.read(); const { done, value } = await hold.next; if (done) break; if (at + value.length > n) throw new Error('A file is damaged (too long).'); out.set(value, at); at += value.length; free(value); } if (bad) throw bad; if (at !== n) throw new Error('A file is damaged (' + at + ' bytes instead of ' + n + ').'); return out; } finally { held.delete(hold); }
}
// z: the packed bytes; f: how they were laid before packing; n: how many they were; how: what still has to become of them
export async function unpack(z, f, n, how) {
  let out = z; if (f !== 'r') {
    out = await gunzip(z, n);
    if (f !== '') {          // byte planes back into numbers
      const k = f === 'd4' ? 4 : Number(f.slice(1)), m = Math.floor(out.length / k), res = new Uint8Array(out.length); for (let j = 0; j < k; j++) for (let i = j * m, o = j, e = i + m; i < e; i++, o += k) res[o] = out[i]; res.set(out.subarray(m * k), m * k); if (f === 'd4') for (let i = 4; i < res.length; i++) res[i] = (res[i] + res[i - 4]) & 255; free(out); out = res;
    }
  }
  if (!how) return out; if (out.byteOffset) out = out.slice(); const { w, h } = how, own = out !== z, less = a => { if (own) free(out); return a; };
  if (how.lean) { const q = new Uint16Array(out.buffer, 0, w * h * 2), o = new Uint16Array(w * h * 2); for (let c = 0; c < 2; c++) { const row = new Int32Array(w), base = c * w * h; for (let y = 0, i = 0; y < h; y++) { let left = 0, corner = 0; for (let x = 0; x < w; x++, i++) { const k = q[base + i], up = row[x]; left = ((k >>> 1) ^ -(k & 1)) + left + up - corner; corner = up; row[x] = left; o[i * 2 + c] = half(left / how.lean); } } } return less(new Uint8Array(o.buffer)); }
  if (how.steps) { const a = unstep(new Uint16Array(out.buffer, 0, w * h), w, h, how.steps), b = new Uint8Array(halves(a).buffer); free(a); return less(b); }
  if (how.field) { const k = how.field.k; return less(new Uint8Array(unstep(new Uint16Array(out.buffer, 0, k * k), k, k, how.field).buffer)); }
  return out;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = async e => { const { i, z, f, n, how } = e.data; try { let out = await unpack(z, f, n, how); if (out.byteOffset || out.byteLength !== out.buffer.byteLength) out = out.slice(); if (out !== z) free(z); self.postMessage({ i, out }, [out.buffer]); } catch (x) { self.postMessage({ i, bad: String(x && x.message || x) }); } };

// a few hands that unpack; the least busy one takes the next piece
export class Hands {
  constructor() { this.all = []; this.jobs = new Map(); this.n = 0; this.told = ''; try { const many = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)); for (let i = 0; i < many; i++) { const w = new Worker(new URL('./unpack.js', import.meta.url), { type: 'module' }); w.busy = 0; w.onmessage = e => { const j = this.jobs.get(e.data.i); this.jobs.delete(e.data.i); w.busy--; if (j) { if (e.data.bad) j.no(new Error(e.data.bad)); else j.yes(e.data.out); } }; w.onerror = e => this.fail('a helper stopped' + (e && e.message ? ': ' + e.message : '')); this.all.push(w); } } catch (e) { this.all = []; } }
  // no hands after all, or one that does not come to an end: what they had begun is done here
  fail(why) { this.told = why; const L = [...this.jobs.values()]; this.jobs.clear(); for (const w of this.all) w.terminate(); this.all = []; for (const j of L) unpack(j.keep, j.f, j.n, j.how).then(j.yes, j.no); }
  do(z, f, n, how) {
    if (!this.all.length || f === 'r' && !how || z.length < 4096) return unpack(z, f, n, how); const w = this.all.reduce((a, b) => (b.busy < a.busy ? b : a)), i = this.n++; w.busy++;
    return new Promise((yes, no) => { this.jobs.set(i, { yes, no, keep: z, f, n, how }); const c = z.slice(); w.postMessage({ i, z: c, f, n, how }, [c.buffer]); setTimeout(() => { if (this.jobs.has(i)) this.fail('a helper gave no answer'); }, 15000 + n / 2000); });
  }
}
