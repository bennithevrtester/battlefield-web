// Hastings XR in the browser: the app's own scene code (C#, carried over to WebAssembly) works out every frame; this player carries its lists out on the chip.
// app.wasm gives: which picture, shape or row of numbers has changed; what to compute; what to draw with which program, values and pictures.
'use strict';
import { Near } from './near.js'; import { Nook } from './nook.js'; import { Men } from './men.js';
import { Hands, unstep, halves, free } from './unpack.js';
const U = GPUBufferUsage, TU = GPUTextureUsage, SS = GPUShaderStage;

// ---------------------------------------------------------------------------------------------- small matrix kit (row-major: m[row * 4 + column])
export const M4 = {
  mod: (a, b) => ((a % b) + b) % b,
  ident: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) { const o = new Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c]; return o; },
  transpose(a) { const o = new Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[c * 4 + r]; return o; },
  inv(m) {
    const a = Array.from(m), o = M4.ident();
    for (let i = 0; i < 4; i++) {
      let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r * 4 + i]) > Math.abs(a[p * 4 + i])) p = r;
      if (p !== i) for (let c = 0; c < 4; c++) { let t = a[i * 4 + c]; a[i * 4 + c] = a[p * 4 + c]; a[p * 4 + c] = t; t = o[i * 4 + c]; o[i * 4 + c] = o[p * 4 + c]; o[p * 4 + c] = t; }
      const d = a[i * 4 + i]; for (let c = 0; c < 4; c++) { a[i * 4 + c] /= d; o[i * 4 + c] /= d; }
      for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r * 4 + i]; if (f !== 0) for (let c = 0; c < 4; c++) { a[r * 4 + c] -= f * a[i * 4 + c]; o[r * 4 + c] -= f * o[i * 4 + c]; } }
    }
    return o;
  },
  point(m, p) { return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; },
  dir(m, p) { return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]]; },
  vec4(m, p) { return [0, 1, 2, 3].map(r => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3] * p[3]); },
  translate: (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1],
  scale: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  // the app's world is left-handed: a turn by yaw goes from north (+z) to east (+x)
  yaw: a => [Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0, -Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1],
  pitch: a => [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1],
  // a lens as OpenGL and the engine keep it (z from -1 to 1), field of view upright in degrees
  perspective(fov, aspect, n, f) { const t = 1 / Math.tan(fov * Math.PI / 360); return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, -(f + n) / (f - n), -2 * f * n / (f - n), 0, 0, -1, 0]; },
  frustum(l, r, b, t, n, f) { return [2 * n / (r - l), 0, (r + l) / (r - l), 0, 0, 2 * n / (t - b), (t + b) / (t - b), 0, 0, 0, -(f + n) / (f - n), -2 * f * n / (f - n), 0, 0, -1, 0]; },
  // from the lens the engine keeps to that of the chip: depth 1 at the near plane, 0 far away
  gpu(P) { const Q = Array.from(P); for (let c = 0; c < 4; c++) Q[8 + c] = (P[12 + c] - P[8 + c]) * 0.5; return Q; },
};
export const V3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
// where the values of an eye or a pass lie in their block (lib.py writes the same order into every program), in numbers of four bytes
const VIEW = { VP: 0, V: 16, P: 32, eye: 48, screen: 52, lens: 56, time: 60, bias: 64, light: 68, soft: 72, shadow: 76, ball0: 156, ball1: 160, ball2: 164, ball3: 168, radii: 172, mapSize: 176, params: 180 }, VSIZE = 768, SLOTS = 16;
const ZT = ['always', 'never', 'greater', 'equal', 'greater-equal', 'less', 'not-equal', 'less-equal', 'always'], BL = ['one', 'zero', 'src-alpha', 'one-minus-src-alpha', 'dst', 'src', 'one-minus-src', 'dst-alpha'];
const RT = { 100: 'rgba8unorm', 101: 'depth32float', 102: 'rgba16float', 122: 'rgba16float', 113: 'rg16float', 115: 'r16float', 116: 'r8unorm' }, TF = { 4: ['rgba8unorm', 4], 17: ['rgba16float', 8], 15: ['r16float', 2], 16: ['rg16float', 4], 63: ['r8unorm', 1], 62: ['rg8unorm', 2], 1: ['r8unorm', 1], 18: ['rg16float', 4] };
const BPP = { 'rgba8unorm': 4, 'rgba8unorm-srgb': 4, 'r8unorm': 1, 'rg8unorm': 2, 'r16float': 2, 'rg16float': 4, 'rgba16float': 8 };

