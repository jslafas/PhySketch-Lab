// Ξενάγηση και οδηγός, ξεχωριστά για κάθε τάξη.
//
// Η ξενάγηση δείχνει ένα ένα τα μέρη της εφαρμογής και λέει τι κάνει το καθένα. Το παιδί
// δεν χρειάζεται να πατήσει τίποτα εκτός από το Επόμενο, και η εφαρμογή από κάτω δεν
// πατιέται όσο κρατά. Ο οδηγός ζητά από το παιδί να κάνει μικρά πειράματα. Κάθε βήμα
// δείχνει πού να πατήσει και προχωρά μόνο του όταν γίνει αυτό που ζητήθηκε. Και στα δύο
// υπάρχει η Παράλειψη όλων, και κάθε βήμα παραλείπεται μόνο του, με το Επόμενο στην
// ξενάγηση και με την Παράλειψη βήματος στον οδηγό.
//
// Τα βήματα που δεν ταιριάζουν στην τάξη δεν φαίνονται. Στην ξενάγηση αυτό γίνεται μόνο
// του, γιατί ένα κουμπί που η τάξη δεν έχει είναι κρυμμένο. Στον οδηγό κάθε βήμα λέει σε
// ποιες τάξεις ανήκει. Ένα κείμενο μπορεί να έχει δική του εκδοχή για μια τάξη, με το
// κλειδί tour_crayon_small, και αλλιώς ισχύει το tour_crayon.
import { t, lang } from './i18n.js';

let api = null;
let run = null;
const $ = (id) => document.getElementById(id);
const ALL = ['small', 'middle', 'big'];
const NOT_SMALL = ['middle', 'big'];
const BIG = ['big'];

// Βοηθοί για τα βήματα.
const isLiq = (o) => o.spec.kind === 'liquid';
const movable = (o) => !o.spec.fixed && !isLiq(o);
const fixedSolid = (o) => o.spec.fixed && !isLiq(o);
const count = (f) => api.objects.filter(f).length;
const sectionOf = (sel) => () => document.querySelector(sel)?.closest('section');
const toolOr = (tool, then = null) => () => (api.state.tool !== tool ? `[data-tool="${tool}"]` : then);
// Ένας στόχος μέσα στις Ρυθμίσεις. Πρώτα δείχνει το κουμπί τους, μετά την καρτέλα και
// τέλος την ίδια τη ρύθμιση.
const inSettings = (tab, sel) => () => {
  if ($('settings').hidden) return '#settingsBtn';
  if ($('settings').dataset.tab !== tab) return `[data-settings-tab="${tab}"]`;
  return document.querySelector(sel)?.closest('section') || sel;
};
// Ένας στόχος μέσα στον πίνακα ενός σώματος. Πρώτα το Βελάκι, μετά η καρτέλα.
const inObject = (tab, sel) => () => {
  if (!api.panelObj()) return api.state.tool !== 'select' ? '[data-tool="select"]' : null;
  if (api.objTab() !== tab) return `[data-obj-tab="${tab}"]`;
  return sel;
};

