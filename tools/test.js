#!/usr/bin/env node
// Rules and physics tests, no dependencies:  node tools/test.js
'use strict';
const assert = require('assert');
const C = require('../js/core.js');
const { Game, MAZES, W, H } = C;
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let failed = 0;
const ONE_EACH = MAZES.map((_, i) => i + 1);          // level n uses maze n
const test = (name, fn) => { try { const r = fn(); console.log('ok   ' + name + (r ? '  - ' + r : '')); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 3).join('\n     ')); } };
const play = (o) => { const g = new Game(Object.assign({ random: rng(1) }, o)); g.phase = 'play'; return g; };

// A bot that plays with tilt only: steers toward the nearest dot, away from chasers.
function bot(g, fearless) {
  const bx = Math.floor(g.ball.x), by = Math.floor(g.ball.y);
  const danger = new Map();
  if (!fearless) for (const b of g.chasers) if ((b.state === 'roam' || b.state === 'leave') && !b.scared) {
    const q = [[Math.floor(b.x), Math.floor(b.y), 0]], s = new Set([q[0][0] + ',' + q[0][1]]);
    while (q.length) { const [x, y, d] = q.shift(); const k = x + ',' + y;
      danger.set(k, Math.min(d, danger.has(k) ? danger.get(k) : 99)); if (d > 9) continue;
      for (const v of C.DIRS) { const nx = x + v.x, ny = y + v.y, nk = nx + ',' + ny;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H || g.solid(nx, ny) || s.has(nk)) continue; s.add(nk); q.push([nx, ny, d + 1]); } } }
  const start = bx + ',' + by, seen = new Map([[start, null]]), q = [[bx, by, 0]];
  let goal = null, far = null, farScore = -1;
  while (q.length) {
    const [x, y, d] = q.shift(), k = x + ',' + y, dg = danger.has(k) ? danger.get(k) : 99;
    if (d && dg <= d * 1.15 + 1) continue;
    const c = g.dots[y] && g.dots[y][x];
    if ((c === '.' || c === 'o') && d) { goal = k; break; }
    if (dg - d > farScore && d) { farScore = dg - d; far = k; }
    for (const v of C.DIRS) { let nx = x + v.x, ny = y + v.y; if (nx < -1) nx = W; if (nx > W) nx = -1; if (ny < -1) ny = H; if (ny > H) ny = -1;
      const nk = nx + ',' + ny; if (g.solid(nx, ny) || seen.has(nk)) continue; seen.set(nk, k); q.push([nx, ny, d + 1]); }
  }
  goal = goal || far;
  if (!goal) return;
  let k = goal; while (seen.get(k) !== start && seen.get(k)) k = seen.get(k);
  const [nx, ny] = k.split(',').map(Number);
  let dx = nx - bx, dy = ny - by; if (Math.abs(dx) > 5) dx = -Math.sign(dx); if (Math.abs(dy) > 5) dy = -Math.sign(dy);
  g.tilt = { x: dx, y: dy };
}
function run(g, seconds, fearless, check) {
  if (fearless) g.contact = () => {};
  const lvl = g.level; let t = 0, n = 0;
  while (t < seconds && g.level === lvl && g.phase !== 'over') {
    if (n++ % 6 === 0) bot(g, fearless);
    g.step(C.STEP); t += C.STEP; if (check) check(g);
  }
  return t;
}
const invariants = g => {
  const b = g.ball; assert(isFinite(b.x + b.y + b.vx + b.vy), 'ball NaN');
  assert(!g.solid(Math.floor(b.x), Math.floor(b.y)), `ball in wall ${b.x},${b.y}`);
  for (const e of g.chasers) { assert(isFinite(e.x + e.y));
    if (e.state === 'roam' || e.state === 'home') assert(!g.solid(Math.floor(e.x), Math.floor(e.y)), `chaser ${e.id} in wall ${e.x},${e.y}`); }
  if (g.fruit) assert(!g.solid(Math.floor(g.fruit.x), Math.floor(g.fruit.y)), 'fruit in wall');
};

