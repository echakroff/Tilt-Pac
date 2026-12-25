// Draws the board. Everything has a plain built-in shape; a theme can replace any of
// them with pixel sprites (see themes/README.md).
(function (root) {
  'use strict';
  const { W, H } = root.Core, TAU = Math.PI * 2;
  const COLORS = { floor: '#000014', wall: '#1a3a6b', wallLine: '#2a5aaf', gate: '#ffb8ff', dot: '#f5deb3', pellet: '#fff0a0',
    player: '#ffe000', chasers: ['#ff3b3b', '#3ddc5a', '#b06bff', '#ff9a2e'], scared: '#8f9bb3', scaredEnding: '#ffffff',
    // Wall fill and edge for each level, then round again.
    levels: [['#1a3a6b', '#2a5aaf'], ['#6b1a2e', '#c23a5a'], ['#17543a', '#2fa866'], ['#46206b', '#8d4bd0'], ['#6b3a12', '#cc7a2c'], ['#125a62', '#22a7b5'],
      ['#6b1a5c', '#c43aa8'], ['#4b5614', '#9aac2e'], ['#3a4150', '#8290ad'], ['#24208a', '#6470ff'], ['#6b5312', '#d0a72e'], ['#10101c', '#e8e8ff']] };
  const FRUIT = ['🍒', '🍓', '🍊', '🥨', '🍎', '🍐', '🍌'];

  // Returns { name, colors, sprites, image }. A missing or broken theme falls back to plain shapes.
  async function loadTheme(name) {
    const plain = { name: 'plain', colors: COLORS, sprites: {}, image: null, cell: 16 };
    if (!/^[\w-]+$/.test(name)) return plain;
    try {
      const res = await fetch(`themes/${name}/theme.json`); if (!res.ok) throw new Error('theme.json: ' + res.status);
      const t = await res.json(), out = { name, colors: Object.assign({}, COLORS, t.colors && t.colors.wall && !t.colors.levels ? { levels: null } : {}, t.colors), sprites: {}, image: null, cell: t.cell || 16 };
      if (t.sheet) { const im = new Image(); im.src = `themes/${name}/${t.sheet}`; await im.decode(); out.image = im; out.sprites = t.sprites || {}; }
      return out;
    } catch (e) { console.warn(`Theme "${name}" could not be loaded, using plain shapes.`, e); return plain; }
  }

  class Renderer {
    constructor(canvas) {
      this.c = canvas; this.g = canvas.getContext('2d'); this.pops = []; this.rolled = 0; this.heading = 0;
      this.theme = { colors: COLORS, sprites: {}, image: null, cell: 16 };
    }
    setTheme(t) { this.theme = t; this.map = null; }
    // Fit the board to the space available. s = device pixels per tile.
    fit(w, h) {
      const dpr = Math.min(window.devicePixelRatio || 1, 3), s = Math.max(4, Math.floor(Math.min(w / W, h / H) * dpr));
      if (s === this.s && this.dpr === dpr) return;
      this.s = s; this.dpr = dpr; this.map = null;
      this.c.width = s * W; this.c.height = s * H; this.c.style.width = s * W / dpr + 'px'; this.c.style.height = s * H / dpr + 'px';
    }
    build(game) {
      this.map = game.map; this.level = game.level; const s = this.s, C = Object.assign({}, this.theme.colors);
      if (C.levels && C.levels.length) [C.wall, C.wallLine] = C.levels[(game.level - 1) % C.levels.length];
      const walls = document.createElement('canvas'); walls.width = this.c.width; walls.height = this.c.height;
      const g = walls.getContext('2d');
      g.fillStyle = C.wall; g.fillRect(0, 0, walls.width, walls.height);
      g.strokeStyle = C.wallLine; g.globalAlpha = .55; g.lineWidth = Math.max(1, s * .06); g.beginPath();
      for (let x = 0; x <= W; x++) { g.moveTo(x * s, 0); g.lineTo(x * s, H * s); }
      for (let y = 0; y <= H; y++) { g.moveTo(0, y * s); g.lineTo(W * s, y * s); }
      g.stroke(); g.globalAlpha = 1;
      const cut = (width, grow) => {
        g.lineWidth = width * s; g.lineCap = 'square'; g.lineJoin = 'miter'; g.beginPath();
        for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) {
          if (game.solid(x, y)) continue; const a = (x + .5) * s, b = (y + .5) * s;
          if (!game.solid(x + 1, y)) { g.moveTo(a, b); g.lineTo(a + s, b); }
          if (!game.solid(x, y + 1)) { g.moveTo(a, b); g.lineTo(a, b + s); }
        }
        g.stroke(); g.fillRect((10.6 - grow) * s, (12.6 - grow) * s, (6.8 + 2 * grow) * s, (3.8 + 2 * grow) * s); g.fillRect(13 * s, 11.8 * s, 2 * s, 1.2 * s);
      };
      g.strokeStyle = g.fillStyle = C.wallLine; cut(1.84, .09);
      g.strokeStyle = g.fillStyle = C.floor; cut(1.66, 0);
      g.fillStyle = C.gate; g.fillRect(13 * s, 12.1 * s, 2 * s, .28 * s);
      this.back = walls;
    }
    // Draw a themed sprite centred on a tile position. False if the theme has none.
    sprite(name, x, y, frame, angle, g, s) {
      const sp = this.theme.image && this.theme.sprites[name]; if (!sp) return false;
      g = g || this.g; s = s || this.s; const n = this.theme.cell, size = Math.round((sp.size || 1.5) * s);
      g.save(); g.imageSmoothingEnabled = false; g.translate(Math.round(x * s), Math.round(y * s)); if (angle) g.rotate(angle);
      g.drawImage(this.theme.image, frame * n, sp.row * n, n, n, -Math.round(size / 2), -Math.round(size / 2), size, size); g.restore(); return true;
    }
    animated(name, x, y, t, heading, roll) {
      const sp = this.theme.sprites[name]; if (!sp) return false;
      const angle = sp.turn === 'roll' ? roll : sp.turn === 'face' ? heading : 0;
      return this.sprite(name, x, y, Math.floor(t * (sp.fps || 8)) % (sp.frames || 1), angle);
    }
    ball(x, y, r, color) {
      const g = this.g, s = this.s; g.fillStyle = color; g.beginPath(); g.arc(x * s, y * s, r * s, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc((x - r * .32) * s, (y - r * .36) * s, r * .2 * s, 0, TAU); g.fill();
    }
    draw(game, view) {
      if (this.map !== game.map || this.level !== game.level) this.build(game);
      const g = this.g, s = this.s, t = view.time, C = this.theme.colors, b = game.ball;
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.back, 0, 0);
      this.items(game, t);
      if (game.phase === 'clear' && Math.floor(t * 5) % 2) { g.globalAlpha = .3; g.fillStyle = '#fff'; g.fillRect(0, 0, this.c.width, this.c.height); g.globalAlpha = 1; }
      const f = game.fruit;
      if (f) { const y = f.y - Math.abs(Math.sin(t * 6)) * .2;
        if (!this.sprite('fruit', f.x, y, f.kind, 0)) { g.font = `${Math.round(s * 1.35)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(FRUIT[f.kind], f.x * s, y * s); } }
      const dying = game.phase === 'dying', gone = game.phase === 'over';
      if (!(dying && game.timer < 1.3) && !gone && game.phase !== 'clear') for (const c of game.chasers) this.chaser(c, game, t);
      if (!gone) {
        if (view.dt && game.phase === 'play') { const v = Math.hypot(b.vx, b.vy);
          this.rolled += v * view.dt / .68 * (b.vx < 0 || (Math.abs(b.vx) < Math.abs(b.vy) && b.vy < 0) ? -1 : 1);
          if (v > .6) this.heading = Math.atan2(b.vy, b.vx); }
        const k = dying ? Math.max(0, Math.min(1, (game.timer - .3) / 1.1)) : 1;
        if (k > 0) { g.save(); g.translate(b.x * s, b.y * s); g.scale(k, k); g.translate(-b.x * s, -b.y * s);
          if (!this.animated('player', b.x, b.y, t, this.heading, this.rolled)) this.ball(b.x, b.y, .68, C.player); g.restore(); }
      }
      this.popups(view.dt);
    }
    chaser(c, game, t) {
      const C = this.theme.colors, home = c.state === 'home' || c.state === 'enter', ending = game.fright < 2 && Math.floor(t * 5) % 2 === 0;
      const name = home ? 'home' : c.scared ? (ending ? 'scaredEnding' : 'scared') : 'chaser' + c.id;
      if (this.animated(name, c.x, c.y, t, Math.atan2(c.dir.y, c.dir.x), (c.x + c.y) / .68)) return;
      const g = this.g, s = this.s;
      if (home) return this.ball(c.x, c.y, .26, C.chasers[c.id]);
      if (!c.scared) return this.ball(c.x, c.y, .66, C.chasers[c.id]);
      g.strokeStyle = ending ? C.scaredEnding : C.scared; g.lineWidth = s * .22; g.beginPath(); g.arc(c.x * s, c.y * s, .52 * s, 0, TAU); g.stroke();   // hollow: safe to catch
    }
    items(game, t) {
      const g = this.g, s = this.s, C = this.theme.colors, art = this.theme.image && this.theme.sprites.items, big = .38 + .07 * Math.sin(t * 5);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = game.dots[y][x]; if (c !== '.' && c !== 'o') continue;
        if (art) { this.sprite('items', x + .5, y + .5, c === 'o' ? 1 : 0, 0); continue; }
        g.fillStyle = c === 'o' ? C.pellet : C.dot; g.beginPath(); g.arc((x + .5) * s, (y + .5) * s, (c === 'o' ? big : .13) * s, 0, TAU); g.fill();
      }
    }
    // Small picture of the player for the lives row.
    lifeIcon() {
      const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d'), sp = this.theme.sprites.player;
      if (!this.sprite('player', .5 * (sp && sp.size || 1.5), .5 * (sp && sp.size || 1.5), 0, 0, g, 48 / (sp && sp.size || 1.5))) { g.fillStyle = this.theme.colors.player; g.beginPath(); g.arc(24, 24, 20, 0, TAU); g.fill(); }
      return c;
    }
    popups(dt) {
      const g = this.g, s = this.s; g.font = `${Math.round(s * .8)}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      for (const p of this.pops) { p.t += dt; g.globalAlpha = Math.max(0, Math.min(1, (1.1 - p.t) * 2)); g.fillText(p.text, Math.max(2, Math.min(W - 2, p.x)) * s, (p.y - p.t) * s); }
      g.globalAlpha = 1; this.pops = this.pops.filter(p => p.t < 1.1);
    }
    pop(x, y, text) { this.pops.push({ x, y, text, t: 0 }); }
  }
  root.Renderer = Renderer; root.loadTheme = loadTheme;
})(self);
