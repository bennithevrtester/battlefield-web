#!/usr/bin/env python3
"""The page in real Safari on a hosted Mac: starts a small server, lets safaridriver open the page and runs the test scripts in it.
run.py SITE RESULTS TASK…   a task: script[,argument…][;mock][;live][;query]   (mock: with a made-up headset; live: the page draws by itself, otherwise the script moves it on)
   at:ADDRESS as a task: from here on the page is taken from that address on the web instead (rounds only; pictures cannot be handed over from there)"""
import base64, http.server, json, os, re, struct, sys, threading, time, zlib, urllib.parse, urllib.request, urllib.error, subprocess
SITE, OUT, TASKS = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3:]
HERE, PORT, WD = os.path.dirname(os.path.abspath(__file__)), 8000, 4444
os.makedirs(OUT, exist_ok=True)
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.webp': 'image/webp'}

def png(w, h, a):
    rows = b''.join(b'\0' + a[y * w * 4:(y + 1) * w * 4] for y in range(h)); piece = lambda k, d: struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
    return b'\x89PNG\r\n\x1a\n' + piece(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + piece(b'IDAT', zlib.compress(rows, 6)) + piece(b'IEND', b'')

class Quiet(http.server.ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, *a): pass

class H(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def send(self, code, body, kind='application/octet-stream'):
        self.send_response(code); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control', 'no-store'); self.end_headers()
        try: self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError): pass
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); p = urllib.parse.unquote(u.path)
        if p == '/': p = '/index.html'
        if p == '/auto.html':
            s = open(os.path.join(SITE, 'index.html'), encoding='utf-8').read(); s = s.replace('<head>', '<head>\n<script src="/_t/mockxr.js"></script>', 1) if 'mock=1' in u.query else s; return self.send(200, s.replace('</body>', '<script src="/_t/auto.js"></script>\n</body>').encode(), TYPES['.html'])
        if p in ('/plain.html', '/nogpu.html', '/gpuonly.html'):          # (what of the page can be seen at all: a plain page, ours without WebGPU, a plain one with a WebGPU device and canvas)
            s = open(os.path.join(SITE, 'index.html'), encoding='utf-8').read()
            if p == '/nogpu.html': s = s.replace('<head>', '<head>\n<script>Object.defineProperty(navigator, "gpu", { configurable: true, value: undefined });</script>', 1)
            else: s = '<!DOCTYPE html><body style="background:#224;color:#fff;font:40px sans-serif">A plain page<div style="position:fixed;right:20px;top:20px;background:#a40;padding:20px">fixed</div>' + ('' if p == '/plain.html' else '<canvas id="c" width="300" height="200"></canvas><script type="module">const a = await navigator.gpu.requestAdapter(), d = await a.requestDevice(), x = document.getElementById("c").getContext("webgpu"); x.configure({ device: d, format: navigator.gpu.getPreferredCanvasFormat() }); const go = () => { const e = d.createCommandEncoder(); e.beginRenderPass({ colorAttachments: [{ view: x.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, .6, 0, 1] }] }).end(); d.queue.submit([e.finish()]); requestAnimationFrame(go); }; go(); window.ran = true;</script>')
            return self.send(200, s.encode(), TYPES['.html'])
        if p == '/mock.html':
            s = open(os.path.join(SITE, 'index.html'), encoding='utf-8').read().replace('<head>', '<head>\n<script src="/_t/mockxr.js"></script>', 1); return self.send(200, s.encode(), TYPES['.html'])
        other = re.match(r'/battlefield-web-\d+/', p)          # (the repositories with the other battles lie beside the page's own, as on the web)
        f = os.path.normpath(os.path.join(HERE, 't', p[4:]) if p.startswith('/_t/') else os.path.join(os.path.dirname(SITE), p[1:]) if other else SITE + p)
        if not (f.startswith(SITE) or f.startswith(HERE) or other and f.startswith(os.path.join(os.path.dirname(SITE), other[0][1:]))) or not os.path.isfile(f): return self.send(404, b'')
        self.send(200, open(f, 'rb').read(), TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'))
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0)); b = self.rfile.read(n); name = os.path.basename(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get('name', ['x'])[0])
        if b.startswith(b'raw:'): _, w, h, x = b.split(b':', 3); b = png(int(w), int(h), base64.b64decode(x))
        if b.startswith(b'data:'): b = base64.b64decode(b.split(b',', 1)[1])
        open(os.path.join(OUT, name), 'wb').write(b); self.send(200, b'ok', 'text/plain')

