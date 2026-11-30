# Φτιάχνει τα έτοιμα πειράματα, js/examples.js, μέσα από την ίδια την εφαρμογή.
#
# Κάθε πείραμα στήνεται με τα εργαλεία της εφαρμογής σε Microsoft Edge χωρίς παράθυρο,
# με το ίδιο σενάριο που φτιάχνει τις εικόνες για τον ιστότοπο, και αποθηκεύεται ως
# σκηνή. Η σκηνή δεν κρατά την τάξη ούτε την κάμερα, ώστε να ανοίγει στην τάξη που
# διάλεξε ο χρήστης και να χωρά σε κάθε οθόνη, ούτε ανοιχτά ίχνη κίνησης.
#
# Χρήση: python tools/make_examples.py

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

SPRING = r"""
__S.line('wood', [[4.2, -4.3], [5.8, -4.3]], true);
const box = __S.rect('wood', 5.0, -2.4, 0.6, 0.45);
box.spec.showTrail = true;
__S.link('spring', [5.0, -2.55], [5.0, -4.3]);
__S.done(); true
"""

SEESAW = r"""
__S.poly('wood', [[4.6, 0], [5.4, 0], [5.0, -0.6]], true);
const plank = __S.rect('wood', 5.0, -0.68, 4.2, 0.14);
__S.pin(5.0, -0.68);
__S.rect('stone', 3.3, -1.1, 0.45, 0.45);
__S.rect('wood', 6.7, -1.1, 0.45, 0.45);
__S.done(); true
"""

# Η σειρά είναι η σειρά στο ράφι. Το icon είναι ένα απλό σχέδιο σε SVG, 48 επί 48.
EXAMPLES = [
    ('ramp', C.RAMP, '<path d="M4 38L40 16"/><rect x="11" y="20" width="10" height="7" rx="1" transform="rotate(-31 16 24)"/><circle cx="38" cy="36" r="4"/><path d="M2 42h44"/>'),
    ('fall', C.MATERIALS, '<circle cx="9" cy="12" r="4"/><circle cx="19" cy="12" r="4"/><circle cx="29" cy="12" r="4"/><circle cx="39" cy="12" r="4"/><path d="M9 20v8M19 20v8M29 20v8M39 20v8" stroke-dasharray="2 3"/><path d="M2 42h44"/>'),
    ('pendulum', C.PENDULUM, '<path d="M14 6h20"/><path d="M24 6l10 24"/><circle cx="35" cy="33" r="5"/><path d="M10 28a16 16 0 0 0 30 4" stroke-dasharray="2 3"/>'),
    ('water', C.WATER, '<path d="M4 18l6 24h28l6-24"/><path d="M7 28c4-2 7 2 11 0s7 2 11 0 7 2 12 0"/><circle cx="16" cy="25" r="3.5"/><circle cx="32" cy="37" r="3.5"/>'),
    ('pulleys', C.PULLEYS, '<path d="M8 6h32"/><circle cx="17" cy="12" r="4"/><circle cx="31" cy="12" r="4"/><path d="M13 12v18M35 12v10M17 8h14"/><rect x="9" y="30" width="8" height="8" rx="1"/><rect x="31" y="22" width="8" height="8" rx="1"/>'),
    ('spring', SPRING, '<path d="M14 6h20"/><path d="M24 6v4l-5 3 10 4-10 4 10 4-5 3v3"/><rect x="17" y="31" width="14" height="10" rx="1"/>'),
    ('seesaw', SEESAW, '<path d="M4 30l40-6"/><path d="M19 42l5-14 5 14z"/><rect x="6" y="20" width="8" height="8" rx="1"/><rect x="34" y="16" width="7" height="7" rx="1"/><path d="M2 42h44"/>'),
    ('throw', C.THROW, '<path d="M4 8c6 6 12 10 18 11"/><circle cx="7" cy="7" r="3"/><path d="M22 19c8 1 14 8 18 21" stroke-dasharray="2 3"/><path d="M2 42h44"/>'),
]


# Τα πειράματα που ανοίγουν χωρίς απώλειες ενέργειας.
LOSSLESS = {'pendulum', 'spring'}


def main():
    quiet = type('Quiet', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None})
    server = http.server.ThreadingHTTPServer(('127.0.0.1', C.SERVE_PORT), functools.partial(quiet, directory=C.ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix='physketch-examples-')
    edge = subprocess.Popen([C.EDGE, '--headless=new', f'--remote-debugging-port={C.PORT}', f'--user-data-dir={profile}',
                             '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    out = []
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
        for eid, js, icon in EXAMPLES:
            page.open()
            page.js(js)
            time.sleep(0.3)
            scene = json.loads(page.js('__physketch.sceneText()'))
            scene.pop('level', None)
            # Το ίχνος δεν είναι ανοιχτό από την αρχή. Το ανοίγει όποιος το θέλει, από τον πίνακα του σώματος.
            # Οι τιμές των δυνάμεων δεν είναι ανοιχτές από την αρχή, όπως σε ένα σώμα που ζωγραφίζει το παιδί.
            for item in scene['objects']:
                item['spec'].pop('showTrail', None)
                item['spec'].pop('forceValues', None)
            for key in ('viewW', 'camX', 'viewY', 'predictions', 'twin'):
                scene['world'].pop(key, None)
            # Τα πειράματα ενέργειας ανοίγουν σε κόσμο χωρίς απώλειες, που ισχύει μόνο στην Ε΄ και ΣΤ΄.
            if eid in LOSSLESS:
                scene['world']['losses'] = False
            out.append({'id': eid, 'icon': icon, 'scene': scene})
            print('  ', eid, len(scene['objects']), 'σώματα')
    finally:
        edge.terminate()
        try:
            edge.wait(10)
        except subprocess.TimeoutExpired:
            edge.kill()
        shutil.rmtree(profile, ignore_errors=True)
        server.shutdown()
    text = ('// Τα έτοιμα πειράματα. Φτιάχνονται με το tools/make_examples.py, μην τα αλλάζετε με το χέρι.\n'
            '// Οι τίτλοι και οι περιγραφές είναι στο i18n.js, ex_<id> και ex_<id>_desc.\n'
            'export const EXAMPLES = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with open(os.path.join(C.ROOT, 'js', 'examples.js'), 'w', encoding='utf-8', newline='') as f:
        f.write(text)
    print('js/examples.js', f'{len(text) // 1024} KB')


if __name__ == '__main__':
    main()