// Η ξενάγηση. Τα βήματα με settings ανοίγουν τις Ρυθμίσεις στην καρτέλα τους.
const TOUR = [
  { id: 'welcome' },
  { id: 'crayon', target: '[data-tool="crayon"]' },
  { id: 'line', target: '[data-tool="line"]' },
  { id: 'shapes', target: '#shapesBtn' },
  { id: 'join', target: '#joinBtn' },
  { id: 'predict', target: '[data-tool="predict"]' },
  { id: 'select', target: '[data-tool="select"]' },
  { id: 'hand', target: '[data-tool="hand"]' },
  { id: 'eraser', target: '[data-tool="eraser"]' },
  { id: 'undo', target: '.tool-row' },
  { id: 'twin', target: '#twinBtn' },
  { id: 'scene', target: '#sceneBtn' },
  { id: 'kinds', target: '.kind-tabs' },
  { id: 'crayons', target: '#crayons' },
  { id: 'fixed', target: '.fixed-toggle' },
  { id: 'play', target: '#playBtn' },
  { id: 'reset', target: '#resetBtn' },
  { id: 'step', target: '#stepBtn' },
  { id: 'extremes', target: '#extremeBtn' },
  { id: 'settings', target: '#settingsBtn' },
  { id: 'level', target: sectionOf('#levelChoices'), settings: 'general' },
  { id: 'guide', target: '#guideSection', settings: 'general' },
  { id: 'scale', target: sectionOf('#worldSize'), settings: 'general' },
  { id: 'timeFlow', target: sectionOf('.time-chips'), settings: 'general' },
  { id: 'timeSpeed', target: sectionOf('#timeSpeed'), settings: 'general' },
  { id: 'panSliders', target: sectionOf('#panSlidersBtn'), settings: 'general' },
  { id: 'log', target: sectionOf('#logSummary'), settings: 'general' },
  { id: 'gravity', target: sectionOf('#gravityChoices'), settings: 'world' },
  { id: 'losses', target: sectionOf('#lossesBtn'), settings: 'world' },
  { id: 'air', target: sectionOf('#airChoices'), settings: 'world' },
  { id: 'wind', target: sectionOf('#windSpeed'), settings: 'world' },
  { id: 'walls', target: '#wallsWrap', settings: 'world' },
  { id: 'ground', target: sectionOf('#groundChoices'), settings: 'world' },
  { id: 'instruments', target: sectionOf('#stopwatchBtn'), settings: 'instruments' },
  { id: 'object' },
  { id: 'lang', target: '.lang' },
  { id: 'end' },
];

