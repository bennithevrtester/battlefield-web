// Keeps the page steady: measures every picture, takes detail back before it stutters, remembers what happened, and opens the battle again where one was if the browser's graphics give up.
'use strict';
const clock = () => performance.now(), mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const box = (s, k, v) => { try { if (v === undefined) return JSON.parse(s.getItem(k)); if (v === null) s.removeItem(k); else s.setItem(k, JSON.stringify(v)); } catch (e) { /* not allowed here */ } return null; };

export class Steady {
  // o: detail() / setDetail(n) / state() / say(text) / build
  constructor(o) { this.o = o; this.log = box(localStorage, 'hx.log') || []; this.best = box(localStorage, 'hx.best') || {}; this.level = { head: 2, flat: 1, ...(box(localStorage, 'hx.level') || {}) }; this.held = 0; this.gaps = []; this.work = []; this.gpu = 0; this.gpuWait = false; this.beat = 1000 / 90; this.quietUntil = 0; this.bad = 0; this.good = 0; this.cap = 3; this.soft = 1; this.answers = 0; this.slowest = 0; this.beatAt = 0; this.saved = 0; this.stats = null; }

  // ---------------------------------------------------------------- what happened, for a look afterwards
  write(text) { const d = new Date(); this.log.push(`${d.getDate()}.${d.getMonth() + 1}. ${d.toTimeString().slice(0, 8)}  ${text}`); if (this.log.length > 160) this.log.splice(0, this.log.length - 160); box(localStorage, 'hx.log', this.log); }

  // ---------------------------------------------------------------- every picture: how long since the last one, how long the page worked on it
  calm(ms) { this.quietUntil = Math.max(this.quietUntil, clock() + ms); }          // (after a jump, while loading, behind a window of the system: nothing is concluded from that)
  frame(at, work, auto, head) {
    const gap = at - (this.last || at); this.last = at; if (gap <= 0) return; const now = clock(); if (now < this.quietUntil || gap > 1500) { this.gaps.length = this.work.length = 0; this.bad = 0; return; }
    this.gaps.push(gap); this.work.push(work); if (this.stats) { this.stats.gaps.push(gap); this.stats.work.push(work); if (this.gpu) this.stats.gpu.push(this.gpu); }
    if (now - this.beatAt < 1000 || this.gaps.length < 30) return; this.beatAt = now; const s = this.sum(this.gaps, this.work); this.beat = s.beat; this.now = s; this.gaps.length = this.work.length = 0; if (auto) this.judge(s, head);
  }
  // the display's own beat is the pace most pictures keep; a picture is late if it takes half as long again
  sum(gaps, work) { const a = [...gaps].sort((x, y) => x - y), beat = Math.min(17, Math.max(6.5, a[Math.floor(a.length * .2)])); return { beat, fps: 1000 / mean(gaps), late: gaps.filter(x => x > beat * 1.5).length / gaps.length, worst: a[a.length - 1], work: mean(work), gpu: this.gpu }; }
  sent(queue) { if (this.gpuWait) return; this.gpuWait = true; const t = this.gpuSince = clock(); queue.onSubmittedWorkDone().then(() => { this.gpuWait = false; this.answers++; const x = clock() - t; this.slowest = Math.max(this.slowest, x); this.gpu = this.gpu ? this.gpu * .9 + x * .1 : x; }, () => { this.gpuWait = false; }); }

  // no answer from the graphics for a long time, although the page is in sight: they hang. (The first pictures of a battle may take long: everything new is only now carried over.)
  stuck() { return this.gpuWait && clock() - this.gpuSince > (this.answers > 20 ? 20000 : 75000); }

