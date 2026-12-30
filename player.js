// Hastings XR in the browser: the app's own scene code (C#, carried over to WebAssembly) works out every frame; this player carries its lists out on the chip.
// app.wasm gives: which picture, shape or row of numbers has changed; what to compute; what to draw with which program, values and pictures.
'use strict';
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
// a float as the 16 bits of a half float (values here are exact in both)
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112; let m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return s; m = (m | 0x800000) >>> (1 - e); return s | ((m + 0x1000) >>> 13); }
  if (e >= 31) return s | 0x7c00;
  return (s | (e << 10) | (m >>> 13)) + ((m >>> 12) & 1);
}


// where the values of an eye or a pass lie in their block (lib.py writes the same order into every program), in numbers of four bytes
const VIEW = { VP: 0, V: 16, P: 32, eye: 48, screen: 52, lens: 56, time: 60, bias: 64, light: 68, soft: 72, shadow: 76, ball0: 156, ball1: 160, ball2: 164, ball3: 168, radii: 172, mapSize: 176, params: 180 }, VSIZE = 768, SLOTS = 16;
const ZT = ['always', 'never', 'greater', 'equal', 'greater-equal', 'less', 'not-equal', 'less-equal', 'always'], BL = ['one', 'zero', 'src-alpha', 'one-minus-src-alpha', 'dst', 'src', 'one-minus-src', 'dst-alpha'];
const RT = { 100: 'rgba8unorm', 101: 'depth32float', 102: 'rgba16float', 122: 'rgba16float', 113: 'rg16float', 115: 'r16float', 116: 'r8unorm' }, TF = { 4: ['rgba8unorm', 4], 17: ['rgba16float', 8], 15: ['r16float', 2], 16: ['rg16float', 4], 63: ['r8unorm', 1], 62: ['rg8unorm', 2], 1: ['r8unorm', 1], 18: ['rg16float', 4] };
const BPP = { 'rgba8unorm': 4, 'rgba8unorm-srgb': 4, 'r8unorm': 1, 'rg8unorm': 2, 'r16float': 2, 'rg16float': 4, 'rgba16float': 8 };

