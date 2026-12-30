// for places without a driver (the simulator): waits for the page, runs the test named in the address and hands the result to the server
(async () => {
  const q = new URLSearchParams(location.search), name = q.get('auto'), args = (q.get('args') || '').split(',').filter(x => x), put = (n, b) => fetch('/_put?name=' + encodeURIComponent(n), { method: 'POST', body: b }), tag = q.get('tag') || name; await put(tag + '-begun.txt', navigator.userAgent);
  const wait = ms => new Promise(r => setTimeout(r, ms)), ready = () => window.hx || (document.getElementById('loadtext') || {}).textContent || (document.getElementById('status') || {}).textContent; for (let i = 0; i < 240 && !ready(); i++) await wait(500);
  let r; try { if (window.hx) (0, eval)(await (await fetch('/_t/still.js')).text()); const body = await (await fetch('/_t/' + name + '.js')).text(); r = await new Function('args', 'return (async () => { ' + body + '\n})()')(args); } catch (e) { r = { thrown: String(e && e.stack || e).slice(0, 2000), errors: window.hx && hx.player.errors }; }
  if (r && r.pngs) { for (const [n, u] of Object.entries(r.pngs)) await put(tag + '-' + n.split('/').pop(), u); delete r.pngs; } await put(tag + '.json', JSON.stringify(r, null, 1));
})();
