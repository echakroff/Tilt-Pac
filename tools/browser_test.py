#!/usr/bin/env python3
"""Runs the site in real Chromium as a Pixel 6, with simulated tilt sensor events.
   pip install playwright && playwright install chromium
   python3 tools/browser_test.py [screenshot-folder]"""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else None
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://localhost:{srv.server_port}/'
bad = []
def check(name, ok, extra=''):
    print(('ok   ' if ok else 'FAIL ') + name, extra); ok or bad.append(name)
def shot(p, n):
    if OUT: os.makedirs(OUT, exist_ok=True); p.screenshot(path=f'{OUT}/{n}.png')
PIXEL6 = dict(viewport={'width': 412, 'height': 785}, device_scale_factor=2.625, is_mobile=True, has_touch=True,
  user_agent='Mozilla/5.0 (Linux; Android 16; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36')
G = 'tiltPac.game'
with sync_playwright() as pw:
    br = pw.chromium.launch()
    def page(sensor=True, **kw):
        # Chromium only simulates tilt for a page that has motion permission.
        perms = ['accelerometer', 'gyroscope', 'magnetometer'] if sensor else []
        ctx = br.new_context(**{**PIXEL6, 'permissions': perms, **kw}); p = ctx.new_page(); errs = []
        p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        p.on('response', lambda r: r.status >= 400 and errs.append(f'{r.status} {r.url}'))
        cdp = ctx.new_cdp_session(p)
        lean = lambda b, g: cdp.send('DeviceOrientation.setDeviceOrientationOverride', {'alpha': 0, 'beta': b, 'gamma': g})
        return p, errs, lean
    p, errs, lean = page(); p.goto(URL); p.wait_for_timeout(300); shot(p, '1-menu')
    # Touch-drag the sliders: an earlier version blocked this.
    b = p.locator('#gravity').bounding_box(); cdp = p.context.new_cdp_session(p); y = b['y'] + b['height'] / 2
    x = b['x'] + b['width'] * .4
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    for i in range(1, 9): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + i * 15, 'y': y}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    v = int(p.input_value('#gravity')); check('gravity slider drags by touch', v > 110, f'{v}%')
    p.evaluate("()=>{const g=document.getElementById('gravity');g.value=100;g.dispatchEvent(new Event('input'))}")
    lean(12, 3); p.tap('#start'); p.wait_for_timeout(400); shot(p, '2-ready')
    check('sensor found', p.evaluate('tiltPac.sensor.live'), p.evaluate('tiltPac.sensor.source'))
    check('held at 12 degrees at start counts as flat', p.evaluate(f'Math.hypot({G}.tilt.x,{G}.tilt.y)') < .05)
    p.wait_for_function(f"{G}.phase==='play'"); p.evaluate(f'{G}.contact=()=>{{}}')
    x0 = p.evaluate(f'{G}.ball.x'); lean(12, 20); p.wait_for_timeout(500); x1 = p.evaluate(f'{G}.ball.x')
    check('lower the right edge: marble rolls right', x1 > x0 + 1, f'{x0:.1f} to {x1:.1f}')
    lean(12, -20); p.wait_for_timeout(700); x2 = p.evaluate(f'{G}.ball.x'); check('lower the left edge: rolls left', x2 < x1 - 1, f'{x1:.1f} to {x2:.1f}')
    p.evaluate(f'()=>{{const b={G}.ball;b.x={G}.map[15].indexOf(".")+.5;b.y=15.5;b.vx=b.vy=0}}'); lean(30, 3); p.wait_for_timeout(350)
    y1 = p.evaluate(f'{G}.ball.y'); check('lower the bottom edge: rolls down', y1 > 16.5, f'15.5 to {y1:.1f}')
    p.evaluate(f'()=>{{const b={G}.ball;b.x={G}.map[15].indexOf(".")+.5;b.y=18.5;b.vx=b.vy=0}}'); lean(-8, 3); p.wait_for_timeout(350)
    y2 = p.evaluate(f'{G}.ball.y'); check('lower the top edge: rolls up', y2 < 17.5, f'18.5 to {y2:.1f}')
    lean(12, 20); p.wait_for_timeout(5000); shot(p, '3-play')
    p.evaluate(f'()=>{{const g={G};g.addFruit();g.fruit.x=9.5;g.fruit.y=17.5;g.chasers[1].scared=g.chasers[2].scared=true;g.fright=5;g.chasers[3].state="home"}}')
    p.wait_for_timeout(200); shot(p, '4-frightened')
    fps = p.evaluate('()=>new Promise(r=>{let n=0,t0=performance.now();(function f(){if(++n<60)requestAnimationFrame(f);else r(60000/(performance.now()-t0))})()})')
    print(f'     {fps:.0f} fps here (software rendering, no GPU)')
    p.tap('#pause'); a = p.evaluate(f'{G}.ball.x+{G}.modeTime'); p.wait_for_timeout(400)
    check('pause stops the game', a == p.evaluate(f'{G}.ball.x+{G}.modeTime')); p.tap('#start'); p.wait_for_function(f"{G}.phase==='play'")
    for i, l in enumerate([2, 3, 12, 10]):
        p.evaluate(f'{G}.loadLevel({l})'); p.wait_for_timeout(250); shot(p, f'5-level{l}')
    # Roll off the top of level 3 and come back at the bottom.
    p.evaluate(f"()=>{{{G}.loadLevel(3);const g={G};g.phase='play';g.ball.x=g.shafts[0]+.5;g.ball.y=1.5}}"); lean(-8, 3)
    p.wait_for_function(f'{G}.ball.y>20', timeout=4000); check('top-to-bottom wrap', True); shot(p, '5-wrap'); lean(12, 3)
    p.evaluate(f'{G}.loadLevel(10)')
    p.evaluate(f"()=>{{const g={G};g.phase='play';for(const r of g.dots)r.fill(' ');g.left=1;g.dots[23][14]='.';g.ball.x=14.5;g.ball.y=23.5}}")
    p.wait_for_function(f"{G}.level===11", timeout=8000); check('clearing a level loads the next', True)
    p.evaluate(f"()=>{{const g={G};delete g.contact;g.lives=1;g.phase='play';g.score=12340;const b=g.chasers[0];b.x=g.ball.x;b.y=g.ball.y}}")
    p.wait_for_selector('#result:not([hidden])', timeout=6000); shot(p, '6-over'); check('game over screen', '12,340' in p.inner_text('#result'))
    p.tap('#start'); p.wait_for_timeout(200); check('play again resets', p.evaluate(f'[{G}.score,{G}.lives].join()') == '0,3')
    check('best score saved', p.evaluate("localStorage.getItem('tilt-pac.best')") == '12340'); check('no errors', not errs, errs)
    # No sensor: dragging steers.
    p, errs, lean = page(sensor=False); p.goto(URL); p.tap('#start'); p.wait_for_function(f"{G}.phase==='play'"); p.evaluate(f'{G}.contact=()=>{{}}')
    c = p.context.new_cdp_session(p); c.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 200, 'y': 400}]})
    c.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 260, 'y': 400}]}); p.wait_for_timeout(500)
    check('no sensor: drag steers', p.evaluate(f'{G}.ball.x') > 15); check('no errors (no sensor)', not errs, errs)
    # Motion permission refused.
    p, errs, lean = page(sensor=False); p.add_init_script("DeviceOrientationEvent.requestPermission=async()=>'denied'"); p.goto(URL); p.tap('#start'); p.wait_for_timeout(300)
    check('permission refused: still starts', p.evaluate(f'{G}.phase') in ('ready', 'play')); check('no errors (refused)', not errs, errs)
    # Sizes
    for n, w, h in [('small', 360, 640), ('desktop', 1280, 800), ('landscape', 785, 412)]:
        p, errs, lean = page(viewport={'width': w, 'height': h}); p.goto(URL); p.wait_for_timeout(200)
        p.tap('#start'); p.wait_for_timeout(300); shot(p, '7-' + n)
        r = p.evaluate("['board','flat','pause'].every(i=>{const r=document.getElementById(i).getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5})")
        big = p.evaluate('document.getElementById("board").getBoundingClientRect().height') > min(h * .55, w * .9)
        check(f'board is a sensible size at {w}x{h}', big)
        check(f'everything fits at {w}x{h}', r and not errs, errs)
    # Themes: the template's sprites replace the plain shapes; a bad name falls back.
    p, errs, lean = page(); p.goto(URL + '?theme=template'); p.wait_for_timeout(300); p.tap('#start'); p.wait_for_function(f"{G}.phase==='play'")
    p.evaluate(f'()=>{{const g={G};g.contact=()=>{{}};g.addFruit();g.fruit.x=9.5;g.fruit.y=17.5;g.chasers[1].scared=true;g.fright=5}}'); p.wait_for_timeout(200); shot(p, '9-template')
    check('theme with sprites loads', p.evaluate('tiltPac.view.theme.name==="template"&&!!tiltPac.view.theme.image') and not errs, errs)
    p, errs, lean = page(); p.goto(URL + '?theme=nope'); p.wait_for_timeout(300); check('unknown theme falls back to plain', p.evaluate('tiltPac.view.theme.name') == 'plain')
    p, errs, lean = page(); p.goto(URL + 'tools/gyro-test.html'); lean(0, 10); p.tap('#go'); p.wait_for_timeout(400); shot(p, '8-sensor')
    check('sensor test page', p.inner_text('#r') == 'Tilt works' and not errs, errs)
    br.close()
print('\nFAILED: ' + ', '.join(bad) if bad else '\nall passed'); sys.exit(bool(bad))
