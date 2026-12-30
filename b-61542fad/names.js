// The names over the units and the villages, placed as the app places them: thinned out where they would cover each other, the chosen unit first.
'use strict';
const TALL = 30, MOST = 200, K = 2, WIDE = 2048, FONT = '-apple-system, "SF Pro Text", "Segoe UI", Roboto, Arial, sans-serif', D = 180 / Math.PI;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export class Names {
  constructor(player) { this.player = player; this.pipes = new Map(); this.list = []; this.n = 0; this.rows = new Float32Array(MOST * 20); this.for = null; }
  // every caption of a battle on one sheet of pictures
  load(B) {
    this.for = B; const a = B.about, L = this.list = [], same = new Map(), name = c => { if (!same.has(c)) same.set(c, same.size + 1); return same.get(c); };
    (a.units || []).forEach((u, k) => { if (u.guard) return; const s = rgb((a.sides[u.side] || {}).color || '#888888'); L.push({ kind: 'unit', k, cap: u.s || u.n, name: name(u.s || u.n), side: u.side, pri: u.party ? 4e5 : Math.max(1, u.men) + (u.bat ? 3000 : 0), back: `rgba(${s.map(x => x * .8 | 0).join(',')},.92)`, ink: '#ffffff', font: '600 ' }); });
    (a.towns || []).forEach((p, k) => { L.push({ kind: 'town', k, cap: p.name, name: name(p.name), pri: 1e6, at: [p.x, p.y, p.z], up: p.up, back: 'rgba(13,15,20,.72)', ink: '#f2e8cc', font: 'italic ' }); });
    if (a.visits) [...a.visits.who.map(w => [w.name, w.opposite ? '#76cebe' : '#f6ca7a']), [a.visits.focus, '#f5eddc']].forEach(([cap, ink], k) => { if (cap) L.push({ kind: 'post', k, cap, name: -1 - k, pri: 2e6 - k, back: 'rgba(20,32,38,.96)', ink, font: '600 ' }); });
    const make = (w, h) => typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }), t = make(8, 8).getContext('2d'); let x = 2, y = 2; const step = TALL * K + 4;
    for (const l of L) { t.font = `${l.font}${19 * K}px ${FONT}`; l.w = Math.min(420, Math.max(60, t.measureText(l.cap).width / K + 24)); const w = Math.ceil(l.w * K); if (x + w + 2 > WIDE) { x = 2; y += step; } l.x = x; l.y = y; x += w + 4; l.alpha = 0; }
    const high = Math.min(4096, Math.ceil(Math.max(64, y + step) / 1024) * 1024), c = make(WIDE, high), g = c.getContext('2d'), dev = this.player.device; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const l of L) { const w = l.w * K, h = TALL * K, r = 9 * K; g.beginPath(); g.moveTo(l.x + r, l.y); g.arcTo(l.x + w, l.y, l.x + w, l.y + h, r); g.arcTo(l.x + w, l.y + h, l.x, l.y + h, r); g.arcTo(l.x, l.y + h, l.x, l.y, r); g.arcTo(l.x, l.y, l.x + w, l.y, r); g.closePath(); g.fillStyle = l.back; g.fill(); g.font = `${l.font}${19 * K}px ${FONT}`; g.fillStyle = l.ink; g.fillText(l.cap, l.x + w / 2, l.y + h / 2 + 1, w - 12); l.uv = [l.x / WIDE, l.y / high, (l.x + w) / WIDE, (l.y + h) / high]; }
    if (this.tex) this.player.aside(this.tex); this.tex = this.player.made({ label: 'names', size: [WIDE, high, 1], format: 'rgba8unorm-srgb', mipLevelCount: 4, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT }); dev.queue.copyExternalImageToTexture({ source: c }, { texture: this.tex, premultipliedAlpha: true }, [WIDE, high]); c.width = c.height = 1; this.player.makeMips(this.tex, 'rgba8unorm-srgb', 1, 4); for (const p of this.pipes.values()) p.groups = [];
  }
  // eye, right, up, ahead of the viewer in the battlefield; o: { on, chosen, men, posts, tall, level } (tall: degrees of view a name is high; level: names lie flat on the screen instead of facing the eye)
  update(eye, r, u, f, scale, dt, o) {
    const M = o.men, A = o.tall, per = TALL / A, order = [], T = Math.tan(A / D) / TALL; let n = 0;
    for (const l of this.list) {
      let want, up, k = .035, x, y, z; if (l.kind === 'unit') { const i = l.k * 12; want = (o.on || o.chosen === l.k) && i < M.length && (M[i + 5] & 1) && M[i + 4] > .02; x = M[i]; y = M[i + 1]; z = M[i + 2]; up = 5 + M[i + 3]; } else if (l.kind === 'town') { want = o.on; [x, y, z] = l.at; up = l.up; k = .02; } else { want = l.k * 3 < o.posts.length; x = o.posts[l.k * 3]; y = o.posts[l.k * 3 + 1]; z = o.posts[l.k * 3 + 2]; up = 2; }
      if (want) { const d = Math.hypot(x - eye[0], y - eye[1], z - eye[2]); y += up + d * k; const a = x - eye[0], b = y - eye[1], c = z - eye[2], cx = a * r[0] + b * r[1] + c * r[2], cy = a * u[0] + b * u[1] + c * u[2], cz = a * f[0] + b * f[1] + c * f[2], far = Math.hypot(a, b, c); want = cz > .05 * scale && far > .25 * scale && far < 16 * scale; if (want) { l.ax = Math.atan2(cx, cz) * D; l.ay = Math.atan2(cy, cz) * D; want = Math.abs(l.ax) < 62 && Math.abs(l.ay) < 55; l.hw = l.w / per / 2; l.hh = A / 2; l.far = far; l.s = (o.level ? cz : far) * T; l.p = [x, y, z]; } }
      l.want = want; if (want) { l.rank = l.pri + (l.kind === 'unit' && l.k === o.chosen ? 1e9 : 0) + (l.alpha > .5 ? 1e7 : 0); order.push(l); }
    }
    order.sort((a, b) => b.rank - a.rank); const placed = [];
    for (const l of order) { let clash = false; for (const q of placed) { const twin = l.name === q.name && (l.kind !== 'unit' || q.kind !== 'unit' || l.side === q.side); if (Math.abs(l.ax - q.ax) < l.hw + q.hw + (twin ? 3 : .25) && Math.abs(l.ay - q.ay) < l.hh + q.hh + (twin ? 4.5 : .2)) { clash = true; break; } } if (clash) l.want = false; else placed.push(l); }
    const show = []; for (const l of this.list) { l.alpha = Math.max(0, Math.min(1, l.alpha + (l.want ? dt : -dt) * 5)); if (l.alpha > .01 && l.p) show.push(l); } show.sort((a, b) => b.far - a.far);
    for (const l of show) { if (n === MOST) break; const a = [l.p[0] - eye[0], l.p[1] - eye[1], l.p[2] - eye[2]], q = Math.hypot(...a) || 1, s = l.s, X = [a[2], 0, -a[0]], e = Math.hypot(X[0], X[2]) || 1, R = o.level ? r : [X[0] / e, 0, X[2] / e], U = o.level ? u : [(a[1] * R[2] - a[2] * R[1]) / q, (a[2] * R[0] - a[0] * R[2]) / q, (a[0] * R[1] - a[1] * R[0]) / q], w = l.w * s / 2, h = TALL * s / 2, chosen = l.kind === 'unit' && l.k === o.chosen; this.rows.set([l.p[0], l.p[1], l.p[2], l.alpha, R[0] * w, R[1] * w, R[2] * w, l.w, U[0] * h, U[1] * h, U[2] * h, chosen ? 1 : 0, ...l.uv, 0, 0, 0, 0], n++ * 20); }
    this.n = n; if (n) { const dev = this.player.device; if (!this.buf) this.buf = dev.createBuffer({ size: this.rows.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); dev.queue.writeBuffer(this.buf, 0, this.rows, 0, n * 20); }
  }
  pipe() {
    const P = this.player, dev = P.device, key = P.colorFormat + P.depthFormat + P.samples; let p = this.pipes.get(key);
    if (!p) {
      const mod = dev.createShaderModule({ code: `struct V { r0 : vec4<f32>, r1 : vec4<f32>, r2 : vec4<f32>, r3 : vec4<f32> }; @group(0) @binding(0) var<uniform> v : V; @group(0) @binding(1) var t : texture_2d<f32>; @group(0) @binding(2) var s : sampler;
struct O { @builtin(position) p : vec4<f32>, @location(0) uv : vec2<f32>, @location(1) at : vec2<f32>, @location(2) @interpolate(flat) k : vec3<f32> };
@vertex fn vs(@builtin(vertex_index) i : u32, @location(0) c : vec4<f32>, @location(1) r : vec4<f32>, @location(2) u : vec4<f32>, @location(3) uv : vec4<f32>) -> O { let q = vec2<f32>(f32(i & 1u), f32((i >> 1u) & 1u)); let w = vec4<f32>(c.xyz + r.xyz * (q.x * 2.0 - 1.0) + u.xyz * (q.y * 2.0 - 1.0), 1.0); var o : O; o.p = vec4<f32>(dot(v.r0, w), dot(v.r1, w), dot(v.r2, w), dot(v.r3, w)); o.uv = vec2<f32>(mix(uv.x, uv.z, q.x), mix(uv.w, uv.y, q.y)); o.at = vec2<f32>(q.x * r.w, q.y * ${TALL}.0); o.k = vec3<f32>(c.w, u.w, r.w); return o; }
@fragment fn fs(i : O) -> @location(0) vec4<f32> { var c = textureSample(t, s, i.uv); let e = min(min(i.at.x, i.k.z - i.at.x), min(i.at.y, ${TALL}.0 - i.at.y)); if (i.k.y > 0.5 && e < 3.0) { c = vec4<f32>(0.81, 0.46, 0.07, 1.0) * c.a; } return c * i.k.x; }` });
      p = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: [{ arrayStride: 80, stepMode: 'instance', attributes: [0, 1, 2, 3].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })) }] }, fragment: { module: mod, entryPoint: 'fs', targets: [{ format: P.colorFormat, writeMask: 7, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] }, primitive: { topology: 'triangle-strip', cullMode: 'none' }, depthStencil: { format: P.depthFormat, depthWriteEnabled: false, depthCompare: 'greater-equal' }, multisample: { count: P.samples } });
      p.smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 2 }); p.bufs = []; p.groups = []; this.pipes.set(key, p);
    }
    return p;
  }
  draw(pass, VP, eye) {
    if (!this.n || !this.tex) return; const p = this.pipe(), dev = this.player.device; if (!p.bufs[eye]) p.bufs[eye] = dev.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); if (!p.groups[eye]) p.groups[eye] = dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: p.bufs[eye] } }, { binding: 1, resource: this.tex.createView() }, { binding: 2, resource: p.smp }] });
    dev.queue.writeBuffer(p.bufs[eye], 0, new Float32Array(VP)); pass.setPipeline(p); pass.setBindGroup(0, p.groups[eye]); pass.setVertexBuffer(0, this.buf); pass.draw(4, this.n);
  }
}
