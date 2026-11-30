# Φτιάχνει το Physketch.html, ένα μόνο αρχείο που ανοίγει με διπλό κλικ και δουλεύει
# χωρίς σύνδεση στο διαδίκτυο, και το dist/physketch.zip για ανέβασμα σε διακομιστή.
#
# Ο φυλλομετρητής δεν φορτώνει modules από τον δίσκο, άρα το index.html θέλει τοπικό
# διακομιστή. Εδώ τα modules του φακέλου js ενώνονται σε ένα κανονικό script, το καθένα
# στη δική του εμβέλεια, και μπαίνουν μέσα στη σελίδα μαζί με το CSS, τη γραμματοσειρά,
# τη μηχανή φυσικής και τα κείμενα των αδειών από τον φάκελο vendor. Η σελίδα δεν ζητά
# τίποτα από το διαδίκτυο. Η δημόσια έκδοση δεν έχει τις βοηθητικές συναρτήσεις για
# τις δοκιμές.
#
# Το zip έχει τον φάκελο physketch με το index.html, που είναι το ίδιο ενιαίο αρχείο,
# και τον φάκελο licenses με τα κείμενα των αδειών.
#
# Χρήση, από τον φάκελο της εφαρμογής:  python tools/build.py

import base64
import html as htmllib
import io
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAPIER = 'vendor/rapier2d-compat-0.14.0.es.js'
OUT = 'Physketch.html'
ZIP = 'dist/physketch.zip'


def read(rel):
    return io.open(os.path.join(ROOT, rel), encoding='utf-8').read()


IMPORT_RE = re.compile(r"^import\s+(\{[^}]*\}|[A-Za-z_$][\w$]*)\s+from\s+'([^']+)';[ \t]*$", re.M)
EXPORT_RE = re.compile(r"^export\s+(function\*?|async\s+function|const|let|class)\s+([A-Za-z_$][\w$]*)", re.M)
DEBUG_RE = re.compile(r"\n// Για έλεγχο από την κονσόλα κατά την ανάπτυξη\.\nwindow\.__physketch = \{.*?\n\};\n", re.S)


def module_name(spec, base):
    if 'rapier' in spec:
        return 'RAPIER'
    return os.path.normpath(os.path.join(os.path.dirname(base), spec)).replace('\\', '/')


def transform(rel):
    src = read(rel)
    deps = []

    def repl_import(m):
        what, spec = m.group(1), m.group(2)
        name = module_name(spec, rel)
        if name == 'RAPIER':
            return f'const {what} = window.RAPIER;'
        deps.append(name)
        if what.startswith('{'):
            inner = ' '.join(what[1:-1].split())
            inner = re.sub(r'\b([\w$]+)\s+as\s+([\w$]+)', r'\1: \2', inner)
            return f"const {{ {inner} }} = __m['{name}'];"
        return f"const {what} = __m['{name}'].default;"

    src = IMPORT_RE.sub(repl_import, src)
    if re.search(r'^\s*import\s', src, re.M) or re.search(r'^export\s+(default|\{)', src, re.M):
        sys.exit(f'{rel}: μορφή import ή export που δεν υποστηρίζεται')
    names = [m.group(2) for m in EXPORT_RE.finditer(src)]
    src = EXPORT_RE.sub(lambda m: f'{m.group(1)} {m.group(2)}', src)
    body = f"__m['{rel}'] = (function () {{\n'use strict';\n{src}\nreturn {{ {', '.join(names)} }};\n}})();\n"
    return body, deps


def bundle(entry):
    done, order = set(), []

    def visit(rel):
        if rel in done:
            return
        done.add(rel)
        body, deps = transform(rel)
        for d in deps:
            visit(d)
        order.append(body)

    visit(entry)
    return 'const __m = {};\n' + '\n'.join(order)


def rapier_script():
    src = read(RAPIER)
    src = re.sub(r'//# sourceMappingURL=.*$', '', src, flags=re.M)
    m = re.search(r'export\s*\{([^}]*)\}\s*;?\s*$', src)
    if not m:
        sys.exit('Η μηχανή φυσικής δεν έχει την αναμενόμενη μορφή')
    pairs = []
    for item in m.group(1).split(','):
        item = item.strip()
        if not item:
            continue
        local, _, exported = item.partition(' as ')
        pairs.append(f'"{(exported or local).strip()}": {local.strip()}')
    return ('window.RAPIER = (function () {\n' + src[:m.start()] +
            '\nconst __e = {' + ', '.join(pairs) + '};\nreturn __e.default || __e;\n})();\n')


