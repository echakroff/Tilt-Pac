// Game rules and physics. No DOM in here, so tools/test.js can run it in Node.
// Units: 1 = one maze tile, seconds, and a tile's centre is at (col + .5, row + .5).
(function (root) {
  'use strict';
  const MAZES = typeof module !== 'undefined' ? require('./mazes.js') : root.MAZES;

  const W = 28, H = 31;
  const STEP = 1 / 120;            // fixed physics step: same speed on 60, 90 and 120 Hz screens
  const FULL = 9.47;               // arcade "100%" speed, in tiles per second

  // ---- Tuning -------------------------------------------------------------
  const TUNE = {
    drag: 4.2,                     // 1/s. Higher = stops sooner, less marble-like
    accel: 4.2 * FULL * 1.05,      // tiles/s^2 at full tilt with gravity 100%
    radius: 0.33,                  // collision radius (it is drawn bigger; lanes are drawn wider too)
    bounce: 0.22,                  // speed kept when hitting a wall
    assist: 16,                    // how strongly a turn pulls the ball onto the new lane, 0 = off
    catchDist: 0.85,               // chaser and ball centres closer than this = contact
  };
  // Chaser speed multiplier. "arcade" is the full table speed below.
  const DIFFICULTY = { easy: 0.62, normal: 0.78, arcade: 1 };

  // ---- Level tables ---------------------------------------------------------
  const FRUITS = [['cherry', 100], ['strawberry', 200], ['orange', 500], ['pretzel', 700],
                  ['apple', 1000], ['pear', 2000], ['banana', 5000]];
  const FRIGHT = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1, 0];
  function levelInfo(level) {
    const band = level === 1 ? 0 : level < 5 ? 1 : level < 21 ? 2 : 3;
    return {
      ball:   [0.80, 0.90, 1.00, 0.90][band],
      chaser: [0.75, 0.85, 0.95, 0.95][band],
      tunnel: [0.40, 0.45, 0.50, 0.50][band],
      scared: [0.50, 0.55, 0.60, 0.60][band],
      rushAt: [20, 30, 40, 40][band],          // dots left when the red chaser speeds up
      fright: FRIGHT[Math.min(level, FRIGHT.length) - 1],
      opening: level < 5 ? 7 : 5,              // seconds of opening scatter
      release: level === 1 ? [0, 0, 30, 60] : level === 2 ? [0, 0, 0, 50] : [0, 0, 0, 0],
      idle: level < 5 ? 4 : 3,                 // seconds without eating before one is let out
      maze: mazeFor(level),
    };
  }
  // A different maze every level, then round again.
  const mazeFor = level => (level - 1) % MAZES.length;

  const DIRS = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];
  const CORNERS = [{ x: 25, y: 0 }, { x: 2, y: 0 }, { x: 27, y: 30 }, { x: 0, y: 30 }];
  const DOOR = { x: 14, y: 11.5 };
  const same = (a, b) => a.x === b.x && a.y === b.y;
  const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;

  class Game {
    constructor(opts) {
      opts = opts || {};
      this.random = opts.random || Math.random;
      this.difficulty = opts.difficulty || 'normal';
      this.gravity = opts.gravity || 1;
      this.tilt = { x: 0, y: 0 };              // -1..1 each axis, set by the input code
      this.score = 0; this.lives = 3; this.bonusGiven = false;
      this.events = [];                        // drained by the UI for sound and effects
      this.acc = 0;
      this.loadLevel(opts.level || 1);
    }

    emit(type, data) { this.events.push(Object.assign({ type }, data)); }

    loadLevel(n) {
      this.level = n;
      this.info = levelInfo(n);
      this.map = MAZES[this.info.maze];
      this.dots = this.map.map(r => r.split(''));
      this.left = 0;
      for (const r of this.dots) for (const ch of r) if (ch === '.' || ch === 'o') this.left++;
      this.total = this.left;
      this.eaten = 0;
      // Rows open at the sides and columns open at the top and bottom.
      this.tunnels = []; this.shafts = [];
      this.map.forEach((r, y) => { if (r[0] !== '#') this.tunnels.push(y); });
      for (let x = 0; x < W; x++) if (this.map[0][x] !== '#') this.shafts.push(x);
      this.afterDeath = false;
      this.spawn();
      this.phase = 'ready'; this.timer = 2.2;
    }

    // Positions for a new life. Eaten dots stay eaten.
    spawn() {
      this.ball = { x: 14, y: 23.5, vx: 0, vy: 0, dir: DIRS[1] };
      const mk = (id, x, y, state, dir) => ({ id, x, y, state, dir, scared: false, dots: 0, bob: 1 });
      this.chasers = [
        mk(0, 14, 11.5, 'roam', DIRS[1]),
        mk(1, 14, 14.5, 'den', DIRS[2]),
        mk(2, 12, 14.5, 'den', DIRS[0]),
        mk(3, 16, 14.5, 'den', DIRS[0]),
      ];
      this.fright = 0; this.combo = 0; this.modeTime = 0; this.mode = 'scatter';
      this.sinceDot = 0; this.lifeDots = 0;
      this.fruit = null;
      this.freeze = 0;
    }

    cell(x, y) {
      if (y < 0 || y >= H) return x >= 0 && x < W && this.map[0][x] !== '#' ? ' ' : '#';
      if (x < 0 || x >= W) return this.map[y][0] !== '#' ? ' ' : '#';
      return this.map[y][x];
    }
    solid(x, y) { const c = this.cell(x, y); return c === '#' || c === '-' || c === '_'; }
    inTunnel(x, y) {
      const r = Math.floor(y);
      if (y < 1 || y > H - 1) return true;
      return this.tunnels.includes(r) && (x < 5 || x > W - 5);
    }

    // Off one edge, back on the opposite one.
    wrap(m) {
      if (m.x < -1) m.x += W + 2; else if (m.x > W + 1) m.x -= W + 2;
      if (m.y < -1) m.y += H + 2; else if (m.y > H + 1) m.y -= H + 2;
    }

    // Advance by real elapsed time.
    advance(dt) {
      this.acc += Math.min(dt, 0.1);
      while (this.acc >= STEP) { this.acc -= STEP; this.step(STEP); }
    }

    step(dt) {
      switch (this.phase) {
        case 'ready':
          this.timer -= dt; if (this.timer <= 0) this.phase = 'play';
          return;
        case 'dying':
          this.timer -= dt;
          if (this.timer <= 0) {
            if (this.lives <= 0) { this.phase = 'over'; this.emit('over'); }
            else { this.afterDeath = true; this.spawn(); this.phase = 'ready'; this.timer = 1.6; }
          }
          return;
        case 'clear':
          this.timer -= dt; if (this.timer <= 0) this.loadLevel(this.level + 1);
          return;
        case 'play': break;
        default: return;
      }
      // Short stop after eating a chaser; only the eyes-home ones keep moving.
      if (this.freeze > 0) {
        this.freeze -= dt;
        for (const b of this.chasers) if (b.state === 'home' || b.state === 'enter') this.moveChaser(b, dt);
        return;
      }
      this.moveBall(dt);
      this.eat();
      if (this.phase !== 'play') return;
      this.modes(dt);
      this.den(dt);
      for (const b of this.chasers) this.moveChaser(b, dt);
      this.moveFruit(dt);
      this.contact();
    }

    // ---- Ball ----------------------------------------------------------------
    moveBall(dt) {
      const b = this.ball, a = TUNE.accel * this.gravity;
      const tx = this.tilt.x, ty = this.tilt.y;
      b.vx += (tx * a - b.vx * TUNE.drag) * dt;
      b.vy += (ty * a - b.vy * TUNE.drag) * dt;
      this.assist(dt);
      // Top speed rises with the slider: 200% is twice the arcade speed for the level.
      const cap = FULL * this.info.ball * Math.max(1, this.gravity), sp = Math.hypot(b.vx, b.vy);
      if (sp > cap) { b.vx *= cap / sp; b.vy *= cap / sp; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      this.collide();
      this.wrap(b);
      if (Math.hypot(b.vx, b.vy) > 0.6) {
        b.dir = Math.abs(b.vx) > Math.abs(b.vy) ? DIRS[b.vx > 0 ? 3 : 1] : DIRS[b.vy > 0 ? 2 : 0];
      }
    }

    // A rolling ball overshoots side lanes that a joystick player would take cleanly.
    // When the phone is tilted mostly towards an open side lane, ease the ball onto
    // that lane's centre line. It never adds speed along the lane.
    assist(dt) {
      if (!TUNE.assist) return;
      const b = this.ball, tx = this.tilt.x, ty = this.tilt.y;
      if (Math.hypot(tx, ty) < 0.12) return;
      const cx = Math.floor(b.x), cy = Math.floor(b.y), fast = Math.max(1, this.gravity);
      const k = Math.min(1, TUNE.assist * fast * fast * dt), pull = 12 * fast;
      if (Math.abs(ty) > Math.abs(tx) * 1.15) {
        if (!this.solid(cx, cy + Math.sign(ty))) b.vx += ((cx + .5 - b.x) * pull - b.vx) * k;
      } else if (Math.abs(tx) > Math.abs(ty) * 1.15) {
        if (!this.solid(cx + Math.sign(tx), cy)) b.vy += ((cy + .5 - b.y) * pull - b.vy) * k;
      }
    }

    collide() {
      const b = this.ball, r = TUNE.radius;
      let hit = 0;
      for (let y = Math.floor(b.y - r); y <= Math.floor(b.y + r); y++) {
        for (let x = Math.floor(b.x - r); x <= Math.floor(b.x + r); x++) {
          if (!this.solid(x, y)) continue;
          const px = Math.max(x, Math.min(b.x, x + 1)), py = Math.max(y, Math.min(b.y, y + 1));
          let dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy);
          if (d >= r) continue;
          if (d < 1e-9) { dx = 0; dy = -1; d = 1; b.y = y - r; }
          else { b.x += dx / d * (r - d); b.y += dy / d * (r - d); }
          const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            const e = vn < -2 ? 1 + TUNE.bounce : 1;
            b.vx -= vn * nx * e; b.vy -= vn * ny * e;
            hit = Math.max(hit, -vn);
          }
        }
      }
      if (hit > 2.5) this.emit('bump', { speed: hit });
    }

    eat() {
      const x = Math.floor(this.ball.x), y = Math.floor(this.ball.y);
      const c = this.dots[y] && this.dots[y][x];
      this.sinceDot += STEP;
      if (c !== '.' && c !== 'o') return;
      this.dots[y][x] = ' ';
      this.left--; this.eaten++; this.lifeDots++; this.sinceDot = 0;
      if (!this.afterDeath) {
        // Only the first chaser still waiting counts dots.
        const next = this.chasers.find(b => b.state === 'den');
        if (next) next.dots++;
      }
      if (c === 'o') {
        this.addScore(50); this.emit('pellet');
        this.combo = 0; this.fright = this.info.fright;
        for (const b of this.chasers) {
          if (b.state === 'home' || b.state === 'enter') continue;
          b.scared = this.fright > 0;
          if (b.state === 'roam') b.turn = true;
        }
      } else { this.addScore(10); this.emit('dot'); }
      if (this.eaten === 64 || this.eaten === 176) this.addFruit();
      if (this.left === 0) { this.phase = 'clear'; this.timer = 2.4; this.fruit = null; this.emit('clear'); }
    }

    addScore(n) {
      this.score += n;
      if (!this.bonusGiven && this.score >= 10000) { this.bonusGiven = true; this.lives++; this.emit('life'); }
    }

    // ---- Chasers --------------------------------------------------------------
    modes(dt) {
      if (this.fright > 0) {
        this.fright -= dt;
        if (this.fright <= 0) { this.fright = 0; for (const b of this.chasers) b.scared = false; }
        return;
      }
      this.modeTime += dt;
      if (this.mode === 'scatter' && this.modeTime >= this.info.opening) {
        this.mode = 'chase';
        for (const b of this.chasers) if (b.state === 'roam') b.turn = true;
      }
    }

    den() {
      const next = this.chasers.find(b => b.state === 'den');
      if (!next) return;
      const need = this.afterDeath ? [0, 7, 17, 32][next.id] : this.info.release[next.id];
      const have = this.afterDeath ? this.lifeDots : next.dots;
      if (have >= need || this.sinceDot > this.info.idle) { next.state = 'leave'; this.sinceDot = 0; }
    }

    chaserSpeed(b) {
      if (b.state === 'home' || b.state === 'enter') return FULL * 1.6;
      let p;
      if (b.state === 'den' || b.state === 'leave') p = 0.4;
      else if (this.inTunnel(b.x, b.y)) p = this.info.tunnel;
      else if (b.scared) p = this.info.scared;
      else {
        p = this.info.chaser;
        if (b.id === 0) {
          if (this.left <= this.info.rushAt / 2) p += 0.10;
          else if (this.left <= this.info.rushAt) p += 0.05;
        }
      }
      return FULL * p * DIFFICULTY[this.difficulty];
    }

    target(b) {
      if (b.state === 'home') return { x: 13, y: 11 };
      const px = Math.floor(this.ball.x), py = Math.floor(this.ball.y), d = this.ball.dir;
      if (this.mode === 'scatter' && !(b.id === 0 && this.left <= this.info.rushAt)) return CORNERS[b.id];
      if (b.id === 0) return { x: px, y: py };
      if (b.id === 1) return { x: px + d.x * 4, y: py + d.y * 4 };
      if (b.id === 2) {
        const r = this.chasers[0], ax = px + d.x * 2, ay = py + d.y * 2;
        return { x: 2 * ax - Math.floor(r.x), y: 2 * ay - Math.floor(r.y) };
      }
      return dist2(b.x, b.y, px, py) > 64 ? { x: px, y: py } : CORNERS[3];
    }

    choose(m, target, random) {
      const x = Math.floor(m.x), y = Math.floor(m.y);
      const opts = DIRS.filter(d => !(d.x === -m.dir.x && d.y === -m.dir.y) && !this.solid(x + d.x, y + d.y));
      if (!opts.length) return { x: -m.dir.x, y: -m.dir.y };
      if (random) return opts[Math.floor(this.random() * opts.length)];
      let best = opts[0], bd = Infinity;
      for (const d of opts) {
        const q = dist2(x + d.x, y + d.y, target.x, target.y);
        if (q < bd) { bd = q; best = d; }
      }
      return best;
    }

    // Shortest way to a goal tile. Used where "head roughly that way" could circle
    // for ever: chasers going home, and fruit.
    route(m, goal) {
      const key = goal.x + ',' + goal.y;
      if (this.routeMap !== this.map) { this.routeMap = this.map; this.routes = {}; }
      let dist = this.routes[key];
      if (!dist) {
        dist = this.routes[key] = new Map([[key, 0]]);
        const q = [goal];
        for (let i = 0; i < q.length; i++) for (const d of DIRS) {
          const x = q[i].x + d.x, y = q[i].y + d.y, k = x + ',' + y;
          if (x < -1 || x > W || y < -1 || y > H || dist.has(k) || this.solid(x, y)) continue;
          dist.set(k, dist.get(q[i].x + ',' + q[i].y) + 1); q.push({ x, y });
        }
      }
      const x = Math.floor(m.x), y = Math.floor(m.y);
      let best = m.dir, bd = Infinity;
      for (const d of DIRS) {
        const v = dist.get((x + d.x) + ',' + (y + d.y));
        if (v !== undefined && v < bd) { bd = v; best = d; }
      }
      return best;
    }

    // Move along lanes, calling pick() at each tile centre.
    roll(m, amount, pick) {
      for (let guard = 0; amount > 1e-9 && guard < 6; guard++) {
        const along = m.dir.x ? m.x : m.y, s = m.dir.x || m.dir.y;
        // distance to the next centre strictly ahead
        let to = s > 0 ? Math.floor(along - .5 + 1e-9) + 1.5 - along : along - (Math.ceil(along - .5 - 1e-9) - .5);
        const go = Math.min(to, amount);
        m.x += m.dir.x * go; m.y += m.dir.y * go; amount -= go;
        if (go === to) {
          if (m.dir.x) m.x = Math.floor(m.x) + .5; else m.y = Math.floor(m.y) + .5;
          this.wrap(m);
          if (pick() === false) return;
        }
      }
    }

    moveChaser(b, dt) {
      const go = this.chaserSpeed(b) * dt;
      if (b.state === 'den') {
        b.y += b.bob * go; if (b.y > 15) b.bob = -1; if (b.y < 14) b.bob = 1;
        b.dir = b.bob > 0 ? DIRS[2] : DIRS[0];
        return;
      }
      if (b.state === 'leave') {
        if (Math.abs(b.x - 14) > go) { b.dir = DIRS[b.x < 14 ? 3 : 1]; b.x += b.dir.x * go; return; }
        b.x = 14; b.dir = DIRS[0]; b.y -= go;
        if (b.y <= DOOR.y) { b.y = DOOR.y; b.state = 'roam'; b.turn = false; b.dir = DIRS[1]; }
        return;
      }
      if (b.state === 'enter') {
        b.dir = DIRS[2]; b.y += go;
        if (b.y >= 14.5) { b.y = 14.5; b.state = 'leave'; b.scared = false; }
        return;
      }
      if (b.turn) { b.dir = { x: -b.dir.x, y: -b.dir.y }; b.turn = false; }
      if (b.state === 'home' && Math.abs(b.y - DOOR.y) < .01 && Math.abs(b.x - 14) <= go + 1e-6) {
        b.x = 14; b.state = 'enter'; return;
      }
      this.roll(b, go, () => {
        // For the opening scatter the first two wander at random, as in the arcade game.
        if (b.state === 'home') {
          const at = this.target(b);        // the tile left of the door; the door is on its right edge
          b.dir = Math.floor(b.x) === at.x && Math.floor(b.y) === at.y ? DIRS[3] : this.route(b, at);
          return;
        }
        const wander = b.state === 'roam' && (b.scared || (this.mode === 'scatter' && b.id < 2));
        b.dir = this.choose(b, this.target(b), wander);
      });
    }

    contact() {
      const p = this.ball;
      for (const b of this.chasers) {
        if (b.state !== 'roam' && b.state !== 'leave') continue;
        if (dist2(p.x, p.y, b.x, b.y) > TUNE.catchDist ** 2) continue;
        if (b.scared) {
          const pts = 200 << Math.min(this.combo, 3);
          this.combo++; this.addScore(pts);
          b.scared = false;
          b.state = b.state === 'roam' ? 'home' : 'enter';
          this.freeze = 0.45;
          this.emit('catch', { x: b.x, y: b.y, points: pts });
          return;
        }
        this.lives--; this.phase = 'dying'; this.timer = 1.7; this.fruit = null;
        this.emit('death');
        return;
      }
    }

    // ---- Fruit ------------------------------------------------------------------
    addFruit() {
      const kind = this.level <= 7 ? this.level - 1 : Math.floor(this.random() * 7);
      const p = this.portal();
      this.fruit = { kind, name: FRUITS[kind][0], points: FRUITS[kind][1], x: p.x + .5, y: p.y + .5,
        dir: p.dir, stage: 0, stops: 0, exit: null, t: 0 };
      this.emit('fruit');
    }

    // A random opening: the tile just outside the board, and the way in.
    portal() {
      const all = [];
      for (const y of this.tunnels) all.push({ x: -1, y, dir: DIRS[3] }, { x: W, y, dir: DIRS[1] });
      for (const x of this.shafts) all.push({ x, y: -1, dir: DIRS[2] }, { x, y: H, dir: DIRS[0] });
      return all[Math.floor(this.random() * all.length)];
    }

    // In by a tunnel, round the den, out by a tunnel.
    moveFruit(dt) {
      const f = this.fruit; if (!f) return;
      f.t += dt;
      const loop = [{ x: 9, y: 11 }, { x: 18, y: 11 }, { x: 18, y: 17 }, { x: 9, y: 17 }];
      this.roll(f, FULL * 0.42 * dt, () => {
        if (f.stage < 5) {
          const goal = loop[(f.stage + (f.start || 0)) % 4];
          if (f.start === undefined) f.start = f.dir.x > 0 ? 0 : 1;
          else if (Math.floor(f.x) === goal.x && Math.floor(f.y) === goal.y) f.stage++;
          if (f.stage === 5) {
            f.exit = this.portal();
          }
        }
        const goal = f.stage < 5 ? loop[(f.stage + f.start) % 4] : f.exit;
        if (f.exit && (f.x < 0 || f.x > W || f.y < 0 || f.y > H)) { this.fruit = null; return false; }
        f.dir = this.route(f, goal);
      });
      if (!this.fruit) return;
      if (f.t > 40) { this.fruit = null; return; }
      if (dist2(f.x, f.y, this.ball.x, this.ball.y) < 1) {
        this.addScore(f.points);
        this.emit('fruitEaten', { x: f.x, y: f.y, points: f.points });
        this.fruit = null;
      }
    }
  }

  // Which way the board leans, from the phone's orientation angles (degrees).
  // Returns the share of gravity pulling right (x) and towards the bottom edge (y)
  // of the screen. Flat on a table = 0,0. Works the same on Android and iOS.
  function gravityFromOrientation(beta, gamma, screenAngle) {
    const b = beta * Math.PI / 180, g = gamma * Math.PI / 180, a = (screenAngle || 0) * Math.PI / 180;
    const x = Math.cos(b) * Math.sin(g), y = Math.sin(b);
    return { x: x * Math.cos(a) + y * Math.sin(a), y: -x * Math.sin(a) + y * Math.cos(a) };
  }
  // Lean relative to the "flat" position, as -1..1. fullDeg = tilt that counts as full.
  function tiltFrom(grav, flat, fullDeg) {
    const full = Math.sin((fullDeg || 16) * Math.PI / 180), dead = 0.05;
    let x = (grav.x - flat.x) / full, y = (grav.y - flat.y) / full;
    const m = Math.hypot(x, y);
    if (m < dead) return { x: 0, y: 0 };
    const k = Math.min(1, (m - dead) / (1 - dead)) / m;
    return { x: x * k, y: y * k };
  }

  const Core = { Game, MAZES, TUNE, DIFFICULTY, FRUITS, W, H, STEP, FULL, DIRS, levelInfo, mazeFor,
    gravityFromOrientation, tiltFrom };
  if (typeof module !== 'undefined') module.exports = Core; else root.Core = Core;
})(typeof self !== 'undefined' ? self : this);
