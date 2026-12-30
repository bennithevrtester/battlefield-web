// BATTLE: the page as anyone has it, drawing by itself; then its own test of the device, and its report
const id = args[0]; if (!await hx.open(id)) return { failed: document.getElementById('loadtext').textContent, errors: hx.player.errors }; const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(9000); const first = { ...hx.steady.now, detail: hx.ui.detail };
await hx.check([id]); await wait(4000); return { first, now: { ...hx.steady.now, detail: hx.ui.detail }, tests: hx.steady.tests, best: hx.steady.best, report: hx.report(60), errors: hx.player.errors.slice(0, 8) };
