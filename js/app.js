// PhySketch Lab, πρωτότυπο του κόσμου της Κίνησης. Μέχρι την έκδοση 0.2 alpha λεγόταν
// Physketch. Το όνομα αυτό μένει στα αρχεία σκηνής, app: 'Physketch', στα κλειδιά της
// αποθήκευσης physketch.* και στα ονόματα των αρχείων, ώστε να ανοίγουν οι παλιές σκηνές.
import { t, setLang, applyStrings, lang } from './i18n.js';
import {
  MATERIALS, CUSTOM, LIQUIDS, CUSTOM_LIQUID, CUSTOM_COLORS, MATERIAL_BY_ID, snapshotMaterial, deforms,
  DENSITY_MIN, DENSITY_MAX, FRICTION_MAX, VISCOSITY_MIN, VISCOSITY_MAX,
  WORLD_WIDTH_M, WORLD_MIN_M, WORLD_MAX_M, WORLD_STOPS, thicknessFor,
  GROUNDS, ROLLING_MIN, ROLLING_MAX,
  GRAVITIES, GRAVITY_MAX, AIRS, WIND_MAX, WIND_WORDS, TIME_STOPS, TIME_MIN, TIME_MAX,
} from './materials.js';
import { initPhysics, Physics, STEP, worldPieces } from './physics.js';
import { pourLiquid, poolContains, poolDrawSurface, blockSide, blockBottom, poolQuads, gravityFrame, waveAt } from './pour.js';
import { makeSprite, makeLiquidSprite, makePaper, crayonStroke, rgba, drawPin } from './crayon.js';
import {
  dist, pathLength, resample, smooth, simplify, decompose, centroid, signedArea, bbox,
  pointInPolygon, distToPolyline, ellipsePoints, seeded, convexHull,
} from './geometry.js';
import { inApp, saveText, saveBlob, startupScene, onSceneFile, initHost, PUBLIC_URL } from './host.js';
import { EXAMPLES } from './examples.js';
import { initGuide, offerGuide } from './guide.js';

const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');

// Η έκδοση της εφαρμογής. Την αλλάζει μόνο ο δημιουργός, όταν το αποφασίσει, και
// φαίνεται στα Σχετικά.
const APP_VERSION = '0.3 alpha';
const APP_YEAR = 2026;
const APP_REPO = 'https://github.com/jslafas/PhySketch-Lab';

const LINE_WIDTH_PX = 7;      // πάχος γραμμής κηρομπογιάς στην οθόνη
const MIN_AREA_PX = 150;      // μικρότερα κλειστά σχήματα γίνονται γραμμές
const ROOM_W = WORLD_WIDTH_M; // πλάτος της περιοχής που δείχνει η κάμερα στην αρχή

// Ο κόσμος είναι σταθερός. Το δάπεδο βρίσκεται στο y = 0 και ο άξονας y δείχνει προς
// τα κάτω, άρα ό,τι είναι πάνω από το δάπεδο έχει αρνητικό y. Η κλίμακα είναι μόνο
// η απόσταση της κάμερας: πόσα μέτρα πλάτος χωρούν στην οθόνη.
const state = {
  tool: 'crayon',
  shape: 'rect',
  gearTeeth: 12,             // δόντια του επόμενου γραναζιού
  join: 'pin',               // pin, rope, spring ή meter, η επιλογή της Σύνδεσης
  stopwatch: false,          // το χρονόμετρο πάνω στο φύλλο
  energy: false,             // οι ράβδοι ενέργειας πάνω στο φύλλο
  kind: 'solid',             // solid ή liquid, η καρτέλα της παλέτας
  material: 'wood',          // επιλεγμένο στερεό
  liquid: 'water',           // επιλεγμένο υγρό
  fixed: false,
  sim: 'edit',               // edit, running ή paused
  W: 0, H: 0, dpr: 1, floorPx: 0,
  viewW: WORLD_WIDTH_M,      // πόσα μέτρα πλάτος δείχνει η οθόνη
  ppm: 100,                  // pixel ανά μέτρο, προκύπτει από το viewW
  camX: ROOM_W / 2,          // ποιο σημείο του κόσμου βρίσκεται στη μέση της οθόνης
  viewY: 0,                  // πόσα μέτρα έχει ανέβει η κάμερα πάνω από το δάπεδο
  paper: null,
  ground: null,
  drag: null,
  pointerId: null,
  toastUntil: 0,
  walls: null,               // { x0, x1 } όταν υπάρχουν τοίχοι, αλλιώς null
  pinch: null,               // δύο δάχτυλα πάνω στην οθόνη
  groundId: 'groundWood',    // το υλικό του δαπέδου
  gravityId: 'gEarth',       // η βαρύτητα
  airId: 'airNormal',        // ο αέρας
  wind: 0,                   // ο άνεμος σε m/s, θετικός προς τα δεξιά
  losses: true,              // αν ο κόσμος έχει απώλειες ενέργειας, μόνο στην Ε΄ και ΣΤ΄
  extremes: false,           // αν η κίνηση σταματά μόνη της στο ψηλότερο και στο χαμηλότερο σημείο
  worldEdit: 'A',            // με Δίδυμο κόσμο, ποιου κόσμου τις ρυθμίσεις αλλάζουμε
  twinVarCount: null,        // πόσες μεταβλητές έχουν αλλάξει, για την υπενθύμιση
  timeScale: 1,              // πόσες φορές πιο γρήγορα κυλά ο χρόνος
  marks: [],                 // τα βελάκια για σώματα έξω από το πλάνο
  selected: null,            // το σώμα που έπιασε τελευταίο το Χέρι, με λαβή περιστροφής
  panSliders: false,         // αν φαίνονται τα ρυθμιστικά μετακίνησης
  level: 'big',              // small, middle ή big, τα τρία επίπεδα ηλικίας
  predictions: [],           // οι προβλέψεις, γραμμές ή σημεία σε μέτρα
  twin: null,                // ο δίδυμος κόσμος: { x, dx }, το σύνορο και η απόσταση των δύο
};

// Τα τρία επίπεδα. Η φυσική του κόσμου είναι ίδια σε όλα. Αλλάζει μόνο τι βλέπει και
// τι διαβάζει το παιδί. Οι Μικροί, νηπιαγωγείο έως Β΄, δεν βλέπουν αριθμούς ούτε τις
// ρυθμίσεις του κόσμου, και τα βέλη δεν έχουν λέξεις. Οι Μεσαίοι, Γ΄ και Δ΄, βλέπουν
// λέξεις αντί για αριθμούς με μονάδες. Οι Μεγάλοι, Ε΄ και ΣΤ΄, βλέπουν τα πάντα.
const LEVELS = ['small', 'middle', 'big'];
const isBig = () => state.level === 'big';
const isSmall = () => state.level === 'small';

let physics;
const objects = [];
const undoStack = [];
const redoStack = [];
let nextId = 1;

const currentMaterial = () => (state.kind === 'liquid' ? state.liquid : state.material);
const isLiquid = (o) => o.spec.kind === 'liquid';

// Μετατροπές ανάμεσα σε οθόνη και κόσμο. Οι θέσεις του σχεδίου κρατιούνται σε pixel
// του κόσμου, δηλαδή σε μέτρα επί ppm, με αρχή την ίδια με τον κόσμο.
const originX = () => state.W / 2 - state.camX * state.ppm;
const originY = () => state.floorPx + state.viewY * state.ppm;
const screenToWorldPx = (sx, sy) => [sx - originX(), sy - originY()];
const worldToScreen = (x, y) => [originX() + x * state.ppm, originY() + y * state.ppm];

// Η πιο μακρινή απόσταση ενός σημείου του σχήματος από το κέντρο του σώματος.
function boundRadius(spec) {
  if (spec.kind === 'circle') return spec.r;
  let m = 0;
  for (const [x, y] of spec.points) m = Math.max(m, Math.hypot(x, y));
  return m + (spec.lineR || 0);
}

function shapeInPx(spec) {
  const k = state.ppm;
  if (spec.kind === 'circle') return { kind: 'circle', r: spec.r * k };
  const points = spec.points.map(([x, y]) => [x * k, y * k]);
  if (spec.kind === 'line') return { kind: 'line', points, width: spec.lineR * 2 * k };
  return { kind: 'poly', points };
}

function buildSprite(obj) {
  const s = obj.spec;
  if (s.kind === 'liquid') {
    obj.sprite = makeLiquidSprite(shapeInPx(s).points, s.mat.color, s.seed);
  } else {
    obj.sprite = makeSprite(shapeInPx(s), s.mat.color, s.fixed, s.seed, s.mat.outline);
  }
  obj.sprite.ppm = state.ppm;
}

function rebuildSprites() {
  for (const o of objects) buildSprite(o);
}

// Πρόσθεση και αφαίρεση αντικειμένων

function addObject(spec, pose, index = objects.length) {
  const body = physics.createBody(spec, pose);
  if (!body) return null;
  const obj = { spec, body, home: { ...pose } };
  buildSprite(obj);
  objects.splice(index, 0, obj);
  updateUi();
  return obj;
}

function reviveObject(obj, pose, index) {
  obj.body = physics.createBody(obj.spec, pose);
  buildSprite(obj);
  objects.splice(Math.min(index, objects.length), 0, obj);
}

function poseOf(obj) {
  const p = obj.body.translation();
  return { x: p.x, y: p.y, a: obj.body.rotation() };
}

function detachObject(obj) {
  const index = objects.indexOf(obj);
  if (index < 0) return null;
  const pose = poseOf(obj);
  if (physics.grab && physics.grab.body === obj.body) physics.grab = null;
  // Οι συνδέσεις του φεύγουν μαζί του και επιστρέφουν μαζί του με την αναίρεση.
  const removedJoints = jointsOf(obj).map((j) => detachJoint(j)).filter(Boolean);
  physics.removeBody(obj.body);
  objects.splice(index, 1);
  // Αν ήταν ανοιχτός ο πίνακάς του, κλείνει χωρίς να καταγραφεί τίποτα.
  if (panelObj === obj) {
    pendingEdit = null;
    panelObj = null;
    $('objPanel').hidden = true;
  }
  return { obj, pose, index, joints: removedJoints };
}

function record(action) {
  undoStack.push(action);
  redoStack.length = 0;
  updateUi();
}

function undo() {
  const a = undoStack.pop();
  if (!a) return;
  if (a.type === 'add') {
    detachObject(a.obj);
  } else if (a.type === 'group') {
    for (const o of [...a.objs].reverse()) detachObject(o);
  } else if (a.type === 'predict') {
    state.predictions = state.predictions.filter((s) => s !== a.stroke);
  } else if (a.type === 'remove') {
    for (const it of [...a.items].reverse()) {
      if (it.prediction) state.predictions.splice(Math.min(it.pindex, state.predictions.length), 0, it.prediction);
    }
    for (const it of [...a.items].reverse()) if (it.obj) reviveObject(it.obj, it.pose, it.index);
    const back = a.items.flatMap((it) => (it.joint ? [it] : it.joints || [])).sort((x, y) => x.index - y.index);
    for (const it of back) attachJoint(it.joint, it.index);
  } else if (a.type === 'addJoint') {
    detachJoint(a.joint);
  } else if (a.type === 'jointEdit') {
    applyJointProps(a.joint, a.before);
  } else if (a.type === 'move') {
    physics.placeAt(a.obj.body, a.from);
    if (a.homeToo) a.obj.home = { ...a.from };
    syncWorldPins(a.obj);
  } else if (a.type === 'edit') {
    applyProps(a.obj, a.before);
  } else if (a.type === 'scene') {
    undoScene(a, true);
  } else if (a.type === 'world') {
    applyWorldSnap(a.before);
  }
  redoStack.push(a);
  updateUi();
}

function redo() {
  const a = redoStack.pop();
  if (!a) return;
  if (a.type === 'add') {
    reviveObject(a.obj, a.obj.home, objects.length);
    for (const j of a.joints || []) attachJoint(j);
  } else if (a.type === 'group') {
    for (const o of a.objs) reviveObject(o, o.home, objects.length);
    for (const j of a.joints) attachJoint(j);
  } else if (a.type === 'predict') {
    state.predictions.push(a.stroke);
  } else if (a.type === 'remove') {
    a.items = a.items.map((it) => {
      if (it.prediction) return removePrediction(it.prediction);
      return it.joint ? detachJoint(it.joint) : detachObject(it.obj);
    }).filter(Boolean);
  } else if (a.type === 'addJoint') {
    attachJoint(a.joint);
  } else if (a.type === 'jointEdit') {
    applyJointProps(a.joint, a.after);
  } else if (a.type === 'move') {
    physics.placeAt(a.obj.body, a.to);
    if (a.homeToo) a.obj.home = { ...a.to };
    syncWorldPins(a.obj);
  } else if (a.type === 'edit') {
    applyProps(a.obj, a.after);
  } else if (a.type === 'scene') {
    undoScene(a, false);
  } else if (a.type === 'world') {
    applyWorldSnap(a.after);
  }
  undoStack.push(a);
  updateUi();
}

// Μικρό μήνυμα στο κέντρο του φύλλου, για λίγα δευτερόλεπτα.
let toastTimer = 0;
function toast(key) {
  const hint = document.getElementById('hint');
  hint.dataset.i18n = key;
  hint.textContent = t(key);
  // Ένα μεγάλο μήνυμα μένει περισσότερο, ώστε να προλαβαίνει κανείς να το διαβάσει.
  const ms = Math.min(Math.max(2600, hint.textContent.length * 55), 8000);
  state.toastUntil = performance.now() + ms;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    updateUi();
    // Με σώματα στο φύλλο το μήνυμα σβήνει σιγά σιγά, οπότε το αρχικό κείμενο
    // επιστρέφει αφού χαθεί, για να μη φανεί για μια στιγμή.
    const reset = () => { hint.dataset.i18n = 'hintStart'; hint.textContent = t('hintStart'); };
    if (!objects.length) reset();
    else toastTimer = setTimeout(() => { if (performance.now() > state.toastUntil) reset(); }, 900);
  }, ms + 100);
  updateUi();
}

// Από το σχέδιο στο σώμα

function toMeters(pts, origin) {
  const k = state.ppm;
  return pts.map(([x, y]) => [(x - origin[0]) / k, (y - origin[1]) / k]);
}

function makeSpec(kind, data) {
  const id = currentMaterial();
  const spec = {
    id: nextId++,
    seed: Math.floor(Math.random() * 1e9),
    kind,
    material: id,
    mat: snapshotMaterial(id),
    fixed: kind === 'liquid' ? true : state.fixed,
    thickness: thicknessFor(state.viewW),
    ...data,
  };
  spec.radius = boundRadius(spec);
  return spec;
}

function createFromSpec(spec, originPx) {
  const pose = { x: originPx[0] / state.ppm, y: originPx[1] / state.ppm, a: 0 };
  const obj = addObject(spec, pose);
  if (!obj) return;
  if (isLiquid(obj)) {
    pourLiquids();
    if (obj.pools) {
      // Αν δεν βρέθηκε δοχείο, το υγρό χύνεται όλο και δεν μένει τίποτα.
      const kept = obj.pools.reduce((a, p) => a + p.W0, 0);
      if (kept < 0.02 * obj.pourArea) {
        detachObject(obj);
        pourLiquids();
        // Αν από κάτω υπάρχει ένα κινητό σώμα, μάλλον είναι ένα δοχείο που δεν έγινε
        // ακίνητο. Το μήνυμα το λέει, αντί να ζητά να ζωγραφιστεί δοχείο.
        toast(movableBelow(spec, pose) ? 'liquidMovable' : 'liquidSpilled');
        return;
      }
      if (obj.pourLost > 0.05 * obj.pourArea) toast('liquidOverflow');
    }
  }
  record({ type: 'add', obj });
}

// Ροή των υγρών
//
// Ένα υγρό που ζωγραφίζεται πέφτει και γεμίζει το δοχείο από κάτω του. Ξαναχύνεται
// από το σχέδιό του κάθε φορά που αλλάζει κάτι που το κρατά, ένα ακίνητο σώμα, οι
// τοίχοι ή η βαρύτητα, και όταν μετακινείται το ίδιο. Τα πυκνότερα υγρά χύνονται
// πρώτα, οπότε το λάδι κάθεται πάνω στο νερό. Χωρίς βαρύτητα το υγρό μένει εκεί
// που ζωγραφίστηκε, όπως σε ένα διαστημόπλοιο.

let pourSig = '';

function liquidSig() {
  const g = physics.gravity;
  let s = `${g.x.toFixed(5)},${g.y.toFixed(5)}|${state.walls ? `${state.walls.x0},${state.walls.x1}` : ''}`;
  if (physics.twin) {
    const gb = physics.twin.gravity;
    s += `|B${state.twin ? state.twin.x : ''},${gb.x.toFixed(5)},${gb.y.toFixed(5)}`;
  }
  for (const o of objects) {
    if (!o.spec.fixed) continue;
    const p = o.body.translation();
    s += `|${o.spec.id}:${p.x.toFixed(4)},${p.y.toFixed(4)},${o.body.rotation().toFixed(4)}`;
    if (isLiquid(o)) s += `:${o.spec.mat.density}`;
  }
  return s;
}

function pourLiquids() {
  pourSig = liquidSig();
  const liquids = objects.filter(isLiquid)
    .sort((a, b) => b.spec.mat.density - a.spec.mat.density || a.spec.id - b.spec.id);
  if (!liquids.length) return;
  const solids = [], bodies = [];
  for (const o of objects) {
    if (!o.spec.fixed || isLiquid(o)) continue;
    const parts = worldPieces(o.spec, o.body.translation(), o.body.rotation());
    bodies.push(parts);
    solids.push(...parts);
  }
  const prev = [];
  let order = 0;
  for (const l of liquids) {
    const area = Math.abs(signedArea(l.spec.points));
    l.pourArea = area;
    // Κάθε υγρό χύνεται με τη βαρύτητα του κόσμου του, του Α ή του Β.
    const lg = physics.gOf(l.body);
    if (!gravityFrame(lg)) { l.pools = null; l.pourLost = 0; continue; }
    const src = pourSource(l, area);
    let r = { pools: [], lost: 0 };
    if (src.area > 1e-12 && src.polys.length) {
      r = pourLiquid(src.settled ? src.polys : src.polys[0], src.area,
        { gravity: lg, floor: true, walls: state.walls, solids, bodies, prev, settled: src.settled });
    }
    for (const p of r.pools) {
      p.t = l.spec.thickness;
      p.order = order++;
      if (p.base) p.base.covered = true;
    }
    l.pools = r.pools;
    l.pourLost = src.lost + r.lost;
    prev.push(...r.pools);
  }
}

// Από πού χύνεται ένα υγρό. Την πρώτη φορά, και όταν μετακινηθεί το ίδιο, χύνεται από
// το σχήμα που ζωγραφίστηκε. Όταν αλλάζει κάτι άλλο, όπως ένα νέο δοχείο ή η βαρύτητα,
// ξαναχύνεται από εκεί όπου έχει ήδη κατακαθίσει, με όση ποσότητα έχει. Έτσι ένα δοχείο
// που ζωγραφίζεται πάνω από το νερό μένει άδειο, όπως στον πραγματικό κόσμο. Η πηγή
// κάθε μορφής της σκηνής κρατιέται, ώστε η Αναίρεση και η Επιστροφή να ξαναβρίσκουν
// το νερό όπως ήταν.
function pourSource(l, area) {
  const pos = l.body.translation();
  const here = pourHereOf(l);
  if (!l.pourSources || l.pourHere !== here) { l.pourSources = new Map(); l.pourHere = here; }
  const sig = pourSig;
  let src = l.pourSources.get(sig);
  if (src) return src;
  if (l.pools && l.pools.length) {
    const polys = [];
    let W = 0;
    for (const p of l.pools) {
      if (!(p.W > 1e-12)) continue;
      W += p.W;
      polys.push(...poolQuads(p));
    }
    src = { polys, area: W, lost: l.pourLost || 0, settled: true };
  } else {
    src = { polys: [l.spec.points.map(([x, y]) => [x + pos.x, y + pos.y])], area, lost: 0, settled: false };
  }
  l.pourSources.set(sig, src);
  return src;
}

// Υπάρχει κινητό στερεό κάτω από ένα υγρό που ζωγραφίστηκε;
function movableBelow(spec, pose) {
  const xs = spec.points.map(([x]) => x + pose.x), ys = spec.points.map(([, y]) => y + pose.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys);
  return objects.some((o) => {
    if (o.spec.fixed || isLiquid(o)) return false;
    const pts = worldPieces(o.spec, o.body.translation(), o.body.rotation()).flat();
    if (!pts.length) return false;
    const bx0 = Math.min(...pts.map((p) => p[0])), bx1 = Math.max(...pts.map((p) => p[0]));
    const by1 = Math.max(...pts.map((p) => p[1]));
    return bx1 > x0 && bx0 < x1 && by1 > y0;
  });
}

function syncLiquids() {
  if (liquidSig() !== pourSig) pourLiquids();
}

const hasWater = (o) => !!o.pools && o.pools.some((p) => p.W > 1e-12);


function finishLine(pts, forceFixed = false) {
  if (state.kind === 'liquid') { toast('liquidHint'); return; }
  const b = bbox(pts);
  const origin = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const k = state.ppm;
  const lineSpec = makeSpec('line', {
    points: toMeters(pts, origin),
    lineR: LINE_WIDTH_PX / 2 / k,
    charWidth: Math.max((pathLength(pts) / k) * 0.64, 0.005),
  });
  // Μια γραμμή από χαρτί είναι ένα λεπτό φύλλο, πολύ πιο λεπτό από την κηρομπογιά.
  lineSpec.sheet = lineSpec.mat.sheet ? Math.min(lineSpec.mat.sheet, lineSpec.lineR * 2) : null;
  if (forceFixed) lineSpec.fixed = true;
  createFromSpec(lineSpec, origin);
}

function finishPolygon(pts, convex) {
  let poly = pts, parts;
  if (convex) {
    parts = [pts];
  } else {
    const d = decompose(pts, 1.5);
    poly = d.poly;
    parts = d.parts;
  }
  if (!parts.length || Math.abs(signedArea(poly)) < MIN_AREA_PX) return false;
  const c = centroid(poly);
  const b = bbox(poly);
  createFromSpec(makeSpec(state.kind === 'liquid' ? 'liquid' : 'poly', {
    points: toMeters(poly, c),
    parts: parts.map((p) => toMeters(p, c)),
    charWidth: Math.max((b.w + b.h) / 2 / state.ppm, 0.002),
  }), c);
  return true;
}

function finishCrayon(raw) {
  if (raw.length < 2 || pathLength(raw) < 10) return;
  const L = pathLength(raw);
  const gap = dist(raw[0], raw[raw.length - 1]);
  // Αν οι άκρες σχεδόν ενώνονται, το σχήμα κλείνει μόνο του.
  const closeTol = Math.min(Math.max(0.18 * L, 28), 120);
  const closed = gap < closeTol && L > gap * 3;
  if (closed) {
    let pts = simplify(smooth(resample(raw, 3, true), true, 2), 2.5, 60);
    if (pts.length > 3 && dist(pts[0], pts[pts.length - 1]) < 6) pts.pop();
    if (pts.length >= 3 && finishPolygon(pts, false)) return;
  }
  const pts = simplify(smooth(resample(raw, 3, false), false, 2), 2, 60);
  finishLine(pts);
}

function snapLine(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  let deg = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const snapped = Math.round(deg / 15) * 15;
  if (Math.abs(deg - snapped) < 4) deg = snapped;
  const rad = (deg * Math.PI) / 180;
  const end = [a[0] + Math.cos(rad) * len, a[1] - Math.sin(rad) * len];
  let incl = Math.abs(((Math.round(deg) % 180) + 180) % 180);
  if (incl > 90) incl = 180 - incl;
  return { end, incl };
}

function shapeGeometry(a, b, shape) {
  let x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]);
  let w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
  if (shape === 'circle') {
    const s = Math.max(w, h);
    x0 = b[0] < a[0] ? a[0] - s : a[0];
    y0 = b[1] < a[1] ? a[1] - s : a[1];
    w = h = s;
  }
  const c = [x0 + w / 2, y0 + h / 2];
  let pts;
  if (shape === 'circle') pts = null;
  else if (shape === 'ellipse') pts = ellipsePoints(w / 2, h / 2, 32);
  else if (shape === 'rect') pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  else pts = [[0, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  return { c, w, h, pts };
}

function finishShape(a, b) {
  if (state.shape === 'gear') { createGear(b); return; }
  if (state.shape === 'balance') { createBalance(a, b); return; }
  if (state.shape === 'scale') { createScale(a, b); return; }
  if (['glass', 'overflow', 'basin'].includes(state.shape)) { createContainer(state.shape, a, b); return; }
  const g = shapeGeometry(a, b, state.shape);
  if (g.w < 10 && g.h < 10) return;
  if (state.shape === 'circle') {
    if (state.kind === 'liquid') {
      const ring = ellipsePoints(g.w / 2, g.w / 2, 32).map(([x, y]) => [x + g.c[0], y + g.c[1]]);
      finishPolygon(ring, true);
      return;
    }
    const k = state.ppm;
    createFromSpec(makeSpec('circle', { r: g.w / 2 / k, charWidth: g.w / k }), g.c);
    return;
  }
  if (g.w < 4 || g.h < 4) return;
  const abs = g.pts.map(([x, y]) => [x + g.c[0], y + g.c[1]]);
  finishPolygon(abs, true);
}


// Έτοιμα σχήματα
//
// Ποτήρι, δοχείο υπερχείλισης και λεκάνη είναι ακίνητες γραμμές, ώστε να κρατούν
// υγρό. Σχεδιάζονται μέσα στο ορθογώνιο που σέρνουμε, με το υλικό της κηρομπογιάς
// στερεών. Αν ο πάτος τους φτάνει κοντά στο δάπεδο, κάθονται πάνω του.

function containerPoints(kind, a, b) {
  let x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
  let y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  if (x1 - x0 < 20 || y1 - y0 < 20) {
    // Ένα πάτημα χωρίς σύρσιμο βάζει ένα δοχείο σε μέγεθος που φαίνεται καλά.
    const s = Math.min(state.W, state.H) * 0.18;
    x0 = b[0] - s / 2; x1 = b[0] + s / 2; y0 = b[1] - s / 2; y1 = b[1] + s / 2;
  }
  if (Math.abs(y1) < 24) {
    const dy = -LINE_WIDTH_PX / 2 - y1;
    y0 += dy; y1 += dy;
  }
  const w = x1 - x0, h = y1 - y0;
  if (kind === 'overflow') {
    // Το δεξί τοίχωμα είναι χαμηλότερο και καταλήγει σε στόμιο που γέρνει προς τα
    // έξω, ώστε ό,τι ξεχειλίζει να πέφτει σε ένα ποτήρι από κάτω.
    const xr = x0 + 0.72 * w, ys = y0 + 0.22 * h;
    return [[x0, y0], [x0, y1], [xr, y1], [xr, ys], [x1, ys + 0.1 * h]];
  }
  const taper = kind === 'basin' ? 0.16 : 0.06;
  return [[x0, y0], [x0 + taper * w, y1], [x1 - taper * w, y1], [x1, y0]];
}

function createContainer(kind, a, b) {
  const kindBefore = state.kind;
  state.kind = 'solid';
  finishLine(containerPoints(kind, a, b), true);
  state.kind = kindBefore;
}

// Γρανάζια
//
// Το γρανάζι έχει δόντια σε σχήμα τραπεζίου γύρω από έναν δίσκο. Όλα τα γρανάζια που
// ζωγραφίζονται στην ίδια κλίμακα έχουν το ίδιο βήμα δοντιών, οπότε ταιριάζουν μεταξύ
// τους, και το μέγεθος βγαίνει από τον αριθμό των δοντιών. Κάθε γρανάζι καρφώνεται στο
// φύλλο με πινέζα στο κέντρο του. Όταν αφεθεί κοντά σε άλλο γρανάζι, κουμπώνει στη
// σωστή απόσταση και γυρίζει ώστε τα δόντια του να μπαίνουν ανάμεσα στα δόντια του
// άλλου. Η κίνηση δίνεται από τον κινητήρα της πινέζας, στον Πίνακα σύνδεσης.

const GEAR_MIN = 6, GEAR_MAX = 60;

function gearShape(teeth, pitch) {
  const N = teeth, R = (N * pitch) / (2 * Math.PI);
  // Τα δόντια είναι λίγο πιο λεπτά από τα κενά, ώστε να μένει χαλαρότητα και η άκρη
  // ενός δοντιού να μη σφηνώνει στο κενό του άλλου γραναζιού.
  const Ro = R + pitch * 0.3, Rr = R - pitch * 0.4;
  const step = (2 * Math.PI) / N;
  const P = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const points = [], hub = [], parts = [];
  for (let k = 0; k < N; k++) {
    const c = k * step;
    const A = P(Rr, c - step * 0.25), B = P(Ro, c - step * 0.12);
    const C = P(Ro, c + step * 0.12), D = P(Rr, c + step * 0.25);
    points.push(A, B, C, D);
    hub.push(A, D);
    parts.push([A, B, C, D]);
  }
  return { R, Ro, points, parts: [hub, ...parts] };
}

// Πού και με ποια γωνία μπαίνει ένα νέο γρανάζι, ώστε να κουμπώσει σε ένα διπλανό.
function gearPlacement(px) {
  const w = pointToMeters(px);
  const N = state.gearTeeth;
  let best = null;
  for (const o of objects) {
    const G = o.spec.gear;
    if (!G) continue;
    const c1 = o.body.translation();
    const R2 = (N * G.pitch) / (2 * Math.PI);
    const want = G.R + R2;
    const dx = w.x - c1.x, dy = w.y - c1.y;
    const err = Math.abs(Math.hypot(dx, dy) - want) / want;
    if (err < 0.4 && (!best || err < best.err)) best = { o, G, c1, want, R2, dx, dy, err };
  }
  if (!best) return { c: w, a: 0, pitch: state.viewW / 40, partner: null };
  const { o, G, c1, want, R2 } = best;
  const phi = Math.hypot(best.dx, best.dy) > 1e-9 ? Math.atan2(best.dy, best.dx) : 0;
  const step1 = (2 * Math.PI) / G.teeth;
  // Πόσο απέχει από την ευθεία των κέντρων το πλησιέστερο δόντι του πρώτου γραναζιού.
  let off = (((phi - o.body.rotation()) % step1) + step1) % step1;
  if (off > step1 / 2) off -= step1;
  const a = phi + Math.PI + (G.R * off) / R2 - Math.PI / N;
  return { c: { x: c1.x + Math.cos(phi) * want, y: c1.y + Math.sin(phi) * want }, a, pitch: G.pitch, partner: o };
}

function createGear(px) {
  const pl = gearPlacement(px);
  const g = gearShape(state.gearTeeth, pl.pitch);
  const kindBefore = state.kind;
  state.kind = 'solid';
  const spec = makeSpec('poly', {
    points: g.points, parts: g.parts, charWidth: 2 * g.Ro,
    gear: { teeth: state.gearTeeth, pitch: pl.pitch, R: g.R },
  });
  state.kind = kindBefore;
  spec.fixed = false;
  const pose = { x: pl.c.x, y: Math.min(pl.c.y, -g.Ro), a: pl.a };
  const obj = addObject(spec, pose);
  if (!obj) return;
  const j = { id: nextJointId++, kind: 'pin', a: obj, b: null, la: [0, 0], lb: [pose.x, pose.y], motor: 0 };
  attachJoint(j);
  record({ type: 'add', obj, joints: [j] });
}

// Ζυγαριές
//
// Τα νήπια ως τη Β΄ τάξη έχουν ζυγό με δύο δίσκους, που γέρνει προς το βαρύτερο, χωρίς
// αριθμούς. Η φάλαγγα είναι κινητή και καρφωμένη στο φύλλο με πινέζα στη μέση της, πάνω σε
// ακίνητη βάση. Οι άκρες της είναι λίγο πιο χαμηλά από την πινέζα, ώστε άδειος ή με ίσα
// βάρη να ισιώνει. Κάθε δίσκος κρέμεται από την άκρη της με δύο σχοινιά, που δεν
// συγκρούονται με τίποτα, οπότε ένα σώμα μπαίνει στον δίσκο από πάνω χωρίς να σκαλώνει.
// Όταν γέρνει πολύ, ο δίσκος ακουμπά στη φαρδιά βάση, όπως σε έναν αληθινό ζυγό.
//
// Από τη Γ΄ και πάνω υπάρχει ζυγαριά με ένδειξη, μια ακίνητη πλάκα πάνω σε βάση. Η ένδειξη
// είναι η δύναμη που της ασκούν όσα ακουμπούν πάνω της, διά 9,81, σε κιλά, όπως σε μια
// αληθινή ζυγαριά ρυθμισμένη στη Γη. Στη Σελήνη δείχνει λιγότερα, και ένα σώμα μέσα στο
// νερό δείχνει λιγότερα από την άνωση. Για να συγκριθούν δύο σώματα ζωγραφίζονται δύο.

function readyRect(a, b, wFrac, hRatio) {
  let x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
  let y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  if (x1 - x0 < 30 || y1 - y0 < 20) {
    // Ένα πάτημα χωρίς σύρσιμο βάζει μια ζυγαριά σε μέγεθος που φαίνεται καλά.
    const w = Math.min(state.W, state.H) * wFrac, h = w * hRatio;
    x0 = b[0] - w / 2; x1 = b[0] + w / 2; y0 = b[1] - h / 2; y1 = b[1] + h / 2;
  }
  // Κοντά στο δάπεδο, ή κάτω από αυτό, κάθεται πάνω του.
  if (y1 > -24) { y0 -= y1; y1 = 0; }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2 };
}

function balanceGeometry(a, b) {
  const r = readyRect(a, b, 0.5, 0.62);
  const { x0, x1, y0, w, h, cx } = r;
  const y1 = r.y1 - LINE_WIDTH_PX / 2;
  const P = [cx, y0 + 0.16 * h];
  const tb = Math.max(0.035 * w, 7), d = 0.05 * h, L = 0.44 * w;
  // Η φάλαγγα, ένα πολύ ανοιχτό Λ, σε δύο κυρτά κομμάτια.
  const beamLeft = [[cx - L, P[1] + d - tb / 2], [cx, P[1] - tb / 2], [cx, P[1] + tb / 2], [cx - L, P[1] + d + tb / 2]];
  const beamRight = [[cx, P[1] - tb / 2], [cx + L, P[1] + d - tb / 2], [cx + L, P[1] + d + tb / 2], [cx, P[1] + tb / 2]];
  const beam = [beamLeft[0], beamLeft[1], beamRight[1], beamRight[2], beamRight[3], beamLeft[3]];
  const hooks = [[cx - L * 0.96, P[1] + d + tb / 2], [cx + L * 0.96, P[1] + d + tb / 2]];
  const pw = 0.17 * w, dep = 0.1 * h, bottom = y1 - 0.2 * h;
  const trays = hooks.map(([hx]) => [[hx - pw, bottom - dep], [hx - pw * 0.82, bottom], [hx + pw * 0.82, bottom], [hx + pw, bottom - dep]]);
  const stand = [[x0, y1], [cx, y1], [cx, P[1] + tb / 2 + 0.03 * h], [cx, y1], [x1, y1]];
  return { P, beam, parts: [beamLeft, beamRight], hooks, trays, stand };
}

function scaleGeometry(a, b) {
  const { x0, x1, y0, y1, w, h } = readyRect(a, b, 0.24, 0.42);
  const yp = y0 + 0.2 * h, inset = 0.1 * w;
  const plate = [[x0, y0], [x1, y0], [x1, yp], [x0, yp]];
  const base = [[x0 + inset, yp], [x1 - inset, yp], [x1 - inset, y1], [x0 + inset, y1]];
  const outline = [[x0, y0], [x1, y0], [x1, yp], [x1 - inset, yp], [x1 - inset, y1], [x0 + inset, y1], [x0 + inset, yp], [x0, yp]];
  // Η οθόνη της ένδειξης, στη μέση της βάσης.
  const display = { x: (x0 + x1) / 2, y: (yp + y1) / 2, w: (w - 2 * inset) * 0.78, h: (y1 - yp) * 0.56 };
  return { plate, base, outline, display };
}

// Με το υλικό της κηρομπογιάς στερεών, όπως τα άλλα έτοιμα σχήματα.
function readySpec(kind, data) {
  const kindBefore = state.kind;
  state.kind = 'solid';
  const spec = makeSpec(kind, data);
  state.kind = kindBefore;
  return spec;
}

function lineSpecFrom(pts) {
  const bb = bbox(pts);
  const origin = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2];
  const k = state.ppm;
  const spec = readySpec('line', {
    points: toMeters(pts, origin), lineR: LINE_WIDTH_PX / 2 / k,
    charWidth: Math.max((pathLength(pts) / k) * 0.64, 0.005),
  });
  spec.sheet = null;
  return { spec, origin };
}

function createBalance(a, b) {
  const g = balanceGeometry(a, b);
  const k = state.ppm;
  const objs = [], js = [];
  const place = (spec, origin) => {
    const obj = addObject(spec, { x: origin[0] / k, y: origin[1] / k, a: 0 });
    if (obj) objs.push(obj);
    return obj;
  };
  const st = lineSpecFrom(g.stand);
  st.spec.fixed = true;
  const stand = place(st.spec, st.origin);
  const c = centroid(g.beam);
  const beamSpec = readySpec('poly', {
    points: toMeters(g.beam, c), parts: g.parts.map((p) => toMeters(p, c)),
    charWidth: Math.max(bbox(g.beam).w / k / 2, 0.002),
  });
  beamSpec.fixed = false;
  const beam = place(beamSpec, c);
  if (!stand || !beam) { for (const o of objs) detachObject(o); return; }
  js.push({ id: nextJointId++, kind: 'pin', a: beam, b: null, la: toLocal(beam, { x: g.P[0] / k, y: g.P[1] / k }), lb: [g.P[0] / k, g.P[1] / k], motor: 0 });
  g.trays.forEach((pts, i) => {
    const tr = lineSpecFrom(pts);
    tr.spec.fixed = false;
    const tray = place(tr.spec, tr.origin);
    if (!tray) return;
    const hook = { x: g.hooks[i][0] / k, y: g.hooks[i][1] / k };
    for (const corner of [pts[0], pts[3]]) {
      const w = { x: corner[0] / k, y: corner[1] / k };
      js.push({ id: nextJointId++, kind: 'rope', a: tray, b: beam, length: Math.hypot(hook.x - w.x, hook.y - w.y), la: toLocal(tray, w), lb: toLocal(beam, hook) });
    }
  });
  for (const j of js) attachJoint(j);
  record({ type: 'group', objs, joints: js });
}

function createScale(a, b) {
  const g = scaleGeometry(a, b);
  const k = state.ppm;
  const c = centroid(g.outline);
  const local = (x, y) => [(x - c[0]) / k, (y - c[1]) / k];
  const d = g.display;
  const spec = readySpec('poly', {
    points: toMeters(g.outline, c), parts: [toMeters(g.plate, c), toMeters(g.base, c)],
    charWidth: Math.max(bbox(g.outline).w / k / 2, 0.002),
    scaleDevice: { c: local(d.x, d.y), w: d.w / k, h: d.h / k },
  });
  spec.fixed = true;
  const obj = addObject(spec, { x: c[0] / k, y: c[1] / k, a: 0 });
  if (obj) record({ type: 'add', obj });
}

function setGearTeeth(n) {
  state.gearTeeth = Math.min(GEAR_MAX, Math.max(GEAR_MIN, n));
  $('gearTeethOut').textContent = state.gearTeeth;
}

// Γόμα. Πρώτα ελέγχονται τα σώματα και μετά τα υγρά, ώστε ένα σώμα μέσα
// σε λεκάνη να σβήνεται χωρίς να σβηστεί η λεκάνη.

function hitTest(px) {
  return hitTestIn(px, objects);
}

function hitTestIn(px, list) {
  const k = state.ppm;
  const p = [px[0] / k, px[1] / k];
  const tol = 10 / k;
  for (const pass of [false, true]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      if (isLiquid(o) !== pass) continue;
      const pos = o.body.translation();
      const a = o.body.rotation();
      const dx = p[0] - pos.x, dy = p[1] - pos.y;
      const c = Math.cos(-a), s = Math.sin(-a);
      const local = [dx * c - dy * s, dx * s + dy * c];
      const sp = o.spec;
      // Ένα υγρό που χύθηκε πιάνεται εκεί που φαίνεται, μέσα στο δοχείο του.
      if (sp.kind === 'liquid' && hasWater(o)) {
        if (o.pools.some((pl) => poolContains(pl, p[0], p[1]))) return o;
        continue;
      }
      if (sp.kind === 'circle' && Math.hypot(local[0], local[1]) <= sp.r + tol) return o;
      if ((sp.kind === 'poly' || sp.kind === 'liquid')
        && (pointInPolygon(local, sp.points) || distToPolyline(local, sp.points, true) < tol)) return o;
      if (sp.kind === 'line' && distToPolyline(local, sp.points, false) < sp.lineR + tol) return o;
    }
  }
  return null;
}

function eraseAt(px) {
  const s = hitPrediction(px);
  if (s) {
    const it = removePrediction(s);
    if (it) state.drag.erased.push(it);
    return;
  }
  const j = hitJoint(px);
  if (j) {
    const it = detachJoint(j);
    if (it) state.drag.erased.push(it);
    return;
  }
  const o = hitTest(px);
  if (!o) return;
  const item = detachObject(o);
  if (item) state.drag.erased.push(item);
  updateUi();
}

// Συνδέσεις: πινέζες, σχοινιά και ελατήρια
//
// Μια πινέζα καρφώνει ένα σώμα στο φύλλο, ή ενώνει δύο σώματα που πέφτουν το ένα πάνω
// στο άλλο, ώστε να γυρίζουν γύρω από το ίδιο σημείο. Έτσι φτιάχνονται τραμπάλες,
// ρόδες και εκκρεμή. Ένα σχοινί ή ένα ελατήριο σέρνεται από ένα σώμα σε ένα άλλο
// σώμα ή σε ένα σημείο του φύλλου. Το σχοινί δεν αφήνει τις άκρες του να απομακρυνθούν
// περισσότερο από το μήκος του, αλλά μπορεί να χαλαρώσει. Το ελατήριο τραβά και σπρώχνει
// προς το φυσικό του μήκος. Κάθε σύνδεση θυμάται τα σημεία της πάνω στα σώματα.

const joints = [];
let nextJointId = 1;

// Όλα τα στερεά σώματα κάτω από ένα σημείο, από το πάνω προς το κάτω.
function hitAll(px) {
  const out = [];
  let rest = objects.filter((o) => !isLiquid(o));
  while (true) {
    const o = hitTestIn(px, rest);
    if (!o) break;
    out.push(o);
    rest = rest.filter((x) => x !== o);
  }
  return out;
}

function toLocal(o, w) {
  const pos = o.body.translation(), a = o.body.rotation();
  const dx = w.x - pos.x, dy = w.y - pos.y;
  const c = Math.cos(-a), s = Math.sin(-a);
  return [dx * c - dy * s, dx * s + dy * c];
}

function toWorld(o, l) {
  if (!o) return { x: l[0], y: l[1] };
  const pos = o.body.translation(), a = o.body.rotation();
  const c = Math.cos(a), s = Math.sin(a);
  return { x: pos.x + l[0] * c - l[1] * s, y: pos.y + l[0] * s + l[1] * c };
}

function attachJoint(j, index = joints.length) {
  j.handle = physics.createJoint(j);
  joints.splice(Math.min(index, joints.length), 0, j);
}

function detachJoint(j) {
  const index = joints.indexOf(j);
  if (index < 0) return null;
  physics.removeJoint(j.handle);
  j.handle = null;
  joints.splice(index, 1);
  if (jointPanel === j) {
    pendingJoint = null;
    jointPanel = null;
    $('jointPanel').hidden = true;
  }
  return { joint: j, index };
}

const jointsOf = (o) => joints.filter((j) => j.a === o || j.b === o || (j.via && j.via.includes(o)));

// Μια πινέζα στο φύλλο ακολουθεί το σώμα όταν το μετακινεί το Χέρι πριν από την έναρξη.
function syncWorldPins(o) {
  for (const j of jointsOf(o)) {
    if (j.kind !== 'pin' || j.b) continue;
    const w = toWorld(j.a, j.la);
    j.lb = [w.x, w.y];
    physics.removeJoint(j.handle);
    j.handle = physics.createJoint(j);
  }
}

function createPin(px) {
  const hits = hitAll(px);
  if (!hits.length) { toast('pinHint'); return; }
  let a = hits[0], b = hits[1] || null;
  if (a.spec.fixed && b && !b.spec.fixed) [a, b] = [b, a];
  if (a.spec.fixed && (!b || b.spec.fixed)) { toast('pinFixedHint'); return; }
  const w = pointToMeters(px);
  const j = { id: nextJointId++, kind: 'pin', a, b, la: toLocal(a, w), lb: b ? toLocal(b, w) : [w.x, w.y] };
  attachJoint(j);
  record({ type: 'addJoint', joint: j });
}

// Η άκρη ενός σχοινιού πιάνεται από το πιο πάνω σώμα στο σημείο, αλλιώς από το φύλλο.
function createLink(kind, p0, p1, path) {
  const meter = kind === 'meter';
  if (meter) kind = 'spring';
  const w0 = pointToMeters(p0), w1 = pointToMeters(p1);
  let length = Math.hypot(w1.x - w0.x, w1.y - w0.y);
  let a = hitAll(p0)[0] || null, b = hitAll(p1)[0] || null;
  let wa = w0, wb = w1;
  // Ένα σχοινί περνά από όσες τροχαλίες συνάντησε η γραμμή, με τη σειρά.
  let via = kind === 'rope' && path ? pulleysOnPath(path, [a, b]) : [];
  if (via.length) {
    length = ropeLength(w0, via.map((v) => v.o), w1);
  } else if (length * state.ppm < 10) {
    return;
  }
  if (!a || (a.spec.fixed && b && !b.spec.fixed)) {
    [a, b] = [b, a]; [wa, wb] = [wb, wa];
    via = via.reverse().map((v) => ({ o: v.o, side: -v.side }));
  }
  const freeWheel = via.some((v) => !v.o.spec.fixed && !jointsOf(v.o).some((q) => q.kind === 'pin' && !q.b));
  if (!a || a === b || (a.spec.fixed && (!b || b.spec.fixed) && !freeWheel)) { toast('linkHint'); return; }
  const j = {
    id: nextJointId++, kind, a, b, length,
    la: toLocal(a, wa), lb: b ? toLocal(b, wb) : [wb.x, wb.y],
  };
  if (via.length) {
    j.via = via.map((v) => v.o);
    j.sides = via.map((v) => v.side);
  }
  if (kind === 'spring') {
    // Η σκληρότητα διαλέγεται ώστε το ελαφρύτερο σώμα να ταλαντώνεται μία φορά το
    // δευτερόλεπτο. Κρεμασμένο, τεντώνει το ελατήριο περίπου 25 εκατοστά στη Γη.
    const masses = [a, b].filter((o) => o && !o.spec.fixed).map((o) => o.body.mass());
    const m = Math.max(Math.min(...masses), 1e-9);
    j.k = m * (2 * Math.PI) ** 2;
    j.zeta = 0.1;
    // Ένα δυναμόμετρο είναι πιο σκληρό και ηρεμεί γρήγορα, όπως ένα αληθινό. Ένα σώμα που
    // κρέμεται το τεντώνει περίπου στο 40% του μήκους του, ώστε να χωρά και διπλάσια δύναμη.
    const moving = [a, b].find((o) => o && !o.spec.fixed);
    const gv = physics.gOf(moving && moving.body);
    const g = Math.hypot(gv.x, gv.y);
    if (meter) {
      j.meter = true;
      if (g > 0) j.k = (m * g) / (0.4 * length);
      j.zeta = 0.7;
    }
    j.damping = 2 * j.zeta * Math.sqrt(j.k * m);
  }
  attachJoint(j);
  record({ type: 'addJoint', joint: j });
}

// Τροχαλίες
//
// Μια τροχαλία είναι ένας ξύλινος τροχός. Η σταθερή είναι καρφωμένη με πινέζα στο φύλλο,
// η κινητή είναι ελεύθερη και κρέμεται από το σχοινί που περνά από κάτω της. Το μέγεθος
// ακολουθεί την κλίμακα, 12 εκατοστά ακτίνα στην αυλή.

function createPulley(px, fixed) {
  const k = state.ppm;
  const r = Math.max(state.viewW * 0.012, 0.005);
  const spec = makeSpec('circle', { r, charWidth: 2 * r });
  spec.material = 'wood';
  spec.mat = snapshotMaterial('wood');
  spec.fixed = false;
  spec.pulley = true;
  spec.radius = boundRadius(spec);
  const w = pointToMeters(px);
  const pose = { x: w.x, y: Math.min(w.y, -r), a: 0 };
  const obj = addObject(spec, pose);
  if (!obj) return;
  const joinsNew = [];
  if (fixed) {
    const j = { id: nextJointId++, kind: 'pin', a: obj, b: null, la: [0, 0], lb: [pose.x, pose.y], motor: 0 };
    attachJoint(j);
    joinsNew.push(j);
  }
  record({ type: 'add', obj, joints: joinsNew });
  toast('pulleyHint');
  return k;
}

// Οι τροχαλίες από τις οποίες περνά μια γραμμή, με τη σειρά, και από ποια μεριά.
// Η μεριά είναι το πρόσημο του εξωτερικού γινομένου της κατεύθυνσης της γραμμής με
// το διάνυσμα προς το κέντρο του τροχού.
function pulleysOnPath(path, ends) {
  const k = state.ppm;
  const hits = [];
  for (const o of objects) {
    if (!o.spec.pulley || ends.includes(o)) continue;
    const c = o.body.translation();
    const cx = c.x * k, cy = c.y * k, R = o.spec.r * k;
    let best = Infinity, at = -1;
    path.forEach((p, i) => {
      const d = Math.hypot(p[0] - cx, p[1] - cy);
      if (d < best) { best = d; at = i; }
    });
    if (best > R + 18 || at < 0) continue;
    const p = path[Math.max(at - 1, 0)], q = path[Math.min(at + 1, path.length - 1)];
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const side = Math.sign(dx * (cy - path[at][1]) - dy * (cx - path[at][0])) || 1;
    hits.push({ o, at, side });
  }
  return hits.sort((x, y) => x.at - y.at);
}

// Το μήκος ενός σχοινιού από άκρο σε άκρο μέσω των κέντρων των τροχών, σε μέτρα.
function ropeLength(A, via, B) {
  const pts = [A, ...via.map((o) => o.body.worldCom()), B];
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

function ropeNow(j) {
  return ropeLength(toWorld(j.a, j.la), j.via || [], toWorld(j.b, j.lb));
}

// Η γραμμή ενός σχοινιού σε τροχαλίες, σε pixel. Ανάμεσα σε δύο κόμβους το σχοινί είναι
// εφαπτόμενο στους τροχούς, από τη μεριά που περνά, και γύρω από κάθε τροχό ακολουθεί
// το τόξο του.
function ropeViaPoints(j) {
  const k = state.ppm;
  const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
  const nodes = [{ c: [A.x * k, A.y * k], rho: 0 }];
  j.via.forEach((o, i) => {
    const c = o.body.worldCom();
    nodes.push({ c: [c.x * k, c.y * k], rho: ((j.sides && j.sides[i]) || 1) * o.spec.r * k });
  });
  nodes.push({ c: [B.x * k, B.y * k], rho: 0 });
  const segs = [];
  for (let i = 0; i + 1 < nodes.length; i++) {
    const n1 = nodes[i], n2 = nodes[i + 1];
    const dx = n2.c[0] - n1.c[0], dy = n2.c[1] - n1.c[1];
    const L = Math.hypot(dx, dy) || 1;
    const kk = Math.max(-1, Math.min(1, (n1.rho - n2.rho) / L));
    const ex = dx / L, ey = dy / L, px = -ey, py = ex;
    let pick = null;
    for (const sg of [1, -1]) {
      const s = sg * Math.sqrt(1 - kk * kk);
      const nx = kk * ex + s * px, ny = kk * ey + s * py;
      const t1 = [n1.c[0] + n1.rho * nx, n1.c[1] + n1.rho * ny];
      const t2 = [n2.c[0] + n2.rho * nx, n2.c[1] + n2.rho * ny];
      const ux = t2[0] - t1[0], uy = t2[1] - t1[1];
      const ref = n1.rho ? n1 : n2, t = n1.rho ? t1 : t2;
      const cr = ux * (ref.c[1] - t[1]) - uy * (ref.c[0] - t[0]);
      if (!ref.rho || Math.sign(cr) === Math.sign(ref.rho)) { pick = [t1, t2]; break; }
    }
    segs.push(pick || [n1.c, n2.c]);
  }
  const pts = [segs[0][0], segs[0][1]];
  for (let i = 1; i < segs.length; i++) {
    const nd = nodes[i], tin = segs[i - 1][1], tout = segs[i][0];
    const a0 = Math.atan2(tin[1] - nd.c[1], tin[0] - nd.c[0]);
    let a1 = Math.atan2(tout[1] - nd.c[1], tout[0] - nd.c[0]);
    const ux = tin[0] - segs[i - 1][0][0], uy = tin[1] - segs[i - 1][0][1];
    const dir = Math.sign((tin[0] - nd.c[0]) * uy - (tin[1] - nd.c[1]) * ux) || 1;
    if (dir > 0 && a1 < a0) a1 += Math.PI * 2;
    if (dir < 0 && a1 > a0) a1 -= Math.PI * 2;
    const R = Math.abs(nd.rho), steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.25));
    for (let s = 1; s < steps; s++) {
      const a = a0 + ((a1 - a0) * s) / steps;
      pts.push([nd.c[0] + R * Math.cos(a), nd.c[1] + R * Math.sin(a)]);
    }
    pts.push(tout, segs[i][1]);
  }
  return pts;
}

// Ο τροχός μιας τροχαλίας έχει αυλάκι, ακτίνες που γυρίζουν μαζί του και άξονα.
function drawPulleyWheels() {
  const k = state.ppm;
  ctx.save();
  ctx.lineCap = 'round';
  for (const o of objects) {
    if (!o.spec.pulley || !o.body) continue;
    const c = o.body.translation(), a = o.body.rotation();
    const x = c.x * k, y = c.y * k, R = o.spec.r * k;
    ctx.strokeStyle = 'rgba(70,45,20,0.75)';
    ctx.lineWidth = Math.max(1.5, R * 0.08);
    ctx.beginPath();
    ctx.arc(x, y, R * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, R * 0.06);
    for (let i = 0; i < 3; i++) {
      const t = a + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(t) * R * 0.18, y + Math.sin(t) * R * 0.18);
      ctx.lineTo(x + Math.cos(t) * R * 0.7, y + Math.sin(t) * R * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = '#5a4630';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2.5, R * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Μια σύνδεση κοντά σε ένα σημείο, για τη γόμα.
function hitJoint(px) {
  const k = state.ppm;
  for (let i = joints.length - 1; i >= 0; i--) {
    const j = joints[i];
    const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
    const a = [A.x * k, A.y * k], b = [B.x * k, B.y * k];
    if (j.kind === 'pin') {
      if (dist(px, a) < 12) return j;
    } else if (distToPolyline(px, j.via ? ropeViaPoints(j) : [a, b], false) < 9) {
      return j;
    }
  }
  return null;
}

const ROPE_COLOR = '#8a6a45';
const SPRING_COLOR = '#4f6d8f';

// Τα σημεία ενός σχοινιού. Όταν είναι χαλαρό, κρέμεται σε καμπύλη.
function ropePoints(a, b, slackPx) {
  const pts = [];
  const sag = slackPx > 0 ? Math.sqrt(slackPx * (slackPx + Math.hypot(b[0] - a[0], b[1] - a[1]))) * 0.5 : 0;
  const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2 + sag * 2;
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    pts.push([(1 - u) ** 2 * a[0] + 2 * u * (1 - u) * cx + u * u * b[0], (1 - u) ** 2 * a[1] + 2 * u * (1 - u) * cy + u * u * b[1]]);
  }
  return pts;
}

// Τα σημεία ενός ελατηρίου, ζιγκ ζαγκ με σταθερό αριθμό σπειρών.
function springPoints(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const coils = 10, amp = 7, end = Math.min(10, L * 0.15);
  const pts = [a, [a[0] + ux * end, a[1] + uy * end]];
  for (let i = 0; i < coils * 2; i++) {
    const s = end + ((L - 2 * end) * (i + 0.5)) / (coils * 2);
    const side = i % 2 ? -1 : 1;
    pts.push([a[0] + ux * s + nx * amp * side, a[1] + uy * s + ny * amp * side]);
  }
  pts.push([b[0] - ux * end, b[1] - uy * end], b);
  return pts;
}

function drawKnot(x, y, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawLink(kind, a, b, slackPx, seed) {
  const rand = seeded(seed);
  if (kind === 'rope') crayonStroke(ctx, ropePoints(a, b, slackPx), false, 3.5, ROPE_COLOR, rand);
  else crayonStroke(ctx, springPoints(a, b), false, 2.5, SPRING_COLOR, rand);
  const color = kind === 'rope' ? ROPE_COLOR : SPRING_COLOR;
  drawKnot(a[0], a[1], color);
  drawKnot(b[0], b[1], color);
}

// Σχεδιάζονται μέσα στον χώρο του κόσμου, μετά τα σώματα.
// Ένα κυκλικό βελάκι γύρω από μια πινέζα με κινητήρα δείχνει προς τα πού γυρίζει.
function drawMotorMark(p, motor) {
  const r = 14, dir = Math.sign(motor);
  const a0 = -Math.PI * 0.9, a1 = Math.PI * 0.4;
  ctx.save();
  ctx.strokeStyle = '#c4572c';
  ctx.fillStyle = '#c4572c';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, dir > 0 ? a0 : -a1, dir > 0 ? a1 : -a0);
  ctx.stroke();
  const end = dir > 0 ? a1 : -a0;
  const ex = p[0] + Math.cos(end) * r, ey = p[1] + Math.sin(end) * r;
  const tx = -Math.sin(end) * dir, ty = Math.cos(end) * dir;
  ctx.beginPath();
  ctx.moveTo(ex + tx * 6, ey + ty * 6);
  ctx.lineTo(ex - ty * 4, ey + tx * 4);
  ctx.lineTo(ex + ty * 4, ey - tx * 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawJoints() {
  const k = state.ppm;
  drawPulleyWheels();
  for (const j of joints) {
    if (j.via) {
      const pts = ropeViaPoints(j);
      crayonStroke(ctx, pts, false, 3.5, ROPE_COLOR, seeded(j.id * 97));
      drawKnot(pts[0][0], pts[0][1], ROPE_COLOR);
      drawKnot(pts[pts.length - 1][0], pts[pts.length - 1][1], ROPE_COLOR);
      continue;
    }
    const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
    const a = [A.x * k, A.y * k], b = [B.x * k, B.y * k];
    if (j.kind === 'pin') {
      if (j.motor) drawMotorMark(a, j.motor);
      drawPin(ctx, a[0], a[1]);
      continue;
    }
    if (j.meter) {
      // Η θήκη κρέμεται από το σταθερό άκρο, όπως ένα αληθινό δυναμόμετρο.
      if (!j.b || j.b.spec.fixed) drawMeter(j, b, a, -1);
      else drawMeter(j, a, b, 1);
      continue;
    }
    const slack = j.kind === 'rope' ? j.length * k - Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
    drawLink(j.kind, a, b, slack, j.id * 97);
  }
}

// Δυναμόμετρο. Η θήκη ξεκινά από το ένα άκρο και η ράβδος βγαίνει από αυτή προς το άλλο,
// όσο τεντώνει το ελατήριο μέσα της. Οι γραμμές της ράβδου απέχουν ίση δύναμη. Η γραμμή
// του μηδενός είναι στην άκρη της ράβδου, οπότε όσες γραμμές έχουν βγει από τη θήκη τόση
// είναι η δύναμη, και η γραμμή στο στόμιο της θήκης είναι η ένδειξη.
function niceStep(x) {
  const p = 10 ** Math.floor(Math.log10(x));
  for (const m of [1, 2, 5, 10]) if (m * p >= x) return m * p;
  return 10 * p;
}

function drawMeter(j, a, b) {
  const k = state.ppm;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const L0 = j.length * k;
  const hook = Math.min(Math.max(L0 * 0.2, 8), 22);
  const C = Math.max(L0 - hook, 10);
  const rodEnd = d - hook;
  const W = 9, R = 4;
  ctx.save();
  ctx.translate(a[0], a[1]);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (rodEnd > C) {
    ctx.fillStyle = '#fffdf6';
    ctx.strokeStyle = SPRING_COLOR;
    ctx.lineWidth = 1.5;
    ctx.fillRect(C, -R, rodEnd - C, 2 * R);
    ctx.strokeRect(C, -R, rodEnd - C, 2 * R);
    const pxPerN = k / j.k;
    const step = niceStep(6 / pxPerN);
    ctx.strokeStyle = '#c0392b';
    for (let i = 0; i < 500; i++) {
      const x = rodEnd - i * step * pxPerN;
      if (x <= C + 0.5) break;
      const major = i % 5 === 0;
      ctx.lineWidth = major ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, -R);
      ctx.lineTo(x, major ? R : 0);
      ctx.stroke();
    }
  }
  // Η θήκη, με έναν κρίκο στην αρχή.
  ctx.fillStyle = '#e6edf5';
  ctx.strokeStyle = SPRING_COLOR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-2, -W, C + 2, 2 * W, 4);
  else ctx.rect(-2, -W, C + 2, 2 * W);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(C * 0.15, 0);
  ctx.lineTo(C * 0.85, 0);
  ctx.stroke();
  // Το άγκιστρο, από την άκρη της ράβδου ως το σώμα.
  ctx.strokeStyle = '#5a6470';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(rodEnd, 0);
  ctx.lineTo(d - 4, 0);
  ctx.arc(d - 4, 3.5, 3.5, -Math.PI / 2, Math.PI * 0.6);
  ctx.stroke();
  ctx.restore();
  drawKnot(a[0], a[1], SPRING_COLOR);
  drawKnot(b[0], b[1], '#5a6470');
  if (!isBig()) return;
  // Μια επιμήκυνση πιο μικρή από ένα δεκάκις χιλιοστό του μήκους είναι μηδέν.
  const ext = d / k - j.length;
  const F = ext > j.length * 1e-4 ? j.k * ext : 0;
  const ex = a[0] + ux * C, ey = a[1] + uy * C;
  const side = Math.abs(uy) > 0.7 ? [1, 0] : [0, -1];
  const tx = ex + side[0] * (W + 8), ty = ey + side[1] * (W + 10);
  ctx.save();
  ctx.font = '700 13px Comfortaa, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = side[0] ? 'left' : 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,253,247,0.92)';
  ctx.lineWidth = 4;
  ctx.strokeText(forceText(F), tx, ty);
  ctx.fillStyle = '#c0392b';
  ctx.fillText(forceText(F), tx, ty);
  ctx.restore();
}

// Δυνάμεις
//
// Ένα σώμα με ενεργό το Δείξε τις δυνάμεις έχει ένα βέλος για κάθε δύναμη που
// δέχεται. Το βέλος ξεκινά από το σημείο όπου ασκείται η δύναμη και το μήκος του
// είναι ανάλογο του μεγέθους της. Η κλίμακα είναι ίδια για όλα τα βέλη του ίδιου
// σώματος, με το βάρος σε ένα μήκος που ταιριάζει στο μέγεθος του σώματος, οπότε
// οι δυνάμεις ενός σώματος συγκρίνονται μεταξύ τους. Πολύ μικρές δυνάμεις δεν
// σχεδιάζονται, για να μη γεμίζει η εικόνα.

const FORCE_COLORS = {
  weight: '#2f63b0', buoy: '#1592a3', support: '#7a4fb8', push: '#7a4fb8', friction: '#d0582a',
  spring: '#3c8a3a', rope: '#b03a48', pin: '#b03a48', joints: '#b03a48', air: '#6f7d8c',
  drag: '#4f7f99', inner: '#1d6fa8', hand: '#c2378a',
};

// Πού είναι δεμένο ένα σώμα με σχοινιά και πινέζες, σε μέτρα στον κόσμο.
function forceAnchors(o) {
  const out = [];
  for (const j of jointsOf(o)) {
    if (j.kind !== 'rope' && j.kind !== 'pin') continue;
    // Ένα σχοινί σε τροχαλίες έχει γνωστή τάση, που καταγράφεται ως δύναμη.
    if (j.via) continue;
    const w = toWorld(o, j.a === o ? j.la : j.lb);
    out.push({ x: w.x, y: w.y, kind: j.kind });
  }
  return out;
}

function drawArrow(x0, y0, x1, y1, color, width, dash = null) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 1) return;
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L;
  const head = Math.min(Math.max(12, width * 2.2), L * 0.45), hw = Math.max(head * 0.55, width * 1.1);
  const bx = x1 - ux * head, by = y1 - uy * head;
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.strokeStyle = 'rgba(255,253,247,0.85)';
  ctx.lineWidth = width + 3;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(bx, by); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(bx, by); ctx.stroke();
  if (dash) ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(bx - uy * hw, by + ux * hw);
  ctx.lineTo(bx + uy * hw, by - ux * hw);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,253,247,0.85)';
  ctx.stroke();
}

function forceItems(o) {
  const b = o.body;
  const pos = b.translation(), a = b.rotation();
  const c = Math.cos(a), s = Math.sin(a);
  const g = physics.gOf(b), gm = Math.hypot(g.x, g.y);
  const items = [];
  const rec = state.sim === 'edit' ? null : physics.forcesOf(b);
  if (!rec) {
    const m = b.mass(), com = b.worldCom();
    if (gm > 0) items.push({ kind: 'weight', fx: m * g.x, fy: m * g.y, x: com.x, y: com.y });
    return items;
  }
  for (const r of rec.values()) {
    let kind = r.kind;
    // Μια κάθετη δύναμη από επαφή που κρατά το σώμα αντίθετα στη βαρύτητα είναι στήριξη,
    // αλλιώς σπρώξιμο, όπως από έναν τοίχο ή από ένα σώμα που πέφτει πάνω του.
    if (kind === 'contact') {
      const F = Math.hypot(r.fx, r.fy);
      kind = gm > 0 && (r.fx * g.x + r.fy * g.y) < -0.5 * F * gm ? 'support' : 'push';
    }
    items.push({ kind, fx: r.fx, fy: r.fy, x: pos.x + r.lx * c - r.ly * s, y: pos.y + r.lx * s + r.ly * c });
  }
  // Οι επαφές με το ίδιο σώμα ή το δάπεδο ενώνονται ήδη ανά ζεύγος. Το βάρος πρώτο.
  items.sort((p, q) => (q.kind === 'weight') - (p.kind === 'weight'));
  return items;
}

// Δύο τρόποι σχεδίασης. Από το κέντρο, όλα τα βέλη ξεκινούν από το κέντρο μάζας, όπως
// σε ένα διάγραμμα ελεύθερου σώματος, και φαίνεται αμέσως αν οι δυνάμεις ισορροπούν.
// Από εκεί που ασκούνται, κάθε βέλος ξεκινά από το σημείο του, οπότε φαίνεται και γιατί
// ένα σώμα γυρίζει, όπως μια βάρκα που ισιώνει ή μια τραμπάλα. Εκεί τα βέλη μένουν
// ακριβώς στη θέση τους, ακόμη κι αν σκεπάζουν λίγο το ένα το άλλο.
//
// Η συνισταμένη είναι το άθροισμα όλων των δυνάμεων. Σχεδιάζεται από το κέντρο μάζας με
// πιο χοντρό σκούρο βέλος. Όταν είναι σχεδόν μηδέν, ένας κύκλος στο κέντρο λέει 0 N,
// γιατί τότε οι δυνάμεις ισορροπούν. Πριν από την Έναρξη δεν φαίνεται, γιατί τότε
// είναι γνωστό μόνο το βάρος.
// Το μέτρο με το οποίο συγκρίνονται οι δυνάμεις ενός σώματος, συνήθως το βάρος του.
// Χωρίς βαρύτητα η κλίμακα δεν μπορεί να είναι η μεγαλύτερη δύναμη, γιατί τότε ακόμη
// κι ένα ελάχιστο υπόλοιπο, όπως του Χεριού που μόλις άφησε το σώμα, θα έβγαινε ολόκληρο
// βέλος. Το κατώτερο μέτρο είναι η δύναμη που θα έδινε στο σώμα επιτάχυνση 0,5 m/s².
function forceRef(o, mags) {
  const gw = physics.gOf(o.body);
  const W = o.body.mass() * Math.hypot(gw.x, gw.y);
  return W > 0 ? W : Math.max(...mags, o.body.mass() * 0.5);
}

function drawForces() {
  if (!physics) return;
  ctx.save();
  const k = state.ppm;
  const labels = [];
  const shown = objects.filter((o) => o.spec.showForces && !o.spec.fixed && !isLiquid(o) && o.body && !o.body.still);
  // Μία κλίμακα για όλα τα σώματα, ώστε διπλάσια δύναμη να είναι πάντα διπλάσιο βέλος και
  // τα βέλη δύο σωμάτων να συγκρίνονται. Πριν κάθε σώμα είχε τη δική του, και το βάρος
  // 361 N μιας μικρής μπάλας έβγαινε πιο κοντό από το βάρος 177 N ενός μεγάλου κιβωτίου.
  // Το βάρος του βαρύτερου σώματος έχει το μήκος που χρειάζεται το μεγαλύτερο σώμα για να
  // βγαίνει το βέλος έξω από αυτό, 1,3 της ακτίνας του, από 48 έως 150 pixel, και τα άλλα
  // ανάλογα. Με το μήκος της ίδιας της βαριάς μπάλας, όλα τα βέλη ενός μεγάλου κιβωτίου
  // δίπλα της έβγαιναν μικρότερα από το κιβώτιο.
  let gRef = 0, Lref = 0;
  const forces = new Map();
  for (const o of shown) {
    const items = forceItems(o);
    if (!items.length) continue;
    const mags = items.map((it) => Math.hypot(it.fx, it.fy));
    const ref = forceRef(o, mags);
    if (!(ref > 0)) continue;
    forces.set(o, { items, mags, ref });
    gRef = Math.max(gRef, ref);
    Lref = Math.max(Lref, Math.min(Math.max(boundRadius(o.spec) * k * 1.3, 48), 150));
  }
  const scale = gRef > 0 ? Lref / gRef : 0;
  for (const [o, { items, mags, ref }] of forces) {
    // Χωρίς τιμές, οι ετικέτες λένε μόνο το όνομα κάθε δύναμης, για τα μικρά παιδιά ή
    // για να μαντέψουν πρώτα οι μαθητές/τριες ποια δύναμη είναι μεγαλύτερη.
    // Οι τιμές φαίνονται μόνο όταν τις ανοίξει κανείς, ώστε τα παιδιά να συγκρίνουν πρώτα τα
    // βέλη με το μάτι και να μαντέψουν ποια δύναμη είναι μεγαλύτερη.
    const vals = isBig() && o.spec.forceValues === true;
    const words = !isSmall();
    const center = o.spec.forceMode !== 'point' || isSmall();
    const com = o.body.worldCom();
    const cx = com.x * k, cy = com.y * k;
    const arrows = [];
    items.forEach((it, i) => {
      const F = mags[i];
      if (it.kind !== 'weight' && F < 0.04 * ref) return;
      const L = Math.min(F * scale, 4 * Lref);
      const ux = it.fx / F, uy = it.fy / F;
      let x0 = center ? cx : it.x * k, y0 = center ? cy : it.y * k;
      // Από το κέντρο, δύο βέλη προς την ίδια κατεύθυνση θα έπεφταν το ένα πάνω στο
      // άλλο, όπως δύο στηρίξεις. Το δεύτερο μετακινείται λίγο στο πλάι, με την ίδια
      // κατεύθυνση.
      if (center) {
        let side = 0;
        for (let tries = 0; tries < 4; tries++) {
          const hit = arrows.find((q) => ux * q.ux + uy * q.uy > 0.97 && Math.hypot(x0 - q.x0, y0 - q.y0) < 4);
          if (!hit) break;
          side = side <= 0 ? -side + 1 : -side;
          x0 = cx - uy * 9 * side;
          y0 = cy + ux * 9 * side;
        }
      }
      // Από εκεί που ασκούνται, τα βέλη μένουν στη θέση τους. Ένα βέλος που πέφτει πάνω
      // σε άλλο, όπως η στήριξη από τη βάση πάνω στο βάρος από το κέντρο, σχεδιάζεται
      // πιο φαρδύ από κάτω, σαν θήκη, ώστε να φαίνονται και τα δύο.
      let under = false;
      if (!center) {
        under = arrows.some((q) => {
          if (Math.abs(ux * q.uy - uy * q.ux) > 0.25) return false;
          const dx = x0 - q.x0, dy = y0 - q.y0;
          if (Math.abs(dx * q.uy - dy * q.ux) > 6) return false;
          const s0 = dx * q.ux + dy * q.uy, s1 = s0 + L * (ux * q.ux + uy * q.uy);
          return Math.max(s0, s1) > 4 && Math.min(s0, s1) < q.L - 4;
        });
      }
      arrows.push({ x0, y0, ux, uy, L, F, kind: it.kind, under });
    });
    arrows.sort((p, q) => q.under - p.under);
    if (center) {
      ctx.fillStyle = '#3a3227';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Η συνισταμένη, κάτω από τα υπόλοιπα βέλη.
    if (o.spec.showNet && !isSmall() && state.sim !== 'edit' && physics.forcesOf(o.body)) {
      let nx = 0, ny = 0;
      for (const it of items) { nx += it.fx; ny += it.fy; }
      const F = Math.hypot(nx, ny);
      const color = '#3a3227';
      if (F < 0.02 * ref) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 9, 0, Math.PI * 2);
        ctx.stroke();
        labels.push({ text: vals ? `${t('force_net')} 0 N` : t('netZero'), x: center ? cx - 4 : cx + 4, y: cy, dir: center ? 'left' : 'right', color });
      } else {
        const L = Math.min(F * scale, 4 * Lref);
        const ux = nx / F, uy = ny / F;
        drawArrow(cx, cy, cx + ux * L, cy + uy * L, color, 6);
        const dir = Math.abs(uy) < Math.abs(ux) ? (ux > 0 ? 'right' : 'left') : uy > 0 ? 'down' : 'up';
        labels.push({ text: vals ? `${t('force_net')} ${forceText(F)}` : t('force_net'), x: cx + ux * L, y: cy + uy * L, dir, color });
      }
    }
    for (const q of arrows) {
      const color = FORCE_COLORS[q.kind] || '#3a3227';
      drawArrow(q.x0, q.y0, q.x0 + q.ux * q.L, q.y0 + q.uy * q.L, color, q.under ? 9 : 3.5);
      // Η ετικέτα μπαίνει δίπλα στο βέλος, στη μέση του. Ένα βέλος σχεδόν οριζόντιο
      // έχει την ετικέτα από πάνω.
      const mx = q.x0 + (q.ux * q.L) / 2, my = q.y0 + (q.uy * q.L) / 2;
      const dir = Math.abs(q.uy) < Math.abs(q.ux) ? 'up' : center ? 'right' : 'left';
      if (words) labels.push({ text: vals ? `${t('force_' + q.kind)} ${forceText(q.F)}` : t('force_' + q.kind), x: mx, y: my, dir, color });
    }
  }
  drawVelocities(labels);
  // Οι ετικέτες στο τέλος, πάνω από όλα τα βέλη, και χωρίς να πέφτει η μία πάνω στην άλλη.
  ctx.font = '700 12px Comfortaa, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const boxes = [];
  for (const l of labels) {
    const w = ctx.measureText(l.text).width, h = 14;
    let x = l.dir === 'right' ? l.x + 9 : l.dir === 'left' ? l.x - 9 - w : l.x - w / 2;
    let y = l.dir === 'up' ? l.y - 12 : l.dir === 'down' ? l.y + 12 : l.y;
    for (let tries = 0; tries < 8; tries++) {
      const hit = boxes.find((bx) => x < bx.x + bx.w && bx.x < x + w && y - h / 2 < bx.y + h / 2 && bx.y - h / 2 < y + h / 2);
      if (!hit) break;
      y = hit.y + (y <= hit.y ? -h - 1 : h + 1);
    }
    boxes.push({ x, y, w });
    ctx.strokeStyle = 'rgba(255,253,247,0.92)';
    ctx.lineWidth = 4;
    ctx.strokeText(l.text, x, y);
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, x, y);
  }
  ctx.restore();
}

// Ίχνος και ταχύτητα
//
// Το ίχνος είναι ο δρόμος που έκανε το κέντρο μάζας ενός σώματος από την Έναρξη. Μια
// τελεία κάθε δέκατο του δευτερολέπτου, στον χρόνο του κόσμου, δείχνει και πόσο γρήγορα
// πήγαινε: όπου οι τελείες αραιώνουν, το σώμα έτρεχε. Έτσι το ίδιο ίχνος λέει το ίδιο
// πράγμα και σε αργή κίνηση. Στους Μικρούς το ίχνος είναι μόνο η γραμμή.
//
// Το βέλος της ταχύτητας ξεκινά από το κέντρο μάζας, με διακεκομμένη γραμμή, ώστε να
// μη μοιάζει με δύναμη. Το μήκος του είναι ο δρόμος που θα έκανε το σώμα σε 0,2 s με
// αυτή την ταχύτητα. Η κλίμακα είναι ίδια για όλα τα σώματα, οπότε οι ταχύτητες
// συγκρίνονται μεταξύ τους, και μένει σωστή σε κάθε απόσταση της κάμερας.

const TRAIL_MAX = 3000, TRAIL_DOT = 0.1, VEL_TIME = 0.2, VEL_COLOR = '#a8740a';
let trails = new WeakMap();
let simTime = 0;

function clearTrails() {
  trails = new WeakMap();
  measures = new WeakMap();
  simTime = 0;
}

// Μετά από κάθε βήμα του κόσμου.
// Με μια πρόβλεψη στο φύλλο, κάθε σώμα που κινείται αφήνει ίχνος, ώστε να φαίνεται
// δίπλα στην πρόβλεψη τι έγινε πραγματικά.
const trailOn = (o) => o.spec.showTrail || state.predictions.length > 0;

function recordTrails() {
  simTime += physics.dt;
  const slot = Math.floor(simTime / TRAIL_DOT + 1e-9);
  const near = 1 / state.ppm;
  for (const o of objects) {
    if (!trailOn(o) || o.spec.fixed || isLiquid(o) || !o.body) continue;
    let tr = trails.get(o);
    if (!tr) { tr = { pts: [], slot }; trails.set(o, tr); }
    const c = o.body.worldCom();
    const dot = slot !== tr.slot;
    const last = tr.pts[tr.pts.length - 1];
    // Ένα βήμα που σχεδόν δεν μετακίνησε το σώμα δεν χρειάζεται δικό του σημείο.
    if (!dot && last && Math.hypot(c.x - last.x, c.y - last.y) < near) continue;
    tr.slot = slot;
    tr.pts.push({ x: c.x, y: c.y, dot });
    // Ένα πολύ μακρύ ίχνος αραιώνει, αλλά κρατά όλες τις τελείες και την αρχή του.
    if (tr.pts.length > TRAIL_MAX) tr.pts = tr.pts.filter((p, i) => p.dot || i % 2 === 0);
  }
}

// Μετά από κάθε βήμα του κόσμου.
function afterStep() {
  readScales();
  if (physics.impacts.length) {
    for (const imp of physics.impacts) deformObject(imp);
    physics.impacts.length = 0;
  }
  recordTrails();
  if (watchState.on) watchState.t += physics.dt;
  if (stillCheck && simTime >= 1.2) checkStill();
  recordMeasures();
  if (reflect.armed && simTime >= 4) showReflect();
}

function drawTrails() {
  const k = state.ppm;
  const dots = !isSmall();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const o of objects) {
    if (!trailOn(o) || o.spec.fixed || isLiquid(o)) continue;
    const tr = trails.get(o);
    if (!tr || tr.pts.length < 2) continue;
    // Ένα αυτόματο ίχνος σώματος που σχεδόν δεν κουνήθηκε δεν σχεδιάζεται.
    if (!o.spec.showTrail && !trailMoved(tr)) continue;
    const color = o.spec.mat.color;
    ctx.beginPath();
    tr.pts.forEach((p, i) => (i ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
    ctx.strokeStyle = 'rgba(58,50,39,0.35)';
    ctx.lineWidth = isSmall() ? 6 : 4.5;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = isSmall() ? 4 : 2.5;
    ctx.stroke();
    if (!dots) continue;
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(58,50,39,0.75)';
    ctx.lineWidth = 1.2;
    for (const p of tr.pts) {
      if (!p.dot) continue;
      ctx.beginPath();
      ctx.arc(p.x * k, p.y * k, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Όργανα μέτρησης
//
// Το χρονόμετρο μετρά τον χρόνο του κόσμου, βήμα βήμα, οπότε σε αργή κίνηση μετρά
// σωστά. Μηδενίζει και ξεκινά μόνο του με την Έναρξη. Το κουμπί του το σταματά και το
// ξαναξεκινά, ενώ ο κόσμος συνεχίζει, όπως ένα χρονόμετρο στο χέρι.
//
// Οι ράβδοι ενέργειας αφορούν όλα τα σώματα που κινούνται μαζί, γιατί όταν δύο σώματα
// σπρώχνονται η ενέργεια περνά από το ένα στο άλλο. Η δυναμική ενέργεια είναι m·g·h από το
// ύψος του δαπέδου, η ενέργεια κίνησης ½·m·v² και ½·I·ω², η ενέργεια των ελατηρίων
// ½·k·x². Η θερμότητα δεν μετριέται άμεσα. Είναι ό,τι έλειψε από τις άλλες τρεις από
// την Έναρξη, αφού προστεθεί η ενέργεια που έδωσαν από έξω το νερό, το Χέρι και ο
// άνεμος. Ένας κινητήρας δίνει ενέργεια που δεν φαίνεται, οπότε τότε η θερμότητα δεν
// δείχνεται. Όσο ο κόσμος είναι σε παύση, ή όταν προστεθεί ή σβηστεί κάτι, η αρχή της
// μέτρησης μετακινείται ώστε η θερμότητα να μένει ίδια.

const watchState = { t: 0, on: false };
const HEAT_SOURCES = ['friction', 'hit', 'air', 'water', 'rolling', 'spring', 'axle'];
const energyState = { E0: 0, heat: 0, sig: '', max: 0, uLow: 0, prev: null, rate: {}, cause: null, causeUntil: 0, lastT: 0 };

// Παράθυρα ενέργειας. Κάθε σώμα και κάθε ελατήριο έχει στον πίνακά του το κουμπί Δείξε
// την ενέργεια, και ανοίγουν όσα παράθυρα χρειάζονται. Ένα παράθυρο κλείνει από το ×
// του ή από το ίδιο κουμπί. Η Ενέργεια συστήματος, από τις Ρυθμίσεις, δείχνει όλα τα
// σώματα μαζί, όπου φαίνεται ότι το σύνολο μένει ίδιο και η ενέργεια αλλάζει μόνο μορφή.
//
// Ένα σώμα μόνο του δεν κρατά την ενέργειά του. Τη δίνει σε άλλα σώματα, στο έδαφος
// και στον αέρα, ή την παίρνει από αυτά, από το νερό και από το Χέρι. Γι' αυτό κάτω από
// τις ράβδους φαίνεται πόση έδωσε ή πήρε από την Έναρξη. Η θερμότητα είναι το μισό της
// τριβής που του αναλογεί, όπως στο θερμόμετρο.
let bodyEnergy = new WeakMap();
const energyCards = new Map();

function resetEnergy() {
  bodyEnergy = new WeakMap();
  const es = energyState;
  es.sig = '';
  es.heat = 0;
  es.max = 0;
  es.uLow = 0;
  es.prev = null;
  es.rate = {};
  es.cause = null;
  es.causeUntil = 0;
  es.showD = false;
  es.showQ = false;
}

// Από πού ήρθε η θερμότητα τελευταία. Ο αέρας, το νερό, η κύλιση, τα ελατήρια και η
// τριβή μετριούνται άμεσα. Ό,τι μένει από τη συνολική θερμότητα είναι από τα χτυπήματα,
// που γίνονται σε μια στιγμή, οπότε η φράση τους μένει λίγο ακόμη μετά το χτύπημα.
function heatCause(heat, scale) {
  const es = energyState;
  const src = physics.heatSrc;
  const now = performance.now() / 1000;
  const known = { ...src };
  if (!es.prev) { es.prev = { heat, ...known }; es.lastT = now; return es.cause; }
  const dt = Math.max(now - es.lastT, 1e-3);
  es.lastT = now;
  let dKnown = 0;
  const d = {};
  for (const k of Object.keys(known)) { d[k] = Math.max(known[k] - es.prev[k], 0); dKnown += d[k]; }
  d.hit = Math.max(heat - es.prev.heat - dKnown, 0);
  es.prev = { heat, ...known, deform: es.prev.deform };
  const al = 1 - Math.exp(-dt / 0.4);
  for (const k of HEAT_SOURCES) es.rate[k] = (es.rate[k] || 0) + ((d[k] || 0) / dt - (es.rate[k] || 0)) * al;
  const dD = physics.deformEnergy - (es.prev.deform ?? physics.deformEnergy);
  es.prev.deform = physics.deformEnergy;
  if (dD > 0.01 * scale) { es.cause = 'deform'; es.causeUntil = now + 1.5; return es.cause; }
  if (d.hit > 0.02 * scale) { es.cause = 'hit'; es.causeUntil = now + 1.5; return es.cause; }
  if (now < es.causeUntil) return es.cause;
  let best = null;
  for (const k of HEAT_SOURCES) if (!best || es.rate[k] > es.rate[best]) best = k;
  // Μια νέα φράση μόνο όταν η θερμότητα μεγαλώνει αισθητά, πάνω από 1% του συνόλου το
  // δευτερόλεπτο. Αλλιώς μένει η τελευταία, για να προλάβει να τη διαβάσει ένα παιδί,
  // και αλλάζει μόνο όταν η θερμότητα έρθει από κάπου αλλού.
  if (best && es.rate[best] > 0.01 * scale) es.cause = best;
  return es.cause;
}

function setInstrument(name, on) {
  state[name] = on;
  if (name === 'energy') resetEnergy();
  $('stopwatch').hidden = !state.stopwatch;
  layoutEnergyCards();
  updateUi();
  updateInstruments();
}

const isSpringTarget = (x) => !!x && x.kind === 'spring' && x.la !== undefined;

function energyTargetsNow() {
  if (isSmall()) return [];
  const list = objects.filter((o) => o.spec.showEnergy && !o.spec.fixed && !isLiquid(o) && o.body && !o.body.still);
  for (const j of joints) if (j.kind === 'spring' && j.showEnergy) list.push(j);
  return list;
}

function setShowEnergy(target, on) {
  if (isSpringTarget(target)) target.showEnergy = on;
  else target.spec.showEnergy = on;
  bodyEnergy.delete(target);
  layoutEnergyCards();
  if (panelObj) renderObjPanel();
  if (jointPanel) renderJointPanel();
}

function makeEnergyCard(target) {
  const el = $('energyCard').cloneNode(true);
  el.removeAttribute('id');
  el.removeAttribute('style');
  el.removeAttribute('aria-labelledby');
  el.classList.remove('floating');
  el.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  el.querySelector('.instrument-head').classList.remove('drag-handle');
  // Η γραμμή για το Χέρι, το νερό και τον άνεμο ανήκει στην Ενέργεια συστήματος. Στο
  // αντίγραφο έμενε ο αριθμός της στιγμής που άνοιξε το παράθυρο, π.χ. ότι το Χέρι έδωσε
  // 6.367 J ενώ είχε δώσει 11.000. Το σώμα λέει μόνο του πόση ενέργεια πήρε ή έδωσε.
  el.querySelector('.energy-flow')?.remove();
  el.dataset.win = isSpringTarget(target) ? `energyJ${target.id}` : `energyO${target.spec.id}`;
  const title = el.querySelector('.instrument-title');
  title.dataset.i18n = 'energy';
  title.textContent = t('energy');
  el.hidden = false;
  const close = el.querySelector('.win-close');
  close.hidden = false;
  close.addEventListener('click', () => setShowEnergy(target, false));
  $('instruments').appendChild(el);
  makeDraggable(el);
  // Ένα νέο παράθυρο, αν δεν έχει δική του θέση, πηγαίνει στην πρώτη ελεύθερη θέση,
  // κάτω από τα άλλα ή στην επόμενη στήλη, για να μη σκεπάζει κανένα.
  if (!el.classList.contains('floating')) requestAnimationFrame(() => {
    if (!el.isConnected || el.classList.contains('floating')) return;
    const spot = freeSpot(el);
    placeWindow(el, spot.x, spot.y);
  });
  return el;
}

function freeSpot(el) {
  const r = el.getBoundingClientRect();
  const w = r.width || 300, h = r.height || 190;
  const others = [...document.querySelectorAll('.instrument')]
    .filter((x) => x !== el && !x.hidden && x.getClientRects().length > 0)
    .map((x) => x.getBoundingClientRect());
  const free = (x, y) => others.every((o) => x + w + 6 <= o.left || o.right + 6 <= x || y + h + 6 <= o.top || o.bottom + 6 <= y);
  const x0 = window.innerWidth <= 760 ? 8 : 128, y0 = window.innerWidth <= 760 ? 130 : 76;
  for (let x = x0; x + w <= window.innerWidth - 8; x += w + 8) {
    for (let y = y0; y + h <= window.innerHeight - 120; y += 12) if (free(x, y)) return { x, y };
  }
  const n = others.length;
  return { x: x0 + 24 * n, y: y0 + 24 * n };
}

function layoutEnergyCards() {
  const want = energyTargetsNow();
  for (const [target, el] of energyCards) {
    if (want.includes(target)) continue;
    el.remove();
    energyCards.delete(target);
  }
  for (const target of want) if (!energyCards.has(target)) energyCards.set(target, makeEnergyCard(target));
  for (const [target, el] of energyCards) {
    const dot = el.querySelector('.energy-dot');
    dot.hidden = false;
    dot.style.background = isSpringTarget(target) ? SPRING_COLOR : target.spec.mat.color;
    el.querySelector('.energy-who').textContent = energyName(target);
  }
  $('energyCard').hidden = !state.energy;
  // Οι απώλειες ενός σώματος μετριούνται και όταν έχει ανοιχτό πίνακα μετρήσεων.
  if (physics) physics.energyOn = state.energy || energyCards.size > 0 || measureCards.size > 0;
}

function energyName(o) {
  if (isSpringTarget(o)) return t(o.meter ? 'joinMeter' : 'joinSpring');
  return t(o.spec.material);
}

// Η δυναμική ενέργεια μετριέται από τη χαμηλότερη θέση που μπορεί να πάρει το σώμα
// πάνω στο δάπεδο, όπως μια μπάλα που ακουμπά ή ένα τούβλο ξαπλωμένο. Πριν μετριόταν από
// το ύψος του κέντρου του, οπότε μια σανίδα που έπεφτε ξαπλωτή κρατούσε στο χτύπημα
// δυναμική ίση με το βάρος της επί το μισό πάχος της, και η δυναμική δεν μηδενιζόταν
// ποτέ τη στιγμή που η κινητική ήταν μέγιστη. Η αλλαγή είναι μια σταθερά για κάθε σώμα,
// οπότε οι μεταβολές της ενέργειας και η διατήρησή της μένουν ίδιες. Ένα τούβλο όρθιο
// έχει λίγη δυναμική, όση θα έδινε αν έπεφτε στο πλάι, όπως και στην πραγματικότητα.
//
// Το χαμηλότερο ύψος του κέντρου είναι η μικρότερη απόσταση του κέντρου μάζας από τις
// πλευρές του κυρτού περιβλήματος του σχήματος, γιατί σε αυτό ακουμπά το σώμα στο δάπεδο.
//
// Ένα σώμα που παραμορφώνεται μετριέται με το αρχικό του σχήμα. Αλλιώς, όσο βουλιάζει και
// απλώνει, η θέση αναφοράς θα κατέβαινε, η δυναμική θα ανέβαινε από το πουθενά και η
// θερμότητα μιας πλαστελίνης που έπεφτε έβγαινε 24 J αντί για 56 J.
const restCache = new WeakMap();
function restHeight(o) {
  const b = o.body, s = o.restShape ? { ...o.spec, ...o.restShape } : o.spec;
  if (s.kind === 'circle') return s.r;
  const src = s.points;
  const hit = restCache.get(o);
  if (hit && hit.src === src) return hit.h;
  // Το κέντρο μάζας στο σύστημα του σώματος. Για το αρχικό σχήμα ενός σώματος που
  // παραμορφώθηκε είναι το κέντρο του περιγράμματός του.
  let lx, ly;
  if (o.restShape && s.kind === 'poly') {
    [lx, ly] = centroid(s.points);
  } else {
    const p = b.translation(), a = b.rotation(), c = b.worldCom();
    const dx = c.x - p.x, dy = c.y - p.y, ca = Math.cos(a), sa = Math.sin(a);
    lx = ca * dx + sa * dy;
    ly = -sa * dx + ca * dy;
  }
  const pts = s.kind === 'poly' ? s.parts.flat() : s.points;
  const hull = convexHull(pts);
  let h = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const [x0, y0] = hull[i], [x1, y1] = hull[(i + 1) % hull.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-9) continue;
    h = Math.min(h, Math.abs((x1 - x0) * (ly - y0) - (y1 - y0) * (lx - x0)) / len);
  }
  if (!Number.isFinite(h)) h = 0;
  if (s.kind === 'line') h += s.lineR;
  restCache.set(o, { src, h });
  return h;
}

// Το ύψος του σώματος πάνω από τη χαμηλότερη θέση του, στη διεύθυνση της βαρύτητας. Με
// λοξή βαρύτητα μετριέται ως προς την αρχή των αξόνων και μπορεί να βγει αρνητικό.
function rawLift(o) {
  const b = o.body, g = physics.gOf(b), gm = Math.hypot(g.x, g.y), c = b.worldCom();
  return (gm > 0 ? -(g.x * c.x + g.y * c.y) / gm : -c.y) - restHeight(o);
}
const upright = (o) => { const g = physics.gOf(o.body); return Math.abs(g.x) < 1e-9 && g.y >= 0; };
function liftOf(o) {
  const h = rawLift(o);
  if (upright(o)) return Math.max(0, h);
  return h < 0 && h > -0.01 ? 0 : h;
}

// Η δυναμική και η κινητική ενέργεια ενός σώματος για τις ενδείξεις. Στο χτύπημα ένα σώμα
// βουλιάζει για μια στιγμή μερικά εκατοστά στο δάπεδο, μια σανίδα που έπεφτε από 2 m ως
// 8 εκατοστά. Με κατακόρυφη βαρύτητα η δυναμική τότε δεν βγαίνει αρνητική, αλλιώς η
// μέτρηση της ενέργειας θα κατέβαζε την αρχή της και η σανίδα θα έδειχνε δυναμική όταν
// ηρεμεί. Η ενέργεια του βυθίσματος αφαιρείται από την κινητική, γιατί αυτή τη στιγμή ένα
// μέρος της κίνησης έχει γίνει συμπίεση, όπως σε μια πραγματική αναπήδηση. Έτσι το σύνολο
// δεν πετάγεται στο χτύπημα, όπως πεταγόταν κατά 17 J σε ένα σώμα 1.224 J.
function partsOf(o) {
  const b = o.body, m = b.mass(), v = b.linvel(), w = b.angvel();
  let K = 0.5 * m * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w;
  if (pinnedAtCentre(o)) return { U: 0, K };
  const g = physics.gOf(b), mg = m * Math.hypot(g.x, g.y);
  const h = rawLift(o);
  if (upright(o)) {
    // Μια πλαστελίνη που ζουλήχτηκε έχει το κέντρο της πιο χαμηλά από το αρχικό σχήμα
    // ξαπλωμένο. Αυτή η διαφορά δεν είναι βύθισμα αλλά μέρος της παραμόρφωσης, οπότε δεν
    // αφαιρείται από την κινητική. Κρατιέται χωριστά, για τον λογαριασμό της θερμότητας.
    if (h < 0 && o.restShape) return { U: 0, K, neg: mg * h };
    if (h < 0) K = Math.max(0, K + mg * h);
    return { U: mg * Math.max(0, h), K, neg: 0 };
  }
  return { U: mg * (h < 0 && h > -0.01 ? 0 : h), K, neg: 0 };
}

function bodyEnergyNow(o) {
  const b = o.body;
  const { U, K } = partsOf(o);
  const D = o.deformE || 0;
  const Q = Math.max(0, (physics.heatOf.get(b) || 0) - D);
  return { U, K, D, Q };
}

// Ένα ελατήριο μαζί με τα σώματα που κρατά. Η δυναμική είναι η ελαστική του ελατηρίου
// και η βαρυτική των σωμάτων, η κινητική των σωμάτων. Ό,τι λείπει από την Έναρξη χάθηκε
// με την απόσβεση, την τριβή και τον αέρα, και δείχνεται ως θερμότητα.
function springEnergyNow(j) {
  const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
  const x = Math.hypot(B.x - A.x, B.y - A.y) - j.length;
  let U = 0.5 * j.k * x * x, Ug = 0, K = 0;
  for (const o of [j.a, j.b]) {
    if (!o || o.spec.fixed || !o.body || o.body.still) continue;
    const e = partsOf(o);
    Ug += e.U;
    K += e.K;
  }
  return { Us: U, Ug, K };
}

// Η δυναμική ενέργεια ενός ελατηρίου με ένα σώμα μετριέται από τη θέση όπου το σώμα
// ισορροπεί, γιατί εκεί είναι η πιο χαμηλή. Έτσι φαίνεται καθαρά πώς η δυναμική γίνεται
// κινητική και πάλι πίσω. Στη θέση ισορροπίας το ελατήριο έχει μακρύνει κατά m·g/k
// προς τη μεριά της βαρύτητας. Με δύο σώματα, ή χωρίς βαρύτητα, μετριέται από το δάπεδο.
function springRestPotential(j) {
  const ends = [j.a, j.b].filter((o) => o && !o.spec.fixed && o.body && !o.body.still);
  if (ends.length !== 1) return null;
  const o = ends[0], b = o.body, g = physics.gOf(b);
  const gm = Math.hypot(g.x, g.y);
  if (!(gm > 0) || !(j.k > 0)) return null;
  const mine = o === j.a ? j.la : j.lb;
  const P = toWorld(o, mine), A = j.a === o ? toWorld(j.b, j.lb) : toWorld(j.a, j.la);
  const m = b.mass(), c = b.worldCom();
  const stretch = (m * gm) / j.k;
  const ux = g.x / gm, uy = g.y / gm;
  const px = A.x + ux * (j.length + stretch), py = A.y + uy * (j.length + stretch);
  const cx = px + (c.x - P.x), cy = py + (c.y - P.y);
  return 0.5 * j.k * stretch * stretch - m * (g.x * cx + g.y * cy);
}

function updateSpringCard(el, j) {
  const e = springEnergyNow(j);
  let st = bodyEnergy.get(j);
  const mech = e.Us + e.Ug + e.K;
  if (!st) { st = { E0: mech, heat: 0, uLow: Math.min(0, e.Ug), max: 0 }; bodyEnergy.set(j, st); }
  if (state.sim === 'edit') { st.E0 = mech; st.heat = 0; st.rest = springRestPotential(j); } else if (state.sim === 'paused') st.E0 = mech + st.heat;
  else st.heat = Math.max(st.heat, st.E0 - mech);
  if (st.rest === undefined) st.rest = springRestPotential(j);
  st.uLow = Math.min(st.uLow, e.Ug);
  const U = st.rest === null ? e.Us + e.Ug - st.uLow : Math.max(0, e.Us + e.Ug - st.rest);
  const vals = { U, K: e.K, D: 0, Q: st.heat };
  const total = vals.U + vals.K + vals.Q;
  st.max = state.sim === 'edit' ? total : Math.max(st.max, total);
  const scale = st.max > 0 ? st.max : 1;
  const u = renderBars(el, vals, scale, false, false);
  let text = '';
  if (state.sim !== 'edit' && st.heat > 0.01 * scale && isBig()) text = t('springGave').replace('{e}', unitTextNote(st.heat, u));
  const note = el.querySelector('.energy-note');
  if (note.textContent !== text) note.textContent = text;
}

// Οι αριθμοί ενός παραθύρου γράφονται όλοι στην ίδια μονάδα, ώστε να συγκρίνονται με μια
// ματιά. Ποτέ mJ ή μJ, που δεν τα ξέρουν τα παιδιά. Οι μικρές ποσότητες γράφονται με δεκαδικά.
// Η ενέργεια γράφεται πάντα σε J, με τελεία στις χιλιάδες, π.χ. 13.000 J. Με kJ χωρίς
// δεκαδικά, πάνω από τα 10.000 J, μια κινητική 300 J γραφόταν 0 kJ και φαινόταν ότι το
// σώμα δεν κινείται. Τα kJ δεν είναι γνώριμα στο δημοτικό, ενώ οι χιλιάδες διαβάζονται.
function energyUnit(total) {
  const dec = total >= 10 ? 0 : total >= 1 ? 1 : total >= 0.1 ? 2 : 3;
  return { div: 1, name: 'J', dec };
}

function unitText(J, u, dec = u.dec) {
  const loc = lang() === 'el' ? 'el-GR' : 'en-GB';
  return `${(J / u.div).toLocaleString(loc, { minimumFractionDigits: dec, maximumFractionDigits: dec })} ${u.name}`;
}

// Για τις φράσεις κάτω από τις ράβδους, με ένα δεκαδικό ακόμη όταν η ποσότητα είναι μικρή,
// για να μη γράφει 2 J για 1,5 J.
const unitTextNote = (J, u) => unitText(J, u, u.dec === 0 && Math.abs(J) / u.div < 10 ? 1 : u.dec);

// Κάθε ράβδος στρογγυλεύεται έτσι ώστε οι αριθμοί που φαίνονται να δίνουν ακριβώς το
// σύνολο που φαίνεται. Αν στρογγυλευόταν η καθεμιά χωριστά, 39 και 160 και 160 θα έκαναν
// 359 ενώ το σύνολο είναι 362, και ένα παιδί που προσθέτει θα νόμιζε ότι κάτι χάθηκε.
// Τα στρογγυλά κομμάτια μοιράζονται σε όσες ράβδους έχουν το μεγαλύτερο υπόλοιπο.
function roundedParts(vals, keys, u) {
  const q = 10 ** u.dec / u.div;
  const raw = keys.map((k) => Math.max(0, vals[k] || 0) * q);
  const fl = raw.map(Math.floor);
  const target = Math.round(raw.reduce((a, b) => a + b, 0));
  const rest = target - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]);
  for (let n = 0; n < rest && n < order.length; n++) fl[order[n][1]]++;
  const parts = {};
  keys.forEach((k, i) => { parts[k] = fl[i] / q; });
  return { parts, total: target / q };
}

// Μια δυναμική ή κινητική που είναι σχεδόν μηδέν γράφεται 0, ώστε στο ψηλότερο και στο
// χαμηλότερο σημείο και σε ένα σώμα που ηρεμεί να φαίνεται καθαρά το μηδέν. Ένα σώμα
// ζωγραφισμένο με το χέρι, που δεν είναι τέλειος κύκλος, κάθεται στο δάπεδο λίγο πιο ψηλά
// από τη χαμηλότερη θέση του και έδειχνε 1 J δυναμική.
//
// Το όριο βγαίνει από την κατάσταση των σωμάτων και όχι από το σύνολο. Η κινητική γράφεται
// 0 όταν τα σώματα κινούνται πιο αργά από 2 cm/s, και η δυναμική όταν απέχουν λιγότερο από
// 5 χιλιοστά από τη χαμηλότερη θέση τους. Με όριο το 0,5% του συνόλου, όταν το Χέρι είχε
// δώσει πολλή ενέργεια που έγινε θερμότητα, ένα σώμα που ακόμη κυλούσε έδειχνε κινητική 0.
function snapLimits(list) {
  let M = 0, W = 0;
  for (const o of list) {
    if (!o || o.spec.fixed || isLiquid(o) || !o.body || o.body.still) continue;
    const g = physics.gOf(o.body), m = o.body.mass();
    M += m;
    W += m * Math.hypot(g.x, g.y);
  }
  return { u: W * 0.005, k: 0.5 * M * 0.02 ** 2 };
}

function snapTiny(vals, lim) {
  const smallU = vals.U < lim.u, smallK = vals.K < lim.k;
  if (smallU && smallK) {
    // Όταν είναι μικρές και οι δύο, μηδενίζονται μαζί και το υπόλοιπο πηγαίνει στις
    // απώλειες, αν υπάρχουν. Αν η μία έδινε το υπόλοιπο στην άλλη, η άλλη το έδινε πίσω.
    const rest = vals.U + vals.K;
    const key = (vals.Q || 0) >= (vals.D || 0) ? 'Q' : 'D';
    if ((vals[key] || 0) > 0) { vals[key] += rest; vals.U = 0; vals.K = 0; }
    else if (vals.U >= vals.K) { vals.U = rest; vals.K = 0; } else { vals.K = rest; vals.U = 0; }
    return;
  }
  if (smallU && vals.U > 0) { vals.K += vals.U; vals.U = 0; }
  if (smallK && vals.K > 0) { vals.U += vals.K; vals.K = 0; }
}

function renderBars(el, vals, scale, showD, unknownQ, showQ = true) {
  const big = isBig();
  // Οι απώλειες ενέργειας δεν είναι στο πρόγραμμα της Γ΄ και Δ΄, οπότε εκεί οι ράβδοι
  // δείχνουν μόνο πώς η δυναμική γίνεται κινητική και πάλι πίσω.
  if (!big) { showD = false; showQ = false; }
  const u = energyUnit(scale);
  el.querySelector('.ebar[data-e="D"]').hidden = !showD;
  el.querySelector('.ebar[data-e="Q"]').hidden = !showQ;
  // Χωρίς καμία από τις δύο ράβδους, φεύγει και ο τίτλος Απώλειες.
  el.querySelector('.ebar-group:not(.mech)').hidden = !showD && !showQ;
  const keys = ['U', 'K', 'D', 'Q'].filter((k) => (k !== 'D' || showD) && (k !== 'Q' || (showQ && !unknownQ)));
  const r = roundedParts(vals, keys, u);
  for (const bar of el.querySelectorAll('.ebar')) {
    const key = bar.dataset.e;
    const unknown = key === 'Q' && unknownQ;
    bar.classList.toggle('unknown', unknown);
    bar.querySelector('.efill').style.height = `${Math.min(100, Math.max(0, (vals[key] / scale) * 100))}%`;
    const text = unknown ? '?' : big && key in r.parts ? unitText(r.parts[key], u) : '';
    const b = bar.querySelector('b');
    if (b.textContent !== text) b.textContent = text;
  }
  // Το σύνολο, για να μη χρειάζεται να προσθέτει κανείς. Με κινητήρα δεν είναι γνωστό.
  const tot = el.querySelector('.energy-total');
  const ttext = big && !unknownQ ? t('energyTotal').replace('{e}', unitText(r.total, u)) : '';
  if (tot.textContent !== ttext) tot.textContent = ttext;
  tot.hidden = !ttext;
  return u;
}

function updateBodyCard(el, o) {
  if (!o.body || o.body.still) return;
  const e = bodyEnergyNow(o);
  const cur = e.U + e.K + e.D + e.Q;
  let st = bodyEnergy.get(o);
  if (!st) { st = { E0: cur, out: 0, uLow: Math.min(0, e.U), max: 0 }; bodyEnergy.set(o, st); }
  // Πριν από την Έναρξη δεν έχει γίνει καμία μεταφορά. Σε παύση η μεταφορά μένει ίδια,
  // ακόμη κι αν το Χέρι μετακινήσει το σώμα.
  if (state.sim === 'edit') { st.E0 = cur; st.out = 0; } else if (state.sim === 'paused') st.E0 = cur + st.out;
  else st.out = st.E0 - cur;
  st.uLow = Math.min(st.uLow, e.U);
  const vals = { U: e.U - st.uLow, K: e.K, D: e.D, Q: e.Q };
  // Όσο το σώμα δεν έδωσε ούτε πήρε ενέργεια, το σύνολο μένει ακριβώς της αρχής, όπως στην
  // Ενέργεια συστήματος, και τα ελάχιστα λάθη του υπολογισμού πηγαίνουν στην κινητική.
  if (isBig() && state.sim !== 'edit' && Math.abs(st.out) <= 0.002 * Math.max(st.max, 1e-9)) {
    vals.K = Math.max(0, st.E0 - st.uLow - vals.U - vals.D - vals.Q);
  }
  snapTiny(vals, snapLimits([o]));
  const total = vals.U + vals.K + vals.D + vals.Q;
  st.max = state.sim === 'edit' ? total : Math.max(st.max, total);
  const scale = st.max > 0 ? st.max : 1;
  const u = renderBars(el, vals, scale, deforms(o.spec) || e.D > 0, false);
  let text = '';
  if (state.sim !== 'edit' && Math.abs(st.out) > 0.01 * scale) {
    if (isBig()) text = t(st.out > 0 ? 'bodyGave' : 'bodyTook').replace('{e}', unitTextNote(Math.abs(st.out), u));
    else if (st.out < 0) text = t('bodyTookWords');
  }
  const note = el.querySelector('.energy-note');
  if (note.textContent !== text) note.textContent = text;
  const who = el.querySelector('.energy-who');
  if (who.textContent !== energyName(o)) who.textContent = energyName(o);
}

// Τα παραθυράκια των οργάνων σέρνονται από την κορυφή τους. Η θέση τους κρατιέται στη
// συσκευή και μένει πάντα μέσα στην οθόνη.
let windowZ = 4;

function placeWindow(el, x, y) {
  const r = el.getBoundingClientRect();
  const nx = Math.min(Math.max(x, 4), Math.max(4, window.innerWidth - r.width - 4));
  const ny = Math.min(Math.max(y, 4), Math.max(4, window.innerHeight - 44));
  el.classList.add('floating');
  el.style.left = `${nx}px`;
  el.style.top = `${ny}px`;
}

function makeDraggable(el) {
  const head = el.querySelector('.instrument-head');
  if (!head || head.classList.contains('drag-handle')) return;
  head.classList.add('drag-handle');
  const key = `physketch.win.${el.dataset.win}`;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) requestAnimationFrame(() => placeWindow(el, saved.x, saved.y));
  } catch (e) { /* δεν πειράζει */ }
  head.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('button')) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    // Το παράθυρο που πιάνεται έρχεται μπροστά από τα άλλα.
    el.style.zIndex = String(++windowZ);
    placeWindow(el, r.left, r.top);
    const move = (ev) => { if (ev.pointerId === e.pointerId) placeWindow(el, ev.clientX - dx, ev.clientY - dy); };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      try { localStorage.setItem(key, JSON.stringify({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) })); } catch (err) { /* δεν πειράζει */ }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    e.preventDefault();
  });
}

function keepWindowsOnScreen() {
  for (const el of document.querySelectorAll('.instrument.floating')) placeWindow(el, parseFloat(el.style.left), parseFloat(el.style.top));
}

// Ένα σώμα καρφωμένο στο φύλλο ακριβώς στο κέντρο του, όπως μια σταθερή τροχαλία ή ένα
// γρανάζι, μόνο γυρίζει. Δεν ανεβαίνει ούτε κατεβαίνει, οπότε η δυναμική του ενέργεια
// μένει πάντα ίδια και δεν παίρνει μέρος σε καμία μετατροπή. Γι' αυτό δεν μετρά στις
// ράβδους. Ένα εκκρεμές καρφωμένο στην άκρη του μετρά κανονικά.
// Οι πινέζες που κρατούν ένα σώμα στο φύλλο ή σε ακίνητο σώμα.
function axlePinsOf(o) {
  return joints.filter((j) => {
    if (j.kind !== 'pin') return false;
    const other = j.a === o ? j.b : j.b === o ? j.a : undefined;
    return other !== undefined && (!other || other.spec.fixed);
  });
}

function pinnedAtCentre(o) {
  const c = o.body.worldCom();
  const near = Math.max(0.002, 0.01 * (o.spec.radius || 0));
  return joints.some((j) => {
    if (j.kind !== 'pin') return false;
    const other = j.a === o ? j.b : j.b === o ? j.a : undefined;
    if (other === undefined || (other && !other.spec.fixed)) return false;
    const p = toWorld(o, j.a === o ? j.la : j.lb);
    return Math.hypot(p.x - c.x, p.y - c.y) < near;
  });
}

function energyNow() {
  let U = 0, K = 0, S = 0, neg = 0;
  for (const o of objects) {
    if (o.spec.fixed || isLiquid(o) || !o.body || o.body.still) continue;
    const e = partsOf(o);
    U += e.U;
    K += e.K;
    neg += e.neg || 0;
  }
  for (const j of joints) {
    if (j.kind !== 'spring') continue;
    const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
    const x = Math.hypot(B.x - A.x, B.y - A.y) - j.length;
    S += 0.5 * j.k * x * x;
  }
  return { U, K, S };
}

function updateInstruments() {
  if (state.stopwatch && !$('stopwatch').hidden) {
    const big = isBig();
    $('swTime').textContent = `${watchState.t.toFixed(big ? 2 : 1).replace('.', lang() === 'el' ? ',' : '.')} s`;
    const tg = $('swToggle');
    tg.setAttribute('aria-pressed', String(watchState.on));
    const label = t(watchState.on ? 'swStop' : 'swStart');
    if (tg.getAttribute('aria-label') !== label) {
      tg.setAttribute('aria-label', label);
      tg.title = label;
      tg.innerHTML = watchState.on
        ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
    }
    const z = $('swZero');
    if (z.getAttribute('aria-label') !== t('swZero')) { z.setAttribute('aria-label', t('swZero')); z.title = t('swZero'); }
  }
  if (!physics) return;
  layoutMeasureCards();
  layoutEnergyCards();
  for (const [target, el] of energyCards) (isSpringTarget(target) ? updateSpringCard : updateBodyCard)(el, target);
  if (!state.energy) return;
  const e = energyNow();
  const es = energyState;
  // Η μηχανική ενέργεια για τον λογαριασμό της θερμότητας, με όση δυναμική έχασε μια
  // πλαστελίνη που ζουλήχτηκε κάτω από τη θέση αναφοράς της.
  const mech = e.U + e.K + e.S + (e.neg || 0);
  const work = physics.workIn;
  const gb = physics.twin ? physics.twin.gravity : { x: '', y: '' };
  const sigNow = `${objects.length}:${joints.length}:${physics.gravity.x}:${physics.gravity.y}:${gb.x}:${gb.y}`;
  // Η αρχή της μέτρησης, ώστε η θερμότητα να μείνει ίδια.
  const D = physics.deformEnergy;
  if (state.sim !== 'running' || sigNow !== es.sig) {
    es.E0 = mech + es.heat - work + D;
    es.sig = sigNow;
  }
  // Η θερμότητα μόνο μεγαλώνει, όπως στην πραγματικότητα. Ο υπολογισμός της μηχανής
  // ανεβοκατεβάζει λίγο τη μηχανική ενέργεια, κυρίως στα ελατήρια. Τότε η θερμότητα μένει
  // ίδια και το σύνολο ξεφεύγει για λίγο, χωρίς να μετακινείται η αρχή της μέτρησης.
  // Αν μετακινούνταν, κάθε τέτοια μικρή ταλάντωση θα πρόσθετε λίγη θερμότητα από το
  // πουθενά και το σύνολο θα μεγάλωνε σιγά σιγά.
  if (state.sim === 'edit') es.heat = 0;
  else es.heat = Math.max(es.heat, es.E0 + work - mech - D);
  // Με λοξή βαρύτητα η δυναμική ενέργεια μπορεί να βγει αρνητική. Τότε μετριέται από το
  // πιο χαμηλό σημείο που έχει φτάσει.
  es.uLow = Math.min(es.uLow, e.U);
  const motor = joints.some((j) => j.kind === 'pin' && j.motor && j.a && !j.a.spec.fixed);
  // Η ενέργεια των ελατηρίων είναι κι αυτή δυναμική, η ελαστική.
  const vals = { U: e.U - es.uLow + e.S, K: e.K, D, Q: motor ? 0 : es.heat };
  const total = vals.U + vals.K + vals.D + vals.Q;
  es.max = state.sim === 'edit' ? total : Math.max(es.max, total);
  const scale = es.max > 0 ? es.max : 1;
  // Οι Απώλειες του συστήματος φαίνονται μόνο όταν αρχίσουν στ' αλήθεια. Η Θερμότητα
  // όταν η τριβή, ο αέρας, το νερό ή ένα χτύπημα πάρουν ενέργεια, και η Παραμόρφωση όταν
  // παραμορφωθεί κάποιο σώμα. Ένα μικρό κατώφλι, 0,5% του συνόλου, κρύβει τα ελάχιστα
  // λάθη του υπολογισμού. Όταν εμφανιστούν μένουν ως την Επιστροφή, για να μην αναβοσβήνουν.
  if (state.sim !== 'edit') {
    if (vals.Q > 0.005 * scale) es.showQ = true;
    if (D > 0.005 * scale) es.showD = true;
  }
  // Η διατήρηση της ενέργειας φαίνεται ακριβώς. Ο υπολογισμός της μηχανής ανεβοκατεβάζει
  // λίγο τη μηχανική ενέργεια, και το σύνολο στις ράβδους πήγαινε από 697 σε 698 J και πίσω.
  // Στην Ε΄ και ΣΤ΄ το σύνολο είναι πάντα η ενέργεια της αρχής, μαζί με όση έδωσε ή πήρε το
  // Χέρι, το νερό ή ο άνεμος. Η κινητική είναι το σύνολο μείον τις άλλες ράβδους που
  // φαίνονται, οπότε τα ελάχιστα λάθη και οι απώλειες κάτω από το 0,5%, που δεν φαίνονται
  // ακόμη, πηγαίνουν σε αυτήν. Η διαφορά από την πραγματική κινητική είναι το πολύ λίγα
  // χιλιοστά του συνόλου. Στη Γ΄ και Δ΄ το σύνολο δεν γράφεται, οπότε οι ράβδοι μένουν όπως
  // μετριούνται, και η κινητική μικραίνει όταν ένα σώμα φρενάρει.
  if (isBig() && !motor) {
    const tot = es.E0 + work - es.uLow;
    const other = (es.showD ? vals.D : 0) + (es.showQ ? vals.Q : 0);
    if (!es.showD) vals.D = 0;
    if (!es.showQ) vals.Q = 0;
    vals.U = Math.min(vals.U, Math.max(0, tot - other));
    vals.K = Math.max(0, tot - other - vals.U);
    // Αν οι απώλειες ξεπερνούν λίγο το σύνολο, μικραίνει η θερμότητα, ώστε το σύνολο να
    // μένει ίδιο. Συμβαίνει με μια πλαστελίνη που ζουλήχτηκε, όπου η δυναμική που έχασε
    // λογαριάζεται στη θερμότητα, ενώ η δυναμική δεν γράφεται κάτω από το μηδέν.
    const over = vals.U + vals.K + vals.D + vals.Q - tot;
    if (over > 0) vals.Q = Math.max(0, vals.Q - over);
    snapTiny(vals, snapLimits(objects));
  }
  const u = renderBars($('energyCard'), vals, scale, es.showD, motor, es.showQ);
  const note = $('energyCard').querySelector('.energy-note');
  // Σε παύση μένει η τελευταία φράση, για να διαβαστεί με την ησυχία μας.
  const cause = motor || state.sim === 'edit' || !isBig() ? null : state.sim === 'running' ? heatCause(es.heat, scale) : es.cause;
  const text = motor ? t('energyMotor') : cause ? t(`heatFrom_${cause}`) : '';
  if (note.textContent !== text) note.textContent = text;
  const flow = $('energyCard').querySelector('.energy-flow');
  const ftext = state.sim === 'edit' ? '' : flowText(scale, u);
  if (flow.textContent !== ftext) flow.textContent = ftext;
  flow.hidden = !ftext;
}

// Το σύνολο των ράβδων αλλάζει μόνο όταν δίνει ή παίρνει ενέργεια κάτι έξω από τα
// σώματα: το Χέρι, το νερό, που ανεβαίνει όταν βουλιάζει κάτι μέσα του, και ο άνεμος.
// Μια γραμμή κάτω από τις ράβδους λέει πόση έδωσε ή πήρε το καθένα από την Έναρξη,
// ώστε το άθροισμα να εξηγείται πάντα. Ό,τι είναι κάτω από 0,2% του συνόλου δεν γράφεται.
function flowText(scale, u) {
  const big = isBig();
  const parts = [];
  for (const who of ['hand', 'water', 'wind']) {
    const w = physics.workBy[who];
    if (!(Math.abs(w) > 0.002 * scale)) continue;
    const verb = t(w > 0 ? `flow_${who}_gave` : `flow_${who}_took`);
    parts.push(verb.replace('{e}', big ? unitTextNote(Math.abs(w), u) : t('flowEnergy')));
  }
  if (!parts.length) return '';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} ${t('flowAnd')} ${parts[parts.length - 1]}`;
  return t('flowSince').replace('{list}', list);
}

// Θερμόμετρα. Η θερμοκρασία είναι 20 βαθμοί συν τη θερμότητα από την τριβή, διά τη
// μάζα και την ειδική θερμότητα του υλικού.
function bodyTemp(o) {
  const Q = physics.heatOf.get(o.body) || 0;
  const c = o.spec.mat.heat || MATERIAL_BY_ID[o.spec.material]?.heat || 1000;
  return 20 + Q / (Math.max(o.body.mass(), 1e-12) * c);
}

// Η ένδειξη κάθε ζυγαριάς. Ακολουθεί το φορτίο με μια μικρή καθυστέρηση, όπως μια
// αληθινή ζυγαριά που ηρεμεί, ώστε τα ελάχιστα τρεμοπαίγματα της μηχανής να μη φαίνονται.
let scaleRead = new WeakMap();
function readScales() {
  for (const o of objects) {
    if (!o.spec.scaleDevice || !o.body) continue;
    const kg = physics.loadOn(o.body) / 9.81;
    const prev = scaleRead.get(o) ?? kg;
    scaleRead.set(o, prev + (kg - prev) * Math.min(1, physics.dt / 0.25));
  }
}

function scaleText(kg) {
  // Μια ζυγαριά δείχνει μηδέν για ό,τι είναι λιγότερο από ένα γραμμάριο.
  if (!(kg > 0.0005)) kg = 0;
  const d = kg < 10 ? (isBig() ? 2 : 1) : kg < 100 ? 1 : 0;
  return `${numText(kg, d)} kg`;
}

function drawScales() {
  const k = state.ppm;
  for (const o of objects) {
    const S = o.spec.scaleDevice;
    if (!S || !o.body) continue;
    if (state.sim === 'edit') scaleRead.delete(o);
    const p = o.body.translation(), a = o.body.rotation();
    const w = S.w * k, h = S.h * k;
    if (w < 24 || h < 10) continue;
    ctx.save();
    ctx.translate(p.x * k, p.y * k);
    ctx.rotate(a);
    ctx.translate(S.c[0] * k, S.c[1] * k);
    ctx.fillStyle = '#2f3a2f';
    ctx.strokeStyle = '#fffdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(6, h / 4));
    ctx.fill();
    ctx.stroke();
    const text = scaleText(scaleRead.get(o) || 0);
    let size = Math.min(h * 0.62, 26);
    ctx.font = `700 ${size}px Comfortaa, system-ui, sans-serif`;
    const tw = ctx.measureText(text).width;
    if (tw > w * 0.88) { size *= (w * 0.88) / tw; ctx.font = `700 ${size}px Comfortaa, system-ui, sans-serif`; }
    ctx.fillStyle = '#c9f0b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }
}

// Το θερμόμετρο ανήκει στον κόσμο της Θερμότητας, που δεν έχει φτιαχτεί ακόμη, οπότε στον
// κόσμο της Κίνησης δεν φαίνεται. Ο κώδικας μένει, για να χρησιμοποιηθεί εκεί.
const THERMOMETER = false;

function drawThermometers() {
  // Το θερμόμετρο δείχνει τη θερμότητα από την τριβή, μια απώλεια, οπότε μόνο στην Ε΄ και ΣΤ΄.
  if (!THERMOMETER || !physics || !isBig()) return;
  const k = state.ppm;
  const big = isBig();
  ctx.save();
  ctx.font = '700 12px Comfortaa, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const o of objects) {
    if (!o.spec.showTemp || o.spec.fixed || isLiquid(o) || !o.body || o.body.still) continue;
    const T = bodyTemp(o);
    const dT = T - 20;
    const text = big ? `${T.toFixed(4).replace('.', lang() === 'el' ? ',' : '.')} °C`
      : t(dT < 1e-4 ? 'tempSame' : dT < 0.1 ? 'tempTiny' : dT < 2 ? 'tempSome' : 'tempMuch');
    const c = o.body.worldCom();
    const r = Math.max(boundRadius(o.spec) * k * 0.75, 14);
    const x = c.x * k + r, y = c.y * k - r;
    // Ένα μικρό θερμόμετρο, που γεμίζει λίγο όσο ζεσταίνεται το σώμα.
    const fill = Math.min(1, Math.log10(1 + dT * 1e4) / 5);
    ctx.fillStyle = '#fffdf6';
    ctx.strokeStyle = '#7a4a3a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - 3, y - 16, 6, 18, 3); else ctx.rect(x - 3, y - 16, 6, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(x - 1.5, y - 4 - 10 * fill, 3, 4 + 10 * fill);
    ctx.beginPath();
    ctx.arc(x, y + 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,253,247,0.92)';
    ctx.lineWidth = 4;
    ctx.strokeText(text, x + 9, y - 4);
    ctx.fillStyle = '#c0392b';
    ctx.fillText(text, x + 9, y - 4);
  }
  ctx.restore();
}

// Παραμόρφωση στα χτυπήματα
//
// Ένα σώμα που παραμορφώνεται συμπιέζεται κατά τη διεύθυνση του χτυπήματος, με κέντρο
// το σημείο της επαφής, και απλώνει στο πλάι όσο χρειάζεται για να μείνει ίδιος ο
// όγκος, όπως η πλαστελίνη. Το έργο για μια συμπίεση κατά s είναι Y·V·ln(1/s), όπου Y η
// πίεση που αντέχει το υλικό και V ο όγκος. Το μεγαλύτερο μέρος της ενέργειας που χάνεται
// στο χτύπημα, το 90%, πάει στην παραμόρφωση, όσο το υλικό μπορεί να την πάρει. Μια
// αλλαγή κάτω από 0,3% δεν φαίνεται, οπότε τότε δεν γίνεται τίποτα και η ενέργεια μένει
// θερμότητα. Έτσι η πλαστελίνη βουλιάζει, ενώ ο σίδηρος και η πέτρα χρειάζονται τεράστια
// χτυπήματα. Ένα σώμα δεν συμπιέζεται κάτω από το ένα τέταρτο του αρχικού πάχους του.
// Στην πραγματικότητα το μεγαλύτερο μέρος αυτής της ενέργειας ζεσταίνει τελικά το ίδιο
// το σώμα, οπότε προστίθεται και στο θερμόμετρό του.

const SHAPE_KEYS = ['kind', 'r', 'points', 'parts', 'radius', 'charWidth'];

function restoreShape(o) {
  if (!o.restShape) return;
  for (const k of SHAPE_KEYS) {
    if (o.restShape[k] === undefined) delete o.spec[k];
    else o.spec[k] = o.restShape[k];
  }
  delete o.restShape;
  o.squash = 1;
  rebuildBody(o);
}

function deformObject(imp) {
  const o = imp.o;
  if (!objects.includes(o) || !deforms(o.spec)) return;
  const s = o.spec;
  const mat = s.mat || {};
  const Y = mat.yield === undefined ? (MATERIAL_BY_ID[s.material]?.yield ?? 1e7) : mat.yield;
  if (!(Y > 0)) return;
  const V = bodyVolume(s);
  if (!(V > 0)) return;
  const total = o.squash || 1;
  const minS = Math.max(0.5, 0.25 / total);
  let f = Math.exp((-0.9 * imp.loss) / (Y * V));
  if (f < minS) f = minS;
  if (1 - f < 0.003) return;
  const W = Y * V * Math.log(1 / f);
  if (!o.restShape) {
    o.restShape = {};
    for (const k of SHAPE_KEYS) o.restShape[k] = s[k] === undefined ? undefined : JSON.parse(JSON.stringify(s[k]));
  }
  o.squash = total * f;
  // Στις τοπικές συντεταγμένες του σώματος.
  const b = o.body, pos = b.translation(), a = b.rotation();
  const c = Math.cos(a), sn = Math.sin(a);
  const nl = { x: imp.nx * c + imp.ny * sn, y: -imp.nx * sn + imp.ny * c };
  const tl = { x: -nl.y, y: nl.x };
  const dx = imp.px - pos.x, dy = imp.py - pos.y;
  const ql = { x: dx * c + dy * sn, y: -dx * sn + dy * c };
  const map = ([x, y]) => {
    const ex = x - ql.x, ey = y - ql.y;
    const dn = (ex * nl.x + ey * nl.y) * f, dt = (ex * tl.x + ey * tl.y) / f;
    return [ql.x + dn * nl.x + dt * tl.x, ql.y + dn * nl.y + dt * tl.y];
  };
  if (s.kind === 'circle') {
    // Ένα πολύγωνο 28 πλευρών με το ίδιο εμβαδόν με τον κύκλο, ώστε να μείνει ίδια η μάζα.
    const n = 28, R = s.r * Math.sqrt(Math.PI / ((n / 2) * Math.sin((2 * Math.PI) / n)));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      pts.push([R * Math.cos(th), R * Math.sin(th)]);
    }
    s.kind = 'poly';
    s.points = pts;
    s.parts = [pts];
  }
  s.points = s.points.map(map);
  s.parts = s.parts.map((p) => p.map(map));
  s.radius = boundRadius(s);
  rebuildBody(o);
  physics.deformEnergy += W;
  o.deformE = (o.deformE || 0) + W;
  physics.heatOf.set(o.body, (physics.heatOf.get(o.body) || 0) + W);
}

function speedText(v) {
  if (v < 5e-7) return '0 m/s';
  if (v < 1e-3) return `${sig(v * 1e3, 2)} mm/s`;
  if (v < 0.1) return `${sig(v * 100, 2)} cm/s`;
  return `${sig(v, 2)} m/s`;
}

function drawVelocities(labels) {
  if (isSmall() || state.sim === 'edit') return;
  const k = state.ppm;
  const cap = Math.min(state.W, state.H) * 0.4;
  for (const o of objects) {
    if (!o.spec.showVelocity || o.spec.fixed || isLiquid(o) || !o.body) continue;
    const v = o.body.linvel();
    const sp = Math.hypot(v.x, v.y);
    const com = o.body.worldCom();
    const cx = com.x * k, cy = com.y * k;
    const L = Math.min(sp * VEL_TIME * k, cap);
    const vals = isBig();
    if (L < 4) {
      // Τόσο αργά που το βέλος δεν φαίνεται. Η ετικέτα λέει την ταχύτητα ή ότι δεν κινείται.
      const text = vals ? `${t('velocity')} ${speedText(sp)}` : t('notMoving');
      labels.push({ text, x: cx, y: cy - 10, dir: 'up', color: VEL_COLOR });
      continue;
    }
    const ux = v.x / sp, uy = v.y / sp;
    drawArrow(cx, cy, cx + ux * L, cy + uy * L, VEL_COLOR, 4, [9, 6]);
    const dir = Math.abs(uy) < Math.abs(ux) ? (ux > 0 ? 'right' : 'left') : uy > 0 ? 'down' : 'up';
    labels.push({ text: vals ? `${t('velocity')} ${speedText(sp)}` : t('velocity'), x: cx + ux * L, y: cy + uy * L, dir, color: VEL_COLOR });
  }
}

// Χρόνος

function setSim(mode) {
  const fromEdit = state.sim === 'edit';
  // Η Επιστροφή μετά από μια δοκιμή με πρόβλεψη ρωτά αν έγινε όπως την πρόβλεψε το παιδί.
  if (mode === 'edit' && !fromEdit && reflect.armed && simTime >= 1) showReflect();
  if (mode === 'edit' || state.sim === 'edit') {
    clearTrails();
    if (physics) physics.clearHeat();
    for (const o of objects) o.deformE = 0;
    resetEnergy();
    // Το χρονόμετρο μηδενίζει με την Έναρξη και ξεκινά μόνο του.
    watchState.t = 0;
    watchState.on = mode !== 'edit';
  }
  state.sim = mode;
  updateInstruments();
  updateUi();
  // Αν με την Έναρξη δεν μπορεί να κινηθεί τίποτα, ένα μήνυμα εξηγεί γιατί, αντί να
  // περιμένει το παιδί χωρίς να ξέρει τι φταίει. Αν μπορεί, ελέγχεται σε λίγο.
  if (mode === 'paused' && reflect.armed && simTime >= 1 && !extreme.pausing) showReflect();
  if (mode === 'running') { extreme.P = null; extreme.peak = 0; }
  if (mode === 'running' && fromEdit) {
    hideReflect();
    reflect.armed = state.predictions.length > 0;
    const movable = objects.some((o) => !o.spec.fixed && !isLiquid(o));
    if (objects.length && !movable) toast('startNoMovable');
    else if (state.predictions.length) toast('predictCompare');
    stillCheck = movable;
    // Η πρώτη γραμμή των μετρήσεων είναι η στιγμή της Έναρξης, πριν από το πρώτο βήμα.
    recordMeasures();
  }
  if (mode === 'edit') stillCheck = false;
}

// Ένα δευτερόλεπτο μετά την Έναρξη: αν κανένα σώμα δεν κουνήθηκε, ένα μήνυμα λέει
// γιατί, χωρίς βαρύτητα ή επειδή όλα ισορροπούν, και τι μπορεί να δοκιμάσει το παιδί.
let stillCheck = false;
function checkStill() {
  stillCheck = false;
  const tol = Math.max(0.003, 3 / state.ppm);
  const moved = objects.some((o) => {
    if (o.spec.fixed || isLiquid(o) || !o.body) return false;
    const p = o.body.translation();
    return Math.hypot(p.x - o.home.x, p.y - o.home.y) > tol || Math.abs(o.body.rotation() - (o.home.a || 0)) > 0.02;
  });
  if (moved) return;
  const gA = physics.gravity, tw = physics.twin;
  const noPush = Math.hypot(gA.x, gA.y) < 1e-6 && !physics.wind.x && (!tw || (Math.hypot(tw.gravity.x, tw.gravity.y) < 1e-6 && !tw.wind.x));
  toast(noPush ? 'startNoGravity' : 'startStill');
}

// Σταμάτημα στα άκρα. Η κίνηση σταματά μόνη της στο ψηλότερο σημείο, όπου η δυναμική
// ενέργεια είναι η μεγαλύτερη, και στο χαμηλότερο, όπου είναι η μεγαλύτερη η κινητική.
// Με 60 εικόνες το δευτερόλεπτο η οθόνη σχεδόν ποτέ δεν πέφτει ακριβώς πάνω σε αυτές τις
// στιγμές, οπότε η δυναμική ή η κινητική δεν φαινόταν ποτέ μηδέν. Εδώ το τελευταίο βήμα
// μικραίνει όσο χρειάζεται για να τελειώσει ακριβώς εκεί.
//
// Το ψηλότερο και το χαμηλότερο σημείο μιας κίνησης είναι εκεί όπου η ισχύς της βαρύτητας,
// το άθροισμα του m·g·v όλων των σωμάτων, αλλάζει πρόσημο. Από τα δύο τελευταία βήματα
// βγαίνει πότε θα μηδενιστεί. Στην ελεύθερη πτώση αλλάζει γραμμικά, οπότε η στιγμή βγαίνει
// ακριβώς. Ένα σώμα που πέφτει στο δάπεδο έχει το χαμηλότερο σημείο τη στιγμή που το
// αγγίζει, και αυτή βγαίνει από την απόσταση του χαμηλότερου σημείου του από το δάπεδο, με
// τον τρόπο που προχωρά η μηχανή, πρώτα η ταχύτητα και μετά η θέση. Ένα σώμα που ηρεμεί
// δεν σταματά τίποτα, γιατί μετρά μόνο μια κίνηση με κατακόρυφη ταχύτητα πάνω από 5 cm/s.
const extreme = { P: null, peak: 0, skip: 0, pausing: false };
function gravityPower() {
  let P = 0, scale = 0;
  for (const o of objects) {
    if (o.spec.fixed || isLiquid(o) || !o.body || o.body.still || pinnedAtCentre(o)) continue;
    const b = o.body, g = physics.gOf(b), v = b.linvel(), m = b.mass();
    P += m * (g.x * v.x + g.y * v.y);
    scale += m * Math.hypot(g.x, g.y);
  }
  return { P, scale };
}

// Πόσο πάνω από το δάπεδο είναι το χαμηλότερο σημείο ενός σώματος.
function clearanceOf(o) {
  const b = o.body;
  if (o.spec.kind === 'circle') return -b.worldCom().y - o.spec.r;
  let low = -Infinity;
  for (const part of worldPieces(o.spec, b.translation(), b.rotation())) for (const p of part) low = Math.max(low, p[1]);
  return -low;
}

function extremeStep() {
  if (physics.grab) { extreme.P = null; extreme.peak = 0; return false; }
  const dt = physics.dt;
  const { P, scale } = gravityPower();
  const prev = extreme.P;
  extreme.P = P;
  if (!(scale > 0)) return false;
  extreme.peak = Math.max(extreme.peak, Math.abs(P));
  if (extreme.skip > 0) { extreme.skip--; return false; }
  const moving = extreme.peak > scale * 0.05;
  let tStop = Infinity, kind = null;
  // Ένα σώμα που θα αγγίξει το δάπεδο μέσα στο επόμενο βήμα.
  for (const o of objects) {
    if (o.spec.fixed || isLiquid(o) || !o.body || o.body.still || pinnedAtCentre(o) || !upright(o)) continue;
    const b = o.body, gm = physics.gOf(b).y, vg = b.linvel().y;
    if (vg < 0.05 || gm <= 0) continue;
    const c = clearanceOf(o);
    if (c <= 0.001 || (vg + gm * dt) * dt < c) continue;
    const t = (-vg + Math.sqrt(vg * vg + 4 * gm * c)) / (2 * gm);
    if (t < tStop) { tStop = t; kind = 'low'; }
  }
  if (moving && prev !== null && P !== 0) {
    const slope = (P - prev) / dt;
    if (prev !== 0 && Math.sign(prev) !== Math.sign(P)) {
      // Το πρόσημο άλλαξε ήδη, για παράδειγμα σε μια αναπήδηση πάνω σε ένα ακίνητο σώμα.
      // Η κίνηση σταματά εδώ, ένα βήμα μετά.
      return pauseAtExtreme(prev < 0 ? 'high' : 'low');
    }
    if (slope !== 0 && Math.sign(P + slope * dt) !== Math.sign(P)) {
      const t = -P / slope;
      if (t > 0 && t <= dt && t < tStop) { tStop = t; kind = P < 0 ? 'high' : 'low'; }
    }
  }
  if (!kind) return false;
  physics.dt = Math.max(tStop, 1e-5);
  physics.world.timestep = physics.dt;
  try {
    physics.step(objects);
    afterStep();
  } finally {
    physics.dt = dt;
    physics.world.timestep = dt;
  }
  return pauseAtExtreme(kind);
}

function pauseAtExtreme(kind) {
  extreme.P = null;
  extreme.peak = 0;
  extreme.skip = 2;
  extreme.pausing = true;
  setSim('paused');
  extreme.pausing = false;
  // Αν η κινητική στο ψηλότερο ή η δυναμική στο χαμηλότερο σημείο δεν είναι μηδέν, το
  // μήνυμα λέει γιατί. Ένα ακανόνιστο σώμα πετάγεται στο χτύπημα λίγο στο πλάι και γυρίζει,
  // οπότε στο ψηλότερο σημείο κρατά κινητική, και μπορεί να ακουμπήσει το δάπεδο με μια
  // στενή πλευρά, οπότε στο χαμηλότερο κρατά δυναμική. Ένα βαρίδι σε σχοινί δεν φτάνει ποτέ
  // στο δάπεδο. Όλα αυτά είναι σωστά, αλλά ένα παιδί περιμένει να δει μηδέν.
  const e = energyNow(), tot = e.U + e.K + e.S;
  if (kind === 'high') toast(tot > 0 && e.K > 0.01 * tot ? 'extremeHighMoving' : 'extremeHigh');
  else toast(tot > 0 && e.U + e.S > 0.01 * tot ? 'extremeLowRaised' : 'extremeLow');
  return true;
}

function setExtremes(on) {
  state.extremes = on;
  $('extremeBtn').setAttribute('aria-pressed', String(on));
  extreme.P = null;
  extreme.peak = 0;
}

function togglePlay() {
  setSim(state.sim === 'running' ? 'paused' : 'running');
}

function resetWorld() {
  for (const o of objects) restoreShape(o);
  for (const o of objects) physics.placeAt(o.body, o.home);
  for (const o of objects) syncWorldPins(o);
  // Τα υγρά ξαναχύνονται όπως ήταν, και τα σώματα αδειάζουν.
  pourSig = '';
  physics.pocketState = new WeakMap();
  physics.gearLinks.clear();
  physics.gearAngle = new WeakMap();
  physics.clearForces();
  setSim('edit');
}

// Κλίμακα, δηλαδή απόσταση της κάμερας

// Ο κόσμος δεν αλλάζει καθόλου. Αλλάζει μόνο πόσο μακριά είναι η κάμερα. Το δάπεδο
// μένει στο ίδιο ύψος της οθόνης και το κέντρο της εικόνας μένει ίδιο, οπότε όλα
// μικραίνουν ή μεγαλώνουν γύρω από αυτό. Μπορεί να γίνει και την ώρα της κίνησης.
function setViewWidth(newW) {
  if (Math.abs(newW - state.viewW) < 1e-6) return;
  state.viewW = newW;
  state.ppm = state.W / newW;
  clampCamera();
}

// Το υλικό του δαπέδου. Οι έτοιμες επιλογές έχουν τιμές κοντά στις πραγματικές.
// Στο δικό μου δάπεδο η τριβή και η αντίσταση κύλισης ρυθμίζονται με ρυθμιστικά.
const groundMaterial = () => GROUNDS.find((g) => g.id === state.groundId) || GROUNDS[0];

function setGround(id) {
  state.groundId = id;
  applyWorldSettings();
  updateGroundUi();
}

// Οι εικόνες του δαπέδου. Με Δίδυμο κόσμο ο Β έχει τη δική του, από τη μεριά του.
function refreshGrounds() {
  if (!state.W) return;
  state.ground = makeGround(recGround(recA()));
  state.groundB = state.twin ? makeGround(recGround(recB())) : null;
}

function rollingWord(r) {
  return t(r < 0.003 ? 'amountLittle' : r < 0.03 ? 'amountSome' : 'amountMuch');
}

function frictionWord(f) {
  return t(f < 0.2 ? 'amountLittle' : f < 0.6 ? 'amountSome' : 'amountMuch');
}

function updateGroundUi() {
  const gm = groundMaterial();
  document.querySelectorAll('[data-ground]').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.ground === state.groundId));
  });
  $('groundCustom').hidden = !gm.custom;
  const fmt = (x, d) => x.toLocaleString(lang() === 'el' ? 'el-GR' : 'en-GB', { maximumFractionDigits: d });
  $('groundFrictionOut').textContent = `${frictionWord(gm.friction)}, ${fmt(gm.friction, 2)}`;
  $('groundRollingOut').textContent = `${rollingWord(gm.rolling)}, ${fmt(gm.rolling, 4)}`;
  $('groundSummary').textContent = `${t('groundFriction')} ${frictionWord(gm.friction)}, ${t('groundRolling').toLowerCase()} ${rollingWord(gm.rolling)}`;
}

function buildGroundChoices() {
  const box = $('groundChoices');
  box.innerHTML = '';
  for (const g of GROUNDS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.ground = g.id;
    if (g.custom) b.classList.add('only-big');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = g.color;
    const label = document.createElement('span');
    label.dataset.i18n = g.id;
    label.textContent = t(g.id);
    b.append(dot, label);
    b.addEventListener('click', () => { setGround(g.id); commitWorld(); });
    box.append(b);
  }
  const custom = GROUNDS.find((g) => g.custom);
  const fs = $('groundFriction'), rs = $('groundRolling');
  fs.value = Math.round(custom.friction * 100);
  rs.value = logToValue(custom.rolling, ROLLING_MIN, ROLLING_MAX);
  fs.addEventListener('input', () => { custom.friction = +fs.value / 100; setGround(custom.id); });
  rs.addEventListener('input', () => { custom.rolling = valueToLog(+rs.value, ROLLING_MIN, ROLLING_MAX); setGround(custom.id); });
}

// Πίνακας σώματος
//
// Ένα πάτημα με το Χέρι πάνω σε ένα σώμα, χωρίς σύρσιμο, ανοίγει τον πίνακά του.
// Εκεί φαίνονται η μάζα και το βάρος του και αλλάζουν η μάζα, το πάχος, το υλικό
// και το αν κινείται. Κάθε αλλαγή αναιρείται. Η μάζα μπορεί να οριστεί με το χέρι,
// από ένα εκατομμυριοστό του γραμμαρίου έως δέκα τόνους. Τότε κλειδώνει και μένει
// ίδια ακόμη κι αν αλλάξει το υλικό ή το πάχος, μέχρι να ξεκλειδωθεί.

const MASS_MIN = 1e-9;     // 1 μg σε kg
const MASS_MAX = 1e4;      // 10 t
const THICK_MIN = 1e-4;    // 0,1 mm
const THICK_MAX = 1;       // 1 m
const SHEET_MIN = 1e-5;    // 0,01 mm, σαν αλουμινόχαρτο

let panelObj = null;
let pendingEdit = null;

const specProps = (s) => ({
  material: s.material, mat: { ...s.mat }, fixed: s.fixed, massLock: s.massLock || null, thickness: s.thickness,
  sheet: s.sheet || null,
});

// Σημαντικά ψηφία, με την υποδιαστολή της γλώσσας.
function sig(x, digits = 3) {
  const n = Number(x.toPrecision(digits));
  return n.toLocaleString(lang() === 'el' ? 'el-GR' : 'en-GB', { maximumFractionDigits: 12 });
}

function massText(kg) {
  if (kg < 1e-6) return `${sig(kg * 1e9)} μg`;
  if (kg < 1e-3) return `${sig(kg * 1e6)} mg`;
  if (kg < 1) return `${sig(kg * 1e3)} g`;
  if (kg < 1000) return `${sig(kg)} kg`;
  return `${sig(kg / 1000)} t`;
}

// Η μάζα με λέξεις, για τους Μεσαίους.
function massWord(kg) {
  return t(kg < 0.05 ? 'massTiny' : kg < 1 ? 'massLight' : kg < 10 ? 'massMedium' : kg < 100 ? 'massHeavy' : 'massHuge');
}

function forceText(n) {
  if (n === 0) return '0 N';
  if (n < 1e-6) return `${sig(n * 1e9)} nN`;
  if (n < 1e-3) return `${sig(n * 1e6)} μN`;
  if (n < 1) return `${sig(n * 1e3)} mN`;
  return `${sig(n)} N`;
}

function thicknessText(m) {
  if (m < 0.01) return `${sig(m * 1000, 2)} mm`;
  if (m < 1) return `${sig(m * 100, 2)} ${t('cmShort')}`;
  return `${sig(m, 2)} ${t('meterShort')}`;
}

// Όγκος σε λίτρα, ή σε ml για λίγο υγρό.
function volText(m3) {
  const l = m3 * 1000;
  if (l < 1) return `${sig(l * 1000)} ml`;
  if (l < 1000) return `${sig(l)} ${t('litres')}`;
  return `${sig(m3)} m³`;
}

// Ο όγκος του υλικού ενός σώματος, για να συγκρίνεται με το νερό που εκτοπίζει.
function bodyVolume(s) {
  let area;
  if (s.kind === 'circle') area = Math.PI * s.r * s.r;
  else if (s.kind === 'line') area = pathLength(s.points) * (s.sheet || s.lineR * 2);
  else area = Math.abs(signedArea(s.points));
  return area * s.thickness;
}

// Πόσο υγρό υπάρχει σε κάθε δοχείο και πόσο χύθηκε έξω. Ενημερώνεται σε κάθε καρέ.
function updateLiquidReadout() {
  const o = panelObj;
  if (!o || !isLiquid(o)) return;
  const th = o.spec.thickness;
  if (!o.pools) {
    $('liqAmountOut').textContent = volText(Math.abs(signedArea(o.spec.points)) * th);
    $('liqDetail').textContent = '';
    return;
  }
  const lines = [];
  let total = 0, lost = o.pourLost || 0, n = 0;
  o.pools.forEach((p) => { total += p.W; lost += p.lostW || 0; if (p.W > 1e-12) n++; });
  // Μετά την Έναρξη φαίνεται και πόσο άλλαξε κάθε δοχείο, ώστε να μετριέται μόνο το
  // υγρό που έδιωξε ένα σώμα και όχι όσο είχε ξεχειλίσει όταν ζωγραφίστηκε.
  const started = state.sim !== 'edit';
  o.pools.forEach((p, i) => {
    const d = (p.W - p.W0) * th;
    const changed = started && Math.abs(d) > 1e-7;
    if (!(n > 1 && p.W > 1e-12) && !changed) return;
    let line = `${t('containerN')} ${i + 1}: ${volText(p.W * th)}`;
    if (changed) line += `, ${d > 0 ? '+' : '−'}${volText(Math.abs(d))} ${t('sinceStart')}`;
    lines.push(line);
  });
  if (lost * th > 1e-7) lines.push(`${t('spilledOut')} ${volText(lost * th)}`);
  $('liqAmountOut').textContent = volText(total * th);
  $('liqDetail').textContent = lines.join(' · ');
}

// Ξαναφτιάχνει το σώμα μετά από αλλαγή ιδιοτήτων, στην ίδια θέση και με την ίδια ταχύτητα.
function rebuildBody(o) {
  const pose = poseOf(o);
  const v = o.body.linvel(), w = o.body.angvel();
  if (physics.grab && physics.grab.body === o.body) physics.grab = null;
  const linked = jointsOf(o);
  for (const j of linked) physics.removeJoint(j.handle);
  const old = o.body;
  physics.removeBody(o.body);
  o.body = physics.createBody(o.spec, pose);
  // Το νέο σώμα κρατά τη θερμότητα και τις δυνάμεις του παλιού.
  const q = physics.heatOf.get(old);
  if (q) physics.heatOf.set(o.body, q);
  const fr = physics.forceRec.get(old);
  if (fr) physics.forceRec.set(o.body, fr);
  for (const j of linked) j.handle = physics.createJoint(j);
  o.body.setLinvel(v, true);
  o.body.setAngvel(w, true);
  buildSprite(o);
}

function applyProps(o, p) {
  Object.assign(o.spec, { ...p, mat: { ...p.mat } });
  rebuildBody(o);
  if (panelObj === o) renderObjPanel();
}

// Μια αλλαγή από τον πίνακα, με αναίρεση. Τα ρυθμιστικά αλλάζουν το σώμα όσο σέρνονται
// και η αναίρεση καταγράφεται μία φορά, όταν αφεθούν.
function editObject(o, change, live = false) {
  const before = pendingEdit && pendingEdit.obj === o ? pendingEdit.before : specProps(o.spec);
  change(o.spec);
  rebuildBody(o);
  renderObjPanel();
  if (live) {
    pendingEdit = { obj: o, before };
    return;
  }
  pendingEdit = null;
  record({ type: 'edit', obj: o, before, after: specProps(o.spec) });
}

function commitPending() {
  if (!pendingEdit) return;
  const { obj, before } = pendingEdit;
  pendingEdit = null;
  record({ type: 'edit', obj, before, after: specProps(obj.spec) });
}

// Η καρτέλα του πίνακα του σώματος. Μένει η ίδια από σώμα σε σώμα, ώστε όποιος
// παρατηρεί να συνεχίζει να βλέπει τα όργανα. Ένα υγρό έχει μόνο Ιδιότητες.
let objTab = 'props';
function setObjTab(tab) {
  if (tab !== 'watch') tab = 'props';
  objTab = tab;
  const shown = panelObj && isLiquid(panelObj) ? 'props' : tab;
  $('objPanel').dataset.tab = shown;
  document.querySelectorAll('[data-obj-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.objTab === shown)));
}

function openObjPanel(o) {
  if (jointPanel) closeJointPanel();
  panelObj = o;
  state.selected = isLiquid(o) ? null : o;
  setSettingsOpen(false);
  setAboutOpen(false);
  closeEditor();
  buildObjMaterials();
  renderObjPanel();
  setObjTab(objTab);
  $('objPanel').hidden = false;
}

function closeObjPanel() {
  commitPending();
  panelObj = null;
  $('objPanel').hidden = true;
}

function buildObjMaterials() {
  const o = panelObj;
  const list = isLiquid(o) ? [...LIQUIDS, CUSTOM_LIQUID] : [...MATERIALS, CUSTOM];
  const box = $('objMaterials');
  // Το δικό μου υλικό φαίνεται μόνο στους Μεγάλους, όπως και στην παλέτα.
  box.innerHTML = '';
  for (const m of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.objMat = m.id;
    if (m.custom && o.spec.material !== m.id) b.classList.add('only-big');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = m.color;
    const label = document.createElement('span');
    label.textContent = t(m.id);
    b.append(dot, label);
    b.addEventListener('click', () => {
      editObject(panelObj, (s) => {
        s.material = m.id;
        s.mat = snapshotMaterial(m.id);
        if (s.kind === 'line') s.sheet = s.mat.sheet ? Math.min(s.mat.sheet, s.lineR * 2) : null;
      });
    });
    box.append(b);
  }
}

function renderObjPanel() {
  const o = panelObj;
  if (!o) return;
  const s = o.spec;
  const liquid = isLiquid(o);
  $('objPanel').classList.toggle('is-liquid', liquid);
  $('objDot').style.background = s.mat.color;
  $('objName').textContent = t(s.material);
  document.querySelectorAll('[data-obj-mat]').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.objMat === s.material));
  });
  document.querySelectorAll('[data-obj-fixed]').forEach((b) => {
    b.setAttribute('aria-pressed', String((b.dataset.objFixed === 'true') === !!s.fixed));
  });
  if (liquid) { updateLiquidReadout(); return; }
  const fixed = !!s.fixed;
  $('objMassSection').classList.toggle('muted', fixed);
  $('objVolume').textContent = `${t('volume')} ${volText(bodyVolume(s))}`;
  if (fixed) {
    $('objMassOut').textContent = t('fixedNoMass');
    $('objWeight').textContent = '';
  } else {
    const m = o.body.mass();
    const gv = physics.gOf(o.body);
    const g = Math.hypot(gv.x, gv.y);
    const gid = recGravity(state.twin && inWorldB(o) ? recB() : recA()).id;
    $('objMassOut').textContent = isBig() ? massText(m) : massWord(m);
    $('objWeight').textContent = `${t('weight')} ${forceText(m * g)} ${t('where_' + gid)}`;
    if (!$('objMass').matches(':active')) $('objMass').value = logToValue(Math.min(Math.max(m, MASS_MIN), MASS_MAX), MASS_MIN, MASS_MAX);
  }
  $('objMass').disabled = fixed;
  $('objForcesLabel').textContent = t(isSmall() ? 'arrows' : 'forces');
  $('objForcesText').textContent = t(isSmall() ? 'showArrows' : 'showForces');
  $('objForcesHelp').textContent = t(isSmall() ? 'arrowsHelp' : isBig() ? 'forcesHelp' : 'forcesHelpMiddle');
  const fb = $('objForces');
  fb.setAttribute('aria-pressed', String(!fixed && !!s.showForces));
  fb.disabled = fixed;
  $('objForcesSection').classList.toggle('muted', fixed);
  const vb = $('objValues');
  vb.setAttribute('aria-pressed', String(s.forceValues === true));
  vb.hidden = fixed || !s.showForces;
  const nb = $('objNet');
  nb.setAttribute('aria-pressed', String(!fixed && !!s.showNet));
  nb.hidden = fixed || !s.showForces;
  $('objForceMode').hidden = fixed || !s.showForces;
  const mode = s.forceMode === 'point' ? 'point' : 'center';
  document.querySelectorAll('[data-force-mode]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.forceMode === mode));
  });
  $('objMotionLabel').textContent = t(isSmall() ? 'pathLabel' : 'motionLabel');
  $('objTrailText').textContent = t(isSmall() ? 'showPath' : 'showTrail');
  $('objMotionHelp').textContent = t(isSmall() ? 'pathHelp' : isBig() ? 'motionHelp' : 'motionHelpMiddle');
  $('objMotionSection').classList.toggle('muted', fixed);
  $('objTempSection').classList.toggle('muted', fixed);
  $('objTempSection').hidden = !THERMOMETER;
  $('objEnergySection').classList.toggle('muted', fixed);
  $('objEnergy').setAttribute('aria-pressed', String(!fixed && !!s.showEnergy));
  $('objEnergy').disabled = fixed;
  $('objEnergyHelp').textContent = t(isBig() ? 'energyHelpBig' : 'energyHelp');
  $('objDeformSection').hidden = s.kind === 'line';
  // Ένα σώμα καρφωμένο στο φύλλο, όπως ένα γρανάζι, ένας τροχός ή ένα εκκρεμές, έχει
  // εδώ και την τριβή του άξονά του, για να μη χρειάζεται να πατηθεί η ίδια η πινέζα.
  // Οι τροχαλίες δεν την έχουν, γιατί τις γυρίζει το σχοινί.
  const axles = axlePinsOf(o);
  $('objAxleSection').hidden = fixed || !axles.length || !!s.pulley;
  if (axles.length) {
    const level = axles[0].axle || 'little';
    document.querySelectorAll('[data-obj-axle]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.objAxle === level)));
    $('objAxleHelp').textContent = t(isBig() ? 'axleHelpBig' : 'axleHelp');
  }
  $('objDeformSection').classList.toggle('muted', fixed);
  $('objDeform').setAttribute('aria-pressed', String(!fixed && deforms(s)));
  $('objDeform').disabled = fixed;
  $('objDeformHelp').textContent = t(isBig() ? 'deformHelpBig' : 'deformHelp');
  $('objTempHelp').textContent = t(isBig() ? 'tempHelpBig' : 'tempHelp');
  $('objTemp').setAttribute('aria-pressed', String(!fixed && !!s.showTemp));
  $('objTemp').disabled = fixed;
  for (const [id, key] of [['objTrail', 'showTrail'], ['objVelocity', 'showVelocity'], ['objMeasure', 'showMeasure']]) {
    const b = $(id);
    b.setAttribute('aria-pressed', String(!fixed && !!s[key]));
    b.disabled = fixed;
  }
  const lock = $('objLock');
  lock.setAttribute('aria-pressed', String(!!s.massLock));
  lock.disabled = fixed;
  lock.title = t(s.massLock ? 'unlockMass' : 'lockMass');
  lock.setAttribute('aria-label', lock.title);
  $('objThickOut').textContent = thicknessText(s.thickness);
  const isLine = s.kind === 'line';
  $('objSheetSection').hidden = !isLine;
  if (isLine) {
    const full = s.lineR * 2;
    const sheet = s.sheet || full;
    $('objSheetOut').textContent = thicknessText(sheet);
    const sl = $('objSheet');
    sl.dataset.max = full;
    if (!sl.matches(':active')) sl.value = logToValue(Math.min(Math.max(sheet, SHEET_MIN), full), SHEET_MIN, full);
  }
  if (!$('objThick').matches(':active')) $('objThick').value = logToValue(s.thickness, THICK_MIN, THICK_MAX);
  // Η πυκνότητα που φαίνεται είναι η μάζα διά τον όγκο, ώστε να συμφωνεί με τη μάζα και
  // όταν η μάζα είναι κλειδωμένη.
  const V = bodyVolume(s);
  const rho = fixed || !(V > 0) ? s.mat.density : o.body.mass() / V;
  $('objDensityOut').textContent = `${numText(rho, rho < 10 ? 1 : 0)} kg/m³`;
  // Η σχέση πυκνότητας, μάζας και όγκου με λόγια, για να ελέγχεται με μια διαίρεση.
  $('objDensityCalc').textContent = fixed || !(V > 0) ? ''
    : t('densityCalc', { m: massText(o.body.mass()), v: volText(V), r: sig(rho / 1000) });
  if (!$('objDensity').matches(':active')) $('objDensity').value = logToValue(Math.min(Math.max(rho, DENSITY_MIN), DENSITY_MAX), DENSITY_MIN, DENSITY_MAX);
}

function wireObjPanel() {
  $('objClose').addEventListener('click', closeObjPanel);
  const ms = $('objMass'), th = $('objThick');
  ms.addEventListener('input', () => {
    if (!panelObj) return;
    const m = valueToLog(+ms.value, MASS_MIN, MASS_MAX);
    editObject(panelObj, (s) => { s.massLock = Number(m.toPrecision(3)); }, true);
  });
  ms.addEventListener('change', commitPending);
  th.addEventListener('input', () => {
    if (!panelObj) return;
    const v = valueToLog(+th.value, THICK_MIN, THICK_MAX);
    editObject(panelObj, (s) => { s.thickness = Number(v.toPrecision(2)); }, true);
  });
  th.addEventListener('change', commitPending);
  // Η πυκνότητα αλλάζει μόνο αυτό το σώμα. Η μάζα ξεκλειδώνει, ώστε να ακολουθεί, γιατί με
  // ίδιο σχήμα και πάχος διπλάσια πυκνότητα σημαίνει διπλάσια μάζα. Αν διαλεχτεί ξανά ένα
  // υλικό, η πυκνότητα γίνεται πάλι του υλικού.
  const dn = $('objDensity');
  dn.addEventListener('input', () => {
    if (!panelObj || panelObj.spec.fixed) return;
    const rho = valueToLog(+dn.value, DENSITY_MIN, DENSITY_MAX);
    editObject(panelObj, (s) => { s.mat = { ...s.mat, density: Number(rho.toPrecision(rho < 1000 ? 2 : 3)) }; s.massLock = null; }, true);
  });
  dn.addEventListener('change', commitPending);
  // Το πραγματικό πάχος μιας γραμμής, από ένα εκατοστό του χιλιοστού έως όσο η κηρομπογιά.
  const sh = $('objSheet');
  sh.addEventListener('input', () => {
    if (!panelObj) return;
    const full = panelObj.spec.lineR * 2;
    const v = valueToLog(+sh.value, SHEET_MIN, full);
    editObject(panelObj, (s) => { s.sheet = v >= full * 0.98 ? null : Number(v.toPrecision(2)); }, true);
  });
  sh.addEventListener('change', commitPending);
  // Το λουκέτο κλειδώνει τη μάζα που έχει τώρα το σώμα ή την ξεκλειδώνει,
  // οπότε η μάζα ξαναβγαίνει από το υλικό και το πάχος.
  $('objLock').addEventListener('click', () => {
    const o = panelObj;
    const m = o.body.mass();
    editObject(o, (s) => { s.massLock = s.massLock ? null : m; });
  });
  document.querySelectorAll('[data-obj-fixed]').forEach((b) => {
    b.addEventListener('click', () => {
      const fixed = b.dataset.objFixed === 'true';
      if (!!panelObj.spec.fixed === fixed) return;
      editObject(panelObj, (s) => { s.fixed = fixed; });
    });
  });
  // Τα βέλη των δυνάμεων είναι μόνο για να βλέπουμε, οπότε δεν μπαίνουν στην αναίρεση.
  $('objForces').addEventListener('click', () => {
    const o = panelObj;
    if (!o || o.spec.fixed) return;
    o.spec.showForces = !o.spec.showForces;
    renderObjPanel();
  });
  $('objValues').addEventListener('click', () => {
    const o = panelObj;
    if (!o || o.spec.fixed) return;
    o.spec.forceValues = o.spec.forceValues !== true;
    renderObjPanel();
  });
  $('objNet').addEventListener('click', () => {
    const o = panelObj;
    if (!o || o.spec.fixed) return;
    o.spec.showNet = !o.spec.showNet;
    renderObjPanel();
  });
  document.querySelectorAll('[data-force-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      if (!panelObj) return;
      panelObj.spec.forceMode = b.dataset.forceMode;
      renderObjPanel();
    });
  });
  // Το ίχνος και η ταχύτητα είναι κι αυτά μόνο για να βλέπουμε. Ένα ίχνος που ανοίγει
  // την ώρα της κίνησης ξεκινά από εκεί που είναι τώρα το σώμα.
  document.querySelectorAll('[data-obj-axle]').forEach((b) => b.addEventListener('click', () => {
    const o = panelObj;
    if (!o) return;
    for (const j of axlePinsOf(o)) if ((j.axle || 'little') !== b.dataset.objAxle) editJoint(j, (q) => { q.axle = b.dataset.objAxle; });
    renderObjPanel();
  }));
  $('objEnergy').addEventListener('click', () => {
    const o = panelObj;
    if (!o || o.spec.fixed) return;
    setShowEnergy(o, !o.spec.showEnergy);
  });
  $('objDeform').addEventListener('click', () => {
    const o = panelObj;
    if (!o || o.spec.fixed) return;
    o.spec.deform = !deforms(o.spec);
    renderObjPanel();
  });
  for (const [id, key] of [['objTrail', 'showTrail'], ['objVelocity', 'showVelocity'], ['objTemp', 'showTemp'], ['objMeasure', 'showMeasure']]) {
    $(id).addEventListener('click', () => {
      const o = panelObj;
      if (!o || o.spec.fixed) return;
      o.spec[key] = !o.spec[key];
      if (key === 'showTrail') trails.delete(o);
      renderObjPanel();
    });
  }
  $('objCopy').addEventListener('click', () => {
    const o = panelObj;
    const spec = { ...o.spec, mat: { ...o.spec.mat }, id: nextId++ };
    delete spec.twinOf;
    const p = poseOf(o);
    const pose = { x: p.x + o.spec.radius * 1.2, y: Math.min(p.y - o.spec.radius * 0.3, 0), a: p.a };
    const copy = addObject(spec, pose);
    if (!copy) return;
    record({ type: 'add', obj: copy });
    openObjPanel(copy);
  });
  $('objDelete').addEventListener('click', () => {
    const item = detachObject(panelObj);
    closeObjPanel();
    if (item) record({ type: 'remove', items: [item] });
  });
}

// Πίνακας σύνδεσης
//
// Ένα πάτημα με το Χέρι πάνω σε πινέζα, σχοινί ή ελατήριο ανοίγει τον πίνακά του.
// Στο σχοινί αλλάζει το μήκος. Στο ελατήριο αλλάζουν το φυσικό μήκος, η σκληρότητα
// και η απόσβεση, και μια ένδειξη δείχνει ζωντανά πόσο έχει τεντωθεί και με πόση
// δύναμη τραβά, σαν δυναμόμετρο. Κάθε αλλαγή αναιρείται.

const LEN_MIN = 0.01, LEN_MAX = 100;       // 1 cm έως 100 m
const STIFF_MIN = 0.01, STIFF_MAX = 1e5;   // N/m

let jointPanel = null;
let pendingJoint = null;

const jointProps = (j) => ({ length: j.length, k: j.k, zeta: j.zeta, damping: j.damping, motor: j.motor || 0, axle: j.axle || 'little' });

function lenText(m) {
  if (m < 0.01) return `${sig(m * 1000)} mm`;
  if (m < 1) return `${sig(m * 100)} ${t('cmShort')}`;
  return `${sig(m)} ${t('meterShort')}`;
}

// Η μάζα του ελαφρύτερου κινητού σώματος στις άκρες, για την απόσβεση και τις λέξεις.
function jointMass(j) {
  const ms = [j.a, j.b].filter((o) => o && !o.spec.fixed).map((o) => o.body.mass());
  return ms.length ? Math.max(Math.min(...ms), 1e-9) : 1;
}

// Το ρυθμιστικό απόσβεσης δίνει τον λόγο απόσβεσης. Ο συντελεστής βγαίνει από αυτόν,
// τη σκληρότητα και τη μάζα, ώστε η ίδια θέση να σημαίνει πάντα το ίδιο σβήσιμο.
function updateDamping(j) {
  j.damping = 2 * (j.zeta ?? 0.1) * Math.sqrt(j.k * jointMass(j));
}

function refreshJoint(j) {
  if (j.kind === 'spring') return; // το ελατήριο διαβάζει τις τιμές του σε κάθε βήμα
  physics.removeJoint(j.handle);
  j.handle = physics.createJoint(j);
}

function applyJointProps(j, p) {
  Object.assign(j, p);
  refreshJoint(j);
  if (jointPanel === j) renderJointPanel();
}

function editJoint(j, change, live = false) {
  const before = pendingJoint && pendingJoint.joint === j ? pendingJoint.before : jointProps(j);
  change(j);
  if (j.kind === 'spring') updateDamping(j);
  refreshJoint(j);
  renderJointPanel();
  if (live) {
    pendingJoint = { joint: j, before };
    return;
  }
  pendingJoint = null;
  record({ type: 'jointEdit', joint: j, before, after: jointProps(j) });
}

function commitJoint() {
  if (!pendingJoint) return;
  const { joint, before } = pendingJoint;
  pendingJoint = null;
  record({ type: 'jointEdit', joint, before, after: jointProps(joint) });
}

function openJointPanel(j) {
  if (panelObj) closeObjPanel();
  setSettingsOpen(false);
  setAboutOpen(false);
  closeEditor();
  jointPanel = j;
  if (j.kind === 'spring' && j.zeta === undefined) j.zeta = 0.1;
  renderJointPanel();
  $('jointPanel').hidden = false;
}

function closeJointPanel() {
  commitJoint();
  jointPanel = null;
  $('jointPanel').hidden = true;
}

function stiffWord(j) {
  const T = 2 * Math.PI * Math.sqrt(jointMass(j) / j.k);
  return t(T > 2 ? 'stiffSoft' : T > 0.5 ? 'stiffMid' : 'stiffHard');
}

function renderJointPanel() {
  const j = jointPanel;
  if (!j) return;
  const kind = j.kind;
  $('jointName').textContent = t(kind === 'pin' ? 'joinPin' : kind === 'rope' ? 'joinRope' : j.meter ? 'joinMeter' : 'joinSpring');
  $('jointMeterHelp').hidden = !j.meter;
  if (j.meter) $('jointMeterHelp').textContent = t(isBig() ? 'meterHelpBig' : 'meterHelp');
  $('jointDot').style.background = kind === 'rope' ? ROPE_COLOR : kind === 'spring' ? SPRING_COLOR : '#e8b13a';
  $('jointLenSec').hidden = kind === 'pin';
  $('jointStiffSec').hidden = kind !== 'spring';
  $('jointEnergySec').hidden = kind !== 'spring';
  if (kind === 'spring') {
    $('jointEnergy').setAttribute('aria-pressed', String(!!j.showEnergy));
    $('jointEnergyHelp').textContent = t(isBig() ? 'springEnergyHelp' : 'springEnergyHelpMiddle');
  }
  $('jointDampSec').hidden = kind !== 'spring';
  $('jointMotorSec').hidden = kind !== 'pin' || !(j.a && !j.a.spec.fixed);
  // Μια τροχαλία τη γυρίζει το σχοινί, οπότε η τριβή του άξονά της δεν αλλάζει κάτι.
  $('jointAxleSec').hidden = kind !== 'pin' || !(j.a && !j.a.spec.fixed) || !!j.a.spec.pulley;
  document.querySelectorAll('[data-axle]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.axle === (j.axle || 'little'))));
  $('jointAxleHelp').textContent = t(isBig() ? 'axleHelpBig' : 'axleHelp');
  if (kind === 'pin') {
    const mv = j.motor || 0;
    $('jointMotorOut').textContent = !mv ? t('motorOff')
      : isBig() ? `${sig(Math.abs(mv))} ${t('rpm')}, ${t(mv > 0 ? 'clockwise' : 'counterclockwise')}`
      : t(mv > 0 ? 'clockwise' : 'counterclockwise');
    const ms = $('jointMotor');
    if (!ms.matches(':active')) ms.value = mv;
  }
  $('jointPinHelp').hidden = kind !== 'pin';
  $('jointLenLabel').textContent = t(kind === 'spring' ? 'restLength' : 'jointLength');
  $('jointLenHelp').textContent = t(kind === 'spring' ? 'restLengthHelp' : 'ropeLengthHelp');
  if (kind !== 'pin') {
    $('jointLenOut').textContent = isSmall() ? '' : lenText(j.length);
    const ls = $('jointLen');
    if (!ls.matches(':active')) ls.value = logToValue(Math.min(Math.max(j.length, LEN_MIN), LEN_MAX), LEN_MIN, LEN_MAX);
  }
  if (kind === 'spring') {
    $('jointStiffOut').textContent = isBig() ? `${stiffWord(j)}, ${sig(j.k)} N/m` : stiffWord(j);
    const ks = $('jointStiff');
    if (!ks.matches(':active')) ks.value = logToValue(Math.min(Math.max(j.k, STIFF_MIN), STIFF_MAX), STIFF_MIN, STIFF_MAX);
    const z = j.zeta ?? 0.1;
    $('jointDampOut').textContent = t(z < 0.05 ? 'amountLittle' : z < 0.4 ? 'amountSome' : 'amountMuch');
    const ds = $('jointDamp');
    if (!ds.matches(':active')) ds.value = Math.round(z * 100);
  }
  updateJointReadout();
}

// Η ζωντανή ένδειξη. Στο σχοινί λέει αν είναι τεντωμένο, στο ελατήριο πόσο έχει
// τεντωθεί ή συμπιεστεί και με πόση δύναμη τραβά ή σπρώχνει.
function updateJointReadout() {
  const j = jointPanel;
  const out = $('jointReadout');
  if (!j || j.kind === 'pin') { out.textContent = ''; return; }
  const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
  const d = j.via ? ropeNow(j) : Math.hypot(B.x - A.x, B.y - A.y);
  if (j.kind === 'rope') {
    out.textContent = `${t('nowLength')} ${lenText(d)}, ${t(d >= j.length * 0.995 ? 'ropeTaut' : 'ropeSlack')}`;
    return;
  }
  const ext = d - j.length;
  if (Math.abs(ext) < 1e-7) { out.textContent = t('springRest'); return; }
  out.textContent = `${t(ext > 0 ? 'springStretched' : 'springCompressed')} ${lenText(Math.abs(ext))}, ${t('springForce')} ${forceText(j.k * Math.abs(ext))}`;
}

function wireJointPanel() {
  $('jointClose').addEventListener('click', closeJointPanel);
  const ls = $('jointLen'), ks = $('jointStiff'), ds = $('jointDamp');
  const ms = $('jointMotor');
  ms.addEventListener('input', () => {
    // Κοντά στο μηδέν ο κινητήρας σβήνει, για να βρίσκεται εύκολα.
    let v = +ms.value;
    if (Math.abs(v) < 2) v = 0;
    editJoint(jointPanel, (j) => { j.motor = v; }, true);
  });
  ms.addEventListener('change', commitJoint);
  $('jointEnergy').addEventListener('click', () => {
    if (jointPanel && jointPanel.kind === 'spring') setShowEnergy(jointPanel, !jointPanel.showEnergy);
  });
  document.querySelectorAll('[data-axle]').forEach((b) => b.addEventListener('click', () => {
    if (!jointPanel || (jointPanel.axle || 'little') === b.dataset.axle) return;
    editJoint(jointPanel, (j) => { j.axle = b.dataset.axle; });
  }));
  ls.addEventListener('input', () => {
    if (!jointPanel) return;
    const v = Number(valueToLog(+ls.value, LEN_MIN, LEN_MAX).toPrecision(3));
    editJoint(jointPanel, (j) => { j.length = v; }, true);
  });
  ks.addEventListener('input', () => {
    if (!jointPanel) return;
    const v = Number(valueToLog(+ks.value, STIFF_MIN, STIFF_MAX).toPrecision(3));
    editJoint(jointPanel, (j) => { j.k = v; }, true);
  });
  ds.addEventListener('input', () => {
    if (!jointPanel) return;
    editJoint(jointPanel, (j) => { j.zeta = +ds.value / 100; }, true);
  });
  for (const el of [ls, ks, ds]) el.addEventListener('change', commitJoint);
  $('jointDelete').addEventListener('click', () => {
    commitJoint();
    const j = jointPanel;
    const it = detachJoint(j);
    if (it) record({ type: 'remove', items: [it] });
  });
}

// Ρυθμίσεις του κόσμου. Οι αρχικές τιμές είναι του πραγματικού κόσμου.

const gravityPreset = () => GRAVITIES.find((g) => g.id === state.gravityId) || GRAVITIES[0];
const airPreset = () => AIRS.find((a) => a.id === state.airId) || AIRS[2];
const numberText = (x, d) => x.toLocaleString(lang() === 'el' ? 'el-GR' : 'en-GB', { maximumFractionDigits: d });

// Με Δίδυμο κόσμο ο Β έχει τις δικές του ρυθμίσεις, βαρύτητα, αέρα, άνεμο και δάπεδο.
// Ο χρόνος είναι κοινός. Τα ρυθμιστικά δείχνουν πάντα τον κόσμο που διάλεξε ο χρήστης
// στις Ρυθμίσεις, το state.worldEdit. Οι τιμές του κόσμου που δεν φαίνεται κρατιούνται
// σε μια εγγραφή, στο state.twin.world για τον Β ή στο state.twin.worldA για τον Α.
function worldRec() {
  const g = GRAVITIES.find((x) => x.custom), gr = GROUNDS.find((x) => x.custom);
  return {
    gravityId: state.gravityId, gravityCustom: { g: g.g, angle: g.angle || 0 },
    airId: state.airId, wind: state.wind, losses: state.losses,
    groundId: state.groundId, groundCustom: { friction: gr.friction, rolling: gr.rolling },
  };
}

function setWorldRec(r) {
  const g = GRAVITIES.find((x) => x.custom), gr = GROUNDS.find((x) => x.custom);
  state.gravityId = r.gravityId;
  g.g = r.gravityCustom.g;
  g.angle = r.gravityCustom.angle || 0;
  state.airId = r.airId;
  state.wind = r.wind;
  state.losses = r.losses !== false;
  state.groundId = r.groundId;
  gr.friction = r.groundCustom.friction;
  gr.rolling = r.groundCustom.rolling;
}

const recA = () => (state.twin && state.worldEdit === 'B' ? state.twin.worldA : worldRec());
const recB = () => (!state.twin ? null : state.worldEdit === 'B' ? worldRec() : state.twin.world);

function recGravity(r) {
  const p = GRAVITIES.find((x) => x.id === r.gravityId) || GRAVITIES[0];
  return p.custom ? { id: p.id, g: r.gravityCustom.g, angle: r.gravityCustom.angle || 0 } : { id: p.id, g: p.g, angle: p.angle || 0 };
}
const recAir = (r) => (AIRS.find((a) => a.id === r.airId) || AIRS[2]).density;
// Ο διακόπτης των απωλειών υπάρχει μόνο στην Ε΄ και ΣΤ΄. Στις μικρότερες τάξεις ο κόσμος
// είναι πάντα ο πραγματικός, και η επιλογή μένει φυλαγμένη για όταν ξαναγυρίσει η τάξη.
const recLossless = (r) => isBig() && r.losses === false;
function recGround(r) {
  const p = GROUNDS.find((g) => g.id === r.groundId) || GROUNDS[0];
  return p.custom ? { ...p, friction: r.groundCustom.friction, rolling: r.groundCustom.rolling } : p;
}

// Μια εγγραφή από αρχείο ή σύνδεσμο, με έλεγχο κάθε τιμής.
function checkRec(r) {
  if (!r || typeof r !== 'object') return null;
  const gc = r.gravityCustom || {}, grc = r.groundCustom || {};
  return {
    gravityId: GRAVITIES.some((x) => x.id === r.gravityId) ? r.gravityId : 'gEarth',
    gravityCustom: { g: isNum(gc.g) ? Math.min(Math.max(gc.g, 0), GRAVITY_MAX) : 9.81, angle: isNum(gc.angle) ? gc.angle : 0 },
    airId: AIRS.some((x) => x.id === r.airId) ? r.airId : 'airNormal',
    wind: isNum(r.wind) ? Math.min(Math.max(r.wind, -WIND_MAX), WIND_MAX) : 0,
    losses: r.losses !== false,
    groundId: GROUNDS.some((x) => x.id === r.groundId) ? r.groundId : 'groundWood',
    groundCustom: {
      friction: isNum(grc.friction) ? Math.min(Math.max(grc.friction, 0), FRICTION_MAX) : 0.5,
      rolling: isNum(grc.rolling) ? Math.min(Math.max(grc.rolling, ROLLING_MIN), ROLLING_MAX) : 0.01,
    },
  };
}

function applyWorldSettings() {
  refreshGrounds();
  if (!physics) return;
  const a = recA(), ga = recGravity(a);
  physics.setGravity(ga.g, ga.angle);
  physics.setAir(recAir(a));
  physics.setWind(a.wind);
  physics.setLossless(recLossless(a));
  physics.setGround(recGround(a));
  physics.setTimeScale(state.timeScale);
  const b = recB();
  if (b) {
    const gb = recGravity(b);
    physics.setTwin({ x: state.twin.x, g: gb.g, angle: gb.angle, air: recAir(b), wind: b.wind, ground: recGround(b), lossless: recLossless(b) });
  } else {
    physics.setTwin(null);
  }
}

// Αναίρεση των ρυθμίσεων του κόσμου. Μια εικόνα των ρυθμίσεων και των δύο κόσμων, του
// χρόνου και των τοίχων κρατιέται μετά από κάθε αλλαγή. Όταν ένα κουμπί πατηθεί ή ένα
// ρυθμιστικό αφεθεί, η διαφορά από την προηγούμενη εικόνα γίνεται μία αναίρεση.
let worldMark = null;
const cloneRec = (r) => (r ? { ...r, gravityCustom: { ...r.gravityCustom }, groundCustom: { ...r.groundCustom } } : null);
function worldSnap() {
  return { A: cloneRec(recA()), B: cloneRec(recB()), timeScale: state.timeScale, walls: state.walls ? { ...state.walls } : null };
}

function commitWorld() {
  const now = worldSnap();
  if (worldMark && JSON.stringify(now) !== JSON.stringify(worldMark)) record({ type: 'world', before: worldMark, after: now });
  worldMark = now;
}

function applyWorldSnap(s) {
  if (state.twin && s.B) {
    if (state.worldEdit === 'B') { state.twin.worldA = cloneRec(s.A); setWorldRec(cloneRec(s.B)); }
    else { setWorldRec(cloneRec(s.A)); state.twin.world = cloneRec(s.B); }
  } else {
    if (state.worldEdit === 'B') editWorld('A');
    setWorldRec(cloneRec(s.A));
  }
  state.timeScale = s.timeScale;
  if (JSON.stringify(state.walls) !== JSON.stringify(s.walls)) {
    state.walls = s.walls ? { ...s.walls } : null;
    physics.setBounds(state.walls);
  }
  applyWorldSettings();
  syncWorldSliders();
  updateWorldUi();
  updateGroundUi();
  worldMark = worldSnap();
}

// Σε ποιον κόσμο αλλάζουν οι ρυθμίσεις του κόσμου, στον Α ή στον Β.
function editWorld(w) {
  if (!state.twin) w = 'A';
  if (w !== state.worldEdit) {
    if (w === 'B') {
      state.twin.worldA = worldRec();
      setWorldRec(state.twin.world);
    } else if (state.twin) {
      state.twin.world = worldRec();
      setWorldRec(state.twin.worldA);
      delete state.twin.worldA;
    }
    state.worldEdit = w;
    applyWorldSettings();
    syncWorldSliders();
  }
  updateWorldUi();
  updateGroundUi();
}

// Η κατεύθυνση της βαρύτητας με λέξεις. Οι 0 μοίρες είναι προς τα κάτω.
function directionWord(deg) {
  const d = ((deg % 360) + 540) % 360 - 180;
  if (Math.abs(d) <= 22) return t('dirDown');
  if (Math.abs(d) >= 158) return t('dirUp');
  if (d > 0) return t(d < 68 ? 'dirDownRight' : d <= 112 ? 'dirRight' : 'dirUpRight');
  return t(d > -68 ? 'dirDownLeft' : d >= -112 ? 'dirLeft' : 'dirUpLeft');
}

function timeWord(v) {
  let best = TIME_STOPS[0];
  for (const s of TIME_STOPS) if (Math.abs(Math.log(v / s.v)) < Math.abs(Math.log(v / best.v))) best = s;
  return t(best.key);
}

function updateWorldUi() {
  // Η επιλογή κόσμου φαίνεται μόνο με Δίδυμο κόσμο. Οι τοίχοι τότε κρύβονται.
  const twin = !!state.twin && twinActive();
  if (!twin && state.worldEdit === 'B') { editWorld('A'); return; }
  $('worldPickWrap').hidden = !twin;
  $('wallsWrap').hidden = twin;
  document.querySelectorAll('[data-world-edit]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.worldEdit === state.worldEdit)));
  $('settings').classList.toggle('editing-b', twin && state.worldEdit === 'B');
  const g = gravityPreset();
  document.querySelectorAll('[data-time]').forEach((b) => b.setAttribute('aria-checked', String(Math.abs(+b.dataset.time - state.timeScale) < 1e-6)));
  document.querySelectorAll('[data-gravity]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.gravity === state.gravityId)));
  document.querySelectorAll('[data-air]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.air === state.airId)));
  // Χωρίς απώλειες ο αέρας, ο άνεμος και το δάπεδο μένουν ρυθμίσιμα αλλά φαίνονται αχνά,
  // και μια σημείωση λέει γιατί δεν επιδρούν.
  $('lossesBtn').setAttribute('aria-checked', String(state.losses));
  const ideal = isBig() && !state.losses;
  $('settings').classList.toggle('lossless', ideal);
  $('lossesNote').hidden = !ideal;
  $('gravityCustom').hidden = !g.custom;
  const angle = g.angle || 0;
  $('gravityOut').textContent = !isBig() ? t(g.id)
    : g.g === 0 ? t('gNone') : `${numberText(g.g, 2)} m/s²${angle ? `, ${directionWord(angle)}` : ''}`;
  $('gravityStrengthOut').textContent = `${numberText(g.g, 2)} m/s²`;
  $('gravityAngleOut').textContent = `${directionWord(angle)}, ${numberText(angle, 0)}°`;
  $('airOut').textContent = `${numberText(airPreset().density, 3)} kg/m³`;
  const ws = Math.abs(state.wind);
  const word = t(WIND_WORDS.find((w) => ws < w.max).key);
  $('windOut').textContent = ws < 0.5 ? word
    : `${word}, ${t(state.wind > 0 ? 'windRight' : 'windLeft')}${isBig() ? `, ${numberText(ws, 1)} m/s` : ''}`;
  $('timeSpeedOut').textContent = isBig() ? `${timeWord(state.timeScale)}, ×${numberText(state.timeScale, 2)}` : timeWord(state.timeScale);
  renderObjPanel();
}

function buildChoiceChips(boxId, list, attr, onPick) {
  const box = $(boxId);
  box.innerHTML = '';
  for (const item of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset[attr] = item.id;
    if (item.custom) b.classList.add('only-big');
    const label = document.createElement('span');
    label.dataset.i18n = item.id;
    label.textContent = t(item.id);
    b.append(label);
    b.addEventListener('click', () => onPick(item.id));
    box.append(b);
  }
}

function buildTimeTicks() {
  const tt = $('timeTicks');
  tt.innerHTML = '';
  for (const s of [TIME_STOPS[0], TIME_STOPS[2], TIME_STOPS[4]]) {
    const span = document.createElement('span');
    span.style.left = `${logToValue(s.v, TIME_MIN, TIME_MAX) / 10}%`;
    span.textContent = t(s.key);
    tt.appendChild(span);
  }
}

function buildWorldControls() {
  const changed = () => { applyWorldSettings(); updateWorldUi(); };
  buildChoiceChips('gravityChoices', GRAVITIES, 'gravity', (id) => { state.gravityId = id; changed(); commitWorld(); });
  buildChoiceChips('airChoices', AIRS, 'air', (id) => { state.airId = id; changed(); commitWorld(); });
  for (const id of ['gravityStrength', 'gravityAngle', 'windSpeed', 'timeSpeed', 'groundFriction', 'groundRolling']) {
    $(id).addEventListener('change', () => commitWorld());
  }

  const custom = GRAVITIES.find((g) => g.custom);
  const gs = $('gravityStrength'), ga = $('gravityAngle');
  gs.max = GRAVITY_MAX * 100;
  gs.value = Math.round(custom.g * 100);
  ga.value = custom.angle;
  gs.addEventListener('input', () => { custom.g = +gs.value / 100; state.gravityId = custom.id; changed(); });
  ga.addEventListener('input', () => {
    // Κοντά σε πολλαπλάσια των 15 μοιρών η κατεύθυνση κουμπώνει.
    const v = +ga.value, near = Math.round(v / 15) * 15;
    custom.angle = Math.abs(v - near) <= 3 ? near : v;
    state.gravityId = custom.id;
    changed();
  });

  // Ο άνεμος κουμπώνει στο μηδέν κοντά στη μέση του ρυθμιστικού.
  const ws = $('windSpeed');
  ws.min = -WIND_MAX * 10;
  ws.max = WIND_MAX * 10;
  ws.value = 0;
  ws.addEventListener('input', () => {
    const v = +ws.value / 10;
    state.wind = Math.abs(v) < 0.5 ? 0 : v;
    changed();
  });

  // Η ταχύτητα του χρόνου είναι λογαριθμική και κουμπώνει στις στάσεις της.
  const ts = $('timeSpeed');
  ts.value = logToValue(1, TIME_MIN, TIME_MAX);
  ts.addEventListener('input', () => {
    let v = valueToLog(+ts.value, TIME_MIN, TIME_MAX);
    for (const s of TIME_STOPS) if (Math.abs(logToValue(s.v, TIME_MIN, TIME_MAX) - +ts.value) < 25) v = s.v;
    state.timeScale = v;
    changed();
  });
  buildTimeTicks();
  // Οι Μικροί διαλέγουν από τρεις εικόνες, κανονικά, αργά και πολύ αργά.
  document.querySelectorAll('[data-time]').forEach((b) => b.addEventListener('click', () => {
    state.timeScale = +b.dataset.time;
    ts.value = logToValue(state.timeScale, TIME_MIN, TIME_MAX);
    changed();
    commitWorld();
  }));
}

// Οι τοίχοι είναι προαιρετικοί. Μπαίνουν στις άκρες της οθόνης τη στιγμή που
// ανοίγει ο διακόπτης, ώστε να ταιριάζουν με αυτό που βλέπει το παιδί.
function setWalls(on) {
  const half = state.viewW / 2;
  state.walls = on ? { x0: state.camX - half, x1: state.camX + half } : null;
  if (physics) physics.setBounds(state.walls);
  clampCamera();
  updateUi();
}

// Τα προαιρετικά ρυθμιστικά μετακίνησης της εικόνας, ένα οριζόντιο και ένα κατακόρυφο.
function setPanSliders(on) {
  state.panSliders = on;
  $('panXWrap').hidden = !on;
  $('panYWrap').hidden = !on;
  try { localStorage.setItem('physketch.panSliders', on ? '1' : '0'); } catch (e) { /* δεν πειράζει */ }
  updateUi();
}

// Τα ρυθμιστικά ακολουθούν την κάμερα, εκτός από εκείνο που σέρνουμε εκείνη τη στιγμή.
function syncPanSliders() {
  if (!state.panSliders) return;
  const r = cameraRange();
  const x = $('panX'), y = $('panY');
  const span = r.maxX - r.minX;
  if (!x.matches(':active')) x.value = span < 1e-3 ? 500 : Math.round(((state.camX - r.minX) / span) * 1000);
  if (!y.matches(':active')) y.value = Math.round(((state.viewY - r.minUp) / (r.maxUp - r.minUp)) * 1000);
}

// Η κάμερα

function visibleHeightM() {
  return state.floorPx / state.ppm;
}

function contentBounds() {
  let x0 = 0, x1 = ROOM_W, top = 0;
  if (state.walls) { x0 = Math.min(x0, state.walls.x0); x1 = Math.max(x1, state.walls.x1); }
  for (const o of objects) {
    const p = o.body.translation();
    const r = o.spec.radius;
    x0 = Math.min(x0, p.x - r);
    x1 = Math.max(x1, p.x + r);
    top = Math.min(top, p.y - r);
  }
  return { x0, x1, top };
}

// Η κάμερα μπορεί να πάει μέχρι εκεί που υπάρχει κάτι να δει, και λίγο παραπέρα. Κατεβαίνει
// και ως μισή οθόνη κάτω από το δάπεδο, για να φαίνεται το δάπεδο από κάτω, που αλλιώς το
// σκεπάζει η παλέτα.
function cameraRange() {
  const b = contentBounds();
  const half = state.viewW / 2;
  const vh = visibleHeightM();
  return {
    minX: Math.min(b.x0 + half * 0.5, ROOM_W / 2),
    maxX: Math.max(b.x1 - half * 0.5, ROOM_W / 2),
    minUp: -vh * 0.5,
    maxUp: Math.max(-b.top - vh * 0.5, vh * 0.5),
  };
}

function clampCamera() {
  const r = cameraRange();
  state.camX = Math.min(Math.max(state.camX, r.minX), r.maxX);
  state.viewY = Math.min(Math.max(state.viewY, r.minUp), r.maxUp);
}

// Αλλάζει την κλίμακα κρατώντας στη θέση του το σημείο του κόσμου που βρίσκεται
// κάτω από το σημείο (sx, sy) της οθόνης, όπως όταν η κάμερα πλησιάζει εκεί που κοιτάμε.
let spriteTimer = null;
function zoomAt(sx, sy, newW) {
  newW = Math.min(Math.max(newW, WORLD_MIN_M), WORLD_MAX_M);
  if (Math.abs(newW - state.viewW) < 1e-6) return;
  const wx = (sx - state.W / 2) / state.ppm + state.camX;
  const wy = (sy - state.floorPx) / state.ppm - state.viewY;
  state.viewW = newW;
  state.ppm = state.W / newW;
  state.camX = wx - (sx - state.W / 2) / state.ppm;
  state.viewY = (sy - state.floorPx) / state.ppm - wy;
  clampCamera();
  scaleChanged();
}

// Οι εικόνες των σωμάτων ξαναφτιάχνονται όταν σταματήσει η αλλαγή της κλίμακας.
function scaleChanged() {
  worldSlider.value = logToValue(state.viewW, WORLD_MIN_M, WORLD_MAX_M);
  updateScaleLabels();
  clearTimeout(spriteTimer);
  spriteTimer = setTimeout(rebuildSprites, 200);
}

// Είσοδος από αφή, γραφίδα ή ποντίκι
//
// Η εικόνα μετακινείται με το μεσαίο πλήκτρο του ποντικιού ή με δύο δάχτυλα. Με δύο
// δάχτυλα αλλάζει και η κλίμακα, όταν ανοίγουν ή κλείνουν. Το Χέρι πιάνει σώματα.
// Πριν από την έναρξη, ή σε παύση, τα μετακινεί. Την ώρα της κίνησης τα τραβά σαν
// να τα κρατάμε, και όταν τα αφήνουμε συνεχίζουν με την ταχύτητα που είχαν.

const touches = new Map();

function pointFromEvent(e) {
  return screenToWorldPx(e.clientX, e.clientY);
}

const pointToMeters = (px) => ({ x: px[0] / state.ppm, y: px[1] / state.ppm });

function capture(e) {
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* συνεχίζουμε χωρίς σύλληψη */ }
}

// Ένα πάτημα πάνω σε βελάκι φέρνει την κάμερα στο σώμα που δείχνει.
function goToMark(sx, sy) {
  const m = (state.marks || []).find((mk) => Math.hypot(sx - mk.x, sy - mk.y) <= 20);
  if (!m || !objects.includes(m.obj)) return false;
  const p = m.obj.body.translation();
  state.camX = p.x;
  state.viewY = Math.max(0, -p.y - visibleHeightM() / 2);
  clampCamera();
  return true;
}

// Το Βελάκι ανοίγει τις ρυθμίσεις. Ένα πάτημα πάνω σε σώμα ανοίγει τον πίνακά του και
// πάνω σε σύνδεση τον πίνακα της σύνδεσης. Ένα σχοινί ή ελατήριο που περνά πάνω από σώμα
// δεν κρύβει το σώμα, ενώ μια πινέζα πιάνεται πάντα. Το Βελάκι δεν μετακινεί τίποτα, και
// το Χέρι μόνο μετακινεί, γυρίζει και παρεμβαίνει στην κίνηση.
function startSelect(p) {
  const o = hitTest(p);
  const jt = hitJoint(p);
  if (jt && (jt.kind === 'pin' || !o || isLiquid(o))) return { kind: 'jointTap', joint: jt };
  if (!o) {
    state.selected = null;
    if (panelObj) closeObjPanel();
    else if (jointPanel) closeJointPanel();
    else toast('selectHint');
    return null;
  }
  return { kind: 'selectTap', obj: o };
}

function startHand(p) {
  const o = hitTest(p);
  if (!o) {
    state.selected = null;
    if (panelObj) closeObjPanel();
    else if (jointPanel) closeJointPanel();
    else toast('handHint');
    return null;
  }
  const w = pointToMeters(p);
  const pos = o.body.translation();
  if (state.sim === 'running') {
    if (isLiquid(o) || o.spec.fixed) return null;
    const a = o.body.rotation();
    const c = Math.cos(-a), s = Math.sin(-a);
    const dx = w.x - pos.x, dy = w.y - pos.y;
    // Το περιθώριο του Χεριού κατά τη βαρύτητα, 12 pixel στην οθόνη.
    physics.grab = { body: o.body, local: [dx * c - dy * s, dx * s + dy * c], target: w, dead: 12 / state.ppm };
    return { kind: 'grab', obj: o, start: p, moved: false };
  }
  state.selected = isLiquid(o) ? null : o;
  const from = poseOf(o);
  return { kind: 'move', obj: o, from, a: from.a, off: [w.x - pos.x, w.y - pos.y] };
}

// Περιστροφή με το Χέρι. Πριν από την έναρξη και σε παύση, το σώμα που έπιασε
// τελευταίο το Χέρι έχει μια στρογγυλή λαβή. Όταν τη σέρνουμε, το σώμα γυρίζει γύρω
// από το κέντρο του. Κοντά σε πολλαπλάσια των 15 μοιρών κουμπώνει, όπως η ευθεία γραμμή.
// Τα υγρά δεν γυρίζουν, γιατί η λεκάνη μένει πάντα όρθια.
const HANDLE_GAP_PX = 30;
const HANDLE_R_PX = 13;

function rotateHandle() {
  const o = state.selected;
  if (!o || state.tool !== 'hand' || state.sim === 'running' || !objects.includes(o)) return null;
  const pos = o.body.translation();
  const a = o.body.rotation();
  const [cx, cy] = worldToScreen(pos.x, pos.y);
  const r = o.spec.radius * state.ppm + HANDLE_GAP_PX;
  return { cx, cy, hx: cx + Math.sin(a) * r, hy: cy - Math.cos(a) * r };
}

function startRotate(e) {
  const h = rotateHandle();
  const d = h ? Math.hypot(e.clientX - h.hx, e.clientY - h.hy) : Infinity;
  if (d > HANDLE_R_PX + 8) return null;
  // Αν από κάτω περνά σχοινί ή ελατήριο, η λαβή πιάνεται μόνο πάνω στον κύκλο της.
  if (d > HANDLE_R_PX && hitJoint(pointFromEvent(e)) && !hitTest(pointFromEvent(e))) return null;
  const from = poseOf(state.selected);
  return {
    kind: 'rotate', obj: state.selected, from, a: from.a,
    p0: Math.atan2(e.clientY - h.cy, e.clientX - h.cx),
  };
}

function snapAngle(a) {
  const step = Math.PI / 12;
  const near = Math.round(a / step) * step;
  return Math.abs(a - near) < (4 * Math.PI) / 180 ? near : a;
}

function drawRotateHandle() {
  const h = rotateHandle();
  if (!h) return;
  const d = state.drag;
  ctx.save();
  ctx.strokeStyle = 'rgba(58,50,39,0.45)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(h.cx, h.cy);
  ctx.lineTo(h.hx, h.hy);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,253,248,0.95)';
  ctx.strokeStyle = '#d2602a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(h.hx, h.hy, HANDLE_R_PX, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Ένα κυκλικό βελάκι μέσα στη λαβή.
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(h.hx, h.hy, 6, -Math.PI * 0.9, Math.PI * 0.5);
  ctx.stroke();
  const ex = h.hx + Math.cos(Math.PI * 0.5) * 6, ey = h.hy + Math.sin(Math.PI * 0.5) * 6;
  ctx.fillStyle = '#d2602a';
  ctx.beginPath();
  ctx.moveTo(ex - 4, ey - 3);
  ctx.lineTo(ex + 1, ey + 3);
  ctx.lineTo(ex + 3, ey - 4);
  ctx.closePath();
  ctx.fill();
  if (d && d.kind === 'rotate') {
    let deg = Math.round((-d.a * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    ctx.font = '700 13px Comfortaa, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3a3227';
    ctx.fillText(`${deg}°`, h.hx, h.hy - HANDLE_R_PX - 8);
  }
  ctx.restore();
}

canvas.addEventListener('pointerdown', (e) => {
  if (!physics) return;
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      capture(e);
      finishDrag(true);
      startPinch();
      return;
    }
    if (touches.size > 2 || state.pinch) return;
  }
  if (state.pointerId !== null) return;
  if (e.button === 0 && goToMark(e.clientX, e.clientY)) return;
  const middle = e.pointerType === 'mouse' && e.button === 1;
  if (e.pointerType === 'mouse' && e.button !== 0 && !middle) return;
  closeShapes();
  capture(e);
  state.pointerId = e.pointerId;
  const p = pointFromEvent(e);
  if (middle) {
    state.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, camX: state.camX, viewY: state.viewY };
    canvas.classList.add('grabbing');
  } else if (state.tool === 'hand') {
    state.drag = startRotate(e) || startHand(p);
    if (state.drag) canvas.classList.add('grabbing');
    else state.pointerId = null;
  } else if (state.tool === 'select') {
    state.drag = startSelect(p);
    if (!state.drag) state.pointerId = null;
  } else if (state.tool === 'eraser') {
    state.drag = { kind: 'eraser', erased: [] };
    eraseAt(p);
  } else if (state.tool === 'crayon') {
    state.drag = { kind: 'crayon', pts: [p] };
  } else if (state.tool === 'predict') {
    state.drag = { kind: 'predict', pts: [p] };
  } else {
    state.drag = { kind: state.tool, start: p, end: p };
  }
});

// Το μεσαίο πλήκτρο δεν πρέπει να ανοίγει την αυτόματη κύλιση του φυλλομετρητή.
canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

canvas.addEventListener('pointermove', (e) => {
  if (state.pointerId === null && e.pointerType === 'mouse') {
    canvas.classList.toggle('over-mark', state.marks.some((m) => Math.hypot(e.clientX - m.x, e.clientY - m.y) <= 20));
  }
  if (touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.pinch) { movePinch(); return; }
  }
  if (e.pointerId !== state.pointerId || !state.drag) return;
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of events.length ? events : [e]) {
    const p = pointFromEvent(ev);
    const d = state.drag;
    if (d.kind === 'pan') {
      state.camX = d.camX - (ev.clientX - d.sx) / state.ppm;
      state.viewY = d.viewY + (ev.clientY - d.sy) / state.ppm;
      clampCamera();
    } else if (d.kind === 'move') {
      // Το κέντρο του σώματος δεν κατεβαίνει κάτω από το έδαφος.
      const w = pointToMeters(p);
      physics.placeAt(d.obj.body, { x: w.x - d.off[0], y: Math.min(w.y - d.off[1], 0), a: d.a });
    } else if (d.kind === 'rotate') {
      const pos = d.obj.body.translation();
      const [cx, cy] = worldToScreen(pos.x, pos.y);
      d.a = snapAngle(d.from.a + Math.atan2(ev.clientY - cy, ev.clientX - cx) - d.p0);
      physics.placeAt(d.obj.body, { x: pos.x, y: pos.y, a: d.a });
    } else if (d.kind === 'grab') {
      if (physics.grab) { physics.grab.target = pointToMeters(p); physics.grab.dead = 12 / state.ppm; }
      if (dist(p, d.start) > 6) d.moved = true;
    } else if (d.kind === 'crayon' || d.kind === 'predict') {
      if (dist(d.pts[d.pts.length - 1], p) > 2) d.pts.push(p);
    } else if (d.kind === 'eraser') {
      eraseAt(p);
    } else {
      d.end = p;
      if (d.kind === 'join') {
        if (!d.path) d.path = [d.start];
        if (dist(d.path[d.path.length - 1], p) > 4) d.path.push(p);
      }
    }
  }
});

// Τελειώνει ό,τι κάνει ο δείκτης. Με cancelled = true, όπως όταν ακουμπήσει και
// δεύτερο δάχτυλο, η γραμμή που ζωγραφιζόταν χάνεται και το σώμα γυρίζει πίσω.
function finishDrag(cancelled) {
  const d = state.drag;
  state.pointerId = null;
  state.drag = null;
  canvas.classList.remove('grabbing');
  if (!d || d.kind === 'pan') return;
  if (d.kind === 'jointTap') {
    if (!cancelled) openJointPanel(d.joint);
    return;
  }
  if (d.kind === 'selectTap') {
    if (!cancelled) openObjPanel(d.obj);
    return;
  }
  if (d.kind === 'grab') {
    physics.grab = null;
    return;
  }
  if (d.kind === 'move' || d.kind === 'rotate') {
    if (cancelled) {
      physics.placeAt(d.obj.body, d.from);
      syncWorldPins(d.obj);
      return;
    }
    const to = poseOf(d.obj);
    // Ένα πάτημα χωρίς σύρσιμο δεν αλλάζει τίποτα. Τον πίνακα τον ανοίγει το Βελάκι.
    if (Math.hypot(to.x - d.from.x, to.y - d.from.y) < 1e-4 && Math.abs(to.a - d.from.a) < 1e-4) return;
    const homeToo = state.sim === 'edit';
    if (homeToo) d.obj.home = { ...to };
    syncWorldPins(d.obj);
    record({ type: 'move', obj: d.obj, from: d.from, to, homeToo });
    return;
  }
  if (d.kind === 'eraser') {
    if (d.erased.length) record({ type: 'remove', items: d.erased });
    return;
  }
  if (cancelled) return;
  if (d.kind === 'join') {
    if (state.join === 'pin') createPin(d.start);
    else if (state.join === 'pulley' || state.join === 'pulleyFree') createPulley(d.start, state.join === 'pulley');
    else createLink(state.join, d.start, d.end, d.path ? [...d.path, d.end] : null);
    return;
  }
  if (d.kind === 'predict') finishPrediction(d.pts);
  else if (d.kind === 'crayon') finishCrayon(d.pts);
  else if (d.kind === 'line') {
    const s = snapLine(d.start, d.end);
    if (dist(d.start, s.end) >= 10) finishLine([d.start, s.end]);
  } else if (d.kind === 'shape') finishShape(d.start, d.end);
}

function endPointer(e, cancelled) {
  if (touches.has(e.pointerId)) {
    touches.delete(e.pointerId);
    if (state.pinch) {
      if (touches.size < 2) state.pinch = null;
      return;
    }
  }
  if (e.pointerId !== state.pointerId) return;
  finishDrag(cancelled);
}

canvas.addEventListener('pointerup', (e) => endPointer(e, false));
canvas.addEventListener('pointercancel', (e) => endPointer(e, true));

// Δύο δάχτυλα. Το σημείο του κόσμου που ήταν ανάμεσά τους μένει ανάμεσά τους,
// οπότε η εικόνα ακολουθεί τα δάχτυλα και μεγαλώνει ή μικραίνει μαζί τους.
function pinchPoints() {
  const [a, b] = [...touches.values()];
  return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 10) };
}

function startPinch() {
  const p = pinchPoints();
  state.pinch = {
    d0: p.d,
    viewW0: state.viewW,
    wx: (p.mx - state.W / 2) / state.ppm + state.camX,
    wy: (p.my - state.floorPx) / state.ppm - state.viewY,
  };
}

function movePinch() {
  const s = state.pinch;
  const p = pinchPoints();
  const newW = Math.min(Math.max(s.viewW0 * (s.d0 / p.d), WORLD_MIN_M), WORLD_MAX_M);
  state.viewW = newW;
  state.ppm = state.W / newW;
  state.camX = s.wx - (p.mx - state.W / 2) / state.ppm;
  state.viewY = (p.my - state.floorPx) / state.ppm - s.wy;
  clampCamera();
  scaleChanged();
}

// Πρόβλεψη
//
// Πριν από την Έναρξη το παιδί ζωγραφίζει τι πιστεύει ότι θα γίνει, για παράδειγμα
// τη διαδρομή μιας μπάλας, ή πατά εκεί που νομίζει ότι θα σταματήσει κάτι. Η πρόβλεψη
// δεν είναι σώμα. Είναι μια διακεκομμένη γραμμή στο φύλλο, που μένει και μετά την
// Επιστροφή, ώστε να ξαναδοκιμαστεί. Όσο υπάρχει πρόβλεψη, κάθε σώμα που κινείται
// αφήνει ίχνος, και η σύγκριση φαίνεται με μια ματιά. Η Γόμα σβήνει και τις προβλέψεις.
// Η ιδέα είναι η πρόβλεψη, παρατήρηση και εξήγηση, με το ίδιο μέσο που φτιάχνει τον
// κόσμο, τη ζωγραφιά.

const PREDICT_COLOR = '#7b3fb0';

function finishPrediction(raw) {
  const k = state.ppm;
  let stroke;
  if (raw.length < 2 || pathLength(raw) < 8) {
    stroke = { pts: [[raw[0][0] / k, raw[0][1] / k]], dot: true };
  } else {
    const pts = simplify(smooth(resample(raw, 3, false), false, 2), 1.5, 160);
    stroke = { pts: pts.map(([x, y]) => [x / k, y / k]) };
  }
  state.predictions.push(stroke);
  record({ type: 'predict', stroke });
}

function hitPrediction(px) {
  const k = state.ppm;
  for (let i = state.predictions.length - 1; i >= 0; i--) {
    const s = state.predictions[i];
    const pts = s.pts.map(([x, y]) => [x * k, y * k]);
    if (s.dot ? Math.hypot(px[0] - pts[0][0], px[1] - pts[0][1]) < 16 : distToPolyline(px, pts, false) < 10) return s;
  }
  return null;
}

function removePrediction(s) {
  const pindex = state.predictions.indexOf(s);
  if (pindex < 0) return null;
  state.predictions.splice(pindex, 1);
  return { prediction: s, pindex };
}

function trailMoved(tr) {
  const a = tr.pts[0];
  const far = 6 / state.ppm;
  return tr.pts.some((p) => Math.hypot(p.x - a.x, p.y - a.y) > far);
}

// Ένα μικρό συννεφάκι σκέψης με ερωτηματικό στην αρχή κάθε πρόβλεψης, για να
// ξεχωρίζει από ό,τι ζωγραφίζεται με κηρομπογιά, χωρίς να χρειάζεται ανάγνωση.
function drawThought(x, y) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,253,248,0.95)';
  ctx.strokeStyle = PREDICT_COLOR;
  ctx.lineWidth = 2;
  for (const [cx, cy, r] of [[x - 7, y + 9, 2.5], [x - 3, y + 3, 3.5], [x + 8, y - 10, 11]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = PREDICT_COLOR;
  ctx.font = '700 14px Comfortaa, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', x + 8, y - 9);
  ctx.restore();
}

function predictionPath(pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

function drawPredictions() {
  const k = state.ppm;
  const live = state.drag && state.drag.kind === 'predict' ? state.drag.pts : null;
  if (!state.predictions.length && !live) return;
  const w = isSmall() ? 5 : 4;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const strokes = state.predictions.map((s) => ({ dot: s.dot, pts: s.pts.map(([x, y]) => [x * k, y * k]) }));
  if (live) strokes.push({ pts: live, live: true });
  for (const s of strokes) {
    const [x0, y0] = s.pts[0];
    if (s.dot) {
      // Ένα σημείο: ένας στόχος, εκεί που το παιδί πιστεύει ότι θα σταματήσει κάτι.
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(255,253,248,0.9)';
      ctx.lineWidth = w + 3;
      ctx.beginPath();
      ctx.arc(x0, y0, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = PREDICT_COLOR;
      ctx.lineWidth = w - 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x0 - 6, y0 - 6); ctx.lineTo(x0 + 6, y0 + 6);
      ctx.moveTo(x0 + 6, y0 - 6); ctx.lineTo(x0 - 6, y0 + 6);
      ctx.stroke();
      drawThought(x0 + 12, y0 - 14);
      continue;
    }
    predictionPath(s.pts);
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,253,248,0.85)';
    ctx.lineWidth = w + 4;
    ctx.stroke();
    ctx.setLineDash([11, 8]);
    ctx.strokeStyle = s.live ? rgba(PREDICT_COLOR, 0.7) : PREDICT_COLOR;
    ctx.lineWidth = w;
    ctx.stroke();
    // Ένα βελάκι στο τέλος δείχνει προς τα πού πιστεύουμε ότι θα πάει.
    if (s.pts.length > 2) {
      const [x1, y1] = s.pts[s.pts.length - 1];
      let j = s.pts.length - 2;
      while (j > 0 && Math.hypot(x1 - s.pts[j][0], y1 - s.pts[j][1]) < 12) j--;
      const a = Math.atan2(y1 - s.pts[j][1], x1 - s.pts[j][0]);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x1 + Math.cos(a) * 4, y1 + Math.sin(a) * 4);
      ctx.lineTo(x1 + Math.cos(a + 2.5) * 13, y1 + Math.sin(a + 2.5) * 13);
      ctx.lineTo(x1 + Math.cos(a - 2.5) * 13, y1 + Math.sin(a - 2.5) * 13);
      ctx.closePath();
      ctx.fillStyle = PREDICT_COLOR;
      ctx.fill();
    }
    if (!s.live) drawThought(x0, y0 - 6);
  }
  ctx.restore();
}

// Δίδυμος κόσμος
//
// Ένα κουμπί φτιάχνει δίπλα στη σκηνή ένα ακριβές αντίγραφό της, τον κόσμο Β. Το παιδί
// αλλάζει ένα μόνο πράγμα στον Β, για παράδειγμα το υλικό μιας μπάλας ή την κλίση μιας
// ράμπας, και με την Έναρξη οι δύο κόσμοι κινούνται μαζί. Έτσι φαίνεται τι κάνει η μία
// αλλαγή, που είναι ο έλεγχος μεταβλητών της διερεύνησης, χωρίς οδηγίες. Ό,τι διαφέρει
// στον Β από τον Α παίρνει ένα σημάδι, πριν από την Έναρξη. Οι δύο κόσμοι είναι κομμάτια
// του ίδιου φύλλου, αρκετά μακριά για να μην αγγίζονται, οπότε η βαρύτητα, ο αέρας και
// το δάπεδο είναι κοινά. Με τοίχους δεν χωρούν δύο κόσμοι.

const TWIN_COLOR = '#2f6f9f';

const twinActive = () => !!state.twin && objects.some((o) => o.spec.twinOf !== undefined);

// Ένα σώμα ανήκει στον Β αν είναι δίδυμο ενός σώματος του Α ή αν ζωγραφίστηκε στη
// μεριά του Β. Μετρά η θέση όπου στήθηκε, όχι όπου βρίσκεται την ώρα της κίνησης.
const inWorldB = (o) => !!state.twin && (o.spec.twinOf !== undefined || o.home.x > state.twin.x);

function syncTwinSides() {
  if (!physics) return;
  const s = new WeakSet();
  if (state.twin) for (const o of objects) if (o.body && inWorldB(o)) s.add(o.body);
  physics.inB = s;
}

// Η εικόνα της αρχής, τη στιγμή που φτιάχτηκε ο Β. Με αυτήν συγκρίνεται κάθε κόσμος,
// ώστε κάθε λίστα να γράφει τι άλλαξε ο χρήστης στον δικό της κόσμο.
function twinSummary(spec, home, dx = 0) {
  const m = spec.mat || {};
  return {
    m: spec.material, lq: spec.kind === 'liquid',
    mat: [m.density, m.friction, m.restitution, m.rolling, m.viscosity].join(','),
    fx: !!spec.fixed, ml: JSON.stringify(spec.massLock || null), th: spec.thickness,
    x: home.x - dx, y: home.y, a: home.a || 0,
  };
}

function jointSummary(j, dx = 0) {
  return {
    k: j.k ?? null, len: j.length ?? null, d: j.damping ?? null, mo: j.motor ?? null, ax: j.axle || null,
    meter: !!j.meter, lb: j.b === null || j.b === undefined ? [j.lb[0] - dx, j.lb[1]] : null,
  };
}

// Τα αναγνωριστικά μιας σύνδεσης είναι τα σώματα που ενώνει, με τα αναγνωριστικά του Α.
const baseIdOf = (o) => (o ? (o.spec.twinOf ?? o.spec.id) : 's');
const jointKeyOf = (kind, a, b, via) => `${kind}:${a}:${b}${via && via.length ? ':' + via.join(',') : ''}`;

function liveBase() {
  const objs = {}, js = {}, count = new Map();
  for (const o of objects) if (!inWorldB(o)) objs[o.spec.id] = twinSummary(o.restShape ? { ...o.spec, ...o.restShape } : o.spec, o.home);
  for (const j of joints) {
    if (inWorldB(j.a)) continue;
    const k0 = jointKeyOf(j.kind, baseIdOf(j.a), baseIdOf(j.b), j.via && j.via.map(baseIdOf));
    const n = (count.get(k0) || 0) + 1;
    count.set(k0, n);
    js[`${k0}#${n}`] = jointSummary(j);
  }
  return { objs, joints: js, world: { ...recA() } };
}

function checkBase(b) {
  if (!b || typeof b !== 'object' || !b.objs || typeof b.objs !== 'object' || !b.joints || typeof b.joints !== 'object') return null;
  const world = checkRec(b.world);
  return world ? { objs: b.objs, joints: b.joints, world } : null;
}

const nearly = (a, b, tol = 1e-6) => (a === b) || (isNum(a) && isNum(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)));
const lowerWord = (s) => s.toLocaleLowerCase(lang() === 'el' ? 'el-GR' : 'en-GB');

function matWord(id, liquid) {
  if (id === CUSTOM.id) return t('tw_customMat');
  if (id === CUSTOM_LIQUID.id) return t('tw_customLiquid');
  // Μετά το από θέλει αιτιατική: από πάγο, από σίδηρο, από χαλκό, από φελλό.
  const w = lowerWord(t(id));
  return !liquid && lang() === 'el' ? w.replace(/ος$/, 'ο') : w;
}
const bodySubject = (s) => (s.lq ? t('tw_liquid', { a: matWord(s.m, true) }) : t('tw_body', { a: matWord(s.m) }));
const jointSubject = (kind, meter) => t(meter ? 'tw_j_meter' : `tw_j_${kind}`);

// Τι άλλαξε σε κάθε κόσμο από την αρχή. Κάθε αλλαγή έχει ένα κλειδί, τη μεταβλητή που
// άλλαξε. Η ίδια μεταβλητή που αλλάζει και στους δύο κόσμους μετρά μία φορά.
const placeTol = () => Math.max(1e-3, 8 / state.ppm);

function twinChanges() {
  const tw = state.twin, base = tw && tw.base;
  if (!base) return null;
  const out = { A: [], B: [], keys: new Set(), marked: new Set() };
  const add = (side, key, text, obj) => {
    out[side].push(text);
    out.keys.add(key);
    if (obj) out.marked.add(obj);
  };
  const seen = { A: new Set(), B: new Set() };
  for (const o of objects) {
    const side = inWorldB(o) ? 'B' : 'A';
    const bid = side === 'B' ? o.spec.twinOf : o.spec.id;
    const b = bid !== undefined ? base.objs[bid] : undefined;
    const s = twinSummary(o.spec, o.home, side === 'B' ? tw.dx : 0);
    if (!b) {
      add(side, `new:${o.spec.id}`, s.lq ? t('tw_newLiquid', { a: matWord(s.m, true) }) : t('tw_new', { a: matWord(s.m) }), o);
      continue;
    }
    seen[side].add(String(bid));
    const who = bodySubject(b);
    if (s.m !== b.m) add(side, `o${bid}:mat`, t(b.lq ? 'tw_liquidMaterial' : 'tw_material', { s: who, b: matWord(s.m, b.lq) }), o);
    else if (s.mat !== b.mat) add(side, `o${bid}:mat`, t('tw_matprop', { s: who }), o);
    if (s.fx !== b.fx && !b.lq) add(side, `o${bid}:fixed`, t(s.fx ? 'tw_fixed' : 'tw_moving', { s: who }), o);
    if (s.ml !== b.ml) add(side, `o${bid}:mass`, t('tw_mass', { s: who }), o);
    if (!nearly(s.th, b.th)) add(side, `o${bid}:thick`, t('tw_thick', { s: who }), o);
    // Μια μετακίνηση λίγων pixel, όπως όταν το Χέρι μόλις ακούμπησε ένα σώμα, δεν μετρά.
    if (Math.hypot(s.x - b.x, s.y - b.y) > placeTol() || Math.abs(s.a - b.a) > 0.035) add(side, `o${bid}:place`, t('tw_place', { s: who }), o);
  }
  for (const side of ['A', 'B']) {
    for (const [id, b] of Object.entries(base.objs)) {
      if (!seen[side].has(id)) add(side, `o${id}:gone`, t('tw_gone', { s: bodySubject(b) }));
    }
  }
  // Οι συνδέσεις.
  const jseen = { A: new Set(), B: new Set() }, count = { A: new Map(), B: new Map() };
  for (const j of joints) {
    const side = inWorldB(j.a) ? 'B' : 'A';
    const k0 = jointKeyOf(j.kind, baseIdOf(j.a), baseIdOf(j.b), j.via && j.via.map(baseIdOf));
    const n = (count[side].get(k0) || 0) + 1;
    count[side].set(k0, n);
    const key = `${k0}#${n}`;
    const b = base.joints[key];
    const who = jointSubject(j.kind, j.meter);
    if (!b || (side === 'B' && j.a.spec.twinOf === undefined)) {
      add(side, `j${key}:new:${side}`, t('tw_jnew', { j: who }));
      continue;
    }
    jseen[side].add(key);
    const s = jointSummary(j, side === 'B' ? state.twin.dx : 0);
    if (!nearly(s.k, b.k)) add(side, `j${key}:k`, t(s.k > b.k ? 'tw_jkUp' : 'tw_jkDown', { j: who }));
    if (!nearly(s.len, b.len)) add(side, `j${key}:len`, t('tw_jlen', { j: who }));
    if (!nearly(s.d, b.d)) add(side, `j${key}:damp`, t('tw_jdamp', { j: who }));
    if (!nearly(s.mo, b.mo)) add(side, `j${key}:motor`, t('tw_motor', { j: who }));
    if (s.ax !== b.ax) add(side, `j${key}:axle`, t('tw_axle', { j: who }));
    if (s.lb && b.lb && Math.hypot(s.lb[0] - b.lb[0], s.lb[1] - b.lb[1]) > placeTol()) add(side, `j${key}:place`, t('tw_jplace', { j: who }));
  }
  for (const side of ['A', 'B']) {
    for (const key of Object.keys(base.joints)) {
      if (jseen[side].has(key)) continue;
      const kind = key.split(':')[0];
      add(side, `j${key}:gone`, t('tw_jgone', { j: jointSubject(kind, base.joints[key].meter) }));
    }
  }
  // Ο κόσμος.
  const w0 = base.world;
  for (const [side, r] of [['A', recA()], ['B', recB()]]) {
    const g0 = recGravity(w0), g1 = recGravity(r);
    if (g0.id !== g1.id || !nearly(g0.g, g1.g) || !nearly(g0.angle, g1.angle)) {
      const text = g1.id === 'gNone' ? t('tw_gravityNone') : g1.id === 'gCustom' ? t('tw_gravityCustom') : t('tw_gravity', { w: t('where_' + g1.id) });
      add(side, 'w:gravity', text);
    }
    if (r.airId !== w0.airId) add(side, 'w:air', r.airId === 'airNone' ? t('tw_airNone') : t('tw_air', { b: lowerWord(t(r.airId)) }));
    if (Math.abs(r.wind - w0.wind) > 0.05) add(side, 'w:wind', t('tw_wind'));
    if ((r.losses === false) !== (w0.losses === false)) add(side, 'w:losses', t(r.losses === false ? 'tw_lossesOff' : 'tw_lossesOn'));
    const d0 = recGround(w0), d1 = recGround(r);
    if (r.groundId !== w0.groundId || !nearly(d0.friction, d1.friction) || !nearly(d0.rolling, d1.rolling)) {
      add(side, 'w:ground', d1.custom ? t('tw_groundCustom') : t('tw_ground', { b: lowerWord(t(r.groundId)) }));
    }
  }
  return out;
}

// Οι δύο λίστες πάνω από τους κόσμους. Αν ο χρήστης αλλάξει περισσότερες από μία
// μεταβλητές, μια υπενθύμιση λέει ότι σε μια διερεύνηση αλλάζουμε μία κάθε φορά, με
// λόγια για την ηλικία του. Η υπενθύμιση εμφανίζεται και ως μήνυμα τη στιγμή της αλλαγής.
let twinView = { at: 0, text: '', marked: new Set() };
function updateTwinPanel() {
  const panel = $('twinPanel');
  if (!twinActive() || !state.twin.base) {
    if (!panel.hidden) panel.hidden = true;
    twinView.marked = new Set();
    return;
  }
  const now = performance.now();
  if (now - twinView.at > 200 || panel.hidden) {
    twinView.at = now;
    const ch = twinChanges();
    twinView.marked = ch.marked;
    const many = ch.keys.size > 1;
    const warnKey = many ? `twinOneVar_${state.level}` : null;
    const text = JSON.stringify([ch.A, ch.B, warnKey, state.level, lang()]);
    if (text !== twinView.text) {
      twinView.text = text;
      for (const side of ['A', 'B']) {
        const ul = $(`twinList${side}`);
        ul.innerHTML = '';
        // Μια πολύ μεγάλη λίστα δεν σκεπάζει το φύλλο. Μετά τις έξι γράφει πόσες ακόμη.
        let items = ch[side].length ? ch[side] : [t('twinSame')];
        if (items.length > 6) items = [...items.slice(0, 5), t('twinMore', { n: items.length - 5 })];
        for (const s of items) {
          const li = document.createElement('li');
          li.textContent = s;
          if (!ch[side].length) li.className = 'none';
          ul.append(li);
        }
      }
      const warn = $('twinWarn');
      warn.hidden = !warnKey;
      warn.textContent = warnKey ? t(warnKey) : '';
      $('twinNote').hidden = ch.keys.size > 0;
    }
    // Η παρέμβαση: κάθε φορά που προστίθεται μια αλλαγή και υπάρχει λόγος υπενθύμισης.
    if (state.twinVarCount !== null && ch.keys.size > state.twinVarCount && warnKey) toast(warnKey);
    state.twinVarCount = ch.keys.size;
  }
  panel.hidden = false;
  panel.classList.toggle('dim', state.sim === 'running');
  // Οι δύο κάρτες κάθονται δεξιά και αριστερά από το σύνορο, όσο χωρούν στην οθόνη.
  const sx = originX() + state.twin.x * state.ppm;
  const w = panel.offsetWidth;
  const left = Math.min(Math.max(sx - w / 2, 8), Math.max(8, state.W - w - 8));
  const top = state.W <= 760 ? 186 : 146;
  if (panel.style.left !== `${left}px`) panel.style.left = `${left}px`;
  if (panel.style.top !== `${top}px`) panel.style.top = `${top}px`;
}

// Αλλαγή όλης της σκηνής, από ένα έτοιμο πείραμα ή από τον Δίδυμο κόσμο, που αναιρείται.
// Τα σώματα που φεύγουν κρατιούνται όπως είναι, όπως με τον Καθαρισμό, ώστε η Αναίρεση
// να τα ξαναβάζει και να ισχύουν και οι παλιότερες αναιρέσεις.
function worldSnapshot() {
  return { w: sceneData().world, preds: state.predictions };
}

function restoreWorld(s) {
  applyWorldData(s.w);
  state.predictions = s.preds;
  if (state.twin && !state.twin.base) state.twin.base = liveBase();
}

function detachAll() {
  if (panelObj) closeObjPanel();
  if (jointPanel) closeJointPanel();
  physics.grab = null;
  state.selected = null;
  return [...objects].reverse().map((o) => detachObject(o)).filter(Boolean);
}

function reviveItems(items) {
  for (const it of [...items].reverse()) reviveObject(it.obj, it.pose, it.index);
  const back = items.flatMap((it) => it.joints || []).sort((x, y) => x.index - y.index);
  for (const it of back) attachJoint(it.joint, it.index);
  pourSig = '';
  physics.pocketState = new WeakMap();
  physics.gearLinks.clear();
  physics.gearAngle = new WeakMap();
  syncTwinSides();
}

function sceneSwap(data) {
  const bad = checkScene(data);
  if (bad) { toast(bad); return false; }
  if (state.sim !== 'edit') resetWorld();
  editWorld('A');
  const before = worldSnapshot();
  const out = detachAll();
  loadScene(data, true);
  record({ type: 'scene', out, before, after: worldSnapshot() });
  return true;
}

function undoScene(a, back) {
  if (state.sim !== 'edit') resetWorld();
  editWorld('A');
  // Ο κόσμος που αφήνουμε κρατιέται όπως είναι τώρα, ώστε η Επανάληψη να τον φέρνει
  // πίσω με όσες ρυθμίσεις άλλαξαν στο μεταξύ, όπως τη βαρύτητα του Β.
  if (back) a.after = worldSnapshot(); else a.before = worldSnapshot();
  const gone = detachAll();
  reviveItems(back ? a.out : a.in);
  if (back) { a.in = gone; a.out = null; } else { a.out = gone; a.in = null; }
  restoreWorld(back ? a.before : a.after);
  state.twinVarCount = null;
  updateUi();
}

function toggleTwin() {
  if (twinActive()) {
    editWorld('A');
    const data = sceneData();
    // Φεύγει ό,τι ανήκει στον Β: τα δίδυμα και ό,τι ζωγραφίστηκε στη μεριά του.
    const keep = data.objects.map((it) => it.spec.twinOf === undefined && it.home.x < state.twin.x);
    const newIndex = [];
    let n = 0;
    keep.forEach((k, i) => { newIndex[i] = k ? n++ : -1; });
    const idx = (i) => (i === null || i === undefined ? i : newIndex[i]);
    data.objects = data.objects.filter((_, i) => keep[i]);
    data.joints = data.joints
      .filter((j) => keep[j.a] && (j.b === null || j.b === undefined || keep[j.b]) && !(j.via || []).some((v) => !keep[v]))
      .map((j) => ({ ...j, a: idx(j.a), b: idx(j.b), via: j.via ? j.via.map(idx) : undefined }));
    const tw = state.twin;
    Object.assign(data.world, { twin: undefined, viewW: tw.viewW0 ?? data.world.viewW, camX: tw.camX0 ?? data.world.camX, viewY: tw.viewY0 ?? data.world.viewY });
    // Οι προβλέψεις που ζωγραφίστηκαν στη μεριά του Β φεύγουν μαζί του.
    if (data.world.predictions) {
      data.world.predictions = data.world.predictions.filter((s) => s.pts.some(([x]) => x < tw.x));
      if (!data.world.predictions.length) data.world.predictions = undefined;
    }
    sceneSwap(data);
    toast('twinOff');
    return;
  }
  if (!objects.length) { toast('twinEmpty'); return; }
  if (state.walls) { toast('twinWalls'); return; }
  const data = sceneData();
  let x0 = Infinity, x1 = -Infinity;
  for (const it of data.objects) {
    const r = it.spec.radius || 0;
    x0 = Math.min(x0, it.home.x - r);
    x1 = Math.max(x1, it.home.x + r);
  }
  for (const j of data.joints) {
    if (j.b === null || j.b === undefined) { x0 = Math.min(x0, j.lb[0]); x1 = Math.max(x1, j.lb[0]); }
  }
  const width = x1 - x0;
  const gap = Math.max(1.2, 0.3 * width);
  const dx = width + gap;
  const n = data.objects.length;
  let maxId = Math.max(0, ...data.objects.map((it) => it.spec.id || 0));
  const copies = data.objects.map((it) => {
    const spec = JSON.parse(JSON.stringify(it.spec));
    spec.twinOf = it.spec.id;
    spec.id = ++maxId;
    // Τα παράθυρα ενέργειας δεν διπλασιάζονται, για να μη γεμίσει η οθόνη.
    delete spec.showEnergy;
    const copy = { spec, home: { ...it.home, x: it.home.x + dx } };
    if (it.pour) copy.pour = { ...it.pour, polys: it.pour.polys.map((poly) => poly.map(([x, y]) => [x + dx, y])) };
    return copy;
  });
  const jcopies = data.joints.map((j) => ({
    ...j,
    a: j.a + n,
    b: j.b === null || j.b === undefined ? j.b : j.b + n,
    lb: j.b === null || j.b === undefined ? [j.lb[0] + dx, j.lb[1]] : j.lb,
    via: j.via ? j.via.map((v) => v + n) : undefined,
    showEnergy: undefined,
  }));
  data.objects.push(...copies);
  data.joints.push(...jcopies);
  const span = x1 + dx - x0;
  // Η αρχή για τις λίστες των αλλαγών: τα σώματα, οι συνδέσεις και ο κόσμος του Α.
  const base = { objs: {}, joints: {}, world: { ...worldRec() } };
  for (const it of data.objects.slice(0, n)) base.objs[it.spec.id] = twinSummary(it.spec, it.home);
  const count = new Map();
  for (const j of data.joints.slice(0, data.joints.length - jcopies.length)) {
    const id = (i) => (i === null || i === undefined ? 's' : data.objects[i].spec.id);
    const k0 = jointKeyOf(j.kind, id(j.a), id(j.b), j.via && j.via.map(id));
    const c = (count.get(k0) || 0) + 1;
    count.set(k0, c);
    base.joints[`${k0}#${c}`] = jointSummary(j);
  }
  data.world.twin = {
    x: x1 + gap / 2, dx, viewW0: state.viewW, camX0: state.camX, viewY0: state.viewY,
    world: { ...worldRec(), gravityCustom: { ...worldRec().gravityCustom }, groundCustom: { ...worldRec().groundCustom } }, base,
  };
  data.world.viewW = Math.min(Math.max(span * 1.3, state.viewW), WORLD_MAX_M);
  data.world.camX = (x0 + x1 + dx) / 2;
  sceneSwap(data);
  toast('twinOn');
}

function drawTwinBorder() {
  if (!twinActive()) return;
  const k = state.ppm;
  const x = state.twin.x * k;
  const top = -(state.viewY + visibleHeightM()) * k;
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = rgba(TWIN_COLOR, 0.55);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, top);
  ctx.stroke();
  ctx.restore();
}

// Το σημάδι της αλλαγής, ένα πορτοκαλί αστεράκι πάνω από κάθε σώμα που άλλαξε σε σχέση
// με την αρχή, σε όποιον κόσμο κι αν είναι. Πριν από την Έναρξη και σε παύση, γιατί την
// ώρα της κίνησης οι θέσεις διαφέρουν έτσι κι αλλιώς.
function drawTwinMarks() {
  if (!twinActive() || state.sim === 'running') return;
  const k = state.ppm;
  const marked = [...twinView.marked].filter((o) => objects.includes(o) && !isLiquid(o));
  ctx.save();
  for (const o of marked) {
    const p = o.body.translation();
    const x = p.x * k, y = (p.y - o.spec.radius) * k - 16;
    ctx.fillStyle = '#e8892b';
    ctx.strokeStyle = 'rgba(255,253,248,0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 5 : 11, a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
}

// Σχεδίαση στην οθόνη

function drawObjects(liquids) {
  const k = state.ppm;
  for (const o of objects) {
    if (isLiquid(o) !== liquids) continue;
    if (liquids && o.pools) { drawPools(o); continue; }
    const p = o.body.translation();
    const s = o.sprite;
    // Όσο αλλάζει η κλίμακα, η παλιά εικόνα απλώς μεγεθύνεται.
    // Ξαναζωγραφίζεται καθαρά όταν αφεθεί το ρυθμιστικό.
    const f = k / s.ppm;
    ctx.save();
    ctx.translate(p.x * k, p.y * k);
    ctx.rotate(o.body.rotation());
    ctx.drawImage(s.canvas, -s.ox * f, -s.oy * f, s.w * f, s.h * f);
    ctx.restore();
  }
}

// Ένα υγρό που χύθηκε. Διάφανο χρώμα με κυματιστές γραμμές παράλληλες στην
// επιφάνεια, ώστε να φαίνονται τα σώματα μέσα του, και μια γραμμή κηρομπογιάς
// στην επιφάνεια, που ανεβαίνει και κατεβαίνει με τη στάθμη.
function drawPools(o) {
  const k = state.ppm;
  const color = o.spec.mat.color;
  let any = false;
  // Οι κοιλότητες των σωμάτων, όπως μια βάρκα ή μια λεκάνη μέσα στο νερό, μένουν έξω
  // από το νερό της λεκάνης. Έχουν δικό τους νερό, που ζωγραφίζεται χωριστά.
  const holes = physics && physics.pocketAreas && physics.pocketAreas.length ? physics.pocketAreas : null;
  const R = 1e6;
  // Το νερό δεν ζωγραφίζεται ποτέ κάτω από το δάπεδο, στο y = 0.
  ctx.save();
  const ground = new Path2D();
  ground.rect(-R, -R, 2 * R, R);
  ctx.clip(ground);
  if (holes) {
    const clip = new Path2D();
    clip.rect(-R, -R, 2 * R, 2 * R);
    for (const part of holes) {
      part.forEach(([x, y], i) => (i ? clip.lineTo(x * k, y * k) : clip.moveTo(x * k, y * k)));
      clip.closePath();
    }
    ctx.save();
    ctx.clip(clip, 'evenodd');
  }
  drawPoolsInner(o, k, color, () => { any = true; });
  if (holes) ctx.restore();
  ctx.restore();
  drawPourGhost(o, k, color, any);
}

function drawPoolsInner(o, k, color, mark) {
  o.pools.forEach((p, pi) => {
    const f = p.frame, sh = p.shift || 0, S = p.S;
    const blocks = p.blocks.filter((b) => b.key < S && S > b.h0);
    if (!blocks.length) return;
    mark();
    // Όλα σχεδιάζονται στο πλέγμα της βαρύτητας, με u οριζόντια και w σε βάθος.
    // Η πάνω πλευρά των κομματιών που φτάνουν στην επιφάνεια ακολουθεί το κύμα.
    const surfW = (u) => -(S + sh + waveAt(p, u)) * k;
    const path = new Path2D();
    let u0 = Infinity, u1 = -Infinity, hLow = Infinity;
    // Κάθε κομμάτι φτάνει ως την επιφάνεια των στερεών γύρω του, με την κλίση τους.
    for (const b of blocks) {
      const hbL = blockBottom(b, false), hbR = blockBottom(b, true);
      const top = Math.min(S, b.h1);
      const lb = blockSide(b, hbL, false), rb = blockSide(b, hbR, true);
      const lt = blockSide(b, top, false), rt = blockSide(b, top, true);
      u0 = Math.min(u0, lb, lt); u1 = Math.max(u1, rb, rt); hLow = Math.min(hLow, hbL, hbR);
      path.moveTo(lb * k, -(hbL + sh) * k);
      path.lineTo(rb * k, -(hbR + sh) * k);
      if (S < b.h1) {
        const step = Math.max(4 / k, (rt - lt) / 120);
        path.lineTo(rt * k, surfW(rt));
        for (let u = rt - step; u > lt; u -= step) path.lineTo(u * k, surfW(u));
        path.lineTo(lt * k, surfW(lt));
      } else {
        const wt = -(b.h1 + sh) * k;
        path.lineTo(rt * k, wt);
        path.lineTo(lt * k, wt);
      }
      path.closePath();
    }
    const wTop = -(S + sh) * k, wBot = -(hLow + sh) * k;
    const rand = seeded(o.spec.seed + pi * 7919);
    ctx.save();
    ctx.transform(f.rx, f.ry, f.gx, f.gy, 0, 0);
    ctx.fillStyle = rgba(color, 0.32);
    ctx.fill(path);
    ctx.clip(path);
    ctx.lineCap = 'round';
    const stepX = Math.max(6, ((u1 - u0) * k) / 200);
    const stepY = Math.max(14, (wBot - wTop) / 80);
    for (let y = wTop + 10; y < wBot; y += stepY) {
      ctx.strokeStyle = rgba(color, 0.35 + rand() * 0.2);
      ctx.lineWidth = 2 + rand() * 1.2;
      ctx.beginPath();
      let first = true;
      for (let x = u0 * k - 10; x <= u1 * k + 10; x += stepX) {
        const yy = y + Math.sin((x + rand() * 2) / 11 + y) * 2.2;
        if (first) { ctx.moveTo(x, yy); first = false; } else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
    // Όσο ξεχειλίζει, μια λωρίδα υγρού πέφτει από το χείλος στο δοχείο από κάτω.
    if (p.flow > 0 && p.spillTo && p.spillU !== null) {
      const q = p.spillTo;
      ctx.save();
      ctx.transform(f.rx, f.ry, f.gx, f.gy, 0, 0);
      const x = p.spillU * k;
      const y0 = -(p.spillH + sh) * k, y1 = -(q.S + (q.shift || 0)) * k;
      crayonStroke(ctx, [[x, y0], [x + 1, (y0 + y1) / 2], [x, y1]], false, 5, color, rand);
      ctx.restore();
    }
    if (p.covered) return;
    ctx.save();
    ctx.transform(f.rx, f.ry, f.gx, f.gy, 0, 0);
    for (const [a, b] of poolDrawSurface(p)) {
      const pts = [];
      const step = Math.max(5, ((b - a) * k) / 160);
      for (let x = a * k; x < b * k; x += step) pts.push([x, surfW(x / k)]);
      pts.push([b * k, surfW(b)]);
      crayonStroke(ctx, pts, false, 3.5, color, rand);
    }
    ctx.restore();
  });
}

function drawPourGhost(o, k, color, any) {
  // Αν χύθηκε όλο, μένει μόνο ένα αχνό περίγραμμα εκεί που ζωγραφίστηκε,
  // ώστε να μπορεί να μετακινηθεί πάνω από ένα δοχείο ή να σβηστεί.
  if (!any && state.sim !== 'running') {
    const pos = o.body.translation();
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = rgba(color, 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    o.spec.points.forEach(([x, y], i) => {
      const X = (x + pos.x) * k, Y = (y + pos.y) * k;
      if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

// Το υγρό που μπήκε μέσα σε ποτήρια και βάρκες.
function drawInnerWater() {
  if (!physics || !physics.innerWater) return;
  const k = state.ppm;
  for (const w of physics.innerWater) {
    const path = new Path2D();
    for (const part of w.parts) {
      part.forEach(([x, y], i) => (i ? path.lineTo(x * k, y * k) : path.moveTo(x * k, y * k)));
      path.closePath();
    }
    // Πιο σκούρο από το νερό της λεκάνης, όσο έβγαινε όταν τα δύο σχεδιάζονταν το ένα
    // πάνω στο άλλο, ώστε να ξεχωρίζει το νερό που είναι μέσα στο δοχείο.
    ctx.fillStyle = rgba(w.color, 0.6);
    ctx.fill(path);
  }
}

// Οι προαιρετικοί τοίχοι, ως χοντρές γραμμές κηρομπογιάς.
const wallRand = seeded(21);
const wallJitter = Array.from({ length: 64 }, () => wallRand() - 0.5);
function drawWalls() {
  if (!state.walls) return;
  const k = state.ppm;
  const top = -(state.viewY + visibleHeightM() + 1) * k;
  ctx.save();
  ctx.strokeStyle = 'rgba(138,106,69,0.75)';
  ctx.lineCap = 'round';
  for (const x of [state.walls.x0 * k, state.walls.x1 * k]) {
    for (let pass = 0; pass < 3; pass++) {
      ctx.lineWidth = 3 + pass;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      const steps = 32;
      for (let i = 0; i <= steps; i++) {
        const y = (top * i) / steps;
        const xx = x + wallJitter[(i + pass * 7) % 64] * 2;
        if (i === 0) ctx.moveTo(xx, y); else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Όταν το Χέρι κρατά ένα σώμα, μια λεπτή γραμμή δείχνει από πού το κρατά.
function drawGrab() {
  const g = physics && physics.grab;
  if (!g) return;
  const k = state.ppm;
  const pos = g.body.translation(), a = g.body.rotation();
  const c = Math.cos(a), s = Math.sin(a);
  const px = (pos.x + g.local[0] * c - g.local[1] * s) * k;
  const py = (pos.y + g.local[0] * s + g.local[1] * c) * k;
  ctx.save();
  ctx.strokeStyle = 'rgba(58,50,39,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(g.target.x * k, g.target.y * k);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(58,50,39,0.75)';
  ctx.beginPath();
  ctx.arc(px, py, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPreview() {
  const d = state.drag;
  if (!d || d.kind === 'eraser' || d.kind === 'pan' || d.kind === 'move' || d.kind === 'rotate' || d.kind === 'jointTap' || d.kind === 'predict') return;
  if (d.kind === 'grab') {
    drawGrab();
    return;
  }
  if (d.kind === 'join') {
    if (state.join === 'rope' && d.path && pulleysOnPath([...d.path, d.end], []).length) {
      crayonStroke(ctx, [...d.path, d.end], false, 3.5, ROPE_COLOR, seeded(7));
    } else if (state.join === 'rope' || state.join === 'spring' || state.join === 'meter') {
      drawLink(state.join, d.start, d.end, 0, 7);
    }
    return;
  }
  const color = MATERIAL_BY_ID[currentMaterial()].color;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (d.kind === 'crayon') {
    ctx.strokeStyle = rgba(color, 0.85);
    ctx.lineWidth = LINE_WIDTH_PX * 0.8;
    ctx.beginPath();
    d.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  } else if (d.kind === 'line') {
    const s = snapLine(d.start, d.end);
    crayonStroke(ctx, [d.start, s.end], false, LINE_WIDTH_PX, color, seeded(3));
    ctx.fillStyle = '#3a3227';
    ctx.font = '700 15px Comfortaa, system-ui, sans-serif';
    ctx.fillText(`${s.incl}${t('degrees')}`, s.end[0] + 12, s.end[1] - 12);
  } else if (d.kind === 'shape' && state.shape === 'gear') {
    const pl = gearPlacement(d.end);
    const g = gearShape(state.gearTeeth, pl.pitch);
    const k = state.ppm, c = Math.cos(pl.a), s = Math.sin(pl.a);
    ctx.strokeStyle = rgba(color, 0.85);
    ctx.fillStyle = rgba(color, 0.15);
    ctx.lineWidth = 3;
    ctx.beginPath();
    g.points.forEach(([x, y], i) => {
      const X = (pl.c.x + x * c - y * s) * k, Y = (pl.c.y + x * s + y * c) * k;
      if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (d.kind === 'shape' && (state.shape === 'balance' || state.shape === 'scale')) {
    const solid = MATERIAL_BY_ID[state.material].color;
    const polys = [];
    if (state.shape === 'balance') {
      const g = balanceGeometry(d.start, d.end);
      polys.push([g.stand, false], [g.beam, true], ...g.trays.map((t) => [t, false]));
      ctx.strokeStyle = rgba('#b03a48', 0.6);
      ctx.lineWidth = 2;
      ctx.beginPath();
      g.trays.forEach((t, i) => { for (const p of [t[0], t[3]]) { ctx.moveTo(p[0], p[1]); ctx.lineTo(g.hooks[i][0], g.hooks[i][1]); } });
      ctx.stroke();
    } else {
      polys.push([scaleGeometry(d.start, d.end).outline, true]);
    }
    for (const [pts, closed] of polys) crayonStroke(ctx, pts, closed, LINE_WIDTH_PX, solid, seeded(3));
  } else if (d.kind === 'shape' && ['glass', 'overflow', 'basin'].includes(state.shape)) {
    const solid = MATERIAL_BY_ID[state.material].color;
    crayonStroke(ctx, containerPoints(state.shape, d.start, d.end), false, LINE_WIDTH_PX, solid, seeded(3));
  } else if (d.kind === 'shape') {
    const g = shapeGeometry(d.start, d.end, state.shape);
    ctx.strokeStyle = rgba(color, 0.85);
    ctx.fillStyle = rgba(color, 0.15);
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (state.shape === 'circle') ctx.arc(g.c[0], g.c[1], g.w / 2, 0, Math.PI * 2);
    else g.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + g.c[0], y + g.c[1]) : ctx.moveTo(x + g.c[0], y + g.c[1])));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// Αριθμός με ελληνική ή αγγλική υποδιαστολή.
function fmt(n, digits = 1) {
  const s = Number(n.toFixed(digits)).toString();
  return lang() === 'el' ? s.replace('.', ',') : s;
}

// Μήκος σε κατάλληλη μονάδα, μέτρα ή εκατοστά.
function lengthLabel(m) {
  if (m < 1) return `${fmt(m * 100, 0)} ${t('cmShort')}`;
  return `${fmt(m, m < 10 ? 1 : 0)} ${t('meterShort')}`;
}

// Χάρακας σε σταθερή θέση της οθόνης. Διαλέγει μόνος του ένα στρογγυλό μήκος,
// ώστε να έχει πάντα λογικό μέγεθος, όποια κι αν είναι η κλίμακα.
function drawRuler() {
  const k = state.ppm;
  const narrow = state.W <= 760;
  const choices = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
  const target = narrow ? 90 : 130;
  let L = choices[0];
  for (const c of choices) if (Math.abs(c * k - target) < Math.abs(L * k - target)) L = c;
  const x1 = state.W - 22, x0 = x1 - L * k;
  const y = state.floorPx - 18;
  ctx.save();
  // Όταν ο χάρακας ακουμπά ένα σώμα γίνεται ημιδιάφανος, για να μη σκεπάζει το σχέδιο.
  if (rulerOverBody(x0 - 8, y - 28, x1 + 8, y + 6)) ctx.globalAlpha = 0.28;
  ctx.fillStyle = 'rgba(251,247,238,0.85)';
  ctx.fillRect(x0 - 8, y - 28, x1 - x0 + 16, 34);
  ctx.strokeStyle = 'rgba(58,50,39,0.7)';
  ctx.fillStyle = 'rgba(58,50,39,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y); ctx.lineTo(x1, y);
  for (let i = 0; i <= 10; i++) {
    const x = x0 + (L * k * i) / 10;
    const hgt = i % 5 === 0 ? 8 : 4;
    ctx.moveTo(x, y); ctx.lineTo(x, y - hgt);
  }
  ctx.stroke();
  ctx.font = `700 ${narrow ? 11 : 13}px Comfortaa, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  if (!isSmall()) ctx.fillText(lengthLabel(L), (x0 + x1) / 2, y - 12);
  ctx.restore();
}

function rulerOverBody(rx0, ry0, rx1, ry1) {
  const k = state.ppm;
  for (const o of objects) {
    if (isLiquid(o) || !o.body) continue;
    const p = o.body.translation();
    const [sx, sy] = worldToScreen(p.x, p.y);
    const r = o.spec.radius * k + 4;
    if (sx + r > rx0 && sx - r < rx1 && sy + r > ry0 && sy - r < ry1) return true;
  }
  return false;
}

// Δείκτες για σώματα έξω από το πλάνο. Ένα βελάκι στο χρώμα του σώματος δείχνει
// προς τα πού βρίσκεται και πόσο μακριά.
function drawOffscreen() {
  const k = state.ppm;
  const narrow = state.W <= 760;
  const top = narrow ? 130 : 92;
  const bottom = state.floorPx - 24;
  const left = narrow ? 24 : 140;
  const right = state.W - 24;
  const marks = [];
  for (const o of objects) {
    if (isLiquid(o)) continue;
    const p = o.body.translation();
    const [sx, sy] = worldToScreen(p.x, p.y);
    const r = o.spec.radius * k;
    let gx = 0, gy = 0;
    if (sy + r < 0) gy = -(sy + r);
    else if (sy - r > state.floorPx + 10) gy = sy - r - state.floorPx - 10;
    if (sx + r < 0) gx = -(sx + r);
    else if (sx - r > state.W) gx = sx - r - state.W;
    if (!gx && !gy) continue;
    const ang = Math.atan2(sy - state.H / 2, sx - state.W / 2);
    marks.push({
      obj: o,
      x: Math.min(Math.max(sx, left), right),
      y: Math.min(Math.max(sy, top), bottom),
      ang,
      gap: Math.hypot(gx, gy) / k,
      color: o.spec.mat.outline || o.spec.mat.color,
    });
  }
  state.marks = marks;
  ctx.save();
  ctx.font = '700 11px Comfortaa, system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const m of marks) {
    ctx.fillStyle = 'rgba(255,253,248,0.95)';
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(m.x, m.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.ang);
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-4, -7);
    ctx.lineTo(-4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#3a3227';
    ctx.fillText(lengthLabel(m.gap), m.x, m.y + (m.y < state.H / 2 ? 31 : -22));
  }
  ctx.restore();
}

function draw() {
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  if (state.paper) ctx.drawImage(state.paper, 0, 0, state.W, state.H);
  const oy = originY();
  if (state.ground) {
    // Με Δίδυμο κόσμο, το δάπεδο του Α σταματά στο σύνορο και από εκεί αρχίζει του Β.
    const sx = state.twin && state.groundB ? originX() + state.twin.x * state.ppm : Infinity;
    for (const [img, x0, x1] of [[state.ground, -Infinity, sx], [state.groundB, sx, Infinity]]) {
      if (!img || x1 <= 0 || x0 >= state.W) continue;
      ctx.save();
      const l = Math.max(x0, 0), r = Math.min(x1, state.W);
      ctx.beginPath();
      ctx.rect(l, oy - 12, r - l, img.cssH + 12);
      ctx.clip();
      ctx.drawImage(img, 0, oy - 6, state.W, img.cssH);
      ctx.restore();
    }
  }
  updateTwinPanel();
  ctx.save();
  ctx.translate(originX(), oy);
  drawWalls();
  drawTwinBorder();
  drawTrails();
  drawObjects(false);
  drawObjects(true);
  drawInnerWater();
  drawJoints();
  drawForces();
  drawThermometers();
  drawScales();
  drawPredictions();
  drawTwinMarks();
  drawPreview();
  ctx.restore();
  drawRotateHandle();
  if (jointPanel) updateJointReadout();
  if (panelObj && isLiquid(panelObj)) updateLiquidReadout();
  updateInstruments();
  drawRuler();
  drawOffscreen();
  syncPanSliders();
}

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (physics) syncLiquids();
  if (physics && state.sim === 'running') {
    // Πιο αργά από το κανονικό, κάθε βήμα είναι μικρότερο. Πιο γρήγορα, γίνονται
    // περισσότερα κανονικά βήματα σε κάθε καρέ.
    acc += dt * Math.max(state.timeScale, 1);
    let n = 0;
    while (acc >= STEP && n < 12) {
      if (state.extremes && extremeStep()) { acc = 0; break; }
      physics.step(objects);
      afterStep();
      acc -= STEP;
      n++;
    }
    if (n === 12) acc = 0;
  } else {
    acc = 0;
    if (physics) physics.settleLiquids(objects);
  }
  draw();
  requestAnimationFrame(frame);
}

// Μέγεθος οθόνης

// Το δάπεδο βρίσκεται λίγο πάνω από την παλέτα, ώστε να μην το καλύπτουν οι κηρομπογιές.
function measureFloor() {
  const pal = document.querySelector('.palette').getBoundingClientRect();
  let top = pal.top;
  if (window.innerWidth <= 760) top = Math.min(top, document.querySelector('.tools').getBoundingClientRect().top);
  return Math.round(top - 16);
}

// Το έδαφος ζωγραφίζεται μία φορά, σε δική του εικόνα, ώστε να ανεβοκατεβαίνει με την κάμερα.
function makeGround(gm) {
  const c = document.createElement('canvas');
  c.cssH = state.H + 12;
  c.width = Math.ceil(state.W * state.dpr);
  c.height = Math.ceil(c.cssH * state.dpr);
  const g = c.getContext('2d');
  g.scale(state.dpr, state.dpr);
  g.fillStyle = gm.fill;
  g.fillRect(0, 6, state.W, c.cssH);
  // Η γραμμή του δαπέδου είναι ίσια, με την πάνω άκρη της ακριβώς στο ύψος του δαπέδου της
  // μηχανής. Πριν ήταν γραμμή κηρομπογιάς με μικρά βουναλάκια και με το δάπεδο στη μέση της,
  // οπότε ένα σώμα που ακουμπούσε φαινόταν να βυθίζεται ή να αιωρείται λίγο.
  g.fillStyle = gm.color;
  g.fillRect(0, 6, state.W, 4);
  return c;
}

function resize() {
  state.W = window.innerWidth;
  state.H = window.innerHeight;
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(state.W * state.dpr);
  canvas.height = Math.round(state.H * state.dpr);
  state.ppm = state.W / state.viewW;
  state.floorPx = measureFloor();
  state.paper = makePaper(state.W, state.H);
  refreshGrounds();
  rebuildSprites();
  clampCamera();
}

// Κουμπιά και πάνελ

const $ = (id) => document.getElementById(id);
const playBtn = $('playBtn');
const shapesBtn = $('shapesBtn');
const shapesMenu = $('shapesMenu');
const worldSlider = $('worldSize');

// Τα ρυθμιστικά είναι λογαριθμικά, ώστε τα μικρά και τα μεγάλα μεγέθη να έχουν τον ίδιο χώρο.
const logToValue = (x, min, max) => Math.round((1000 * Math.log(x / min)) / Math.log(max / min));
const valueToLog = (v, min, max) => min * Math.exp((v / 1000) * Math.log(max / min));

function viewFromSlider() {
  let w = valueToLog(+worldSlider.value, WORLD_MIN_M, WORLD_MAX_M);
  // Κοντά σε μια στάση, το ρυθμιστικό κουμπώνει πάνω της.
  for (const s of WORLD_STOPS) {
    if (Math.abs(logToValue(s.width, WORLD_MIN_M, WORLD_MAX_M) - +worldSlider.value) < 25) w = s.width;
  }
  return w;
}

function updateScaleLabels() {
  const stop = WORLD_STOPS.find((s) => Math.abs(s.width - state.viewW) < 1e-6);
  const width = `${t('sheetWidth')} ${lengthLabel(state.viewW)}`;
  $('worldSizeOut').textContent = stop ? `${t(stop.key)}, ${width}` : width;
}

function buildTicks() {
  const wt = $('worldTicks');
  wt.innerHTML = '';
  for (const s of WORLD_STOPS) {
    const span = document.createElement('span');
    span.style.left = `${logToValue(s.width, WORLD_MIN_M, WORLD_MAX_M) / 10}%`;
    span.textContent = t(s.key);
    wt.appendChild(span);
  }
}

function updateUi() {
  syncTwinSides();
  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.tool === state.tool));
  });
  document.querySelectorAll('[data-shape]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.shape === state.shape));
  });
  document.querySelectorAll('[data-join]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.join === state.join));
  });
  document.querySelectorAll('.crayon').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.material === currentMaterial()));
  });
  document.querySelectorAll('[data-fixed]').forEach((b) => {
    b.setAttribute('aria-pressed', String((b.dataset.fixed === 'true') === state.fixed));
  });
  document.querySelectorAll('[data-kind]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.kind === state.kind));
  });
  document.querySelector('.fixed-toggle').hidden = state.kind === 'liquid';
  $('wallsBtn').setAttribute('aria-checked', String(!!state.walls));
  $('panSlidersBtn').setAttribute('aria-checked', String(state.panSliders));
  $('stopwatchBtn').setAttribute('aria-checked', String(state.stopwatch));
  $('energyBtn').setAttribute('aria-checked', String(state.energy));
  $('instrumentsHelp').textContent = t(isBig() ? 'instrumentsHelpBig' : 'instrumentsHelp');
  $('undoBtn').disabled = !undoStack.length;
  $('redoBtn').disabled = !redoStack.length;
  $('clearBtn').disabled = !hasWork();
  $('resetBtn').disabled = state.sim === 'edit';
  $('stepBtn').disabled = state.sim === 'running';
  playBtn.classList.toggle('running', state.sim === 'running');
  // Ένα πλαίσιο γύρω από το φύλλο δείχνει την κατάσταση χωρίς να χρειάζεται ανάγνωση:
  // πράσινο όσο ο κόσμος κινείται, κίτρινο διακεκομμένο σε παύση, τίποτα στη σχεδίαση.
  document.body.classList.toggle('sim-running', state.sim === 'running');
  document.body.classList.toggle('sim-paused', state.sim === 'paused');
  const label = state.sim === 'running' ? 'pause' : state.sim === 'paused' ? 'resume' : 'start';
  const pl = $('playLabel');
  pl.dataset.i18n = label;
  pl.textContent = t(label);
  const toasting = performance.now() < state.toastUntil;
  $('hint').classList.toggle('gone', objects.length > 0 && !toasting);
  // Με σώματα στο φύλλο τα μηνύματα πηγαίνουν πάνω, για να μη σκεπάζουν το σχέδιο.
  $('hint').classList.toggle('above', objects.length > 0);
  canvas.classList.toggle('erasing', state.tool === 'eraser');
  canvas.classList.toggle('predicting', state.tool === 'predict');
  $('twinBtn').setAttribute('aria-pressed', String(twinActive()));
  if (!state.predictions.length) hideReflect();
  $('twinBtn').disabled = !objects.length && !twinActive();
  canvas.classList.toggle('hand', state.tool === 'hand');
  canvas.classList.toggle('selecting', state.tool === 'select');
  updateScaleLabels();
}

// Κλείνει τα μενού της στήλης, εκτός από ένα. Ανοιχτό μένει πάντα ένα μόνο μενού.
function closeShapes(except = null) {
  for (const [btn, menu] of [[shapesBtn, shapesMenu], [$('joinBtn'), $('joinMenu')], [$('sceneBtn'), $('sceneMenu')]]) {
    if (menu === except) continue;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }
}

// Παλέτα με κηρομπογιές, για στερεά ή για υγρά.
function buildPalette() {
  const box = $('crayons');
  box.innerHTML = '';
  const list = state.kind === 'liquid' ? [...LIQUIDS, CUSTOM_LIQUID] : [...MATERIALS, CUSTOM];
  for (const m of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `crayon${m.liquid ? ' liquid' : ''}${m.custom ? ' custom only-big' : ''}`;
    b.setAttribute('role', 'radio');
    b.dataset.material = m.id;
    b.innerHTML = `<span class="stick" style="background-color:${m.color};--tip:${m.tip}"></span><span data-i18n="${m.id}">${t(m.id)}</span>`;
    b.addEventListener('click', () => {
      if (state.kind === 'liquid') state.liquid = m.id; else state.material = m.id;
      setMaterialGrid(false);
      if (m.custom) openEditor(); else closeEditor();
      updateUi();
    });
    box.appendChild(b);
  }
}

// Επεξεργαστής του δικού μου υλικού ή υγρού.

const editor = $('matEditor');
const dSlider = $('customDensity'), fSlider = $('customFriction'), bSlider = $('customBounce'), vSlider = $('customViscosity');
const rSlider = $('customRolling');

function editing() {
  return state.kind === 'liquid' ? CUSTOM_LIQUID : CUSTOM;
}

function darker(hex, k = 0.78) {
  const v = parseInt(hex.slice(1), 16);
  const c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => Math.round(x * k));
  return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function nearestName(value, list, key) {
  let best = list[0], bd = Infinity;
  for (const m of list) {
    const d = Math.abs(Math.log(value / m[key]));
    if (d < bd) { bd = d; best = m; }
  }
  return t(best.id);
}

function updateEditorLabels() {
  const m = editing();
  const solidsAndWater = [...MATERIALS, LIQUIDS[0]];
  $('customDensityOut').textContent = `${fmt(m.density, 0)} kg/m³, ${t('closeTo')} ${nearestName(m.density, state.kind === 'liquid' ? LIQUIDS : solidsAndWater, 'density')}`;
  $('customFrictionOut').textContent = fmt(m.friction ?? 0, 2);
  $('customBounceOut').textContent = fmt(m.restitution ?? 0, 2);
  $('customRollingOut').textContent = `${rollingWord(m.rolling ?? 0)}, ${fmt(m.rolling ?? 0, 4)}`;
  $('customViscosityOut').textContent = `${t('closeTo')} ${nearestName(m.viscosity || 0.001, LIQUIDS, 'viscosity')}`;
  $('customSwatches').querySelectorAll('button').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.color === m.color));
  });
}

function openEditor() {
  const m = editing();
  const liquid = state.kind === 'liquid';
  editor.classList.toggle('is-liquid', liquid);
  $('matEditorTitle').textContent = t(liquid ? 'customLiquidTitle' : 'customTitle');
  const help = editor.querySelector('.help');
  help.dataset.i18n = liquid ? 'customLiquidHelp' : 'customHelp';
  help.textContent = t(help.dataset.i18n);
  dSlider.value = logToValue(m.density, DENSITY_MIN, DENSITY_MAX);
  fSlider.value = Math.round(((m.friction ?? 0) / FRICTION_MAX) * 100);
  bSlider.value = Math.round((m.restitution ?? 0) * 100);
  rSlider.value = logToValue(Math.max(m.rolling ?? ROLLING_MIN, ROLLING_MIN), ROLLING_MIN, ROLLING_MAX);
  vSlider.value = logToValue(m.viscosity || 0.001, VISCOSITY_MIN, VISCOSITY_MAX);
  updateEditorLabels();
  editor.hidden = false;
}

// Αν το πλήκτρο πατήθηκε μέσα σε πεδίο όπου γράφουμε ή σε ρυθμιστικό.
function typingIn(el) {
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !['button', 'checkbox', 'radio'].includes(el.type);
}

function closeEditor() {
  editor.hidden = true;
}

function buildEditor() {
  const sw = $('customSwatches');
  for (const c of CUSTOM_COLORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.color = c;
    b.style.background = c;
    b.addEventListener('click', () => {
      const m = editing();
      m.color = c;
      m.tip = darker(c);
      buildPalette();
      updateEditorLabels();
      updateUi();
    });
    sw.appendChild(b);
  }
  dSlider.addEventListener('input', () => {
    editing().density = Math.round(valueToLog(+dSlider.value, DENSITY_MIN, DENSITY_MAX));
    updateEditorLabels();
  });
  fSlider.addEventListener('input', () => { editing().friction = (+fSlider.value / 100) * FRICTION_MAX; updateEditorLabels(); });
  bSlider.addEventListener('input', () => { editing().restitution = +bSlider.value / 100; updateEditorLabels(); });
  rSlider.addEventListener('input', () => { editing().rolling = valueToLog(+rSlider.value, ROLLING_MIN, ROLLING_MAX); updateEditorLabels(); });
  vSlider.addEventListener('input', () => {
    editing().viscosity = valueToLog(+vSlider.value, VISCOSITY_MIN, VISCOSITY_MAX);
    updateEditorLabels();
  });
  $('matEditorClose').addEventListener('click', closeEditor);
}

// Ο πίνακας Σχετικά, με τις άδειες του λογισμικού τρίτων. Στο ενιαίο αρχείο τα κείμενα
// των αδειών είναι ήδη μέσα. Στην ανάπτυξη φορτώνονται από τον φάκελο vendor.
function setAboutOpen(open) {
  if (open) {
    setSettingsOpen(false);
    if (panelObj) closeObjPanel();
    if (jointPanel) closeJointPanel();
    document.querySelectorAll('pre[data-license]').forEach((pre) => {
      if (pre.textContent.trim() || location.protocol === 'file:') return;
      // Η άδεια της ίδιας της εφαρμογής είναι το LICENSE στη ρίζα, οι υπόλοιπες στο vendor.
      const name = pre.dataset.license;
      fetch(name === 'LICENSE' ? 'LICENSE' : `vendor/licenses/${name}`).then((r) => r.text()).then((txt) => { pre.textContent = txt; }).catch(() => {});
    });
  }
  $('aboutPanel').hidden = !open;
  $('aboutBtn').setAttribute('aria-expanded', String(open));
}

// Οι ρυθμίσεις σε τρεις καρτέλες: Γενικά, Κόσμος και Όργανα. Η καρτέλα κρατιέται στη
// συσκευή. Στα νήπια δεν υπάρχουν καρτέλες και φαίνονται πάντα τα Γενικά.
function setSettingsTab(tab) {
  if (!['general', 'world', 'instruments'].includes(tab)) tab = 'general';
  if (isSmall()) tab = 'general';
  $('settings').dataset.tab = tab;
  document.querySelectorAll('[data-settings-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.settingsTab === tab)));
  if (!isSmall()) { try { localStorage.setItem('physketch.settingsTab', tab); } catch (e) { /* δεν πειράζει */ } }
}

function setSettingsOpen(open) {
  if (open) setAboutOpen(false);
  if (open && panelObj) closeObjPanel();
  if (open && jointPanel) closeJointPanel();
  if (open) { updateWorldUi(); updateLogUi(); }
  $('settings').hidden = !open;
  $('settingsBtn').setAttribute('aria-expanded', String(open));
}

function wireUi() {
  document.querySelectorAll('.tools [data-tool]').forEach((b) => {
    if (b === shapesBtn || b.id === 'joinBtn') return;
    b.addEventListener('click', () => {
      state.tool = b.dataset.tool;
      closeShapes();
      updateUi();
      if (state.tool === 'predict') toast('predictHint');
    });
  });
  $('twinBtn').addEventListener('click', () => { closeShapes(); toggleTwin(); });
  shapesBtn.addEventListener('click', () => {
    const open = shapesMenu.hidden;
    closeShapes(shapesMenu);
    if (open) {
      const tools = document.querySelector('.tools').getBoundingClientRect();
      const btn = shapesBtn.getBoundingClientRect();
      shapesMenu.style.left = `${tools.right + 10}px`;
      shapesMenu.style.top = `${Math.max(8, btn.top - 8)}px`;
    }
    shapesMenu.hidden = !open;
    shapesBtn.setAttribute('aria-expanded', String(open));
  });
  // Τα δόντια του γραναζιού αλλάζουν χωρίς να κλείσει το μενού.
  for (const [id, dn] of [['gearLess', -1], ['gearMore', 1]]) {
    $(id).addEventListener('click', (e) => {
      e.stopPropagation();
      setGearTeeth(state.gearTeeth + dn);
      state.shape = 'gear';
      state.tool = 'shape';
      $('shapesIcon').innerHTML = shapesMenu.querySelector('[data-shape="gear"] svg').innerHTML;
      updateUi();
    });
  }
  setGearTeeth(state.gearTeeth);
  shapesMenu.querySelectorAll('[data-shape]').forEach((b) => {
    b.addEventListener('click', () => {
      state.shape = b.dataset.shape;
      state.tool = 'shape';
      $('shapesIcon').innerHTML = b.querySelector('svg').innerHTML;
      closeShapes();
      updateUi();
    });
  });
  // Η ομάδα Σύνδεση, με πινέζα, σχοινί και ελατήριο, ανοίγει όπως τα Σχήματα.
  const joinBtn = $('joinBtn'), joinMenu = $('joinMenu');
  joinBtn.addEventListener('click', () => {
    const open = joinMenu.hidden;
    closeShapes();
    if (open) {
      const tools = document.querySelector('.tools').getBoundingClientRect();
      const btn = joinBtn.getBoundingClientRect();
      joinMenu.style.left = `${tools.right + 10}px`;
      joinMenu.style.top = `${Math.max(8, btn.top - 8)}px`;
    }
    joinMenu.hidden = !open;
    joinBtn.setAttribute('aria-expanded', String(open));
  });
  joinMenu.querySelectorAll('[data-join]').forEach((b) => {
    b.addEventListener('click', () => {
      state.join = b.dataset.join;
      state.tool = 'join';
      $('joinIcon').innerHTML = b.querySelector('svg').innerHTML;
      closeShapes();
      updateUi();
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.tool-group')) closeShapes();
  });
  document.querySelectorAll('[data-fixed]').forEach((b) => {
    b.addEventListener('click', () => { state.fixed = b.dataset.fixed === 'true'; updateUi(); });
  });
  document.querySelectorAll('[data-kind]').forEach((b) => {
    b.addEventListener('click', () => {
      state.kind = b.dataset.kind;
      closeEditor();
      buildPalette();
      updateUi();
    });
  });
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  playBtn.addEventListener('click', togglePlay);
  $('resetBtn').addEventListener('click', resetWorld);
  $('extremeBtn').addEventListener('click', () => setExtremes(!state.extremes));
  // Ένα βήμα του χρόνου, για να δούμε την κίνηση καρέ καρέ. Ξεκινά από την παύση.
  $('stepBtn').addEventListener('click', () => {
    if (!physics || state.sim === 'running') return;
    if (state.sim === 'edit') setSim('paused');
    physics.step(objects);
    afterStep();
  });
  $('settingsBtn').addEventListener('click', () => setSettingsOpen($('settings').hidden));
  document.querySelectorAll('[data-settings-tab]').forEach((b) => b.addEventListener('click', () => setSettingsTab(b.dataset.settingsTab)));
  try { setSettingsTab(localStorage.getItem('physketch.settingsTab') || 'general'); } catch (e) { setSettingsTab('general'); }
  $('settingsClose').addEventListener('click', () => setSettingsOpen(false));

  worldSlider.value = logToValue(state.viewW, WORLD_MIN_M, WORLD_MAX_M);
  worldSlider.addEventListener('input', () => { setViewWidth(viewFromSlider()); updateScaleLabels(); });
  worldSlider.addEventListener('change', () => {
    worldSlider.value = logToValue(state.viewW, WORLD_MIN_M, WORLD_MAX_M);
    rebuildSprites();
  });

  $('wallsBtn').addEventListener('click', () => {
    if (state.twin && !state.walls) { toast('twinWalls'); return; }
    setWalls(!state.walls);
    commitWorld();
  });
  $('lossesBtn').addEventListener('click', () => {
    state.losses = !state.losses;
    applyWorldSettings();
    updateWorldUi();
    commitWorld();
  });
  document.querySelectorAll('[data-world-edit]').forEach((b) => b.addEventListener('click', () => editWorld(b.dataset.worldEdit)));
  $('panSlidersBtn').addEventListener('click', () => setPanSliders(!state.panSliders));
  $('stopwatchBtn').addEventListener('click', () => setInstrument('stopwatch', !state.stopwatch));
  $('energyBtn').addEventListener('click', () => setInstrument('energy', !state.energy));
  $('swToggle').addEventListener('click', () => { watchState.on = !watchState.on; updateInstruments(); });
  $('swZero').addEventListener('click', () => { watchState.t = 0; updateInstruments(); });
  makeDraggable($('stopwatch'));
  makeDraggable($('energyCard'));
  $('appVersion').textContent = APP_VERSION;
  for (const lang of ['el', 'en']) $(lang === 'el' ? 'citeEl' : 'citeEn').innerHTML = citation(lang).html;
  document.querySelectorAll('.cite-copy').forEach((b) => b.addEventListener('click', () => copyCitation(b.dataset.cite)));
  window.addEventListener('resize', keepWindowsOnScreen);
  try { setPanSliders(localStorage.getItem('physketch.panSliders') === '1'); } catch (e) { setPanSliders(false); }

  // Τα ρυθμιστικά μετακίνησης. Οι άκρες τους είναι τα όρια της κάμερας εκείνη τη στιγμή.
  $('panX').addEventListener('input', () => {
    const r = cameraRange();
    state.camX = r.minX + (+$('panX').value / 1000) * (r.maxX - r.minX);
    clampCamera();
  });
  $('panY').addEventListener('input', () => {
    const r = cameraRange();
    state.viewY = r.minUp + (+$('panY').value / 1000) * (r.maxUp - r.minUp);
    clampCamera();
  });

  // Η ροδέλα του ποντικιού, ή το τσίμπημα στην επιφάνεια αφής, αλλάζει την κλίμακα.
  // Το σημείο κάτω από τον δείκτη μένει στη θέση του, όπως όταν η κάμερα πλησιάζει
  // ή απομακρύνεται από εκεί που κοιτάμε.
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // Όταν το Χέρι κρατά ένα σώμα, η ροδέλα το γυρίζει κατά 15 μοίρες ανά βήμα.
    const d = state.drag;
    if (d && (d.kind === 'move' || d.kind === 'rotate') && !isLiquid(d.obj)) {
      const step = Math.PI / 12;
      d.a = Math.round((d.a + Math.sign(e.deltaY) * step) / step) * step;
      const pos = d.obj.body.translation();
      physics.placeAt(d.obj.body, { x: pos.x, y: pos.y, a: d.a });
      return;
    }
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? state.H : 1;
    const factor = Math.exp(e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015));
    zoomAt(e.clientX, e.clientY, state.viewW * factor);
  }, { passive: false });

  document.querySelectorAll('[data-obj-tab]').forEach((b) => b.addEventListener('click', () => setObjTab(b.dataset.objTab)));
  $('matGridBtn').addEventListener('click', () => setMaterialGrid(!document.querySelector('.palette').classList.contains('grid-open')));
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.palette')) setMaterialGrid(false); });
  $('reflectYes').addEventListener('click', () => answerReflect(true));
  $('reflectNo').addEventListener('click', () => answerReflect(false));
  $('logCopy').addEventListener('click', copyLog);
  $('logClear').addEventListener('click', () => askConfirm('logClearQuestion', 'logClearConfirm', () => {
    try { localStorage.removeItem(LOG_KEY); } catch (e) { /* δεν πειράζει */ }
    updateLogUi();
  }));
  $('confirmCancel').addEventListener('click', () => { confirmYes = null; $('confirmModal').hidden = true; });
  $('confirmOk').addEventListener('click', () => {
    $('confirmModal').hidden = true;
    const f = confirmYes;
    confirmYes = null;
    if (f) f();
  });
  $('aboutBtn').addEventListener('click', () => setAboutOpen($('aboutPanel').hidden));
  $('aboutClose').addEventListener('click', () => setAboutOpen(false));
  document.querySelectorAll('[data-lang]').forEach((b) => {
    b.addEventListener('click', () => {
      setLang(b.dataset.lang);
      buildTicks();
      if (!editor.hidden) openEditor();
      updateGroundUi();
      buildTimeTicks();
      updateWorldUi();
      setLevel(state.level);
      if (panelObj) { buildObjMaterials(); renderObjPanel(); }
      renderJointPanel();
      updateUi();
    });
  });
  window.addEventListener('keydown', (e) => {
    // Όσο είναι ανοιχτό ένα παράθυρο, τα πλήκτρα ανήκουν σε αυτό. Το κενό και το Enter
    // πατούν το κουμπί που έχει την εστίαση και το Esc κλείνει το παράθυρο.
    const modal = [...document.querySelectorAll('.modal')].find((m) => !m.hidden);
    if (modal) {
      if (e.key === 'Escape') {
        if (modal.id === 'confirmModal') confirmYes = null;
        modal.hidden = true;
      }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !typingIn(e.target) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && !typingIn(e.target) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    // Το κενό ξεκινά και σταματά τον χρόνο παντού, εκτός από τα πεδία κειμένου και τα
    // ρυθμιστικά, όπου έχει τη δική του δουλειά. Έτσι δεν πατά κατά λάθος το κουμπί
    // που πατήθηκε τελευταίο.
    else if (e.key === ' ' && !typingIn(e.target)) { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Escape') {
      closeShapes(); setSettingsOpen(false); closeEditor(); setAboutOpen(false); setMaterialGrid(false);
      if (panelObj) closeObjPanel();
      if (jointPanel) closeJointPanel();
      if (!$('examplesModal').hidden) $('examplesModal').hidden = true;
    } else if (!mod && !e.altKey && !typingIn(e.target) && (e.key === 'r' || e.key === 'R' || e.key === 'ρ' || e.key === 'Ρ')) {
      if (state.sim !== 'edit') resetWorld();
    }
  });
  window.addEventListener('resize', resize);
  // Αν αλλάξει το ύψος της παλέτας, το έδαφος μετακινείται ώστε να μένει πάντα ορατό.
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => { if (measureFloor() !== state.floorPx) resize(); });
    ro.observe(document.querySelector('.palette'));
    ro.observe(document.querySelector('.tools'));
  }
}

// Έτοιμα πειράματα
//
// Ένα ράφι με οκτώ έτοιμες σκηνές, για να μη χρειάζεται να ξεκινά κανείς από άδειο φύλλο.
// Ανοίγει από τη Σκηνή. Ένα πείραμα ανοίγει στην τάξη που έχει διαλέξει ο χρήστης, η
// κάμερα το χωρά στην οθόνη, και η Αναίρεση φέρνει πίσω ό,τι υπήρχε πριν.

function openExamples() {
  const grid = $('examplesGrid');
  grid.innerHTML = '';
  for (const ex of EXAMPLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${ex.icon}</svg>`;
    const title = document.createElement('b');
    title.textContent = t(`ex_${ex.id}`);
    const desc = document.createElement('span');
    desc.textContent = t(`ex_${ex.id}_desc`);
    b.append(title, desc);
    b.addEventListener('click', () => {
      $('examplesModal').hidden = true;
      if (hasWork()) askConfirm('exampleQuestion', 'loadConfirm', () => loadExample(ex));
      else loadExample(ex);
    });
    grid.append(b);
  }
  $('examplesModal').hidden = false;
  grid.querySelector('button').focus();
}

function loadExample(ex) {
  $('examplesModal').hidden = true;
  const data = JSON.parse(JSON.stringify(ex.scene));
  data.level = state.level;
  if (!sceneSwap(data)) return;
  fitViewToContent();
}

// Η κάμερα χωρά όλα τα σώματα, με λίγο περιθώριο, και κοιτά από το δάπεδο και πάνω.
function fitViewToContent() {
  let x0 = Infinity, x1 = -Infinity, top = 0;
  for (const o of objects) {
    // Τα υγρά μετρούν από τη λεκάνη τους, όχι από το σχήμα από όπου χύθηκαν.
    if (isLiquid(o)) continue;
    const p = o.body.translation(), r = o.spec.radius;
    x0 = Math.min(x0, p.x - r);
    x1 = Math.max(x1, p.x + r);
    top = Math.min(top, p.y - r);
  }
  if (!Number.isFinite(x0)) return;
  const needW = (x1 - x0) * 1.2;
  const usable = Math.max(state.floorPx - (state.W <= 760 ? 150 : 90), 100);
  const needH = (-top + 0.6) * (state.W / usable);
  setViewWidth(Math.min(Math.max(needW, needH, WORLD_MIN_M), WORLD_MAX_M));
  state.camX = (x0 + x1) / 2;
  state.viewY = 0;
  clampCamera();
  scaleChanged();
}

// Αποθήκευση σκηνών
//
// Μια σκηνή είναι ό,τι υπάρχει στο φύλλο όπως ήταν πριν από την Έναρξη: τα σώματα στη
// θέση τους, οι συνδέσεις, οι ρυθμίσεις του κόσμου και η κάμερα. Τα υγρά κρατούν και
// το πού έχουν κατακαθίσει, ώστε να ανοίγουν ακριβώς όπως ήταν. Η σκηνή αποθηκεύεται
// σε τρεις μορφές. Σε αρχείο .physk, που ανοίγει ξανά από το Άνοιγμα. Σε σύνδεσμο, με
// όλη τη σκηνή συμπιεσμένη μέσα στη διεύθυνση, για να τη μοιραστεί ο/η εκπαιδευτικός
// με την τάξη. Και μόνη της, σε κάθε αλλαγή, στον φυλλομετρητή της συσκευής, ώστε μια
// ανανέωση της σελίδας να μη σβήνει τη δουλειά ενός παιδιού. Το αρχείο είναι JSON.

const SCENE_FORMAT = 1;
const SCENE_KEY = 'physketch.scene';
const LINK_MAX = 30000;
const sceneNumber = (key, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e6) / 1e6 : v);

const pourHereOf = (l) => {
  const pos = l.body.translation();
  return `${pos.x.toFixed(4)},${pos.y.toFixed(4)},${l.spec.points.length}`;
};

function sceneData() {
  // Τα υγρά πρέπει να έχουν χυθεί για τη σκηνή όπως είναι τώρα.
  if (physics) syncLiquids();
  const index = new Map(objects.map((o, i) => [o, i]));
  const a = recA(), tw = state.twin;
  return {
    app: 'Physketch',
    format: SCENE_FORMAT,
    level: state.level,
    world: {
      gravityId: a.gravityId, gravityCustom: { ...a.gravityCustom },
      airId: a.airId, wind: a.wind, timeScale: state.timeScale, losses: a.losses === false ? false : undefined,
      groundId: a.groundId, groundCustom: { ...a.groundCustom },
      walls: state.walls, viewW: state.viewW, camX: state.camX, viewY: state.viewY,
      stopwatch: state.stopwatch, energy: state.energy,
      predictions: state.predictions.length ? state.predictions.map((s) => ({ pts: s.pts, dot: s.dot || undefined })) : undefined,
      twin: tw ? { x: tw.x, dx: tw.dx, viewW0: tw.viewW0, camX0: tw.camX0, viewY0: tw.viewY0, world: recB(), base: tw.base || undefined } : undefined,
    },
    objects: objects.map((o) => {
      const item = { spec: o.restShape ? { ...o.spec, ...o.restShape } : o.spec, home: o.home };
      const src = isLiquid(o) && o.pourSources ? o.pourSources.get(pourSig) : null;
      if (src && src.settled) item.pour = { polys: src.polys, area: src.area, lost: src.lost };
      return item;
    }),
    joints: joints.map((j) => ({
      kind: j.kind, a: index.get(j.a), b: j.b ? index.get(j.b) : null, la: j.la, lb: j.lb,
      length: j.length, k: j.k, zeta: j.zeta, damping: j.damping, motor: j.motor, meter: j.meter || undefined, axle: j.axle,
      via: j.via ? j.via.map((o) => index.get(o)) : undefined, sides: j.sides, showEnergy: j.showEnergy || undefined,
    })),
  };
}

const sceneText = () => JSON.stringify(sceneData(), sceneNumber);

// Έλεγχοι, γιατί ένα αρχείο ή ένας σύνδεσμος μπορεί να έρχεται από οπουδήποτε.
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPoint = (p) => Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]);
const isPoly = (a) => Array.isArray(a) && a.length >= 1 && a.length < 100000 && a.every(isPoint);

function checkSpec(s) {
  if (!s || typeof s !== 'object') return false;
  if (!['poly', 'circle', 'line', 'liquid'].includes(s.kind)) return false;
  if (!isNum(s.thickness) || s.thickness <= 0) return false;
  if (s.kind === 'circle' ? !(isNum(s.r) && s.r > 0) : !isPoly(s.points)) return false;
  if ((s.kind === 'poly' || s.kind === 'liquid') && !(Array.isArray(s.parts) && s.parts.every(isPoly))) return false;
  if (s.kind === 'line' && !(isNum(s.lineR) && s.lineR > 0)) return false;
  if (!s.mat || typeof s.mat !== 'object' || !isNum(s.mat.density)) {
    const known = (s.kind === 'liquid' ? LIQUIDS : MATERIALS).find((m) => m.id === s.material);
    if (!known) return false;
    s.mat = snapshotMaterial(known.id);
  }
  if (typeof s.mat.color !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(s.mat.color)) s.mat.color = '#8e5bc4';
  if (!isNum(s.seed)) s.seed = Math.floor(Math.random() * 1e9);
  s.radius = boundRadius(s);
  // Το πλάτος που βλέπει ο αέρας. Χωρίς αυτό η αντίσταση του αέρα βγαίνει NaN και τα
  // σώματα χάνονται με το πρώτο βήμα.
  if (!(isNum(s.charWidth) && s.charWidth > 0)) s.charWidth = Math.max(s.radius * 2, 0.002);
  return true;
}

function checkScene(data) {
  if (!data || data.app !== 'Physketch' || !Array.isArray(data.objects)) return 'sceneBad';
  if (!(data.format <= SCENE_FORMAT)) return 'sceneNewer';
  for (const it of data.objects) {
    if (!it || !checkSpec(it.spec)) return 'sceneBad';
    const h = it.home;
    if (!h || !isNum(h.x) || !isNum(h.y) || !isNum(h.a || 0)) return 'sceneBad';
  }
  return null;
}

// Τα ρυθμιστικά των ρυθμίσεων ακολουθούν τις τιμές μιας σκηνής που άνοιξε.
function syncWorldSliders() {
  const g = GRAVITIES.find((x) => x.custom), gr = GROUNDS.find((x) => x.custom);
  $('gravityStrength').value = Math.round(g.g * 100);
  $('gravityAngle').value = g.angle || 0;
  $('windSpeed').value = Math.round(state.wind * 10);
  $('timeSpeed').value = logToValue(state.timeScale, TIME_MIN, TIME_MAX);
  $('groundFriction').value = Math.round(gr.friction * 100);
  $('groundRolling').value = logToValue(gr.rolling, ROLLING_MIN, ROLLING_MAX);
}

// Ο κόσμος μιας σκηνής: βαρύτητα, αέρας, δάπεδο, τοίχοι, προβλέψεις, Δίδυμος κόσμος,
// όργανα και κάμερα.
function applyWorldData(w) {
  state.worldEdit = 'A';
  state.twin = null;
  const g = GRAVITIES.find((x) => x.custom), gr = GROUNDS.find((x) => x.custom);
  if (w.gravityCustom && isNum(w.gravityCustom.g)) {
    g.g = Math.min(Math.max(w.gravityCustom.g, 0), GRAVITY_MAX);
    g.angle = isNum(w.gravityCustom.angle) ? w.gravityCustom.angle : 0;
  }
  if (w.groundCustom && isNum(w.groundCustom.friction) && isNum(w.groundCustom.rolling)) {
    gr.friction = Math.min(Math.max(w.groundCustom.friction, 0), FRICTION_MAX);
    gr.rolling = Math.min(Math.max(w.groundCustom.rolling, ROLLING_MIN), ROLLING_MAX);
  }
  state.gravityId = GRAVITIES.some((x) => x.id === w.gravityId) ? w.gravityId : 'gEarth';
  state.airId = AIRS.some((x) => x.id === w.airId) ? w.airId : 'airNormal';
  state.wind = isNum(w.wind) ? Math.min(Math.max(w.wind, -WIND_MAX), WIND_MAX) : 0;
  state.losses = w.losses !== false;
  state.timeScale = isNum(w.timeScale) ? Math.min(Math.max(w.timeScale, TIME_MIN), TIME_MAX) : 1;
  state.groundId = GROUNDS.some((x) => x.id === w.groundId) ? w.groundId : 'groundWood';
  state.walls = w.walls && isNum(w.walls.x0) && isNum(w.walls.x1) && w.walls.x1 > w.walls.x0 ? { x0: w.walls.x0, x1: w.walls.x1 } : null;
  state.predictions = Array.isArray(w.predictions)
    ? w.predictions.filter((s) => s && isPoly(s.pts)).slice(0, 200).map((s) => ({ pts: s.pts, dot: s.dot === true || s.pts.length === 1 }))
    : [];
  const tw = w.twin;
  const opt = (v) => (isNum(v) ? v : undefined);
  state.twin = tw && isNum(tw.x) && isNum(tw.dx)
    ? {
      x: tw.x, dx: tw.dx, viewW0: opt(tw.viewW0), camX0: opt(tw.camX0), viewY0: opt(tw.viewY0),
      world: checkRec(tw.world) || checkRec(worldRec()), base: checkBase(tw.base),
    }
    : null;
  // Με Δίδυμο κόσμο δεν υπάρχουν τοίχοι, γιατί δεν χωρούν δύο κόσμοι ανάμεσά τους.
  if (state.twin) state.walls = null;
  state.twinVarCount = null;
  physics.setBounds(state.walls);
  setInstrument('stopwatch', w.stopwatch === true);
  setInstrument('energy', w.energy === true);
  applyWorldSettings();
  updateWorldUi();
  updateGroundUi();
  syncWorldSliders();
  if (isNum(w.viewW)) setViewWidth(Math.min(Math.max(w.viewW, WORLD_MIN_M), WORLD_MAX_M));
  if (isNum(w.camX)) state.camX = w.camX;
  if (isNum(w.viewY)) state.viewY = w.viewY;
  clampCamera();
  scaleChanged();
  worldMark = worldSnap();
}

// Με keep = true η αναίρεση μένει, γιατί η αλλαγή της σκηνής καταγράφεται κι αυτή.
function loadScene(data, keep = false) {
  const bad = checkScene(data);
  if (bad) { toast(bad); return false; }
  setSim('edit');
  if (LEVELS.includes(data.level)) setLevel(data.level);
  if (panelObj) closeObjPanel();
  if (jointPanel) closeJointPanel();
  physics.grab = null;
  state.selected = null;
  for (const j of [...joints]) detachJoint(j);
  for (const o of [...objects]) detachObject(o);
  if (!keep) {
    undoStack.length = 0;
    redoStack.length = 0;
  }
  applyWorldData(data.world || {});

  // Τα σώματα, με τα αναγνωριστικά τους, και οι συνδέσεις τους.
  let maxId = 0;
  const made = data.objects.map((it) => {
    const spec = it.spec;
    if (!isNum(spec.id)) spec.id = ++maxId + 1e6;
    maxId = Math.max(maxId, spec.id);
    const obj = addObject(spec, { x: it.home.x, y: it.home.y, a: it.home.a || 0 });
    if (obj && isLiquid(obj) && it.pour && Array.isArray(it.pour.polys) && it.pour.polys.every(isPoly) && isNum(it.pour.area)) {
      obj.loadedPour = { polys: it.pour.polys, area: it.pour.area, lost: isNum(it.pour.lost) ? it.pour.lost : 0, settled: true };
    }
    return obj;
  });
  nextId = maxId + 1;
  for (const jd of Array.isArray(data.joints) ? data.joints : []) {
    if (!jd || !['pin', 'rope', 'spring'].includes(jd.kind)) continue;
    const a = made[jd.a], b = jd.b === null || jd.b === undefined ? null : made[jd.b];
    if (!a || (jd.b !== null && jd.b !== undefined && !b) || !isPoint(jd.la) || !isPoint(jd.lb)) continue;
    const j = { id: nextJointId++, kind: jd.kind, a, b, la: jd.la, lb: jd.lb };
    if (jd.kind === 'spring' && jd.meter === true) j.meter = true;
    if (jd.kind === 'spring' && jd.showEnergy === true) j.showEnergy = true;
    if (jd.kind === 'rope' && Array.isArray(jd.via) && jd.via.length) {
      const via = jd.via.map((i) => made[i]);
      if (via.some((o) => !o || !o.spec.pulley)) continue;
      j.via = via;
      j.sides = via.map((_, i) => (Array.isArray(jd.sides) && jd.sides[i] === -1 ? -1 : 1));
    }
    if (jd.kind === 'pin' && ['none', 'little', 'much'].includes(jd.axle)) j.axle = jd.axle;
    for (const key of ['length', 'k', 'zeta', 'damping', 'motor']) if (isNum(jd[key])) j[key] = jd[key];
    if (j.kind !== 'pin' && !isNum(j.length)) continue;
    if (j.kind === 'spring' && !(isNum(j.k) && isNum(j.damping))) continue;
    attachJoint(j);
  }

  // Μια σκηνή με Δίδυμο κόσμο χωρίς εικόνα της αρχής παίρνει για αρχή τον Α όπως είναι.
  syncTwinSides();
  if (state.twin && !state.twin.base) state.twin.base = liveBase();

  // Τα υγρά ξαναβρίσκουν το πού είχαν κατακαθίσει.
  pourSig = liquidSig();
  for (const o of made) {
    if (!o || !o.loadedPour) continue;
    o.pourHere = pourHereOf(o);
    o.pourSources = new Map([[pourSig, o.loadedPour]]);
    delete o.loadedPour;
  }
  pourLiquids();
  physics.clearForces();
  physics.pocketState = new WeakMap();
  physics.gearLinks.clear();
  physics.gearAngle = new WeakMap();
  updateUi();
  updateWorldUi();
  return true;
}

// Σε αρχείο. Το όνομα έχει την ημερομηνία και την ώρα.
async function saveSceneFile() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const name = `physketch-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.physk`;
  // Μέσα στο πρόγραμμα το αρχείο το γράφει το ίδιο το πρόγραμμα.
  if (inApp()) {
    try {
      if (await saveText(name, sceneText())) toast('sceneSaved');
    } catch (err) {
      console.error(err);
      toast('sceneSaveFailed');
    }
    return;
  }
  const blob = new Blob([sceneText()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('sceneSaved');
}

// Πλέγμα υλικών στο κινητό. Η παλέτα δείχνει μόνο την κηρομπογιά που διαλέχτηκε, και
// ένα κουμπί ανοίγει όλες σε πλέγμα. Μια επιλογή ή ένα πάτημα έξω το κλείνει.
function setMaterialGrid(open) {
  document.querySelector('.palette').classList.toggle('grid-open', open);
  $('matGridBtn').setAttribute('aria-expanded', String(open));
}

// Το βρήκα ή Έγινε αλλιώς. Μετά από μια δοκιμή με πρόβλεψη το παιδί λέει αν έγινε ό,τι
// περίμενε. Η απάντηση γράφεται σε ένα ημερολόγιο στη συσκευή, για τον εκπαιδευτικό,
// με την ημερομηνία, την τάξη και, με Δίδυμο κόσμο, τη μεταβλητή που διάλεξε το παιδί.
const reflect = { armed: false };
const LOG_KEY = 'physketch.log';

function showReflect() {
  reflect.armed = false;
  if (!state.predictions.length) return;
  $('reflectBar').hidden = false;
}

function hideReflect() {
  $('reflectBar').hidden = true;
}

function readLog() {
  try {
    const v = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}

function answerReflect(found) {
  hideReflect();
  const log = readLog();
  log.push({ t: new Date().toISOString(), level: state.level, found, twin: !!state.twin });
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-500))); } catch (e) { /* χωρίς χώρο δεν γράφεται */ }
  toast(found ? 'reflectFoundToast' : 'reflectOtherToast');
  updateLogUi();
}

function updateLogUi() {
  const log = readLog();
  const yes = log.filter((e) => e.found).length;
  $('logSummary').textContent = !log.length ? t('logEmpty')
    : t(log.length === 1 ? (yes ? 'logSummaryOneYes' : 'logSummaryOneNo') : 'logSummary', { n: log.length, y: yes, no: log.length - yes });
  $('logCopy').disabled = !log.length;
  $('logClear').disabled = !log.length;
}

// Ο πίνακας του ημερολογίου, με στήλες χωρισμένες με tab, για επικόλληση σε υπολογιστικό φύλλο.
async function copyLog() {
  const names = { small: 'levelSmall', middle: 'levelMiddle', big: 'levelBig' };
  const locale = lang() === 'el' ? 'el-GR' : 'en-GB';
  const rows = [t('logHead')];
  for (const e of readLog()) {
    const d = new Date(e.t);
    rows.push([
      d.toLocaleDateString(locale), d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
      t(names[e.level] || 'levelBig'), t(e.found ? 'reflectYes' : 'reflectNo'),
      t(e.twin ? 'yes' : 'no'),
    ].join('\t'));
  }
  const txt = rows.join('\n');
  try {
    await navigator.clipboard.writeText(txt);
    toast('logCopied');
  } catch (err) {
    window.prompt(t('logCopy'), txt);
  }
}

// Πίνακας μετρήσεων, για την Ε΄ και ΣΤ΄. Κάθε μισό δευτερόλεπτο του κόσμου γράφεται μια
// γραμμή, σε δύο καρτέλες. Η Κίνηση έχει τον χρόνο, την απόσταση από το σημείο όπου ήταν
// το σώμα στην Έναρξη, το ύψος από το δάπεδο και την ταχύτητα, με ένα γραμμικό διάγραμμα
// για μία από τις τρεις, όπως τα διαγράμματα των μαθηματικών της τάξης. Η Ενέργεια έχει
// τη δυναμική ενέργεια από το δάπεδο, την κινητική και τις απώλειες του σώματος, δηλαδή
// τη θερμότητα και την παραμόρφωση, με τις τρεις γραμμές στο ίδιο διάγραμμα, στα χρώματα
// των ράβδων ενέργειας, ώστε να φαίνεται πώς η μία μορφή γίνεται άλλη. Οι τιμές είναι οι
// ίδιες με του παραθύρου ενέργειας του σώματος. Ο πίνακας της καρτέλας αντιγράφεται για
// ένα υπολογιστικό φύλλο.
const MEASURE_DT = 0.5;
const MEASURE_ROWS = 40;
const MEASURE_TABLES = {
  motion: { cols: ['t', 'd', 'h', 'v'], chart: ['d', 'h', 'v'] },
  energy: { cols: ['t', 'U', 'K', 'L'], chart: null },
};
// Η μηχανική ενέργεια, δυναμική και κινητική μαζί, είναι μια διακεκομμένη σκούρα γραμμή.
// Μένει ίσια όσο δεν υπάρχουν απώλειες, οπότε η διατήρηση της ενέργειας φαίνεται με μια
// ματιά, ακόμη κι όταν η δυναμική είναι πολύ μεγαλύτερη από την κινητική.
const MEASURE_COLORS = { U: '#2f63b0', K: '#e0703a', L: '#c0392b', M: '#3a3227' };
const MEASURE_ENERGY = ['U', 'K', 'L', 'M'];
const measureUnit = (k) => ({ t: 's', d: 'm', h: 'm', v: 'm/s' }[k] || 'J');
const measureLabel = (k) => t({ U: 'energyU', K: 'energyK', L: 'energyLosses', M: 'energyMech' }[k] || `measure_${k}`);
let measures = new WeakMap();
const measureCards = new Map();

function recordMeasures() {
  if (!isBig()) return;
  for (const o of objects) {
    if (!o.spec.showMeasure || o.spec.fixed || isLiquid(o) || !o.body) continue;
    let m = measures.get(o);
    const c = o.body.worldCom();
    const e = bodyEnergyNow(o);
    if (!m) { m = { x0: c.x, y0: c.y, rows: [], next: 0, M0: e.U + e.K }; measures.set(o, m); }
    if (m.rows.length >= MEASURE_ROWS || simTime + 1e-9 < m.next) continue;
    const v = o.body.linvel();
    // Οι απώλειες είναι όση μηχανική ενέργεια έχασε το σώμα από την Έναρξη. Πριν μετρούσαν
    // μόνο τη θερμότητα της τριβής και την παραμόρφωση, και ένα ξύλο που έπεφτε και
    // σταματούσε στο δάπεδο έχανε 1.400 J ενώ οι απώλειες έμεναν 0, γιατί η ενέργεια του
    // χτυπήματος πηγαίνει στο δάπεδο, σε ήχο και σε θερμότητα που δεν μετριέται χωριστά.
    // Όπως στις ράβδους, μια δυναμική ή κινητική σχεδόν μηδέν γράφεται 0.
    const lim = snapLimits([o]);
    const U = e.U < lim.u ? 0 : e.U, K = e.K < lim.k ? 0 : e.K;
    m.rows.push({
      t: m.next, d: Math.hypot(c.x - m.x0, c.y - m.y0), h: Math.max(0, liftOf(o)), v: Math.hypot(v.x, v.y),
      U, K, L: Math.max(0, m.M0 - U - K, e.D + e.Q), M: U + K,
    });
    m.next += MEASURE_DT;
  }
}

const numText = (x, d) => x.toLocaleString(lang() === 'el' ? 'el-GR' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });

// Πόσα δεκαδικά: ο χρόνος και η ταχύτητα ένα, οι αποστάσεις δύο, οι ενέργειες όσα
// χρειάζονται για τη μεγαλύτερη τιμή του πίνακα, ώστε να μη γράφονται άσκοπα ψηφία.
function measureDecimals(k, rows) {
  if (k === 't' || k === 'v') return 1;
  if (k === 'd' || k === 'h') return 2;
  const max = Math.max(0, ...rows.map((r) => Math.max(Math.abs(r.U), r.K, r.L)));
  return max >= 100 ? 0 : max >= 10 ? 1 : 2;
}

function makeMeasureCard(o) {
  const el = document.createElement('section');
  el.className = 'instrument measure';
  el.innerHTML = `<div class="instrument-head"><span class="instrument-title"></span><span class="energy-dot"></span><span class="energy-who"></span><button type="button" class="win-close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="measure-tabs" role="tablist"></div>
    <div class="measure-chips"></div>
    <svg class="measure-chart" viewBox="0 0 270 144" role="img"></svg>
    <div class="measure-table-wrap"><table class="measure-table"><thead><tr></tr></thead><tbody></tbody></table></div>
    <div class="measure-foot"><button type="button" class="help-toggle measure-help" aria-expanded="false">?</button><button type="button" class="measure-copy"></button></div>
    <p class="help measure-empty"></p>`;
  el.dataset.win = `measure${o.spec.id}`;
  el.dataset.table = 'motion';
  el.dataset.show = 'd';
  el.querySelector('.win-close').addEventListener('click', () => {
    o.spec.showMeasure = false;
    if (panelObj === o) renderObjPanel();
  });
  el.querySelector('.measure-copy').addEventListener('click', () => copyMeasures(o, el.dataset.table));
  // Η εξήγηση της ενέργειας ανοίγει με το ?, όπως στις ρυθμίσεις, ώστε το παράθυρο να μένει μικρό.
  el.querySelector('.measure-help').addEventListener('click', () => {
    el.dataset.help = el.dataset.help === '1' ? '' : '1';
    el.dataset.key = '';
    renderMeasureCard(el, o);
  });
  $('instruments').appendChild(el);
  makeDraggable(el);
  requestAnimationFrame(() => {
    if (!el.isConnected || el.classList.contains('floating')) return;
    const spot = freeSpot(el);
    placeWindow(el, spot.x, spot.y);
  });
  return el;
}

function layoutMeasureCards() {
  const want = isBig() ? objects.filter((o) => o.spec.showMeasure && !o.spec.fixed && !isLiquid(o)) : [];
  for (const [o, el] of measureCards) {
    if (want.includes(o)) continue;
    el.remove();
    measureCards.delete(o);
  }
  for (const o of want) {
    let el = measureCards.get(o);
    if (!el) { el = makeMeasureCard(o); measureCards.set(o, el); }
    renderMeasureCard(el, o);
  }
}

function renderMeasureCard(el, o) {
  const m = measures.get(o);
  const rows = m ? m.rows : [];
  const table = el.dataset.table;
  const key = `${rows.length}|${table}|${el.dataset.show}|${lang()}|${o.spec.mat.color}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.querySelector('.instrument-title').textContent = t('measureTitle');
  el.querySelector('.energy-dot').style.background = o.spec.mat.color;
  el.querySelector('.energy-who').textContent = energyName(o);
  el.querySelector('.win-close').setAttribute('aria-label', t('close'));
  el.querySelector('.measure-copy').textContent = t('measureCopy');
  el.querySelector('.measure-copy').disabled = !rows.length;
  // Οι δύο καρτέλες, Κίνηση και Ενέργεια.
  const tabs = el.querySelector('.measure-tabs');
  tabs.innerHTML = '';
  for (const tb of Object.keys(MEASURE_TABLES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(tb === table));
    b.textContent = t(tb === 'motion' ? 'measureTabMotion' : 'measureTabEnergy');
    b.addEventListener('click', () => { el.dataset.table = tb; renderMeasureCard(el, o); });
    tabs.append(b);
  }
  // Στην Κίνηση, ποια ποσότητα δείχνει το διάγραμμα. Στην Ενέργεια, το υπόμνημα των χρωμάτων.
  const chips = el.querySelector('.measure-chips');
  chips.innerHTML = '';
  const def = MEASURE_TABLES[table];
  if (def.chart) {
    chips.setAttribute('role', 'radiogroup');
    for (const k of def.chart) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(el.dataset.show === k));
      b.textContent = measureLabel(k);
      b.addEventListener('click', () => { el.dataset.show = k; renderMeasureCard(el, o); });
      chips.append(b);
    }
  } else {
    chips.removeAttribute('role');
    for (const k of MEASURE_ENERGY) {
      const sp = document.createElement('span');
      sp.className = 'measure-key';
      const dot = document.createElement('i');
      if (k === 'M') { dot.className = 'dash'; dot.style.borderColor = MEASURE_COLORS[k]; } else dot.style.background = MEASURE_COLORS[k];
      sp.append(dot, measureLabel(k));
      chips.append(sp);
    }
  }
  // Ο πίνακας, με τις μονάδες κάτω από τον τίτλο κάθε στήλης.
  const head = el.querySelector('thead tr');
  head.innerHTML = '';
  for (const k of def.cols) {
    const th = document.createElement('th');
    th.append(measureLabel(k));
    const sm = document.createElement('small');
    sm.textContent = measureUnit(k);
    th.append(sm);
    head.append(th);
  }
  const dec = Object.fromEntries(def.cols.map((k) => [k, measureDecimals(k, rows)]));
  const body = el.querySelector('tbody');
  body.innerHTML = '';
  for (const r of rows) {
    const tr = document.createElement('tr');
    for (const k of def.cols) {
      const td = document.createElement('td');
      td.textContent = numText(r[k], dec[k]);
      tr.append(td);
    }
    body.append(tr);
  }
  const wrap = el.querySelector('.measure-table-wrap');
  wrap.scrollTop = wrap.scrollHeight;
  const note = el.querySelector('.measure-empty');
  const helpOpen = el.dataset.help === '1' && table === 'energy';
  const hb = el.querySelector('.measure-help');
  hb.hidden = table !== 'energy';
  hb.setAttribute('aria-expanded', String(helpOpen));
  hb.setAttribute('aria-label', t('helpShow'));
  hb.title = t('helpShow');
  hb.classList.toggle('on', helpOpen);
  note.textContent = [!rows.length ? t('measureEmpty') : rows.length >= MEASURE_ROWS ? t('measureFull') : '', helpOpen ? t('measureEnergyHelp') : ''].filter(Boolean).join(' ');
  note.hidden = !note.textContent;
  const series = def.chart ? [{ k: el.dataset.show, color: '#d2602a' }] : MEASURE_ENERGY.map((k) => ({ k, color: MEASURE_COLORS[k], dash: k === 'M' }));
  const title = def.chart ? `${measureLabel(el.dataset.show)}, ${measureUnit(el.dataset.show)}` : `${t('measureTabEnergy')}, J`;
  drawMeasureChart(el.querySelector('.measure-chart'), rows, series, title);
}

// Γραμμικό διάγραμμα: ο χρόνος στον οριζόντιο άξονα, οι ποσότητες στον κατακόρυφο, με
// στρογγυλές υποδιαιρέσεις και τελείες στις μετρήσεις.
function drawMeasureChart(svg, rows, series, title) {
  const W = 270, Hh = 144, L = 36, R = 8, T = 24, B = 30;
  const ns = 'http://www.w3.org/2000/svg';
  svg.innerHTML = '';
  const add = (tag, attrs, text) => {
    const n = document.createElementNS(ns, tag);
    for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
    if (text !== undefined) n.textContent = text;
    svg.append(n);
    return n;
  };
  const tMax = Math.max(5, Math.ceil(((rows.length ? rows[rows.length - 1].t : 0) + 1e-9) / 5) * 5);
  const vMax0 = Math.max(0, ...rows.flatMap((r) => series.map((sr) => r[sr.k])).filter(Number.isFinite));
  const step = vMax0 > 0 ? niceStep(vMax0 / 4) : 1;
  const vMax = Math.max(step * Math.ceil(vMax0 / step - 1e-9), step);
  const x = (tv) => L + ((W - L - R) * tv) / tMax;
  const y = (v) => Hh - B - ((Hh - B - T) * Math.max(0, v)) / vMax;
  const dec = step < 1 ? (step < 0.1 ? 2 : 1) : 0;
  for (let v = 0; v <= vMax + 1e-9; v += step) {
    add('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' });
    add('text', { x: L - 4, y: y(v) + 3, 'text-anchor': 'end' }, numText(v, dec));
  }
  for (let tv = 0; tv <= tMax + 1e-9; tv += tMax / 5) {
    add('text', { x: x(tv), y: Hh - B + 12, 'text-anchor': 'middle' }, numText(tv, 0));
  }
  add('line', { x1: L, x2: L, y1: T, y2: Hh - B, class: 'axis' });
  // Οι τίτλοι των αξόνων, κάτω από τους αριθμούς του χρόνου και πάνω από τον κατακόρυφο άξονα.
  add('text', { x: (L + W - R) / 2, y: Hh - 3, 'text-anchor': 'middle' }, `${t('measure_t')}, s`);
  add('text', { x: 2, y: 10 }, title);
  for (const sr of series) {
    const pts = rows.filter((r) => Number.isFinite(r[sr.k]));
    if (pts.length > 1) {
      const attrs = { points: pts.map((r) => `${x(r.t)},${y(r[sr.k])}`).join(' '), class: 'line', stroke: sr.color };
      if (sr.dash) attrs['stroke-dasharray'] = '6 4';
      add('polyline', attrs);
    }
    // Η διακεκομμένη γραμμή δεν έχει τελείες, ώστε να ξεχωρίζει από τις μετρήσεις.
    if (!sr.dash) for (const r of pts) add('circle', { cx: x(r.t), cy: y(r[sr.k]), r: 2.6, fill: sr.color });
  }
  svg.setAttribute('aria-label', t('measureChartLabel', { q: title }));
}

async function copyMeasures(o, table = 'motion') {
  const m = measures.get(o);
  if (!m || !m.rows.length) return;
  const cols = MEASURE_TABLES[table].cols;
  const dec = Object.fromEntries(cols.map((k) => [k, measureDecimals(k, m.rows)]));
  const head = cols.map((k) => `${measureLabel(k)}, ${measureUnit(k)}`).join('\t');
  const txt = [head, ...m.rows.map((r) => cols.map((k) => numText(r[k], dec[k])).join('\t'))].join('\n');
  try {
    await navigator.clipboard.writeText(txt);
    toast('measureCopied');
  } catch (err) {
    window.prompt(t('measureCopy'), txt);
  }
}

// Επιβεβαίωση πριν από ό,τι σβήνει τη δουλειά του παιδιού ή αλλάζει την τάξη. Ένα
// παράθυρο για όλα, με το κείμενο και το κουμπί της κάθε περίπτωσης.
let confirmYes = null;
function askConfirm(textKey, okKey, onYes, { vars, danger = true } = {}) {
  confirmYes = onYes;
  $('confirmText').textContent = t(textKey, vars);
  $('confirmOk').textContent = t(okKey, vars);
  $('confirmOk').classList.toggle('danger', danger);
  $('confirmModal').hidden = false;
  $('confirmCancel').focus();
}

const hasWork = () => objects.length > 0 || state.predictions.length > 0;

// Καθαρισμός: φεύγουν τα σώματα, οι συνδέσεις και οι προβλέψεις, ενώ ο κόσμος μένει.
function clearSheet() {
  // Η σειρά αφαίρεσης κρατιέται, ώστε η αναίρεση να τα ξαναβάζει στη σωστή θέση.
  const items = [...objects].reverse().map((o) => detachObject(o)).filter(Boolean);
  for (const s of [...state.predictions].reverse()) items.push(removePrediction(s));
  if (items.length) record({ type: 'remove', items });
}

// Νέα σκηνή: άδειο φύλλο και ο κόσμος όπως στην αρχή, με αναίρεση.
function newScene() {
  const data = { app: 'Physketch', format: SCENE_FORMAT, level: state.level, objects: [], joints: [], world: { viewW: WORLD_WIDTH_M, camX: 0, viewY: 0 } };
  if (sceneSwap(data)) toast('sceneNewDone');
}

// Μια εικόνα του φύλλου, με τα σώματα, τις προβλέψεις και τα ίχνη, για τον φάκελο του
// μαθητή ή για μια παρουσίαση. Στον φυλλομετρητή κατεβαίνει ως PNG, στο Android ανοίγει
// το μενού κοινοποίησης, και στο πρόγραμμα των Windows αντιγράφεται για επικόλληση.
async function saveSceneImage() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const name = `physketch-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.png`;
  draw();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) { toast('imageFailed'); return; }
  if (inApp()) {
    try {
      const done = await saveBlob(name, blob);
      if (done === true) { toast('imageSaved'); return; }
      if (done === false) return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('imageCopied');
    } catch (err) {
      console.error(err);
      toast('imageFailed');
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('imageSaved');
}

// Πριν ανοίξει μια σκηνή στη θέση όσων υπάρχουν, ζητείται επιβεβαίωση, εκτός αν
// δόθηκε ήδη, όπως πριν από την επιλογή αρχείου. Το άνοιγμα αναιρείται.
function offerScene(data, asked = false) {
  const open = () => { if (sceneSwap(data)) toast('sceneOpened'); };
  if (asked || !hasWork()) open();
  else askConfirm('loadQuestion', 'loadConfirm', open);
}

function openSceneFile(file, asked = false) {
  if (!file) return;
  if (file.size > 20e6) { toast('sceneBad'); return; }
  file.text().then((txt) => openSceneText(txt, asked)).catch(() => toast('sceneBad'));
}

function openSceneText(txt, asked = false) {
  let data = null;
  try { data = JSON.parse(txt); } catch (e) { toast('sceneBad'); return; }
  offerScene(data, asked);
}

// Ένα αρχείο .physk που άνοιξε με διπλό κλικ, όταν ξεκίνησε το πρόγραμμα.
async function openStartupScene() {
  const file = await startupScene();
  if (!file) return false;
  let data = null;
  try { data = JSON.parse(file.text); } catch (e) { toast('sceneBad'); return true; }
  if (loadScene(data)) toast('sceneOpened');
  return true;
}

// Σε σύνδεσμο. Η σκηνή συμπιέζεται και γράφεται μετά το # της διεύθυνσης, οπότε δεν
// στέλνεται σε κανέναν διακομιστή. Ανοίγει μόνο από το διαδίκτυο, όχι από τον δίσκο.
const toB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (txt) => {
  const s = atob(txt.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

async function sceneLink() {
  let bytes = new TextEncoder().encode(sceneText());
  let tag = 'j';
  if (window.CompressionStream) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    tag = 'z';
  }
  const base = inApp() ? PUBLIC_URL : location.href.split('#')[0];
  return `${base}#scene=${tag}${toB64(bytes)}`;
}

async function sceneFromHash() {
  const m = /^#scene=([jz])([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return null;
  let bytes = fromB64(m[2]);
  if (m[1] === 'z') {
    if (!window.DecompressionStream) return null;
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Βιβλιογραφική αναφορά κατά APA 7, για λογισμικό: συγγραφέας, έτος, τίτλος με πλάγια,
// έκδοση, περιγραφή σε αγκύλες, εκδότης και διεύθυνση. Υπάρχει στα ελληνικά και στα
// αγγλικά, και η έκδοση έρχεται από το APP_VERSION. Η APA 7 θέλει μία διεύθυνση στην
// αναφορά, οπότε η αναφορά δείχνει τον κώδικα στο GitHub και ο ιστότοπος στο sch.gr
// φαίνεται σε δική του γραμμή από κάτω.
function citation(lang) {
  const v = APP_VERSION;
  const parts = lang === 'el'
    ? ['Λαφαζάνης, Ι.-Σ.', `Έκδοση ${v}`, 'Λογισμικό υπολογιστή']
    : ['Lafazanis, I.-S.', `Version ${v}`, 'Computer software'];
  const tail = `(${parts[1]}) [${parts[2]}]. GitHub. ${APP_REPO}`;
  return {
    html: `${parts[0]} (${APP_YEAR}). <i>PhySketch Lab</i> ${tail}`,
    text: `${parts[0]} (${APP_YEAR}). PhySketch Lab ${tail}`,
  };
}

// Η αναφορά αντιγράφεται και ως μορφοποιημένο κείμενο, ώστε ο τίτλος να μείνει πλάγιος
// όταν επικολληθεί σε έναν επεξεργαστή κειμένου.
async function copyCitation(lang) {
  const c = citation(lang);
  try {
    if (window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([c.html], { type: 'text/html' }),
        'text/plain': new Blob([c.text], { type: 'text/plain' }),
      })]);
    } else {
      await navigator.clipboard.writeText(c.text);
    }
    toast('citeCopied');
  } catch (e) {
    window.prompt(t('citePrompt'), c.text);
  }
}

async function copySceneLink() {
  if (location.protocol === 'file:' && !inApp()) { toast('linkLocal'); return; }
  const link = await sceneLink();
  if (link.length > LINK_MAX) { toast('linkTooLong'); return; }
  try {
    await navigator.clipboard.writeText(link);
    toast('linkCopied');
  } catch (e) {
    window.prompt(t('linkPrompt'), link);
  }
}

async function openHashScene(ask) {
  let data = null;
  try { data = await sceneFromHash(); } catch (e) { toast('sceneBad'); }
  if (!data) return false;
  // Ο σύνδεσμος φεύγει από τη διεύθυνση, ώστε μια ανανέωση να κρατά τη δουλειά του παιδιού.
  history.replaceState(null, '', location.href.split('#')[0]);
  if (ask) offerScene(data);
  else if (loadScene(data)) toast('sceneOpened');
  return true;
}

// Αυτόματη αποθήκευση στη συσκευή, κάθε λίγο, μόνο όταν κάτι άλλαξε.
let lastAuto = '';
let autoSaveOff = false;
function autoSave() {
  if (!physics || state.drag || autoSaveOff) return;
  try {
    const txt = sceneText();
    if (txt === lastAuto) return;
    localStorage.setItem(SCENE_KEY, txt);
    lastAuto = txt;
  } catch (e) { /* χωρίς χώρο ή σε ιδιωτική περιήγηση δεν αποθηκεύεται */ }
}

async function restoreScene() {
  const fromFile = await openStartupScene();
  const fromLink = fromFile || await openHashScene(false);
  if (!fromLink) {
    try {
      const txt = localStorage.getItem(SCENE_KEY);
      if (txt) {
        const data = JSON.parse(txt);
        if (data && Array.isArray(data.objects) && data.objects.length && loadScene(data)) toast('sceneRestored');
      }
    } catch (e) { /* μια χαλασμένη αποθήκευση αγνοείται */ }
  }
  lastAuto = sceneText();
  worldMark = worldSnap();
  setInterval(autoSave, 1500);
  window.addEventListener('pagehide', autoSave);
  window.addEventListener('hashchange', () => openHashScene(true));
  onSceneFile((file) => { if (file) openSceneText(file.text); });
}

// Το επίπεδο φαίνεται ως κλάση στο body, ώστε το CSS να κρύβει ό,τι δεν χρειάζεται,
// και κρατιέται στη συσκευή. Την πρώτη φορά ρωτάμε ποιοι θα ζωγραφίσουν.
function setLevel(level) {
  if (!LEVELS.includes(level)) return;
  state.level = level;
  if (level === 'small') $('settings').dataset.tab = 'general';
  for (const l of LEVELS) document.body.classList.toggle(`level-${l}`, l === level);
  document.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.level === level)));
  $('levelHelp').textContent = t(`levelHelp_${level}`);
  try { localStorage.setItem('physketch.level', level); } catch (e) { /* δεν πειράζει */ }
  // Ό,τι δεν υπάρχει στο επίπεδο δεν μένει επιλεγμένο.
  if (!isBig()) {
    if (GRAVITIES.find((g) => g.id === state.gravityId)?.custom) { state.gravityId = 'gEarth'; applyWorldSettings(); }
    if (groundMaterial().custom) setGround('groundWood');
    if (state.material === CUSTOM.id) state.material = 'wood';
    if (state.liquid === CUSTOM_LIQUID.id) state.liquid = 'water';
    closeEditor();
    const other = state.twin && (state.worldEdit === 'B' ? state.twin.worldA : state.twin.world);
    if (other) {
      if (GRAVITIES.find((g) => g.id === other.gravityId)?.custom) other.gravityId = 'gEarth';
      if (GROUNDS.find((g) => g.id === other.groundId)?.custom) other.groundId = 'groundWood';
      applyWorldSettings();
    }
  }
  // Στα νήπια δεν υπάρχουν ρυθμίσεις κόσμου, οπότε φαίνεται πάντα ο Α.
  if (isSmall() && state.worldEdit === 'B') editWorld('A');
  if (physics) applyWorldSettings();
  // Τα νήπια έχουν ζυγό με δύο δίσκους και οι άλλες τάξεις ζυγαριά με ένδειξη.
  const other = isSmall() ? 'scale' : 'balance';
  if (state.shape === other) {
    state.shape = isSmall() ? 'balance' : 'scale';
    const btn = document.querySelector(`[data-shape="${state.shape}"] svg`);
    if (btn) $('shapesIcon').innerHTML = btn.innerHTML;
  }
  // Ό,τι άλλαξε μαζί με την τάξη δεν γίνεται αναίρεση.
  if (physics) worldMark = worldSnap();
  if (isSmall() && state.join === 'meter') {
    state.join = 'spring';
    $('joinIcon').innerHTML = document.querySelector('[data-join="spring"] svg').innerHTML;
  }
  updateGroundUi();
  updateWorldUi();
  updateScaleLabels();
  if (panelObj) renderObjPanel();
  if (jointPanel) renderJointPanel();
  updateUi();
}

function wireLevels() {
  // Η τάξη αλλάζει από τις Ρυθμίσεις μόνο μετά από επιβεβαίωση, ώστε ένα παιδί να μη
  // βρεθεί κατά λάθος σε άλλη τάξη.
  const names = { small: 'levelSmall', middle: 'levelMiddle', big: 'levelBig' };
  document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => {
    const l = b.dataset.level;
    if (l === state.level) return;
    askConfirm('levelChangeQuestion', 'levelChangeConfirm', () => { setLevel(l); setTimeout(offerGuide, 0); }, { vars: { level: t(names[l]) }, danger: false });
  }));
  document.querySelectorAll('[data-level-pick]').forEach((b) => b.addEventListener('click', () => {
    setLevel(b.dataset.levelPick);
    $('levelModal').hidden = true;
    offerGuide();
  }));
  let saved = null;
  try { saved = localStorage.getItem('physketch.level'); } catch (e) { /* δεν πειράζει */ }
  if (LEVELS.includes(saved)) setLevel(saved);
  else {
    setLevel('big');
    // Ένας σύνδεσμος σκηνής ορίζει μόνος του το επίπεδο, οπότε δεν ρωτάμε.
    if (!/^#scene=/.test(location.hash)) $('levelModal').hidden = false;
  }
}

function wireScene() {
  const btn = $('sceneBtn'), menu = $('sceneMenu');
  btn.addEventListener('click', () => {
    const open = menu.hidden;
    closeShapes(menu);
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      const tools = document.querySelector('.tools').getBoundingClientRect();
      const r = btn.getBoundingClientRect();
      menu.style.left = `${tools.right + 10}px`;
      // Το μενού ανοίγει προς τα πάνω όσο χρειάζεται για να μην το κρύβει η παλέτα.
      const pal = document.querySelector('.palette');
      const bottom = Math.min(window.innerHeight, pal ? pal.getBoundingClientRect().top : window.innerHeight);
      menu.style.top = `${Math.max(8, Math.min(r.top - 8, bottom - menu.offsetHeight - 8))}px`;
    }
  });
  $('sceneSave').addEventListener('click', () => { closeShapes(); if (physics) saveSceneFile(); });
  $('sceneExamples').addEventListener('click', () => { closeShapes(); openExamples(); });
  $('sceneImage').addEventListener('click', () => { closeShapes(); if (physics) saveSceneImage(); });
  $('examplesClose').addEventListener('click', () => { $('examplesModal').hidden = true; });
  $('examplesModal').addEventListener('click', (e) => { if (e.target === $('examplesModal')) $('examplesModal').hidden = true; });
  // Η επιβεβαίωση έρχεται πριν από την επιλογή αρχείου, ώστε να μη χρειαστεί δεύτερη.
  let fileAsked = false;
  const pickFile = () => { fileAsked = true; $('sceneFile').click(); };
  $('sceneOpen').addEventListener('click', () => {
    closeShapes();
    if (!physics) return;
    if (hasWork()) askConfirm('openQuestion', 'openConfirm', pickFile);
    else pickFile();
  });
  $('sceneFile').addEventListener('change', (e) => {
    openSceneFile(e.target.files[0], fileAsked);
    fileAsked = false;
    e.target.value = '';
  });
  $('sceneNew').addEventListener('click', () => {
    closeShapes();
    if (!physics) return;
    if (hasWork()) askConfirm('newQuestion', 'newConfirm', newScene);
    else newScene();
  });
  $('clearBtn').addEventListener('click', () => {
    closeShapes();
    if (hasWork()) askConfirm('clearQuestion', 'clearConfirm', clearSheet);
  });
  $('sceneLink').addEventListener('click', () => { closeShapes(); if (physics) copySceneLink(); });
  // Ένα αρχείο .physk που αφήνεται πάνω στο φύλλο ανοίγει κι αυτό.
  canvas.addEventListener('dragover', (e) => { e.preventDefault(); });
  canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f && physics) openSceneFile(f);
  });
}

// Ένα κουμπί ? δίπλα στον τίτλο κάθε ρύθμισης που έχει εξήγηση. Ανοίγει και κλείνει την
// εξήγηση της ενότητας και θυμάται την επιλογή όσο είναι ανοιχτή η εφαρμογή.
function setupHelpToggles() {
  for (const sec of document.querySelectorAll('#settings section.setting, #objPanel section.setting, #jointPanel section.setting')) {
    if (!sec.querySelector('.help:not(.keep)')) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'help-toggle';
    b.textContent = '?';
    b.dataset.i18nAria = 'helpShow';
    b.dataset.i18nTitle = 'helpShow';
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => {
      const open = sec.classList.toggle('help-open');
      b.setAttribute('aria-expanded', String(open));
    });
    const top = sec.querySelector(':scope > .setting-top');
    const label = top ? top.querySelector('label, .setting-label, span') : sec.querySelector(':scope > .setting-label');
    if (top && label) {
      // Ο τίτλος και το ? μένουν μαζί, αριστερά, και η τιμή δεξιά.
      const lead = document.createElement('span');
      lead.className = 'help-lead';
      label.replaceWith(lead);
      lead.append(label, b);
    } else if (label) {
      label.after(b);
    } else {
      sec.prepend(b);
    }
  }
}

// Η ξενάγηση και ο οδηγός βρίσκονται στο guide.js. Εδώ τους δίνουμε ό,τι χρειάζονται να
// βλέπουν από την εφαρμογή, χωρίς να αλλάζουν τίποτα μόνοι τους.
function wireGuide() {
  initGuide({
    state, objects, joints,
    physics: () => physics,
    panelObj: () => panelObj,
    objTab: () => objTab,
    undoCount: () => undoStack.length,
    lastUndo: () => (undoStack.length ? undoStack[undoStack.length - 1].type : null),
    setSettingsOpen, setSettingsTab,
    closeAll: () => {
      closeShapes(); setSettingsOpen(false); closeEditor(); setAboutOpen(false); setMaterialGrid(false);
      if (panelObj) closeObjPanel();
      if (jointPanel) closeJointPanel();
      $('examplesModal').hidden = true;
    },
  });
}

async function main() {
  initHost();
  setupHelpToggles();
  buildPalette();
  buildEditor();
  buildGroundChoices();
  buildWorldControls();
  wireObjPanel();
  wireJointPanel();
  applyStrings();
  updateGroundUi();
  updateWorldUi();
  buildTicks();
  wireUi();
  wireScene();
  wireGuide();
  wireLevels();
  resize();
  updateUi();
  requestAnimationFrame(frame);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => resize());
  try {
    await initPhysics();
    physics = new Physics();
    physics.anchorsOf = forceAnchors;
    physics.setGround(groundMaterial());
    applyWorldSettings();
    physics.setBounds(state.walls);
    $('loading').hidden = true;
    await restoreScene().catch((err) => console.error(err));
    // Την πρώτη φορά σε κάθε τάξη προτείνεται ξενάγηση, εκτός αν ανοίγει ένας σύνδεσμος σκηνής.
    if ($('levelModal').hidden && !/^#scene=/.test(location.hash)) offerGuide();
  } catch (err) {
    console.error(err);
    const l = $('loading');
    l.dataset.i18n = 'loadError';
    l.textContent = t('loadError');
  }
}

main();

// Για έλεγχο από την κονσόλα κατά την ανάπτυξη.
window.__physketch = {
  state, objects, get physics() { return physics; },
  finishPolygon, finishLine, finishShape, resetWorld, setSim, pourLiquids, undo, redo, openObjPanel,
  joints, applyJointProps, openJointPanel, createPin, createLink, setSettingsOpen,
  sceneText, loadScene, sceneLink, sceneFromHash, setLevel, trailOf: (o) => trails.get(o), energyState, energyNow, setInstrument, noAutoSave: () => { autoSaveOff = true; }, createPulley, ropeNow,
};
