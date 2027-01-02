// How much of the sky a place sees that has something close beside it: under a horse, between a man's arm and his coat, where a boot stands in the grass. Before each eye's picture the near things are
// drawn once more as distances only, half as fine; from these every point looks round in two planes how high its neighbours stand (the horizon method, "ground truth ambient occlusion"), and a smooth
// picture of the answers goes to the programs of the real picture (BfOpen in BfCommon.hlsl).
'use strict';
const TU = GPUTextureUsage, CASTS = new Set(['BfCrowd', 'BfProp', 'BfTerrain', 'BfRubble']);
const TRI = `@vertex fn vs(@builtin(vertex_index) i : u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.5, 1.0); }\n`;
// u.a: how a place on the picture becomes a direction (x = (px * a.x + a.z) * depth), u.b: 1 / depth = z * b.x + b.y; how far a neighbour counts (m); how many points that is at a metre's distance
const LOOK = `struct U { a : vec4<f32>, b : vec4<f32>, size : vec4<f32> }; @group(0) @binding(0) var<uniform> u : U; @group(0) @binding(1) var deep : texture_depth_2d;
${TRI}
fn far(p : vec2<i32>) -> f32 { let z = textureLoad(deep, clamp(p, vec2<i32>(0), vec2<i32>(u.size.xy) - vec2<i32>(1)), 0); return 1.0 / max(z * u.b.x + u.b.y, 1e-6); }
fn at(p : vec2<i32>, d : f32) -> vec3<f32> { return vec3<f32>((vec2<f32>(p) + 0.5) * u.a.xy + u.a.zw, 1.0) * d; }
@fragment fn fs(@builtin(position) q : vec4<f32>) -> @location(0) vec4<f32> {
  let p = vec2<i32>(q.xy); let d = far(p); if (d > 60.0 * u.size.z) { return vec4<f32>(1.0, d, 0.0, 1.0); }
  let P = at(p, d); let dl = far(p + vec2<i32>(-1, 0)); let dr = far(p + vec2<i32>(1, 0)); let du = far(p + vec2<i32>(0, -1)); let db = far(p + vec2<i32>(0, 1));
  var tx = at(p + vec2<i32>(1, 0), dr) - P; if (abs(dl - d) < abs(dr - d)) { tx = P - at(p + vec2<i32>(-1, 0), dl); }
  var ty = at(p + vec2<i32>(0, 1), db) - P; if (abs(du - d) < abs(db - d)) { ty = P - at(p + vec2<i32>(0, -1), du); }
  let V = normalize(-P); var N = normalize(cross(tx, ty)); if (dot(N, V) < 0.0) { N = -N; }
  let wide = clamp(u.b.w * u.b.z / d, 3.0, 140.0); if (wide < 3.5) { return vec4<f32>(1.0, d, 0.0, 1.0); }
  let c = p & vec2<i32>(3); let n0 = f32((c.x * 5 + c.y * 11) & 15) / 16.0; let n1 = f32((c.x * 7 + c.y * 3 + 4) & 15) / 16.0; var open = 0.0;
  for (var s = 0; s < 2; s++) {
    let phi = (f32(s) + n0) * 1.5707963; let w = vec2<f32>(cos(phi), sin(phi)); let D = vec3<f32>(w.x * sign(u.a.x), w.y * sign(u.a.y), 0.0);
    let axis = normalize(cross(D, V)); let flat = N - axis * dot(N, axis); let len = max(length(flat), 1e-4); let T = D - V * dot(D, V); let cn = clamp(dot(flat, V) / len, -1.0, 1.0); let g = sign(dot(flat, T)) * acos(cn);
    var h = vec2<f32>(-1.0, -1.0);
    for (var k = 0; k < 6; k++) { let r = (f32(k) + n1 * 0.9 + 0.15) / 6.0; let off = vec2<i32>(round(w * max(r * r * wide, f32(k) + 1.3)));
      for (var e = 0; e < 2; e++) { let o = select(-off, off, e == 1); let S = at(p + o, far(p + o)) - P; let l = length(S); let fall = clamp(1.0 - (l / u.b.z) * (l / u.b.z), 0.0, 1.0); let cs = mix(-1.0, dot(S, V) / max(l, 1e-4), fall); if (e == 1) { h.y = max(h.y, cs); } else { h.x = max(h.x, cs); } } }
    let a0 = g + max(-acos(clamp(h.x, -1.0, 1.0)) - g, -1.5707963); let a1 = g + min(acos(clamp(h.y, -1.0, 1.0)) - g, 1.5707963);
    open += len * 0.25 * ((-cos(2.0 * a0 - g) + cn + 2.0 * a0 * sin(g)) + (-cos(2.0 * a1 - g) + cn + 2.0 * a1 * sin(g)));
  }
  let fade = clamp(d / (60.0 * u.size.z) * 1.6 - 0.6, 0.0, 1.0); return vec4<f32>(mix(clamp(open * 0.5, 0.0, 1.0), 1.0, fade), d, 0.0, 1.0);
}`;
const SMOOTH = `@group(0) @binding(0) var t : texture_2d<f32>;
${TRI}
@fragment fn fs(@builtin(position) q : vec4<f32>) -> @location(0) vec4<f32> { let p = vec2<i32>(q.xy); let m = vec2<i32>(textureDimensions(t, 0)) - vec2<i32>(1); let c = textureLoad(t, p, 0).xy; var s = 0.0; var w = 0.0;
  for (var y = -2; y <= 1; y++) { for (var x = -2; x <= 1; x++) { let v = textureLoad(t, clamp(p + vec2<i32>(x, y), vec2<i32>(0), m), 0).xy; let k = max(0.0, 1.0 - abs(v.y - c.y) / (0.03 * c.y)) + 1e-4; s += v.x * k; w += k; } } return vec4<f32>(s / w, c.y, 0.0, 1.0); }`;