// Ο οδηγός. Το done ελέγχεται συνέχεια και παίρνει τη φωτογραφία της αρχής του βήματος,
// ώστε να μετρά μόνο ό,τι έγινε μέσα στο βήμα. Το on είναι κουμπιά που, όταν πατηθούν,
// τελειώνουν το βήμα. Ένα βήμα χωρίς done και on προχωρά με το Επόμενο.
const TUTORIAL = [
  { id: 'hello', levels: ALL },
  { id: 'draw', levels: ALL, target: toolOr('crayon'), done: (s) => count(movable) > s.mov },
  { id: 'play', levels: ALL, target: '#playBtn', done: () => api.state.sim === 'running' },
  { id: 'reset', levels: ALL, target: '#resetBtn', done: () => api.state.sim === 'edit' },
  { id: 'ramp', levels: ALL, target: () => (api.state.fixed ? toolOr('crayon')() : '.fixed-toggle [data-fixed="true"]'), done: (s) => count(fixedSolid) > s.fix },
  { id: 'ball', levels: ALL, target: () => (api.state.fixed ? '.fixed-toggle [data-fixed="false"]' : toolOr('crayon')()), done: (s) => count(movable) > s.mov },
  { id: 'predict', levels: ALL, target: toolOr('predict'), done: (s) => api.state.predictions.length > s.preds },
  { id: 'test', levels: ALL, target: '#playBtn', done: () => api.state.sim === 'running' },
  { id: 'reflect', levels: ALL, target: () => (!$('reflectBar').hidden ? '#reflectBar' : api.state.sim !== 'edit' ? '#resetBtn' : null), on: '#reflectYes, #reflectNo' },
  { id: 'hand', levels: ALL, target: () => (api.state.tool !== 'hand' ? '[data-tool="hand"]' : null), done: (s) => !!(api.physics() && api.physics().grab) || (api.state.tool === 'hand' && api.undoCount() > s.undo && api.lastUndo() === 'move') },
  { id: 'glass', levels: ALL, target: () => (api.state.tool === 'shape' && api.state.shape === 'glass' ? null : '#shapesBtn'), done: (s) => api.state.shape === 'glass' && api.objects.length > s.n },
  { id: 'liquid', levels: ALL, target: () => (api.state.kind !== 'liquid' ? '[data-kind="liquid"]' : toolOr('crayon')()), done: (s) => count(isLiq) > s.liq },
  { id: 'solidsBack', levels: ALL, target: '[data-kind="solid"]', done: () => api.state.kind === 'solid' },
  { id: 'balance', levels: ['small'], target: () => (api.state.tool === 'shape' && api.state.shape === 'balance' ? null : '#shapesBtn'), done: (s) => api.state.shape === 'balance' && api.objects.length > s.n },
  { id: 'scaleShape', levels: NOT_SMALL, target: () => (api.state.tool === 'shape' && api.state.shape === 'scale' ? null : '#shapesBtn'), done: (s) => api.state.shape === 'scale' && api.objects.length > s.n },
  { id: 'weigh', levels: ALL, target: () => (api.state.tool !== 'crayon' ? '[data-tool="crayon"]' : '#playBtn'), done: (s) => count(movable) > s.mov && api.state.sim === 'running' },
  { id: 'select', levels: ALL, target: () => (api.state.sim !== 'edit' ? '#resetBtn' : toolOr('select')()), done: () => !!api.panelObj() },
  { id: 'material', levels: ALL, target: inObject('props', '#objMaterials'), on: '#objMaterials button' },
  { id: 'density', levels: BIG, target: inObject('props', '#objDensitySection'), on: '#objDensity' },
  { id: 'forces', levels: ALL, target: inObject('watch', '#objForces'), done: () => !!(api.panelObj() && api.panelObj().spec.showForces) },
  { id: 'trail', levels: ALL, target: inObject('watch', '#objTrail'), done: () => !!(api.panelObj() && api.panelObj().spec.showTrail) },
  { id: 'measure', levels: BIG, target: inObject('watch', '#objMeasure'), done: () => api.objects.some((o) => o.spec.showMeasure) },
  { id: 'watchRun', levels: ALL, target: '#playBtn', done: () => api.state.sim === 'running' },
  { id: 'join', levels: NOT_SMALL, target: () => (api.state.sim !== 'edit' ? '#resetBtn' : api.state.tool !== 'join' ? '#joinBtn' : null), done: (s) => api.joints.length > s.joints },
  { id: 'gravity', levels: NOT_SMALL, target: () => (api.state.gravityId !== 'gMoon' ? inSettings('world', '#gravityChoices')() : '#playBtn'), done: () => api.state.gravityId === 'gMoon' && api.state.sim === 'running' },
  { id: 'earth', levels: NOT_SMALL, target: inSettings('world', '#gravityChoices'), done: () => api.state.gravityId === 'gEarth' },
  { id: 'stopwatch', levels: NOT_SMALL, target: inSettings('instruments', '#stopwatchBtn'), done: () => api.state.stopwatch },
  { id: 'energy', levels: BIG, target: inSettings('instruments', '#energyBtn'), done: () => api.state.energy },
  { id: 'extremes', levels: NOT_SMALL, target: () => (!api.state.extremes ? '#extremeBtn' : '#playBtn'), done: () => api.state.extremes && api.state.sim === 'paused' },
  { id: 'extremesOff', levels: NOT_SMALL, target: '#extremeBtn', done: () => !api.state.extremes },
  { id: 'losses', levels: BIG, target: inSettings('world', '#lossesBtn'), done: (s) => { if (!api.state.losses) s.off = true; return !!s.off && api.state.losses; } },
  { id: 'twin', levels: NOT_SMALL, target: () => (api.state.sim !== 'edit' ? '#resetBtn' : '#twinBtn'), done: () => !!api.state.twin },
  { id: 'twinTry', levels: NOT_SMALL, target: '#playBtn', done: () => !!api.state.twin && api.state.sim === 'running' },
  { id: 'twinOff', levels: NOT_SMALL, target: () => (api.state.sim !== 'edit' ? '#resetBtn' : '#twinBtn'), done: () => !api.state.twin },
  { id: 'eraser', levels: ALL, target: () => (api.state.sim !== 'edit' ? '#resetBtn' : toolOr('eraser')()), done: (s) => api.state.tool === 'eraser' && api.objects.length < s.n },
  { id: 'undo', levels: ALL, target: '#undoBtn', on: '#undoBtn' },
  { id: 'examples', levels: ALL, target: () => ($('sceneMenu').hidden ? '#sceneBtn' : '#sceneExamples'), done: () => !$('examplesModal').hidden },
  { id: 'done', levels: ALL },
];

