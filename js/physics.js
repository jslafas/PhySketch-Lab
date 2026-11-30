// Η μηχανή φυσικής Rapier, με όλες τις μονάδες στο σύστημα SI.
// Ο άξονας y δείχνει προς τα κάτω, άρα η βαρύτητα είναι θετική.
// Τοπικό αντίγραφο της μηχανής, ώστε η εφαρμογή να δουλεύει και χωρίς σύνδεση.
import RAPIER from '../vendor/rapier2d-compat-0.14.0.es.js';
import { MATERIAL_BY_ID, EDGE, GROUNDS, GRAVITY, AIR_DENSITY, DRAG_COEFFICIENT, deforms } from './materials.js';
import { clipConvex, areaCentroid, convexHull, decompose, signedArea } from './geometry.js';
import { gravityFrame, poolLevel, poolQuads, poolContains, makeWave, waveAround, stepWave, WAVE_FEEL } from './pour.js';

export const STEP = 1 / 60;

// Τριβή ανάμεσα σε δύο υλικά. Η μηχανή συνδυάζει τους συντελεστές των δύο επιφανειών.
// Μέχρι την 0.3 κρατούσε τον μικρότερο, οπότε το λάστιχο πάνω σε ξύλο γλιστρούσε όσο
// το ξύλο πάνω σε ξύλο. Τώρα κάθε επιφάνεια παίρνει τη ρίζα του συντελεστή της και η
// μηχανή τις πολλαπλασιάζει, οπότε το ζευγάρι έχει τον γεωμετρικό μέσο √(μ1·μ2), τον
// κανόνα που χρησιμοποιεί και το Box2D. Λάστιχο σε ξύλο 0,6, λάστιχο σε πάγο 0,16,
// πάγος σε πάγο 0,03, κοντά στις τιμές των πινάκων για αυτά τα ζευγάρια. Ένας πίνακας
// για κάθε ζευγάρι θα ήταν ακριβέστερος, αλλά η μηχανή στον φυλλομετρητή δεν αφήνει να
// αλλάξει η τριβή κάθε επαφής χωριστά.
const surface = (mu) => Math.sqrt(Math.max(mu, 0));
const FRICTION_RULE = RAPIER.CoefficientCombineRule.Multiply;

// Αντίσταση του αέρα ανάλογα με το σχήμα. Ένας κύκλος του φύλλου είναι ένας κύλινδρος
// με το πάχος του σώματος, με συντελεστή 1,2. Μια επίπεδη πλάκα κάθετα στον αέρα έχει 2.
// Τα άλλα σχήματα είναι ανάμεσα, ανάλογα με το πόσο λείπουν από τον κύκλο τους. Το
// πλάτος που βλέπει ο αέρας είναι το πλάτος του σώματος κάθετα στην κίνησή του, οπότε
// ένα φύλλο χαρτί που πέφτει οριζόντιο φρενάρει πολύ και ένα που πέφτει όρθιο λίγο.
const CD_ROUND = 1.2;
const CD_FLAT = 2.0;
function dragShapeOf(s) {
  if (s.kind === 'circle') return { src: s.r, w: 2 * s.r, cd: CD_ROUND, pts: null, pad: 0 };
  const pts = s.points && s.points.length ? convexHull(s.points) : null;
  if (!pts || pts.length < 2) return { src: s.points, w: 2 * (s.radius || 0.01), cd: CD_ROUND, pts: null, pad: 0 };
  const R = Math.max(s.radius || 0, 1e-6);
  const fill = pts.length >= 3 ? Math.min(1, Math.abs(signedArea(pts)) / (Math.PI * R * R)) : 0;
  return { src: s.points, pts, pad: s.kind === 'line' ? 2 * (s.lineR || 0) : 0, cd: CD_ROUND + (CD_FLAT - CD_ROUND) * (1 - fill) };
}

// Πόσο σφιχτά κρατά ο κινητήρας μιας πινέζας την ταχύτητά του.
export let MOTOR_STRENGTH = 30;
export function setMotorStrength(v) { MOTOR_STRENGTH = v; }

export async function initPhysics() {
  await RAPIER.init();
}

// Τα υγρά δεν είναι σώματα της μηχανής. Έχουν μόνο μια σταθερή θέση,
// με τις ίδιες μεθόδους που χρησιμοποιεί η υπόλοιπη εφαρμογή.
class StillBody {
  constructor(pose) { this.p = { x: pose.x, y: pose.y }; this.a = pose.a || 0; this.still = true; }
  translation() { return { x: this.p.x, y: this.p.y }; }
  rotation() { return this.a; }
  setTranslation(v) { this.p = { x: v.x, y: v.y }; }
  setRotation(a) { this.a = a; }
  linvel() { return { x: 0, y: 0 }; }
  angvel() { return 0; }
  setLinvel() {}
  setAngvel() {}
  resetForces() {}
  resetTorques() {}
  mass() { return 0; }
}

// Το μήκος μιας γραμμής σε μέτρα.
function lineLength(spec) {
  let L = 0;
  for (let i = 1; i < spec.points.length; i++) {
    L += Math.hypot(spec.points[i][0] - spec.points[i - 1][0], spec.points[i][1] - spec.points[i - 1][1]);
  }
  return L;
}

// Πόσο από το σχήμα της κηρομπογιάς είναι πραγματικό υλικό. Για μια λεπτή γραμμή είναι
// το πραγματικό της πάχος προς το πάχος της κηρομπογιάς, αλλιώς 1.
export function fillFraction(spec) {
  if (spec.kind !== 'line' || !(spec.sheet > 0)) return 1;
  return Math.min(spec.sheet / (2 * spec.lineR), 1);
}

// Η μάζα που πρέπει να έχει ένα σώμα, όταν δεν είναι αυτή που δίνει το σχήμα του.
function targetMass(spec, mat) {
  if (spec.massLock > 0) return spec.massLock;
  if (fillFraction(spec) < 1) return mat.density * spec.thickness * lineLength(spec) * spec.sheet;
  return 0;
}

// Τα κομμάτια ενός σώματος ως πολύγωνα σε συντεταγμένες του κόσμου.
export function worldPieces(spec, pos, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const tf = ([x, y]) => [pos.x + x * c - y * s, pos.y + x * s + y * c];
  if (spec.kind === 'circle') {
    const ring = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ring.push(tf([Math.cos(a) * spec.r, Math.sin(a) * spec.r]));
    }
    return [ring];
  }
  if (spec.kind === 'poly' || spec.kind === 'liquid') return spec.parts.map((p) => p.map(tf));
  if (spec.kind === 'line') {
    const out = [];
    for (let i = 1; i < spec.points.length; i++) {
      const [x0, y0] = spec.points[i - 1], [x1, y1] = spec.points[i];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-6) continue;
      const nx = (-(y1 - y0) / len) * spec.lineR, ny = ((x1 - x0) / len) * spec.lineR;
      out.push([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]].map(tf));
    }
    return out;
  }
  return [];
}

// Κοιλότητες. Ένα σώμα με κοιλότητα, όπως μια βάρκα, ένα ποτήρι ή ένα σχήμα U,
// κλείνει μέσα του αέρα που εκτοπίζει νερό όπως και το υλικό του. Κάθε κοιλότητα
// είναι ο χώρος ανάμεσα στο περίγραμμα και στο κυρτό του περίβλημα. Η πλευρά του
// περιβλήματος που την κλείνει είναι το άνοιγμά της. Οι πολύ μικρές κοιλότητες,
// από ένα χέρι που τρέμει, αγνοούνται. Υπολογίζονται μία φορά για κάθε σχήμα.
const pocketCache = new WeakMap();

export function pocketsOf(spec) {
  if (pocketCache.has(spec)) return pocketCache.get(spec);
  let out = [];
  try { out = findPockets(spec); } catch (e) { out = []; }
  pocketCache.set(spec, out);
  return out;
}

function findPockets(spec) {
  if (spec.kind !== 'poly' && spec.kind !== 'line') return [];
  const pts = spec.points;
  const n = pts.length;
  if (n < 3) return [];
  const hull = convexHull(pts);
  if (hull.length < 3) return [];
  const hullArea = Math.abs(signedArea(hull));
  if (hullArea < 1e-12) return [];
  const idx = hull.map((p) => pts.indexOf(p));
  const isHull = new Set(idx);
  const closed = spec.kind === 'poly';
  const out = [];
  for (let h = 0; h < idx.length; h++) {
    const ia = idx[h], ib = idx[(h + 1) % idx.length];
    let path = null;
    if (closed) {
      // Το κομμάτι του περιγράμματος ανάμεσα στις δύο κορυφές χωρίς άλλη κορυφή.
      for (const dir of [1, -1]) {
        const p = [ia];
        let k = ia, ok = true;
        for (let guard = 0; guard <= n; guard++) {
          k = (k + dir + n) % n;
          p.push(k);
          if (k === ib) break;
          if (isHull.has(k)) { ok = false; break; }
        }
        if (ok && p[p.length - 1] === ib) { path = p; break; }
      }
    } else {
      const lo = Math.min(ia, ib), hi = Math.max(ia, ib);
      path = [];
      for (let k = lo; k <= hi; k++) path.push(k);
    }
    if (!path || path.length < 3) continue;
    const poly = path.map((k) => pts[k]);
    const area = Math.abs(signedArea(poly));
    if (area < 0.05 * hullArea) continue;
    const d = decompose(poly, 1e-5);
    if (!d.parts.length) continue;
    out.push({ parts: d.parts, a: pts[path[0]], b: pts[path[path.length - 1]], area });
  }
  return out;
}

function boxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

// Ένα αποτέλεσμα του clipInto για κομμάτια που μετακινήθηκαν κατά dx, dy, με το κέντρο
// στη θέση που είχε πριν από τη μετακίνηση.
function moved(s, dx, dy) {
  s.mx -= dx * s.area;
  s.my -= dy * s.area;
  return s;
}

const overlaps = (a, b) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

// Πόσο από τα κομμάτια βρίσκεται μέσα σε ένα υγρό, και πού είναι το κέντρο του.
function clipInto(pieces, z) {
  let area = 0, mx = 0, my = 0;
  for (const piece of pieces) {
    const pb = boxOf(piece);
    for (let q = 0; q < z.parts.length; q++) {
      if (!overlaps(pb, z.boxes[q])) continue;
      const cut = clipConvex(piece, z.parts[q]);
      if (cut.length < 3) continue;
      const ac = areaCentroid(cut);
      area += ac.area; mx += ac.cx * ac.area; my += ac.cy * ac.area;
    }
  }
  return { area, mx, my };
}

// Το μέρος ενός κυρτού πολυγώνου που είναι πιο βαθιά από το βάθος wc.
function halfClip(poly, f, wc) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const dp = p[0] * f.gx + p[1] * f.gy - wc, dq = q[0] * f.gx + q[1] * f.gy - wc;
    if (dp >= 0) out.push(p);
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

function areaBelow(parts, f, wc) {
  let a = 0;
  for (const part of parts) a += areaCentroid(halfClip(part, f, wc)).area;
  return a;
}

