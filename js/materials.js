// Υλικά, με τιμές κοντά στις πραγματικές.
// density σε kg/m³, friction ο συντελεστής τριβής, restitution η αναπήδηση από 0 έως 1.
// rolling ο συντελεστής αντίστασης κύλισης, πόσο φρενάρει ένα σώμα που κυλά επειδή
// παραμορφώνεται λίγο το ίδιο και η επιφάνεια που πατά. Το λάστιχο φρενάρει πολύ, το γυαλί ελάχιστα.
// heat η ειδική θερμότητα σε J/(kg·K), πόση ενέργεια χρειάζεται ένα κιλό για να ζεσταθεί
// έναν βαθμό. Ο σίδηρος και ο χαλκός ζεσταίνονται εύκολα, το ξύλο και ο πάγος δύσκολα.
// yield είναι η πίεση σε Pa πάνω από την οποία το υλικό αλλάζει μόνιμα σχήμα. Η πλαστελίνη
// βουλιάζει εύκολα, ο σίδηρος και η πέτρα χρειάζονται τεράστια χτυπήματα. Με null το
// υλικό δεν μένει παραμορφωμένο: το λάστιχο ξαναπαίρνει το σχήμα του και το γυαλί σπάει.
// plastic λέει ότι το υλικό παραμορφώνεται στα χτυπήματα χωρίς να το ζητήσει κανείς.
// light λέει αν το φως περνά, για τον μελλοντικό κόσμο του Φωτός: pass, partial ή block.
// outline είναι το χρώμα του περιγράμματος, όταν το χρώμα του υλικού είναι πολύ ανοιχτό.
// sheet είναι το πραγματικό πάχος μιας γραμμής από αυτό το υλικό, όταν είναι πολύ πιο
// λεπτή από τη γραμμή της κηρομπογιάς, όπως ένα φύλλο χαρτί.

export const MATERIALS = [
  { id: 'wood',      density: 600,  friction: 0.4,  restitution: 0.4, rolling: 0.004, heat: 1700, yield: 1e7, light: 'block',   color: '#9a6232', tip: '#7d4d24' },
  { id: 'stone',     density: 2600, friction: 0.6,  restitution: 0.2, rolling: 0.003, heat: 800, yield: 1e8, light: 'block',   color: '#7f8287', tip: '#64676c' },
  { id: 'ice',       density: 917,  friction: 0.03, restitution: 0.1, rolling: 0.001, heat: 2100, yield: 5e6, light: 'partial', color: '#5fb3dc', tip: '#3f97c4' },
  { id: 'rubber',    density: 1100, friction: 0.9,  restitution: 0.8, rolling: 0.015, heat: 2000, yield: null, light: 'block',   color: '#d8453a', tip: '#b8322a' },
  { id: 'iron',      density: 7870, friction: 0.5,  restitution: 0.3, rolling: 0.001, heat: 450, yield: 2.5e8, light: 'block',   color: '#3d4f6b', tip: '#2b3a52' },
  { id: 'aluminium', density: 2700, friction: 0.45, restitution: 0.3, rolling: 0.0015, heat: 900, yield: 1e8, light: 'block',   color: '#a9b4c0', tip: '#8c98a6', outline: '#6f7b89' },
  { id: 'copper',    density: 8960, friction: 0.5,  restitution: 0.3, rolling: 0.0015, heat: 385, yield: 7e7, light: 'block',   color: '#d0782f', tip: '#b05f1c' },
  { id: 'cork',      density: 240,  friction: 0.5,  restitution: 0.3, rolling: 0.008, heat: 1900, yield: 1e6, light: 'block',   color: '#d6b37e', tip: '#b8945c', outline: '#a07c46' },
  { id: 'glass',     density: 2500, friction: 0.4,  restitution: 0.2, rolling: 0.001, heat: 840, yield: null, light: 'pass',    color: '#8fd1b5', tip: '#5fb894', outline: '#4f9e7d' },
  { id: 'paper',     sheet: 0.0001, density: 800,  friction: 0.4,  restitution: 0.1, rolling: 0.01, heat: 1300, yield: 2e6, light: 'partial', color: '#efe9da', tip: '#d9d0ba', outline: '#7a705c' },
  { id: 'clay',      density: 1700, friction: 0.8,  restitution: 0.05, rolling: 0.05, heat: 1500, yield: 1e5, plastic: true, light: 'block', color: '#e58fb0', tip: '#c86f94' },
];