# a script that comes to a standstill tells after fourteen minutes where it stands
WATCH = '''const nap = ms => new Promise(r => setTimeout(r, ms)), gone = (async () => { for (;;) { await nap(3000); if (window.hx && hx.player && hx.player.lost && !hx.gone_on_purpose) return nap(5000); } })(), watch = Promise.race([nap(1500000), gone]).then(async () => { const P = window.hx && hx.player; if (!P) return { hung: 'no page' }; let gpu = 'no answer', dec = 'no answer'; await Promise.race([P.device.queue.onSubmittedWorkDone().then(() => { gpu = 'answers'; }), nap(6000)]);
await Promise.race([(async () => { const a = new Uint8Array(await new Response(new Blob([new Uint8Array(100000)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); dec = a.length; })(), nap(6000)]);
const pipes = []; if (hx.B) for (let k = 0; k < hx.B.Out[14]; k++) if (!P.pipe(hx.B, k).pipe) pipes.push(k); return { hung: true, loadtext: document.getElementById('loadtext').textContent, loading: hx.ui.loading, battle: hx.B && [hx.B.id, hx.B.frames, hx.B.waiting], gpu, dec, lost: P.lost, errors: P.errors, unpacking: P.hands && { workers: P.hands.all.map(w => w.busy), open: [...P.hands.jobs.values()].map(j => [j.f, j.n, j.how && Object.keys(j.how).join()]) }, files: [...P.files.keys()], pipes, log: hx.steady && hx.steady.log.slice(-5), seen: document.visibilityState }; });'''

def wd(method, path, body=None, wait=60):
    r = urllib.request.Request(f'http://127.0.0.1:{WD}{path}', method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=wait) as x: return json.loads(x.read())['value']
    except urllib.error.HTTPError as e: raise RuntimeError(e.read().decode()[:600])