export class Physics {
  constructor() {
    this.world = new RAPIER.World({ x: 0, y: GRAVITY });
    this.world.timestep = STEP;
    try {
      // Περισσότεροι γύροι του λύτη δίνουν πιο σταθερές στοίβες. Οι πιο σφιχτές
      // επαφές κρατούν ένα ελαφρύ σώμα κάτω από ένα πολύ βαρύτερο χωρίς να βουλιάζει.
      // Με αναλογία μάζας 186 προς 1 βουλιάζει περίπου 1 εκατοστό αντί για 5.
      const ip = this.world.integrationParameters;
      ip.numSolverIterations = 8;
      ip.contact_natural_frequency = 60;
    } catch (e) { /* παλιότερη έκδοση, μένει η προεπιλογή */ }
    this.edges = null;
    this.grab = null;
    // Ο συντελεστής αντίστασης κύλισης κάθε collider, με κλειδί το handle του.
    this.rolling = new Map();
    this.ground = GROUNDS[0];
    this.floor = null;
    // Ρυθμίσεις του κόσμου, με αρχικές τιμές του πραγματικού κόσμου.
    this.gravity = { x: 0, y: GRAVITY };
    this.air = AIR_DENSITY;
    this.wind = { x: 0, y: 0 };
    // Ο ιδανικός κόσμος, χωρίς απώλειες ενέργειας. Δεν υπάρχουν αέρας, τριβή, αντίσταση
    // στην κύλιση και στους άξονες, απόσβεση στα ελατήρια και παραμόρφωση, και οι
    // αναπηδήσεις δεν χάνουν ύψος. Μόνο τα υγρά φρενάρουν όπως πάντα. Ο κόσμος Β έχει
    // τον δικό του.
    this.lossless = false;
    this.surfMode = new WeakMap();
    // Τα σώματα που ήταν μέσα σε υγρό στο τελευταίο βήμα.
    this.wet = new Set();
    this.eRef = new WeakMap();
    // Ο Δίδυμος κόσμος. Τα σώματα του κόσμου Β έχουν δική τους βαρύτητα, αέρα, άνεμο
    // και δάπεδο. Η εφαρμογή λέει ποια σώματα ανήκουν στον Β, με το inB.
    this.twin = null;
    this.inB = new WeakSet();
    this.walls = null;
    this.floorB = null;
    this.dt = STEP;
    // Ένα ακίνητο σώμα στην αρχή των αξόνων, για πινέζες και σχοινιά δεμένα στο φύλλο.
    this.anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    // Τα ελατήρια υπολογίζονται εδώ, με τον νόμο του Hooke, γιατί το ελατήριο της
    // μηχανής σε αυτή την έκδοση αγνοεί το φυσικό μήκος και τραβά τις άκρες ως το μηδέν.
    this.springs = new Set();
    // Το υγρό μέσα στις κοιλότητες κάθε σώματος, και πού φαίνεται.
    this.pocketState = new WeakMap();
    this.innerWater = [];
    // Τα ζευγάρια γραναζιών που κουμπώνουν, και η γωνία κάθε γραναζιού.
    this.gearLinks = new Map();
    this.gearAngle = new WeakMap();
    // Οι δυνάμεις κάθε σώματος που τις δείχνει, για τα βέλη στην οθόνη. Η εφαρμογή
    // δίνει με το anchorsOf πού είναι δεμένο ένα σώμα με σχοινιά και πινέζες.
    this.forceRec = new WeakMap();
    this.watch = null;
    this.anchorsOf = null;
    // Για τις ράβδους ενέργειας, η ενέργεια που έδωσαν ή πήραν από έξω το νερό, το Χέρι
    // και ο άνεμος. Για τα θερμόμετρα, η θερμότητα από την τριβή σε κάθε σώμα, σε J.
    this.energyOn = false;
    this.workIn = 0;
    // Το ίδιο έργο χωριστά για το Χέρι, το νερό και τον άνεμο, για τη γραμμή κάτω από τις
    // ράβδους που εξηγεί γιατί άλλαξε το σύνολο.
    this.workBy = { hand: 0, water: 0, wind: 0 };
    this.heatOf = new WeakMap();
    // Η θερμότητα που μετριέται άμεσα, από πού ήρθε: ο αέρας, το νερό, η κύλιση, η
    // απόσβεση των ελατηρίων και η τριβή. Ό,τι λείπει ακόμη είναι από τα χτυπήματα.
    this.heatSrc = { air: 0, water: 0, rolling: 0, spring: 0, friction: 0, axle: 0 };
    this.pendingWork = [];
    // Οι πινέζες, για την τριβή στους άξονές τους, και τα σχοινιά που περνούν από
    // τροχαλίες, με τους τροχούς που γυρίζουν μαζί τους σε κάθε βήμα.
    this.pins = new Map();
    this.pulleyRopes = new Set();
    this.ropeWheels = new Set();
    this.links = new Map();
    // Τα χτυπήματα σε σώματα που παραμορφώνονται, για την εφαρμογή, και η ενέργεια που
    // ξοδεύτηκε σε παραμορφώσεις από την Έναρξη.
    this.impacts = [];
    this.deformEnergy = 0;
    this.dragShape = new WeakMap();
  }

