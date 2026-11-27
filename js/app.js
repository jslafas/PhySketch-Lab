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
  pointInPolygon, distToPolyline, ellipsePoints, seeded,
} from './geometry.js';
import { inApp, saveText, startupScene, onSceneFile, initHost, PUBLIC_URL } from './host.js';

const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');

// Η έκδοση της εφαρμογής. Την αλλάζει μόνο ο δημιουργός, όταν το αποφασίσει, και
// φαίνεται στα Σχετικά.
const APP_VERSION = '0.2 alpha';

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
  timeScale: 1,              // πόσες φορές πιο γρήγορα κυλά ο χρόνος
  marks: [],                 // τα βελάκια για σώματα έξω από το πλάνο
  selected: null,            // το σώμα που έπιασε τελευταίο το Χέρι, με λαβή περιστροφής
  panSliders: false,         // αν φαίνονται τα ρυθμιστικά μετακίνησης
  level: 'big',              // small, middle ή big, τα τρία επίπεδα ηλικίας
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
  } else if (a.type === 'remove') {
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
  } else if (a.type === 'remove') {
    a.items = a.items.map((it) => (it.joint ? detachJoint(it.joint) : detachObject(it.obj))).filter(Boolean);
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
  state.toastUntil = performance.now() + 2600;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    updateUi();
    // Με σώματα στο φύλλο το μήνυμα σβήνει σιγά σιγά, οπότε το αρχικό κείμενο
    // επιστρέφει αφού χαθεί, για να μη φανεί για μια στιγμή.
    const reset = () => { hint.dataset.i18n = 'hintStart'; hint.textContent = t('hintStart'); };
    if (!objects.length) reset();
    else toastTimer = setTimeout(() => { if (performance.now() > state.toastUntil) reset(); }, 900);
  }, 2700);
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
  const frame = gravityFrame(physics.gravity);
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
    if (!frame) { l.pools = null; l.pourLost = 0; continue; }
    const src = pourSource(l, area);
    let r = { pools: [], lost: 0 };
    if (src.area > 1e-12 && src.polys.length) {
      r = pourLiquid(src.settled ? src.polys : src.polys[0], src.area,
        { gravity: physics.gravity, floor: true, walls: state.walls, solids, bodies, prev, settled: src.settled });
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
    const g = Math.hypot(physics.gravity.x, physics.gravity.y);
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
  const g = physics.gravity, gm = Math.hypot(g.x, g.y);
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
function drawForces() {
  if (!physics) return;
  ctx.save();
  const k = state.ppm;
  const labels = [];
  for (const o of objects) {
    if (!o.spec.showForces || o.spec.fixed || isLiquid(o) || !o.body || o.body.still) continue;
    const items = forceItems(o);
    if (!items.length) continue;
    const mags = items.map((it) => Math.hypot(it.fx, it.fy));
    const W = o.body.mass() * Math.hypot(physics.gravity.x, physics.gravity.y);
    // Χωρίς βαρύτητα η κλίμακα δεν μπορεί να είναι η μεγαλύτερη δύναμη, γιατί τότε ακόμη
    // κι ένα ελάχιστο υπόλοιπο, όπως του Χεριού που μόλις άφησε το σώμα, θα έβγαινε ολόκληρο
    // βέλος. Το κατώτερο μέτρο είναι η δύναμη που θα έδινε στο σώμα επιτάχυνση 0,5 m/s².
    const ref = W > 0 ? W : Math.max(...mags, o.body.mass() * 0.5);
    if (!(ref > 0)) continue;
    const Lref = Math.min(Math.max(boundRadius(o.spec) * k * 0.9, 34), 80);
    const scale = Lref / ref;
    // Χωρίς τιμές, οι ετικέτες λένε μόνο το όνομα κάθε δύναμης, για τα μικρά παιδιά ή
    // για να μαντέψουν πρώτα οι μαθητές/τριες ποια δύναμη είναι μεγαλύτερη.
    const vals = isBig() && o.spec.forceValues !== false;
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
  simTime = 0;
}

// Μετά από κάθε βήμα του κόσμου.
function recordTrails() {
  simTime += physics.dt;
  const slot = Math.floor(simTime / TRAIL_DOT + 1e-9);
  const near = 1 / state.ppm;
  for (const o of objects) {
    if (!o.spec.showTrail || o.spec.fixed || isLiquid(o) || !o.body) continue;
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
  if (physics.impacts.length) {
    for (const imp of physics.impacts) deformObject(imp);
    physics.impacts.length = 0;
  }
  recordTrails();
  if (watchState.on) watchState.t += physics.dt;
}

function drawTrails() {
  const k = state.ppm;
  const dots = !isSmall();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const o of objects) {
    if (!o.spec.showTrail || o.spec.fixed || isLiquid(o)) continue;
    const tr = trails.get(o);
    if (!tr || tr.pts.length < 2) continue;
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
  if (physics) physics.energyOn = state.energy || energyCards.size > 0;
}

function energyName(o) {
  if (isSpringTarget(o)) return t(o.meter ? 'joinMeter' : 'joinSpring');
  return t(o.spec.material);
}

function bodyEnergyNow(o) {
  const g = physics.gravity, b = o.body;
  const m = b.mass(), c = b.worldCom(), v = b.linvel(), w = b.angvel();
  const U = pinnedAtCentre(o) ? 0 : -m * (g.x * c.x + g.y * c.y);
  const K = 0.5 * m * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w;
  const D = o.deformE || 0;
  const Q = Math.max(0, (physics.heatOf.get(b) || 0) - D);
  return { U, K, D, Q };
}

// Ένα ελατήριο μαζί με τα σώματα που κρατά. Η δυναμική είναι η ελαστική του ελατηρίου
// και η βαρυτική των σωμάτων, η κινητική των σωμάτων. Ό,τι λείπει από την Έναρξη χάθηκε
// με την απόσβεση, την τριβή και τον αέρα, και δείχνεται ως θερμότητα.
function springEnergyNow(j) {
  const g = physics.gravity;
  const A = toWorld(j.a, j.la), B = toWorld(j.b, j.lb);
  const x = Math.hypot(B.x - A.x, B.y - A.y) - j.length;
  let U = 0.5 * j.k * x * x, Ug = 0, K = 0;
  for (const o of [j.a, j.b]) {
    if (!o || o.spec.fixed || !o.body || o.body.still) continue;
    const b = o.body, m = b.mass(), c = b.worldCom(), v = b.linvel(), w = b.angvel();
    if (!pinnedAtCentre(o)) Ug -= m * (g.x * c.x + g.y * c.y);
    K += 0.5 * m * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w;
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
  const o = ends[0], b = o.body, g = physics.gravity;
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
  if (state.sim !== 'edit' && st.heat > 0.01 * scale) text = isBig() ? t('springGave').replace('{e}', unitTextNote(st.heat, u)) : t('springGaveWords');
  const note = el.querySelector('.energy-note');
  if (note.textContent !== text) note.textContent = text;
}

// Οι αριθμοί ενός παραθύρου γράφονται όλοι στην ίδια μονάδα, J ή kJ, ανάλογα με το
// σύνολο, ώστε να συγκρίνονται με μια ματιά. Ποτέ mJ ή μJ, που δεν τα ξέρουν τα παιδιά.
// Οι μικρές ποσότητες γράφονται με δεκαδικά.
function energyUnit(total) {
  const kilo = total >= 1e4;
  const div = kilo ? 1e3 : 1, T = total / div;
  const dec = T >= 10 ? 0 : T >= 1 ? 1 : T >= 0.1 ? 2 : 3;
  return { div, name: kilo ? 'kJ' : 'J', dec };
}

function unitText(J, u, dec = u.dec) {
  const loc = lang() === 'el' ? 'el-GR' : 'en-GB';
  return `${(J / u.div).toLocaleString(loc, { minimumFractionDigits: dec, maximumFractionDigits: dec })} ${u.name}`;
}

// Για τις φράσεις κάτω από τις ράβδους, με ένα δεκαδικό ακόμη όταν η ποσότητα είναι μικρή,
// για να μη γράφει 2 kJ για 1,5 kJ.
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

function renderBars(el, vals, scale, showD, unknownQ) {
  const big = isBig();
  const u = energyUnit(scale);
  el.querySelector('.ebar[data-e="D"]').hidden = !showD;
  const keys = ['U', 'K', 'D', 'Q'].filter((k) => (k !== 'D' || showD) && (k !== 'Q' || !unknownQ));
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
  const total = vals.U + vals.K + vals.D + vals.Q;
  st.max = state.sim === 'edit' ? total : Math.max(st.max, total);
  const scale = st.max > 0 ? st.max : 1;
  const u = renderBars(el, vals, scale, deforms(o.spec) || e.D > 0, false);
  let text = '';
  if (state.sim !== 'edit' && Math.abs(st.out) > 0.01 * scale) {
    if (isBig()) text = t(st.out > 0 ? 'bodyGave' : 'bodyTook').replace('{e}', unitTextNote(Math.abs(st.out), u));
    else text = t(st.out > 0 ? 'bodyGaveWords' : 'bodyTookWords');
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
  const g = physics.gravity;
  let U = 0, K = 0, S = 0;
  for (const o of objects) {
    if (o.spec.fixed || isLiquid(o) || !o.body || o.body.still) continue;
    const b = o.body, m = b.mass(), c = b.worldCom(), v = b.linvel(), w = b.angvel();
    if (!pinnedAtCentre(o)) U -= m * (g.x * c.x + g.y * c.y);
    K += 0.5 * m * (v.x * v.x + v.y * v.y) + 0.5 * b.principalInertia() * w * w;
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
  layoutEnergyCards();
  for (const [target, el] of energyCards) (isSpringTarget(target) ? updateSpringCard : updateBodyCard)(el, target);
  if (!state.energy) return;
  const e = energyNow();
  const es = energyState;
  const mech = e.U + e.K + e.S;
  const work = physics.workIn;
  const sigNow = `${objects.length}:${joints.length}:${physics.gravity.x}:${physics.gravity.y}`;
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
  // Η ράβδος της παραμόρφωσης φαίνεται όταν κάποιο σώμα μπορεί να παραμορφωθεί.
  const soft = D > 0 || objects.some((o) => !o.spec.fixed && deforms(o.spec));
  es.max = state.sim === 'edit' ? total : Math.max(es.max, total);
  const scale = es.max > 0 ? es.max : 1;
  const u = renderBars($('energyCard'), vals, scale, soft, motor);
  const note = $('energyCard').querySelector('.energy-note');
  // Σε παύση μένει η τελευταία φράση, για να διαβαστεί με την ησυχία μας.
  const cause = motor || state.sim === 'edit' ? null : state.sim === 'running' ? heatCause(es.heat, scale) : es.cause;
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

function drawThermometers() {
  if (!physics || isSmall()) return;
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
  if (physics) physics.setGround(groundMaterial());
  if (state.W) state.ground = makeGround();
  updateGroundUi();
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
    b.addEventListener('click', () => setGround(g.id));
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

function openObjPanel(o) {
  if (jointPanel) closeJointPanel();
  panelObj = o;
  state.selected = isLiquid(o) ? null : o;
  setSettingsOpen(false);
  setAboutOpen(false);
  closeEditor();
  buildObjMaterials();
  renderObjPanel();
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
    const g = Math.hypot(physics.gravity.x, physics.gravity.y);
    $('objMassOut').textContent = isBig() ? massText(m) : massWord(m);
    $('objWeight').textContent = `${t('weight')} ${forceText(m * g)} ${t('where_' + state.gravityId)}`;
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
  vb.setAttribute('aria-pressed', String(s.forceValues !== false));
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
  for (const [id, key] of [['objTrail', 'showTrail'], ['objVelocity', 'showVelocity']]) {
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
    o.spec.forceValues = o.spec.forceValues === false;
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
  for (const [id, key] of [['objTrail', 'showTrail'], ['objVelocity', 'showVelocity'], ['objTemp', 'showTemp']]) {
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
    $('jointEnergyHelp').textContent = t('springEnergyHelp');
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

function applyWorldSettings() {
  if (!physics) return;
  const g = gravityPreset();
  physics.setGravity(g.g, g.angle || 0);
  physics.setAir(airPreset().density);
  physics.setWind(state.wind);
  physics.setTimeScale(state.timeScale);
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
  const g = gravityPreset();
  document.querySelectorAll('[data-time]').forEach((b) => b.setAttribute('aria-checked', String(Math.abs(+b.dataset.time - state.timeScale) < 1e-6)));
  document.querySelectorAll('[data-gravity]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.gravity === state.gravityId)));
  document.querySelectorAll('[data-air]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.air === state.airId)));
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
  buildChoiceChips('gravityChoices', GRAVITIES, 'gravity', (id) => { state.gravityId = id; changed(); });
  buildChoiceChips('airChoices', AIRS, 'air', (id) => { state.airId = id; changed(); });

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
  if (!y.matches(':active')) y.value = Math.round((state.viewY / r.maxUp) * 1000);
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

// Η κάμερα μπορεί να πάει μέχρι εκεί που υπάρχει κάτι να δει, και λίγο παραπέρα.
function cameraRange() {
  const b = contentBounds();
  const half = state.viewW / 2;
  const vh = visibleHeightM();
  return {
    minX: Math.min(b.x0 + half * 0.5, ROOM_W / 2),
    maxX: Math.max(b.x1 - half * 0.5, ROOM_W / 2),
    maxUp: Math.max(-b.top - vh * 0.5, vh * 0.5),
  };
}

function clampCamera() {
  const r = cameraRange();
  state.camX = Math.min(Math.max(state.camX, r.minX), r.maxX);
  state.viewY = Math.min(Math.max(state.viewY, 0), r.maxUp);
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

function startHand(p) {
  // Μια σύνδεση κάτω από το Χέρι ανοίγει τον πίνακά της. Ένα σχοινί ή ελατήριο που
  // περνά πάνω από σώμα δεν κρύβει το σώμα, ενώ μια πινέζα πιάνεται πάντα.
  const o = hitTest(p);
  const jt = hitJoint(p);
  if (jt && (jt.kind === 'pin' || !o || isLiquid(o))) return { kind: 'jointTap', joint: jt };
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
  } else if (state.tool === 'eraser') {
    state.drag = { kind: 'eraser', erased: [] };
    eraseAt(p);
  } else if (state.tool === 'crayon') {
    state.drag = { kind: 'crayon', pts: [p] };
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
    } else if (d.kind === 'crayon') {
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
  if (d.kind === 'grab') {
    physics.grab = null;
    if (!d.moved && !cancelled) openObjPanel(d.obj);
    return;
  }
  if (d.kind === 'move' || d.kind === 'rotate') {
    if (cancelled) {
      physics.placeAt(d.obj.body, d.from);
      syncWorldPins(d.obj);
      return;
    }
    const to = poseOf(d.obj);
    if (Math.hypot(to.x - d.from.x, to.y - d.from.y) < 1e-4 && Math.abs(to.a - d.from.a) < 1e-4) {
      // Ένα πάτημα χωρίς σύρσιμο ανοίγει τον πίνακα του σώματος.
      if (d.kind === 'move') openObjPanel(d.obj);
      return;
    }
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
  if (d.kind === 'crayon') finishCrayon(d.pts);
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
  if (!d || d.kind === 'eraser' || d.kind === 'pan' || d.kind === 'move' || d.kind === 'rotate' || d.kind === 'jointTap') return;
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
  if (state.ground) ctx.drawImage(state.ground, 0, oy - 6, state.W, state.ground.cssH);
  ctx.save();
  ctx.translate(originX(), oy);
  drawWalls();
  drawTrails();
  drawObjects(false);
  drawObjects(true);
  drawInnerWater();
  drawJoints();
  drawForces();
  drawThermometers();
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
function makeGround() {
  const gm = groundMaterial();
  const c = document.createElement('canvas');
  c.cssH = state.H + 12;
  c.width = Math.ceil(state.W * state.dpr);
  c.height = Math.ceil(c.cssH * state.dpr);
  const g = c.getContext('2d');
  g.scale(state.dpr, state.dpr);
  g.fillStyle = gm.fill;
  g.fillRect(0, 6, state.W, c.cssH);
  const rand = seeded(11);
  const pts = [];
  for (let x = -10; x <= state.W + 10; x += 24) pts.push([x, 6 + (rand() - 0.5) * 1.5]);
  crayonStroke(g, pts, false, 6, gm.color, rand);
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
  state.ground = makeGround();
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
  $('clearBtn').disabled = !objects.length;
  $('resetBtn').disabled = state.sim === 'edit';
  $('stepBtn').disabled = state.sim === 'running';
  playBtn.classList.toggle('running', state.sim === 'running');
  const label = state.sim === 'running' ? 'pause' : state.sim === 'paused' ? 'resume' : 'start';
  const pl = $('playLabel');
  pl.dataset.i18n = label;
  pl.textContent = t(label);
  const toasting = performance.now() < state.toastUntil;
  $('hint').classList.toggle('gone', objects.length > 0 && !toasting);
  canvas.classList.toggle('erasing', state.tool === 'eraser');
  canvas.classList.toggle('hand', state.tool === 'hand');
  updateScaleLabels();
}

function closeShapes() {
  for (const [btn, menu] of [[shapesBtn, shapesMenu], [$('joinBtn'), $('joinMenu')], [$('sceneBtn'), $('sceneMenu')]]) {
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
      fetch(`vendor/licenses/${pre.dataset.license}`).then((r) => r.text()).then((txt) => { pre.textContent = txt; }).catch(() => {});
    });
  }
  $('aboutPanel').hidden = !open;
  $('aboutBtn').setAttribute('aria-expanded', String(open));
}

function setSettingsOpen(open) {
  if (open) setAboutOpen(false);
  if (open && panelObj) closeObjPanel();
  if (open && jointPanel) closeJointPanel();
  $('settings').hidden = !open;
  $('settingsBtn').setAttribute('aria-expanded', String(open));
}

function wireUi() {
  document.querySelectorAll('.tools [data-tool]').forEach((b) => {
    if (b === shapesBtn || b.id === 'joinBtn') return;
    b.addEventListener('click', () => { state.tool = b.dataset.tool; closeShapes(); updateUi(); });
  });
  shapesBtn.addEventListener('click', () => {
    const open = shapesMenu.hidden;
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
  // Ένα βήμα του χρόνου, για να δούμε την κίνηση καρέ καρέ. Ξεκινά από την παύση.
  $('stepBtn').addEventListener('click', () => {
    if (!physics || state.sim === 'running') return;
    if (state.sim === 'edit') setSim('paused');
    physics.step(objects);
    afterStep();
  });
  $('settingsBtn').addEventListener('click', () => setSettingsOpen($('settings').hidden));
  $('settingsClose').addEventListener('click', () => setSettingsOpen(false));

  worldSlider.value = logToValue(state.viewW, WORLD_MIN_M, WORLD_MAX_M);
  worldSlider.addEventListener('input', () => { setViewWidth(viewFromSlider()); updateScaleLabels(); });
  worldSlider.addEventListener('change', () => {
    worldSlider.value = logToValue(state.viewW, WORLD_MIN_M, WORLD_MAX_M);
    rebuildSprites();
  });

  $('wallsBtn').addEventListener('click', () => setWalls(!state.walls));
  $('panSlidersBtn').addEventListener('click', () => setPanSliders(!state.panSliders));
  $('stopwatchBtn').addEventListener('click', () => setInstrument('stopwatch', !state.stopwatch));
  $('energyBtn').addEventListener('click', () => setInstrument('energy', !state.energy));
  $('swToggle').addEventListener('click', () => { watchState.on = !watchState.on; updateInstruments(); });
  $('swZero').addEventListener('click', () => { watchState.t = 0; updateInstruments(); });
  makeDraggable($('stopwatch'));
  makeDraggable($('energyCard'));
  $('appVersion').textContent = APP_VERSION;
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
    state.viewY = (+$('panY').value / 1000) * r.maxUp;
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

  $('clearBtn').addEventListener('click', () => { $('clearModal').hidden = false; $('clearCancel').focus(); });
  $('clearCancel').addEventListener('click', () => { $('clearModal').hidden = true; });
  $('clearConfirm').addEventListener('click', () => {
    $('clearModal').hidden = true;
    // Η σειρά αφαίρεσης κρατιέται, ώστε η αναίρεση να τα ξαναβάζει στη σωστή θέση.
    const items = [...objects].reverse().map((o) => detachObject(o)).filter(Boolean);
    if (items.length) record({ type: 'remove', items });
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
    if (!$('clearModal').hidden) {
      if (e.key === 'Escape') $('clearModal').hidden = true;
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Escape') { closeShapes(); setSettingsOpen(false); closeEditor(); }
  });
  window.addEventListener('resize', resize);
  // Αν αλλάξει το ύψος της παλέτας, το έδαφος μετακινείται ώστε να μένει πάντα ορατό.
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => { if (measureFloor() !== state.floorPx) resize(); });
    ro.observe(document.querySelector('.palette'));
    ro.observe(document.querySelector('.tools'));
  }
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
  const g = GRAVITIES.find((x) => x.custom), gr = GROUNDS.find((x) => x.custom);
  return {
    app: 'Physketch',
    format: SCENE_FORMAT,
    level: state.level,
    world: {
      gravityId: state.gravityId, gravityCustom: { g: g.g, angle: g.angle || 0 },
      airId: state.airId, wind: state.wind, timeScale: state.timeScale,
      groundId: state.groundId, groundCustom: { friction: gr.friction, rolling: gr.rolling },
      walls: state.walls, viewW: state.viewW, camX: state.camX, viewY: state.viewY,
      stopwatch: state.stopwatch, energy: state.energy,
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

function loadScene(data) {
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
  undoStack.length = 0;
  redoStack.length = 0;

  // Ο κόσμος.
  const w = data.world || {};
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
  state.timeScale = isNum(w.timeScale) ? Math.min(Math.max(w.timeScale, TIME_MIN), TIME_MAX) : 1;
  setGround(GROUNDS.some((x) => x.id === w.groundId) ? w.groundId : 'groundWood');
  state.walls = w.walls && isNum(w.walls.x0) && isNum(w.walls.x1) && w.walls.x1 > w.walls.x0 ? { x0: w.walls.x0, x1: w.walls.x1 } : null;
  physics.setBounds(state.walls);
  setInstrument('stopwatch', w.stopwatch === true);
  setInstrument('energy', w.energy === true);
  applyWorldSettings();
  updateWorldUi();
  syncWorldSliders();
  if (isNum(w.viewW)) setViewWidth(Math.min(Math.max(w.viewW, WORLD_MIN_M), WORLD_MAX_M));
  if (isNum(w.camX)) state.camX = w.camX;
  if (isNum(w.viewY)) state.viewY = w.viewY;
  clampCamera();
  scaleChanged();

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

// Πριν ανοίξει μια σκηνή στη θέση όσων υπάρχουν, ζητείται επιβεβαίωση.
let pendingScene = null;
function offerScene(data) {
  if (!objects.length) { if (loadScene(data)) toast('sceneOpened'); return; }
  pendingScene = data;
  $('loadModal').hidden = false;
  $('loadCancel').focus();
}

function openSceneFile(file) {
  if (!file) return;
  if (file.size > 20e6) { toast('sceneBad'); return; }
  file.text().then(openSceneText).catch(() => toast('sceneBad'));
}

function openSceneText(txt) {
  let data = null;
  try { data = JSON.parse(txt); } catch (e) { toast('sceneBad'); return; }
  offerScene(data);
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
  }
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
  document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => setLevel(b.dataset.level)));
  document.querySelectorAll('[data-level-pick]').forEach((b) => b.addEventListener('click', () => {
    setLevel(b.dataset.levelPick);
    $('levelModal').hidden = true;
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
  $('sceneOpen').addEventListener('click', () => { closeShapes(); if (physics) $('sceneFile').click(); });
  $('sceneFile').addEventListener('change', (e) => {
    openSceneFile(e.target.files[0]);
    e.target.value = '';
  });
  $('sceneLink').addEventListener('click', () => { closeShapes(); if (physics) copySceneLink(); });
  $('loadCancel').addEventListener('click', () => { pendingScene = null; $('loadModal').hidden = true; });
  $('loadConfirm').addEventListener('click', () => {
    $('loadModal').hidden = true;
    const data = pendingScene;
    pendingScene = null;
    if (data && loadScene(data)) toast('sceneOpened');
  });
  // Ένα αρχείο .physk που αφήνεται πάνω στο φύλλο ανοίγει κι αυτό.
  canvas.addEventListener('dragover', (e) => { e.preventDefault(); });
  canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f && physics) openSceneFile(f);
  });
}

async function main() {
  initHost();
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