export class Player {
  constructor() { this.files = new Map(); this.mods = new Map(); this.pipeCache = new Map(); this.tools = new Map(); this.shared = new Map(); this.loaded = 0; this.base = new URL('.', import.meta.url).href; this.errors = []; this.targets = {}; this.stamp = 0; }
  async init(opts = {}) {
    if (!navigator.gpu) throw new Error('This browser has no WebGPU, which the battlefield needs.');
    let adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance', xrCompatible: true }).catch(() => null);
    if (!adapter) adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('This browser gives no graphics adapter for WebGPU.');
    const want = ['depth32float-stencil8', 'texture-compression-astc'].filter(f => adapter.features.has(f) && !(opts.without || []).includes(f));
    const lim = {}; for (const k of ['maxSampledTexturesPerShaderStage', 'maxSamplersPerShaderStage', 'maxStorageBuffersPerShaderStage', 'maxTextureArrayLayers', 'maxBufferSize', 'maxStorageBufferBindingSize', 'maxUniformBufferBindingSize', 'maxTextureDimension2D', 'maxTextureDimension3D']) lim[k] = adapter.limits[k];
    const dev = this.device = await adapter.requestDevice({ requiredFeatures: want, requiredLimits: lim });
    this.features = new Set(want); this.adapter = adapter; this.astc = this.features.has('texture-compression-astc'); dev.lost.then(i => { this.lost = i.message || 'lost'; });
    dev.onuncapturederror = e => { if (this.errors.length < 40) this.errors.push(e.error.message); console.error('WebGPU: ' + e.error.message); };
    this.depthFormat = this.features.has('depth32float-stencil8') ? 'depth32float-stencil8' : 'depth24plus-stencil8'; this.colorFormat = 'rgba8unorm-srgb'; this.samples = opts.samples === 1 ? 1 : 4;
    const get = f => fetch(this.base + f).then(r => { if (!r.ok) throw new Error('The file ' + f + ' is missing on the server.'); return r; });
    [this.index, this.progs, this.code] = await Promise.all([get('index.json').then(r => r.json()), get('programs.json').then(r => r.json()), get('app.wasm').then(r => r.arrayBuffer()).then(b => WebAssembly.compile(b))]);
    this.viewLayout = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.VERTEX | SS.FRAGMENT | SS.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } }] });
    this.viewCpu = new Float32Array(SLOTS * VSIZE / 4); this.viewGpu = dev.createBuffer({ size: SLOTS * VSIZE, usage: U.UNIFORM | U.COPY_DST }); this.viewGroup = dev.createBindGroup({ layout: this.viewLayout, entries: [{ binding: 0, resource: { buffer: this.viewGpu, size: VSIZE } }] });
    const plain = (dim, d, v) => { const t = dev.createTexture({ size: [1, 1, d], dimension: dim === '3d' ? '3d' : '2d', format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST }); dev.queue.writeTexture({ texture: t }, new Uint8Array(4 * d).fill(v), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1, d]); return { tex: t, format: 'rgba8unorm' }; };
    this.none = { '-1': plain('2d', 1, 255), '-2': plain('3d', 1, 128), '-3': plain('2d-array', 2, 0) }; this.zero = dev.createBuffer({ size: 49152, usage: U.STORAGE }); this.zeroVertex = dev.createBuffer({ size: 16 * 65536, usage: U.VERTEX }); this.samplers = new Map();
    this.shadowMap = { tex: dev.createTexture({ size: [2048, 1024], format: 'depth32float', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT }), format: 'depth32float' }; return this;
  }

  // ------------------------------------------------------------------ files: one stream cut into parts; a piece is named by where it starts
  part(i) { let p = this.files.get(i); if (!p) { p = fetch(`${this.base}store/p${String(i).padStart(3, '0')}.bin`).then(r => { if (!r.ok) throw new Error('A file of the test is missing on the server (part ' + i + ').'); return r.arrayBuffer(); }).then(b => { this.loaded += b.byteLength; this.onbytes && this.onbytes(this.loaded); return new Uint8Array(b); }); this.files.set(i, p); } return p; }
  async blob(d) {
    const S = this.index.starts, find = o => { let a = 0, b = S.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (S[m] <= o) a = m; else b = m - 1; } return a; }, a = find(d.o), b = find(d.o + d.z - 1), parts = await Promise.all([...Array(b - a + 1)].map((_, i) => this.part(a + i)));
    let z;
    if (a === b) z = parts[0].subarray(d.o - S[a], d.o - S[a] + d.z);
    else { z = new Uint8Array(d.z); let at = 0; parts.forEach((p, i) => { const from = i === 0 ? d.o - S[a] : 0, to = Math.min(p.length, d.o + d.z - S[a + i]); z.set(p.subarray(from, to), at); at += to - from; }); }
    if (d.f === 'r') return z;
    const out = new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if (out.length !== d.n) throw new Error('A file of the test is damaged (' + out.length + ' bytes instead of ' + d.n + ').');
    if (d.f === '') return out;
    const k = d.f === 'd4' ? 4 : Number(d.f.slice(1)), n = Math.floor(out.length / k), res = new Uint8Array(out.length);       // byte planes back into numbers
    for (let j = 0; j < k; j++) { const src = out.subarray(j * n, (j + 1) * n); for (let i = 0, o = j; i < n; i++, o += k) res[o] = src[i]; }
    res.set(out.subarray(n * k), n * k);
    if (d.f === 'd4') for (let i = 4; i < res.length; i++) res[i] = (res[i] + res[i - 4]) & 255;
    return res;
  }
  // a height field kept as whole steps, each less what its neighbours foretell: back to numbers
  static unstep(z, w, h, { step, v0 }) { const u = new Int32Array(w * h), out = new Float32Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const r = (z[i] >>> 1) ^ -(z[i] & 1), p = (x ? u[i - 1] : 0) + (y ? u[i - w] : 0) - (x && y ? u[i - w - 1] : 0); u[i] = r + p; out[i] = (u[i] + v0) * step; } return out; }
  static halves(a) { let m = 1e-6; for (let i = 0; i < a.length; i += 7) m = Math.max(m, Math.abs(a[i])); const q = Math.max(2 ** Math.ceil(Math.log2(m / 1500)), 2 ** -6), o = new Uint16Array(a.length * 2); for (let i = 0; i < a.length; i++) { const hi = Math.round(a[i] / q) * q; o[i * 2] = half(hi); o[i * 2 + 1] = half(a[i] - hi); } return o; }

  // ------------------------------------------------------------------ pictures
  async picture(t) {
    const dev = this.device; if (t.none) return null; if (t.rt) return this.canvas(t.id, t.fmt, t.w, t.h, t.d, t.dim, t.mips);
    const key = t.data.o + '|' + t.format; let e = this.shared.get(key); if (e) { e.stamp = this.stamp; return e.p; }
    const make = async () => {
      let data = await this.blob(t.data); if (data.byteOffset || data.buffer.byteLength !== data.byteLength) data = data.slice();
      if (t.levels) {
        const b = t.block, tex = dev.createTexture({ label: t.name, size: [t.w, t.h, t.d], format: t.format, mipLevelCount: t.levels.length, usage: TU.TEXTURE_BINDING | TU.COPY_DST }); let at = 0;
        t.levels.forEach(([w, h], level) => { const bw = Math.ceil(w / b), bh = Math.ceil(h / b); for (let l = 0; l < t.d; l++) { dev.queue.writeTexture({ texture: tex, mipLevel: level, origin: [0, 0, l] }, data, { offset: at, bytesPerRow: bw * 16, rowsPerImage: bh }, [bw * b, bh * b, 1]); at += bw * bh * 16; } }); return { tex, format: t.format, dim: t.dim };
      }
      if (t.lean) { const w = t.w, h = t.h, z = new Uint16Array(data.buffer), out = new Uint16Array(w * h * 2); for (let c = 0; c < 2; c++) { const row = new Int32Array(w), base = c * w * h; for (let y = 0, i = 0; y < h; y++) { let left = 0, corner = 0; for (let x = 0; x < w; x++, i++) { const k = z[base + i], up = row[x]; left = ((k >>> 1) ^ -(k & 1)) + left + up - corner; corner = up; row[x] = left; out[i * 2 + c] = half(left / t.lean); } } } data = new Uint8Array(out.buffer); }
      if (t.steps) data = new Uint8Array(Player.halves(Player.unstep(new Uint16Array(data.buffer), t.w, t.h, t.steps)).buffer);
      return this.fresh(t.name, t.format, t.w, t.h, t.d, t.dim, t.mips, data, !!t.split);
    };
    e = { p: make(), stamp: this.stamp }; this.shared.set(key, e); return e.p;
  }
  fresh(name, format, w, h, d, dim, mips, data, split) {
    const dev = this.device, n = mips ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, tex = dev.createTexture({ label: name, size: [w, h, d], dimension: dim === 2 ? '3d' : '2d', format, mipLevelCount: n, usage: TU.TEXTURE_BINDING | TU.COPY_DST | (n > 1 ? TU.RENDER_ATTACHMENT : 0) });
    const e = { tex, format, dim, split, w, h, d, n }; this.fill(e, data); return e;
  }
  fill(e, data) { this.device.queue.writeTexture({ texture: e.tex }, data, { bytesPerRow: e.w * BPP[e.format], rowsPerImage: e.h }, [e.w, e.h, e.d]); if (e.n > 1) this.makeMips(e.tex, e.format, e.dim === 1 ? e.d : 1, e.n); }
  // a picture that is drawn into or computed
  canvas(id, fmt, w, h, d, dim, mips) {
    const three = dim === 2, format = RT[fmt], n = mips && !three ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1; let usage = TU.TEXTURE_BINDING; if (!three) usage |= TU.RENDER_ATTACHMENT; if (format === 'rgba16float' || format === 'rgba8unorm') usage |= TU.STORAGE_BINDING;
    return { tex: this.device.createTexture({ label: 'drawn ' + id, size: [w, h, three ? d : 1], dimension: three ? '3d' : '2d', format, mipLevelCount: n, usage }), format, dim, n, w, h, own: true };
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
      else if (b.kind === 'tex' && e[3]) {          // a float map kept as two halves: every read gives their sum
        const name = 'bf_whole' + (k++); head += `fn ${name}(v : vec4<f32>) -> vec4<f32> { return vec4<f32>(v.x + v.y, v.y, v.z, v.w); }\n`;
        const re = new RegExp('texture(?:SampleLevel|SampleGrad|SampleBias|Sample|Load)\\(\\(' + b.var + '\\)', 'g'); const at = []; let m;
        while ((m = re.exec(code))) at.push(m.index);
        for (const i of at.reverse()) { let j = code.indexOf('(', i), d = 0; for (; j < code.length; j++) { if (code[j] === '(') d++; else if (code[j] === ')' && --d === 0) break; } code = code.slice(0, i) + name + '(' + code.slice(i, j + 1) + ')' + code.slice(j + 1); }
      }
    }
    return head + code;
  }
  module(prog, which, sig) {
    const key = prog.code[which].o + '|' + JSON.stringify(sig); let m = this.mods.get(key);
    if (!m) {
      m = this.blob(prog.code[which]).then(bytes => {
        const code = this.patch(new TextDecoder().decode(bytes), prog, sig), mod = this.device.createShaderModule({ label: prog.name + ' ' + prog.mode + ' ' + which, code });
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
    let r = B.groups[g]; if (r) return r; const gp = B.GP, a = B.GO[g], prog = this.progs[gp[a]], n = gp[a + 1] / 4, compute = prog.entries.length === 1, sig = this.sigOf(B, g), entries = [];
    if (prog.ubo) entries.push({ binding: 0, resource: { buffer: B.values, offset: 0, size: prog.size } });
    for (let i = 0; i < n; i++) { const o = a + 2 + i * 4, b = prog.binds.find(x => x.b === gp[o]), kind = gp[o + 1], what = gp[o + 2];
      if (kind < 2) { const t = this.texOf(B, what); (t.views ||= new Map()); const vk = b.dim + (kind === 1 ? gp[o + 3] : ''); let v = t.views.get(vk); if (!v) t.views.set(vk, v = t.tex.createView(kind === 1 ? { dimension: b.dim, baseMipLevel: gp[o + 3], mipLevelCount: 1 } : { dimension: b.dim })); entries.push({ binding: b.b, resource: v }); }
      else if (kind === 2) entries.push({ binding: b.b, resource: this.sampler(what) }); else entries.push({ binding: b.b, resource: { buffer: what < 0 ? this.zero : B.buf.get(what) || this.zero } }); }
    r = B.groups[g] = { group: this.device.createBindGroup({ layout: this.layoutOf(prog, sig, compute).bgl, entries }), prog, sig, ubo: prog.ubo }; return r;
  }
  pipe(B, p) {
    let e = B.pipes[p]; if (e) return e; const T = B.PT, o = p * 8, prog = this.progs[T[o]], lay = T[o + 1] * 13, stride = B.LT[lay], st = T[o + 2], target = T[o + 3], sig = this.sigOf(B, T[o + 4]), at = {}; let off = 0; for (let s = 0; s < 12; s++) { const d = B.LT[lay + 1 + s]; if (d) { at[s] = [off, d]; off += d * 4; } }
    const attrs = prog.attrs.map(([loc, sem]) => at[sem] ? [loc, at[sem][0], at[sem][1]] : [loc, -1, 4]), key = JSON.stringify([T[o], attrs, stride, st, target, sig, this.samples, target === 0 ? this.colorFormat : '']); e = this.pipeCache.get(key);
    if (!e) { e = { pipe: null, zero: attrs.some(a => a[1] < 0), verts: attrs.length > 0, id: this.pipeCache.size }; e.ready = this.build(prog, attrs, stride, st, target, sig).then(x => { e.pipe = x; }); this.pipeCache.set(key, e); }
    B.pipes[p] = e; return e;
  }
  async build(prog, attrs, stride, s, target, sig) {
    const dev = this.device, [vs, fs] = await Promise.all([this.module(prog, 0, sig), this.module(prog, 1, sig)]), here = attrs.filter(a => a[1] >= 0), gone = attrs.filter(a => a[1] < 0), F = ['float32', 'float32x2', 'float32x3', 'float32x4'], buffers = [];
    if (attrs.length) buffers.push({ arrayStride: stride, stepMode: 'vertex', attributes: here.map(a => ({ shaderLocation: a[0], offset: a[1], format: F[a[2] - 1] })) }); if (gone.length) buffers.push({ arrayStride: 16, stepMode: 'instance', attributes: gone.map(a => ({ shaderLocation: a[0], offset: 0, format: 'float32x4' })) });
    const main = target === 0, tgt = [[this.colorFormat, this.depthFormat, this.samples], [null, 'depth32float', 1], ['rgba16float', 'depth32float', 1], ['r16float', null, 1]][target], a2c = (s >> 7) & 1, blend = (s >> 24) & 1, sten = main && (s >>> 31) & 1 ? { compare: 'not-equal', passOp: 'replace', failOp: 'keep', depthFailOp: 'keep' } : undefined;
    const d = { label: prog.name + ' ' + prog.mode + ' ' + target, layout: this.layoutOf(prog, sig, false).pl, vertex: { module: vs, entryPoint: prog.entries[0], buffers },
      fragment: { module: fs, entryPoint: prog.entries[1], targets: tgt[0] ? [{ format: tgt[0], writeMask: [15, 7, 0, 1][(s >> 22) & 3], blend: blend ? { color: { srcFactor: BL[(s >> 25) & 7], dstFactor: BL[(s >> 28) & 7], operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } : undefined }] : [] },
      primitive: { topology: 'triangle-list', cullMode: ['none', 'front', 'back'][s & 3], frontFace: target >= 2 ? 'ccw' : 'cw' }, multisample: { count: tgt[2], alphaToCoverageEnabled: !!(main && a2c && tgt[2] > 1) } };
    if (tgt[1]) d.depthStencil = { format: tgt[1], depthWriteEnabled: !!((s >> 2) & 1), depthCompare: ZT[(s >> 3) & 15], depthBias: ((s >> 15) & 127) - 64, depthBiasSlopeScale: (((s >> 8) & 127) - 64) / 4, ...(sten ? { stencilFront: sten, stencilBack: sten, stencilReadMask: 64, stencilWriteMask: 64 } : {}) };
    return dev.createRenderPipelineAsync(d).catch(e => { this.errors.push(d.label + ': ' + e.message); return null; });
  }

  // ------------------------------------------------------------------ a battle
  async open(id, progress) {
    const dev = this.device, t0 = performance.now(), get = f => fetch(this.base + 'battles/' + f).then(r => { if (!r.ok) throw new Error('The battle ' + id + ' is not on this server.'); return r.json(); }), [m, about] = await Promise.all([get(id + '.json'), get(id + '.about.json')]); this.stamp++;
    if (m.tex.some(t => t.levels) && !this.astc) throw new Error('The graphics of this device cannot read the compressed pictures (ASTC). The headsets can; so can most phones.');
    const B = { id, m, about, tex: new Map(), buf: new Map(), mesh: new Map(), groups: [], pipes: [], frames: 0 };
    const pages = Math.ceil((m.base + m.heap + (96 << 20)) / 65536), mem = B.mem = new WebAssembly.Memory({ initial: pages, maximum: 16384 }), text = (p, n) => new TextDecoder(n > 0 ? 'utf-8' : 'utf-8').decode(new Uint8Array(mem.buffer, p, n)), wide = (p, n) => new TextDecoder('utf-16le').decode(new Uint8Array(mem.buffer, p, n * 2));
    const env = { memory: mem, fail: (p, n) => { const s = text(p, n); this.errors.push('the battle stopped: ' + s); console.error(s); }, say: (p, n) => console.log(wide(p, n)), num: (k, v) => { if (k >= 0) console.log('#' + k, v); }, now: () => performance.now() };
    B.X = (await WebAssembly.instantiate(this.code, { env })).exports; const u8 = () => new Uint8Array(mem.buffer), jobs = [];
    jobs.push(this.blob(m.small).then(d => { for (const [to, from, n] of m.seg) u8().set(d.subarray(from, from + n), m.base + to); })); jobs.push(this.blob(m.statics).then(d => u8().set(d, m.stat)));
    for (const [to, p, st] of m.big) jobs.push(this.blob(p).then(d => { if (st) { if (d.byteOffset) d = d.slice(); const f = Player.unstep(new Uint16Array(d.buffer, 0, st.k * st.k), st.k, st.k, st); u8().set(new Uint8Array(f.buffer), m.base + to); } else u8().set(d, m.base + to); }));
    for (const t of m.tex) jobs.push(this.picture(t).then(e => { if (e) B.tex.set(t.id, e); }));
    const shape = (d, usage) => { const key = d.o + '|' + usage; let e = this.shared.get(key); if (!e) { e = { p: this.blob(d).then(a => { const g = dev.createBuffer({ size: Math.max(16, (a.length + 3) & ~3), usage: usage | U.COPY_DST, mappedAtCreation: true }); new Uint8Array(g.getMappedRange()).set(a); g.unmap(); return { tex: g }; }) }; this.shared.set(key, e); } e.stamp = this.stamp; return e.p; };
    for (const q of m.mesh) jobs.push(Promise.all([shape(q.vb, U.VERTEX), shape(q.ib, U.INDEX)]).then(([a, b]) => B.mesh.set(q.id, { vb: a.tex, ib: b.tex })));
    await Promise.all(jobs); progress && progress('programs');
    const dv = new DataView(mem.buffer), top = (m.base + m.heap + 15) & ~15; dv.setUint32(B.X.heapTop.value, top, true); dv.setUint32(B.X.heapBase.value, top, true); dv.setUint32(B.X.heapEnd.value, pages * 65536, true); this.look(B); B.X.Wake();
    const n = B.X.Buffers(), T = new Int32Array(mem.buffer, B.Out[40], n * 4); for (let i = 0; i < n; i++) this.row(B, T[i * 4], T[i * 4 + 1], 0, T[i * 4 + 2], T[i * 4 + 2]);
    this.files.clear(); B.ms = performance.now() - t0; return B;
  }
  // the app's memory as numbers (anew when it has grown)
  look(B) { const b = B.mem.buffer; if (B.seen === b) return; B.seen = b; B.In = new Float32Array(b, B.m.in + 16, 64); B.Out = new Int32Array(b, B.m.out + 16, 64); B.Info = new Float32Array(b, B.m.info + 16, 64); }
  row(B, id, addr, lo, hi, size) { let g = B.buf.get(id); if (!g || g.size < size) { if (g) { g.destroy(); this.forget(B, 3, id); } g = this.device.createBuffer({ size: Math.max(16, (size + 3) & ~3), usage: U.STORAGE | U.COPY_DST | U.COPY_SRC }); B.buf.set(id, g); lo = 0; hi = size; } const a = lo & ~3, n = Math.min(size, (hi + 3) & ~3) - a; if (n > 0) this.device.queue.writeBuffer(g, a, B.mem.buffer, addr + a, n); }
  forget(B, kind, id) { for (let g = 0; g < B.groups.length; g++) { if (!B.groups[g]) continue; const a = B.GO[g], n = B.GP[a + 1]; for (let i = 0; i < n; i += 4) if ((kind === 3 ? B.GP[a + 3 + i] === 3 : B.GP[a + 3 + i] < 2) && B.GP[a + 4 + i] === id) { B.groups[g] = undefined; break; } } }
  computed(g) { const prog = g.prog, key = 'c' + prog.code[0].o + JSON.stringify(g.sig); let p = this.pipeCache.get(key); if (!p) { p = { pipe: null }; this.pipeCache.set(key, p); p.ready = this.module(prog, 0, g.sig).then(mod => this.device.createComputePipelineAsync({ label: prog.name + ' ' + prog.mode, layout: this.layoutOf(prog, g.sig, true).pl, compute: { module: mod, entryPoint: prog.entries[0] } })).then(x => { p.pipe = x; }).catch(e => { this.errors.push(prog.name + ' ' + prog.mode + ': ' + e.message); }); } return p; }
  // every program the battle is known to use, before the first picture is shown (what is computed must not miss its first turn)
  async ready(B) { this.step(B, { eye: B.eye0 || [0, 100, 0], q: [0, 0, 0, 1], scale: 1, fov: 70, aspect: 1.5, near: 0.06, far: 48000 }, 0.001); const all = []; for (let p = 0; p < B.Out[14]; p++) all.push(this.pipe(B, p).ready); for (let g = 0; g < B.Out[12]; g++) if (this.progs[B.GP[B.GO[g]]].entries.length === 1) all.push(this.computed(this.group(B, g)).ready); await Promise.all(all); B.jumped = true; }
  close(B) { if (!B) return; for (const g of B.buf.values()) g.destroy(); for (const t of B.tex.values()) if (t.own) t.tex.destroy(); for (const m of B.mesh.values()) if (m.own) { m.vb.destroy(); m.ib.destroy(); } if (B.values) B.values.destroy(); for (const [k, e] of this.shared) if (e.stamp !== this.stamp) { this.shared.delete(k); e.p.then(x => x && x.tex.destroy()); } }

  // ------------------------------------------------------------------ one step of the battle. v: eye, q (which way), scale, fov, aspect, near, far; lens: both eyes' lenses of a headset
  step(B, v, dt) {
    const dev = this.device, X = B.X; this.look(B); const I = B.In; I[0] = dt; I[1] = v.eye[0]; I[2] = v.eye[1]; I[3] = v.eye[2]; I[4] = v.q[0]; I[5] = v.q[1]; I[6] = v.q[2]; I[7] = v.q[3]; I[8] = v.scale; I[9] = v.fov; I[10] = v.aspect; I[11] = v.near; I[12] = v.far; I[13] = v.lens ? 1 : 0; if (v.lens) { I.set(v.lens[0], 14); I.set(v.lens[1], 30); } I[46] = B.speaking ? 1 : 0; if (B.jumped || (B.missed && !B.waiting)) { I[47] = 1; B.jumped = B.missed = false; } B.waiting = false;
    const t0 = performance.now(); X.Tick(); B.tick = performance.now() - t0; this.look(B); const o = B.Out, b = B.mem.buffer, i32 = (a, n) => new Int32Array(b, a, n);
    B.D = i32(o[1], o[2] * 8); B.C = i32(o[3], o[4] * 12); B.GP = i32(o[9], o[10]); B.GO = i32(o[11], o[12]); B.PT = i32(o[13], o[14] * 8); B.LT = i32(o[15], o[16] * 13); B.PF = new Float32Array(b, o[17], 40 * 16); const up = i32(o[7], o[8] * 16);
    for (let k = 0; k < o[8]; k++) { const a = k * 16;
      if (up[a] === 1) this.row(B, up[a + 1], up[a + 2], up[a + 3], up[a + 4], up[a + 5]);
      else if (up[a] === 2) { let m = B.mesh.get(up[a + 1]); const nv = up[a + 3], ni = up[a + 5] * 4; if (!m || !m.own || m.vb.size < nv || m.ib.size < ni) { if (m && m.own) { m.vb.destroy(); m.ib.destroy(); } m = { own: true, vb: dev.createBuffer({ size: Math.max(256, (nv * 1.4 | 0) + 3 & ~3), usage: U.VERTEX | U.COPY_DST }), ib: dev.createBuffer({ size: Math.max(256, (ni * 1.4 | 0) + 3 & ~3), usage: U.INDEX | U.COPY_DST }) }; B.mesh.set(up[a + 1], m); } dev.queue.writeBuffer(m.vb, 0, b, up[a + 2], nv); dev.queue.writeBuffer(m.ib, 0, b, up[a + 4], ni); }
      else { const [id, addr, n, w, h, d, dim, fmt, mips, linear] = up.subarray(a + 1, a + 11); let e = B.tex.get(id);
        if (fmt >= 100) { if (!e || e.w !== w || e.h !== h) { if (e && e.own) e.tex.destroy(); B.tex.set(id, this.canvas(id, fmt, w, h, d, dim, mips)); this.forget(B, 0, id); } continue; } if (!addr) continue;
        let data = new Uint8Array(b, addr, n), f = TF[fmt][0]; if (f === 'rgba8unorm' && !linear) f = 'rgba8unorm-srgb'; if (fmt === 18) data = new Uint8Array(Player.halves(new Float32Array(b, addr, n / 4)).buffer);
        if (e && e.own && e.w === w && e.h === h && e.d === d && e.format === f) this.fill(e, data); else { if (e && e.own) e.tex.destroy(); e = this.fresh('made ' + id, f, w, h, d, dim, mips, data, fmt === 18); e.own = true; B.tex.set(id, e); this.forget(B, 0, id); } } }
    const n = o[6]; if (!B.values || B.values.size < n) { if (B.values) B.values.destroy(); B.values = dev.createBuffer({ size: Math.max(1 << 20, Math.ceil(n * 1.5 / 65536) * 65536), usage: U.UNIFORM | U.COPY_DST }); B.groups.length = 0; } if (n) dev.queue.writeBuffer(B.values, 0, b, o[5], n);
  }
  view(slot, v) { const a = this.viewCpu, o = slot * VSIZE / 4; for (const k in v) { const x = v[k]; a.set(x, o + VIEW[k]); } }

  // The sun's shadows as the engine draws them: two tiles of one picture, each round a sphere that holds a slice of what a headset sees.
  cascades(S, eye, ahead) {
    const sc = S, n = 2, tile = 1024, aw = 2048, ah = 1024, reach = Math.min(Math.max(90, sc.scale * 7), 2500) * 0.6, split = [0.18, 1];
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
    out.flat = out.mats.flat(); out.params = [sc.shadows ? 0.92 : 0, 1, k0, -((1 - border) ** 2) * far2 * k0]; out.radii = out.balls.map(b => b[3]); out.size = [1 / aw, 1 / ah, aw, ah]; out.soft = [1, n - 1, 2 / tile, 0.014];
    return out;
  }

  // The pictures of a frame. views: [{ V, P (as OpenGL has it), eye, color: a view the finished picture goes to, w, h }]; head: { eye, ahead } of the middle between the eyes.
  draw(B, views, head, opts = {}) {
    const dev = this.device, o = B.Out, info = B.Info, T = (B.clock = (B.clock || 60) + (opts.dt || 0)), time = [T / 20, T, T * 2, T * 3], S = { scale: B.In[8], sun: [info[26], info[27], info[28]], shadows: o[28] > 0 }, cas = this.cascades(S, head.eye, head.ahead); let slot = 0; const enc = dev.createCommandEncoder(), I = this.viewCpu; I.fill(0);
    const common = { time, shadow: cas.flat, ball0: cas.balls[0], ball1: cas.balls[1], ball2: cas.balls[2], ball3: cas.balls[3], radii: cas.radii, mapSize: cas.size, params: cas.params }; B.frames++;
    // 1. what is computed (light in the air, sparks and dust) and the pictures beside the main one (the mirror in the water)
    const first = slot++; this.view(first, { ...common, eye: head.eye, soft: cas.soft }); let mirror = 0;
    for (let k = 0; k < o[4]; k++) { const c = B.C.subarray(k * 12, k * 12 + 12);
      if (c[0] === 0) { const g = this.group(B, c[6]), p = this.computed(g); if (!p.pipe) { B.waiting = B.missed = true; continue; } const pass = enc.beginComputePass(); pass.setPipeline(p.pipe); pass.setBindGroup(0, g.group, g.ubo ? [c[5]] : []); pass.setBindGroup(1, this.viewGroup, [first * VSIZE]); pass.dispatchWorkgroups(c[2], c[3], c[4]); pass.end(); continue; }
      if (c[0] === 2) { const t = B.tex.get(c[1]); if (t && t.n > 1) this.makeMips(t.tex, t.format, 1, t.n, enc); continue; }
      const color = B.tex.get(c[1]), depth = c[2] ? B.tex.get(c[2]) : null, f = c[7], V = Array.from(B.PF.subarray(f, f + 16)), P = M4.gpu(Array.from(B.PF.subarray(f + 16, f + 32))); if (!color || slot >= SLOTS - 5) continue; for (let r = 0; r < 4; r++) P[4 + r] *= -1; const s = slot++; mirror++;
      this.view(s, { ...common, VP: M4.mul(P, V), V, P, eye: head.eye, screen: [c[5], c[6], 1 + 1 / c[5], 1 + 1 / c[6]], lens: [-1, B.In[11], B.In[12], 1 / B.In[12]], soft: cas.soft });
      const d = { colorAttachments: [{ view: color.tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }), clearValue: [B.PF[f + 32], B.PF[f + 33], B.PF[f + 34], 1], loadOp: 'clear', storeOp: 'store' }] }; if (depth) d.depthStencilAttachment = { view: depth.tex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' };
      const pass = enc.beginRenderPass(d); this.run(pass, B, s, c[3], c[4]); pass.end(); if (c[8] && color.n > 1) this.makeMips(color.tex, color.format, 1, color.n, enc); }
    // 2. the shadow maps
    if (S.shadows && o[19]) { const at = slot; for (let i = 0; i < cas.n; i++) this.view(slot++, { time, VP: cas.L[i], bias: cas.bias[i], eye: head.eye, light: S.sun, soft: [1, 0, 0, 0] });
      const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.shadowMap.tex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      for (let i = 0; i < cas.n; i++) { pass.setViewport(cas.at[i][0], cas.at[i][1], cas.tile, cas.tile, 0, 1); pass.setScissorRect(cas.at[i][0], cas.at[i][1], cas.tile, cas.tile); this.run(pass, B, at + i, o[18], o[19]); } pass.end(); }
    // 3. the picture, once for each eye
    const msaa = this.samples > 1;
    views.forEach((v, e) => {
      const P = M4.gpu(v.P), n = v.P[11] / (v.P[10] - 1), f = v.P[11] / (v.P[10] + 1), s = slot++; this.view(s, { ...common, VP: M4.mul(P, v.V), V: v.V, P, eye: v.eye, screen: [v.w, v.h, 1 + 1 / v.w, 1 + 1 / v.h], lens: [-1, n, f, 1 / f], soft: cas.soft });
      const tw = v.tw || v.w, th = v.th || v.h, color = msaa ? this.sized('c' + e + this.colorFormat, tw, th, () => dev.createTexture({ size: [tw, th], format: this.colorFormat, sampleCount: this.samples, usage: TU.RENDER_ATTACHMENT })) : null, depth = this.sized('d' + e, tw, th, () => dev.createTexture({ size: [tw, th], format: this.depthFormat, sampleCount: this.samples, usage: TU.RENDER_ATTACHMENT }));
      const pass = enc.beginRenderPass({ colorAttachments: [msaa ? { view: color.createView(), resolveTarget: v.color, clearValue: [0.02, 0.02, 0.03, 1], loadOp: 'clear', storeOp: 'discard' } : { view: v.color, clearValue: [0.02, 0.02, 0.03, 1], loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard', stencilClearValue: 0, stencilLoadOp: 'clear', stencilStoreOp: 'discard' } });
      if (v.port) pass.setViewport(v.port[0], v.port[1], v.port[2], v.port[3], 0, 1); pass.setStencilReference(64); if (!opts.black) this.run(pass, B, s, o[20], o[21] + o[22] + o[23]); if (opts.extra) opts.extra(pass, v, e); pass.end();
    });
    dev.queue.writeBuffer(this.viewGpu, 0, I); return enc;
  }
  run(pass, B, slot, from, n) {
    let last = null, vb = null, ib = null, grp = -1, off = -1; const D = B.D, need = this.zeroVertex; pass.setBindGroup(1, this.viewGroup, [slot * VSIZE]);
    for (let k = from; k < from + n; k++) { const a = k * 8, P = this.pipe(B, D[a]); if (!P.pipe) { B.waiting = true; continue; } const m = B.mesh.get(D[a + 3]); if (!m) continue;
      if (P !== last) { pass.setPipeline(P.pipe); last = P; vb = null; if (P.zero) pass.setVertexBuffer(1, need); } if (D[a + 1] !== grp || D[a + 2] !== off) { const g = this.group(B, D[a + 1]); pass.setBindGroup(0, g.group, g.ubo ? [D[a + 2]] : []); grp = D[a + 1]; off = D[a + 2]; }
      if (P.verts && m.vb !== vb) { pass.setVertexBuffer(0, m.vb); vb = m.vb; } if (m.ib !== ib) { pass.setIndexBuffer(m.ib, 'uint32'); ib = m.ib; } pass.drawIndexed(D[a + 5], P.zero ? Math.min(D[a + 6], 65536) : D[a + 6], D[a + 4], 0, 0); }
  }
  sized(key, w, h, make) { let t = this.targets[key]; if (!t || t.width !== w || t.height !== h) { if (t) t.destroy(); t = this.targets[key] = make(); } return t; }

  // the bytes of a finished picture (for tests and for saving a still)
  async pixels(tex, w, h) {
    const dev = this.device, row = Math.ceil(w * 4 / 256) * 256, buf = dev.createBuffer({ size: row * h, usage: U.COPY_DST | U.MAP_READ });
    const enc = dev.createCommandEncoder(); enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row, rowsPerImage: h }, [w, h]); dev.queue.submit([enc.finish()]); await buf.mapAsync(GPUMapMode.READ);
    const a = new Uint8Array(buf.getMappedRange()), out = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) out.set(a.subarray(y * row, y * row + w * 4), y * w * 4); buf.unmap(); buf.destroy();
    for (let i = 3; i < out.length; i += 4) out[i] = 255; return out;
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
