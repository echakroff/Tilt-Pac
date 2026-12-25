// Browser side: tilt sensor, touch/keyboard fallback, sound, menus and the frame loop.
(function () {
  'use strict';
  const { Game, gravityFromOrientation, tiltFrom } = Core;
  const $ = id => document.getElementById(id);
  const store = {                       // storage can be blocked in private windows
    get(k, d) { try { const v = JSON.parse(localStorage.getItem('beetle-run.' + k)); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('beetle-run.' + k, JSON.stringify(v)); } catch (e) { /* play on without saving */ } },
  };
  const opts = Object.assign({ diff: 'normal', gravity: 100, lean: 16, sound: true }, store.get('options', {}));
  if (!Core.DIFFICULTY[opts.diff]) opts.diff = 'normal';
  let best = store.get('best', 0);

  const view = new Renderer($('board'));
  let game = new Game({ difficulty: opts.diff });
  let started = false, menuOpen = true;

  // ---- Tilt ------------------------------------------------------------------
  const sensor = { grav: null, flat: { x: 0, y: 0 }, live: false, wired: false, asked: false, source: '' };
  const angle = () => (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  function reading(x, y, source) {
    // Orientation works the same everywhere, so it wins over raw acceleration.
    if (sensor.source === 'orientation' && source !== 'orientation') return;
    const first = !sensor.live;
    sensor.grav = { x, y }; sensor.source = source; sensor.live = true;
    if (first) { describe(); if (sensor.asked) setFlat(); }
  }
  function onOrientation(e) {
    if (e.beta === null || e.gamma === null) return;
    const g = gravityFromOrientation(e.beta, e.gamma, angle()); reading(g.x, g.y, 'orientation');
  }
  const appleSign = /iPhone|iPad|iPod/.test(navigator.userAgent) ? -1 : 1;
  function onMotion(e) {
    const a = e.accelerationIncludingGravity; if (!a || a.x === null || a.y === null) return;
    const x = -a.x / 9.81 * appleSign, y = a.y / 9.81 * appleSign, r = angle() * Math.PI / 180;
    reading(x * Math.cos(r) + y * Math.sin(r), -x * Math.sin(r) + y * Math.cos(r), 'motion');
  }
  function wire() {
    if (sensor.wired) return; sensor.wired = true;
    window.addEventListener('deviceorientation', onOrientation); window.addEventListener('devicemotion', onMotion);
  }
  const needsAsk = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  async function askSensor() {
    sensor.asked = true;
    // iPhones and newer Chrome have a permission request; it must follow a tap.
    if (needsAsk) {
      try { sensor.denied = await DeviceOrientationEvent.requestPermission() !== 'granted'; } catch (e) { sensor.denied = true; }
    }
    wire();                            // listen even if refused: real readings are the final word
    describe(true);
  }
  function setFlat() { if (sensor.grav) { sensor.flat = { x: sensor.grav.x, y: sensor.grav.y }; } }
  function describe(waited) {
    $('sensor').textContent = sensor.live ? 'Tilt sensor found.'
      : sensor.denied ? 'Tilt access was refused. You can steer by dragging on the board.'
      : !window.isSecureContext ? 'Tilt needs an https:// address. You can steer by dragging on the board.'
      : needsAsk ? 'Your phone will ask to allow motion access.'
      : waited ? 'No tilt sensor found. Drag on the board or use the arrow keys.' : '';
  }

  // ---- Drag and keys -----------------------------------------------------------
  const drag = { id: null, x: 0, y: 0, tx: 0, ty: 0 }, keys = new Set();
  function dragOn(el, centred) {
    const reach = 46;
    el.addEventListener('pointerdown', e => {
      if (drag.id !== null || menuOpen) return;
      if (sensor.live) return;
      drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.tx = drag.ty = 0; el.setPointerCapture(e.pointerId);
      if (centred) { const r = el.getBoundingClientRect(); drag.x = r.left + r.width / 2; drag.y = r.top + r.height / 2; move(e); }
      e.preventDefault();
    });
    const move = e => { if (e.pointerId !== drag.id) return; const x = (e.clientX - drag.x) / reach, y = (e.clientY - drag.y) / reach, m = Math.max(1, Math.hypot(x, y)); drag.tx = x / m; drag.ty = y / m; };
    const end = e => { if (e.pointerId === drag.id) { drag.id = null; drag.tx = drag.ty = 0; } };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  dragOn($('board'), false); dragOn($('pad'), true);
  const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
  addEventListener('keydown', e => {
    if (menuOpen) return;
    if (KEYS[e.key]) { keys.add(e.key); e.preventDefault(); } else if (e.key === 'p' || e.key === 'Escape') openMenu('pause');
  });
  addEventListener('keyup', e => keys.delete(e.key));
  addEventListener('blur', () => keys.clear());
  function currentTilt() {
    if (keys.size) { let x = 0, y = 0; for (const k of keys) { x += KEYS[k][0]; y += KEYS[k][1]; } const m = Math.hypot(x, y) || 1; return { x: x / m, y: y / m }; }
    if (drag.id !== null) return { x: drag.tx, y: drag.ty };
    return sensor.live ? tiltFrom(sensor.grav, sensor.flat, opts.lean) : { x: 0, y: 0 };
  }

  // ---- Sound -------------------------------------------------------------------
  let audio = null, tick = 0;
  function wakeAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; } }
  function tone(freq, to, len, vol, type, wait) {
    if (!audio || !opts.sound) return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + (wait || 0);
    o.type = type || 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
  }
  const buzz = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* no vibration */ } };
  const HANDLE = {
    dot() { tick ^= 1; tone(tick ? 620 : 520, tick ? 500 : 660, .05, .12); },
    pellet() { tone(180, 520, .3, .2); buzz(25); },
    bump(e) { tone(150, 70, .06, Math.min(.2, e.speed * .02), 'sine'); if (e.speed > 5) buzz(8); },
    catch(e) { view.pop(e.x, e.y, e.points); tone(400, 1400, .25, .2); buzz(30); },
    fruit() { tone(700, 900, .1, .12); tone(900, 1200, .1, .12, 'triangle', .1); },
    fruitEaten(e) { view.pop(e.x, e.y, e.points); tone(600, 1500, .2, .2); },
    life() { [660, 880, 1100].forEach((f, i) => tone(f, f, .14, .2, 'triangle', i * .13)); },
    death() { tone(600, 60, 1.1, .25, 'sawtooth'); buzz([60, 40, 120]); },
    clear() { [520, 660, 780, 1040].forEach((f, i) => tone(f, f, .16, .2, 'triangle', i * .14)); },
    over() { openMenu('over'); },
  };

  // ---- Menus -------------------------------------------------------------------
  function openMenu(kind) {
    menuOpen = true; $('menu').hidden = false; keys.clear(); drag.id = null; drag.tx = drag.ty = 0;
    const over = kind === 'over', paused = kind === 'pause';
    $('title').textContent = over ? 'Game over' : paused ? 'Paused' : 'Beetle Run';
    $('lead').hidden = over || paused;
    $('result').hidden = !over;
    if (over) { $('result').textContent = `${game.score.toLocaleString()} points, level ${game.level}` + (game.score >= best && game.score ? '. New best!' : ''); started = false; }
    $('start').textContent = over ? 'Play again' : paused ? 'Resume' : 'Play';
    describe(true); unlockScreen();
  }
  let lock = null;
  async function keepAwake() { try { lock = await navigator.wakeLock.request('screen'); } catch (e) { lock = null; } }
  function unlockScreen() { try { if (lock) lock.release(); } catch (e) { /* already released */ } lock = null; }
  async function fullscreen() {        // portrait lock stops the screen rotating mid-tilt; only allowed in full screen
    if (!matchMedia('(pointer: coarse)').matches) return;
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('portrait'); } catch (e) { /* not supported here */ }
  }
  $('start').addEventListener('click', async () => {
    wakeAudio(); await askSensor(); await fullscreen();
    setFlat();                         // however the phone is held now counts as flat
    if (!started) { game = new Game({ difficulty: opts.diff, gravity: opts.gravity / 100 }); view.map = null; started = true; }
    else if (game.phase === 'play') { game.phase = 'ready'; game.timer = 1.2; }
    $('menu').hidden = true; menuOpen = false; keepAwake(); layout();
  });
  $('pause').addEventListener('click', () => openMenu('pause'));
  $('flat').addEventListener('click', () => { setFlat(); buzz(15); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && started && !menuOpen) openMenu('pause'); });

  function applyOptions() {
    game.difficulty = opts.diff; game.gravity = opts.gravity / 100;
    $('gravityOut').textContent = opts.gravity + '%'; $('leanOut').textContent = opts.lean + '°'; store.set('options', opts);
  }
  document.querySelectorAll('[name=diff]').forEach(r => { r.checked = r.value === opts.diff; r.addEventListener('change', () => { opts.diff = r.value; applyOptions(); }); });
  for (const id of ['gravity', 'lean']) { $(id).value = opts[id]; $(id).addEventListener('input', () => { opts[id] = +$(id).value; applyOptions(); }); }
  $('sound').checked = opts.sound; $('sound').addEventListener('change', () => { opts.sound = $('sound').checked; applyOptions(); });

  // ---- Frame loop ----------------------------------------------------------------
  const shown = {};
  const put = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v.toLocaleString(); } };
  function hud() {
    if (game.score > best) { best = game.score; store.set('best', best); }
    put('score', game.score); put('level', game.level); put('best', best);
    if (shown.lives !== game.lives) { shown.lives = game.lives; $('lives').innerHTML = '<i></i>'.repeat(Math.max(0, game.lives)); $('lives').setAttribute('aria-label', game.lives + ' marbles left'); }
    const text = menuOpen ? '' : game.phase === 'ready' ? (game.afterDeath ? 'Ready' : `Level ${game.level}`) : game.phase === 'clear' ? 'Cleared!' : '';
    if (shown.banner !== text) { shown.banner = text; $('banner').textContent = text; $('banner').hidden = !text; }
    // The bubble floats uphill, like a real spirit level.
    const k = drag.id !== null ? 1 : -1; $('bubble').style.transform = `translate(${game.tilt.x * 32 * k}px, ${game.tilt.y * 32 * k}px)`;
  }
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now;
    game.tilt = currentTilt();
    if (!menuOpen) game.advance(dt);
    for (const e of game.events.splice(0)) if (HANDLE[e.type]) HANDLE[e.type](e);
    view.draw(game, { time: now / 1000, dt: menuOpen ? 0 : dt }); hud();
  }
  function layout() { const r = $('stage').getBoundingClientRect(); view.fit(r.width, r.height); }
  new ResizeObserver(layout).observe($('stage'));
  layout(); applyOptions(); describe();
  if (!needsAsk) { wire(); setTimeout(() => describe(true), 1500); }
  requestAnimationFrame(frame);
  // For tests and the browser console.
  window.beetleRun = { get game() { return game; }, sensor, opts };
})();