  // ---------------------------------------------------------------- automatic detail: down when pictures come late for a while, up only in the short darkness of a change of place
  // In a headset the system keeps the world still while the head moves, whatever the page does: from about sixty pictures a second on nobody misses any, so more than that is not bought with detail. And the picture itself is never made coarser there:
  // drawn straight into the headset's own it is finest in the middle; any other way that is lost, and everything looks blurred.
  judge(s, head) {
    const slow = head ? s.fps < 57 : s.late > .12 || s.fps < 1000 / s.beat * .85; if (slow) { this.good = this.held = 0; if (++this.bad >= (head ? 5 : 2)) { this.bad = 0; this.down(s, head); } return; }
    this.bad = Math.max(0, this.bad - 1); if (++this.held === 20 && this.level[head ? 'head' : 'flat'] !== this.o.detail()) this.keepLevel(head);
    if (head ? s.fps > 80 && s.gpu < 8.5 && s.work < 6 : s.late < .03 && s.gpu < s.beat * .62 && s.work < s.beat * .5) this.good++; else this.good = Math.max(0, this.good - 2);
  }
  keepLevel(head) { this.level[head ? 'head' : 'flat'] = this.o.detail(); box(localStorage, 'hx.level', this.level); }
  down(s, head) {
    const d = this.o.detail(), why = `${s.fps.toFixed(0)} pictures a second, ${(s.late * 100).toFixed(0)} % late, chip ${s.gpu.toFixed(1)} ms${this.o.chip ? this.o.chip() : ''}, code ${s.work.toFixed(1)} ms`; this.calm(head ? 5000 : 2500);
    if (d > (head && s.fps > 40 ? 1 : 0)) { this.cap = d - 1; this.o.setDetail(d - 1); this.write(`detail ${d} -> ${d - 1}: ${why}`); this.keepLevel(head); }
    else if (!head && this.soft > .66) { this.soft = this.soft > .9 ? .82 : .66; this.write(`picture made ${this.soft} times as fine: ${why}`); this.o.say('A softer picture, so that it stays smooth.'); }
    else if (!this.told) { this.told = true; this.write('still late with everything taken back: ' + why); }
  }
  // called in the darkness of a change of place
  up(head) { if (this.good < 6) return; this.good = 0; if (this.soft < 1) { this.soft = this.soft < .8 ? .82 : 1; this.write(`picture ${this.soft} times as fine again`); return; } const d = this.o.detail(); if (d < this.cap && d < 3) { this.o.setDetail(d + 1); this.held = 0; this.write(`detail ${d} -> ${d + 1}: chip ${this.gpu.toFixed(1)} ms of ${this.beat.toFixed(1)}`); } }
  // another battle, another load: what a test has shown for it counts, otherwise what this device has managed so far
  battle(id, head) { this.answers = 0; this.slowest = 0; this.cap = this.best[id] ?? 3; this.good = this.bad = this.held = 0; this.told = false; this.calm(4000); this.soft = 1; return this.best[id] ?? this.level[head ? 'head' : 'flat']; }

  // ---------------------------------------------------------------- where one is, kept every two seconds: if the browser closes or loses the page, it opens again there
  keep(now) { if (now - this.saved < 2000) return; this.saved = now; const s = this.o.state(); if (s) box(sessionStorage, 'hx.alive', { ...s, at: Date.now() }); }
  over() { box(sessionStorage, 'hx.alive', null); }
  // the graphics have stopped: note it, and start the page anew at the same place (three times at most, then it stays with the message)
  lost(why) { this.write('THE GRAPHICS STOPPED: ' + why); const s = this.o.state() || box(sessionStorage, 'hx.alive'), was = box(sessionStorage, 'hx.again') || { n: 0, at: 0 }, n = Date.now() - was.at < 300000 ? was.n + 1 : 1; this.over(); if (!s || n > 3) return false; box(sessionStorage, 'hx.again', { ...s, n, why, at: Date.now() }); return true; }
  // at the start: is there something to go on with?
  resume() {
    const again = box(sessionStorage, 'hx.again'), alive = box(sessionStorage, 'hx.alive'), fresh = x => x && Date.now() - x.at < 600000; this.over();
    if (fresh(again) && !again.used) { box(sessionStorage, 'hx.again', { ...again, used: true }); return { ...again, text: 'The graphics of the browser had stopped (' + again.why + ').' }; }
    if (fresh(alive)) { this.write(`the browser closed the page by itself: ${alive.id}, detail ${alive.detail}${alive.xr ? ', in the headset' : ''}`); const was = box(sessionStorage, 'hx.again') || { n: 0, at: 0 }, n = Date.now() - was.at < 300000 ? was.n + 1 : 1; box(sessionStorage, 'hx.again', { n, at: Date.now(), used: true }); return n > 3 ? null : { ...alive, text: 'The browser had closed the page.' }; }
    return null;
  }

  // ---------------------------------------------------------------- a measured stretch, for the test of the headset
  begin() { this.gaps.length = this.work.length = 0; this.stats = { gaps: [], work: [], gpu: [] }; }
  end() { const s = this.stats; this.stats = null; if (!s || s.gaps.length < 10) return null; const r = this.sum(s.gaps, s.work); r.gpu = mean(s.gpu); return r; }
  proven(id, level) { this.best[id] = level; box(localStorage, 'hx.best', this.best); }
}