  // Συντελεστής επί επιφάνεια που βλέπει ο αέρας, για ένα σώμα που κινείται ως προς τον
  // αέρα με ταχύτητα (vx, vy).
  dragCdA(o, b, vx, vy) {
    const s = o.spec;
    let d = this.dragShape.get(s);
    if (!d || d.src !== (s.kind === 'circle' ? s.r : s.points)) {
      d = dragShapeOf(s);
      this.dragShape.set(s, d);
    }
    if (!d.pts) return d.cd * d.w * s.thickness;
    const sp = Math.hypot(vx, vy);
    if (!(sp > 0)) return 0;
    const a = b.rotation(), ca = Math.cos(a), sa = Math.sin(a);
    // Η κίνηση στο σύστημα του σώματος, και η κάθετός της.
    const lx = (ca * vx + sa * vy) / sp, ly = (-sa * vx + ca * vy) / sp;
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of d.pts) {
      const p = -x * ly + y * lx;
      if (p < lo) lo = p;
      if (p > hi) hi = p;
    }
    return d.cd * (hi - lo + d.pad) * s.thickness;
  }

  // Η βαρύτητα του κόσμου όπου ανήκει ένα σώμα.
  gOf(b) {
    return this.twin && b && this.inB.has(b) ? this.twin.gravity : this.gravity;
  }

  // Τρέχει κάτι με τη βαρύτητα, τον αέρα και τον άνεμο του κόσμου Β. Οι δύο κόσμοι
  // απέχουν αρκετά για να μην αγγίζονται, οπότε ό,τι γίνεται στον καθένα, ο αέρας,
  // το νερό και η άνωση, υπολογίζεται χωριστά με τους δικούς του νόμους.
  inWorldB(fn) {
    const keep = [this.gravity, this.air, this.wind, this.lossless];
    this.gravity = this.twin.gravity;
    this.air = this.twin.air;
    this.wind = this.twin.wind;
    this.lossless = this.twin.lossless;
    try { return fn(); } finally { [this.gravity, this.air, this.wind, this.lossless] = keep; }
  }

  // Η μηχανική ενέργεια ενός σώματος, κινητική και δυναμική, στη βαρύτητα του κόσμου του.
  mechOf(b) {
    const v = b.linvel(), w = b.angvel(), m = b.mass(), c = b.worldCom(), g = this.gOf(b);
    return 0.5 * m * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w - m * (g.x * c.x + g.y * c.y);
  }

  // Στον κόσμο χωρίς απώλειες η μηχανή δεν κρατά μόνη της σταθερή την ενέργεια. Με πλήρη
  // αναπήδηση υπολογίζει το χτύπημα με την ταχύτητα λίγο πριν από την επαφή, οπότε μια
  // μπάλα ανέβαινε από 2,06 σε 2,43 m σε επτά αναπηδήσεις, ενώ κάποιες φορές ένα χτύπημα
  // έχανε ως και το ένα τέταρτο της ενέργειας. Και στην πτήση ο υπολογισμός χάνει λίγη
  // ενέργεια σε κάθε βήμα, περίπου 0,6% σε κάθε αναπήδηση.
  //
  // Γι' αυτό κάθε σώμα του κόσμου χωρίς απώλειες έχει μια ενέργεια αναφοράς, το eRef, την
  // ενέργεια που είχε όταν άρχισε να κινείται ελεύθερα. Μετά από κάθε βήμα, κάθε ομάδα
  // σωμάτων που αγγίζονται ή είναι δεμένα μεταξύ τους έχει ακριβώς το άθροισμα των αναφορών
  // της, μαζί με την ενέργεια των ελατηρίων της, και οι ταχύτητες αλλάζουν όσο χρειάζεται.
  // Έτσι κρατούν την ενέργειά τους και το εκκρεμές και το ελατήριο, που ο υπολογισμός του
  // φρενάρει λίγο. Τα σώματα με κινητήρα ή γρανάζια, μέσα σε υγρό, στο Χέρι ή που αγγίζουν
  // σώματα του άλλου κόσμου δεν διορθώνονται, γιατί εκεί η ενέργεια αλλάζει στ' αλήθεια,
  // και ξεκινούν νέα αναφορά όταν ελευθερωθούν.
  energyBefore(bodies) {
    const busy = new Set();
    const dyn = (o) => (o && o.body && !o.body.still && o.body.isDynamic() ? o.body : null);
    for (const o of bodies) if (o.spec.gear) busy.add(o.body.handle);
    for (const j of this.links.values()) if (j.motor) for (const o of [j.a, j.b]) { const b = dyn(o); if (b) busy.add(b.handle); }
    if (this.grab && this.grab.body) busy.add(this.grab.body.handle);
    for (const b of this.wet) busy.add(b.handle);
    // Οι συνδέσεις ενώνουν τα σώματα σε ομάδες, όπως οι επαφές, γιατί περνούν ενέργεια από
    // το ένα στο άλλο. Τα ελατήρια έχουν και τη δική τους ενέργεια, την ελαστική.
    const ties = new Map();
    const tie = (o1, o2) => {
      const b1 = dyn(o1), b2 = dyn(o2);
      if (!b1 || !b2) return;
      if (!ties.has(b1.handle)) ties.set(b1.handle, []);
      if (!ties.has(b2.handle)) ties.set(b2.handle, []);
      ties.get(b1.handle).push(b2);
      ties.get(b2.handle).push(b1);
    };
    for (const j of this.links.values()) tie(j.a, j.b);
    for (const h of this.pulleyRopes) {
      const all = [h.rope.a, h.rope.b, ...(h.rope.via || [])];
      for (let i = 1; i < all.length; i++) tie(all[0], all[i]);
    }
    const springs = [];
    for (const sp of this.springs) {
      const j = sp.spring;
      tie(j.a, j.b);
      const ends = [dyn(j.a), dyn(j.b)].filter(Boolean);
      if (ends.length) springs.push({ j, ends, E0: this.springE(j) });
    }
    const out = new Map();
    for (const o of bodies) {
      const b = o.body;
      if (b.isSleeping() || !this.freeOf(b)) { this.eRef.delete(b); continue; }
      const v = b.linvel(), w = b.angvel();
      const K0 = 0.5 * b.mass() * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w;
      out.set(b.handle, { b, E: busy.has(b.handle) ? null : this.mechOf(b), K0, pre: this.touchesOf(b), ties: ties.get(b.handle) || [] });
    }
    return { bodies: out, springs };
  }

  // Το φορτίο σε μια ζυγαριά, η δύναμη που της ασκούν όσα ακουμπούν πάνω της στη διεύθυνση
  // της βαρύτητας, σε N, από τις ωθήσεις των επαφών στο τελευταίο βήμα. Η μηχανή δίνει τις
  // ωθήσεις (n+1)/n φορές μεγαλύτερες, όπου n οι γύροι του λύτη, όπως και στις δυνάμεις.
  // Τα σώματα που ακουμπούν μένουν ξύπνια, ώστε οι επαφές να υπολογίζονται σε κάθε βήμα.
  loadOn(body) {
    const g = this.gOf(body), gm = Math.hypot(g.x, g.y);
    if (!(gm > 0)) return 0;
    const ux = g.x / gm, uy = g.y / gm;
    let J = 0;
    const wake = [];
    for (let i = 0; i < body.numColliders(); i++) {
      const col = body.collider(i);
      this.world.contactPairsWith(col, (other) => {
        const ob = other.parent();
        if (!ob || !ob.isDynamic()) return;
        if (ob.isSleeping()) wake.push(ob);
        this.world.contactPair(col, other, (m) => {
          const n = m.normal();
          const proj = Math.abs(n.x * ux + n.y * uy);
          for (let k = 0; k < m.numContacts(); k++) J += m.contactImpulse(k) * proj;
        });
      });
    }
    for (const b of wake) b.wakeUp();
    const n = Math.max(this.world.integrationParameters.numSolverIterations || 1, 1);
    return (J * n) / (n + 1) / this.dt;
  }

  // Η ελαστική ενέργεια ενός ελατηρίου, ½·k·x².
  springE(j) {
    const pt = (o, l) => {
      if (!o) return { x: l[0], y: l[1] };
      const p = o.body.translation(), a = o.body.rotation(), c = Math.cos(a), s = Math.sin(a);
      return { x: p.x + l[0] * c - l[1] * s, y: p.y + l[0] * s + l[1] * c };
    };
    const A = pt(j.a, j.la), B = pt(j.b, j.lb);
    const x = Math.hypot(B.x - A.x, B.y - A.y) - j.length;
    return 0.5 * j.k * x * x;
  }

  // Με τι ακουμπά ένα σώμα: αν αγγίζει κάτι ακίνητο, και ποια κινητά σώματα αγγίζει.
  touchesOf(b) {
    const out = { any: false, dyn: [] };
    for (let i = 0; i < b.numColliders(); i++) {
      const col = b.collider(i);
      this.world.contactPairsWith(col, (other) => {
        let n = 0;
        this.world.contactPair(col, other, (m) => { n += m.numContacts(); });
        if (!n) return;
        out.any = true;
        const ob = other.parent();
        if (ob && ob.isDynamic()) out.dyn.push(ob);
      });
    }
    return out;
  }

  keepEnergy({ bodies: before, springs }) {
    const seen = new Set(), none = { any: false, dyn: [] };
    const kin = (b) => { const v = b.linvel(), w = b.angvel(); return 0.5 * b.mass() * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w; };
    // Η ελαστική ενέργεια κάθε ελατηρίου μοιράζεται στα κινητά άκρα του.
    const springShare = (b, key) => {
      let e = 0;
      for (const sp of springs) if (sp.ends.includes(b)) e += sp[key] / sp.ends.length;
      return e;
    };
    for (const sp of springs) sp.E1 = this.springE(sp.j);
    for (const [h0, r0] of before) {
      if (seen.has(h0)) continue;
      seen.add(h0);
      const group = [], stack = [r0.b];
      let ok = true, touching = false;
      while (stack.length) {
        const b = stack.pop();
        const r = before.get(b.handle);
        if (!r || r.E === null) ok = false;
        group.push(b);
        // Η αναπήδηση γίνεται συχνά στο βήμα μετά την πρώτη επαφή, όταν το σώμα έχει ήδη
        // φύγει από το δάπεδο, οπότε μετρούν οι επαφές και πριν και μετά το βήμα.
        const now = this.touchesOf(b), pre = r ? r.pre : none;
        if (now.any || pre.any) touching = true;
        for (const ob of [...now.dyn, ...pre.dyn, ...(r ? r.ties : [])]) {
          if (!before.has(ob.handle)) { ok = false; continue; }
          if (!seen.has(ob.handle)) { seen.add(ob.handle); stack.push(ob); }
        }
      }
      if (!ok) { for (const b of group) this.eRef.delete(b); continue; }
      const own = springs.filter((sp) => sp.ends.some((e) => group.includes(e)));
      let ref = 0, E1 = 0, K1 = 0, K0 = 0, M = 0;
      for (const b of group) {
        K0 += before.get(b.handle).K0;
        if (!this.eRef.has(b)) this.eRef.set(b, before.get(b.handle).E + springShare(b, 'E0'));
        ref += this.eRef.get(b);
        E1 += this.mechOf(b);
        K1 += kin(b);
        M += b.mass();
      }
      for (const sp of own) E1 += sp.E1;
      const target = K1 + ref - E1;
      // Ένα σώμα σχεδόν ακίνητο δεν παίρνει κίνηση από το πουθενά. Η διόρθωση γίνεται σε κάθε
      // βήμα, γιατί με περιθώριο 0,2% της κινητικής το σύνολο στις ράβδους πήγαινε από 697 σε
      // 698 J και πίσω.
      // Μια ομάδα που χρειάζεται πάνω από τετραπλάσια κινητική από όση έχει, και δεν είχε
      // ούτε πριν από το βήμα, δεν κινείται στ' αλήθεια, όπως μια στοίβα που ηρεμεί και
      // βουλιάζει λίγο στο δάπεδο. Εκεί η διόρθωση θα φούσκωνε σε κάθε βήμα τις ελάχιστες
      // ταχύτητές της και τα κουτιά θα πετάγονταν, οπότε η ομάδα κρατά όση ενέργεια έχει.
      // Ένα σώμα που κινούνταν γρήγορα και σταμάτησε απότομα σε ένα χτύπημα, όπως ένα
      // κιβώτιο στις τροχαλίες, διορθώνεται, το πολύ ×3 στην ταχύτητα σε κάθε βήμα, και ό,τι
      // λείπει ακόμη μένει στην αναφορά για το επόμενο βήμα.
      const still = K1 < 0.5 * M * 0.005 ** 2 || target <= 0 || (target > 4 * K1 && K0 < 0.25 * target);
      let Enow = E1;
      if (!still && Math.abs(target - K1) > 1e-6 * K1) {
        // Όταν μια γερτή σανίδα χτυπά με τη γωνία της, η μηχανή κρατά για ένα βήμα μόνο το ένα
        // τρίτο της κινητικής, και η ταχύτητα θέλει ×1,6. Με όριο ×1,5 η ενέργεια γύριζε στο
        // επόμενο βήμα, αλλά η Θερμότητα, που μόνο ανεβαίνει, κρατούσε 276 J που δεν χάθηκαν.
        const f = Math.min(Math.sqrt(target / K1), 3);
        for (const b of group) {
          const v = b.linvel();
          b.setLinvel({ x: v.x * f, y: v.y * f }, false);
          b.setAngvel(b.angvel() * f, false);
        }
        Enow += K1 * (f * f - 1);
      }
      // Η νέα αναφορά κάθε σώματος. Μένει ίδιο το σύνολο της ομάδας, και ό,τι δεν
      // διορθώθηκε μοιράζεται ίσα. Ένα σχεδόν ακίνητο σώμα κρατά όση ενέργεια έχει.
      // Μια ομάδα που χρειάζεται πολύ περισσότερη κινητική από όση έχει, όπως ένα εκκρεμές
      // τη στιγμή που σταματά στο άκρο της αιώρησης, κρατά την αναφορά της, και η διαφορά
      // διορθώνεται μόλις αρχίσει πάλι να κινείται. Αν η αναφορά άλλαζε εκεί, το εκκρεμές
      // έχανε σε κάθε άκρο λίγη ενέργεια, 0,4 J σε 10 δευτερόλεπτα, και το σύνολο στις ράβδους
      // πήγαινε από 2.454 σε 2.453 J. Αυτό γίνεται μόνο σε ομάδες που δεν ακουμπούν τίποτα,
      // όπως ένα εκκρεμές. Μια στοίβα που κάθεται στο δάπεδο κρατά όση ενέργεια έχει, γιατί
      // αλλιώς, όταν τη χτυπούσε ένα άλλο σώμα, έπαιρνε 1,8 J από το πουθενά.
      if (still && target > 0 && !touching) continue;
      const rest = still ? 0 : (ref - Enow) / group.length;
      for (const b of group) this.eRef.set(b, this.mechOf(b) + springShare(b, 'E1') + rest);
    }
  }



  // Αν ένα σώμα ανήκει σε κόσμο χωρίς απώλειες.
  freeOf(b) {
    return this.twin && b && this.inB.has(b) ? this.twin.lossless : this.lossless;
  }

  setLossless(on) {
    this.lossless = !!on;
    this.eRef = new WeakMap();
    this.wakeAll();
  }

  // Η τριβή και η αναπήδηση κάθε σώματος, για τον κόσμο όπου βρίσκεται. Χωρίς απώλειες
  // η τριβή είναι μηδέν και η αναπήδηση πλήρης. Ο κανόνας του γινομένου για την τριβή και
  // του μεγαλύτερου για την αναπήδηση κάνουν το ίδιο κάθε ζευγάρι όπου μπαίνει το σώμα,
  // και με το δάπεδο και με τα ακίνητα σώματα. Αλλάζει μόνο όταν αλλάξει ο κόσμος.
  applySurfaces(bodies) {
    for (const o of bodies) {
      const b = o.body, free = this.freeOf(b);
      if (this.surfMode.get(b) === free) continue;
      this.surfMode.set(b, free);
      const mat = o.spec.mat || MATERIAL_BY_ID[o.spec.material];
      if (!mat) continue;
      for (let i = 0; i < b.numColliders(); i++) {
        const col = b.collider(i);
        col.setFriction(free ? 0 : surface(mat.friction));
        col.setRestitution(free ? 1 : mat.restitution);
      }
      b.wakeUp();
    }
  }

  splitB(list) {
    const a = [], b = [];
    for (const o of list) (this.inB.has(o.body) ? b : a).push(o);
    return [a, b];
  }

  // Ο κόσμος Β: πού αρχίζει, η βαρύτητά του σε m/s² και μοίρες, η πυκνότητα του αέρα,
  // ο άνεμος και το δάπεδο. Με null ο Δίδυμος κόσμος κλείνει.
  setTwin(tw) {
    const had = this.twin;
    if (!tw) {
      this.twin = null;
      if (had) this.setBounds(this.walls);
      return;
    }
    const a = ((tw.angle || 0) * Math.PI) / 180;
    this.twin = {
      x: tw.x, gravity: { x: tw.g * Math.sin(a), y: tw.g * Math.cos(a) },
      air: tw.air, wind: { x: tw.wind, y: 0 }, ground: tw.ground, lossless: !!tw.lossless,
    };
    if (!had || had.x !== tw.x) this.setBounds(this.walls);
    else this.setGroundB(tw.ground);
    this.eRef = new WeakMap();
    this.wakeAll();
  }

  liquidsByWorld(bodies, liquids, apply) {
    const [bA, bB] = this.splitB(bodies), [lA, lB] = this.splitB(liquids);
    this.applyLiquids(bA, lA, apply);
    const inner = this.innerWater, pockets = this.pocketAreas;
    this.inWorldB(() => this.applyLiquids(bB, lB, apply));
    this.innerWater = inner.concat(this.innerWater);
    this.pocketAreas = pockets.concat(this.pocketAreas);
  }

  // Η ταχύτητα ενός σημείου του σώματος, με την περιστροφή του.
  pointVel(b, px, py) {
    const v = b.linvel(), w = b.angvel(), c = b.worldCom();
    return { x: v.x - w * (py - c.y), y: v.y + w * (px - c.x) };
  }

  // Το έργο μιας δύναμης από έξω σε αυτό το βήμα είναι F·v·dt στο σημείο όπου ασκείται,
  // με τη μέση ταχύτητα του βήματος. Με την ταχύτητα της αρχής μόνο, μια δυνατή δύναμη
  // όπως του Χεριού θα έδινε λιγότερη ενέργεια από όση δίνει στ' αλήθεια, κατά ½·F²·dt²/m
  // σε κάθε βήμα. Γι' αυτό το έργο κλείνει μετά το βήμα, όταν είναι γνωστή και η τελική.
  queueWork(b, fx, fy, px, py, by) {
    const pos = b.translation(), a = b.rotation();
    const dx = px - pos.x, dy = py - pos.y, c = Math.cos(a), s = Math.sin(a);
    this.pendingWork.push({ b, fx, fy, by, lx: dx * c + dy * s, ly: -dx * s + dy * c, v0: this.pointVel(b, px, py) });
  }

  finishWork() {
    for (const w of this.pendingWork) {
      const pos = w.b.translation(), a = w.b.rotation(), c = Math.cos(a), s = Math.sin(a);
      const v1 = this.pointVel(w.b, pos.x + w.lx * c - w.ly * s, pos.y + w.lx * s + w.ly * c);
      const work = 0.5 * (w.fx * (w.v0.x + v1.x) + w.fy * (w.v0.y + v1.y)) * this.dt;
      if (!Number.isFinite(work)) continue;
      this.workIn += work;
      this.workBy[w.by] += work;
    }
    this.pendingWork.length = 0;
  }

  clearHeat() {
    this.heatOf = new WeakMap();
    this.workIn = 0;
    this.workBy = { hand: 0, water: 0, wind: 0 };
    this.heatSrc = { air: 0, water: 0, rolling: 0, spring: 0, friction: 0, axle: 0 };
    this.pendingWork.length = 0;
    this.impacts = [];
    this.deformEnergy = 0;
  }

  // Ένα σώμα που παραμορφώνεται χτύπησε σε αυτό το βήμα αν η ώθηση των επαφών του άλλαξε
  // την ταχύτητά του πάνω από μισό μέτρο το δευτερόλεπτο. Η ενέργεια που χάθηκε είναι η
  // ενέργεια κίνησης πριν, συν το έργο της βαρύτητας μέσα στο βήμα, μείον την ενέργεια
  // κίνησης μετά, μείον όση κέρδισαν τα σώματα που άγγιξε. Μια μπάλα που χτυπά ένα
  // γρανάζι και το γυρίζει δεν χάνει όλη την ενέργεια που έδωσε, γιατί ένα μέρος της
  // είναι τώρα κίνηση του γραναζιού. Η κατεύθυνση είναι αυτή της ώθησης πάνω στο σώμα.
  kinGain(b, before) {
    const was = before && before.get(b.handle);
    if (!was) return 0;
    const m = b.mass(), v1 = b.linvel(), w1 = b.angvel(), v0 = was.v0;
    const k1 = 0.5 * m * (v1.x * v1.x + v1.y * v1.y) + 0.5 * b.principalInertia() * w1 * w1;
    const gb = this.gOf(b), wg = m * (gb.x * (v0.x + v1.x) + gb.y * (v0.y + v1.y)) * 0.5 * this.dt;
    return Math.max(0, k1 - was.k0 - wg);
  }

  findImpacts(list, before) {
    for (const { o, k0, v0 } of list) {
      const b = o.body, m = b.mass();
      const touched = new Set();
      let J = 0, nx = 0, ny = 0, px = 0, py = 0;
      for (let i = 0; i < b.numColliders(); i++) {
        const col = b.collider(i);
        const cp = col.translation(), ca = col.rotation();
        const cc = Math.cos(ca), cs = Math.sin(ca);
        this.world.contactPairsWith(col, (other) => {
          const ob = other.parent();
          if (ob && ob.handle === b.handle) return;
          this.world.contactPair(col, other, (man, flipped) => {
            const nm = man.normal();
            const sg = flipped ? 1 : -1;
            for (let k = 0; k < man.numContacts(); k++) {
              const ln = man.contactImpulse(k);
              if (!(ln > 0)) continue;
              if (ob && ob.isDynamic()) touched.add(ob);
              const lp = flipped ? man.localContactPoint2(k) : man.localContactPoint1(k);
              J += ln;
              nx += sg * nm.x * ln; ny += sg * nm.y * ln;
              px += (cp.x + lp.x * cc - lp.y * cs) * ln;
              py += (cp.y + lp.x * cs + lp.y * cc) * ln;
            }
          });
        });
      }
      if (!(J > 0.5 * m)) continue;
      const v1 = b.linvel(), w1 = b.angvel();
      const k1 = 0.5 * m * (v1.x * v1.x + v1.y * v1.y) + 0.5 * b.principalInertia() * w1 * w1;
      const gb = this.gOf(b), wg = m * (gb.x * (v0.x + v1.x) + gb.y * (v0.y + v1.y)) * 0.5 * this.dt;
      let loss = k0 + wg - k1;
      for (const ob of touched) loss -= this.kinGain(ob, before);
      const N = Math.hypot(nx, ny);
      if (!(loss > 1e-9) || !(N > 0)) continue;
      this.impacts.push({ o, loss, nx: nx / N, ny: ny / N, px: px / J, py: py / J });
    }
  }

  // Καταγραφή δυνάμεων. Κάθε δύναμη έχει ένα κλειδί, ένα είδος, την τιμή της στον κόσμο
  // και το σημείο όπου ασκείται. Δυνάμεις με το ίδιο κλειδί προστίθενται, και το σημείο
  // τους είναι ο μέσος όρος των σημείων με βάρος το μέγεθος κάθε δύναμης. Το σημείο
  // κρατιέται πάνω στο σώμα, ώστε το βέλος να ακολουθεί το σώμα όταν κινείται.
  note(b, key, kind, fx, fy, px, py) {
    if (this.energyOn && (kind === 'buoy' || kind === 'inner' || kind === 'hand' || (kind === 'air' && (this.wind.x || this.wind.y)))) {
      this.queueWork(b, fx, fy, px, py, kind === 'hand' ? 'hand' : kind === 'air' ? 'wind' : 'water');
    }
    const m = this.watch && this.watch.get(b);
    if (!m) return;
    const F = Math.hypot(fx, fy);
    if (!(F > 0) || !Number.isFinite(F)) return;
    const pos = b.translation(), a = b.rotation();
    const dx = px - pos.x, dy = py - pos.y;
    const c = Math.cos(a), s = Math.sin(a);
    const lx = dx * c + dy * s, ly = -dx * s + dy * c;
    let e = m.get(key);
    if (!e) { e = { kind, fx: 0, fy: 0, mx: 0, my: 0, w: 0 }; m.set(key, e); }
    e.fx += fx; e.fy += fy;
    e.mx += lx * F; e.my += ly * F; e.w += F;
  }

  // Μετά από κάθε βήμα. Η συνολική δύναμη που δέχτηκε το σώμα βγαίνει από την αλλαγή
  // της ταχύτητάς του, F = m·a. Ό,τι δεν εξηγούν οι γνωστές δυνάμεις, όπως το βάρος, η
  // άνωση και τα ελατήρια, ήρθε από τις επαφές, τα σχοινιά και τις πινέζες.
  //
  // Η μηχανή λέει με ποια σώματα ακουμπά, προς τα πού είναι η κάθετη κάθε επαφής και
  // πόσο έσπρωξε η καθεμιά. Δεν δίνει την τριβή, και η ώθηση που αναφέρει είναι
  // (n+1)/n της πραγματικής, όπου n τα υποβήματα. Γι' αυτό, όταν το σώμα ακουμπά ένα
  // μόνο σώμα και δεν είναι δεμένο, όλο το υπόλοιπο ανήκει σε αυτή την επαφή και
  // χωρίζεται ακριβώς σε στήριξη, κατά την κάθετη, και τριβή, κατά μήκος της επιφάνειας.
  // Με περισσότερες επαφές, οι κάθετες βγαίνουν από τις ωθήσεις και ό,τι μένει
  // μοιράζεται ως τριβή. Σε δεμένο σώμα ό,τι μένει είναι η δύναμη των συνδέσεων.
  // Οι τιμές εξομαλύνονται λίγο στον χρόνο, ώστε τα βέλη να μην τρεμοπαίζουν.
  finishForces(watched, v0) {
    const dt = this.dt;
    const n = Math.max(this.world.integrationParameters.numSolverIterations || 1, 1);
    const toForce = n / ((n + 1) * dt);
    for (const o of watched) {
      const b = o.body;
      const pairs = new Map();
      for (let i = 0; i < b.numColliders(); i++) {
        const col = b.collider(i);
        const cp = col.translation(), ca = col.rotation();
        const cc = Math.cos(ca), cs = Math.sin(ca);
        this.world.contactPairsWith(col, (other) => {
          const ob = other.parent();
          if (ob && ob.handle === b.handle) return;
          const key = `c${ob ? ob.handle : 'x' + other.handle}`;
          this.world.contactPair(col, other, (man, flipped) => {
            const nm = man.normal();
            // Η κάθετη του ζεύγους δείχνει από το πρώτο σώμα προς το δεύτερο.
            const sg = flipped ? 1 : -1;
            for (let k = 0; k < man.numContacts(); k++) {
              const ln = man.contactImpulse(k);
              if (!(ln > 0)) continue;
              const lp = flipped ? man.localContactPoint2(k) : man.localContactPoint1(k);
              const px = cp.x + lp.x * cc - lp.y * cs, py = cp.y + lp.x * cs + lp.y * cc;
              let p = pairs.get(key);
              if (!p) { p = { nx: 0, ny: 0, lam: 0, px: 0, py: 0, n: 0, ob }; pairs.set(key, p); }
              p.nx += sg * nm.x * ln; p.ny += sg * nm.y * ln;
              // Το σημείο είναι το κέντρο των σημείων επαφής. Η μηχανή μοιράζει την ώθηση
              // άνισα ανάμεσά τους, ακόμη και σε ένα συμμετρικό κουτί, οπότε δεν μετρά.
              p.lam += ln; p.px += px; p.py += py; p.n++;
            }
          });
        });
      }
      const m = this.watch.get(b);
      const v1 = b.linvel(), u = v0.get(b), mass = b.mass();
      let rx = (mass * (v1.x - u.x)) / dt, ry = (mass * (v1.y - u.y)) / dt;
      for (const e of m.values()) {
        if (e.kind === 'air' || e.kind === 'drag') continue;
        rx -= e.fx; ry -= e.fy;
      }
      const anchors = this.anchorsOf ? this.anchorsOf(o) : [];
      const list = [...pairs].map(([key, p]) => {
        const L = Math.hypot(p.nx, p.ny) || 1;
        return { key, nx: p.nx / L, ny: p.ny / L, N: p.lam * toForce, px: p.px / p.n, py: p.py / p.n, ob: p.ob };
      });
      if (list.length === 1 && !anchors.length) {
        const c = list[0];
        c.N = Math.max(rx * c.nx + ry * c.ny, 0);
      }
      let sumN = 0;
      for (const c of list) {
        rx -= c.N * c.nx; ry -= c.N * c.ny;
        sumN += c.N;
        this.note(b, c.key + 'n', 'contact', c.N * c.nx, c.N * c.ny, c.px, c.py);
      }
      if (anchors.length) {
        let ax = 0, ay = 0;
        for (const p of anchors) { ax += p.x; ay += p.y; }
        const kinds = new Set(anchors.map((p) => p.kind));
        const kind = kinds.size > 1 ? 'joints' : [...kinds][0];
        this.note(b, 'joint', kind, rx, ry, ax / anchors.length, ay / anchors.length);
      } else if (sumN > 0) {
        for (const c of list) {
          const tx = -c.ny, ty = c.nx;
          const T = (rx * tx + ry * ty) * (c.N / sumN);
          this.note(b, c.key + 't', 'friction', T * tx, T * ty, c.px, c.py);
          // Η τριβή ζεσταίνει όσο τα δύο σώματα γλιστρούν το ένα πάνω στο άλλο. Η ισχύς
          // είναι η τριβή επί την ταχύτητα της ολίσθησης και μοιράζεται εξίσου στα δύο.
          // Ένα σώμα που κυλά χωρίς να γλιστρά δεν ζεσταίνεται.
          const v = this.pointVel(b, c.px, c.py);
          const vo = c.ob && c.ob.isDynamic() ? this.pointVel(c.ob, c.px, c.py) : { x: 0, y: 0 };
          const P = -T * ((v.x - vo.x) * tx + (v.y - vo.y) * ty);
          if (P > 0 && Number.isFinite(P)) {
            this.heatOf.set(b, (this.heatOf.get(b) || 0) + 0.5 * P * dt);
            // Το άλλο μισό το μετρά το άλλο σώμα, αν κινείται. Αλλιώς πάει στο έδαφος
            // ή στο ακίνητο σώμα, και μετρά εδώ.
            this.heatSrc.friction += (c.ob && c.ob.isDynamic() ? 0.5 : 1) * P * dt;
          }
        }
      }
      // Εξομάλυνση, με τα σημεία πάνω στο σώμα.
      let rec = this.forceRec.get(b);
      if (!rec) { rec = new Map(); this.forceRec.set(b, rec); }
      const al = 1 - Math.exp(-dt / 0.08);
      for (const [key, e] of m) {
        const lx = e.mx / e.w, ly = e.my / e.w;
        const r = rec.get(key);
        if (!r) { rec.set(key, { kind: e.kind, fx: e.fx, fy: e.fy, lx, ly }); continue; }
        r.kind = e.kind;
        r.fx += (e.fx - r.fx) * al; r.fy += (e.fy - r.fy) * al;
        r.lx += (lx - r.lx) * al; r.ly += (ly - r.ly) * al;
      }
      for (const [key, r] of rec) {
        if (m.has(key)) continue;
        // Το Χέρι σταματά να σπρώχνει τη στιγμή που αφήνει το σώμα, οπότε το βέλος του
        // σβήνει αμέσως. Οι άλλες δυνάμεις σβήνουν σιγά, γιατί μια επαφή μπορεί να χαθεί
        // για ένα βήμα και να ξαναβρεθεί, και τότε το βέλος θα τρεμόπαιζε.
        if (r.kind === 'hand') { rec.delete(key); continue; }
        r.fx -= r.fx * al; r.fy -= r.fy * al;
        if (Math.hypot(r.fx, r.fy) < 1e-9) rec.delete(key);
      }
    }
    this.watch = null;
  }

  // Οι δυνάμεις ενός σώματος όπως καταγράφηκαν, ή null αν δεν έχει κινηθεί ακόμη.
  forcesOf(b) {
    return this.forceRec.get(b) || null;
  }

  clearForces() {
    this.forceRec = new WeakMap();
  }

  // Δημιουργεί μια σύνδεση. Οι θέσεις la και lb είναι πάνω στα σώματα a και b. Όταν
  // κάποιο σώμα λείπει, η σύνδεση πιάνεται από το φύλλο και η θέση είναι στον κόσμο.
  createJoint(j) {
    const b1 = j.a ? j.a.body : this.anchor;
    const b2 = j.b ? j.b.body : this.anchor;
    const v = ([x, y]) => ({ x, y });
    if (j.kind === 'rope' && j.via && j.via.length) {
      const h = { rope: j, valid: true, isValid() { return this.valid; } };
      this.pulleyRopes.add(h);
      for (const o of [j.a, j.b, ...j.via]) if (o && o.body.isDynamic()) o.body.wakeUp();
      return h;
    }
    if (j.kind === 'spring') {
      const h = { spring: j, valid: true, isValid() { return this.valid; } };
      this.springs.add(h);
      for (const o of [j.a, j.b]) if (o && o.body.isDynamic()) o.body.wakeUp();
      return h;
    }
    const data = j.kind === 'pin'
      ? RAPIER.JointData.revolute(v(j.la), v(j.lb))
      : RAPIER.JointData.rope(j.length, v(j.la), v(j.lb));
    const joint = this.world.createImpulseJoint(data, b1, b2, true);
    // Δύο σώματα με πινέζα επικαλύπτονται στο σημείο της, οπότε δεν συγκρούονται μεταξύ τους.
    if (j.kind === 'pin') {
      joint.setContactsEnabled(false);
      this.pins.set(joint, j);
    }
    this.links.set(joint, j);
    // Ο κινητήρας μιας πινέζας γυρίζει το σώμα με σταθερή ταχύτητα σε στροφές το λεπτό.
    // Θετική τιμή σημαίνει δεξιόστροφα στην οθόνη, όπου ο άξονας y δείχνει κάτω.
    if (j.kind === 'pin' && j.motor && joint.configureMotorVelocity) {
      try {
        if (joint.configureMotorModel && RAPIER.MotorModel) joint.configureMotorModel(RAPIER.MotorModel.AccelerationBased);
      } catch (e) { /* παλιότερη έκδοση */ }
      // Η μηχανή μετρά τη γωνία του φύλλου ως προς το σώμα, άρα με αντίθετο πρόσημο.
      joint.configureMotorVelocity((-j.motor * 2 * Math.PI) / 60, MOTOR_STRENGTH);
      for (const o of [j.a, j.b]) if (o && o.body.isDynamic()) o.body.wakeUp();
    }
    return joint;
  }

  removeJoint(joint) {
    if (!joint) return;
    if (joint.spring) {
      joint.valid = false;
      this.springs.delete(joint);
      return;
    }
    if (joint.rope) {
      joint.valid = false;
      this.pulleyRopes.delete(joint);
      return;
    }
    this.pins.delete(joint);
    this.links.delete(joint);
    if (joint.isValid()) this.world.removeImpulseJoint(joint, true);
  }

  // Σχοινιά που περνούν από τροχαλίες. Το σχοινί πάει από το ένα άκρο του, πάνω ή κάτω
  // από κάθε τροχό, ως το άλλο, και δεν μπορεί να μακρύνει. Το μήκος του μετριέται από
  // τα άκρα ως τα κέντρα των τροχών, και τεντώνεται μόνο λίγα χιλιοστά, σαν πολύ σκληρό
  // ελατήριο που μόνο τραβά. Η τάση είναι ίδια σε όλο το σχοινί, όπως σε ιδανικές
  // τροχαλίες, οπότε ένας τροχός δέχεται τη δύναμη και από τις δύο μεριές του. Ο
  // υπολογισμός είναι έμμεσος, όπως στα ελατήρια, για να μένει σταθερός. Κάθε τροχός
  // γυρίζει όσο περνά το σχοινί από πάνω του, χωρίς να γλιστρά.
  applyPulleyRopes() {
    this.ropeWheels.clear();
    if (!this.pulleyRopes.size) return;
    const h = this.dt;
    const n = Math.max(this.world.integrationParameters.numSolverIterations || 1, 1);
    const beta = (n + 1) / (2 * n);
    // Ένας τροχός καρφωμένος στο φύλλο δεν μετακινείται, οπότε για το σχοινί είναι
    // σταθερό σημείο. Αλλιώς ο ελαφρύς τροχός θα έπαιρνε όλη την κίνηση και το σχοινί
    // θα μαλάκωνε.
    const pinned = new Set();
    for (const pj of this.pins.values()) if (pj.a && !pj.b && pj.a.body) pinned.add(pj.a.body);
    const node = (o, l, center) => {
      if (!o) return { p: { x: l[0], y: l[1] }, v: { x: 0, y: 0 }, b: null, r: { x: 0, y: 0 } };
      const b = o.body;
      const com = b.worldCom(), v = b.linvel(), w = b.angvel();
      let p = com;
      if (!center) {
        const pos = b.translation(), a = b.rotation(), c = Math.cos(a), s = Math.sin(a);
        p = { x: pos.x + l[0] * c - l[1] * s, y: pos.y + l[0] * s + l[1] * c };
      }
      const r = { x: p.x - com.x, y: p.y - com.y };
      const fixedWheel = center && pinned.has(b);
      return { p, r, v: fixedWheel ? { x: 0, y: 0 } : { x: v.x - w * r.y, y: v.y + w * r.x }, b: b.isDynamic() && !fixedWheel ? b : null, wheel: center ? b : null, o };
    };
    for (const hd of this.pulleyRopes) {
      const j = hd.rope;
      const nodes = [node(j.a, j.la, false), ...j.via.map((o) => node(o, null, true)), node(j.b, j.lb, false)];
      const u = [];
      let C = 0;
      for (let i = 0; i + 1 < nodes.length; i++) {
        const dx = nodes[i + 1].p.x - nodes[i].p.x, dy = nodes[i + 1].p.y - nodes[i].p.y;
        const L = Math.hypot(dx, dy);
        C += L;
        u.push(L > 1e-9 ? { x: dx / L, y: dy / L } : { x: 0, y: 0 });
      }
      const J = nodes.map((_, i) => {
        const a = i > 0 ? u[i - 1] : { x: 0, y: 0 }, b = i < u.length ? u[i] : { x: 0, y: 0 };
        return { x: a.x - b.x, y: a.y - b.y };
      });
      let invM = 0, vel = 0, G = 0;
      nodes.forEach((nd, i) => {
        vel += J[i].x * nd.v.x + J[i].y * nd.v.y;
        if (!nd.b) return;
        // Μια κινητή τροχαλία σέρνει μαζί της ό,τι κρέμεται από αυτή, οπότε για το
        // σχοινί η μάζα της είναι μαζί με αυτά. Αλλιώς ο ελαφρύς τροχός θα έκανε το
        // σχοινί πολύ μαλακό.
        let m = nd.b.mass();
        const I = nd.b.principalInertia();
        if (nd.wheel) {
          for (const lj of this.links.values()) {
            const other = lj.a && lj.a.body === nd.b ? lj.b : lj.b && lj.b.body === nd.b ? lj.a : null;
            if (other && other.body && other.body.isDynamic()) m += other.body.mass();
          }
        }
        const rxj = nd.r.x * J[i].y - nd.r.y * J[i].x;
        invM += (J[i].x * J[i].x + J[i].y * J[i].y) / m + (I > 0 ? (rxj * rxj) / I : 0);
        const gn = this.gOf(nd.b);
        G += J[i].x * gn.x + J[i].y * gn.y;
      });
      // Οι τροχοί γυρίζουν όσο περνά το σχοινί, ακόμη κι αν είναι χαλαρό.
      let LA = 0;
      for (let i = 1; i + 1 < nodes.length; i++) {
        LA += u[i - 1].x * (nodes[i].v.x - nodes[i - 1].v.x) + u[i - 1].y * (nodes[i].v.y - nodes[i - 1].v.y);
        const wb = nodes[i].wheel;
        const R = j.via[i - 1].spec.r;
        if (!wb || !(R > 0)) continue;
        const side = (j.sides && j.sides[i - 1]) || 1;
        const ui = u[i - 1];
        const rv = { x: side * R * ui.y, y: -side * R * ui.x };
        const vr = { x: -LA * ui.x, y: -LA * ui.y };
        wb.setAngvel((rv.x * vr.y - rv.y * vr.x) / (R * R), true);
        this.ropeWheels.add(wb);
      }
      if (!(invM > 0)) continue;
      const m = 1 / invM;
      const x = C - j.length;
      if (x <= 0 && vel <= 0) continue;
      const k = m * (2 * Math.PI * 12) ** 2, c = 2 * Math.sqrt(k * m);
      const F = (m * (k * x + (c + k * h) * vel + (beta * k * h * h + c * h) * G)) / (m + c * h + beta * k * h * h);
      if (!(F > 0)) continue;
      nodes.forEach((nd, i) => {
        if (!nd.b) return;
        const fx = -F * J[i].x, fy = -F * J[i].y;
        nd.b.addForceAtPoint({ x: fx, y: fy }, nd.p, true);
        this.note(nd.b, `p${j.id}`, 'rope', fx, fy, nd.p.x, nd.p.y);
      });
    }
  }

  // Τριβή στον άξονα μιας πινέζας. Ένας άξονας φρενάρει ό,τι γυρίζει γύρω του με μια
  // σταθερή ροπή, μ·N·r, όπου N η δύναμη που τον πιέζει, εδώ το βάρος των σωμάτων, και
  // r η ακτίνα του άξονα, ένα εκατοστό ή λιγότερο σε μικρά σώματα. Μια μικρή απόσβεση
  // ανάλογη της ταχύτητας φρενάρει και χωρίς βαρύτητα. Λίγη τριβή είναι ένας λαδωμένος
  // άξονας, μ = 0,05, πολλή ένας στεγνός και σφιχτός, μ = 0,3. Η αδράνεια μετριέται ως
  // προς την πινέζα, ώστε η τριβή να μη γυρίσει ποτέ ανάποδα το σώμα.
  applyAxles() {
    for (const [joint, j] of this.pins) {
      if (!joint.isValid()) continue;
      // Μια τροχαλία γυρίζει όσο τη γυρίζει το σχοινί, οπότε εκεί ο άξονας δεν φρενάρει.
      if (j.a && this.ropeWheels.has(j.a.body)) continue;
      const level = j.axle || 'little';
      if (level === 'none') continue;
      if ([j.a, j.b].some((o) => o && o.body && !o.body.still && this.freeOf(o.body))) continue;
      const mu = level === 'much' ? 0.3 : 0.05;
      const tau = level === 'much' ? 5 : 40;
      const sides = [];
      let N = 0, R = 0;
      for (const [o, l] of [[j.a, j.la], [j.b, j.lb]]) {
        if (!o || !o.body || o.body.still || !o.body.isDynamic()) { sides.push(null); continue; }
        const b = o.body;
        const pos = b.translation(), a = b.rotation(), c = Math.cos(a), s = Math.sin(a);
        const px = pos.x + l[0] * c - l[1] * s, py = pos.y + l[0] * s + l[1] * c;
        const com = b.worldCom();
        const d2 = (px - com.x) ** 2 + (py - com.y) ** 2;
        const m = b.mass();
        sides.push({ b, I: b.principalInertia() + m * d2 });
        const gv = this.gOf(b);
        N += m * Math.hypot(gv.x, gv.y);
        R = Math.max(R, o.spec.radius || 0);
      }
      const [A, B] = sides;
      if (!A && !B) continue;
      if ((A && A.b.isSleeping()) && (!B || B.b.isSleeping())) continue;
      const wa = A ? A.b.angvel() : 0, wb = B ? B.b.angvel() : 0;
      const rel = wa - wb;
      if (Math.abs(rel) < 1e-6) continue;
      const invI = (A ? 1 / A.I : 0) + (B ? 1 / B.I : 0);
      if (!(invI > 0)) continue;
      const ra = Math.min(0.01, 0.05 * R);
      let dw = (mu * N * ra * invI + Math.abs(rel) / tau) * this.dt;
      dw = Math.min(dw, Math.abs(rel));
      const P = (Math.sign(rel) * dw) / invI;
      if (A) A.b.applyTorqueImpulse(-P, true);
      if (B) B.b.applyTorqueImpulse(P, true);
      if (this.energyOn) this.heatSrc.axle += (0.5 * (rel * rel - (Math.abs(rel) - dw) ** 2)) / invI;
    }
  }

  // Ελατήρια. Η δύναμη είναι ανάλογη του πόσο έχει τεντωθεί ή συμπιεστεί το ελατήριο
  // σε σχέση με το φυσικό του μήκος, συν μια απόσβεση που φρενάρει την ταλάντωση.
  // Ασκείται στα σημεία όπου είναι δεμένο, οπότε μπορεί και να γυρίσει τα σώματα.
  //
  // Ο υπολογισμός είναι έμμεσος. Η δύναμη κάθε βήματος βγαίνει για τη θέση και την
  // ταχύτητα στο τέλος του βήματος και όχι στην αρχή του. Αλλιώς ένα σκληρό ελατήριο
  // με ελαφρύ σώμα ξεπερνά την ισορροπία μέσα σε ένα βήμα και η ταλάντωση ξεφεύγει.
  // Με τον έμμεσο τρόπο μένει σταθερό όσο σκληρό κι αν γίνει. Η βαρύτητα που θα
  // δεχτούν τα σώματα στο ίδιο βήμα μπαίνει στον λογαριασμό, ώστε στην ισορροπία το
  // τέντωμα να είναι ακριβώς mg/k, η ένδειξη του δυναμομέτρου σωστή και ένα σώμα
  // που ηρεμεί να έχει πραγματικά μηδενική ταχύτητα.
  applySprings() {
    const h = this.dt;
    // Η μηχανή χωρίζει κάθε βήμα σε n υποβήματα, οπότε μια σταθερή δύναμη, όπως η
    // βαρύτητα ή το ελατήριο, μετακινεί ένα σώμα κατά (n+1)/(2n) του h²F/m μέσα στο
    // βήμα και όχι κατά h²F/m. Ο υπολογισμός το λαμβάνει υπόψη.
    const n = Math.max(this.world.integrationParameters.numSolverIterations || 1, 1);
    const beta = (n + 1) / (2 * n);
    const point = (o, l) => {
      if (!o) return { p: { x: l[0], y: l[1] }, v: { x: 0, y: 0 }, b: null };
      const b = o.body, pos = b.translation(), a = b.rotation();
      const c = Math.cos(a), s = Math.sin(a);
      const p = { x: pos.x + l[0] * c - l[1] * s, y: pos.y + l[0] * s + l[1] * c };
      const com = b.worldCom(), v = b.linvel(), w = b.angvel();
      const r = { x: p.x - com.x, y: p.y - com.y };
      return { p, r, v: { x: v.x - w * r.y, y: v.y + w * r.x }, b: b.isDynamic() ? b : null };
    };
    // Πόσο εύκολα κινείται ένα σημείο του σώματος κατά μήκος του ελατηρίου, μαζί με
    // την περιστροφή που προκαλεί μια ώθηση εκεί.
    const inverseMass = (P, ux, uy) => {
      if (!P.b) return 0;
      const m = P.b.mass(), I = P.b.principalInertia();
      const rxu = P.r.x * uy - P.r.y * ux;
      return (m > 0 ? 1 / m : 0) + (I > 0 ? (rxu * rxu) / I : 0);
    };
    for (const sp of this.springs) {
      const j = sp.spring;
      const A = point(j.a, j.la), B = point(j.b, j.lb);
      const dx = B.p.x - A.p.x, dy = B.p.y - A.p.y;
      const L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const ux = dx / L, uy = dy / L;
      const invM = inverseMass(A, ux, uy) + inverseMass(B, ux, uy);
      if (invM <= 0) continue;
      const m = 1 / invM;
      const x = L - j.length;
      const v = (B.v.x - A.v.x) * ux + (B.v.y - A.v.y) * uy;
      const gvA = this.gOf(A.b), gvB = this.gOf(B.b);
      const gA = A.b ? gvA.x * ux + gvA.y * uy : 0;
      const gB = B.b ? gvB.x * ux + gvB.y * uy : 0;
      const g = gB - gA;
      const c = this.freeOf(A.b || B.b) ? 0 : j.damping, k = j.k;
      const F = (m * (k * x + (c + k * h) * v + (beta * k * h * h + c * h) * g)) / (m + c * h + beta * k * h * h);
      if (A.b) A.b.addForceAtPoint({ x: F * ux, y: F * uy }, A.p, true);
      if (B.b) B.b.addForceAtPoint({ x: -F * ux, y: -F * uy }, B.p, true);
      if (this.energyOn) this.heatSrc.spring += c * v * v * h;
      if (this.watch) {
        if (A.b) this.note(A.b, `s${j.id}`, 'spring', F * ux, F * uy, A.p.x, A.p.y);
        if (B.b) this.note(B.b, `s${j.id}`, 'spring', -F * ux, -F * uy, B.p.x, B.p.y);
      }
    }
  }

  // Βαρύτητα με ένταση g σε m/s² και κατεύθυνση σε μοίρες. Οι 0 μοίρες είναι προς
  // τα κάτω και οι θετικές γωνίες γέρνουν τη βαρύτητα προς τα δεξιά.
  setGravity(g, angleDeg = 0) {
    const a = (angleDeg * Math.PI) / 180;
    this.gravity = { x: g * Math.sin(a), y: g * Math.cos(a) };
    this.world.gravity = this.gravity;
    this.eRef = new WeakMap();
    this.wakeAll();
  }

  // Πυκνότητα του αέρα σε kg/m³. Με μηδέν δεν υπάρχει αντίσταση αέρα.
  setAir(density) {
    this.air = density;
    this.wakeAll();
  }

  // Άνεμος σε m/s. Θετική τιμή φυσά προς τα δεξιά.
  setWind(speed) {
    this.wind = { x: speed, y: 0 };
    this.wakeAll();
  }

  // Ταχύτητα του χρόνου. Πιο αργά σημαίνει μικρότερο βήμα σε κάθε καρέ, ώστε η
  // κίνηση να μένει ομαλή. Πιο γρήγορα το κάνει η εφαρμογή με περισσότερα βήματα.
  setTimeScale(scale) {
    this.dt = STEP * Math.min(scale, 1);
    this.world.timestep = this.dt;
  }

  wakeAll() {
    this.world.forEachRigidBody((b) => { if (b.isDynamic()) b.wakeUp(); });
  }

  // Το δάπεδο βρίσκεται στο y = 0 και συνεχίζει πολύ μακριά προς τις δύο μεριές,
  // όπως στον πραγματικό κόσμο. Οι τοίχοι είναι προαιρετικοί. Όταν υπάρχουν,
  // walls = { x0, x1 } λέει πού βρίσκονται και ψηλώνουν πολύ.
  setBounds(walls) {
    this.walls = walls;
    if (this.edges) this.world.removeRigidBody(this.edges);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const T = 2, H = 400, FAR = 4000;
    // Με Δίδυμο κόσμο το δάπεδο είναι δύο κομμάτια, ώστε ο Β να έχει το δικό του.
    const tw = this.twin;
    const parts = tw ? [[tw.x - FAR, T, FAR, T], [tw.x + FAR, T, FAR, T]] : [[0, T, FAR, T]];
    this.floorB = null;
    if (walls) parts.push([walls.x0 - T, -H, T, H], [walls.x1 + T, -H, T, H]);
    parts.forEach(([x, y, hx, hy], i) => {
      const cd = RAPIER.ColliderDesc.cuboid(hx, hy).setTranslation(x, y);
      cd.setFriction(surface(EDGE.friction));
      cd.setRestitution(EDGE.restitution);
      cd.setFrictionCombineRule(FRICTION_RULE);
      cd.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
      const col = this.world.createCollider(cd, body);
      this.rolling.set(col.handle, EDGE.rolling);
      if (i === 0) this.floor = col;
      if (i === 1 && tw) this.floorB = col;
    });
    this.edges = body;
    this.setGround(this.ground);
    if (tw) this.setGroundB(tw.ground);
  }

  setGroundB(mat) {
    if (!this.twin) return;
    this.twin.ground = mat;
    if (!this.floorB) return;
    this.floorB.setFriction(surface(mat.friction));
    this.rolling.set(this.floorB.handle, mat.rolling);
  }

  // Αλλάζει το υλικό του δαπέδου, χωρίς να ξαναφτιαχτεί το δάπεδο.
  setGround(mat) {
    this.ground = mat;
    if (!this.floor) return;
    this.floor.setFriction(surface(mat.friction));
    this.rolling.set(this.floor.handle, mat.rolling);
  }

  // Δημιουργεί σώμα από την περιγραφή ενός αντικειμένου, σε μέτρα.
  createBody(spec, pose) {
    if (spec.kind === 'liquid') return new StillBody(pose);
    const mat = spec.mat || MATERIAL_BY_ID[spec.material];
    const desc = spec.fixed
      ? RAPIER.RigidBodyDesc.fixed()
      : RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true);
    desc.setTranslation(pose.x, pose.y);
    desc.setRotation(pose.a);
    const body = this.world.createRigidBody(desc);

    // Η πυκνότητα ανά επιφάνεια είναι η πυκνότητα του υλικού επί το πάχος.
    const density = mat.density * spec.thickness;
    let count = 0;
    const colliders = [];
    const add = (cd) => {
      if (!cd) return;
      cd.setDensity(density);
      cd.setFriction(surface(mat.friction));
      cd.setRestitution(mat.restitution);
      cd.setFrictionCombineRule(FRICTION_RULE);
      cd.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
      const col = this.world.createCollider(cd, body);
      this.rolling.set(col.handle, mat.rolling ?? 0);
      colliders.push(col);
      count++;
    };

    if (spec.kind === 'circle') {
      add(RAPIER.ColliderDesc.ball(spec.r));
    } else if (spec.kind === 'poly') {
      for (const part of spec.parts) {
        if (part.length < 3) continue;
        add(RAPIER.ColliderDesc.convexHull(new Float32Array(part.flat())));
      }
    } else if (spec.kind === 'line') {
      const r = spec.lineR;
      for (let i = 1; i < spec.points.length; i++) {
        const [x0, y0] = spec.points[i - 1];
        const [x1, y1] = spec.points[i];
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len < 1e-4) continue;
        const ang = Math.atan2(y1 - y0, x1 - x0);
        const cd = RAPIER.ColliderDesc.capsule(len / 2, r)
          .setTranslation((x0 + x1) / 2, (y0 + y1) / 2)
          .setRotation(ang - Math.PI / 2);
        add(cd);
      }
      if (count === 0 && spec.points.length) {
        add(RAPIER.ColliderDesc.ball(r).setTranslation(spec.points[0][0], spec.points[0][1]));
      }
    }

    if (count === 0) {
      this.world.removeRigidBody(body);
      return null;
    }
    // Η μάζα μπορεί να μην είναι αυτή που δίνει το σχήμα που συγκρούεται. Όταν ορίζεται
    // με το χέρι, ή όταν μια γραμμή είναι πιο λεπτή από τη γραμμή της κηρομπογιάς,
    // η πυκνότητα αλλάζει ώστε η συνολική μάζα να είναι ακριβώς αυτή.
    const target = targetMass(spec, mat);
    if (target > 0 && !spec.fixed) {
      const m0 = body.mass();
      if (m0 > 0) {
        for (const col of colliders) col.setDensity(density * (target / m0));
        if (body.recomputeMassPropertiesFromColliders) body.recomputeMassPropertiesFromColliders();
      }
    }
    return body;
  }

  removeBody(body) {
    if (!body || body.still) return;
    for (let i = 0; i < body.numColliders(); i++) this.rolling.delete(body.collider(i).handle);
    this.world.removeRigidBody(body);
  }

  // Αντίσταση του αέρα, ανάλογη του τετραγώνου της ταχύτητας του σώματος ως προς
  // τον αέρα. Όταν φυσά άνεμος, ο ίδιος τύπος σπρώχνει και τα ακίνητα σώματα.
  // Εφαρμόζεται απευθείας στην ταχύτητα, όπως στα υγρά, ώστε ένα πολύ ελαφρύ σώμα,
  // σαν ένα φτερό, να φτάνει ομαλά την ταχύτητα του ανέμου χωρίς να ξεπερνά.
  applyDrag(bodies) {
    const windy = this.wind.x !== 0 || this.wind.y !== 0;
    for (const o of bodies) {
      const b = o.body;
      // Οι δυνάμεις και οι ροπές του προηγούμενου βήματος σβήνουν. Η μηχανή κρατά
      // τις ροπές χωριστά, και μια δύναμη σε σημείο εκτός κέντρου δίνει και ροπή.
      // Χωρίς αυτό, οι ροπές από ελατήρια, άνωση και Χέρι μαζεύονταν βήμα με βήμα.
      b.resetForces(false);
      b.resetTorques(false);
      if (this.air <= 0 || this.lossless) continue;
      // Ο αέρας φρενάρει και ό,τι γυρίζει. Μια ράβδος μήκους 2R που γυρίζει με γωνιακή
      // ταχύτητα ω δέχεται ροπή ½·ρ·C·t·ω²·R⁴/2. Ένας δίσκος σπρώχνει πολύ λιγότερο αέρα,
      // οπότε η ροπή πολλαπλασιάζεται με το πόσο λείπει το σχήμα από τον κύκλο του,
      // και μένει ένα 3% για την τριβή του αέρα στην επιφάνεια.
      const w = b.angvel();
      if (Math.abs(w) > 1e-3 && !b.isSleeping()) {
        const R = o.spec.radius || 0;
        let fill = 1;
        if (o.spec.kind === 'line') fill = 0;
        else if (o.spec.kind === 'poly') fill = Math.min(1, Math.abs(signedArea(o.spec.points)) / (Math.PI * R * R));
        const shape = Math.max(0.03, 1 - fill);
        const T = 0.5 * this.air * DRAG_COEFFICIENT * o.spec.thickness * w * w * (R ** 4 / 2) * shape;
        const I = b.principalInertia();
        if (I > 0) {
          const dw = Math.min(Math.abs(w), (T * this.dt) / I);
          const w1 = w - Math.sign(w) * dw;
          b.setAngvel(w1, true);
          if (this.energyOn) this.heatSrc.air += 0.5 * I * (w * w - w1 * w1);
        }
      }
      const v = b.linvel();
      const rx = v.x - this.wind.x, ry = v.y - this.wind.y;
      const speed = Math.hypot(rx, ry);
      if (speed < 0.01) continue;
      const k = 0.5 * this.air * this.dragCdA(o, b, rx, ry) * speed;
      const f = Math.exp((-k / Math.max(b.mass(), 1e-12)) * this.dt);
      b.setLinvel({ x: this.wind.x + rx * f, y: this.wind.y + ry * f }, windy || !b.isSleeping());
      if (this.energyOn && !windy) this.heatSrc.air += 0.5 * b.mass() * (rx * rx + ry * ry) * (1 - f * f);
      if (this.watch || (this.energyOn && windy)) {
        const m = b.mass() / this.dt, c = b.worldCom();
        this.note(b, 'air', 'air', m * rx * (f - 1), m * ry * (f - 1), c.x, c.y);
      }
    }
  }

  // Άνωση και αντίσταση μέσα στα υγρά. Βρίσκουμε πόσο μέρος κάθε σώματος είναι
  // μέσα σε κάθε υγρό. Η άνωση είναι το βάρος του υγρού που εκτοπίζεται και
  // ασκείται στο κέντρο του βυθισμένου μέρους, οπότε το σώμα μπορεί και να γυρίσει.
  //
  // Ένα κοίλο σώμα, όπως μια βάρκα ή ένα ποτήρι, εκτοπίζει και τον αέρα που κλείνει
  // μέσα του. Το νερό μπαίνει μόνο όταν η στάθμη φτάσει το χαμηλότερο σημείο του
  // ανοίγματος, και ανεβαίνει μέσα έως τη στάθμη έξω ή έως το ψηλότερο σημείο του
  // ανοίγματος. Ό,τι είναι πιο πάνω μένει αέρας, όπως σε ένα αναποδογυρισμένο ποτήρι.
  // Το νερό που μπήκε μένει μέσα, ώσπου να χυθεί από το άνοιγμα.
  //
  // Κάθε λεκάνη κρατά πόσο υγρό έχει και πόσο όγκο σωμάτων είχε μέσα της στο
  // προηγούμενο βήμα. Από αυτά βγαίνει η στάθμη. Ό,τι δεν χωρά ξεχειλίζει και χάνεται.
  // Με apply false υπολογίζεται μόνο η στάθμη, για την ώρα που ο κόσμος δεν κινείται.
  applyLiquids(bodies, liquids, apply = true) {
    this.innerWater = [];
    this.pocketAreas = [];
    if (!liquids.length) return;
    const f = gravityFrame(this.gravity);
    const gm = Math.hypot(this.gravity.x, this.gravity.y);
    const zones = [];
    for (const l of liquids) {
      if (l.pools) {
        for (const p of l.pools) zones.push({ mat: l.spec.mat, pool: p, t: l.spec.thickness });
      } else {
        zones.push({ mat: l.spec.mat, parts: worldPieces(l.spec, l.body.translation(), 0), t: l.spec.thickness });
      }
    }
    zones.sort((a, b) => (a.pool ? a.pool.order : -1) - (b.pool ? b.pool.order : -1));
    const zoneOfPool = new Map();
    // Η στάθμη βγαίνει από την ποσότητα του υγρού και τον όγκο των σωμάτων μέσα του.
    const relevel = (spill) => {
      for (const z of zones) {
        const p = z.pool;
        if (p) {
          // Μια λεκάνη που κάθεται πάνω σε άλλο υγρό ανεβαίνει όσο ανεβαίνει εκείνο.
          p.shift = p.base ? p.base.shift + (p.base.S - p.base.S0) : 0;
          // Ό,τι ξεχειλίζει πέφτει στη λεκάνη από κάτω, αν υπάρχει, αλλιώς χάνεται.
          if (spill && p.W + p.D > p.cap) {
            const W = Math.max(p.cap - p.D, 0);
            const out = p.W - W;
            p.W = W;
            if (p.spillTo) { p.spillTo.W += out; p.flow = 10; } else p.lostW = (p.lostW || 0) + out;
          } else if (spill && p.flow > 0) p.flow--;
          p.S = poolLevel(p, p.W + p.D);
          if (!p.wave && f) p.wave = makeWave(p, gm, this.dt);
          z.parts = poolQuads(p);
          zoneOfPool.set(p, z);
        }
        z.boxes = z.parts.map((q) => boxOf(q));
      }
    };

    // Με measure μετριέται μόνο ο βυθισμένος όγκος, χωρίς δυνάμεις.
    const pass = (apply, measure) => {
      for (const z of zones) z.D = 0;
      for (const o of bodies) {
        const b = o.body;
        const pos = b.translation(), ang = b.rotation();
        const pieces = worldPieces(o.spec, pos, ang);
        const pockets = f ? pocketsOf(o.spec) : [];
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const tf = ([x, y]) => [pos.x + x * cs - y * sn, pos.y + x * sn + y * cs];
        const pocketParts = pockets.map((pk) => pk.parts.map((part) => part.map(tf)));
        const allPocket = pocketParts.flat();
        let totalArea = 0;
        for (const p of pieces) totalArea += Math.abs(areaCentroid(p).area);
        for (const pk of pockets) totalArea += pk.area;
        if (totalArea <= 0) continue;
        const box = boxOf(pieces.concat(allPocket).flat());
        const tSolid = o.spec.thickness * fillFraction(o.spec);
        const tFull = o.spec.thickness;
        let linK = 0, angK = 0, subArea = 0, waveK = 0, stiffK = 0, angWave = 0, angStiff = 0;
        const touched = new Set();
        const gmag = gm;
        // Πόσο απλώνεται το σώμα οριζόντια και σε βάθος, για τα κύματα.
        let ua = Infinity, ub = -Infinity, wmin = Infinity, wmax = -Infinity;
        if (f) {
          for (const piece of pieces.concat(allPocket)) {
            for (const [x, y] of piece) {
              const u = x * f.rx + y * f.ry, w = x * f.gx + y * f.gy;
              if (u < ua) ua = u; if (u > ub) ub = u;
              if (w < wmin) wmin = w; if (w > wmax) wmax = w;
            }
          }
        }
        for (const z of zones) {
          // Ένα κύμα ανεβάζει ή κατεβάζει την επιφάνεια εκεί που είναι το σώμα. Αντί να
          // μετακινηθεί η επιφάνεια, το σώμα μετριέται τόσο πιο βαθιά.
          const eta = !measure && z.pool && z.pool.wave ? WAVE_FEEL * waveAround(z.pool, ua, ub) : 0;
          const dx = eta * (f ? f.gx : 0), dy = eta * (f ? f.gy : 0);
          const bx = { x0: box.x0 - Math.abs(dx), y0: box.y0 - Math.abs(dy), x1: box.x1 + Math.abs(dx), y1: box.y1 + Math.abs(dy) };
          if (!z.boxes.some((zb) => overlaps(zb, bx))) continue;
          const mv = (list) => (eta ? list.map((pp) => pp.map(([x, y]) => [x + dx, y + dy])) : list);
          const s1 = moved(clipInto(mv(pieces), z), dx, dy);
          const s2 = moved(clipInto(mv(allPocket), z), dx, dy);
          if (s1.area <= 1e-12 && s2.area <= 1e-12) continue;
          if (z.pool) touched.add(z.pool);
          const area = s1.area + s2.area;
          subArea += area;
          // Η άνωση είναι αντίθετη στη βαρύτητα, όποια κατεύθυνση κι αν έχει. Μια λεπτή
          // γραμμή εκτοπίζει μόνο όσο υγρό αντιστοιχεί στο πραγματικό της πάχος, ενώ ο
          // αέρας μέσα σε ένα κοίλο σώμα έχει όλο το πάχος του σώματος.
          if (apply) {
            for (const [s, t] of [[s1, tSolid], [s2, tFull]]) {
              if (s.area <= 1e-12) continue;
              const lift = z.mat.density * s.area * t;
              b.addForceAtPoint({ x: -lift * this.gravity.x, y: -lift * this.gravity.y }, { x: s.mx / s.area, y: s.my / s.area }, true);
              this.note(b, 'buoy', 'buoy', -lift * this.gravity.x, -lift * this.gravity.y, s.mx / s.area, s.my / s.area);
            }
          }
          if (z.pool) z.D += (s1.area * tSolid + s2.area * tFull) / z.t;
          // Αντίσταση του υγρού. Ένα μέρος εξαρτάται από το πόσο πηχτό είναι το υγρό
          // και ένα από την πυκνότητά του, όπως στον αέρα.
          if (apply) {
            const R = Math.sqrt(area / Math.PI);
            const v = b.linvel();
            const speed = Math.hypot(v.x, v.y);
            const frac = Math.min(area / totalArea, 1);
            linK += 6 * Math.PI * z.mat.viscosity * R
              + 0.5 * z.mat.density * DRAG_COEFFICIENT * o.spec.charWidth * frac * tSolid * speed;
            angK += frac * (1 + 40 * Math.min(z.mat.viscosity, 20));
            // Ένα σώμα που ανεβοκατεβαίνει στην επιφάνεια φτιάχνει κύματα, που παίρνουν
            // μαζί τους την ενέργειά του. Έτσι ηρεμεί μετά από λίγες ταλαντώσεις.
            if (z.pool) {
              const L = Math.max(o.spec.charWidth, 0.005);
              const wk = 0.5 * z.mat.density * (s1.area * tSolid + s2.area * tFull) * Math.sqrt(gmag / L);
              waveK += wk;
              // Η άνωση υπολογίζεται στη θέση της αρχής του βήματος. Για ένα ελαφρύ σώμα με
              // φαρδιά ίσαλο, όπως μια άδεια βάρκα, αυτό του δίνει λίγη ενέργεια σε κάθε βήμα
              // και η αναπήδηση μεγαλώνει. Μια απόσβεση ίση με τη σκληρότητα της άνωσης επί
              // το βήμα κάνει τον υπολογισμό σαν να γινόταν στο τέλος του βήματος.
              const ws = -(z.pool.S + z.pool.shift);
              if (wmin < ws && wmax > ws) {
                const tw = pockets.length ? tFull : tSolid, B = ub - ua;
                stiffK += z.mat.density * gmag * tw * B * this.dt;
                // Το ίδιο ισχύει για το λίκνισμα. Η ροπή της άνωσης έχει σκληρότητα ρ·g·t·B³/12,
                // όπου B το πλάτος της ισάλου, και χωρίς αυτή τη διόρθωση ένας ελαφρύς φελλός
                // κερδίζει σε κάθε λίκνισμα όση ενέργεια χάνει και δεν ηρεμεί ποτέ. Ένα σώμα
                // που λικνίζεται φτιάχνει και κύματα με τις δύο πλευρές του, που παίρνουν την
                // ενέργειά του, όπως στο ανεβοκατέβασμα, με μέσο τετράγωνο απόστασης B²/12.
                angStiff += z.mat.density * gmag * tw * (B ** 3 / 12) * this.dt;
                angWave += (wk * B * B) / 12;
              }
            }
          }
        }

        // Ένα σώμα που περνά την επιφάνεια τη σπρώχνει και φτιάχνει κύματα.
        if (apply && !measure && f) {
          const v = b.linvel();
          const vg = v.x * f.gx + v.y * f.gy;
          for (const p of touched) {
            if (!p.wave) continue;
            const ws = -(p.S + p.shift);
            if (wmin < ws && wmax > ws) p.wave.forcing.push({ ua, ub, vg });
          }
        }

        // Το υγρό μέσα στις κοιλότητες.
        if (pockets.length && f) {
          let st = this.pocketState.get(b);
          if (!st || st.length !== pockets.length) {
            st = pockets.map(() => ({ vin: 0, mat: null, pool: null }));
            this.pocketState.set(b, st);
          }
          pockets.forEach((pk, k) => {
            const s = st[k];
            const parts = pocketParts[k];
            // Ο χώρος της κοιλότητας δεν ζωγραφίζεται ως νερό της λεκάνης. Μέσα φαίνεται
            // μόνο το δικό της νερό, και πάνω από αυτό αέρας.
            if (!measure) this.pocketAreas.push(...parts);
            const A = tf(pk.a), B = tf(pk.b);
            const wa = A[0] * f.gx + A[1] * f.gy, wb = B[0] * f.gx + B[1] * f.gy;
            const low = wa > wb ? A : B;
            const wLow = Math.max(wa, wb), wTop = Math.min(wa, wb);
            let pool = null;
            for (const z of zones) if (z.pool && poolContains(z.pool, low[0], low[1])) { pool = z.pool; break; }
            if (apply) {
              if (pool) {
                if (s.pool && s.pool !== pool && s.vin > 0) {
                  s.pool.W = Math.max(0, s.pool.W - (s.vin * tFull) / s.pool.t);
                  pool.W += (s.vin * tFull) / pool.t;
                }
                s.pool = pool;
                s.mat = zoneOfPool.get(pool).mat;
                // Το υγρό μπαίνει από το χαμηλό σημείο και ανεβαίνει έως τη στάθμη έξω,
                // αλλά όχι πάνω από το ψηλότερο σημείο του ανοίγματος.
                const ws = -(pool.S + pool.shift);
                const target = areaBelow(parts, f, Math.max(ws, wTop));
                s.vin += (target - s.vin) * (1 - Math.exp(-this.dt / 0.25));
              } else if (s.vin > 0) {
                const cap = areaBelow(parts, f, wLow);
                if (s.vin > cap) {
                  // Χύνεται από το άνοιγμα. Αν το σώμα είναι μέσα στη λεκάνη, το υγρό
                  // ξαναπέφτει σε αυτήν, αλλιώς χάνεται.
                  const spill = s.vin - cap;
                  s.vin = cap;
                  if (s.pool && !touched.has(s.pool)) s.pool.W = Math.max(0, s.pool.W - (spill * tFull) / s.pool.t);
                }
              }
            }
            if (s.vin <= 1e-12) return;
            if (s.pool && zoneOfPool.has(s.pool)) zoneOfPool.get(s.pool).D -= (s.vin * tFull) / s.pool.t;
            // Το υγρό μέσα κάθεται στον πάτο της κοιλότητας.
            let lo = Infinity, hi = -Infinity;
            for (const part of parts) {
              for (const [x, y] of part) {
                const w = x * f.gx + y * f.gy;
                if (w < lo) lo = w;
                if (w > hi) hi = w;
              }
            }
            for (let it = 0; it < 30; it++) {
              const m = (lo + hi) / 2;
              if (areaBelow(parts, f, m) > s.vin) lo = m; else hi = m;
            }
            const inner = parts.map((part) => halfClip(part, f, (lo + hi) / 2)).filter((p) => p.length >= 3);
            const mat = s.mat;
            if (!mat) return;
            if (!measure) this.innerWater.push({ parts: inner, color: mat.color });
            if (apply) {
              let a = 0, mx = 0, my = 0;
              for (const p of inner) {
                const ac = areaCentroid(p);
                a += ac.area; mx += ac.cx * ac.area; my += ac.cy * ac.area;
              }
              if (a > 1e-12) {
                const m = mat.density * s.vin * tFull;
                b.addForceAtPoint({ x: m * this.gravity.x, y: m * this.gravity.y }, { x: mx / a, y: my / a }, true);
                this.note(b, 'inner', 'inner', m * this.gravity.x, m * this.gravity.y, mx / a, my / a);
              }
            }
          });
        }

        if (!apply || subArea <= 0) continue;
        this.wet.add(b);
        // Και χωρίς απώλειες το υγρό φρενάρει όπως πάντα. Χωρίς αντίσταση και κύματα, η
        // άνωση έδινε στα σώματα όλο και περισσότερη ενέργεια και τα πετούσε ως 6 m έξω από
        // το νερό, κάτι που δεν μοιάζει με κανέναν κόσμο, ούτε ιδανικό.
        // Η αντίσταση εφαρμόζεται απευθείας στην ταχύτητα. Έτσι δεν μπορεί ποτέ
        // να γυρίσει ανάποδα την κίνηση, όσο πηχτό κι αν είναι το υγρό.
        const m = Math.max(b.mass(), 1e-9);
        const fv = Math.exp((-linK / m) * this.dt);
        const v = b.linvel();
        let vx = v.x * fv, vy = v.y * fv;
        if (waveK + stiffK > 0 && f) {
          const vg = vx * f.gx + vy * f.gy;
          const cut = vg * (1 - Math.exp((-(waveK + stiffK) / m) * this.dt));
          vx -= cut * f.gx;
          vy -= cut * f.gy;
        }
        b.setLinvel({ x: vx, y: vy }, true);
        const Ib = b.principalInertia();
        const angRate = angK + (Ib > 0 ? (angWave + angStiff) / Ib : 0);
        const w0 = b.angvel(), w1 = w0 * Math.exp(-angRate * this.dt);
        b.setAngvel(w1, true);
        if (this.energyOn) {
          this.heatSrc.water += 0.5 * m * (v.x * v.x + v.y * v.y - vx * vx - vy * vy)
            + 0.5 * b.principalInertia() * (w0 * w0 - w1 * w1);
        }
        if (this.watch) {
          const c = b.worldCom();
          this.note(b, 'drag', 'drag', (m * (vx - v.x)) / this.dt, (m * (vy - v.y)) / this.dt, c.x, c.y);
        }
      }
      for (const z of zones) if (z.pool) z.pool.D = Math.max(z.D, 0);
    };
    relevel(false);
    // Ο βυθισμένος όγκος μετριέται στις θέσεις αυτού του βήματος πριν βγει η στάθμη.
    // Με τις θέσεις του προηγούμενου βήματος, η στάθμη θα αργούσε λίγο και θα
    // έδινε σε κάθε ταλάντωση λίγη ενέργεια, οπότε ένα σώμα δεν θα ηρεμούσε ποτέ.
    if (bodies.length && zones.some((z) => z.pool)) {
      pass(false, true);
      relevel(apply);
    }
    pass(apply, false);
    if (apply && f) for (const z of zones) if (z.pool) stepWave(z.pool, gm, this.dt);
  }

  // Η στάθμη των υγρών την ώρα που ο κόσμος δεν κινείται.
  settleLiquids(objects) {
    const bodies = [], liquids = [];
    for (const o of objects) {
      if (o.spec.kind === 'liquid') liquids.push(o);
      else if (!o.spec.fixed) bodies.push(o);
    }
    if (this.twin) this.liquidsByWorld(bodies, liquids, false);
    else this.applyLiquids(bodies, liquids, false);
  }

  step(objects) {
    const bodies = [], liquids = [];
    for (const o of objects) {
      if (o.spec.kind === 'liquid') liquids.push(o);
      else if (!o.spec.fixed) bodies.push(o);
    }
    // Τα σώματα που δείχνουν τις δυνάμεις τους. Ένα σώμα που κοιμάται κρατά τις
    // τελευταίες, αφού δεν αλλάζει τίποτα πάνω του.
    const watched = bodies.filter((o) => (o.spec.showForces || o.spec.showTemp || this.energyOn) && !o.body.isSleeping());
    this.watch = watched.length ? new Map(watched.map((o) => [o.body, new Map()])) : null;
    // Ένα σώμα που ηρεμεί κρατά τις δυνάμεις που το κρατούν ακίνητο, όχι όμως όσες
    // ασκούνται μόνο όταν κινείται ή όταν το κρατά κάποιος, όπως ο αέρας και το Χέρι.
    for (const o of bodies) {
      if (!o.body.isSleeping()) continue;
      const rec = this.forceRec.get(o.body);
      if (!rec) continue;
      for (const [key, r] of rec) if (r.kind === 'hand' || r.kind === 'air' || r.kind === 'drag') rec.delete(key);
    }
    this.wet = new Set();
    if (this.twin) {
      const [dA, dB] = this.splitB(bodies);
      this.applyDrag(dA);
      this.inWorldB(() => this.applyDrag(dB));
      // Η μηχανή δίνει σε όλα τα σώματα τη βαρύτητα του Α. Τα σώματα του Β παίρνουν
      // επιπλέον τη διαφορά, οπότε νιώθουν ακριβώς τη βαρύτητα του δικού τους κόσμου.
      const gA = this.gravity, gB = this.twin.gravity;
      for (const o of dB) {
        const m = o.body.mass();
        o.body.addForce({ x: m * (gB.x - gA.x), y: m * (gB.y - gA.y) }, false);
      }
      this.liquidsByWorld(bodies, liquids, true);
    } else {
      this.applyDrag(bodies);
      this.applyLiquids(bodies, liquids);
    }
    this.applyRolling(bodies);
    this.applySprings();
    this.applyPulleyRopes();
    this.applyAxles();
    this.applyGrab();
    this.applyGears(objects);
    let v0 = null;
    if (this.watch) {
      v0 = new Map();
      for (const o of watched) {
        const b = o.body, m = b.mass(), c = b.worldCom();
        const gw = this.gOf(b);
        this.note(b, 'weight', 'weight', m * gw.x, m * gw.y, c.x, c.y);
        v0.set(b, b.linvel());
      }
    }
    const soft = [];
    for (const o of bodies) {
      if (!deforms(o.spec) || o.body.isSleeping() || this.freeOf(o.body)) continue;
      const b = o.body, v = b.linvel(), w = b.angvel();
      soft.push({ o, v0: v, k0: 0.5 * b.mass() * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w });
    }
    // Η κίνηση όλων των σωμάτων πριν από το βήμα, για να φανεί πόση ενέργεια πέρασε από
    // ένα σώμα που χτύπησε σε όσα άγγιξε.
    let before = null;
    if (soft.length) {
      before = new Map();
      for (const o of bodies) {
        const b = o.body, v = b.linvel(), w = b.angvel();
        before.set(b.handle, { v0: v, k0: 0.5 * b.mass() * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w });
      }
    }
    this.applySurfaces(bodies);
    const ideal = this.lossless || (this.twin && this.twin.lossless) ? this.energyBefore(bodies) : null;
    this.world.step();
    if (ideal) this.keepEnergy(ideal);
    if (soft.length) this.findImpacts(soft, before);
    if (this.pendingWork.length) this.finishWork();
    if (this.watch) this.finishForces(watched, v0);
  }

  // Γρανάζια που κουμπώνουν. Δύο γρανάζια με το ίδιο βήμα δοντιών, που τα κέντρα τους
  // απέχουν όσο το άθροισμα των ακτίνων τους, κινούνται μαζί: η περιφέρειά τους έχει την
  // ίδια ταχύτητα και γυρίζουν αντίθετα, R1·ω1 + R2·ω2 = 0. Ο κανόνας κρατά και τη
  // γωνία τους, ώστε τα δόντια να μένουν το ένα ανάμεσα στα άλλα. Χωρίς αυτόν, οι
  // συγκρούσεις των δοντιών μόνες τους έδιναν ενέργεια στο βαρύτερο γρανάζι, που
  // έφευγε πιο γρήγορα από τον κινητήρα. Ένα ακίνητο γρανάζι κρατά ακίνητο και το άλλο.
  applyGears(objects) {
    const gears = objects.filter((o) => o.spec.gear && o.body && !o.body.still);
    if (gears.length < 2) { this.gearLinks.clear(); return; }
    // Η γωνία κάθε γραναζιού χωρίς το άλμα από π σε -π.
    const angle = (b) => {
      const a = b.rotation();
      let st = this.gearAngle.get(b);
      if (!st) { st = { last: a, total: a }; this.gearAngle.set(b, st); }
      let d = a - st.last;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      st.total += d;
      st.last = a;
      return st.total;
    };
    const links = [];
    const seen = new Set();
    for (let i = 0; i < gears.length; i++) {
      for (let k = i + 1; k < gears.length; k++) {
        const A = gears[i], B = gears[k];
        const GA = A.spec.gear, GB = B.spec.gear;
        if (Math.abs(GA.pitch - GB.pitch) > 0.01 * GA.pitch) continue;
        const pa = A.body.translation(), pb = B.body.translation();
        const d = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        if (Math.abs(d - (GA.R + GB.R)) > 0.2 * GA.pitch) continue;
        const key = `${A.spec.id}-${B.spec.id}`;
        seen.add(key);
        const ta = angle(A.body), tb = angle(B.body);
        let link = this.gearLinks.get(key);
        if (!link) { link = { ref: GA.R * ta + GB.R * tb }; this.gearLinks.set(key, link); }
        const inv = (o) => (o.body.isDynamic() && !o.spec.fixed ? 1 / Math.max(o.body.principalInertia(), 1e-12) : 0);
        links.push({ A, B, ra: GA.R, rb: GB.R, ia: inv(A), ib: inv(B), err: GA.R * ta + GB.R * tb - link.ref });
      }
    }
    for (const key of [...this.gearLinks.keys()]) if (!seen.has(key)) this.gearLinks.delete(key);
    for (let it = 0; it < 6; it++) {
      for (const l of links) {
        const den = l.ra * l.ra * l.ia + l.rb * l.rb * l.ib;
        if (den <= 0) continue;
        const wa = l.A.body.angvel(), wb = l.B.body.angvel();
        const c = l.ra * wa + l.rb * wb + (0.2 * l.err) / this.dt;
        const lam = -c / den;
        if (l.ia) l.A.body.setAngvel(wa + l.ra * lam * l.ia, true);
        if (l.ib) l.B.body.setAngvel(wb + l.rb * lam * l.ib, true);
      }
    }
  }

  // Αντίσταση κύλισης. Όταν ένα σώμα που γυρίζει ακουμπά κάτι, μια ροπή αντίθετη στην
  // περιστροφή του το φρενάρει. Είναι ίση με το άθροισμα των δύο συντελεστών επί τη
  // δύναμη που το πιέζει πάνω στην επιφάνεια επί την ακτίνα του. Η δύναμη αυτή βγαίνει
  // από τις ωθήσεις των επαφών στο προηγούμενο βήμα. Η ροπή μπορεί μόνο να σταματήσει
  // την περιστροφή, ποτέ να την αντιστρέψει. Μέσω της τριβής φρενάρει και την κύλιση.
  applyRolling(bodies) {
    for (const o of bodies) {
      const b = o.body;
      const w = b.angvel();
      if (Math.abs(w) < 1e-4 || this.freeOf(b)) continue;
      const R = o.spec.kind === 'circle' ? o.spec.r : o.spec.radius * 0.5;
      let torque = 0;
      for (let i = 0; i < b.numColliders(); i++) {
        const col = b.collider(i);
        const own = this.rolling.get(col.handle) ?? 0;
        this.world.contactPairsWith(col, (other) => {
          const coef = own + (this.rolling.get(other.handle) ?? 0);
          if (coef <= 0) return;
          this.world.contactPair(col, other, (m) => {
            let impulse = 0;
            for (let k = 0; k < m.numContacts(); k++) impulse += m.contactImpulse(k);
            torque += coef * (impulse / this.dt) * R;
          });
        });
      }
      if (torque <= 0) continue;
      const inertia = b.principalInertia();
      if (!(inertia > 0)) continue;
      const dw = Math.min(Math.abs(w), (torque * this.dt) / inertia);
      const w1 = w - Math.sign(w) * dw;
      b.setAngvel(w1, true);
      if (this.energyOn) this.heatSrc.rolling += 0.5 * inertia * (w * w - w1 * w1);
    }
  }

  // Το Χέρι κρατά ένα σώμα από ένα σημείο του. Ένα ελατήριο με απόσβεση τραβά το
  // σημείο προς τον δείκτη. Η δύναμη είναι ανάλογη της μάζας, οπότε κάθε σώμα ακολουθεί
  // το ίδιο πρόθυμα.
  //
  // Το Χέρι δεν κρατά από μόνο του το βάρος. Αρχικά το κρατούσε, και ένα σώμα που το
  // σέρναμε οριζόντια στο πάτωμα δεν πατούσε πια πάνω του, οπότε η τριβή σχεδόν χανόταν
  // και έπρεπε να τραβάμε λοξά προς τα κάτω για να φανεί. Τώρα, στη διεύθυνση της
  // βαρύτητας, ο δείκτης έχει ένα περιθώριο, g.dead, λίγα pixel πάνω και κάτω από το
  // σημείο, όπου το Χέρι μόνο τραβά στο πλάι. Ένα σώμα που σέρνεται οριζόντια πατά με
  // όλο του το βάρος και η τριβή είναι η κανονική. Για να σηκωθεί, ο δείκτης ανεβαίνει
  // πάνω από το περιθώριο, και τότε το σώμα κρέμεται λίγο πιο κάτω από τον δείκτη, όπως
  // κρέμεται κάτι βαρύ από το χέρι.
  applyGrab() {
    const g = this.grab;
    if (!g) return;
    const b = g.body;
    const pos = b.translation(), a = b.rotation();
    const c = Math.cos(a), s = Math.sin(a);
    const px = pos.x + g.local[0] * c - g.local[1] * s;
    const py = pos.y + g.local[0] * s + g.local[1] * c;
    const com = b.worldCom ? b.worldCom() : pos;
    const v = b.linvel(), w = b.angvel();
    const vx = v.x - w * (py - com.y), vy = v.y + w * (px - com.x);
    const m = b.mass(), k = 14;
    let ex = g.target.x - px, ey = g.target.y - py;
    const gg = this.gOf(b);
    const G = Math.hypot(gg.x, gg.y);
    if (G > 0 && g.dead > 0) {
      // Το κομμάτι της απόστασης κατά τη βαρύτητα, μείον το περιθώριο.
      const ux = gg.x / G, uy = gg.y / G;
      const along = ex * ux + ey * uy;
      const kept = Math.sign(along) * Math.max(0, Math.abs(along) - g.dead);
      ex += (kept - along) * ux;
      ey += (kept - along) * uy;
    }
    let fx = m * (k * k * ex - 2 * k * vx);
    let fy = m * (k * k * ey - 2 * k * vy);
    const f = Math.hypot(fx, fy), max = m * 150;
    if (f > max) { fx *= max / f; fy *= max / f; }
    b.addForceAtPoint({ x: fx, y: fy }, { x: px, y: py }, true);
    this.note(b, 'hand', 'hand', fx, fy, px, py);
    if (this.energyOn) {
      const dw = 0.5 * b.principalInertia() * w * w * (0.97 * 0.97 - 1);
      this.workIn += dw;
      this.workBy.hand += dw;
    }
    b.setAngvel(w * 0.97, true);
  }

  placeAt(body, pose) {
    this.eRef.delete(body);
    body.setTranslation({ x: pose.x, y: pose.y }, true);
    body.setRotation(pose.a, true);
    body.setLinvel({ x: 0, y: 0 }, true);
    body.setAngvel(0, true);
    body.resetForces(true);
    body.resetTorques(true);
  }
}
