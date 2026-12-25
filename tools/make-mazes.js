#!/usr/bin/env node
// Designs the 28x31 mazes and writes js/mazes.js:   node tools/make-mazes.js
//
// Every maze is mirrored left/right and has the den and the ring round it. Three kinds:
// side tunnels, top-to-bottom shafts, or both.
// Above and below that, horizontal lanes are joined by vertical ones whose positions
// change from band to band, which gives interlocking T, L and Z shaped blocks. Many
// random candidates are scored and the best, mutually different ones are kept.
// The side lane is never on column 6, so no layout can match the arcade original's grid.
'use strict';
const fs = require('fs'), path = require('path');
const W = 28, H = 31, TRIES = 60000;
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const D = [[0, -1], [-1, 0], [0, 1], [1, 0]];

function candidate(rand, kind) {
  const pick = a => a[Math.floor(rand() * a.length)];
  const side = pick([4, 5]), tunnels = kind === 'shafts' ? [] : pick([[14], [11, 17], [11], [17]]);
  const shafts = kind === 'sides' ? [] : pick([[4], [5], [6], [7], [8], [9], [12], [4, 9], [5, 12], [6, 12]]);
  const cross = tunnels.length ? tunnels : pick([[14], [11, 17], [11], [17]]);
  const rows = [1, pick([4, 5]), 8, 20, 23, 26, 29];
  const clash = (x, near) => near.some(v => v !== x && Math.abs(v - x) < 3);
  const bands = [];                       // x positions of the vertical lanes between two rows
  const band = near => { const xs = rand() < .82 ? [1] : [pick([3, 4])]; for (let x = xs[0] + 3; x <= 12; x++) if (x - xs[xs.length - 1] >= 3 && rand() < .55 && !clash(x, near)) xs.push(x); return xs; };
  bands[0] = band([]); bands[1] = band(bands[0]);
  const up = pick([[9], [12], [9, 12]]), down = pick([[9], [12], [9, 12]]);
  if (up.some(x => clash(x, bands[1]))) return null;
  bands[3] = band([side, ...down]); bands[4] = band(bands[3]); bands[5] = band(bands[4]);
  const E = [], add = (a, b, c, d, f) => E.push([a, b, c, d, !!f]);
  const line = (y, xs, fixed) => { xs = [...new Set(xs)].sort((a, b) => a - b); for (let i = 0; i < xs.length; i++) add(xs[i], y, i + 1 < xs.length ? xs[i + 1] : 14, y, fixed); };
  const vert = (xs, a, b, f) => xs.forEach(x => add(x, a, x, b, f));
  line(rows[0], [...bands[0], ...shafts]); vert(bands[0], rows[0], rows[1]);
  line(rows[1], [...bands[0], ...bands[1]]); vert(bands[1], rows[1], rows[2]);
  line(rows[2], [...bands[1], side, ...up]); vert(up, 8, 11, 1);
  line(11, [9, ...up], 1); line(17, [9, ...down], 1); vert(down, 17, 20, 1);
  const ring = [11, ...cross.filter(t => t === 14), 17];
  for (let i = 0; i + 1 < ring.length; i++) add(9, ring[i], 9, ring[i + 1], 1);
  const long = [8, ...cross, 20]; for (let i = 0; i + 1 < long.length; i++) add(side, long[i], side, long[i + 1], 1);
  for (const t of tunnels) add(-1, t, side, t, 1);
  for (const t of cross) add(side, t, 9, t, 1);
  line(20, [...bands[3], side, ...down]); vert(bands[3], 20, 23);
  line(23, [...bands[3], ...bands[4]]); vert(bands[4], 23, 26);
  line(26, [...bands[4], ...bands[5]]); vert(bands[5], 26, 29); line(29, [...bands[5], ...shafts]);
  for (const x of shafts) { add(x, -1, x, 1, 1); add(x, 29, x, 31, 1); }

  const key = (x, y) => x * 100 + y;
  const ok = edges => {                   // connected, and at least two ways out of every junction
    const deg = new Map(), adj = new Map();
    for (const [a, b, c, d] of edges) {
      const inA = a >= 0 && b >= 0, inC = d < H;            // the outside ends of tunnels do not count
      if (inA) deg.set(key(a, b), (deg.get(key(a, b)) || 0) + 1);
      if (c !== 14 && inC) deg.set(key(c, d), (deg.get(key(c, d)) || 0) + 1);
      if (inA && inC) for (const [p, q] of [[key(a, b), key(c, d)], [key(c, d), key(a, b)]]) (adj.get(p) || adj.set(p, []).get(p)).push(q);
    }
    for (const v of deg.values()) if (v < 2) return false;
    const seen = new Set([key(9, 11)]), q = [key(9, 11)];
    while (q.length) for (const n of adj.get(q.pop()) || []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    return seen.size === adj.size;
  };
  if (!ok(E)) return null;
  let edges = E, size = E.reduce((n, [a, b, c, d]) => n + c - a + d - b, 0);
  const goal = size * (.72 + rand() * .16), loose = E.filter(e => !e[4]).map(e => [rand(), e]).sort((a, b) => a[0] - b[0]);
  for (const [, e] of loose) {
    if (size <= goal) break;
    const next = edges.filter(x => x !== e); if (ok(next)) { edges = next; size -= e[2] - e[0] + e[3] - e[1]; }
  }
  const g = Array.from({ length: H }, () => Array(W).fill('#'));
  for (const [a, b, c, d] of edges) for (let y = Math.max(0, b); y <= Math.min(d, H - 1); y++) for (let x = Math.max(0, a); x <= Math.min(c, 13); x++) {
    const ch = (y > 8 && y < 20 && x !== side) || y === 0 || y === H - 1 ? ' ' : '.'; g[y][x] = g[y][W - 1 - x] = ch; }
  if (g[23][12] === '#' || g[23][13] === '#') return null;       // the start lane crosses the middle
  g[23][13] = g[23][14] = ' ';
  for (const [ty, lo, hi] of [[3, 1, 8], [24, 20, 29]]) {        // a power pellet towards each corner
    let best = null; for (let y = lo; y <= hi; y++) for (let x = 1; x < 8; x++) if (g[y][x] === '.') { const q = (x - 1) * 2 + Math.abs(y - ty); if (!best || q < best[0]) best = [q, x, y]; }
    if (!best) return null; g[best[2]][best[1]] = g[best[2]][W - 1 - best[1]] = 'o';
  }
  for (let y = 13; y < 16; y++) for (let x = 11; x < 17; x++) g[y][x] = '_';
  g[12][13] = g[12][14] = '-';
  return g.map(r => r.join(''));
}

const open = (m, x, y) => y < 0 || y >= H ? x >= 0 && x < W && m[0][x] !== '#' : (x < 0 || x >= W ? m[y][0] !== '#' : '.o '.includes(m[y][x]));
function measure(m) {
  const dots = (m.join('').match(/[.o]/g) || []).length; let junctions = 0, longest = 0;
  const exits = (x, y) => D.filter(([a, b]) => open(m, x + a, y + b));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!open(m, x, y)) continue; const ex = exits(x, y); if (ex.length < 3) continue; junctions++;
    for (let [a, b] of ex) { let cx = x + a, cy = y + b, n = 1;    // walk to the next junction
      while (n < 60 && cx >= 0 && cx < W && cy >= 0 && cy < H) { const e = exits(cx, cy); if (e.length > 2) break; const nx = e.find(([p, q]) => p !== -a || q !== -b); if (!nx) break; [a, b] = nx; cx += a; cy += b; n++; }
      longest = Math.max(longest, n); }
  }
  const seen = new Set(); let shaped = 0, biggest = 0, blocks = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (m[y][x] !== '#' || seen.has(x + y * W)) continue;
    const q = [[x, y]]; seen.add(x + y * W); let n = 0, x0 = x, x1 = x, y0 = y, y1 = y, edge = false;
    while (q.length) { const [a, b] = q.pop(); n++; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); if (!a || !b || a === W - 1 || b === H - 1) edge = true;
      for (const [p, r] of D) { const u = a + p, v = b + r; if (u < 0 || v < 0 || u >= W || v >= H || m[v][u] !== '#' || seen.has(u + v * W)) continue; seen.add(u + v * W); q.push([u, v]); } }
    if (edge) continue; blocks++; biggest = Math.max(biggest, n); if (n < (x1 - x0 + 1) * (y1 - y0 + 1)) shaped++;
  }
  return { dots, junctions, longest, shaped, biggest, blocks };
}
function score(q) {
  if (q.dots < 214 || q.dots > 250 || q.longest > 21) return -1;
  return q.shaped * 3 + q.junctions * .35 - q.longest * .5 - Math.max(0, q.biggest - 26) * .25;
}
const differs = (a, b) => { let n = 0; for (let y = 1; y < 30; y++) if (y < 9 || y > 19) for (let x = 1; x < 14; x++) if ((a[y][x] === '#') !== (b[y][x] === '#')) n++; return n; };

