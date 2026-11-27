# Ζωγραφίζει το εικονίδιο του Physketch, platforms/icon.png, 1024 επί 1024 εικονοστοιχεία.
# Ένα φύλλο χαρτιού με μια ξύλινη ράμπα και μια κόκκινη λαστιχένια μπάλα που κυλά,
# όλα με γραμμές κηρομπογιάς. Από αυτό το αρχείο βγαίνουν τα εικονίδια των Windows,
# του Linux και του Android.
#
# Χρήση, από τον φάκελο της εφαρμογής:  python tools/make_icon.py

import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'platforms', 'icon.png')
S = 1024
SS = 2  # ζωγραφίζουμε σε διπλό μέγεθος και μικραίνουμε, για απαλές άκρες
rnd = random.Random(7)


def hexrgb(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def crayon_line(d, pts, color, width, passes=26):
    # Πολλές λεπτές γραμμές με μικρή απόκλιση δίνουν την υφή της κηρομπογιάς.
    for _ in range(passes):
        off = [(x + rnd.uniform(-width / 2.4, width / 2.4), y + rnd.uniform(-width / 2.4, width / 2.4)) for x, y in pts]
        d.line(off, fill=hexrgb(color, rnd.randint(70, 150)), width=max(2, int(width / 5)), joint='curve')


def crayon_fill_circle(d, cx, cy, r, color):
    for _ in range(900):
        a = rnd.uniform(0, math.pi * 2)
        rr = r * math.sqrt(rnd.uniform(0, 1))
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a)
        ang = -0.6 + rnd.uniform(-0.15, 0.15)
        L = rnd.uniform(r * 0.15, r * 0.4)
        d.line([(x - L * math.cos(ang), y - L * math.sin(ang)), (x + L * math.cos(ang), y + L * math.sin(ang))],
               fill=hexrgb(color, rnd.randint(40, 110)), width=SS * 5)


def main():
    W = S * SS
    img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    # Το χαρτί, ένα τετράγωνο με στρογγυλές γωνίες που γεμίζει όλο το εικονίδιο,
    # ώστε το Android να το κόβει σε κύκλο χωρίς να χάνει τίποτα.
    paper = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    pd = ImageDraw.Draw(paper)
    pd.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 0.22), fill=hexrgb('#fbf7ee'))
    # Ελαφρύ κόκκο στο χαρτί.
    grain = Image.effect_noise((W, W), 18).convert('L')
    tint = Image.new('RGBA', (W, W), hexrgb('#d9ccb0'))
    tint.putalpha(grain.point(lambda v: max(0, v - 120)))
    mask = paper.split()[3]
    paper = Image.alpha_composite(paper, Image.composite(tint, Image.new('RGBA', (W, W)), mask))
    img = Image.alpha_composite(img, paper)
    # Οι γραμμές ζωγραφίζονται πάνω σε αδιαφανές χαρτί, γιατί πάνω σε εικόνα με διαφάνεια
    # η Pillow αντικαθιστά τη διαφάνεια αντί να την προσθέτει, και η κηρομπογιά έβγαινε
    # μισοδιάφανη. Οι στρογγυλές γωνίες μπαίνουν ξανά στο τέλος.
    corners = img.split()[3]
    img = img.convert('RGB')

    d = ImageDraw.Draw(img, 'RGBA')
    u = W / 1024
    # Η ράμπα από ξύλο.
    ramp = [(170 * u, 520 * u), (560 * u, 760 * u), (860 * u, 760 * u)]
    crayon_line(d, ramp, '#9a6232', 64 * u)
    crayon_line(d, ramp, '#7d4d24', 30 * u, passes=10)
    # Το έδαφος, μια λεπτή γραμμή μολυβιού.
    crayon_line(d, [(150 * u, 860 * u), (880 * u, 860 * u)], '#6b6152', 18 * u, passes=12)
    # Η μπάλα από λάστιχο, πάνω στη ράμπα.
    cx, cy, r = 400 * u, 455 * u, 150 * u
    crayon_fill_circle(d, cx, cy, r * 0.92, '#d8453a')
    circle = [(cx + r * math.cos(a / 60 * math.pi * 2), cy + r * math.sin(a / 60 * math.pi * 2)) for a in range(62)]
    crayon_line(d, circle, '#b8322a', 34 * u, passes=18)
    # Γραμμές κίνησης πίσω από την μπάλα.
    for i, (dx, dy) in enumerate([(-250, -170), (-235, -95), (-205, -25)]):
        x0, y0 = cx + dx * u, cy + dy * u
        crayon_line(d, [(x0, y0), (x0 + 95 * u, y0 + 52 * u)], '#3a3227', 16 * u, passes=8)

    img = img.filter(ImageFilter.SMOOTH).convert('RGBA')
    img.putalpha(corners)
    img = img.resize((S, S), Image.LANCZOS)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img.save(OUT)
    print(OUT)


if __name__ == '__main__':
    main()
