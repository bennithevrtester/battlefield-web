// What the player itself adds round a viewer who stands on the ground, beyond the lists of the app: a meadow of single blades. Its programs (extra.json) are written in the app's
// shader language and use the app's light, haze and ground: every value they need is copied from the app's own list of this picture.
'use strict';
import { M4 } from './player.js';
const BLADES = 1024, BYTES = 32, TILES = 1400, U = GPUBufferUsage, SS = GPUShaderStage;
// Rings of tiles round the viewer, for Balanced, High and Ultra: how wide a tile is (m), from where to where its blades stand, over how many metres they come and go, how many pieces a blade has, how many of a tile's
// blades are drawn. (A picture of the app itself has about 1.3 million triangles for each eye; the meadow adds a third of a million, 0.7 and 1.4.)
const ring = (size, from, up, to, down, pieces, many) => ({ size, from, up, to, down, pieces, many });
const MEADOWS = [null,
  [ring(.75, -1, 1, 5, 2, 2, 640), ring(1.75, 3, 2, 13, 5, 1, 448), ring(4, 9, 4, 38, 16, 1, 256)],
  [ring(.75, -1, 1, 6.5, 2.5, 3, 832), ring(1.75, 3.8, 2.7, 18, 6, 2, 576), ring(4, 12, 6, 52, 20, 1, 384)],
  [ring(.75, -1, 1, 7, 2.8, 4, 1024), ring(1.75, 4, 3, 19, 6, 3, 704), ring(4, 12.5, 6.5, 55, 20, 2, 448)]];

export class Near {
  constructor(P) { this.P = P; this.ready = false; this.battle = null; this.pipes = new Map(); this.orders = new Map(); this.grass = 1; }
  async load() {
    const X = await this.P.get('extra.json').then(r => r.json()); this.share = X.share; this.progs = {}; for (const [k, p] of Object.entries(X.programs)) this.progs[k] = { ...p, code: p.code.map((text, i) => ({ o: 'near ' + k + i, text })) };
    const dev = this.P.device; this.blades = dev.createBuffer({ size: TILES * BLADES * BYTES, usage: U.STORAGE }); this.seen = dev.createBuffer({ size: TILES * 16, usage: U.STORAGE | U.COPY_DST }); this.jobs = dev.createBuffer({ size: TILES * 16, usage: U.STORAGE | U.COPY_DST }); this.lit = dev.createBuffer({ size: TILES * BLADES * 16, usage: U.STORAGE });
    this.step = 8192; this.values = dev.createBuffer({ size: this.step * 8, usage: U.UNIFORM | U.COPY_DST }); this.cpu = new Uint8Array(this.step * 8); this.list = new Int32Array(TILES * 4); this.todo = new Int32Array(TILES * 4); this.forget(); this.ready = true;
  }
  forget() { this.tiles = new Map(); this.free = [...Array(TILES).keys()]; this.key = ''; this.groups = new Map(); }

