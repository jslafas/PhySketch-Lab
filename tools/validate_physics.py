# Ελέγχει τη φυσική της εφαρμογής με γνωστά αποτελέσματα από τους τύπους.
#
# Κάθε έλεγχος στήνει μια σκηνή με τα εργαλεία της εφαρμογής σε Microsoft Edge χωρίς
# παράθυρο, τρέχει τη μηχανή βήμα βήμα στον χρόνο του κόσμου και συγκρίνει αυτό που
# μετρήθηκε με αυτό που δίνει ο τύπος: ελεύθερη πτώση, κεκλιμένο επίπεδο με τριβή,
# στατική τριβή, εκκρεμές, ελατήριο, βολή, αναπήδηση, διατήρηση της ενέργειας,
# οριακή ταχύτητα στον αέρα, και ο κόσμος χωρίς απώλειες της Ε΄ και ΣΤ΄. Τα αποτελέσματα γράφονται στο docs/validation.md, με το
# σφάλμα κάθε μέτρησης και το όριο που δεχόμαστε.
#
# Χρήση: python tools/validate_physics.py

import datetime
import functools
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capture_media as C  # noqa: E402

# Οι έλεγχοι, μέσα στη σελίδα. Κάθε έλεγχος επιστρέφει το αναμενόμενο, το μετρημένο και
# το όριο, σχετικό ή απόλυτο.
TESTS = r"""
window.__V = (() => {
  const P = __physketch, S = P.state, g = 9.81;
  const scene = (world) => {
    P.loadScene({ app: 'Physketch', format: 1, objects: [], joints: [], world: Object.assign({ gravityId: 'gEarth', airId: 'airNone', groundId: 'groundWood', viewW: 16, camX: 5, viewY: 0 }, world || {}) });
    P.setLevel('big');
  };
  const start = () => { __S.done(); P.setSim('running'); };
  const step = () => P.physics.step(P.objects);
  const dt = () => P.physics.dt;
  const deg = Math.PI / 180;
  // Η μέση τιμή των μισών περιόδων από τις αλλαγές πρόσημου μιας ταχύτητας.
  const period = (vals, h) => {
    const z = [];
    for (let i = 1; i < vals.length; i++) {
      if ((vals[i - 1] < 0) !== (vals[i] < 0)) z.push((i - 1 + vals[i - 1] / (vals[i - 1] - vals[i])) * h);
    }
    if (z.length < 3) return NaN;
    return (2 * (z[z.length - 1] - z[0])) / (z.length - 1);
  };
  // Ελάχιστα τετράγωνα για s = s0 + v0·t + ½·a·t².
  const accel = (ts, ss) => {
    const n = ts.length;
    let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, Y0 = 0, Y1 = 0, Y2 = 0;
    for (let i = 0; i < n; i++) {
      const t = ts[i], y = ss[i];
      S0 += 1; S1 += t; S2 += t * t; S3 += t ** 3; S4 += t ** 4; Y0 += y; Y1 += y * t; Y2 += y * t * t;
    }
    const M = [[S0, S1, S2], [S1, S2, S3], [S2, S3, S4]], Y = [Y0, Y1, Y2];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M);
    const M2 = M.map((r, i) => [r[0], r[1], Y[i]]);
    return (2 * det(M2)) / D;
  };
  const ramp = (angle, mat, boxMat) => {
    scene();
    const L = 7, c = Math.cos(angle), s = Math.sin(angle);
    const x0 = 0, y0 = -L * s - 0.05;
    const line = __S.line(mat, [[x0, y0], [x0 + L * c, y0 + L * s]], true);
    const r = line.spec.lineR || 0.03;
    const w = 0.5, h = 0.3;
    const px = x0 + 2 * c, py = y0 + 2 * s;
    const box = __S.box(boxMat, px + s * (h / 2 + r + 0.004), py - c * (h / 2 + r + 0.004), w, h, angle, false);
    return { box, c, s };
  };
  const tests = [];
  const add = (id, name, expected, measured, unit, tol, absolute = false) => {
    const err = absolute ? Math.abs(measured - expected) : Math.abs(measured - expected) / Math.abs(expected);
    tests.push({ id, name, expected, measured, unit, err, tol, absolute, ok: Number.isFinite(measured) && err <= tol });
  };

  // 1. Ελεύθερη πτώση χωρίς αέρα, σε 0,8 s: ½·g·t².
  scene();
  let b = __S.circle('iron', 5, -8, 0.2);
  start();
  let y0 = b.body.translation().y;
  for (let i = 0; i < 48; i++) step();
  add('fall', 'Ελεύθερη πτώση στη Γη, χωρίς αέρα, σε 0,8 s', 0.5 * g * 0.64, b.body.translation().y - y0, 'm', 0.01);

  // 2. Το ίδιο στη Σελήνη.
  scene({ gravityId: 'gMoon' });
  b = __S.circle('iron', 5, -8, 0.2);
  start();
  y0 = b.body.translation().y;
  for (let i = 0; i < 48; i++) step();
  add('moon', 'Ελεύθερη πτώση στη Σελήνη, σε 0,8 s', 0.5 * 1.62 * 0.64, b.body.translation().y - y0, 'm', 0.01);

  // 3 και 4. Κεκλιμένο επίπεδο με τριβή, a = g·(ημθ − μ·συνθ), με μ τον γεωμετρικό μέσο.
  for (const [id, name, ang, rampMat, boxMat] of [
    ['incline', 'Ξύλο σε ξύλινη ράμπα 30°, επιτάχυνση', 30, 'wood', 'wood'],
    ['rubber', 'Λάστιχο σε ξύλινη ράμπα 40°, επιτάχυνση', 40, 'wood', 'rubber'],
  ]) {
    const r = ramp(ang * deg, rampMat, boxMat);
    const mu = Math.sqrt(r.box.spec.mat.friction * 0.4);
    start();
    const ts = [], ss = [];
    const p0 = r.box.body.translation();
    for (let i = 1; i <= 90; i++) {
      step();
      if (i >= 6) {
        const p = r.box.body.translation();
        ts.push(i * dt());
        ss.push((p.x - p0.x) * r.c + (p.y - p0.y) * r.s);
      }
    }
    add(id, name, g * (Math.sin(ang * deg) - mu * Math.cos(ang * deg)), accel(ts, ss), 'm/s²', 0.05);
  }

  // 5. Στατική τριβή: σε 15° το ξύλο μένει ακίνητο, γιατί εφ15° < 0,4.
  {
    const r = ramp(15 * deg, 'wood', 'wood');
    start();
    const p0 = r.box.body.translation();
    for (let i = 0; i < 120; i++) step();
    const p = r.box.body.translation();
    add('static', 'Ξύλο σε ξύλινη ράμπα 15°, μετακίνηση σε 2 s', 0, Math.hypot(p.x - p0.x, p.y - p0.y), 'm', 0.01, true);
  }

  // 6. Εκκρεμές μήκους 2 m από 10°: T = 2π·√(L/g)·(1 + θ²/16).
  scene();
  {
    const L = 2, th = 10 * deg, ax = 5, ay = -5;
    b = __S.circle('iron', ax + L * Math.sin(th), ay + L * Math.cos(th), 0.1);
    __S.link('rope', [ax + L * Math.sin(th), ay + L * Math.cos(th)], [ax, ay]);
    start();
    const vx = [];
    for (let i = 0; i < 60 * 9; i++) { step(); vx.push(b.body.linvel().x); }
    add('pendulum', 'Εκκρεμές 2 m από 10°, περίοδος', 2 * Math.PI * Math.sqrt(L / g) * (1 + (th * th) / 16), period(vx, dt()), 's', 0.01);
  }

  // 7. Ελατήριο χωρίς απόσβεση: T = 2π·√(m/k).
  scene();
  {
    __S.line('wood', [[4.2, -4.3], [5.8, -4.3]], true);
    b = __S.rect('wood', 5.0, -2.4, 0.6, 0.45);
    __S.link('spring', [5.0, -2.55], [5.0, -4.3]);
    const j = P.joints[P.joints.length - 1];
    P.applyJointProps(j, { ...j, damping: 0, zeta: 0 });
    start();
    const vy = [];
    for (let i = 0; i < 60 * 6; i++) { step(); vy.push(b.body.linvel().y); }
    add('spring', 'Ελατήριο χωρίς απόσβεση, περίοδος', 2 * Math.PI * Math.sqrt(b.body.mass() / j.k), period(vy, dt()), 's', 0.01);
  }

  // 8. Βολή με 6 m/s στις 45°, χωρίς αέρα: R = v²/g.
  scene();
  {
    b = __S.circle('iron', 1, -6, 0.1);
    start();
    const v0 = 6;
    b.body.setLinvel({ x: v0 * Math.cos(45 * deg), y: -v0 * Math.sin(45 * deg) }, true);
    const p0 = b.body.translation();
    let prev = { ...p0 }, R = NaN;
    for (let i = 0; i < 300; i++) {
      step();
      const p = b.body.translation();
      if (i > 5 && prev.y < p0.y && p.y >= p0.y) {
        const f = (p0.y - prev.y) / (p.y - prev.y);
        R = prev.x + f * (p.x - prev.x) - p0.x;
        break;
      }
      prev = { ...p };
    }
    add('throw', 'Βολή 6 m/s στις 45°, βεληνεκές', (v0 * v0) / g, R, 'm', 0.01);
  }

  // 9. Αναπήδηση λάστιχου, συντελεστής 0,8: το ύψος της πρώτης αναπήδησης είναι 0,64 του αρχικού.
  scene();
  {
    const r = 0.2, h0 = 2;
    b = __S.circle('rubber', 5, -(h0 + r), r);
    start();
    let hit = false, top = Infinity;
    for (let i = 0; i < 60 * 4; i++) {
      step();
      const p = b.body.translation(), v = b.body.linvel();
      if (!hit && v.y < 0) hit = true;
      if (hit) top = Math.min(top, p.y);
      if (hit && v.y > 0 && top < Infinity && p.y > top + 0.05) break;
    }
    add('bounce', 'Λάστιχο από 2 m, ύψος αναπήδησης προς αρχικό ύψος', 0.64, (-top - r) / h0, '', 0.05);
  }

  // 10. Διατήρηση της ενέργειας στο εκκρεμές, χωρίς αέρα, για 10 s.
  scene({ energy: true });
  {
    const L = 2, th = 40 * deg, ax = 5, ay = -5;
    b = __S.circle('iron', ax + L * Math.sin(th), ay + L * Math.cos(th), 0.1);
    __S.link('rope', [ax + L * Math.sin(th), ay + L * Math.cos(th)], [ax, ay]);
    start();
    const e0 = P.energyNow();
    const E0 = e0.U + e0.K + e0.S;
    let Kmax = 0, dev = 0;
    for (let i = 0; i < 600; i++) {
      step();
      const e = P.energyNow();
      Kmax = Math.max(Kmax, e.K);
      dev = Math.max(dev, Math.abs(e.U + e.K + e.S - E0));
    }
    add('energy', 'Εκκρεμές 40° για 10 s, μεγαλύτερη αλλαγή της μηχανικής ενέργειας προς τη μέγιστη κινητική', 0, dev / Kmax, '', 0.02, true);
  }

  // 11. Οριακή ταχύτητα ενός φελλού στον αέρα: v = √(2·m·g / (ρ·Cd·A)), με Cd = 1,2 για
  // τον κύλινδρο και A τη διάμετρο επί το πάχος.
  scene({ airId: 'airNormal' });
  {
    const r = 0.1;
    // Ψηλά, ώστε να φτάσει την οριακή ταχύτητα πολύ πριν από το δάπεδο, σε 12 s.
    b = __S.circle('cork', 5, -800, r);
    start();
    for (let i = 0; i < 60 * 12; i++) step();
    const A = 2 * r * b.spec.thickness;
    add('terminal', 'Φελλός στον αέρα, οριακή ταχύτητα', Math.sqrt((2 * b.body.mass() * g) / (1.225 * 1.2 * A)), Math.hypot(b.body.linvel().x, b.body.linvel().y), 'm/s', 0.02);
  }

  // 12. Χαρτί στον αέρα: οριζόντιο πέφτει πιο αργά από όρθιο.
  scene({ airId: 'airNormal' });
  {
    const flat = __S.line('paper', [[2, -30], [2.6, -30]], false);
    const edge = __S.line('paper', [[6, -30.3], [6, -29.7]], false);
    start();
    for (let i = 0; i < 60; i++) step();
    const vf = Math.abs(flat.body.linvel().y), ve = Math.abs(edge.body.linvel().y);
    add('paper', 'Χαρτί σε 1 s, ταχύτητα οριζόντιου προς όρθιου, μικρότερη από 1', 0, vf / ve, '', 0.999, true);
  }

  // 13. Κόσμος χωρίς απώλειες: ένα λάστιχο από 2 m αναπηδά πάντα ως τα 2 m.
  scene({ losses: false });
  {
    const r = 0.2, h0 = 2;
    b = __S.circle('rubber', 5, -(h0 + r), r);
    start();
    const hs = [];
    for (let i = 0; i < 60 * 8; i++) { step(); hs.push(-b.body.translation().y - r); }
    const peaks = [];
    for (let i = 1; i < hs.length - 1; i++) if (hs[i] > 0.5 && hs[i] >= hs[i - 1] && hs[i] > hs[i + 1]) peaks.push(hs[i]);
    add('ideal_bounce', 'Χωρίς απώλειες, λάστιχο από 2 m, το χαμηλότερο από τα ύψη ' + peaks.length + ' αναπηδήσεων προς το αρχικό', 1, Math.min(...peaks) / h0, '', 0.01);
  }

  // 14. Κόσμος χωρίς απώλειες: ένα κιβώτιο σε ελατήριο ταλαντώνεται χωρίς να σβήνει.
  scene({ losses: false, energy: true });
  {
    b = __S.rect('wood', 5, -2.3, 0.5, 0.5);
    __S.link('spring', [5, -2.55], [5, -4.3]);
    start();
    const e0 = P.energyNow();
    const E0 = e0.U + e0.K + e0.S;
    let Kmax = 0, dev = 0;
    for (let i = 0; i < 600; i++) {
      step();
      const e = P.energyNow();
      Kmax = Math.max(Kmax, e.K);
      dev = Math.max(dev, Math.abs(e.U + e.K + e.S - E0));
    }
    add('ideal_spring', 'Χωρίς απώλειες, ελατήριο για 10 s, μεγαλύτερη αλλαγή της μηχανικής ενέργειας προς τη μέγιστη κινητική', 0, dev / Kmax, '', 0.02, true);
  }
  P.setSim('edit');
  return tests;
})();
"""


