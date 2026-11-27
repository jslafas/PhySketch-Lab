# Φτιάχνει τα εικονίδια και την οθόνη έναρξης της εφαρμογής Android από το ../icon.png.
# Αντικαθιστά τα εικονίδια και τις εικόνες του Capacitor μέσα στο android/app/src/main/res.
# Τρέχει μόνο όταν αλλάζει το εικονίδιο, και το build-apk.js δεν το χρειάζεται.
#
# Χρήση, από αυτόν τον φάκελο:  python make-art.py

import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, 'android', 'app', 'src', 'main', 'res')
PAPER = (0xfb, 0xf7, 0xee, 255)
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

icon = Image.open(os.path.join(HERE, '..', 'icon.png')).convert('RGBA')
# Το χαρτί γεμίζει και τις στρογγυλές γωνίες, ώστε να μη φαίνεται άκρη σε κανένα σχήμα
# που επιλέγει ο εκκινητής του κινητού.
flat = Image.alpha_composite(Image.new('RGBA', icon.size, PAPER), icon)


def round_mask(size):
    m = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(m).ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    return m.resize((size, size), Image.LANCZOS)


for name, k in DENSITIES.items():
    folder = os.path.join(RES, f'mipmap-{name}')
    os.makedirs(folder, exist_ok=True)
    legacy = round(48 * k)
    icon.resize((legacy, legacy), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher.png'))
    rnd = flat.resize((legacy, legacy), Image.LANCZOS)
    rnd.putalpha(round_mask(legacy))
    rnd.save(os.path.join(folder, 'ic_launcher_round.png'))
    # Το εικονίδιο με προσαρμοζόμενο σχήμα. Το σχέδιο πιάνει το 80% της επιφάνειας,
    # ώστε η ράμπα και η μπάλα να μένουν μέσα στην ασφαλή ζώνη της μάσκας.
    size = round(108 * k)
    fg = Image.new('RGBA', (size, size), PAPER)
    inner = round(size * 0.8)
    fg.alpha_composite(flat.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2, (size - inner) // 2))
    fg.save(os.path.join(folder, 'ic_launcher_foreground.png'))

# Η οθόνη έναρξης στα παλαιότερα Android, χαρτί με το εικονίδιο στη μέση.
for root, _, files in os.walk(RES):
    for f in files:
        if f != 'splash.png':
            continue
        path = os.path.join(root, f)
        w, h = Image.open(path).size
        img = Image.new('RGBA', (w, h), PAPER)
        s = round(min(w, h) * 0.32)
        img.alpha_composite(icon.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
        img.convert('RGB').save(path)

with open(os.path.join(RES, 'values', 'ic_launcher_background.xml'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FBF7EE</color>\n</resources>\n')
print('Ready')
