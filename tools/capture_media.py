# Φτιάχνει εικόνες και GIF της εφαρμογής για τον ιστότοπο που την παρουσιάζει.
#
# Ανοίγει την εφαρμογή σε Microsoft Edge χωρίς παράθυρο, με δικό του άδειο προφίλ,
# ώστε να μην αγγίζει τις σκηνές που έχει αποθηκεύσει ο χρήστης. Στήνει κάθε σκηνή με τα
# ίδια εργαλεία που χρησιμοποιεί η εφαρμογή και τραβά εικόνες μέσα από το Chrome DevTools
# Protocol. Για τα GIF ο χρόνος της σελίδας προχωρά με το χέρι, καρέ καρέ, οπότε η κίνηση
# βγαίνει ομαλή και ίδια κάθε φορά, όσο αργά κι αν τραβιούνται οι εικόνες.
#
# Χρήση: python tools/capture_media.py [όνομα σκηνής ...]
# Χωρίς ονόματα φτιάχνει όλες τις σκηνές. Τα αρχεία πηγαίνουν στον φάκελο site-media.

import base64
import io
import json
import os
import functools
import http.server
import threading
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket
from PIL import Image, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'site-media')
# Τα αρχεία της εφαρμογής από έναν μικρό διακομιστή του ίδιου του σεναρίου. Το Physketch.html
# δεν κάνει, γιατί η κατασκευή του αφαιρεί το window.__physketch που χρειάζεται εδώ.
SERVE_PORT = 8791
APP = f'http://127.0.0.1:{SERVE_PORT}/index.html'
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
PORT = 9333

# Ένα ρολόι που προχωρά μόνο όταν το ζητάμε. Μέχρι να ανοίξει, η σελίδα τρέχει κανονικά.
FAKE_CLOCK = r"""
(() => {
  let t = 0, on = false;
  const q = [];
  const realNow = performance.now.bind(performance);
  const raf = window.requestAnimationFrame.bind(window);
  performance.now = () => (on ? t : realNow());
  window.requestAnimationFrame = (cb) => { if (on) { q.push(cb); return q.length; } return raf(cb); };
  window.__fakeStart = () => { t = realNow(); on = true; };
  window.__fakeQ = () => q.length;
  window.__tick = (ms) => { t += ms; const cbs = q.splice(0); for (const cb of cbs) cb(t); };
})();
"""

# Βοηθοί για να στήνονται οι σκηνές σε μέτρα. Το δάπεδο είναι στο y = 0 και το πάνω
# είναι αρνητικό, όπως μέσα στην εφαρμογή.
HELPERS = r"""
window.__S = (() => {
  const P = __physketch, S = P.state;
  const wp = (x, y) => [x * S.ppm, y * S.ppm];
  const last = () => P.objects[P.objects.length - 1];
  const solid = (mat, fixed) => { S.kind = 'solid'; S.material = mat; S.fixed = !!fixed; };
  return {
    P, S, wp, last,
    circle(mat, x, y, r, fixed) { solid(mat, fixed); S.shape = 'circle'; P.finishShape(wp(x - r, y - r), wp(x + r, y + r)); return last(); },
    rect(mat, x, y, w, h, fixed) { solid(mat, fixed); S.shape = 'rect'; P.finishShape(wp(x - w / 2, y - h / 2), wp(x + w / 2, y + h / 2)); return last(); },
    line(mat, pts, fixed = true) { solid(mat, fixed); P.finishLine(pts.map(([x, y]) => wp(x, y))); return last(); },
    poly(mat, pts, fixed) { solid(mat, fixed); P.finishPolygon(pts.map(([x, y]) => wp(x, y)), true); return last(); },
    box(mat, cx, cy, w, h, ang, fixed) {
      const c = Math.cos(ang), s = Math.sin(ang);
      const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
      return this.poly(mat, pts, fixed);
    },
    container(shape, mat, x0, y0, x1, y1) { solid(mat, true); S.shape = shape; P.finishShape(wp(x0, y0), wp(x1, y1)); return last(); },
    water(x0, y0, x1, y1) { S.kind = 'liquid'; S.liquid = 'water'; S.shape = 'rect'; P.finishShape(wp(x0, y0), wp(x1, y1)); S.kind = 'solid'; return last(); },
    pin(x, y) { P.createPin(wp(x, y)); },
    link(kind, a, b, path) { P.createLink(kind, wp(a[0], a[1]), wp(b[0], b[1]), path ? path.map(([x, y]) => wp(x, y)) : undefined); },
    pulley(x, y, fixed) { P.createPulley(wp(x, y), fixed); return last(); },
    screen(x, y) { return [S.W / 2 + (x - S.camX) * S.ppm, S.floorPx + (S.viewY + y) * S.ppm]; },
    view(viewW, camX, viewY) { const d = JSON.parse(P.sceneText()); Object.assign(d.world, { viewW, camX, viewY }); P.loadScene(d); },
    done() { S.selected = null; S.material = 'wood'; S.fixed = false; S.shape = 'rect'; S.kind = 'solid'; P.setSettingsOpen(false); },
  };
})();
"""


