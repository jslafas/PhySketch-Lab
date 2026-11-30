// Η ίδια σελίδα τρέχει και μέσα σε πρόγραμμα. Στα Windows και στο Linux το περίβλημα
// είναι το Tauri, στο Android το Capacitor. Εκεί ένας σύνδεσμος με download δεν
// αποθηκεύει τίποτα, άρα το αρχείο το γράφει το ίδιο το πρόγραμμα. Στον φυλλομετρητή
// καμία από τις συναρτήσεις αυτές δεν κάνει κάτι.

const tauri = () => window.__TAURI__ && window.__TAURI__.core;
const android = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

export const inApp = () => !!(tauri() || android());

// Η δημόσια σελίδα του Physketch. Μέσα στο πρόγραμμα η διεύθυνση της σελίδας υπάρχει
// μόνο στη συγκεκριμένη συσκευή, οπότε ο σύνδεσμος σκηνής δείχνει εδώ και ανοίγει σε
// κάθε φυλλομετρητή. Αν η εφαρμογή μετακομίσει, αλλάζει μόνο αυτή η γραμμή.
export const PUBLIC_URL = 'https://jslafas.sites.sch.gr/physketch/';

// Επιστρέφει true όταν το αρχείο γράφτηκε και false όταν το παράθυρο ή το μενού
// έκλεισε χωρίς επιλογή.
export async function saveText(name, text) {
  if (tauri()) return tauri().invoke('save_file', { name, text });
  if (android()) {
    // Στο Android το αρχείο γράφεται στον χώρο της εφαρμογής και ανοίγει το μενού
    // κοινοποίησης, από όπου αποθηκεύεται στα Αρχεία, στο Drive ή στέλνεται.
    const { Filesystem, Share } = window.Capacitor.Plugins;
    const res = await Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    try {
      await Share.share({ title: name, files: [res.uri], dialogTitle: name });
    } catch (err) {
      if (/cancel/i.test(String(err && (err.message || err)))) return false;
      throw err;
    }
    return true;
  }
  return false;
}

// Ένα αρχείο που δεν είναι κείμενο, όπως μια εικόνα. Στο Android γράφεται και ανοίγει
// το μενού κοινοποίησης. Επιστρέφει null όπου το πρόγραμμα δεν γράφει τέτοια αρχεία,
// και τότε η εφαρμογή την αντιγράφει για επικόλληση.
export async function saveBlob(name, blob) {
  if (!android()) return null;
  const data = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
  const { Filesystem, Share } = window.Capacitor.Plugins;
  const out = await Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
  try {
    await Share.share({ title: name, files: [out.uri], dialogTitle: name });
  } catch (err) {
    if (/cancel/i.test(String(err && (err.message || err)))) return false;
    throw err;
  }
  return true;
}

// Στα Windows και στο Linux ένα αρχείο .physk ανοίγει με διπλό κλικ. Το πρώτο αρχείο
// φτάνει όταν ξεκινά το πρόγραμμα, τα επόμενα στο παράθυρο που είναι ήδη ανοιχτό.
export async function startupScene() {
  if (!tauri()) return null;
  try { return await tauri().invoke('startup_file'); } catch (e) { return null; }
}

export function onSceneFile(cb) {
  const ev = window.__TAURI__ && window.__TAURI__.event;
  if (ev) ev.listen('open-scene', (e) => cb(e.payload));
}

// Οι εξωτερικοί σύνδεσμοι του πίνακα Σχετικά ανοίγουν στον φυλλομετρητή της συσκευής.
export function initHost() {
  if (!inApp()) return;
  document.body.classList.add('in-app');
  // Το Android δεν ξέρει την κατάληξη .physk και θα έκρυβε τα αρχεία στην επιλογή.
  const file = document.getElementById('sceneFile');
  if (android() && file) file.removeAttribute('accept');
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="http"]');
    if (!a) return;
    e.preventDefault();
    if (tauri()) tauri().invoke('plugin:opener|open_url', { url: a.href }).catch(() => {});
    else location.href = a.href;
  });
}