function snapshot() {
  return {
    n: api.objects.length,
    mov: count(movable),
    fix: count(fixedSolid),
    liq: count(isLiq),
    joints: api.joints.length,
    preds: api.state.predictions.length,
    undo: api.undoCount(),
  };
}

// Το κείμενο ενός βήματος, με την εκδοχή της τάξης αν υπάρχει.
function textOf(kind, id) {
  const base = `${kind === 'tour' ? 'tour' : 'tut'}_${id}`;
  const own = `${base}_${api.state.level}`;
  const s = t(own);
  return s !== own ? s : t(base);
}

function resolve(target) {
  let x = typeof target === 'function' ? target() : target;
  if (typeof x === 'string') x = document.querySelector(x);
  return x || null;
}

const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

// Αν ένα στοιχείο υπάρχει σε αυτή την τάξη, ακόμη κι όταν οι Ρυθμίσεις είναι κλειστές.
function inLevel(el) {
  if (!el) return false;
  const level = api.state.level;
  for (let x = el; x && x !== document.body; x = x.parentElement) {
    if (x.hidden && x.id !== 'settings') return false;
    const c = x.classList;
    if (c.contains('only-small') && level !== 'small') return false;
    if (c.contains('not-small') && level === 'small') return false;
    if (c.contains('only-big') && level !== 'big') return false;
  }
  return true;
}
const stepShown = (s) => !s.target || (s.settings ? inLevel(resolve(s.target)) : visible(resolve(s.target)));

// Το DOM της ξενάγησης φτιάχνεται μία φορά.
let block, dim, ring, card, countEl, barEl, textEl, skipAllBtn, backBtn, nextBtn;
function buildUi() {
  block = document.createElement('div');
  block.className = 'guide-block';
  block.hidden = true;
  dim = document.createElement('div');
  dim.className = 'guide-dim';
  dim.hidden = true;
  ring = document.createElement('div');
  ring.className = 'guide-ring';
  ring.hidden = true;
  card = document.createElement('section');
  card.className = 'guide-card';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = `
    <div class="guide-top"><p class="guide-count"></p><span class="guide-bar"><span></span></span></div>
    <p class="guide-text"></p>
    <div class="guide-actions">
      <button type="button" class="guide-skip-all"></button>
      <button type="button" class="guide-back"></button>
      <button type="button" class="guide-next"></button>
    </div>`;
  countEl = card.querySelector('.guide-count');
  barEl = card.querySelector('.guide-bar span');
  textEl = card.querySelector('.guide-text');
  skipAllBtn = card.querySelector('.guide-skip-all');
  backBtn = card.querySelector('.guide-back');
  nextBtn = card.querySelector('.guide-next');
  skipAllBtn.addEventListener('click', () => finish());
  backBtn.addEventListener('click', () => go(-1));
  nextBtn.addEventListener('click', () => go(1));
  document.body.append(block, dim, ring, card);
}

export function initGuide(a) {
  api = a;
  buildUi();
  // Ένα πάτημα σε ένα από τα κουμπιά του βήματος το τελειώνει.
  const hit = (e) => {
    if (!run || run.kind !== 'tutorial' || card.contains(e.target)) return;
    const step = run.steps[run.i];
    if (step.on && e.target.closest && e.target.closest(step.on)) run.hit = true;
  };
  document.addEventListener('click', hit, true);
  document.addEventListener('input', hit, true);
  // Όσο η εστίαση είναι στην κάρτα, το κενό και το Enter πατούν τα κουμπιά της και όχι
  // την Έναρξη, και το Esc κλείνει την ξενάγηση.
  window.addEventListener('keydown', (e) => {
    if (!run || !card.contains(e.target)) return;
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
    e.stopPropagation();
  }, true);
  window.addEventListener('resize', () => { if (run) place(); });
  $('tourBtn').addEventListener('click', () => start('tour'));
  $('tutorialBtn').addEventListener('click', () => start('tutorial'));
  $('offerTour').addEventListener('click', () => { $('guideOffer').hidden = true; start('tour'); });
  $('offerTutorial').addEventListener('click', () => { $('guideOffer').hidden = true; start('tutorial'); });
  $('offerLater').addEventListener('click', () => { $('guideOffer').hidden = true; });
}