// A vertex program that gives back nothing but the place of a corner: the real one becomes an ordinary function, and what else it works out is left out by the chip's own compiler.
function whereOnly(code, entry) {
  const m = new RegExp('@vertex\\s*fn\\s+' + entry + '\\(([\\s\\S]*?)\\)\\s*->\\s*(\\w+)\\s*\\{').exec(code); if (!m) return code; const body = new RegExp('struct\\s+' + m[2] + '\\s*\\{([\\s\\S]*?)\\}').exec(code), at = body && /@builtin\(position\)\s*(\w+)\s*:/.exec(body[1]); if (!at) return code;
  const names = [...m[1].replace(/@\w+(\([^)]*\))?\s*/g, '').matchAll(/(\w+)\s*:/g)].map(x => x[1]);
  return code.replace(m[0], `fn whole_program(${m[1].replace(/@\w+(\([^)]*\))?\s*/g, '')}) -> ${m[2]}\n{`) + `\n@vertex\nfn ${entry}(${m[1]}) -> @builtin(position) vec4<f32> { return whole_program(${names.join(', ')}).${at[1]}; }\n`;
}
// What the detail levels (Light, Balanced, High, Ultra) mean for what the page adds round a viewer on the ground: how fine the sun's shadows are and how they are split between near and far, the shade between near
// things, how many men and horses get their finest shape, how much of the meadow grows.
const LOOK = [{ tile: 1024, split: [.18, 1], nook: 0, men: 0, grass: 0 }, { tile: 1024, split: [.18, 1], nook: 1, men: 8, grass: 1 }, { tile: 2048, split: [.075, .28, 1], nook: 1, men: 14, grass: 2 }, { tile: 2048, split: [.075, .28, 1], nook: 1, men: 24, grass: 3 }];
export class Player {
  constructor() { this.files = new Map(); this.held = new Map(); this.mods = new Map(); this.pipeCache = new Map(); this.tools = new Map(); this.shared = new Map(); this.loaded = 0; this.base = new URL('.', import.meta.url).href; this.errors = []; this.targets = {}; this.stamp = 0; this.hands = new Hands(); this.queue = []; this.spare = new Map(); this.going = []; this.turn = 0; }
  async init(opts = {}) {
    if (!navigator.gpu) throw new Error('This browser has no WebGPU, which the battlefield needs.');
    let adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance', xrCompatible: true }).catch(() => null);
    if (!adapter) adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('This browser gives no graphics adapter for WebGPU.');
    const want = ['texture-compression-astc', 'timestamp-query'].filter(f => adapter.features.has(f) && !(opts.without || []).includes(f));
    const lim = {}; for (const k of ['maxSampledTexturesPerShaderStage', 'maxSamplersPerShaderStage', 'maxStorageBuffersPerShaderStage', 'maxTextureArrayLayers', 'maxBufferSize', 'maxStorageBufferBindingSize', 'maxUniformBufferBindingSize', 'maxTextureDimension2D', 'maxTextureDimension3D']) lim[k] = adapter.limits[k];
    const dev = this.device = await adapter.requestDevice({ requiredFeatures: want, requiredLimits: lim });
    this.features = new Set(want); this.adapter = adapter; this.astc = this.features.has('texture-compression-astc'); dev.lost.then(i => { this.lost = (i.reason ? i.reason + ': ' : '') + (i.message || 'no reason given'); this.onlost && this.onlost(this.lost); });
    dev.onuncapturederror = e => { if (this.errors.length < 40) this.errors.push(e.error.message); console.error('WebGPU: ' + e.error.message); };
    this.depthFormat = 'depth32float'; this.colorFormat = navigator.gpu.getPreferredCanvasFormat() + '-srgb';          // (exactly what the pictures of a Vision Pro's eyes are made of: Safari hands our depth on to them, and one set of programs serves the page and the headset)
    this.samples = opts.samples === 1 ? 1 : 4; this.times = [0, 0, 0]; if (this.features.has('timestamp-query')) { try { this.watch = { set: dev.createQuerySet({ type: 'timestamp', count: 6 }), buf: dev.createBuffer({ size: 48, usage: U.QUERY_RESOLVE | U.COPY_SRC }), read: dev.createBuffer({ size: 48, usage: U.COPY_DST | U.MAP_READ }), busy: false }; } catch (e) { this.watch = null; } }
    [this.index, this.progs, this.code] = await Promise.all([this.get('index.json').then(r => r.json()), this.get('programs.json').then(r => r.json()), this.get('app.wasm').then(r => r.arrayBuffer()).then(b => WebAssembly.compile(b))]);
    this.root = new URL(this.index.root || '.', this.base).href; this.store = null; if (this.index.names && typeof caches !== 'undefined') { try { this.store = await caches.open('battlefield'); this.tidy(); } catch (e) { this.store = null; } }          // (files that stay on the device: named by their contents, so they never grow old)
    this.viewLayout = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.VERTEX | SS.FRAGMENT | SS.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } }, { binding: 1, visibility: SS.VERTEX | SS.FRAGMENT | SS.COMPUTE, buffer: { type: 'read-only-storage' } }] });
    this.viewCpu = new Float32Array(SLOTS * VSIZE / 4); this.viewGpu = dev.createBuffer({ size: SLOTS * VSIZE, usage: U.UNIFORM | U.COPY_DST });
    const plain = (dim, d, v) => { const t = dev.createTexture({ size: [1, 1, d], dimension: dim === '3d' ? '3d' : '2d', format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST }); dev.queue.writeTexture({ texture: t }, new Uint8Array(4 * d).fill(v), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1, d]); return { tex: t, format: 'rgba8unorm' }; };
    this.none = { '-1': plain('2d', 1, 255), '-2': plain('3d', 1, 128), '-3': plain('2d-array', 2, 0) }; this.seen = buffer => dev.createBindGroup({ layout: this.viewLayout, entries: [{ binding: 0, resource: { buffer: this.viewGpu, size: VSIZE } }, { binding: 1, resource: { buffer } }] }); this.viewGroup = this.vg = this.seen(dev.createBuffer({ size: 512, usage: U.STORAGE })); this.zero = dev.createBuffer({ size: 49152, usage: U.STORAGE }); this.zeroVertex = dev.createBuffer({ size: 16 * 65536, usage: U.VERTEX }); this.samplers = new Map();
    this.shadowMaps = {}; this.level = 2; this.shadowMap = this.shadowsFor(LOOK[2]); for (const k of ['shade', 'shade 1', 'shade 2', 'shade 3', 'veil']) this.over(null, k); this.nook = new Nook(this); this.near = new Near(this); await this.near.load(); this.men = new Men(this); await this.men.load(); return this;
  }

  // ------------------------------------------------------------------ files. A network stumbles now and then: every file is asked for up to four times
  async get(f, whole) { let bad; for (const wait of [0, 600, 2000, 5000]) { if (wait) await new Promise(q => setTimeout(q, wait)); try { const r = await fetch(new URL(f, this.base).href, bad ? { cache: 'reload' } : undefined); if (r.ok) return whole ? await whole(r) : r; bad = new Error(`The file ${f.split('/').pop()} is missing on the server (${r.status}).`); if (r.status === 404 && wait) break; } catch (e) { bad = new Error('No connection to the server (' + e.message + ').'); } } throw bad; }
  // the battle program in the casting for which a battle was frozen (most of them: the one that is there from the start)
  async casting(f) { if (!f) return this.code; const all = this.castings = this.castings || new Map(); let p = all.get(f); if (!p) { p = this.get(f).then(r => r.arrayBuffer()).then(b => WebAssembly.compile(b)); all.set(f, p); p.catch(() => all.delete(f)); } return p; }
  // The stream of pictures and shapes is cut into parts; a piece is named by where it starts. A part is laid aside as soon as the last piece that needs it has been taken out.
  part(i) { let p = this.files.get(i); if (!p) { p = this.fetchPart(i).then(b => { this.loaded += b.byteLength; this.onbytes && this.onbytes(this.loaded); return new Uint8Array(b); }); this.files.set(i, p); } return p; }
  async fetchPart(i) {
    const S = this.index.starts, size = (i + 1 < S.length ? S[i + 1] : this.index.bytes) - S[i], name = this.index.names ? this.index.names[i] : 'p' + String(i).padStart(3, '0'), url = new URL('store/' + name + '.bin', this.root).href;
    if (this.store) { try { const r = await this.store.match(url); if (r) { const b = await r.arrayBuffer(); if (b.byteLength === size) return b; await this.store.delete(url); } } catch (e) { /* then from the network */ } }
    const b = await this.get(url, async r => { const x = await r.arrayBuffer(); if (x.byteLength !== size) throw new Error('a part came short'); return x; }); if (this.store) this.store.put(url, new Response(b.slice(0))).catch(() => { this.store = null; }); return b;
  }
  // what an earlier version left behind on the device
  async tidy() { const good = new Set(this.index.names.map(n => new URL('store/' + n + '.bin', this.root).href)); for (const k of await this.store.keys()) if (!good.has(k.url)) await this.store.delete(k); }
  partsOf(d) { const S = this.index.starts, find = o => { let a = 0, b = S.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (S[m] <= o) a = m; else b = m - 1; } return a; }; return [find(d.o), find(d.o + d.z - 1)]; }
  // What comes back belongs to the caller alone (he gives it back with free()). A part that nobody needs any more is given back here.
  async blob(d, how) {
    const [a, b] = this.partsOf(d), H = this.held; for (let i = a; i <= b; i++) H.set(i, (H.get(i) || 0) + 1); let u;
    try { u = await this.unpack(d, how); if (d.f === 'r' && !how && a === b) u = u.slice(); } finally { for (let i = a; i <= b; i++) H.set(i, H.get(i) - 1); }
    if (this.uses) for (let i = a; i <= b; i++) { const n = (this.uses.get(i) || 0) - 1; this.uses.set(i, n); if (n <= 0) { const p = this.files.get(i); this.files.delete(i); if (p && !H.get(i)) p.then(free, () => {}); } } return u;
  }
  // A battle is a few hundred pieces. Only some are unpacked at a time, otherwise a headset would hold everything twice for a moment.
  // If nothing at all moves for forty seconds, the loading is given up (and tried once more by the page).
  async few(jobs, n) {
    let next = 0, bad = null, done = 0, seen = -1, still = 0, watch; const all = Promise.all([...Array(Math.min(n, jobs.length))].map(async () => { while (next < jobs.length && !bad) { try { await jobs[next++](); done++; } catch (e) { bad = bad || e; } } })), stop = new Promise((_, no) => { watch = setInterval(() => { const now = done * 1e10 + this.loaded; if (now !== seen) { seen = now; still = 0; } else if (++still >= 20) { bad = new Error('the loading came to a standstill at ' + done + ' of ' + jobs.length + ' pieces'); no(bad); } }, 2000); });
    try { await Promise.race([all, stop]); } finally { clearInterval(watch); if (bad) for (const [k, e] of this.shared) if (!e.done) this.shared.delete(k); } if (bad) throw bad;
  }
  // Safari hands all this work to another process, one thing after the other, and even its 'asynchronous' programs are translated there while everything else waits. If that process gives no answer for fifteen seconds, Safari ends it, and the graphics are gone.
  // So it is never given more than a little at a time: two programs, twelve million bytes; then we wait until it has caught up. (The headset's picture goes on in between.)
  lane(job) { const run = async () => { this.lanes = (this.lanes || 0) + 1; try { return await job(); } finally { this.lanes--; const next = this.queue.shift(); if (next) next(); } }; if ((this.lanes || 0) < 2) return run(); return new Promise(r => this.queue.push(r)).then(run); }
  async flow(bytes) { this.sent = (this.sent || 0) + bytes; if (this.sent > 12e6 || !bytes) { this.sent = 0; this.tide = this.within(this.device.queue.onSubmittedWorkDone(), 30000); } await this.tide; }
  // what must not hold everything up for ever
  within(p, ms) { return Promise.race([p.then(() => true), new Promise(r => setTimeout(() => r(false), ms))]); }
  async unpack(d, how) {
    const S = this.index.starts, [a, b] = this.partsOf(d), parts = await Promise.all([...Array(b - a + 1)].map((_, i) => this.part(a + i)));
    let z;
    if (a === b) z = parts[0].subarray(d.o - S[a], d.o - S[a] + d.z);
    else { z = new Uint8Array(d.z); let at = 0; parts.forEach((p, i) => { const from = i === 0 ? d.o - S[a] : 0, to = Math.min(p.length, d.o + d.z - S[a + i]); z.set(p.subarray(from, to), at); at += to - from; }); }
    return this.hands.do(z, d.f, d.n, how);
  }

  // ------------------------------------------------------------------ pictures
  // Most pictures of a battle have the same size in the next one. So a picture that is no longer needed is laid aside and written over, not thrown away: Safari lets go of a destroyed one only when its script engine tidies up, and by then several battles can lie in the memory.
  made(d) { const key = [d.format, d.size.join('x'), d.dimension || '2d', d.mipLevelCount || 1, d.usage].join(' '), L = this.spare.get(key); let t = L && L.pop(); if (t) t.again = true; else { t = this.device.createTexture(d); t.kind = key; const m = /astc-(\d+)x(\d+)/.exec(d.format), [w, h, n] = d.size; t.bytes = (m ? Math.ceil(w / m[1]) * Math.ceil(h / m[2]) * 16 : w * h * (BPP[d.format] || 4)) * (n || 1) * (d.mipLevelCount > 1 ? 1.34 : 1); } return t; }
  // Pictures on their way to the eyes may still need what is given up here. WebGPU promises that this does no harm, but Safari leaves it to the driver of the chip, and a chip that reaches for something gone takes the whole graphics with it. So a thing goes only when everything sent so far has been drawn.
  drop(x) { this.going.push(x); if (this.going.length > 1) return; Promise.resolve().then(() => { const L = this.going; this.going = []; this.device.queue.onSubmittedWorkDone().then(() => { for (const y of L) y.destroy(); }, () => {}); }); }
  aside(t) { if (!t.kind) { this.drop(t); return; } const L = this.spare.get(t.kind); if (L) L.push(t); else this.spare.set(t.kind, [t]); }
  // after a battle has taken what it needs: of what is left over, 120 MB are kept for the next one
  tidied() { let room = 120e6; for (const [k, L] of this.spare) { const stay = L.filter(t => (room -= t.bytes) >= 0 || (this.drop(t), room += t.bytes, false)); if (stay.length) this.spare.set(k, stay); else this.spare.delete(k); } }
  async picture(t) {
    const dev = this.device; if (t.none) return null; if (t.rt) return this.canvas(t.id, t.fmt, t.w, t.h, t.d, t.dim, t.mips);
    const key = t.data.o + '|' + t.format; let e = this.shared.get(key); if (e) { e.stamp = this.stamp; return e.p; }
    const make = async () => {
      let data = await this.blob(t.data, t.lean ? { lean: t.lean, w: t.w, h: t.h } : t.steps ? { steps: t.steps, w: t.w, h: t.h } : null); if (data.byteOffset || data.buffer.byteLength !== data.byteLength) data = data.slice();
      if (t.levels) {
        const b = t.block, tex = this.made({ label: t.name, size: [t.w, t.h, t.d], format: t.format, mipLevelCount: t.levels.length, usage: TU.TEXTURE_BINDING | TU.COPY_DST }); let at = 0;
        t.levels.forEach(([w, h], level) => { const bw = Math.ceil(w / b), bh = Math.ceil(h / b); for (let l = 0; l < t.d; l++) { dev.queue.writeTexture({ texture: tex, mipLevel: level, origin: [0, 0, l] }, data, { offset: at, bytesPerRow: bw * 16, rowsPerImage: bh }, [bw * b, bh * b, 1]); at += bw * bh * 16; } }); const all = data.byteLength; free(data); await this.flow(all); return { tex, format: t.format, dim: t.dim };
      }
      const made = this.fresh(t.name, t.format, t.w, t.h, t.d, t.dim, t.mips, data, !!t.split), all = data.byteLength; free(data); await this.flow(all); return made;
    };
    e = { p: make(), stamp: this.stamp }; e.p.then(x => { e.done = true; e.got = x; }, () => { if (this.shared.get(key) === e) this.shared.delete(key); }); this.shared.set(key, e); return e.p;
  }
  fresh(name, format, w, h, d, dim, mips, data, split) {
    const dev = this.device, n = mips ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, tex = this.made({ label: name, size: [w, h, d], dimension: dim === 2 ? '3d' : '2d', format, mipLevelCount: n, usage: TU.TEXTURE_BINDING | TU.COPY_DST | (n > 1 ? TU.RENDER_ATTACHMENT : 0) });
    const e = { tex, format, dim, split, w, h, d, n }; this.fill(e, data); return e;
  }
  fill(e, data) { this.device.queue.writeTexture({ texture: e.tex }, data, { bytesPerRow: e.w * BPP[e.format], rowsPerImage: e.h }, [e.w, e.h, e.d]); if (e.n > 1) this.makeMips(e.tex, e.format, e.dim === 1 ? e.d : 1, e.n); }
  // a picture that is drawn into or computed
  canvas(id, fmt, w, h, d, dim, mips) {
    const three = dim === 2, format = RT[fmt], n = mips && !three ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1; let usage = TU.TEXTURE_BINDING; if (!three) usage |= TU.RENDER_ATTACHMENT; if (format === 'rgba16float' || format === 'rgba8unorm') usage |= TU.STORAGE_BINDING;
    const tex = this.made({ label: 'drawn ' + id, size: [w, h, three ? d : 1], dimension: three ? '3d' : '2d', format, mipLevelCount: n, usage: format === 'depth32float' ? usage : usage | TU.COPY_DST }); if (tex.again && format !== 'depth32float') for (let l = 0; l < n; l++) { const a = Math.max(1, w >> l), b = Math.max(1, h >> l), c = three ? Math.max(1, d >> l) : 1; this.device.queue.writeTexture({ texture: tex, mipLevel: l }, new Uint8Array(a * b * c * BPP[format]), { bytesPerRow: a * BPP[format], rowsPerImage: b }, [a, b, c]); }
    return { tex, format, dim, n, w, h, own: true };
  }
  // every smaller copy of a picture is the mean of four points of the one before
  makeMips(tex, format, layers, mips, into) {
    const dev = this.device; let pipe = this.tools.get('mip' + format);
    if (!pipe) {
      const mod = dev.createShaderModule({ code: `@group(0) @binding(0) var src : texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i : u32) -> @builtin(position) vec4<f32> { let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u)); return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) pos : vec4<f32>) -> @location(0) vec4<f32> { let d = vec2<i32>(textureDimensions(src, 0)) - vec2<i32>(1, 1); let c = vec2<i32>(pos.xy) * 2;
  return 0.25 * (textureLoad(src, min(c, d), 0) + textureLoad(src, min(c + vec2<i32>(1, 0), d), 0) + textureLoad(src, min(c + vec2<i32>(0, 1), d), 0) + textureLoad(src, min(c + vec2<i32>(1, 1), d), 0)); }` });
      const bgl = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.FRAGMENT, texture: { sampleType: 'unfilterable-float', viewDimension: '2d' } }] });
      pipe = { bgl, pipe: dev.createRenderPipeline({ layout: dev.createPipelineLayout({ bindGroupLayouts: [bgl] }), vertex: { module: mod, entryPoint: 'vs' }, fragment: { module: mod, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } }) };
      this.tools.set('mip' + format, pipe);
    }
    let enc = into || dev.createCommandEncoder(), n = 0;
    for (let l = 0; l < layers; l++) for (let m = 1; m < mips; m++) {
      const src = tex.createView({ dimension: '2d', baseMipLevel: m - 1, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 }), dst = tex.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      pass.setPipeline(pipe.pipe); pass.setBindGroup(0, dev.createBindGroup({ layout: pipe.bgl, entries: [{ binding: 0, resource: src }] })); pass.draw(3); pass.end();
      if (!into && ++n % 256 === 0) { dev.queue.submit([enc.finish()]); enc = dev.createCommandEncoder(); }
    }
    if (!into) dev.queue.submit([enc.finish()]);
  }
  // ------------------------------------------------------------------ programs
  patch(code, prog, sig) {
    let head = 'diagnostic(off, derivative_uniformity);\n', k = 0;
    for (const e of sig) {
      const b = prog.binds.find(x => x.b === e[0]); if (!b) continue;
      if (e[1] === 'storage') code = code.replace(new RegExp('(var ' + b.var + ' : texture_storage_\\w+)<[^>]*>'), `$1<${e[2]}, write>`);
      else if (b.kind === 'tex' && e[3] && new RegExp('\\bvar\\s+' + b.var + '\\b').test(code)) {          // The heights of the ground, kept as two halves whose sum is exact. A smoothed read is worked out here from four exact ones: Apple's chips give a smoothed half float back as a half float, and the ground would lie in steps.
        const n = k++, V = b.var, at = (x, y) => `let v${x}${y} = textureLoad(${V}, clamp(i + vec2<i32>(${x}, ${y}), vec2<i32>(0), n - vec2<i32>(1)), 0);`; head += `fn bf_sum${n}(v : vec4<f32>) -> vec4<f32> { return vec4<f32>(v.x + v.y, v.y, v.z, v.w); }\nfn bf_whole${n}(uv : vec2<f32>) -> vec4<f32> { let n = vec2<i32>(textureDimensions(${V}, 0)); let p = uv * vec2<f32>(n) - vec2<f32>(0.5); let f = floor(p); let t = p - f; let i = vec2<i32>(f); ${at(0, 0)} ${at(1, 0)} ${at(0, 1)} ${at(1, 1)} return vec4<f32>(mix(mix(v00.x + v00.y, v10.x + v10.y, t.x), mix(v01.x + v01.y, v11.x + v11.y, t.x), t.y), 0.0, 0.0, 1.0); }\n`;
        const re = new RegExp('texture(SampleLevel|SampleGrad|SampleBias|Sample|Load)\\(\\(' + V + '\\)', 'g'), hits = []; let m; while ((m = re.exec(code))) hits.push([m.index, m[1]]);
        for (const [i, how] of hits.reverse()) { const cuts = []; let j = code.indexOf('(', i), d = 0; for (const from = j; j < code.length; j++) { const c = code[j]; if (c === '(') { if (++d === 1) cuts.push(j + 1); } else if (c === ')') { if (--d === 0) break; } else if (c === ',' && d === 1) cuts.push(j + 1); } const uv = how === 'Load' ? '' : code.slice(cuts[2], cuts[3] ? cuts[3] - 1 : j); code = code.slice(0, i) + (uv ? `bf_whole${n}(${uv})` : `bf_sum${n}(${code.slice(i, j + 1)})`) + code.slice(j + 1); }
      }
    }
    return head + code;
  }
  // where: only where the corners come to lie, without what the pixels would want to know of them (nook.js)
  module(prog, which, sig, where) {
    const key = prog.code[which].o + '|' + JSON.stringify(sig) + (where ? '|where' : ''); let m = this.mods.get(key);
    if (!m) {
      const c = prog.code[which]; m = (c.text ? Promise.resolve(c.text) : this.blob(c).then(b => new TextDecoder().decode(b))).then(text => {          // (a program corrected between two builds brings its text along: fixprog.py)
        let code = this.patch(text, prog, sig); if (which === 1 && prog.name === 'BfShade') { const was = code; code = code.replace(/vec4<f32>\(\s*(\w+\.dark_0)\s*,\s*(\w+)\s*\)/, 'vec4<f32>($1, mix(1.0, $1.z, $2))'); if (code === was) this.errors.push('the shade of the far figures could not be set up'); } if (where) code = whereOnly(code, prog.entries[which]); const mod = this.device.createShaderModule({ label: prog.name + ' ' + prog.mode + ' ' + which, code });
        mod.getCompilationInfo().then(i => { for (const x of i.messages) if (x.type === 'error') this.errors.push(`${prog.name} ${prog.mode}: ${x.message} | ${(code.split('\n')[x.lineNum - 1] || '').trim().slice(0, 160)}`); }); return mod;
      }); this.mods.set(key, m);
    }
    return m;
  }
  // what a program gets for one kind of draw: from the list in the app's memory to a group of bindings, and its kinds (the pipeline has to name them)
  sigOf(B, g) {
    const gp = B.GP, a = B.GO[g], prog = this.progs[gp[a]], n = gp[a + 1] / 4, sig = []; if (prog.ubo) sig.push([0, 'ubo']);
    for (let i = 0; i < n; i++) { const o = a + 2 + i * 4, b = prog.binds.find(x => x.b === gp[o]), kind = gp[o + 1], what = gp[o + 2];
      if (kind === 0) { const t = this.texOf(B, what); sig.push([b.b, t.format === 'depth32float' ? 'unfilterable-float' : 'float', b.dim, !!t.split]); } else if (kind === 1) sig.push([b.b, 'storage', this.texOf(B, what).format, b.dim]); else if (kind === 2) sig.push([b.b, ((what >> 4) & 3) === 0 ? 'non-filtering' : 'filtering']); else sig.push([b.b, b.rw ? 'rw' : 'ro']); }
    return sig;
  }
  texOf(B, what) { return what === -10 ? this.shadowMap : what < 0 ? this.none[what] : B.tex.get(what) || this.none[-1]; }
  layoutOf(prog, sig, compute) {
    const key = prog.code[0].o + '|' + JSON.stringify(sig) + compute; let l = this.tools.get(key); if (l) return l; const entries = [];
    for (const e of sig) { const b = prog.binds.find(x => x.b === e[0]), visibility = compute ? SS.COMPUTE : b.kind !== 'ubo' ? (b.stages.includes('vertex') ? SS.VERTEX : 0) | (b.stages.includes('fragment') ? SS.FRAGMENT : 0) : SS.VERTEX | SS.FRAGMENT;
      if (e[1] === 'ubo') entries.push({ binding: 0, visibility, buffer: { type: 'uniform', hasDynamicOffset: true } }); else if (e[1] === 'storage') entries.push({ binding: e[0], visibility, storageTexture: { access: 'write-only', format: e[2], viewDimension: e[3] } }); else if (b.kind === 'tex') entries.push({ binding: e[0], visibility, texture: { sampleType: e[1], viewDimension: e[2] } });
      else if (b.kind === 'samp') entries.push({ binding: e[0], visibility, sampler: { type: e[1] } }); else entries.push({ binding: e[0], visibility, buffer: { type: e[1] === 'rw' ? 'storage' : 'read-only-storage' } }); }
    l = { bgl: this.device.createBindGroupLayout({ entries }) }; l.pl = this.device.createPipelineLayout({ bindGroupLayouts: [l.bgl, this.viewLayout] }); this.tools.set(key, l); return l;
  }
  sampler(w) { let s = this.samplers.get(w); if (!s) { const A = ['repeat', 'clamp-to-edge', 'mirror-repeat'], f = (w >> 4) & 3, p = f === 0 ? 'nearest' : 'linear'; s = this.device.createSampler({ addressModeU: A[w & 3], addressModeV: A[(w >> 2) & 3], addressModeW: 'clamp-to-edge', magFilter: p, minFilter: p, mipmapFilter: f === 2 ? 'linear' : 'nearest', maxAnisotropy: f === 2 ? Math.max(1, Math.min(4, w >> 6)) : 1 }); this.samplers.set(w, s); } return s; }
  group(B, g) {
    let r = B.groups[g]; if (r) return r; const prog = this.progs[B.GP[B.GO[g]]], compute = prog.entries.length === 1, sig = this.sigOf(B, g), entries = this.entriesOf(B, g, {});
    r = B.groups[g] = { group: this.device.createBindGroup({ layout: this.layoutOf(prog, sig, compute).bgl, entries }), prog, sig, ubo: prog.ubo }; return r;
  }
  // own: rows of numbers of our own in the place of the app's (men.js)
  entriesOf(B, g, own) {
    const gp = B.GP, a = B.GO[g], prog = this.progs[gp[a]], n = gp[a + 1] / 4, entries = [];
    if (prog.ubo) entries.push({ binding: 0, resource: { buffer: own.ubo || B.values, offset: 0, size: prog.size } });
    for (let i = 0; i < n; i++) { const o = a + 2 + i * 4, b = prog.binds.find(x => x.b === gp[o]), kind = gp[o + 1], what = gp[o + 2];
      if (kind < 2) { const t = this.texOf(B, what); (t.views ||= new Map()); const vk = b.dim + (kind === 1 ? gp[o + 3] : ''); let v = t.views.get(vk); if (!v) t.views.set(vk, v = t.tex.createView(kind === 1 ? { dimension: b.dim, baseMipLevel: gp[o + 3], mipLevelCount: 1 } : { dimension: b.dim })); entries.push({ binding: b.b, resource: v }); }
      else if (kind === 2) entries.push({ binding: b.b, resource: this.sampler(what) }); else entries.push({ binding: b.b, resource: { buffer: own[b.name] || (what < 0 ? this.zero : B.buf.get(what) || this.zero) } }); }
    return entries;
  }
  // bare: the same program, but both sides of every surface are drawn (for the finest figures: hair, feathers and the insides of folds)
  pipe(B, p, bare) {
    const kept = bare ? B.bare ||= [] : B.pipes; let e = kept[p]; if (e) return e; const T = B.PT, o = p * 8, prog = this.progs[T[o]], lay = T[o + 1] * 13, stride = B.LT[lay], st = bare ? T[o + 2] & ~3 : T[o + 2], target = T[o + 3], sig = this.sigOf(B, T[o + 4]), at = {}; let off = 0; for (let s = 0; s < 12; s++) { const d = B.LT[lay + 1 + s]; if (d) { at[s] = [off, d]; off += d * 4; } }
    const attrs = prog.attrs.map(([loc, sem]) => at[sem] ? [loc, at[sem][0], at[sem][1]] : [loc, -1, 4]), key = JSON.stringify([T[o], attrs, stride, st, target, sig, this.samples, target === 0 ? this.colorFormat : '']); e = this.pipeCache.get(key);
    if (!e) { e = { pipe: null, zero: attrs.some(a => a[1] < 0), verts: attrs.length > 0, shade: target === 0 && prog.name === 'BfShade', name: prog.name, id: this.pipeCache.size }; e.ready = this.lane(() => this.build(prog, attrs, stride, st, target, sig)).then(x => { e.pipe = x; }); this.pipeCache.set(key, e); }
    kept[p] = e; return e;
  }
  async build(prog, attrs, stride, s, target, sig) {
    const dev = this.device, [vs, fs] = await Promise.all([this.module(prog, 0, sig), this.module(prog, 1, sig)]), here = attrs.filter(a => a[1] >= 0), gone = attrs.filter(a => a[1] < 0), F = ['float32', 'float32x2', 'float32x3', 'float32x4'], buffers = [];
    if (attrs.length) buffers.push({ arrayStride: stride, stepMode: 'vertex', attributes: here.map(a => ({ shaderLocation: a[0], offset: a[1], format: F[a[2] - 1] })) }); if (gone.length) buffers.push({ arrayStride: 16, stepMode: 'instance', attributes: gone.map(a => ({ shaderLocation: a[0], offset: 0, format: 'float32x4' })) });
    const main = target === 0, tgt = [[this.colorFormat, this.depthFormat, this.samples], [null, 'depth32float', 1], ['rgba16float', 'depth32float', 1], ['r16float', null, 1]][target], shade = main && prog.name === 'BfShade', a2c = !shade && (s >> 7) & 1, blend = (s >> 24) & 1, mask = [15, 7, 0, 1][(s >> 22) & 3];
    const d = { label: prog.name + ' ' + prog.mode + ' ' + target, layout: this.layoutOf(prog, sig, false).pl, vertex: { module: vs, entryPoint: prog.entries[0], buffers },
      fragment: { module: fs, entryPoint: prog.entries[1], targets: tgt[0] ? [shade ? { format: tgt[0], writeMask: 8, blend: { color: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'min' } } } : { format: tgt[0], writeMask: main ? mask & 7 : mask, blend: blend ? { color: { srcFactor: BL[(s >> 25) & 7], dstFactor: BL[(s >> 28) & 7], operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } : undefined }] : [] },
      primitive: { topology: 'triangle-list', cullMode: ['none', 'front', 'back'][s & 3], frontFace: target >= 2 ? 'ccw' : 'cw' }, multisample: { count: tgt[2], alphaToCoverageEnabled: !!(main && a2c && tgt[2] > 1) } };
    if (tgt[1]) d.depthStencil = { format: tgt[1], depthWriteEnabled: !!((s >> 2) & 1), depthCompare: ZT[(s >> 3) & 15], depthBias: ((s >> 15) & 127) - 64, depthBiasSlopeScale: (((s >> 8) & 127) - 64) / 4 };
    return dev.createRenderPipelineAsync(d).catch(e => { this.errors.push(d.label + ': ' + e.message); return null; });
  }

  // ------------------------------------------------------------------ a battle
  async open(id, progress, old) {
    const dev = this.device, t0 = performance.now(), get = f => this.get('battles/' + f).then(r => r.json()), [m, about] = await Promise.all([get(id + '.json'), get(id + '.about.json')]); this.stamp++; this.files.clear(); if (!this.hands.all.length && (this.crews = (this.crews || 0) + 1) < 4) this.hands = new Hands();          // (helpers that had stopped get successors)
    if (m.tex.some(t => t.levels) && !this.astc) throw new Error('The graphics of this device cannot read the compressed pictures (ASTC). The headsets can; so can most phones.');
    const B = { id, m, about, tex: new Map(), buf: new Map(), mesh: new Map(), groups: [], pipes: [], frames: 0, where: new Map() }, keys = [...m.tex.filter(t => !t.none && !t.rt).map(t => t.data.o + '|' + t.format), ...m.mesh.flatMap(q => [q.vb.o + '|' + U.VERTEX, q.ib.o + '|' + U.INDEX])];
    for (const k of keys) { const e = this.shared.get(k); if (e) e.stamp = this.stamp; } this.close(old);          // (what both battles use stays; everything else of the old one makes room before the new one comes)
    const need = [m.small, m.statics, ...m.big.map(x => x[1])]; for (const t of m.tex) if (!t.none && !t.rt && !this.shared.has(t.data.o + '|' + t.format)) need.push(t.data); for (const q of m.mesh) { if (!this.shared.has(q.vb.o + '|' + U.VERTEX)) need.push(q.vb); if (!this.shared.has(q.ib.o + '|' + U.INDEX)) need.push(q.ib); } this.uses = new Map(); for (const d of need) { const [a, b] = this.partsOf(d); for (let i = a; i <= b; i++) this.uses.set(i, (this.uses.get(i) || 0) + 1); }
    const pages = Math.ceil((m.base + m.heap + (96 << 20)) / 65536), turn = ++this.turn, room = () => { if (this.land) { const have = this.land.buffer.byteLength / 65536, X = this.last && this.last.X; let top = this.high; if (X) top = Math.max(top, new DataView(this.land.buffer).getUint32(X.heapTop.value, true)); try { if (have < pages) this.land.grow(pages - have); new Uint8Array(this.land.buffer).fill(0, 0, top + 65536); return this.land; } catch (e) { this.land = null; } } for (const maximum of [16384, 12288, 8192]) { try { return new WebAssembly.Memory({ initial: pages, maximum }); } catch (e) { /* a smaller promise may do */ } } return new WebAssembly.Memory({ initial: pages }); }, mem = B.mem = this.land = room(),          // (one memory for all battles: Safari did not give the old ones back, and ended the page after 45 changes of battle. Only what was written is wiped)
      text = (p, n) => new TextDecoder(n > 0 ? 'utf-8' : 'utf-8').decode(new Uint8Array(mem.buffer, p, n)), wide = (p, n) => new TextDecoder('utf-16le').decode(new Uint8Array(mem.buffer, p, n * 2));
    this.last = B; this.high = m.base + m.heap; const env = { memory: mem, fail: (p, n) => { const s = text(p, n); this.errors.push('the battle stopped: ' + s); console.error(s); }, say: (p, n) => console.log(wide(p, n)), num: (k, v) => { if (k >= 0) console.log('#' + k, v); }, now: () => performance.now() };
    B.X = (await WebAssembly.instantiate(await this.casting(m.code), { env })).exports; const u8 = () => new Uint8Array(mem.buffer), jobs = [];
    jobs.push(() => this.blob(m.small).then(d => { if (turn === this.turn) for (const [to, from, n] of m.seg) u8().set(d.subarray(from, from + n), m.base + to); free(d); })); jobs.push(() => this.blob(m.statics).then(d => { if (turn === this.turn) u8().set(d, m.stat); free(d); }));
    for (const [to, p, st] of m.big) jobs.push(() => this.blob(p, st ? { field: st } : null).then(d => { if (turn === this.turn) u8().set(d, m.base + to); free(d); }));
    for (const t of m.tex) jobs.push(() => this.picture(t).then(e => { if (e) B.tex.set(t.id, e); }));
    const shape = (d, usage) => { const key = d.o + '|' + usage; let e = this.shared.get(key); if (!e) { e = { p: this.blob(d).then(a => { const n = (a.length + 3) & ~3, g = dev.createBuffer({ size: Math.max(16, n), usage: usage | U.COPY_DST }); if (n !== a.length) { const w = new Uint8Array(n); w.set(a); free(a); a = w; } if (n) dev.queue.writeBuffer(g, 0, a); free(a); return this.flow(n).then(() => ({ tex: g })); }) }; const mine = e; e.p.then(x => { mine.done = true; mine.got = x; }, () => { if (this.shared.get(key) === mine) this.shared.delete(key); }); this.shared.set(key, e); } e.stamp = this.stamp; return e.p; };
    for (const q of m.mesh) jobs.push(() => Promise.all([shape(q.vb, U.VERTEX), shape(q.ib, U.INDEX)]).then(([a, b]) => B.mesh.set(q.id, { vb: a.tex, ib: b.tex })));
    await this.few(jobs, 6); this.uses = null; progress && progress('programs');
    const dv = new DataView(mem.buffer), top = (m.base + m.heap + 15) & ~15; dv.setUint32(B.X.heapTop.value, top, true); dv.setUint32(B.X.heapBase.value, top, true); dv.setUint32(B.X.heapEnd.value, mem.buffer.byteLength, true); this.look(B); B.X.Wake();
    const n = B.X.Buffers(), T = new Int32Array(mem.buffer, B.Out[40], n * 4); for (let i = 0; i < n; i++) this.row(B, T[i * 4], T[i * 4 + 1], 0, T[i * 4 + 2], T[i * 4 + 2]);
    this.files.clear(); B.ms = performance.now() - t0; return B;
  }
  // the app's memory as numbers (anew when it has grown)
  look(B) { const b = B.mem.buffer; if (B.seen === b) return; B.seen = b; B.In = new Float32Array(b, B.m.in + 16, 64); B.Out = new Int32Array(b, B.m.out + 16, 64); B.Info = new Float32Array(b, B.m.info + 16, 64); }
  row(B, id, addr, lo, hi, size) { B.where.set(id, addr); let g = B.buf.get(id); if (!g || g.size < size) { if (g) { this.drop(g); this.forget(B, 3, id); } g = this.device.createBuffer({ size: Math.max(16, (size + 3) & ~3), usage: U.STORAGE | U.COPY_DST | U.COPY_SRC }); B.buf.set(id, g); lo = 0; hi = size; } const a = lo & ~3, n = Math.min(size, (hi + 3) & ~3) - a; if (n > 0) this.device.queue.writeBuffer(g, a, B.mem.buffer, addr + a, n); }
  forget(B, kind, id) { for (let g = 0; g < B.groups.length; g++) { if (!B.groups[g]) continue; const a = B.GO[g], n = B.GP[a + 1]; for (let i = 0; i < n; i += 4) if ((kind === 3 ? B.GP[a + 3 + i] === 3 : B.GP[a + 3 + i] < 2) && B.GP[a + 4 + i] === id) { B.groups[g] = undefined; break; } } }
  computed(g) { const prog = g.prog, key = 'c' + prog.code[0].o + JSON.stringify(g.sig); let p = this.pipeCache.get(key); if (!p) { p = { pipe: null }; this.pipeCache.set(key, p); p.ready = this.lane(() => this.module(prog, 0, g.sig).then(mod => this.device.createComputePipelineAsync({ label: prog.name + ' ' + prog.mode, layout: this.layoutOf(prog, g.sig, true).pl, compute: { module: mod, entryPoint: prog.entries[0] } }))).then(x => { p.pipe = x; }).catch(e => { this.errors.push(prog.name + ' ' + prog.mode + ': ' + e.message); }); } return p; }
  // every program the battle is known to use, before the first picture is shown (what is computed must not miss its first turn)
  async ready(B) { this.step(B, { eye: B.eye0 || [0, 100, 0], q: [0, 0, 0, 1], scale: 1, fov: 70, aspect: 1.5, near: 0.06, far: 48000 }, 0.001); const all = []; for (let p = 0; p < B.Out[14]; p++) all.push(this.pipe(B, p).ready); for (let g = 0; g < B.Out[12]; g++) if (this.progs[B.GP[B.GO[g]]].entries.length === 1) all.push(this.computed(this.group(B, g)).ready); if (!await this.within(Promise.all(all), 60000)) this.late = 'some drawing programs took more than a minute'; await this.flow(0); this.tidied(); B.jumped = true; }
  close(B) { if (!B) return; this.men.close(B); for (const g of B.buf.values()) this.drop(g); for (const t of B.tex.values()) if (t.own) this.aside(t.tex); for (const m of B.mesh.values()) if (m.own) { this.drop(m.vb); this.drop(m.ib); } if (B.values) this.drop(B.values); for (const [k, e] of this.shared) if (e.stamp !== this.stamp) { this.shared.delete(k); if (e.got) { this.aside(e.got.tex); } else e.p.then(x => { if (x) this.aside(x.tex); }, () => {}); } B.groups.length = B.pipes.length = 0; B.tex.clear(); B.mesh.clear(); B.buf.clear(); }

  // ------------------------------------------------------------------ one step of the battle. v: eye, q (which way), scale, fov, aspect, near, far; lens: both eyes' lenses of a headset
  step(B, v, dt) {
    const dev = this.device, X = B.X; this.look(B); const I = B.In; I[0] = dt; I[1] = v.eye[0]; I[2] = v.eye[1]; I[3] = v.eye[2]; I[4] = v.q[0]; I[5] = v.q[1]; I[6] = v.q[2]; I[7] = v.q[3]; I[8] = v.scale; I[9] = v.fov; I[10] = v.aspect; I[11] = v.near; I[12] = v.far; I[13] = v.lens ? 1 : 0; if (v.lens) { I.set(v.lens[0], 14); I.set(v.lens[1], 30); } I[46] = B.speaking ? 1 : 0; if (B.jumped || (B.missed && !B.waiting)) { I[47] = 1; B.jumped = B.missed = false; } B.waiting = false;
    const t0 = performance.now(); X.Tick(); B.tick = performance.now() - t0; this.look(B); const o = B.Out, b = B.mem.buffer, i32 = (a, n) => new Int32Array(b, a, n);
    B.D = i32(o[1], o[2] * 8); B.C = i32(o[3], o[4] * 12); B.GP = i32(o[9], o[10]); B.GO = i32(o[11], o[12]); B.PT = i32(o[13], o[14] * 8); B.LT = i32(o[15], o[16] * 13); B.PF = new Float32Array(b, o[17], 40 * 16); const up = i32(o[7], o[8] * 16);
    for (let k = 0; k < o[8]; k++) { const a = k * 16;
      if (up[a] === 1) this.row(B, up[a + 1], up[a + 2], up[a + 3], up[a + 4], up[a + 5]);
      else if (up[a] === 2) { let m = B.mesh.get(up[a + 1]); const nv = up[a + 3], ni = up[a + 5] * 4; if (!m || !m.own || m.vb.size < nv || m.ib.size < ni) { if (m && m.own) { this.drop(m.vb); this.drop(m.ib); } m = { own: true, vb: dev.createBuffer({ size: Math.max(256, (nv * 1.4 | 0) + 3 & ~3), usage: U.VERTEX | U.COPY_DST }), ib: dev.createBuffer({ size: Math.max(256, (ni * 1.4 | 0) + 3 & ~3), usage: U.INDEX | U.COPY_DST }) }; B.mesh.set(up[a + 1], m); } dev.queue.writeBuffer(m.vb, 0, b, up[a + 2], nv); dev.queue.writeBuffer(m.ib, 0, b, up[a + 4], ni); }
      else { const [id, addr, n, w, h, d, dim, fmt, mips, linear] = up.subarray(a + 1, a + 11); let e = B.tex.get(id);
        if (fmt >= 100) { if (!e || e.w !== w || e.h !== h) { if (e && e.own) this.aside(e.tex); B.tex.set(id, this.canvas(id, fmt, w, h, d, dim, mips)); this.forget(B, 0, id); } continue; } if (!addr) continue;
        let data = new Uint8Array(b, addr, n), f = TF[fmt][0]; if (f === 'rgba8unorm' && !linear) f = 'rgba8unorm-srgb'; if (fmt === 18) data = new Uint8Array(halves(new Float32Array(b, addr, n / 4)).buffer);
        if (e && e.own && e.w === w && e.h === h && e.d === d && e.format === f) this.fill(e, data); else { if (e && e.own) this.aside(e.tex); e = this.fresh('made ' + id, f, w, h, d, dim, mips, data, fmt === 18); e.own = true; B.tex.set(id, e); this.forget(B, 0, id); } } }
    const n = o[6]; if (!B.values || B.values.size < n) { if (B.values) this.drop(B.values); B.values = dev.createBuffer({ size: Math.max(1 << 20, Math.ceil(n * 1.5 / 65536) * 65536), usage: U.UNIFORM | U.COPY_DST }); B.groups.length = 0; } if (n) dev.queue.writeBuffer(B.values, 0, b, o[5], n);
  }
  view(slot, v) { const a = this.viewCpu, o = slot * VSIZE / 4; for (const k in v) { const x = v[k]; a.set(x, o + VIEW[k]); } }

  // The sun's shadows as the engine draws them: two to four tiles of one picture, each round a sphere that holds a slice of what a headset sees.
  shadowsFor(K) { const key = K.tile + 'x' + K.split.length, h = K.split.length > 2 ? 2 : 1; return this.shadowMaps[key] ||= { tex: this.device.createTexture({ label: 'shadows ' + key, size: [K.tile * 2, K.tile * h], format: 'depth32float', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT }), format: 'depth32float' }; }
  cascades(S, eye, ahead) {
    const sc = S, { tile, split } = sc.look, n = split.length, aw = tile * 2, ah = tile * (n > 2 ? 2 : 1), reach = Math.min(Math.max(90, sc.scale * 7), 2500) * 0.6;
    const sun = sc.sun, z = V3.mul(sun, -1), x = V3.norm(V3.cross([0, 1, 0], z)), y = V3.cross(z, x), q = Math.tan(52.5 * Math.PI / 180) ** 2 + Math.tan(50 * Math.PI / 180) ** 2;
    const Um = [0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1]; let before = 0.1; const out = { L: [], mats: [], balls: [], bias: [], at: [], tile, n };
    for (let i = 0; i < n; i++) {
      const far = reach * split[i], m = Math.min(far, (far + before) * (1 + q) / 2), R = Math.sqrt((far - m) ** 2 + far * far * q), c = V3.add(eye, V3.mul(ahead, m)), step = 2 * R / tile; before = far;
      const g = V3.sub(V3.sub(c, V3.mul(x, M4.mod(V3.dot(c, x), step))), V3.mul(y, M4.mod(V3.dot(c, y), step)));
      const L = [x[0] / R, x[1] / R, x[2] / R, -V3.dot(x, g) / R, y[0] / R, y[1] / R, y[2] / R, -V3.dot(y, g) / R, -z[0] / 600, -z[1] / 600, -z[2] / 600, V3.dot(z, g) / 600 + 0.5, 0, 0, 0, 1];
      const at = [(i % 2) * tile, Math.floor(i / 2) * tile], A = [tile / aw, 0, 0, at[0] / aw, 0, tile / ah, 0, at[1] / ah, 0, 0, 1, 0, 0, 0, 0, 1];
      out.L.push(L); out.mats.push(M4.mul(A, M4.mul(Um, L))); out.balls.push([c[0], c[1], c[2], R * R]); out.bias.push([-2.5 * step, -2.5 * step, 0, 0]); out.at.push(at);
    }
    const none = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
    while (out.mats.length < 5) out.mats.push(none); while (out.balls.length < 4) out.balls.push([0, 0, 0, 0]);
    const far2 = reach * reach, border = 0.2, k0 = 1 / (far2 - (1 - border) ** 2 * far2);
    out.flat = out.mats.flat(); out.params = [sc.shadows ? 0.92 : 0, 0, k0, -((1 - border) ** 2) * far2 * k0]; out.radii = out.balls.map(b => b[3]); out.size = [1 / aw, 1 / ah, aw, ah]; out.soft = [1, n - 1, 2 / tile, 0.014];
    return out;
  }

  // How long the chip itself works on the shadows and on each eye, where the browser tells it: looked at now and then, in thousandths of a second
  timed() {
    const W = this.watch; W.busy = true; Promise.resolve().then(() => W.read.mapAsync(GPUMapMode.READ)).then(() => { const t = new BigUint64Array(W.read.getMappedRange().slice(0)); W.read.unmap(); for (let k = 0; k + W.from < 3; k++) { const i = k + W.from, d = Number(t[2 * k + 1] - t[2 * k]) / 1e6; if (t[2 * k] && d >= 0 && d < 1000) this.times[i] = this.times[i] ? this.times[i] * .7 + d * .3 : d; } W.busy = false; }, () => { this.watch = null; });
  }
  // The pictures of a frame. views: [{ V, P (as OpenGL has it), eye, color: a view the finished picture goes to, w, h }]; head: { eye, ahead } of the middle between the eyes.
  draw(B, views, head, opts = {}) {
    const dev = this.device, o = B.Out, info = B.Info, T = (B.clock = (B.clock || 60) + (opts.dt || 0)), time = [T / 20, T, T * 2, T * 3], S = { scale: B.In[8], sun: [info[26], info[27], info[28]], shadows: o[28] > 0, look: LOOK[this.level] || LOOK[2] }, cas = this.cascades(S, head.eye, head.ahead); let slot = 0; const enc = dev.createCommandEncoder(), I = this.viewCpu; I.fill(0);
    const common = { time, shadow: cas.flat, ball0: cas.balls[0], ball1: cas.balls[1], ball2: cas.balls[2], ball3: cas.balls[3], radii: cas.radii, mapSize: cas.size, params: cas.params }; B.frames++; const clocked = this.watch && !this.watch.busy && B.frames % 30 === 0 && !opts.black, stamps = i => (clocked && i < 3 ? { timestampWrites: { querySet: this.watch.set, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } } : {}); let shaded = false;
    const map = this.shadowsFor(S.look); if (map !== this.shadowMap) this.shadowMap = map; if (B.shadowed !== map) { this.forget(B, 0, -10); B.shadowed = map; this.cast = 1; }
    // 1. what is computed (light in the air, sparks and dust) and the pictures beside the main one (the mirror in the water)
    const first = slot++; this.view(first, { ...common, eye: head.eye, soft: cas.soft }); let mirror = 0;
    for (let k = 0; k < o[4]; k++) { const c = B.C.subarray(k * 12, k * 12 + 12);
      if (c[0] === 0) { const g = this.group(B, c[6]), p = this.computed(g); if (!p.pipe) { B.waiting = B.missed = true; continue; } const pass = enc.beginComputePass(); pass.setPipeline(p.pipe); pass.setBindGroup(0, g.group, g.ubo ? [c[5]] : []); pass.setBindGroup(1, this.viewGroup, [first * VSIZE]); pass.dispatchWorkgroups(c[2], c[3], c[4]); pass.end(); continue; }
      if (c[0] === 2) { const t = B.tex.get(c[1]); if (t && t.n > 1) this.makeMips(t.tex, t.format, 1, t.n, enc); continue; }
      const color = B.tex.get(c[1]), depth = c[2] ? B.tex.get(c[2]) : null, f = c[7], V = Array.from(B.PF.subarray(f, f + 16)), P = M4.gpu(Array.from(B.PF.subarray(f + 16, f + 32))); if (!color || slot >= SLOTS - 5) continue; for (let r = 0; r < 4; r++) P[4 + r] *= -1; const s = slot++; mirror++;
      this.view(s, { ...common, VP: M4.mul(P, V), V, P, eye: head.eye, screen: [c[5], c[6], 1 + 1 / c[5], 1 + 1 / c[6]], lens: [-1, B.In[11], B.In[12], 1 / B.In[12]], soft: cas.soft });
      const d = { colorAttachments: [{ view: color.tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }), clearValue: [B.PF[f + 32], B.PF[f + 33], B.PF[f + 34], 1], loadOp: 'clear', storeOp: 'store' }] }; if (depth) d.depthStencilAttachment = { view: depth.tex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' };
      const pass = enc.beginRenderPass(d); this.run(pass, B, s, c[3], c[4]); pass.end(); if (c[8] && color.n > 1) this.makeMips(color.tex, color.format, 1, color.n, enc); }
    this.near.point = 2 / (views[0].P[5] * views[0].h); this.near.prepare(B, head, enc, first, S.look.grass, views); this.men.prepare(B, head.eye, S.look.men);
    // 2. the shadow maps
    // (Where nothing near throws a shadow the picture is wiped once: the shadow of the ship one has just left does not stay on the beach.)
    if (S.shadows && (o[19] || this.cast)) { const at = slot; this.cast = o[19]; for (let i = 0; i < cas.n; i++) this.view(slot++, { time, VP: cas.L[i], bias: cas.bias[i], eye: head.eye, light: S.sun, soft: [1, 0, 0, 0] });
      shaded = true; const pass = enc.beginRenderPass({ colorAttachments: [], ...stamps(0), depthStencilAttachment: { view: this.shadowMap.tex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      for (let i = 0; i < cas.n; i++) { pass.setViewport(cas.at[i][0], cas.at[i][1], cas.tile, cas.tile, 0, 1); pass.setScissorRect(cas.at[i][0], cas.at[i][1], cas.tile, cas.tile); this.run(pass, B, at + i, o[18], o[19]); } pass.end(); }
    this.near.shine(enc);
    // 3. the picture, once for each eye
    const msaa = this.samples > 1;
    views.forEach((v, e) => {
      cas.params[1] = this.near.now ? 1 : 0; const P = M4.gpu(v.P), n = v.P[11] / (v.P[10] - 1), f = v.P[11] / (v.P[10] + 1), s = slot++; this.view(s, { ...common, VP: M4.mul(P, v.V), V: v.V, P, eye: v.eye, screen: [v.w, v.h, 1 + 1 / v.w, 1 + 1 / v.h], lens: [-1, n, f, 1 / f], soft: cas.soft });
      const tw = v.tw || v.w, th = v.th || v.h, passing = TU.RENDER_ATTACHMENT | (TU.TRANSIENT_ATTACHMENT || 0), color = msaa ? this.sized('c' + this.colorFormat, tw, th, () => dev.createTexture({ size: [tw, th], format: this.colorFormat, sampleCount: this.samples, usage: passing })) : null, depth = this.sized('d', tw, th, () => dev.createTexture({ size: [tw, th], format: this.depthFormat, sampleCount: this.samples, usage: passing }));          // (the eyes are drawn one after the other: they share the working pictures, which on Apple's chips take no memory at all if the browser says so)
      if (this.nook.on && S.look.nook && S.scale < 12 && !opts.black) { const q = this.nook.draw(enc, B, e, v, P, s, S.scale); this.vg = q.group || (q.group = this.seen(q.out)); }
      const pass = enc.beginRenderPass({ ...stamps(1 + e), colorAttachments: [msaa ? { view: color.createView(), resolveTarget: v.color, clearValue: [0.02, 0.02, 0.03, 1], loadOp: 'clear', storeOp: 'discard' } : { view: v.color, clearValue: [0.02, 0.02, 0.03, 1], loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
      if (v.port) pass.setViewport(v.port[0], v.port[1], v.port[2], v.port[3], 0, 1); if (!opts.black) this.run(pass, B, s, o[20], o[21] + o[22] + o[23], true); if (opts.extra) opts.extra(pass, v, e); if (opts.veil) this.over(pass, 'veil'); pass.end(); this.vg = this.viewGroup;
    });
    if (clocked) { const W = this.watch; for (const [i, n] of shaded ? [[0, 2 + 2 * views.length]] : [[2, 2 * views.length]]) enc.resolveQuerySet(W.set, i, Math.min(n, 6 - i), W.buf, 0); enc.copyBufferToBuffer(W.buf, 0, W.read, 0, 48); W.from = shaded ? 0 : 1; this.timed(); } dev.queue.writeBuffer(this.viewGpu, 0, I); return enc;
  }
  run(pass, B, slot, from, n, eye) {
    const fine = eye && this.men.swap; let meadow = !eye, last = null, vb = null, ib = null, grp = -1, off = -1, shade = false; const D = B.D, need = this.zeroVertex; pass.setBindGroup(1, this.vg, [slot * VSIZE]);
    for (let k = from; k < from + n; k++) { const a = k * 8, P = this.pipe(B, D[a]); if (!meadow && P.name === 'BfTerrain') { meadow = true; if (this.near.draw(pass, slot)) { last = vb = ib = null; grp = -1; } } if (!P.pipe) { B.waiting = true; continue; } const m = B.mesh.get(D[a + 3]); if (!m) continue; if (P.shade) shade = true; else if (shade) { shade = false; this.shade(pass, B); last = vb = ib = null; grp = -1; pass.setBindGroup(1, this.vg, [slot * VSIZE]); }
      if (P !== last) { pass.setPipeline(P.pipe); last = P; vb = null; if (P.zero) pass.setVertexBuffer(1, need); } if (fine) { const w = fine.get(k); if (w) { this.men.draw(pass, w, m, D[a + 4], D[a + 5], P.pipe); last = vb = ib = null; grp = -1; continue; } } if (D[a + 1] !== grp || D[a + 2] !== off) { const g = this.group(B, D[a + 1]); pass.setBindGroup(0, g.group, g.ubo ? [D[a + 2]] : []); grp = D[a + 1]; off = D[a + 2]; }
      if (P.verts && m.vb !== vb) { pass.setVertexBuffer(0, m.vb); vb = m.vb; } if (m.ib !== ib) { pass.setIndexBuffer(m.ib, 'uint32'); ib = m.ib; } pass.drawIndexed(D[a + 5], P.zero ? Math.min(D[a + 6], 65536) : D[a + 6], D[a + 4], 0, 0); }
    if (shade) this.shade(pass, B);
  }
  // What the far figures take from the light. It was gathered in the fourth channel, where only the darkest counts, so no place is darkened twice, however close the men stand. Shade is lit by the sky alone:
  // under a low sun it is bluer than the ground around it, so green gives way a second time and red a third.
  shade(pass, B) { const y = Math.max(0, Math.min(1, B.Info[27] / .75)), red = .6 + .33 * y * y * (3 - 2 * y); if (red > .9) { this.over(pass, 'shade'); return; } const q = (1 - Math.sqrt(red)) / .4; pass.setBlendConstant([0, 0, 0, q]); this.over(pass, 'shade 1'); this.over(pass, 'shade 2'); this.over(pass, 'shade 3'); }
  // A stroke over the whole picture: the shade just told of, or the 'veil', a depth for what has none (the sky). To a headset a depth of nought is a hole in the picture.
  over(pass, kind) {
    const key = 'over ' + kind + this.colorFormat + this.samples; let p = this.tools.get(key);
    if (!p) {
      const veil = kind === 'veil', mod = this.device.createShaderModule({ code: `@vertex fn vs(@builtin(vertex_index) i : u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, ${veil ? '0.0000001' : '0.5'}, 1.0); } @fragment fn fs() -> @location(0) vec4<f32> { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }` });
      p = this.device.createRenderPipeline({ label: kind, layout: 'auto', vertex: { module: mod, entryPoint: 'vs' }, fragment: { module: mod, entryPoint: 'fs', targets: [veil ? { format: this.colorFormat, writeMask: 0 } : { format: this.colorFormat, writeMask: kind === 'shade 2' ? 3 : kind === 'shade 3' ? 9 : 15, blend: { color: { srcFactor: 'zero', dstFactor: 'dst-alpha', operation: 'add' }, alpha: kind === 'shade 1' ? { srcFactor: 'one-minus-constant', dstFactor: 'constant', operation: 'add' } : { srcFactor: 'one', dstFactor: 'zero', operation: 'add' } } }] }, primitive: { topology: 'triangle-list' }, depthStencil: { format: this.depthFormat, depthWriteEnabled: veil, depthCompare: veil ? 'greater' : 'always' }, multisample: { count: this.samples } }); this.tools.set(key, p);
    }
    if (pass) { pass.setPipeline(p); pass.draw(3); }
  }
  // between two battles: darkness and what 'extra' draws (the board with the state of loading)
  empty(views, extra) {
    const dev = this.device, enc = dev.createCommandEncoder(), msaa = this.samples > 1; views.forEach((v, e) => { const tw = v.tw || v.w, th = v.th || v.h, color = msaa ? this.sized('c' + this.colorFormat, tw, th, () => dev.createTexture({ size: [tw, th], format: this.colorFormat, sampleCount: this.samples, usage: TU.RENDER_ATTACHMENT | (TU.TRANSIENT_ATTACHMENT || 0) })) : null, depth = this.sized('d', tw, th, () => dev.createTexture({ size: [tw, th], format: this.depthFormat, sampleCount: this.samples, usage: TU.RENDER_ATTACHMENT | (TU.TRANSIENT_ATTACHMENT || 0) }));
      const dark = [.012, .011, .010, 1], pass = enc.beginRenderPass({ colorAttachments: [msaa ? { view: color.createView(), resolveTarget: v.color, clearValue: dark, loadOp: 'clear', storeOp: 'discard' } : { view: v.color, clearValue: dark, loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } }); if (v.port) pass.setViewport(v.port[0], v.port[1], v.port[2], v.port[3], 0, 1); extra(pass, v, e); this.over(pass, 'veil'); pass.end(); }); return enc;
  }
  sized(key, w, h, make) { let t = this.targets[key]; if (!t || t.width !== w || t.height !== h) { if (t) this.drop(t); t = this.targets[key] = make(); } return t; }

  // the bytes of a finished picture (for tests and for saving a still)
  async pixels(tex, w, h) {
    const dev = this.device, row = Math.ceil(w * 4 / 256) * 256, buf = dev.createBuffer({ size: row * h, usage: U.COPY_DST | U.MAP_READ });
    const enc = dev.createCommandEncoder(); enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row, rowsPerImage: h }, [w, h]); dev.queue.submit([enc.finish()]); await buf.mapAsync(GPUMapMode.READ);
    const a = new Uint8Array(buf.getMappedRange()), out = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) out.set(a.subarray(y * row, y * row + w * 4), y * w * 4); buf.unmap(); buf.destroy();
    if (tex.format.startsWith('bgra')) for (let i = 0; i < out.length; i += 4) { const r = out[i]; out[i] = out[i + 2]; out[i + 2] = r; } for (let i = 3; i < out.length; i += 4) out[i] = 255; return out;
  }

  // ------------------------------------------------------------------ from a finished picture to the screen or the headset
  blit(enc, src, dst, dstFormat, viewport, load) {
    const dev = this.device, encode = !(dstFormat.endsWith('-srgb') || dstFormat.includes('float')), key = 'blit' + dstFormat; let p = this.tools.get(key);
    if (!p) {
      const mod = dev.createShaderModule({ code: `@group(0) @binding(0) var src : texture_2d<f32>; @group(0) @binding(1) var smp : sampler;
struct O { @builtin(position) p : vec4<f32>, @location(0) uv : vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i : u32) -> O { let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u)); var o : O; o.p = vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2<f32>(p.x, 1.0 - p.y); return o; }
@fragment fn fs(i : O) -> @location(0) vec4<f32> { let c = textureSampleLevel(src, smp, i.uv, 0.0).rgb; ${encode ? 'let lo = c * 12.92; let hi = 1.055 * pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055; return vec4<f32>(select(hi, lo, c <= vec3<f32>(0.0031308)), 1.0);' : 'return vec4<f32>(c, 1.0);'} }` });
      p = { pipe: dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs' }, fragment: { module: mod, entryPoint: 'fs', targets: [{ format: dstFormat }] }, primitive: { topology: 'triangle-list' } }), smp: dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }) };
      this.tools.set(key, p);
    }
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    if (viewport) pass.setViewport(viewport[0], viewport[1], viewport[2], viewport[3], 0, 1);
    pass.setPipeline(p.pipe); pass.setBindGroup(0, dev.createBindGroup({ layout: p.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: src }, { binding: 1, resource: p.smp }] })); pass.draw(3); pass.end();
  }
}
