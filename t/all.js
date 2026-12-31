// BATTLE [WIDTH]: every chapter, every good spot, every commander at each of his moments, small, for a sheet
const [id, wd] = args, w = Number(wd || 480), h = Math.round(w * .61), pngs = {}, out = {}; if (!await hx.open(id)) return { failed: document.getElementById('loadtext').textContent, errors: hx.player.errors }; const { nav } = hx, B = hx.B, a = B.about, X = B.X; hx.fade.now = hx.fade.to = 0; let n = 0; const list = [];
const shot = async (t, steps) => { const k = String(n++).padStart(2, '0'); pngs[`out/all_${id}_${k}.png`] = await hx.still(w, h, steps, .05); list.push([k, t, `${B.Info[0].toFixed(0)} min, ${B.Info[22]} men, ${B.Out[2]} draws`]); };
const tick = () => hx.player.step(B, { eye: hx.eye(), q: [0, 0, 0, 1], scale: 1, fov: 60, aspect: 1.5, near: .05, far: 48000 }, .01), stand = () => { const I = B.Info; hx.place({ x: I[7], z: I[8], face: I[9], scale: I[10], stand: I[11], up: I[12] }); X.Command(14, 0); };
X.Command(1, 1); for (const c of a.chapters || []) { X.Command(3, c.t + .3); if (c.view) hx.place(c.view); await shot('chapter: ' + (c.title && (c.title.en || c.title) || c.t), 4); }
for (const s of a.spots || []) { X.Command(3, s.minute); X.Command(4, 0); hx.place({ ...s.view, pitch: s.pitch }); await shot('spot: ' + s.label, 8); }
for (let i = 0; i < a.visits.who.length; i++) for (let p = 0; p < 3; p++) { X.Command(6, 0); X.Command(5, i); tick(); if (p) { X.Command(14, 0); X.Command(8, p); tick(); } stand(); await shot(a.visits.who[i].name + ' ' + (p + 1), 7); }
out.list = list; out.errors = hx.player.errors.slice(0, 5); out.pngs = pngs; return out;