test('mazes: size, symmetry, 4 pellets, all reachable, no dead ends', () => {
  return MAZES.map((m, i) => {
    assert.equal(m.length, H); const g = play({}); g.map = m; let n = 0;
    assert.equal(m[0], m[30], 'top and bottom openings line up');
    m.forEach(r => { assert.equal(r.length, W); assert.equal(r, [...r].reverse().join('')); });
    assert.equal((m.join('').match(/o/g) || []).length, 4);
    const seen = new Set(['13,23']), q = [[13, 23]];
    while (q.length) { const [x, y] = q.pop(); let exits = 0;
      for (const v of C.DIRS) { const a = x + v.x, b = y + v.y; if (g.solid(a, b)) continue; exits++;
        if (a >= 0 && a < W && b >= 0 && b < H && !seen.has(a + ',' + b)) { seen.add(a + ',' + b); q.push([a, b]); } }
      assert(exits >= 2, `maze ${i + 1} dead end ${x},${y}`); }
    m.forEach((r, y) => [...r].forEach((c, x) => { if ('.o'.includes(c)) { n++; assert(seen.has(x + ',' + y), 'unreachable'); } }));
    return n;
  }).join('/') + ' dots';
});
test('flat phone: ball stays still', () => { const g = play(); g.chasers = []; g.den = () => {}; for (let i = 0; i < 600; i++) g.moveBall(C.STEP); assert.equal(g.ball.x, 14); });
test('tilt signs: right edge down rolls right, top edge raised rolls down', () => {
  const f = { x: 0, y: 0 }, t = (b, g) => C.tiltFrom(C.gravityFromOrientation(b, g, 0), f, 16);
  assert(t(0, 10).x > .4 && Math.abs(t(0, 10).y) < .01); assert(t(0, -10).x < -.4);
  assert(t(10, 0).y > .4); assert(t(-10, 0).y < -.4); assert.deepEqual(t(0, .3), { x: 0, y: 0 });
  assert(Math.hypot(t(80, 0).x, t(80, 0).y) <= 1.0001);
});
test('calibration: holding at 30 degrees counts as flat', () => {
  const flat = C.gravityFromOrientation(30, 0, 0);
  assert.deepEqual(C.tiltFrom(C.gravityFromOrientation(30, 0, 0), flat, 16), { x: 0, y: 0 });
  assert(C.tiltFrom(C.gravityFromOrientation(40, 0, 0), flat, 16).y > .4);
});
test('same speed at 60, 90 and 120 Hz', () => {
  const x = [60, 90, 120].map(hz => { const g = play(); g.chasers = []; g.den = () => {}; g.tilt = { x: 1, y: 0 };
    for (let i = 0; i < hz * .5; i++) g.advance(1 / hz); return g.ball.x; });
  assert(Math.max(...x) - Math.min(...x) < .15, x.join()); return x.map(v => v.toFixed(2)).join(' ');
});
test('more gravity rolls faster', () => {
  const d = [.5, 1, 2].map(gr => { const g = play({ gravity: gr }); g.tilt = { x: .5, y: 0 }; for (let i = 0; i < 24; i++) g.moveBall(C.STEP); return g.ball.x; });
  assert(d[0] < d[1] && d[1] < d[2]);
});
test('top speed follows the slider: 200% is twice 100%', () => {
  const top = [1, 2, 3].map(gravity => { const g = play({ gravity }); g.map = Array.from({ length: H }, (_, y) => (y === 23 ? ' ' : '#').repeat(W)); g.tilt = { x: 1, y: 0 };
    for (let i = 0; i < 240; i++) g.moveBall(C.STEP); return g.ball.vx; });
  assert(Math.abs(top[1] / top[0] - 2) < .05, top.join()); return top.map(v => v.toFixed(1)).join(' / ') + ' tiles per second at 100/200/300%';
});
test('ball takes a side lane at full speed (assist)', () => { let n = 0;
  for (const gravity of [1, 1.5, 2, 2.5, 3]) for (let at = 19.0; at < 20.31; at += .1) { const g = play({ gravity });
    g.map = Array.from({ length: H }, (_, y) => [...Array(W)].map((_, x) => y === 23 || x === 20 ? ' ' : '#').join('')); g.tilt = { x: 1, y: 0 }; g.ball.x = 3;
    while (g.ball.x < at) g.moveBall(C.STEP); g.tilt = { x: .2, y: -1 }; for (let i = 0; i < 90; i++) g.moveBall(C.STEP);
    n++; assert(g.ball.y < 22, `missed at ${gravity * 100}% turning at ${at.toFixed(1)}: ${g.ball.x.toFixed(2)},${g.ball.y.toFixed(2)}`); }
  return n + ' turns';
});
test('fast ball never leaves the lanes and still clears mazes', () => [2, 3].map(gravity => ONE_EACH.map(l => { const g = play({ level: l, gravity }); const t = run(g, 400, true, invariants);
  assert.equal(g.level, l + 1, `${gravity} level ${l} left ${g.left}`); return t.toFixed(0) + 's'; }).join(' ')).join(' | '));
