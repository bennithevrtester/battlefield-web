// the map from above where rivers and lakes leave the board: Saratoga, Orléans, Stamford Bridge, Solferino, Syracuse, Yorktown, Tannenberg
const L = [['saratoga', 300, -400, 10, 20, 4200], ['saratoga', 2400, -3800, 190, 20, 900], ['orleans', 0, 0, 20, 20, 2600], ['stamford', 0, 0, 20, 20, 1700], ['solferino', -2600, 5200, 0, 20, 2600], ['syracuse', 0, 0, 20, 20, 4200], ['yorktown', 0, 0, 20, 20, 4200], ['tannenberg', 650, 0, 20, 20, 4200]];
const pngs = {}, out = {}; let now = null;
for (const [k, [id, x, z, face, minute, scale]] of L.entries()) {
  if (now !== id) { if (!await hx.open(id)) { out[id] = ['FAILED', ...hx.player.errors.slice(0, 3)]; now = null; continue; } now = id; hx.fade.now = hx.fade.to = 0; hx.B.X.Command(1, 1); }
  const B = hx.B, X = B.X, v0 = B.about.chapters.find(c => c.view).view; X.Command(3, minute); X.Command(4, 1); hx.place({ ...v0, x, z, face, scale }); pngs[`out/land_${id}_${k}.png`] = await hx.still(640, 384, 5, .05); out[id] = hx.player.errors.length;
}
return { out, errors: hx.player.errors.slice(0, 4), pngs };