def fonts_css():
    css = read('css/fonts.css')

    def data_url(m):
        path = os.path.normpath(os.path.join(ROOT, 'css', m.group(1)))
        b64 = base64.b64encode(open(path, 'rb').read()).decode('ascii')
        return f'url(data:font/woff2;base64,{b64})'

    return re.sub(r'url\(([^)]+\.woff2)\)', data_url, css)


def inline(js):
    return js.replace('</script', '<\\/script')


def main():
    html = read('index.html')
    html = html.replace('<link rel="stylesheet" href="css/fonts.css">', f'<style>\n{fonts_css()}\n</style>')
    html = html.replace('<link rel="stylesheet" href="css/styles.css">', f"<style>\n{read('css/styles.css')}\n</style>")
    # Τα κείμενα των αδειών μπαίνουν μέσα στον πίνακα Σχετικά.
    html = re.sub(r'(<pre class="license" data-license="([^"]+)">)(</pre>)',
                  lambda m: m.group(1) + htmllib.escape(read(m.group(2) if m.group(2) == 'LICENSE' else 'vendor/licenses/' + m.group(2))) + m.group(3), html)
    # Η σημείωση για το άνοιγμα από τον δίσκο δεν χρειάζεται στο ενιαίο αρχείο.
    html = re.sub(r'<script id="fileNotice">.*?</script>\s*', '', html, flags=re.S)
    tag = '<script type="module" src="js/app.js"></script>'
    if tag not in html:
        sys.exit('Δεν βρέθηκε το script της εφαρμογής στο index.html')
    app, n = DEBUG_RE.subn('\n', bundle('js/app.js'))
    if n != 1:
        sys.exit('Δεν βρέθηκαν οι βοηθητικές συναρτήσεις για τις δοκιμές')
    html = html.replace(tag, f'<script>\n{inline(rapier_script())}</script>\n<script>\n{inline(app)}</script>')
    for remote in ('fonts.googleapis', 'fonts.gstatic', 'cdn.jsdelivr', 'href="css/', 'src="js/'):
        if remote in html:
            sys.exit(f'Η σελίδα ζητά ακόμη εξωτερικό αρχείο: {remote}')
    io.open(os.path.join(ROOT, OUT), 'w', encoding='utf-8', newline='\n').write(html)
    print(f'{OUT}: {len(html.encode("utf-8")) / 1e6:.2f} MB')

    # Κάθε αρχείο του zip έχει δικαιώματα 644 και κάθε φάκελος 755. Χωρίς αυτά, ένας
    # διακομιστής όπως το Plesk του ΠΣΔ αποσυμπιέζει τα αρχεία με 600, που δεν τα
    # διαβάζει ο διακομιστής ιστού, και η σελίδα απαντά 403 Forbidden.
    def entry(name, mode):
        info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.create_system = 3
        info.external_attr = (mode << 16) | (0x10 if name.endswith('/') else 0)
        return info

    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    # Τα αρχεία μπαίνουν απευθείας στη ρίζα του zip και όχι σε φάκελο physketch, ώστε να
    # αποσυμπιέζονται κατευθείαν στον φάκελο της ιστοσελίδας.
    with zipfile.ZipFile(os.path.join(ROOT, ZIP), 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(entry('index.html', 0o100644), html.encode('utf-8'))
        # Η άδεια της εφαρμογής, GNU GPL 3.0 ή νεότερη, δίπλα στο index.html.
        z.writestr(entry('LICENSE', 0o100644), open(os.path.join(ROOT, 'LICENSE'), 'rb').read())
        z.writestr(entry('licenses/', 0o40755), b'')
        lic = os.path.join(ROOT, 'vendor', 'licenses')
        for name in sorted(os.listdir(lic)):
            data = open(os.path.join(lic, name), 'rb').read()
            z.writestr(entry(f'licenses/{name}', 0o100644), data)
    print(f'{ZIP}: {os.path.getsize(os.path.join(ROOT, ZIP)) / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