test('side tunnels wrap both ways', () => { for (const s of [-1, 1]) { const g = play(); const y = g.tunnels[0]; g.ball.x = s < 0 ? 2 : 26; g.ball.y = y + .5; g.tilt = { x: s, y: 0 };
  let w = false, px = g.ball.x; for (let i = 0; i < 240; i++) { g.moveBall(C.STEP); if (Math.abs(g.ball.x - px) > 20) w = true; px = g.ball.x; } assert(w); } });
test('top-to-bottom shafts wrap both ways, for ball and chasers', () => { let n = 0;
  for (const l of ONE_EACH) for (const x of play({ level: l }).shafts) for (const s of [-1, 1]) { n++;
    const g = play({ level: l }); g.ball.x = x + .5; g.ball.y = s < 0 ? 1.5 : 29.5; g.tilt = { x: 0, y: s }; let w = false, p = g.ball.y;
    for (let i = 0; i < 180; i++) { g.moveBall(C.STEP); invariants(g); if (Math.abs(g.ball.y - p) > 20) w = true; p = g.ball.y; } assert(w, `ball level ${l} column ${x}`);
    const c = g.chasers[0]; c.x = x + .5; c.y = s < 0 ? 1.5 : 29.5; c.dir = { x: 0, y: s }; w = false; p = c.y;
    for (let i = 0; i < 120; i++) { g.moveChaser(c, C.STEP); if (Math.abs(c.y - p) > 20) w = true; p = c.y; } assert(w, `chaser level ${l} column ${x}`); }
  assert(n > 20); return n + ' passes'; });