def vision():
    """Safari in the simulator of the Vision Pro: no driver there, the page itself hands over its results."""
    run = lambda *c, t=600: subprocess.run(c, capture_output=True, text=True, timeout=t)
    dev = json.loads(run('xcrun', 'simctl', 'list', 'devices', 'available', '-j').stdout)['devices']; have = [(k, d) for k, v in dev.items() if 'xrOS' in k or 'visionOS' in k for d in v]; print('simulators:', [(k.split('.')[-1], d['name']) for k, d in have], flush=True)
    if not have: return
    key = lambda x: [int(n) for n in x[0].split('.')[-1].split('-')[1:]]; have.sort(key=key); want = os.environ.get('VISION'); pick = [x for x in have if want and want in x[0]] or have[-1:]; rt, d = pick[-1]; u = d['udid']; print('taking', rt, d['name'], flush=True); t0 = time.time()
    print(run('xcrun', 'simctl', 'boot', u).stderr[:300]); r = run('xcrun', 'simctl', 'bootstatus', u, '-b', t=900); print('booted after', round(time.time() - t0), 's', r.stdout[-300:], flush=True); time.sleep(20)
    for dom in ('-g', 'com.apple.mobilesafari', 'com.apple.WebKit.GPU'): print(run('xcrun', 'simctl', 'spawn', u, 'defaults', 'write', dom, 'WebKitAllowWebGPUOnVMs', '-bool', 'YES').stderr[:200])
    for n, task in enumerate(TASKS[1:]):
        parts = task.split(';'); script, *args = parts[0].split(','); tag = f'vision-{n}-{script}' + ('-' + args[0] if args else ''); url = f'http://localhost:{PORT}/auto.html?test=1&auto={script}&args={",".join(args)}&tag={tag}' + ''.join('&' + p.strip('&') for p in parts[1:]); t0 = time.time()
        try: o = run('xcrun', 'simctl', 'openurl', u, url, t=180); print(task, 'opened', o.returncode, o.stderr[:200], flush=True)
        except Exception as e: print('open:', str(e)[:200], flush=True)
        done = os.path.join(OUT, tag + '.json'); snap = lambda k: run('xcrun', 'simctl', 'io', u, 'screenshot', os.path.join(OUT, f'{tag}-screen{k}.png'), t=120)
        for i in range(int(os.environ.get('WAIT', '420')) // 5):
            if os.path.exists(done): break
            time.sleep(5)
            if i == 5: snap(0)
        time.sleep(1); snap(1); print(tag, round(time.time() - t0), 's', open(done).read()[:5000] if os.path.exists(done) else 'no answer', flush=True)

def main():
    threading.Thread(target=Quiet(('127.0.0.1', PORT), H).serve_forever, daemon=True).start()
    if TASKS and TASKS[0] == 'vision': return vision()
    if TASKS and TASKS[0] == 'serve': threading.Event().wait()
    drv = subprocess.Popen(['safaridriver', '-p', str(WD)]); report = []
    for _ in range(60):
        try:
            if wd('GET', '/status', wait=5).get('ready'): break
        except Exception: time.sleep(1)
    top, course, begun = {}, [], [time.time()]
    # What the Mac counts against a process is its footprint (what WebKit's own limit looks at), not only what lies in the memory chips at the moment.
    def size(t): n = re.match(r'([\d.]+)([BKMG])', t); return 0 if not n else float(n[1]) * {'B': 1e-6, 'K': 1 / 1024, 'M': 1, 'G': 1024}[n[2]]
    def watch():
        turn = 0
        while True:
            try:
                who = {}
                for l in subprocess.run(['ps', 'axo', 'pid=,rss=,comm='], capture_output=True, text=True, timeout=20).stdout.splitlines():
                    pid, kb, name = l.strip().split(None, 2); k = 'graphics' if 'WebKit.GPU' in name else 'page' if 'WebKit.WebContent' in name else None
                    if k: who[pid] = k; top[k] = max(top.get(k, 0), int(kb) // 1024)
                now = {}
                for l in subprocess.run(['top', '-l', '1', '-o', 'mem', '-n', '40', '-stats', 'pid,mem,command'], capture_output=True, text=True, timeout=20).stdout.splitlines():
                    w = l.split()
                    if len(w) > 2 and w[0].rstrip('*+-') in who: k = who[w[0].rstrip('*+-')]; now[k] = max(now.get(k, 0), round(size(w[1])))
                for k, v in now.items(): top[k + ' counted'] = max(top.get(k + ' counted', 0), v)
                if turn % 4 == 0 and now: course.append([round(time.time() - begun[0]), now.get('page', 0), now.get('graphics', 0)])
                turn += 1
            except Exception as e: top['fault'] = str(e)[:200]
            time.sleep(2)
    threading.Thread(target=watch, daemon=True).start()
    base = f'http://localhost:{PORT}/'
    for task in TASKS:
        if task.startswith('at:'): base = task[3:]; continue
        top.clear(); course.clear(); begun[0] = time.time(); parts = task.split(';'); script, *args = parts[0].split(','); mock = 'mock' in parts; query = ''.join(p for p in parts[1:] if p.startswith('&')); t0 = time.time(); res = None; sid = None
        try:
            for k in range(3):
                try: sid = wd('POST', '/session', {'capabilities': {'alwaysMatch': {'browserName': 'safari'}}}, 120)['sessionId']; break
                except Exception as e: print('no session yet:', str(e)[:200], flush=True); time.sleep(5)
            wd('POST', f'/session/{sid}/timeouts', {'script': 1600000, 'pageLoad': 120000}); wd('POST', f'/session/{sid}/window/rect', {'width': 1300, 'height': 860})
            wd('POST', f'/session/{sid}/url', {'url': f'{base}{"mock" if mock else "index"}.html?{"live" if "live" in parts else "test"}=1{query}'}, 150)
            for _ in range(120):
                if wd('POST', f'/session/{sid}/execute/sync', {'script': 'return window.hx !== undefined || document.getElementById("loadtext").textContent.length > 3 || document.getElementById("status").textContent.length > 5', 'args': []}): break
                time.sleep(1)
            wd('POST', f'/session/{sid}/execute/sync', {'script': 'if (window.hx) { ' + open(os.path.join(HERE, 't/still.js')).read() + ' }', 'args': []})
            body = open(os.path.join(HERE, 't', script + '.js')).read()
            res = json.loads(wd('POST', f'/session/{sid}/execute/async', {'script': 'const args = arguments[0], done = arguments[1]; (async () => { ' + WATCH + ' return Promise.race([watch, (async () => { ' + body + '\n})()]); })().then(async r => { if (r && r.pngs) { for (const [n, u] of Object.entries(r.pngs)) await fetch("/_put?name=" + encodeURIComponent(n.split("/").pop()), { method: "POST", body: u }); delete r.pngs; } done(JSON.stringify(r)); }).catch(e => done(JSON.stringify({ thrown: String(e && e.stack || e).slice(0, 2000), errors: window.hx && hx.player.errors })));', 'args': [args]}, 1620))
        except Exception as e:
            res = {'driver': str(e)[:800], 'before': res}
            for k in range(3):          # (perhaps the page opened itself anew: what does its own log say?)
                try: res['page'] = wd('POST', f'/session/{sid}/execute/sync', {'script': 'return [location.href, performance.now(), document.getElementById("loadtext").textContent, window.hx ? hx.steady.log.slice(-22) : (localStorage.getItem("hx.log") || "").slice(-3000), window.hx && hx.player.errors]', 'args': []}, 40); break
                except Exception as f: res['page'] = str(f)[:300]; time.sleep(4)
        try:
            subprocess.run(['screencapture', '-x', os.path.join(OUT, f'screen-{len(report)}.png')], timeout=30); wd('DELETE', f'/session/{sid}', wait=60)
        except Exception as e: print('at the end:', str(e)[:200], flush=True)
        report.append({'task': task, 'seconds': round(time.time() - t0, 1), 'most_MB': dict(top), 'course_s_page_graphics': ' '.join('/'.join(map(str, c)) for c in course), 'result': res}); print(json.dumps(report[-1], indent=1, ensure_ascii=False)[:6000], flush=True)
        json.dump(report, open(os.path.join(OUT, 'report.json'), 'w'), indent=1, ensure_ascii=False)
    drv.terminate()
main()