def main():
    quiet = type('Quiet', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None})
    server = http.server.ThreadingHTTPServer(('127.0.0.1', C.SERVE_PORT), functools.partial(quiet, directory=C.ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix='physketch-validate-')
    edge = subprocess.Popen([C.EDGE, '--headless=new', f'--remote-debugging-port={C.PORT}', f'--user-data-dir={profile}',
                             '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        targets = None
        for _ in range(100):
            try:
                targets = json.load(urllib.request.urlopen(f'http://127.0.0.1:{C.PORT}/json'))
                if any(t.get('type') == 'page' for t in targets):
                    break
            except OSError:
                time.sleep(0.2)
        page = C.Page(next(t for t in targets if t.get('type') == 'page')['webSocketDebuggerUrl'])
        page.call('Page.enable')
        page.call('Runtime.enable')
        page.size(1280, 800, 1)
        page.open()
        results = page.js(TESTS)
    finally:
        edge.terminate()
        try:
            edge.wait(10)
        except subprocess.TimeoutExpired:
            edge.kill()
        shutil.rmtree(profile, ignore_errors=True)
        server.shutdown()

    def num(x, d=3):
        if x is None:
            return ''
        return f'{x:.{d}f}'.replace('.', ',')

    ok = sum(1 for r in results if r['ok'])
    lines = [
        '# Έλεγχος της φυσικής',
        '',
        f'Τελευταίος έλεγχος {datetime.date.today():%d/%m/%Y}, με το `python tools/validate_physics.py`. '
        f'Πέρασαν {ok} από τους {len(results)} ελέγχους.',
        '',
        'Κάθε έλεγχος στήνει μια σκηνή με τα εργαλεία της εφαρμογής, τρέχει τη μηχανή στον χρόνο του κόσμου, '
        'με βήμα 1/60 του δευτερολέπτου, και συγκρίνει τη μέτρηση με τον τύπο. Όπου δεν γράφεται αλλιώς, '
        'ο αέρας είναι κλειστός, ώστε η σύγκριση να γίνεται με τους τύπους του σχολικού βιβλίου. '
        'Η τριβή ανάμεσα σε δύο υλικά είναι ο γεωμετρικός μέσος των συντελεστών τους. '
        'Το σφάλμα είναι σχετικό, εκτός από τους ελέγχους όπου το αναμενόμενο είναι μηδέν, όπου είναι απόλυτο.',
        '',
        '| Έλεγχος | Αναμενόμενο | Μετρήθηκε | Μονάδα | Σφάλμα | Όριο | Αποτέλεσμα |',
        '|---|---|---|---|---|---|---|',
    ]
    for r in results:
        err = num(r['err'], 3) if r['absolute'] else f"{num(100 * r['err'], 2)}%"
        tol = num(r['tol'], 3) if r['absolute'] else f"{num(100 * r['tol'], 1)}%"
        lines.append(f"| {r['name']} | {num(r['expected'])} | {num(r['measured'])} | {r['unit']} | {err} | {tol} | "
                     f"{'Πέρασε' if r['ok'] else 'Απέτυχε'} |")
        print(f"{'OK ' if r['ok'] else 'ΧΧ '} {r['id']:10s} {r['expected']:.4f} {r['measured']:.4f}")
    lines += ['', 'Ο έλεγχος του χαρτιού δείχνει μόνο ότι ένα οριζόντιο φύλλο πέφτει πιο αργά από ένα όρθιο, '
              'όχι πόσο, γιατί εκεί η πραγματική κίνηση εξαρτάται και από το πώς ταλαντεύεται το φύλλο.', '',
              'Οι δύο τελευταίοι έλεγχοι είναι στον κόσμο χωρίς απώλειες, με τον διακόπτη Απώλειες ενέργειας κλειστό. '
              'Εκεί δεν υπάρχουν τριβή, αέρας, απόσβεση και παραμόρφωση, και οι αναπηδήσεις είναι πλήρεις. '
              'Η μηχανή μόνη της κέρδιζε ή έχανε λίγη ενέργεια σε κάθε χτύπημα και στο ελατήριο, οπότε η εφαρμογή '
              'κρατά σταθερή τη μηχανική ενέργεια κάθε ομάδας σωμάτων που αγγίζονται ή είναι δεμένα.', '']
    with open(os.path.join(C.ROOT, 'docs', 'validation.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines))
    print(f'{ok}/{len(results)}  docs/validation.md')
    return 0 if ok == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