// Την πρώτη φορά σε κάθε τάξη η εφαρμογή ρωτά αν θέλει κανείς ξενάγηση ή οδηγό.
export function offerGuide() {
  const key = `physketch.guideOffered.${api.state.level}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch (e) { return; }
  if (run || [...document.querySelectorAll('.modal')].some((m) => !m.hidden)) return;
  $('guideOffer').hidden = false;
  $('offerTour').focus();
}

export function guideActive() { return !!run; }

export function start(kind) {
  if (run) finish();
  api.closeAll();
  const level = api.state.level;
  const steps = kind === 'tour' ? TOUR : TUTORIAL.filter((s) => s.levels.includes(level));
  run = { kind, steps, i: -1, snap: null, hit: false, good: 0, settingsOpened: false, timer: 0, lang: lang() };
  document.body.classList.add('guiding', `guiding-${kind}`);
  card.classList.toggle('tour', kind === 'tour');
  card.setAttribute('aria-label', t(kind === 'tour' ? 'tourName' : 'tutorialName'));
  show(0, 1);
  run.timer = setInterval(tick, 200);
}

function finish() {
  if (!run) return;
  clearInterval(run.timer);
  clearTimeout(run.goodTimer);
  if (run.settingsOpened) api.setSettingsOpen(false);
  run = null;
  block.hidden = true;
  dim.hidden = true;
  ring.hidden = true;
  card.hidden = true;
  document.body.classList.remove('guiding', 'guiding-tour', 'guiding-tutorial');
}

function go(dir) {
  if (!run) return;
  if (dir > 0 && run.i >= run.steps.length - 1) { finish(); return; }
  show(run.i + dir, dir);
}

// Δείχνει το βήμα i. Στην ξενάγηση ένα βήμα που ο στόχος του δεν φαίνεται σε αυτή την
// τάξη προσπερνιέται, προς την κατεύθυνση που πηγαίνει το παιδί.
function show(i, dir) {
  const steps = run.steps;
  while (i >= 0 && i < steps.length) {
    const step = steps[i];
    if (run.kind === 'tour') {
      if (step.settings) {
        if ($('settings').hidden) { api.setSettingsOpen(true); run.settingsOpened = true; }
        api.setSettingsTab(step.settings);
      } else if (run.settingsOpened) {
        api.setSettingsOpen(false);
        run.settingsOpened = false;
      }
      if (step.target) {
        const el = resolve(step.target);
        if (!visible(el)) { i += dir; continue; }
        el.scrollIntoView({ block: 'nearest' });
      }
    }
    break;
  }
  if (i < 0) i = 0;
  if (i >= steps.length) { finish(); return; }
  run.i = i;
  run.snap = snapshot();
  run.hit = false;
  card.classList.remove('good');
  render();
  card.hidden = false;
  block.hidden = run.kind !== 'tour';
  dim.hidden = run.kind !== 'tour';
  place();
  if (run.kind === 'tour') nextBtn.focus({ preventScroll: true });
}

// Οι αριθμοί του βήματος μετρούν μόνο τα βήματα που φαίνονται σε αυτή την τάξη.
function shownSteps() {
  if (run.kind !== 'tour') return { at: run.i + 1, of: run.steps.length };
  let at = 0, of = 0;
  run.steps.forEach((s, j) => {
    if (!stepShown(s)) return;
    of++;
    if (j <= run.i) at++;
  });
  return { at, of };
}

function render() {
  const step = run.steps[run.i];
  const { at, of } = shownSteps();
  countEl.textContent = t('guideStepOf', { n: at, m: of });
  barEl.style.width = `${(100 * at) / of}%`;
  textEl.textContent = textOf(run.kind, step.id);
  skipAllBtn.textContent = t('guideSkipAll');
  const last = run.i === run.steps.length - 1;
  const task = run.kind === 'tutorial' && (step.done || step.on);
  backBtn.hidden = run.kind !== 'tour' || run.i === 0;
  backBtn.textContent = t('guideBack');
  nextBtn.textContent = t(last ? 'guideEnd' : task ? 'guideSkipStep' : run.i === 0 ? 'guideBegin' : 'guideNext');
  nextBtn.classList.toggle('quiet', !!task);
  run.lang = lang();
}

// Ο δακτύλιος πάει γύρω από τον στόχο και η κάρτα δίπλα του, όπου χωρά.
function place() {
  const step = run.steps[run.i];
  const el = step.target ? resolve(step.target) : null;
  const vw = window.innerWidth, vh = window.innerHeight, m = 16, gap = 14;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let r = visible(el) ? el.getBoundingClientRect() : null;
  // Ένας στόχος σχεδόν όσο η οθόνη δεν χρειάζεται δακτύλιο.
  if (r && r.width * r.height > 0.6 * vw * vh) r = null;
  if (!r) {
    ring.hidden = true;
    dim.style.clipPath = '';
    card.style.left = `${Math.round((vw - cw) / 2)}px`;
    card.style.top = `${Math.round(Math.max(m, (vh - ch) / 2))}px`;
    return;
  }
  const pad = 6;
  ring.hidden = false;
  ring.classList.toggle('soft', run.kind !== 'tour');
  const L = r.left - pad, T = r.top - pad, R = r.right + pad, B = r.bottom + pad;
  Object.assign(ring.style, { left: `${L}px`, top: `${T}px`, width: `${R - L}px`, height: `${B - T}px` });
  // Η σκιά της ξενάγησης έχει μια τρύπα εκεί που είναι ο στόχος.
  dim.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${L}px ${T}px, ${R}px ${T}px, ${R}px ${B}px, ${L}px ${B}px, ${L}px ${T}px)`;
  const clampX = (x) => Math.min(Math.max(m, x), vw - cw - m);
  const clampY = (y) => Math.min(Math.max(m, y), vh - ch - m);
  let x, y;
  if (vw < 600) {
    // Στο κινητό η κάρτα πιάνει όλο το πλάτος και μένει στο φύλλο, ανάμεσα στα κουμπιά
    // του χρόνου πάνω και στα εργαλεία κάτω, στη μεριά που δεν είναι ο στόχος.
    const ctl = document.querySelector('.controls')?.getBoundingClientRect();
    const tools = document.querySelector('.tools')?.getBoundingClientRect();
    const zTop = ctl && ctl.bottom < vh / 2 ? ctl.bottom + 8 : m;
    const zBot = tools && tools.top > vh / 2 ? tools.top - 8 : vh - m;
    const low = (r.top + r.bottom) / 2 > (zTop + zBot) / 2;
    x = (vw - cw) / 2;
    y = low ? zTop : zBot - ch;
    if (y < r.bottom + gap && y + ch > r.top - gap) y = low ? r.top - gap - ch : r.bottom + gap;
  } else if (r.right + gap + cw + m <= vw) { x = r.right + gap; y = r.top + r.height / 2 - ch / 2; }
  else if (r.left - gap - cw >= m) { x = r.left - gap - cw; y = r.top + r.height / 2 - ch / 2; }
  else if (r.bottom + gap + ch + m <= vh) { x = r.left + r.width / 2 - cw / 2; y = r.bottom + gap; }
  else { x = r.left + r.width / 2 - cw / 2; y = r.top - gap - ch; }
  card.style.left = `${Math.round(clampX(x))}px`;
  card.style.top = `${Math.round(clampY(y))}px`;
}

// Κάθε λίγο ο στόχος ξαναβρίσκεται, γιατί αλλάζει με αυτό που κάνει το παιδί, και στον
// οδηγό ελέγχεται αν έγινε αυτό που ζητήθηκε.
function tick() {
  if (!run) return;
  if (card.classList.contains('good')) return;
  if (run.lang !== lang()) render();
  place();
  if (run.kind !== 'tutorial') return;
  const step = run.steps[run.i];
  let done = false;
  try { done = run.hit || (step.done ? step.done(run.snap) : false); } catch (e) { done = false; }
  if (!done) return;
  // Μια μικρή επιβράβευση και μετά το επόμενο βήμα.
  card.classList.add('good');
  textEl.textContent = t(`guideGood${run.good++ % 3}`);
  ring.hidden = true;
  run.goodTimer = setTimeout(() => { if (run) go(1); }, 1100);
}
