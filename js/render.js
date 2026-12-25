// Draws the board: a stained tray with raised maple walls, a steel marble and wind-up beetles.
(function (root) {
  'use strict';
  const { W, H } = root.Core, TAU = Math.PI * 2;
  const COLORS = ['#e2412b', '#f2a81d', '#7a5cd6', '#1fa3a0'];   // hunter, ambusher, flanker, shy one
  const FLOORS = ['#26403c', '#2b3a55', '#4a2f3f', '#3a3a30'];

  class Renderer {
    constructor(canvas) {
      this.c = canvas; this.g = canvas.getContext('2d');
      this.pops = []; this.spin = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }
    // Fit the tray to the space available. s = device pixels per tile.
    fit(w, h) {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const s = Math.max(4, Math.floor(Math.min(w / W, h / H) * dpr));
      this.c.width = s * W; this.c.height = s * H;
      this.c.style.width = s * W / dpr + 'px'; this.c.style.height = s * H / dpr + 'px';
      if (s !== this.s) { this.s = s; this.map = null; }
    }
    layer() { const c = document.createElement('canvas'); c.width = this.c.width; c.height = this.c.height; return c; }
    build(game) {
      this.map = game.map;
      const s = this.s, w = this.c.width, h = this.c.height;
      const lanes = (g, width) => {
        g.lineWidth = width * s; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
        for (let y = 0; y < H; y++) for (let x = -1; x <= W; x++) {
          if (game.solid(x, y)) continue;
          g.moveTo((x + .5) * s, (y + .5) * s); g.lineTo((x + .5) * s, (y + .5) * s);
          if (!game.solid(x + 1, y)) { g.moveTo((x + .5) * s, (y + .5) * s); g.lineTo((x + 1.5) * s, (y + .5) * s); }
          if (!game.solid(x, y + 1)) { g.moveTo((x + .5) * s, (y + .5) * s); g.lineTo((x + .5) * s, (y + 1.5) * s); }
        }
        g.stroke();
      };
      const den = (g, grow) => { g.beginPath(); g.roundRect((10.6 - grow) * s, (12.6 - grow) * s, (6.8 + 2 * grow) * s, (3.8 + 2 * grow) * s, .5 * s);
        g.fill(); g.fillRect(13 * s, 11.8 * s, 2 * s, 1.2 * s); };
      // Floor
      this.floor = this.layer(); let g = this.floor.getContext('2d');
      g.fillStyle = FLOORS[game.info.maze]; g.fillRect(0, 0, w, h);
      // Walls: a maple sheet with the lanes cut out
      this.walls = this.layer(); g = this.walls.getContext('2d');
      const wood = g.createLinearGradient(0, 0, w, h); wood.addColorStop(0, '#e6b777'); wood.addColorStop(1, '#c98f4b');
      g.fillStyle = wood; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#8a5a2b'; g.globalAlpha = .16; g.lineWidth = Math.max(1, s * .06);
      for (let i = 0; i < 70; i++) { const y = i * h / 70; g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= w; x += w / 14) g.lineTo(x, y + Math.sin(x / w * 5 + i * .7) * s * .35); g.stroke(); }
      g.globalAlpha = 1;
      g.strokeStyle = g.fillStyle = '#8a5a2b'; lanes(g, 1.86); den(g, .1);     // dark cut edge
      g.globalCompositeOperation = 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; lanes(g, 1.66); den(g, 0);
      // Shadow: the walls' silhouette
      this.shadow = this.layer(); g = this.shadow.getContext('2d');
      g.drawImage(this.walls, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    }

    draw(game, view) {
      if (this.map !== game.map) this.build(game);
      const g = this.g, s = this.s, t = view.time, lean = game.tilt;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.floor, 0, 0);
      // Shadows slide with the tilt, so the tray seems to lean with the phone.
      this.shx = (.14 - lean.x * .22) * s; this.shy = (.2 - lean.y * .22) * s;
      g.globalAlpha = .42; g.drawImage(this.shadow, this.shx, this.shy); g.globalAlpha = 1;
      this.beads(game, t);
      g.drawImage(this.walls, 0, 0);
      g.fillStyle = '#f6e7c8'; g.fillRect(13 * s, 12.1 * s, 2 * s, .28 * s);      // den gate
      if (game.phase === 'clear' && Math.floor(t * 5) % 2) { g.globalAlpha = .25; g.fillStyle = '#fff'; g.fillRect(0, 0, this.c.width, this.c.height); g.globalAlpha = 1; }
      if (game.fruit) this.fruit(game.fruit, t);
      const dying = game.phase === 'dying', gone = game.phase === 'over';
      if (!(dying && game.timer < 1.3) && !gone && game.phase !== 'clear') for (const b of game.beetles) this.beetle(b, game, t);
      if (!gone) this.marble(game, view, dying ? Math.max(0, Math.min(1, (game.timer - .3) / 1.1)) : 1);
      this.popups(view.dt);
    }
    beads(game, t) {
      const g = this.g, s = this.s, pulse = .4 + .07 * Math.sin(t * 7);
      g.fillStyle = '#ffe9b8'; g.beginPath();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = game.dots[y][x], cx = (x + .5) * s, cy = (y + .5) * s;
        if (c === '.') { g.moveTo(cx + .15 * s, cy); g.arc(cx, cy, .15 * s, 0, TAU); }
        else if (c === 'o') { g.moveTo(cx + pulse * s, cy); g.arc(cx, cy, pulse * s, 0, TAU); }
      }
      g.fill();
    }
    dropShadow(x, y, r) {
      const g = this.g; g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath();
      g.arc(x * this.s + this.shx * .8, y * this.s + this.shy * .8, r * this.s, 0, TAU); g.fill();
    }
    marble(game, view, size) {
      const g = this.g, s = this.s, b = game.ball, r = .68 * size; if (r <= .02) return;
      // Turn the inlays by the distance rolled.
      if (view.dt && game.phase === 'play') {
        const d = Math.hypot(b.vx, b.vy) * view.dt / .68;
        if (d > 1e-4) this.turn(-b.vy, b.vx, d);
      }
      this.dropShadow(b.x, b.y, r);
      const x = b.x * s, y = b.y * s, R = r * s, hx = x - R * (.3 + game.tilt.x * .25), hy = y - R * (.38 + game.tilt.y * .25);
      const f = g.createRadialGradient(hx, hy, R * .05, x, y, R);
      f.addColorStop(0, '#fff'); f.addColorStop(.3, '#dfe7ea'); f.addColorStop(.75, '#8b9aa2'); f.addColorStop(1, '#3f4c53');
      g.fillStyle = f; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
      const m = this.spin; g.fillStyle = 'rgba(28,48,60,.55)';
      for (const [px, py, pz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const a = m[0] * px + m[1] * py + m[2] * pz, c = m[3] * px + m[4] * py + m[5] * pz, z = m[6] * px + m[7] * py + m[8] * pz;
        if (z < .12) continue;
        g.beginPath(); g.ellipse(x + a * R * .86, y + c * R * .86, R * .19, R * .19 * z, Math.atan2(c, a) + Math.PI / 2, 0, TAU); g.fill();
      }
    }
    turn(ax, ay, d) {
      const n = Math.hypot(ax, ay) || 1, x = ax / n, y = ay / n, c = Math.cos(d), k = 1 - c, q = Math.sin(d), m = this.spin;
      const r = [c + x * x * k, x * y * k, y * q, x * y * k, c + y * y * k, -x * q, -y * q, x * q, c], o = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j]);
      this.spin = o;
    }
    beetle(b, game, t) {
      const g = this.g, s = this.s, home = b.state === 'home' || b.state === 'enter';
      const ending = b.scared && game.fright < 2 && Math.floor(t * 5) % 2 === 0;
      if (!home) this.dropShadow(b.x, b.y, .6);
      g.save(); g.translate(b.x * s, b.y * s); g.rotate(Math.atan2(b.dir.y, b.dir.x)); g.scale(s, s);
      if (home) {                                   // just the wind-up key, rolling home
        g.rotate(t * 14); g.fillStyle = '#ffd873'; g.beginPath(); g.arc(-.28, 0, .26, 0, TAU); g.arc(.28, 0, .26, 0, TAU); g.fill();
        g.fillStyle = '#5a4413'; g.beginPath(); g.arc(-.28, 0, .1, 0, TAU); g.arc(.28, 0, .1, 0, TAU); g.fill(); g.restore(); return;
      }
      const shell = b.scared ? (ending ? '#ffffff' : '#9fd8ff') : COLORS[b.id], ink = b.scared ? '#2c5a80' : '#1b1512';
      g.strokeStyle = b.scared ? '#d8efff' : '#120d0a'; g.lineWidth = .11; g.lineCap = 'round'; g.beginPath();
      for (let i = -1; i <= 1; i++) for (const q of [-1, 1]) {
        const k = Math.sin(t * 22 + i * 2 + q) * .12; g.moveTo(i * .3, q * .45); g.lineTo(i * .38 + k, q * .8); }
      g.moveTo(.62, -.14); g.lineTo(.9, -.34); g.moveTo(.62, .14); g.lineTo(.9, .34); g.stroke();
      g.fillStyle = ink; g.beginPath(); g.arc(.48, 0, .34, 0, TAU); g.fill();                    // head
      g.fillStyle = shell; g.beginPath(); g.ellipse(-.08, 0, .64, .56, 0, 0, TAU); g.fill();     // wing cases
      g.strokeStyle = ink; g.lineWidth = .07; g.beginPath(); g.moveTo(-.7, 0); g.lineTo(.54, 0); g.stroke();
      g.fillStyle = ink; g.beginPath();                                                          // each has its own markings
      const spots = [[[-.1, .3]], [[-.35, .24], [.15, .28]], [[-.4, .2], [-.08, .34], [.24, .22]], []][b.id];
      for (const [x, y] of spots) for (const q of [-1, 1]) { g.moveTo(x + .1, y * q); g.arc(x, y * q, .1, 0, TAU); }
      g.fill();
      if (b.id === 3) { g.lineWidth = .09; g.beginPath(); for (const x of [-.36, -.02]) { g.moveTo(x, -.44); g.lineTo(x, .44); } g.stroke(); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(.6, -.17, .1, 0, TAU); g.arc(.6, .17, .1, 0, TAU); g.fill();
      g.restore();
    }
    fruit(f, t) {
      const g = this.g, s = this.s; this.dropShadow(f.x, f.y, .55);
      g.save(); g.translate(f.x * s, (f.y - Math.abs(Math.sin(t * 6)) * .22) * s); g.scale(s, s); this.fruitShape(g, f.kind); g.restore();
    }
    fruitShape(g, kind) {
      const ball = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
      const line = (c, w, f) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); f(); g.stroke(); };
      const stem = () => line('#6b4a1f', .12, () => { g.moveTo(0, -.4); g.lineTo(.12, -.75); });
      if (kind === 0) { line('#5c8a2c', .1, () => { g.moveTo(-.3, .2); g.quadraticCurveTo(-.1, -.5, .35, -.7); g.moveTo(.35, .3); g.quadraticCurveTo(.4, -.3, .35, -.7); }); ball(-.32, .28, .34, '#c81e3a'); ball(.34, .36, .34, '#e0324c'); }
      if (kind === 1) { g.fillStyle = '#e33b3b'; g.beginPath(); g.moveTo(0, .75); g.bezierCurveTo(-1, .1, -.6, -.6, 0, -.4); g.bezierCurveTo(.6, -.6, 1, .1, 0, .75); g.fill(); for (const [x, y] of [[-.25, 0], [.25, 0], [0, .3], [0, -.15]]) ball(x, y, .06, '#ffe08a'); line('#4f8f35', .16, () => { g.moveTo(-.35, -.48); g.lineTo(.35, -.48); }); }
      if (kind === 2) { ball(0, .08, .62, '#f58a1f'); stem(); }
      if (kind === 3) { line('#c57b33', .2, () => { g.arc(-.3, -.1, .33, .5, 5.6); g.moveTo(.6, -.1); g.arc(.3, -.1, .33, 3.8, 9); g.moveTo(-.5, .5); g.lineTo(.3, .1); g.moveTo(.5, .5); g.lineTo(-.3, .1); }); }
      if (kind === 4) { ball(-.2, .1, .5, '#d02f2f'); ball(.2, .1, .5, '#d02f2f'); stem(); }
      if (kind === 5) { ball(0, .28, .5, '#a9c93a'); ball(0, -.2, .32, '#a9c93a'); stem(); }
      if (kind === 6) { line('#f7d23e', .34, () => { g.arc(0, -.45, .8, .5, 2.4); }); }
    }
    popups(dt) {
      const g = this.g, s = this.s;
      g.font = `${Math.round(s * 1.15)}px "Alfa Slab One", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const p of this.pops) { p.t += dt; const a = Math.min(1, (1.1 - p.t) * 3); if (a <= 0) continue;
        g.globalAlpha = a; g.lineWidth = s * .3; g.lineJoin = 'round'; g.strokeStyle = '#141d1c'; g.fillStyle = '#fff';
        const x = Math.max(2, Math.min(W - 2, p.x)) * s, y = (p.y - p.t) * s; g.strokeText(p.text, x, y); g.fillText(p.text, x, y); }
      g.globalAlpha = 1; this.pops = this.pops.filter(p => p.t < 1.1);
    }
    pop(x, y, text) { this.pops.push({ x, y, text, t: 0 }); }
  }
  root.Renderer = Renderer;
})(self);
