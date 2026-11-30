# Φτιάχνει τον φάκελο github/PhySketch-Lab, το αποθετήριο που ανεβαίνει στο GitHub.
#
# Αντιγράφει όσα αρχεία του έργου βλέπει το git, χωρίς όσα αγνοεί, και αφήνει έξω τα
# αρχεία που φτιάχνονται από τον κώδικα, όπως το Physketch.html, το dist και τα έτοιμα
# προγράμματα. Τα έτοιμα προγράμματα ανεβαίνουν χωριστά, ως Releases. Ο φάκελος .git του
# προορισμού μένει ανέγγιχτος, οπότε κάθε νέα εξαγωγή φαίνεται ως αλλαγές για νέο commit.
#
# Σταματά αν βρει κλειδί υπογραφής ή κωδικό, ώστε να μην ανέβουν ποτέ στο GitHub.
#
# Χρήση, από τον φάκελο της εφαρμογής:  python tools/export_github.py

import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'github', 'PhySketch-Lab')

# Αρχεία και φάκελοι του έργου που δεν μπαίνουν στο αποθετήριο.
SKIP = (
    'Physketch.html',    # φτιάχνεται από το tools/build.py
    'dist/',             # το zip για τον διακομιστή, επίσης από το tools/build.py
    'physketch-post.',   # εικόνες για ανάρτηση σε μέσα κοινωνικής δικτύωσης
    '.claude/',          # ρυθμίσεις του περιβάλλοντος ανάπτυξης
    'github/',           # ο ίδιος ο φάκελος εξαγωγής
    '.gitignore',        # το αποθετήριο παίρνει το δικό του, παρακάτω
)
# Ό,τι μοιάζει με κλειδί ή κωδικό σταματά την εξαγωγή.
SECRETS = ('keystore.properties', '.jks', '.keystore', '.p12', '.pem', '.env')

GITIGNORE = """# Built from the code with tools/build.py
/Physketch.html
/dist/

# Python and system files
__pycache__/
.DS_Store
Thumbs.db
"""


def project_files():
    out = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '.'],
                         cwd=ROOT, capture_output=True, check=True).stdout
    names = [n for n in out.decode('utf-8').split('\0') if n]
    # Το αποθετήριο είναι στα αγγλικά. Τα ελληνικά κείμενα παρουσίασης, με κατάληξη -el.md,
    # είναι για τον ιστότοπο στο sch.gr και μένουν έξω.
    return sorted(n for n in names if os.path.isfile(os.path.join(ROOT, n))
                  and not n.startswith(SKIP) and not n.endswith('-el.md'))


def main():
    # Τα μηνύματα είναι ελληνικά, και η κονσόλα των Windows δεν τα δείχνει χωρίς UTF-8.
    sys.stdout.reconfigure(encoding='utf-8')
    files = project_files()
    bad = [f for f in files if f.lower().endswith(SECRETS) or '/keystore/' in f]
    if bad:
        sys.exit('Η εξαγωγή σταμάτησε, γιατί βρέθηκαν αρχεία με κλειδιά ή κωδικούς:\n  ' + '\n  '.join(bad))
    if not os.path.isfile(os.path.join(ROOT, 'LICENSE')):
        print('Προσοχή: λείπει το αρχείο LICENSE.')

    os.makedirs(OUT, exist_ok=True)
    for name in os.listdir(OUT):
        if name == '.git':
            continue
        path = os.path.join(OUT, name)
        shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)

    for f in files:
        dst = os.path.join(OUT, f)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(os.path.join(ROOT, f), dst)
    # Ο τοπικός διακομιστής ανάπτυξης, που αλλιώς μένει στις ρυθμίσεις του περιβάλλοντος.
    shutil.copy2(os.path.join(ROOT, '.claude', 'serve.py'), os.path.join(OUT, 'tools', 'serve.py'))
    with open(os.path.join(OUT, '.gitignore'), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(GITIGNORE)

    size = sum(os.path.getsize(os.path.join(dp, n)) for dp, _, ns in os.walk(OUT) if '.git' not in dp.split(os.sep) for n in ns)
    print(f'{OUT}: {len(files) + 2} αρχεία, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