// Το δικό μου υλικό. Ξεκινά με τιμές σαν του ξύλου και αλλάζει από τον επεξεργαστή.
export const CUSTOM = {
  id: 'custom', density: 1000, friction: 0.5, restitution: 0.5, rolling: 0.005, heat: 1000, yield: 1e7, light: 'block',
  color: '#8e5bc4', tip: '#6f3fa6', custom: true,
};

export const CUSTOM_COLORS = ['#8e5bc4', '#e05a9b', '#2f9e8f', '#e3b02f', '#4a7fd1', '#6aa84f', '#e07b39', '#555555'];

// Υγρά. Ένα κλειστό σχήμα με κηρομπογιά υγρού γίνεται λεκάνη με αυτό το υγρό.
// viscosity είναι το ιξώδες σε Pa·s, δηλαδή πόσο πηχτό είναι το υγρό.
export const LIQUIDS = [
  { id: 'water',    liquid: true, density: 1000, viscosity: 0.001, light: 'pass',    color: '#4f9fdc', tip: '#2f7fc0' },
  { id: 'seawater', liquid: true, density: 1025, viscosity: 0.0011, light: 'pass',   color: '#2f8f9f', tip: '#1f6f7f' },
  { id: 'oil',      liquid: true, density: 920,  viscosity: 0.08,  light: 'pass',    color: '#d9b23c', tip: '#b8921c' },
  { id: 'honey',    liquid: true, density: 1420, viscosity: 10,    light: 'partial', color: '#d98c1f', tip: '#b86f0f' },
];

export const CUSTOM_LIQUID = {
  id: 'customLiquid', liquid: true, density: 1200, viscosity: 0.5, light: 'pass',
  color: '#c35bb0', tip: '#a13f8f', custom: true,
};

// Αν ένα σώμα παραμορφώνεται στα χτυπήματα. Ο διακόπτης του πίνακα κερδίζει, αλλιώς
// αποφασίζει το υλικό. Οι γραμμές δεν παραμορφώνονται.
export function deforms(spec) {
  if (spec.kind !== 'poly' && spec.kind !== 'circle') return false;
  return spec.deform ?? !!(spec.mat && spec.mat.plastic);
}

export const MATERIAL_BY_ID = Object.fromEntries(
  [...MATERIALS, CUSTOM, ...LIQUIDS, CUSTOM_LIQUID].map((m) => [m.id, m]),
);

// Αντίγραφο των ιδιοτήτων ενός υλικού, που κρατά κάθε αντικείμενο. Έτσι, αν αλλάξει
// αργότερα το δικό μου υλικό, όσα έχουν ήδη ζωγραφιστεί δεν αλλάζουν.
export function snapshotMaterial(id) {
  const m = MATERIAL_BY_ID[id];
  return {
    id: m.id, liquid: !!m.liquid, density: m.density, friction: m.friction ?? 0,
    restitution: m.restitution ?? 0, rolling: m.rolling ?? 0, viscosity: m.viscosity ?? 0, heat: m.heat ?? 1000,
    yield: m.yield === undefined ? 1e7 : m.yield, plastic: !!m.plastic,
    light: m.light, color: m.color, outline: m.outline || null, sheet: m.sheet || null,
  };
}

export const VISCOSITY_MIN = 0.0005;
export const VISCOSITY_MAX = 20;

// Όρια του επεξεργαστή υλικού.
export const DENSITY_MIN = 50;
export const DENSITY_MAX = 20000;
export const FRICTION_MAX = 1.0;

// Οι άκρες του φύλλου έχουν ουδέτερο υλικό. Η τριβή συνδυάζεται με το ελάχιστο
// και η αναπήδηση με το μέγιστο, οπότε κυριαρχεί το υλικό του σώματος.
// Οι τοίχοι έχουν ουδέτερο υλικό.
export const EDGE = { friction: 0.6, restitution: 0.0, rolling: 0.004 };