  // the app's own draw of plants in this picture: its values and its pictures are ours, too
  source(B) {
    const P = this.P, D = B.D, o = B.Out; for (let k = o[20]; k < o[20] + o[21] + o[22] + o[23]; k++) { const a = k * 8, e = P.pipe(B, D[a]); if (e.name !== 'BfGrass') continue; const prog = P.progs[B.PT[D[a] * 8]], at = this.share['BfGrass|' + prog.kw.join(' ')], f = new Float32Array(B.mem.buffer, o[5] + D[a + 2] + at._GrassGrid[0], 4); if (f[2] > .5) continue; return { g: D[a + 1], at, base: o[5] + D[a + 2], prog, grown: f[3] }; }
    return null;
  }
  put(B, S, prog, slot, own = {}) {          // the block of values of one of our programs
    const from = new Uint8Array(B.mem.buffer), to = this.cpu.subarray(slot * this.step, (slot + 1) * this.step); for (const n in prog.values) { const [o, z] = prog.values[n], s = S.at[n]; if (own[n]) to.set(new Uint8Array(new Float32Array(own[n]).buffer), o); else if (s) to.set(from.subarray(S.base + s[0], S.base + s[0] + Math.min(z, s[1])), o); }
  }
  // its pictures, samplers and rows of numbers, taken by name from the app's draw
  bind(B, S, prog, bufs, compute) {
    const P = this.P, key = prog.code[0].o + '|' + S.g; let r = this.groups.get(key); if (r && r.uses.every(([w, t]) => P.texOf(B, w) === t)) return r; const uses = []; const gp = B.GP, a = B.GO[S.g], n = gp[a + 1] / 4, what = {}; for (let i = 0; i < n; i++) { const o = a + 2 + i * 4, b = S.prog.binds.find(x => x.b === gp[o]); if (b && gp[o + 1] === 0) what[b.name] = gp[o + 2]; }
    const sig = [], entries = []; if (prog.ubo) { sig.push([0, 'ubo']); entries.push({ binding: 0, resource: { buffer: this.values, offset: 0, size: prog.size } }); }
    for (const b of prog.binds) { if (b.kind === 'tex') { if (b.name === '_MainLightShadowmapTexture') uses.push([-10, P.shadowMap]); const t = b.name === '_MainLightShadowmapTexture' ? P.shadowMap : what[b.name] === undefined ? P.none[b.dim === '3d' ? -2 : -1] : P.texOf(B, what[b.name]); if (what[b.name] !== undefined) uses.push([what[b.name], t]); sig.push([b.b, t.format === 'depth32float' ? 'unfilterable-float' : 'float', b.dim, !!t.split]); entries.push({ binding: b.b, resource: t.tex.createView({ dimension: b.dim }) }); }
      else if (b.kind === 'samp') { const w = b.name.includes('repeat') ? 0 : 1; sig.push([b.b, 'filtering']); entries.push({ binding: b.b, resource: P.sampler(w | w << 2 | 1 << 4 | 1 << 6) }); } else if (b.kind === 'buf') { sig.push([b.b, b.rw ? 'rw' : 'ro']); entries.push({ binding: b.b, resource: { buffer: bufs[b.name] } }); } }
    const L = P.layoutOf(prog, sig, compute); r = { group: P.device.createBindGroup({ layout: L.bgl, entries }), sig, pl: L.pl, uses }; this.groups.set(key, r); return r;
  }
  pipe(prog, r, compute) {
    const P = this.P, key = prog.code[0].o + JSON.stringify(r.sig) + P.samples + P.colorFormat; let p = this.pipes.get(key); if (p) return p; p = { pipe: null }; this.pipes.set(key, p); const fail = e => { P.errors.push(prog.name + ': ' + e.message); };
    p.ready = P.lane(async () => { if (compute) { const m = await P.module(prog, 0, r.sig); p.pipe = await P.device.createComputePipelineAsync({ label: prog.name, layout: r.pl, compute: { module: m, entryPoint: prog.entries[0] } }); return; }
      const [vs, fs] = await Promise.all([P.module(prog, 0, r.sig), P.module(prog, 1, r.sig)]); p.pipe = await P.device.createRenderPipelineAsync({ label: prog.name, layout: r.pl, vertex: { module: vs, entryPoint: prog.entries[0], buffers: [] }, fragment: { module: fs, entryPoint: prog.entries[1], targets: [{ format: P.colorFormat, writeMask: 7 }] }, primitive: { topology: 'triangle-list', cullMode: 'none' }, multisample: { count: P.samples }, depthStencil: { format: P.depthFormat, depthWriteEnabled: true, depthCompare: 'greater-equal' } }); }).catch(fail); return p;
  }