class Page:
    def __init__(self, ws_url):
        self.ws = websocket.create_connection(ws_url, max_size=None, timeout=120)
        self.n = 0

    def call(self, method, **params):
        self.n += 1
        mid = self.n
        self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get('result', {})

    def js(self, expr, wait=True):
        r = self.call('Runtime.evaluate', expression=expr, awaitPromise=wait, returnByValue=True)
        if 'exceptionDetails' in r:
            raise RuntimeError(json.dumps(r['exceptionDetails'])[:800])
        return r.get('result', {}).get('value')

    def size(self, w, h, dpr=1, mobile=False):
        self.call('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=dpr, mobile=mobile)
        self.call('Emulation.setTouchEmulationEnabled', enabled=mobile, maxTouchPoints=5 if mobile else 1)

    def shot(self):
        data = self.call('Page.captureScreenshot', format='png')['data']
        return Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')

    def mouse(self, kind, x, y):
        self.call('Input.dispatchMouseEvent', type=kind, x=x, y=y, button='left',
                  buttons=1 if kind != 'mouseReleased' else 0, clickCount=1, pointerType='mouse')

    def open(self, level='big', lang='el', hide_hint=True, keep_modal=False):
        """Μια καθαρή σελίδα, χωρίς αποθηκευμένη σκηνή, στο επίπεδο που ζητάμε."""
        # Η παλιά σελίδα σημαδεύεται, ώστε η αναμονή να μη τη μπερδέψει με την καινούρια.
        ready = "!window.__oldPage && document.readyState === 'complete' && !!window.__physketch && !!__physketch.physics"

        def wait():
            for _ in range(300):
                time.sleep(0.1)
                try:
                    if self.js(ready):
                        return
                except RuntimeError:
                    pass
            raise RuntimeError('Η σελίδα δεν φόρτωσε.')

        try:
            self.js("window.__oldPage = true; true")
        except RuntimeError:
            pass
        self.call('Page.navigate', url=APP)
        wait()
        self.js("localStorage.clear(); __physketch.noAutoSave(); window.__oldPage = true; true")
        self.call('Page.reload', ignoreCache=True)
        wait()
        self.js("__physketch.noAutoSave(); document.fonts.ready.then(() => true)")
        if lang != 'el':
            self.js(f"document.querySelector('[data-lang=\"{lang}\"]').click(); true")
        if not keep_modal:
            self.js(f"document.querySelector('[data-level-pick=\"{level}\"]').click(); true")
        if hide_hint:
            self.js("document.head.append(Object.assign(document.createElement('style'), { textContent: '#hint{visibility:hidden!important}' })); true")
        self.js(HELPERS + "; true")
        time.sleep(0.3)

    def fake(self):
        # Περιμένει το επόμενο καρέ της σελίδας, ώστε να μπει στην ουρά του ρολογιού.
        self.js("__fakeStart(); true")
        for _ in range(100):
            if self.js("__fakeQ()") > 0:
                return
            time.sleep(0.02)

    def tick(self, ms, sub=1000 / 60):
        """Προχωρά τον χρόνο της σελίδας σε μικρά καρέ, όπως μια οθόνη 60 Hz."""
        steps = max(1, round(ms / sub))
        self.js(f"for (let i = 0; i < {steps}; i++) __tick({ms / steps}); true")


def save_png(img, name, width=None):
    os.makedirs(os.path.join(OUT, 'screenshots'), exist_ok=True)
    if width and img.width > width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    path = os.path.join(OUT, 'screenshots', name)
    img.save(path, optimize=True)
    print('  ', os.path.relpath(path, ROOT), f'{img.width}x{img.height}', f'{os.path.getsize(path) // 1024} KB')


def save_gif(frames, name, fps=15, width=None, hold_last=1.5):
    os.makedirs(os.path.join(OUT, 'gifs'), exist_ok=True)
    if width:
        frames = [f.resize((width, round(f.height * width / f.width)), Image.LANCZOS) for f in frames]
    # Μία παλέτα για όλα τα καρέ, από ένα μωσαϊκό καρέ από όλη την κίνηση, χωρίς dithering,
    # για να μη τρεμοπαίζει το χαρτί.
    pick = frames[:: max(1, len(frames) // 6)][:6]
    mosaic = Image.new('RGB', (pick[0].width, pick[0].height * len(pick)))
    for i, f in enumerate(pick):
        mosaic.paste(f, (0, i * f.height))
    pal = mosaic.quantize(colors=255, method=Image.Quantize.MEDIANCUT)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    d = round(1000 / fps)
    durations = [d] * len(q)
    durations[-1] = int(hold_last * 1000)
    path = os.path.join(OUT, 'gifs', name)
    q[0].save(path, save_all=True, append_images=q[1:], duration=durations, loop=0, optimize=True, disposal=1)
    print('  ', os.path.relpath(path, ROOT), f'{q[0].width}x{q[0].height}', f'{len(q)} καρέ', f'{os.path.getsize(path) // 1024} KB')


def record(page, seconds, fps=15, before=None):
    frames = []
    dt = 1000 / fps
    for i in range(round(seconds * fps)):
        if before:
            before(i)
        page.tick(dt)
        frames.append(page.shot())
    return frames


# Σκηνές
#
# Η εικόνα δείχνει 10 μέτρα πλάτος, την Αυλή. Αριστερά είναι τα εργαλεία, κάτω η παλέτα
# και πάνω δεξιά τα κουμπιά του χρόνου, οπότε τα σώματα στήνονται περίπου από x = 1,3 ως
# x = 9,3 και από το δάπεδο ως y = -5.

MATERIALS = r"""
__S.circle('rubber', 2.6, -3.7, 0.32);
__S.circle('clay', 4.3, -3.7, 0.34);
__S.circle('iron', 6.0, -3.7, 0.3);
__S.circle('cork', 7.7, -3.7, 0.34);
__S.done(); true
"""

RAMP = r"""
const a = Math.atan2(2.4, 5.2);
__S.line('wood', [[1.3, -2.55], [6.5, -0.15]], true);
const d = 1.1, h = 0.6, w = 1.0;
const px = 1.3 + d * Math.cos(a), py = -2.55 + d * Math.sin(a);
const nx = Math.sin(a), ny = -Math.cos(a);
const off = h / 2 + 0.06;
const box = __S.box('wood', px + nx * off, py + ny * off, w, h, a);
box.spec.showForces = true; box.spec.forceValues = true;
const ball = __S.circle('stone', 7.3, -0.32, 0.3);
__S.done(); true
"""

PHONE = r"""
__S.circle('rubber', 0.85, -3.2, 0.26);
__S.circle('clay', 1.95, -3.2, 0.27);
__S.circle('iron', 3.05, -3.2, 0.24);
__S.done();
__S.view(4, 1.95, 0); true
"""

PENDULUM = r"""
const ball = __S.circle('iron', 8.35, -2.55, 0.3);
__S.link('rope', [8.35, -2.55], [6.6, -4.6]);
ball.spec.showEnergy = true; ball.spec.showTrail = true;
__S.P.setInstrument('energy', true);
__S.done(); true
"""

WATER = r"""
__S.container('basin', 'glass', 2.2, -1.9, 8.2, 0);
// Το νερό χύνεται από πάνω, όπως θα το έκανε ένα παιδί με την κηρομπογιά των υγρών.
__S.water(3.2, -4.4, 7.2, -2.9);
__S.circle('cork', 3.1, -3.6, 0.3);
__S.rect('wood', 4.4, -3.6, 0.7, 0.4);
__S.circle('ice', 5.8, -3.6, 0.3);
__S.circle('iron', 7.2, -3.6, 0.26);
__S.done(); true
"""

PULLEYS = r"""
const Y = -3.9;
__S.line('wood', [[3.6, Y - 0.4], [6.4, Y - 0.4]], true);
const p1 = __S.pulley(4.3, Y, true), p2 = __S.pulley(5.7, Y, true);
const r = p1.spec.r;
const A = __S.rect('stone', 4.3 - r, -1.9, 0.5, 0.5);
const B = __S.rect('wood', 5.7 + r, -1.9, 0.5, 0.5);
A.spec.showForces = true; A.spec.forceValues = true;
const path = [[4.3 - r, -2.15], [4.3 - r, Y], [4.3, Y - r * 1.05], [5.0, Y - r * 1.1], [5.7, Y - r * 1.05], [5.7 + r, Y], [5.7 + r, -2.15]];
__S.link('rope', [4.3 - r, -2.15], [5.7 + r, -2.15], path);
__S.done(); true
"""

THROW = r"""
__S.line('wood', [[1.3, -4.0], [2.2, -3.2], [3.2, -2.65], [4.0, -2.5]], true);
const ball = __S.circle('rubber', 1.55, -4.15, 0.2);
ball.spec.showTrail = true; ball.spec.showVelocity = true;
__S.done(); true
"""

def scene(page, js):
    page.js(js)
    time.sleep(0.4)


def shots(page):
    print('Εικόνες')
    # 1. Η πρώτη ερώτηση: ποιοι θα ζωγραφίσουν.
    page.size(1280, 800, 2)
    page.open(keep_modal=True)
    time.sleep(0.4)
    save_png(page.shot(), '01-choose-grade.png')

    # 2. Υλικά πριν από την Έναρξη.
    page.open()
    scene(page, MATERIALS)
    save_png(page.shot(), '02-materials-before-start.png')
    # 3. Τα ίδια μετά από λίγο: το λάστιχο αναπηδά, η πλαστελίνη βουλιάζει.
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(1350)
    save_png(page.shot(), '03-materials-falling.png')

    # 4. Κεκλιμένο επίπεδο με τις δυνάμεις.
    page.open()
    scene(page, RAMP)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(700)
    page.js("__physketch.setSim('paused'); true")
    page.tick(50)
    save_png(page.shot(), '04-forces-on-a-ramp.png')

    # 5. Εκκρεμές με τα παράθυρα ενέργειας.
    page.open()
    scene(page, PENDULUM)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(4300)
    save_png(page.shot(), '05-pendulum-energy.png')

    # 6. Βυθίζεται ή επιπλέει.
    page.open()
    scene(page, WATER)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(3500)
    save_png(page.shot(), '06-float-or-sink.png')

    # 7. Τροχαλίες.
    page.open()
    scene(page, PULLEYS)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(500)
    page.js("__physketch.setSim('paused'); true")
    page.tick(50)
    save_png(page.shot(), '07-pulleys.png')

    # 8. Ίχνος και ταχύτητα.
    page.open()
    scene(page, THROW)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(2300)
    page.js("__physketch.setSim('paused'); true")
    page.tick(50)
    save_png(page.shot(), '08-trail-and-velocity.png')

    # 9. Οι Ρυθμίσεις ανοιχτές.
    page.open()
    scene(page, MATERIALS)
    page.js("__physketch.setSettingsOpen(true); true")
    time.sleep(0.4)
    save_png(page.shot(), '09-settings.png')

    # 10. Νήπια, Α΄ και Β΄ τάξη: χωρίς αριθμούς.
    page.open(level='small')
    scene(page, RAMP.replace('box.spec.forceValues = true;', ''))
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(700)
    page.js("__physketch.setSim('paused'); true")
    page.tick(50)
    save_png(page.shot(), '10-preschool-level.png')

    # 11. Σε κινητό.
    page.size(390, 844, 3, mobile=True)
    page.open()
    scene(page, PHONE)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(900)
    page.js("__physketch.setSim('paused'); true")
    page.tick(50)
    save_png(page.shot(), '11-phone.png')

    # 12. Στα αγγλικά.
    page.size(1280, 800, 2)
    page.open(lang='en')
    scene(page, PENDULUM)
    page.fake()
    page.js("__physketch.setSim('running'); true")
    page.tick(4300)
    save_png(page.shot(), '12-english.png')


def gifs(page):
    print('GIF')
    page.size(960, 600, 1)

    # Ζωγραφίζω μια ράμπα και μια μπάλα και πατώ Έναρξη.
    page.open(hide_hint=False)
    page.fake()
    page.tick(300)
    frames = [page.shot()] * 8
    page.js("__S.S.fixed = true; true")
    import math
    ramp = [(1.6 + 4.6 * t, -3.3 + 2.9 * t + 0.03 * math.sin(t * 17)) for t in [i / 40 for i in range(41)]]
    pts = [page.js(f"__S.screen({x}, {y})") for x, y in ramp]
    page.mouse('mousePressed', *pts[0])
    for i, p in enumerate(pts[1:]):
        page.mouse('mouseMoved', *p)
        page.tick(1000 / 60)
        if i % 2 == 0:
            frames.append(page.shot())
    page.mouse('mouseReleased', *pts[-1])
    page.tick(100)
    frames += [page.shot()] * 5
    page.js("__S.S.fixed = false; __S.S.material = 'rubber'; true")
    loop = [(2.05 + 0.36 * math.cos(a), -3.95 + 0.36 * math.sin(a)) for a in [-math.pi / 2 + 2 * math.pi * i / 36 * 1.04 for i in range(37)]]
    pts = [page.js(f"__S.screen({x}, {y})") for x, y in loop]
    page.mouse('mousePressed', *pts[0])
    for i, p in enumerate(pts[1:]):
        page.mouse('mouseMoved', *p)
        page.tick(1000 / 60)
        if i % 2 == 0:
            frames.append(page.shot())
    page.mouse('mouseReleased', *pts[-1])
    page.tick(100)
    frames += [page.shot()] * 8
    page.js("__S.S.material = 'wood'; __S.S.selected = null; true")
    bx, by = page.js("(() => { const r = document.getElementById('playBtn').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    page.mouse('mouseMoved', bx, by)
    page.mouse('mousePressed', bx, by)
    page.mouse('mouseReleased', bx, by)
    frames += record(page, 2.3)
    save_gif(frames, 'draw-and-play.gif')

    # Υλικά που πέφτουν.
    page.open()
    scene(page, MATERIALS)
    page.fake()
    page.tick(50)
    frames = [page.shot()] * 8
    page.js("__physketch.setSim('running'); true")
    frames += record(page, 3.6)
    save_gif(frames, 'materials-falling.gif')

    # Το κιβώτιο γλιστρά στο κεκλιμένο επίπεδο με τις δυνάμεις.
    page.open()
    scene(page, RAMP)
    page.fake()
    page.tick(50)
    frames = [page.shot()] * 6
    page.js("__physketch.setSim('running'); true")
    frames += record(page, 2.6)
    save_gif(frames, 'forces-on-a-ramp.gif')

    # Εκκρεμές: η δυναμική γίνεται κινητική και πάλι πίσω.
    page.open()
    scene(page, PENDULUM)
    page.fake()
    page.tick(50)
    frames = [page.shot()] * 6
    page.js("__physketch.setSim('running'); true")
    frames += record(page, 6.0)
    save_gif(frames, 'pendulum-energy.gif')

    # Επιπλέει ή βυθίζεται.
    page.open()
    scene(page, WATER)
    page.fake()
    page.tick(50)
    frames = [page.shot()] * 6
    page.js("__physketch.setSim('running'); true")
    frames += record(page, 4.5)
    save_gif(frames, 'float-or-sink.gif')

    # Τροχαλίες.
    page.open()
    scene(page, PULLEYS)
    page.fake()
    page.tick(50)
    frames = [page.shot()] * 6
    page.js("__physketch.setSim('running'); true")
    frames += record(page, 2.2)
    save_gif(frames, 'pulleys.gif')

    # Βολή με ίχνος.
    page.open()
    scene(page, THROW)
    page.fake()
    page.tick(50)
    frames = [page.shot()] * 6
    page.js("__physketch.setSim('running'); true")
    frames += record(page, 3.2)
    save_gif(frames, 'trail-and-velocity.gif')


BANNER_CSS = """
.brand, .controls, .tools, .instruments, #hint, .settings, .popover, .pan-sliders { display: none !important; }
.palette { visibility: hidden !important; bottom: -34px !important; }
"""

# Το banner: τα σώματα στις άκρες και ήσυχο κέντρο για τον τίτλο. Η εικόνα δείχνει 16 μέτρα.
BANNER = r"""
const S = __S;
// Η κάμερα δεν πηγαίνει πιο δεξιά από x = 6 σε αυτή την κλίμακα, οπότε η εικόνα δείχνει
// από x = -2 ως x = 14. Αριστερά: ράμπα με μια μπάλα που κυλά και αφήνει ίχνος, κι ένα
// κιβώτιο.
S.line('wood', [[-1.4, -2.55], [-0.2, -1.9], [1.0, -1.35], [1.9, -1.15]], true);
const b1 = S.circle('rubber', -1.1, -2.66, 0.2); b1.spec.showTrail = true;
S.rect('wood', 2.6, -0.3, 0.7, 0.6);
S.circle('stone', -0.4, -0.22, 0.22);
// Κέντρο κάτω: λίγα μικρά σώματα, για να φαίνεται κάτι και όταν το banner κόβεται στο κινητό.
S.circle('clay', 5.3, -1.9, 0.2);
S.circle('iron', 6.1, -0.18, 0.18);
S.circle('cork', 6.85, -0.2, 0.2);
// Δεξιά: μια λεκάνη με νερό και ένα εκκρεμές με ίχνος. Κάτω δεξιά μένει χώρος για τον
// χάρακα, που σκεπάζεται μετά.
S.container('basin', 'glass', 8.2, -1.0, 10.2, 0);
S.water(8.6, -2.2, 9.8, -1.4);
S.circle('cork', 8.8, -1.6, 0.17);
S.rect('wood', 9.65, -1.6, 0.4, 0.22);
const pend = S.circle('iron', 12.9, -2.1, 0.22); pend.spec.showTrail = true;
S.link('rope', [12.9, -2.1], [11.6, -2.75]);
S.done();
S.view(16, 6, 0); true
"""


def banner(page):
    print('Banner')
    page.size(1600, 360, 2)
    page.open()
    page.js("document.head.append(Object.assign(document.createElement('style'), { textContent: " + json.dumps(BANNER_CSS) + " })); window.dispatchEvent(new Event('resize')); true")
    time.sleep(0.5)
    page.js(HELPERS + "; true")
    page.js(BANNER)
    time.sleep(0.4)
    page.fake()
    page.js("for (const o of __physketch.objects) if (o.spec.showTrail === undefined && o.spec.material === 'rubber') o.spec.showTrail = true; __physketch.setSim('running'); true")
    page.tick(1150)
    page.js("__physketch.setSim('paused'); true")
    page.tick(50)
    img = page.shot()
    W, floor = page.js("[__physketch.state.W, __physketch.state.floorPx]")
    k = img.width / W
    # Ο χάρακας κάτω δεξιά σκεπάζεται με χαρτί από ένα άδειο κομμάτι αριστερά, ανάμεσα
    # στην πέτρα και στο κιβώτιο, στο ίδιο ύψος.
    box = (int((W - 205) * k), int((floor - 52) * k), int((W - 4) * k), int((floor - 6) * k))
    cx = int(190 * k)
    patch = img.crop((cx, box[1], cx + box[2] - box[0], box[3]))
    img.paste(patch, (box[0], box[1]))
    os.makedirs(os.path.join(OUT, 'banner'), exist_ok=True)
    path = os.path.join(OUT, 'banner', 'banner-paper.png')
    img.save(path, optimize=True)
    print('  ', os.path.relpath(path, ROOT), f'{img.width}x{img.height}', f'{os.path.getsize(path) // 1024} KB')
    # Μια σκούρα εκδοχή, σαν μπλε πίνακας, για λευκό τίτλο από πάνω. Πολλαπλασιάζεται με
    # ένα βαθύ μπλε, ώστε τα χρώματα των σωμάτων να μένουν, πιο σκοτεινά.
    dark = ImageChops.multiply(img, Image.new('RGB', img.size, (74, 96, 128)))
    path = os.path.join(OUT, 'banner', 'banner-dark.png')
    dark.save(path, optimize=True)
    print('  ', os.path.relpath(path, ROOT), f'{dark.width}x{dark.height}', f'{os.path.getsize(path) // 1024} KB')


def main():
    want = set(sys.argv[1:]) or {'shots', 'gifs', 'banner'}
    quiet = type('Quiet', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None})
    server = http.server.ThreadingHTTPServer(('127.0.0.1', SERVE_PORT), functools.partial(quiet, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix='physketch-capture-')
    edge = subprocess.Popen([EDGE, '--headless=new', f'--remote-debugging-port={PORT}', f'--user-data-dir={profile}',
                             '--no-first-run', '--no-default-browser-check', '--disable-extensions',
                             '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio',
                             '--window-size=1280,800', 'about:blank'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        targets = None
        for _ in range(100):
            try:
                targets = json.load(urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json'))
                if any(t.get('type') == 'page' for t in targets):
                    break
            except OSError:
                time.sleep(0.2)
        page = Page(next(t for t in targets if t.get('type') == 'page')['webSocketDebuggerUrl'])
        page.call('Page.enable')
        page.call('Runtime.enable')
        page.call('Page.addScriptToEvaluateOnNewDocument', source=FAKE_CLOCK)
        if 'shots' in want:
            shots(page)
        if 'gifs' in want:
            gifs(page)
        if 'banner' in want:
            banner(page)
    finally:
        edge.terminate()
        try:
            edge.wait(10)
        except subprocess.TimeoutExpired:
            edge.kill()
        shutil.rmtree(profile, ignore_errors=True)
        server.shutdown()


if __name__ == '__main__':
    main()