// Υλικά του δαπέδου. Αλλάζουν πόσο γλιστρούν τα σώματα και πόσο γρήγορα σταματά
// ό,τι κυλά. Η αναπήδηση μένει μηδέν, ώστε να κυριαρχεί του σώματος.
// color είναι το χρώμα της γραμμής του εδάφους και fill το χρώμα κάτω από αυτή.
export const GROUNDS = [
  { id: 'groundWood',   friction: 0.5,  rolling: 0.004, color: '#8a6a45', fill: 'rgba(160,130,90,0.10)' },
  { id: 'groundTile',   friction: 0.4,  rolling: 0.002, color: '#7d848c', fill: 'rgba(140,150,160,0.10)' },
  { id: 'groundCarpet', friction: 0.8,  rolling: 0.04,  color: '#a2453c', fill: 'rgba(170,80,70,0.10)' },
  { id: 'groundGrass',  friction: 0.6,  rolling: 0.08,  color: '#4f8a3a', fill: 'rgba(90,150,70,0.12)' },
  { id: 'groundSand',   friction: 0.7,  rolling: 0.15,  color: '#c09a50', fill: 'rgba(215,180,110,0.18)' },
  { id: 'groundIce',    friction: 0.03, rolling: 0.001, color: '#4f9fcf', fill: 'rgba(120,190,230,0.14)' },
  { id: 'groundCustom', friction: 0.5,  rolling: 0.01,  color: '#7a5bc4', fill: 'rgba(140,100,200,0.10)', custom: true },
];
export const ROLLING_MIN = 0.0005;
export const ROLLING_MAX = 0.3;

// Μέγεθος κόσμου, δηλαδή πόσα μέτρα πλάτος έχει το φύλλο. Η αρχική τιμή είναι η αυλή.
export const WORLD_STOPS = [
  { key: 'scaleDesk', width: 1.5, thickness: 0.01 },
  { key: 'scaleClass', width: 5, thickness: 0.03 },
  { key: 'scaleYard', width: 10, thickness: 0.05 },
  { key: 'scaleField', width: 50, thickness: 0.25 },
];
export const WORLD_WIDTH_M = 10;
export const WORLD_MIN_M = 1.5;
export const WORLD_MAX_M = 50;

// Κάθε αντικείμενο είναι επίπεδο κομμάτι, με πάχος που ακολουθεί το μέγεθος του κόσμου.
export function thicknessFor(worldWidth) {
  const s = WORLD_STOPS;
  if (worldWidth <= s[0].width) return s[0].thickness;
  if (worldWidth >= s[s.length - 1].width) return s[s.length - 1].thickness;
  for (let i = 1; i < s.length; i++) {
    if (worldWidth <= s[i].width) {
      const f = Math.log(worldWidth / s[i - 1].width) / Math.log(s[i].width / s[i - 1].width);
      return Math.exp(Math.log(s[i - 1].thickness) + f * Math.log(s[i].thickness / s[i - 1].thickness));
    }
  }
  return 0.05;
}

export const GRAVITY = 9.81;

// Βαρύτητα σε m/s², για τη Γη και για άλλα σώματα του ηλιακού συστήματος.
export const GRAVITIES = [
  { id: 'gEarth', g: 9.81 },
  { id: 'gMoon', g: 1.62 },
  { id: 'gMars', g: 3.71 },
  { id: 'gJupiter', g: 24.79 },
  { id: 'gNone', g: 0 },
  { id: 'gCustom', g: 9.81, angle: 0, custom: true },
];
export const GRAVITY_MAX = 30;

// Πυκνότητα του αέρα σε kg/m³. Ο αραιός αέρας είναι σαν στην κορυφή ενός πολύ ψηλού βουνού.
export const AIRS = [
  { id: 'airNone', density: 0 },
  { id: 'airThin', density: 0.6 },
  { id: 'airNormal', density: 1.225 },
  { id: 'airThick', density: 5 },
];

// Ο άνεμος σε m/s, με λέξεις για την ένταση.
export const WIND_MAX = 30;
export const WIND_WORDS = [
  { max: 0.5, key: 'windNone' },
  { max: 5, key: 'windBreeze' },
  { max: 12, key: 'windStrong' },
  { max: Infinity, key: 'windStorm' },
];

// Ταχύτητα του χρόνου, πόσες φορές πιο γρήγορα από την πραγματικότητα.
export const TIME_STOPS = [
  { v: 0.1, key: 'timeVerySlow' },
  { v: 0.3, key: 'timeSlow' },
  { v: 1, key: 'timeNormal' },
  { v: 3, key: 'timeFast' },
  { v: 10, key: 'timeVeryFast' },
];
export const TIME_MIN = 0.1;
export const TIME_MAX = 10;
export const AIR_DENSITY = 1.225;
export const DRAG_COEFFICIENT = 1.0;