test('ball cannot enter the den', () => { const g = play(); g.ball.x = 14; g.ball.y = 11.5; g.tilt = { x: 0, y: 1 }; for (let i = 0; i < 300; i++) g.moveBall(C.STEP); assert(g.ball.y < 12); });
test('scoring: dot 10, pellet 50, chasers 200/400/800/1600', () => {
  const g = play(); const put = c => { g.dots[23][14] = c; g.ball.x = 14.5; g.ball.y = 23.5; const s = g.score; g.eat(); return g.score - s; };
  assert.equal(put('.'), 10); assert.equal(put('o'), 50);
  const pts = g.chasers.map(b => { b.state = 'roam'; b.scared = true; b.x = g.ball.x; b.y = g.ball.y; const s = g.score; g.contact(); return g.score - s; });
  assert.deepEqual(pts, [200, 400, 800, 1600]);
});
test('extra life once, at 10,000', () => { const g = play(); g.addScore(9990); assert.equal(g.lives, 3); g.addScore(10); g.addScore(20000); assert.equal(g.lives, 4); });
test('fruit at 64 and 176 dots, right kind and points per level', () => {
  C.FRUITS.forEach((f, i) => { const g = play({ level: i + 1 }); const at = []; g.contact = () => {};
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g.dots[y][x] === '.' && g.eaten < 180) { g.ball.x = x + .5; g.ball.y = y + .5; g.eat(); if (g.fruit) { at.push(g.eaten); assert.equal(g.fruit.points, f[1]); g.fruit = null; } }
    assert.deepEqual(at, [64, 176]); });
});
test('fruit enters by a tunnel, tours the den, leaves', () => { const ts = [];
  for (let l of ONE_EACH) for (let s = 0; s < 8; s++) { const g = play({ level: l, random: rng(s) }); g.ball.y = g.map.findIndex(r => r.includes('o')) + .5; g.ball.x = g.map[Math.floor(g.ball.y)].indexOf('o') + .5; g.addFruit(); let t = 0; while (g.fruit && t < 60) { invariants(g); g.moveFruit(C.STEP); t += C.STEP; } assert(t > 6 && t < 39.9, 'lasted ' + t + ' level ' + l); ts.push(t); }
  return `${Math.min(...ts).toFixed(0)}-${Math.max(...ts).toFixed(0)} s on the board`; });
test('level table: maze order and fright times', () => {
  assert.deepEqual([1, 2, 12, 13, 24, 25].map(C.mazeFor), [0, 1, 11, 0, 11, 0]);
  assert.equal(C.levelInfo(1).fright, 6); assert.equal(C.levelInfo(17).fright, 0); });
test('all chasers leave the den', () => { for (const l of ONE_EACH) { const g = play({ level: l }); g.contact = () => {}; for (let i = 0; i < 120 * 25; i++) g.step(C.STEP); assert(g.chasers.every(b => b.state === 'roam'), 'level ' + l); } });
test('eaten chasers get home and come back', () => { for (let l of ONE_EACH) { const g = play({ level: l }); g.contact = () => {}; for (let i = 0; i < 120 * 20; i++) g.step(C.STEP);
  g.chasers.forEach(b => b.state = 'home'); for (let i = 0; i < 120 * 12; i++) g.step(C.STEP); assert(g.chasers.every(b => b.state === 'roam'), g.chasers.map(b => b.state).join()); } });
test('dying keeps dots eaten, costs one life, ends after three', () => { const g = play(); let overs = 0; g.dots[23][15] = ' '; const left = g.left;
  for (let i = 0; i < 3; i++) { g.phase = 'play'; g.chasers[0].x = g.ball.x; g.chasers[0].y = g.ball.y; g.chasers[0].state = 'roam'; g.contact(); for (let k = 0; k < 230; k++) g.step(C.STEP); }
  assert.equal(g.phase, 'over'); assert.equal(g.left, left); });
test('every maze can be cleared by tilt alone (bot, chasers harmless)', () => ONE_EACH.map(l => { const g = play({ level: l }); const t = run(g, 400, true, invariants); assert.equal(g.level, l + 1, `level ${l} left ${g.left}`); return t.toFixed(0) + 's'; }).join(' '));
const summary = {};
for (const d of ['easy', 'normal', 'arcade']) test(`bot plays 20 real games, ${d}`, () => { const lv = [], sc = [];
  for (let s = 0; s < 20; s++) { const g = play({ difficulty: d, random: rng(s + 5) }); let t = 0; while (g.phase !== 'over' && t < 1500 && g.level < 12) t += run(g, 300, false, invariants) || 1; lv.push(g.level); sc.push(g.score); }
  const med = a => a.sort((x, y) => x - y)[10]; summary[d] = med(lv); return `median level ${med(lv)}, median score ${med(sc)}`; });
test('easy is easier than arcade', () => assert(summary.easy >= summary.arcade));
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