if (require.main === module) {
  const rand = rng(2026), kept = [], KINDS = ['sides', 'both', 'shafts'], found = {};
  for (const kind of KINDS) {
    const pool = found[kind] = [];
    for (let i = 0; i < TRIES; i++) { const m = candidate(rand, kind); if (!m) continue; const q = measure(m), s = score(q); if (s > 0) pool.push({ kind, m, q, s }); }
    pool.sort((a, b) => b.s - a.s);
  }
  // Take turns, so neighbouring levels are of different kinds.
  for (let n = 0; n < 12; n++) {
    const c = found[KINDS[n % 3]].find(c => kept.every(k => differs(k.m, c.m) >= 54));
    if (!c) throw new Error('not enough different mazes'); kept.push(c);
  }
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'mazes.js'),
`// Generated by tools/make-mazes.js - do not edit by hand.
// '#' wall  '.' dot  'o' power pellet  ' ' empty lane  '-' den door  '_' den floor
(function (root) {
  const MAZES = ${JSON.stringify(kept.map(k => k.m), null, 2).replace(/\n/g, '\n  ')};
  if (typeof module !== 'undefined') module.exports = MAZES; else root.MAZES = MAZES;
})(typeof self !== 'undefined' ? self : this);
`);
  kept.forEach((k, i) => console.log(i + 1, k.kind, k.s.toFixed(1), JSON.stringify(k.q)));
}
module.exports = { measure };