export class Nook {
  constructor(P) { this.P = P; this.on = true; this.pipes = new Map(); this.sets = []; this.reach = 1.25; }
  // the app's program for a thing, but only where its corners come to lie
  flat(B, p) {
    const P = this.P, T = B.PT, o = p * 8, prog = P.progs[T[o]]; if (!CASTS.has(prog.name) || T[o + 3] !== 0) return null; const e = P.pipe(B, p); if (e.flat !== undefined) return e.flat; if (!e.pipe) return null;
    e.flat = { pipe: null, zero: e.zero, verts: e.verts, crowd: prog.name === 'BfCrowd' };          // (men with so few triangles stand too far off for it)
     const f = e.flat, lay = T[o + 1] * 13, stride = B.LT[lay], st = T[o + 2], sig = P.sigOf(B, T[o + 4]), at = {}; let off = 0; for (let s = 0; s < 12; s++) { const d = B.LT[lay + 1 + s]; if (d) { at[s] = [off, d]; off += d * 4; } }
    const attrs = prog.attrs.map(([loc, sem]) => at[sem] ? [loc, at[sem][0], at[sem][1]] : [loc, -1, 4]), here = attrs.filter(a => a[1] >= 0), gone = attrs.filter(a => a[1] < 0), F = ['float32', 'float32x2', 'float32x3', 'float32x4'], buffers = []; if (attrs.length) buffers.push({ arrayStride: stride, stepMode: 'vertex', attributes: here.map(a => ({ shaderLocation: a[0], offset: a[1], format: F[a[2] - 1] })) }); if (gone.length) buffers.push({ arrayStride: 16, stepMode: 'instance', attributes: gone.map(a => ({ shaderLocation: a[0], offset: 0, format: 'float32x4' })) });
    f.ready = P.lane(() => P.module(prog, 0, sig, true).then(m => P.device.createRenderPipelineAsync({ label: prog.name + ' distances', layout: P.layoutOf(prog, sig, false).pl, vertex: { module: m, entryPoint: prog.entries[0], buffers }, primitive: { topology: 'triangle-list', cullMode: ['none', 'front', 'back'][st & 3], frontFace: 'cw' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' } }))).then(x => { f.pipe = x; }, x => { P.errors.push(prog.name + ' distances: ' + x.message); }); return f;
  }
  tools() {
    if (this.look) return; const dev = this.P.device, make = (code, label) => { const m = dev.createShaderModule({ code, label }); return dev.createRenderPipeline({ label, layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rg16float' }] }, primitive: { topology: 'triangle-list' } }); }; this.look = make(LOOK, 'looking round'); this.smooth = make(SMOOTH, 'smoothing');
  }
  // for one eye: V, P as the picture has them (P as the chip counts it), w and h of the picture, slot of its values. Gives back the place where the answers lie
  draw(enc, B, e, v, P4, slot, scale) {
    const P = this.P, dev = P.device; this.tools(); const w = Math.max(16, Math.round((v.tw || v.w) / 2)), h = Math.max(16, Math.round((v.th || v.h) / 2)); let S = this.sets[e];
    if (!S || S.w !== w || S.h !== h) { if (S) for (const t of [S.d, S.a, S.b, S.out]) P.drop(t); const t = (format, usage) => dev.createTexture({ size: [w, h], format, usage: usage | TU.TEXTURE_BINDING }); S = this.sets[e] = { w, h, d: t('depth32float', TU.RENDER_ATTACHMENT), a: t('rg16float', TU.RENDER_ATTACHMENT), b: t('rg16float', TU.RENDER_ATTACHMENT | TU.COPY_SRC), row: Math.ceil(w / 64) * 64, out: dev.createBuffer({ size: 256 + Math.ceil(w / 64) * 256 * h, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), u: dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
      S.g1 = dev.createBindGroup({ layout: this.look.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: S.u } }, { binding: 1, resource: S.d.createView() }] }); S.g2 = dev.createBindGroup({ layout: this.smooth.getBindGroupLayout(0), entries: [{ binding: 0, resource: S.a.createView() }] }); dev.queue.writeBuffer(S.out, 0, new Uint32Array([w, h, S.row, 0])); }
    const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: S.d.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } }); this.things(pass, B, slot); pass.end();
    // (x on the picture = (P0 x + P2 z) / -z, as the lenses of a headset are not centred; depth as the chip has it: z = (P10 z + P11) / -z)
    const px = 2 / w / P4[0], py = -2 / h / P4[5]; dev.queue.writeBuffer(S.u, 0, new Float32Array([px, py, (-1 + P4[2]) / P4[0], (1 + P4[6]) / P4[5], 1 / P4[11], P4[10] / P4[11], this.reach * scale, 1 / Math.abs(px), w, h, scale, 0]));
    for (const [pipe, group, to] of [[this.look, S.g1, S.a], [this.smooth, S.g2, S.b]]) { const q = enc.beginRenderPass({ colorAttachments: [{ view: to.createView(), loadOp: 'clear', clearValue: [1, 1e5, 0, 1], storeOp: 'store' }] }); q.setPipeline(pipe); q.setBindGroup(0, group); q.draw(3); q.end(); }
    // (handed on as a row of numbers: the ground reads as many pictures already as a program may)
    enc.copyTextureToBuffer({ texture: S.b }, { buffer: S.out, offset: 256, bytesPerRow: S.row * 4 }, [w, h]); return S;
  }
  things(pass, B, slot) {
    const P = this.P, D = B.D, o = B.Out; let last = null, vb = null, ib = null, grp = -1, off = -1; pass.setBindGroup(1, P.viewGroup, [slot * 768]);
    for (let k = o[20]; k < o[20] + o[21] + o[22] + o[23]; k++) { const a = k * 8, f = this.flat(B, D[a]); if (!f || !f.pipe) continue; const m = B.mesh.get(D[a + 3]); if (!m || f.crowd && D[a + 5] < 2000) continue; if (f !== last) { pass.setPipeline(f.pipe); last = f; vb = null; if (f.zero) pass.setVertexBuffer(1, P.zeroVertex); } if (D[a + 1] !== grp || D[a + 2] !== off) { const g = P.group(B, D[a + 1]); pass.setBindGroup(0, g.group, g.ubo ? [D[a + 2]] : []); grp = D[a + 1]; off = D[a + 2]; }
      if (f.verts && m.vb !== vb) { pass.setVertexBuffer(0, m.vb); vb = m.vb; } if (m.ib !== ib) { pass.setIndexBuffer(m.ib, 'uint32'); ib = m.ib; } pass.drawIndexed(D[a + 5], f.zero ? Math.min(D[a + 6], 65536) : D[a + 6], D[a + 4], 0, 0); }
  }
}
