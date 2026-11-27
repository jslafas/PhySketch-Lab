# Τοπικός διακομιστής για την ανάπτυξη. Λέει στον φυλλομετρητή να μην κρατά αντίγραφα
# των αρχείων, ώστε μια απλή ανανέωση να φέρνει πάντα την τελευταία έκδοση των modules.
import http.server
import os
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    http.server.ThreadingHTTPServer(('127.0.0.1', port), NoCacheHandler).serve_forever()