  // Before the picture: which tiles may be seen, and which of them have to grow first. head: eye and the way it looks; scale: how large the viewer is
  prepare(B, head, enc, first, rich = 2, views = []) {
    const RINGS = MEADOWS[rich]; this.now = null; if (!this.ready || !this.grass || !RINGS || this.hush || B.In[8] > 3.5) return; if (this.battle !== B) { this.forget(); this.battle = B; } const S = this.source(B); if (!S || S.grown < .02) return; const P = this.P, [ex, ey, ez] = head.eye, F = head.ahead, tall = 1.7 * B.In[8];
    const shadows = S.prog.kw.includes('BF_SHADOWS'), grow = this.progs.grow, draw = this.progs[shadows ? 'meadow shadows' : 'meadow'], shine = this.progs[shadows ? 'shine shadows' : 'shine'], f = n => new Float32Array(B.mem.buffer, S.base + S.at[n][0], S.at[n][1] / 4), hour = Math.floor(f('_GrassHour')[0] * 250), post = [...f('_GrassPost')].map(x => x.toFixed(1)).join(); if (post !== this.key) { if (this.key) this.tiles.clear(), this.free = [...Array(TILES).keys()]; this.key = post; }
    const rg = this.bind(B, S, grow, { _Tiles: this.jobs, _Blades: this.blades }, true), rd = this.bind(B, S, draw, { _Blades: this.blades, _Seen: this.seen, _Lit: this.lit }, false), rs = this.bind(B, S, shine, { _Blades: this.blades, _Seen: this.seen, _Lit: this.lit }, true), pg = this.pipe(grow, rg, true), pd = this.pipe(draw, rd, false), ps = this.pipe(shine, rs, true); if (!pg.pipe || !pd.pipe || !ps.pipe) { B.waiting = true; return; }
    const jump = B.In[47] > 0 || this.tiles.size < 8, most = jump ? 1e9 : 90, L = this.list, J = this.todo, rows = []; let n = 0, j = 0, renew = jump ? 1e9 : 6, stamp = ++this.turn || (this.turn = 1);
    // (what neither eye can see is left out: four sides of a pyramid for each of them, the upper and the lower one with room for hills and hollows)
    const sides = views.map(v => { const M = M4.mul(v.P, v.V), side = (k, f, room) => { const a = [0, 1, 2, 3].map(i => M[12 + i] + f * M[k * 4 + i]), l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l, a[3] / l, room]; }; return [side(0, 1, 0), side(0, -1, 0), side(1, 1, .3), side(1, -1, .3)]; });
    for (const [r, R] of RINGS.entries()) {
      const at = n, s = R.size, c0 = Math.floor((ex - R.to) / s), c1 = Math.floor((ex + R.to) / s), d0 = Math.floor((ez - R.to) / s), d1 = Math.floor((ez + R.to) / s), found = [], rim = s * .75;
      for (let z = d0; z <= d1; z++) for (let x = c0; x <= c1; x++) { const dx = (x + .5) * s - ex, dz = (z + .5) * s - ez, d = Math.hypot(dx, dz); if (d > R.to + rim || d < R.from - rim) continue; if (d > rim + .6 && sides.length && !sides.some(S => S.every(q => q[0] * (ex + dx) + q[1] * (ey - tall) + q[2] * (ez + dz) + q[3] > -rim - .5 - q[4] * d))) continue; found.push([d, x, z]); }
      found.sort((a, b) => a[0] - b[0]);
      for (const [, x, z] of found) {
        if (n >= TILES) break; const k = (r * 4096 + (x + 32768) / 65536) * 65536 * 65536 + (z + 32768); let t = this.tiles.get(k); const old = t && t.hour !== hour;
        if (!t || old && renew > 0) { if (!t) { if (j >= most) continue; if (!this.free.length) this.spare(stamp); if (!this.free.length) break; t = { slot: this.free.pop() }; this.tiles.set(k, t); } else renew--; t.hour = hour; J[j * 4] = x; J[j * 4 + 1] = t.slot; J[j * 4 + 2] = z; J[j * 4 + 3] = r; j++; }
        t.at = stamp; L[n * 4] = x; L[n * 4 + 1] = t.slot; L[n * 4 + 2] = z; L[n * 4 + 3] = r; n++;
      }
      rows.push([at, n - at]);
    }
    if (!n) return; const Q = P.device.queue, point = this.point || .0008; this.put(B, S, grow, 0); RINGS.forEach((R, r) => this.put(B, S, draw, r + 1, { _Ring: [rows[r][0], R.pieces, r, point], _RingFade: [R.from, 1 / R.up, R.to, 1 / R.down] })); RINGS.forEach((R, r) => this.put(B, S, shine, r + 4, { _Ring: [rows[r][0], 0, r, 0] })); Q.writeBuffer(this.values, 0, this.cpu); Q.writeBuffer(this.seen, 0, L, 0, n * 4);
    if (j) { Q.writeBuffer(this.jobs, 0, J, 0, j * 4); const pass = enc.beginComputePass(); pass.setPipeline(pg.pipe); pass.setBindGroup(0, rg.group, [0]); pass.setBindGroup(1, P.viewGroup, [first * 768]); pass.dispatchWorkgroups(BLADES / 64, j, 1); pass.end(); }
    this.now = { pipe: pd.pipe, group: rd.group, rows, RINGS, shine: ps.pipe, light: rs.group, first }; this.told = { tiles: n, grown: j };
  }
  // the corners of all blades of a tile in the order of their triangles
  order(R) { const key = R.pieces + 'x' + R.many; let b = this.orders.get(key); if (b) return b; const c = R.pieces * 2 + 1, t = R.pieces * 2 - 1, a = new Uint16Array(Math.ceil(R.many * t * 3 / 2) * 2); let n = 0; for (let k = 0; k < R.many; k++) for (let j = 0; j < t; j++) { a[n++] = k * c + j; a[n++] = k * c + j + 1; a[n++] = k * c + j + 2; }
    b = { ib: this.P.device.createBuffer({ size: a.byteLength, usage: U.INDEX | U.COPY_DST }), n }; this.P.device.queue.writeBuffer(b.ib, 0, a); this.orders.set(key, b); return b; }
  // after the shadows and before the eyes: the light on every blade
  shine(enc) { const N = this.now; if (!N) return; const pass = enc.beginComputePass(); pass.setPipeline(N.shine); pass.setBindGroup(1, this.P.viewGroup, [N.first * 768]); N.rows.forEach(([at, n], r) => { if (!n) return; pass.setBindGroup(0, N.light, [(r + 4) * this.step]); pass.dispatchWorkgroups(Math.ceil(N.RINGS[r].many / 64), n, 1); }); pass.end(); }
  // the tiles that have not been seen for the longest time make room
  spare(stamp) { const A = [...this.tiles].filter(t => t[1].at !== stamp).sort((a, b) => a[1].at - b[1].at).slice(0, 200); for (const [k, t] of A) { this.tiles.delete(k); this.free.push(t.slot); } }
  // in the picture of an eye, before the ground: what the blades hide of it need not be worked out
  draw(pass, slot) { const N = this.now; if (!N) return false; pass.setPipeline(N.pipe); pass.setBindGroup(1, this.P.vg, [slot * 768]); N.rows.forEach(([at, n], r) => { if (!n) return; pass.setBindGroup(0, N.group, [(r + 1) * this.step]); const o = this.order(N.RINGS[r]); pass.setIndexBuffer(o.ib, 'uint16'); pass.drawIndexed(o.n, n); }); return true; }
}
