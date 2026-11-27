// Ροή των υγρών
//
// Ένα υγρό δεν μένει εκεί που ζωγραφίστηκε. Πέφτει, κυλά προς τα κάτω και γεμίζει
// το δοχείο που θα βρει, μέχρι τη στάθμη που αντιστοιχεί στην ποσότητά του. Τοιχώματα
// είναι τα ακίνητα σώματα, το δάπεδο και οι τοίχοι. Ό,τι δεν χωρά ξεχειλίζει και
// χάνεται, όπως και το υγρό που πέφτει στο ανοιχτό δάπεδο, γιατί εκεί θα απλωνόταν
// χωρίς τέλος.
//
// Ο υπολογισμός γίνεται μία φορά, σε ένα πλέγμα στραμμένο κατά τη βαρύτητα. Το
// αποτέλεσμα είναι μια λεκάνη, δηλαδή ορθογώνια κομμάτια χώρου, το καθένα με το ύψος
// της στάθμης από το οποίο αρχίζει να γεμίζει. Από αυτά βγαίνει γρήγορα, σε κάθε βήμα,
// η στάθμη για όση ποσότητα υγρού και όσο βυθισμένο όγκο σωμάτων έχει μέσα της.
// Έτσι η στάθμη ανεβαίνει όταν μπαίνει ένα σώμα, όπως στο πείραμα του Αρχιμήδη.
//
// Μέσα στο πλέγμα, u είναι η οριζόντια απόσταση και w το βάθος κατά τη βαρύτητα.
// Το ύψος h είναι το αντίθετο του βάθους.

import { pointInPolygon, signedArea } from './geometry.js';

// Πόσα κελιά έχει η μεγαλύτερη πλευρά του πλέγματος, και πόσο μεγαλώνει η περιοχή
// γύρω από το σχέδιο σε κάθε δοκιμή, όταν το υγρό ξεφεύγει από αυτήν.
const TRIES = [{ k: 1.5, cells: 260 }, { k: 6, cells: 400 }, { k: 24, cells: 560 }];
const OPEN = -2;
// Υγρό που κύλησε πάνω στο ανοιχτό δάπεδο ως την άκρη του πλέγματος. Χάνεται, όσο μεγάλο
// κι αν γίνει το πλέγμα, γιατί το δάπεδο συνεχίζει χωρίς τέλος.
const LOST = -3;

// Πόσο σπρώχνει την επιφάνεια ένα σώμα που κινείται, και πόσο νιώθει ένα σώμα τα κύματα.
export const WAVE_PUSH = 0.06;
export const WAVE_FEEL = 0.5;

export function gravityFrame(g) {
  const m = Math.hypot(g.x, g.y);
  if (m < 1e-9) return null;
  const gx = g.x / m, gy = g.y / m;
  return { gx, gy, rx: gy, ry: -gx };
}

export const toU = (f, x, y) => x * f.rx + y * f.ry;
export const toW = (f, x, y) => x * f.gx + y * f.gy;
export const fromUW = (f, u, w) => [u * f.rx + w * f.gx, u * f.ry + w * f.gy];

class Heap {
  constructor() { this.k = []; this.v = []; this.topKey = 0; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p];
      i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const topK = k[0], topV = v[0];
    const lk = k.pop(), lv = v.pop();
    const n = k.length;
    if (n) {
      let i = 0;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c];
        i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    this.topKey = topK;
    return topV;
  }
}

// Πόσος χώρος της λεκάνης βρίσκεται κάτω από τη στάθμη S.
export function poolArea(pool, S) {
  let a = 0;
  for (const b of pool.blocks) {
    if (b.key >= S || S <= b.h0) continue;
    a += (b.u1 - b.u0) * (Math.min(S, b.h1) - b.h0);
  }
  return a;
}

// Η στάθμη στην οποία ο χώρος κάτω από αυτήν είναι V.
export function poolLevel(pool, V) {
  if (V <= 0) return pool.Smin;
  if (V >= pool.cap) return pool.Smax;
  let lo = pool.Smin, hi = pool.Smax;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (poolArea(pool, m) < V) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

// Τα κομμάτια του υγρού στη σημερινή στάθμη, ως κυρτά τετράπλευρα στον κόσμο.
export function poolQuads(pool) {
  const f = pool.frame, S = pool.S, sh = pool.shift || 0;
  const out = [];
  for (const b of pool.blocks) {
    if (b.key >= S || S <= b.h0) continue;
    const top = Math.min(S, b.h1);
    const w0 = -(b.h0 + sh), w1 = -(top + sh);
    out.push([fromUW(f, b.u0, w0), fromUW(f, b.u1, w0), fromUW(f, b.u1, w1), fromUW(f, b.u0, w1)]);
  }
  return out;
}

// Τα κομμάτια της επιφάνειας, ως διαστήματα u στο ύψος της στάθμης.
export function poolSurface(pool) {
  const S = pool.S;
  const spans = [];
  for (const b of pool.blocks) {
    if (b.key >= S || S <= b.h0 || S >= b.h1) continue;
    spans.push([b.u0, b.u1]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], s[1]);
    else out.push(s.slice());
  }
  return out;
}

// Για τη σχεδίαση. Τα κομμάτια του υγρού είναι ορθογώνια του πλέγματος, και τα
// στερεά έχουν φουσκώσει λίγο για τον υπολογισμό, οπότε δίπλα σε έναν λοξό τοίχο
// θα έμεναν λευκά σκαλοπάτια. Κάθε κομμάτι που ακουμπά στερεό έχει και τα όρια που
// φτάνουν ως την πραγματική επιφάνεια του στερεού: dl0 και dr0 στον πάτο του, που
// είναι στο ύψος dhL αριστερά και dhR δεξιά, και dl1 και dr1 στην κορυφή του, h1.
// Ανάμεσα η πλευρά είναι ευθεία, με την κλίση του τοίχου. Η στάθμη και η άνωση
// υπολογίζονται πάντα από τα ορθογώνια.
export function blockBottom(b, right) {
  return (right ? b.dhR : b.dhL) ?? b.h0;
}

export function blockSide(b, h, right) {
  const hb = blockBottom(b, right);
  const a = right ? (b.dr0 ?? b.u1) : (b.dl0 ?? b.u0);
  const c = right ? (b.dr1 ?? b.u1) : (b.dl1 ?? b.u0);
  const t = b.h1 > hb ? Math.min(Math.max((h - hb) / (b.h1 - hb), 0), 1) : 0;
  return a + (c - a) * t;
}

// Τα κομμάτια της επιφάνειας για τη σχεδίαση, ως τα τοιχώματα.
export function poolDrawSurface(pool) {
  const S = pool.S;
  const spans = [];
  for (const b of pool.blocks) {
    if (b.key >= S || S <= b.h0 || S >= b.h1) continue;
    spans.push([blockSide(b, S, false), blockSide(b, S, true)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], s[1]);
    else out.push(s.slice());
  }
  return out;
}

export function poolContains(pool, x, y) {
  const f = pool.frame;
  const u = toU(f, x, y), h = -toW(f, x, y) - (pool.shift || 0);
  for (const b of pool.blocks) {
    if (b.key >= pool.S || pool.S <= b.h0) continue;
    if (u >= b.u0 && u <= b.u1 && h >= b.h0 && h <= Math.min(pool.S, b.h1)) return true;
  }
  return false;
}

// Χύνει ένα υγρό που ζωγραφίστηκε με περίγραμμα outline και εμβαδόν area, σε μέτρα.
// Το scene έχει τη βαρύτητα, το δάπεδο, τους τοίχους, τα κομμάτια των ακίνητων
// σωμάτων και τις λεκάνες που χύθηκαν πριν, πάνω στις οποίες μπορεί να καθίσει.
// Επιστρέφει τις λεκάνες που γέμισε και πόσο υγρό χάθηκε.
export function pourLiquid(outline, area, scene) {
  const f = gravityFrame(scene.gravity);
  if (!f) return { pools: [], lost: 0, kept: 0 };
  for (let t = 0; t < TRIES.length; t++) {
    const r = attempt(outline, area, scene, f, TRIES[t], t === TRIES.length - 1);
    if (r) return r;
  }
  return { pools: [], lost: area, kept: 0 };
}

// Το σχήμα από το οποίο χύνεται το υγρό είναι ένα πολύγωνο, ή μια λίστα από πολύγωνα
// όταν το υγρό ξαναχύνεται από εκεί όπου είχε ήδη κατακαθίσει.
function attempt(outline, area, scene, f, { k, cells }, last) {
  const polys = Array.isArray(outline[0][0]) ? outline : [outline];
  const ous = polys.map((poly) => poly.map(([x, y]) => [toU(f, x, y), toW(f, x, y)]));
  let du0 = Infinity, du1 = -Infinity, dw0 = Infinity, dw1 = -Infinity;
  for (const ou of ous) {
    for (const [u, w] of ou) {
      if (u < du0) du0 = u; if (u > du1) du1 = u;
      if (w < dw0) dw0 = w; if (w > dw1) dw1 = w;
    }
  }
  const s = Math.max(du1 - du0, dw1 - dw0, 1e-3);
  let U0 = du0 - k * s, U1 = du1 + k * s;
  const W0 = dw0 - 0.05 * s;
  let W1 = dw1 + 2 * k * s;
  // Το πλέγμα απλώνεται ώστε να χωρά ολόκληρα τα ακίνητα σώματα κοντά στο σχέδιο και
  // κάτω από αυτό, δηλαδή το δοχείο και ένα δοχείο δίπλα του που θα μαζέψει ό,τι
  // ξεχειλίσει, αλλά όχι πέρα από 8 φορές το μέγεθος του σχεδίου προς κάθε μεριά.
  const cu = (du0 + du1) / 2, reach = Math.max(8 * s, k * s + s / 2);
  for (const parts of scene.bodies || []) {
    let bu0 = Infinity, bu1 = -Infinity, bw1 = -Infinity;
    for (const part of parts) {
      for (const [x, y] of part) {
        const u = toU(f, x, y), w = toW(f, x, y);
        if (u < bu0) bu0 = u; if (u > bu1) bu1 = u;
        if (w > bw1) bw1 = w;
      }
    }
    if (bw1 < dw0 || bu1 < du0 - 4 * s || bu0 > du1 + 4 * s) continue;
    U0 = Math.max(Math.min(U0, bu0 - 0.1 * s), cu - reach);
    U1 = Math.min(Math.max(U1, bu1 + 0.1 * s), cu + reach);
    W1 = Math.min(Math.max(W1, bw1 + 0.1 * s), dw1 + reach * 2);
  }
  // Κάτω από το δάπεδο δεν χρειάζεται πλέγμα. Τα σημεία του δαπέδου (x, 0) έχουν
  // u = x·rx και w = x·gx, άρα w = u·gx/rx.
  if (scene.floor && f.gy > 0.3) {
    const fw = Math.max((U0 * f.gx) / f.rx, (U1 * f.gx) / f.rx);
    W1 = Math.max(Math.min(W1, fw + 0.05 * s), dw1 + 0.05 * s);
  }
  const c = Math.max(U1 - U0, W1 - W0) / cells;
  const nu = Math.max(3, Math.ceil((U1 - U0) / c)), nw = Math.max(3, Math.ceil((W1 - W0) / c));
  const n = nu * nw;
  const hBot = (j) => -(W0 + (j + 1) * c);
  const eps = c * 1e-6;

  // 0 ελεύθερο, 1 στερεό, 2 και πάνω υγρό μιας προηγούμενης λεκάνης. Τα κελιά του
  // δαπέδου σημειώνονται και χωριστά.
  const grid = new Uint8Array(n);
  const floorCell = new Uint8Array(n);
  for (let j = 0; j < nw; j++) {
    const w = W0 + (j + 0.5) * c;
    for (let i = 0; i < nu; i++) {
      const u = U0 + (i + 0.5) * c;
      const x = u * f.rx + w * f.gx, y = u * f.ry + w * f.gy;
      if (scene.floor && y > 0) { grid[j * nu + i] = 1; floorCell[j * nu + i] = 1; }
      else if (scene.walls && (x < scene.walls.x0 || x > scene.walls.x1)) grid[j * nu + i] = 1;
    }
  }

  // Υγρό που κυλά στο δάπεδο ως την άκρη του πλέγματος θα σταματούσε πιο πέρα μόνο σε
  // έναν τοίχο ή σε ένα ακίνητο σώμα που ακουμπά στο δάπεδο. Μόνο τότε χρειάζεται
  // μεγαλύτερο πλέγμα. Αλλιώς το υγρό χάνεται, και το πλέγμα μένει πυκνό, ώστε να
  // κρατά σωστά τον πάτο της λεκάνης. Αρχικά κάθε τέτοιο υγρό έφερνε το πιο αραιό
  // πλέγμα, με κελιά σχεδόν μισό μέτρο, και ο πάτος μιας λεκάνης ανέβαινε 60 εκατοστά.
  const stopCache = new Map();
  const stopperBeyond = (dir) => {
    if (stopCache.has(dir)) return stopCache.get(dir);
    let found = !(scene.floor && f.gy > 0.3);
    const floorW = (u) => (u * f.gx) / f.rx;
    if (!found && scene.walls) {
      const uw = (dir > 0 ? scene.walls.x1 : scene.walls.x0) * f.rx;
      if (dir > 0 ? uw >= U1 - c : uw <= U0 + c) found = true;
    }
    for (const parts of found ? [] : scene.bodies || []) {
      let bu0 = Infinity, bu1 = -Infinity, bw1 = -Infinity;
      for (const part of parts) {
        for (const [x, y] of part) {
          const u = toU(f, x, y), w = toW(f, x, y);
          if (u < bu0) bu0 = u; if (u > bu1) bu1 = u;
          if (w > bw1) bw1 = w;
        }
      }
      const out = dir > 0 ? bu1 >= U1 - c : bu0 <= U0 + c;
      const onFloor = bw1 >= floorW(dir > 0 ? bu0 : bu1) - 2 * c;
      if (out && onFloor) { found = true; break; }
    }
    stopCache.set(dir, found);
    return found;
  };
  // Τα ακίνητα σώματα φουσκώνουν λίγο, ώστε μια λεπτή γραμμή να μην αφήνει το υγρό
  // να περάσει ανάμεσα από τα κελιά.
  const dil = c * 0.72;
  const solidUW = [];
  for (const part of scene.solids) {
    let P = part.map(([x, y]) => [toU(f, x, y), toW(f, x, y)]);
    if (P.length < 3) continue;
    if (signedArea(P) < 0) P = P.slice().reverse();
    let pu0 = Infinity, pu1 = -Infinity, pw0 = Infinity, pw1 = -Infinity;
    for (const [u, w] of P) {
      if (u < pu0) pu0 = u; if (u > pu1) pu1 = u;
      if (w < pw0) pw0 = w; if (w > pw1) pw1 = w;
    }
    solidUW.push({ P, pu0, pu1, pw0, pw1 });
    const i0 = Math.max(0, Math.floor((pu0 - dil - U0) / c)), i1 = Math.min(nu - 1, Math.ceil((pu1 + dil - U0) / c));
    const j0 = Math.max(0, Math.floor((pw0 - dil - W0) / c)), j1 = Math.min(nw - 1, Math.ceil((pw1 + dil - W0) / c));
    if (i0 > i1 || j0 > j1) continue;
    const edges = P.map((a, e) => {
      const b = P[(e + 1) % P.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      return { ax: a[0], ay: a[1], ex, ey, len: Math.hypot(ex, ey) || 1 };
    });
    for (let j = j0; j <= j1; j++) {
      const w = W0 + (j + 0.5) * c;
      for (let i = i0; i <= i1; i++) {
        const id = j * nu + i;
        if (grid[id] === 1) continue;
        const u = U0 + (i + 0.5) * c;
        let inside = true;
        for (const e of edges) {
          if ((e.ex * (w - e.ay) - e.ey * (u - e.ax)) / e.len < -dil) { inside = false; break; }
        }
        if (inside) grid[id] = 1;
      }
    }
  }
  // Οι λεκάνες που χύθηκαν πριν, στη στάθμη ηρεμίας τους, είναι πάτος για αυτό το υγρό.
  const prev = scene.prev || [];
  prev.forEach((p, pi) => {
    if (pi > 250) return;
    for (const b of p.blocks) {
      if (b.key >= p.S0 || p.S0 <= b.h0) continue;
      const top = Math.min(p.S0, b.h1);
      const i0 = Math.max(0, Math.ceil((b.u0 - U0) / c - 0.5)), i1 = Math.min(nu - 1, Math.floor((b.u1 - U0) / c - 0.5));
      const j0 = Math.max(0, Math.ceil((-top - W0) / c - 0.5)), j1 = Math.min(nw - 1, Math.floor((-b.h0 - W0) / c - 0.5));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) if (!grid[j * nu + i]) grid[j * nu + i] = 2 + pi;
      }
    }
  });

  // Η πραγματική επιφάνεια των στερεών, για τη σχεδίαση. Από ένα σημείο προς μια
  // κατεύθυνση, πόσο μακριά είναι το πρώτο στερεό, έως λίγα κελιά, ή null.
  // Ένας τοίχος σχεδόν παράλληλος με την επιφάνεια, όπως με λοξή βαρύτητα, μπορεί να
  // είναι αρκετά κελιά μακριά οριζόντια από την άκρη ενός κομματιού.
  const near = 12 * c;
  const hitH = (u, w, dir) => {
    let best = null;
    const take = (uc) => {
      const d = (uc - u) * dir;
      if (d >= -1e-9 && d <= near && (best === null || d < best)) best = d;
    };
    for (const s of solidUW) {
      if (w < s.pw0 || w > s.pw1) continue;
      if (dir < 0 ? (s.pu1 < u - near || s.pu0 > u) : (s.pu0 > u + near || s.pu1 < u)) continue;
      const P = s.P;
      for (let e = 0; e < P.length; e++) {
        const a = P[e], b = P[(e + 1) % P.length];
        if ((a[1] - w) * (b[1] - w) > 0 || a[1] === b[1]) continue;
        take(a[0] + ((w - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    if (scene.floor && Math.abs(f.ry) > 1e-9) take((-w * f.gy) / f.ry);
    if (scene.walls && Math.abs(f.rx) > 1e-9) {
      take((scene.walls.x0 - w * f.gx) / f.rx);
      take((scene.walls.x1 - w * f.gx) / f.rx);
    }
    return best === null ? null : u + dir * best;
  };
  const hitDown = (u, w) => {
    let best = null;
    const take = (wc) => {
      const d = wc - w;
      if (d >= -1e-9 && d <= near && (best === null || d < best)) best = d;
    };
    for (const s of solidUW) {
      if (u < s.pu0 || u > s.pu1 || s.pw1 < w || s.pw0 > w + near) continue;
      const P = s.P;
      for (let e = 0; e < P.length; e++) {
        const a = P[e], b = P[(e + 1) % P.length];
        if ((a[0] - u) * (b[0] - u) > 0 || a[0] === b[0]) continue;
        take(a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
      }
    }
    if (scene.floor && Math.abs(f.gy) > 1e-9) take((-u * f.ry) / f.gy);
    if (scene.walls && Math.abs(f.gx) > 1e-9) {
      take((scene.walls.x0 - u * f.rx) / f.gx);
      take((scene.walls.x1 - u * f.rx) / f.gx);
    }
    return best;
  };
  const solidAt = (i, j) => i < 0 || i >= nu || j < 0 || j >= nw || grid[j * nu + i] === 1;
  // Τα όρια σχεδίασης ενός κομματιού, ως την επιφάνεια των στερεών γύρω του.
  const drawEdges = (blk, b) => {
    const wBot = W0 + (b.jBot + 1) * c, wTop = W0 + b.jTop * c;
    // Ο πάτος, χωριστά σε κάθε γωνία, ώστε να ακολουθεί και έναν λοξό πάτο.
    const bottom = (i, u) => {
      if (!solidAt(i, b.jBot + 1)) return wBot;
      const d = hitDown(u, wBot);
      return d === null ? wBot : wBot + d;
    };
    const wbL = bottom(b.c0, U0 + b.c0 * c + 1e-7), wbR = bottom(b.c1, U0 + (b.c1 + 1) * c - 1e-7);
    if (wbL > wBot) blk.dhL = -wbL;
    if (wbR > wBot) blk.dhR = -wbR;
    const side = (dir, i, wb) => {
      const edge = dir < 0 ? blk.u0 : blk.u1;
      const from = U0 + (dir < 0 ? b.c0 : b.c1 + 1) * c;
      const at = (w, j) => {
        if (!solidAt(i, j)) return edge;
        const h = hitH(from, w, dir);
        return h === null ? edge : h;
      };
      return [at(wb - 1e-7, b.jBot), at(wTop + 1e-7, b.jTop)];
    };
    [blk.dl0, blk.dl1] = side(-1, b.c0 - 1, wbL);
    [blk.dr0, blk.dr1] = side(1, b.c1 + 1, wbR);
  };

  // Πού προσγειώνεται κάθε ελεύθερο κελί αν αφεθεί να πέσει.
  const land = new Int32Array(n);
  for (let i = 0; i < nu; i++) {
    let below = OPEN;
    for (let j = nw - 1; j >= 0; j--) {
      const id = j * nu + i;
      if (grid[id]) { below = -1; land[id] = -1; continue; }
      if (below === -1) below = id;
      land[id] = below;
    }
  }

  // Τα κελιά του σχεδίου. Όσα πέφτουν πάνω σε στερεό δεν είναι υγρό. Όταν όμως το υγρό
  // ξαναχύνεται από εκεί όπου βρισκόταν, όλη η ποσότητά του μοιράζεται στα ελεύθερα
  // κελιά, ώστε να μη χάνεται υγρό στις άκρες, εκεί που ακουμπά τα τοιχώματα.
  let T = 0, freeT = 0;
  const fromLanding = new Map();
  const si0 = Math.max(0, Math.floor((du0 - U0) / c)), si1 = Math.min(nu - 1, Math.ceil((du1 - U0) / c));
  const sj0 = Math.max(0, Math.floor((dw0 - W0) / c)), sj1 = Math.min(nw - 1, Math.ceil((dw1 - W0) / c));
  for (let j = sj0; j <= sj1; j++) {
    const w = W0 + (j + 0.5) * c;
    for (let i = si0; i <= si1; i++) {
      const pt = [U0 + (i + 0.5) * c, w];
      if (!ous.some((ou) => pointInPolygon(pt, ou))) continue;
      T++;
      const id = j * nu + i;
      if (grid[id]) continue;
      freeT++;
      fromLanding.set(land[id], (fromLanding.get(land[id]) || 0) + 1);
    }
  }
  if (scene.settled && freeT > 0) T = freeT;
  if (T === 0) {
    // Πολύ μικρό σχέδιο, μικρότερο από ένα κελί.
    const i = Math.min(nu - 1, Math.max(0, Math.floor(((du0 + du1) / 2 - U0) / c)));
    const j = Math.min(nw - 1, Math.max(0, Math.floor(((dw0 + dw1) / 2 - W0) / c)));
    T = 1;
    if (!grid[j * nu + i]) fromLanding.set(land[j * nu + i], 1);
  }

  // Από το σημείο που προσγειώθηκε, το υγρό κυλά προς την πλησιέστερη άκρη από
  // την οποία μπορεί να πέσει, ξανά και ξανά, μέχρι να βρει πάτο.
  // Το τελευταίο σημείο από το οποίο έπεσε το υγρό, για να σχεδιαστεί το νερό που πέφτει.
  let dropAt = -1;
  const descend = (start) => {
    let id = start;
    dropAt = -1;
    for (let guard = 0; guard < 4 * (nu + nw); guard++) {
      if (id < 0) return id === LOST ? LOST : OPEN;
      const j = (id / nu) | 0, i = id - j * nu;
      if (j >= nw - 1) return OPEN;
      let best = null, bestD = Infinity;
      for (const dir of [-1, 1]) {
        for (let x = i + dir, d = 1; ; x += dir, d++) {
          if (x < 0 || x >= nu) {
            if (d < bestD) {
              const onFloor = floorCell[(j + 1) * nu + (x - dir)];
              best = onFloor && !stopperBeyond(dir) ? LOST : OPEN;
              bestD = d;
            }
            break;
          }
          const nid = j * nu + x;
          if (grid[nid]) break;
          if (!grid[nid + nu]) { if (d < bestD) { best = land[nid]; bestD = d; dropAt = nid; } break; }
        }
      }
      if (best === null) return id;
      id = best;
    }
    return OPEN;
  };

  // Γέμισμα από τον πάτο προς τα πάνω. Κάθε κελί παίρνει το ύψος της στάθμης στο
  // οποίο το φτάνει το υγρό. Όταν η στάθμη περάσει ένα χείλος και το υγρό θα
  // κατέβαινε από την άλλη μεριά, η λεκάνη έχει γεμίσει και ό,τι περισσεύει χύνεται.
  const label = new Int32Array(n).fill(-1);
  const keyOf = new Float64Array(n);
  const flood = (start, bi) => {
    const heap = new Heap();
    const js = (start / nu) | 0;
    heap.push(hBot(js), start);
    let Smax = null, open = false, maxKey = -Infinity, spillCell = -1, spillInto = -1;
    const cellsOf = [];
    while (heap.size) {
      const id = heap.pop();
      const key = heap.topKey;
      if (label[id] === bi) continue;
      if (label[id] >= 0) { Smax = key; spillInto = label[id]; break; }
      const j = (id / nu) | 0, i = id - j * nu;
      if (hBot(j) < key - eps) { Smax = key; spillCell = id; break; }
      if (i === 0 || i === nu - 1 || j === 0 || j === nw - 1) { Smax = key; open = true; break; }
      label[id] = bi;
      keyOf[id] = key;
      cellsOf.push(id);
      if (key > maxKey) maxKey = key;
      for (const nid of [id - 1, id + 1, id - nu, id + nu]) {
        if (grid[nid] || label[nid] === bi) continue;
        heap.push(Math.max(key, hBot((nid / nu) | 0)), nid);
      }
    }
    if (Smax === null) Smax = maxKey + c;

    // Συνεχόμενα κελιά μιας γραμμής γίνονται ένα κομμάτι, και κομμάτια με το ίδιο
    // πλάτος το ένα πάνω στο άλλο γίνονται ένα ορθογώνιο.
    const order = Int32Array.from(cellsOf).sort();
    const runs = [];
    for (let t = 0; t < order.length;) {
      const id0 = order[t];
      const j = (id0 / nu) | 0;
      let id1 = id0, key = keyOf[id0];
      while (t + 1 < order.length && order[t + 1] === id1 + 1 && ((order[t + 1] / nu) | 0) === j) {
        t++;
        id1 = order[t];
        key = Math.max(key, keyOf[id1]);
      }
      t++;
      runs.push({ j, c0: id0 - j * nu, c1: id1 - j * nu, key });
    }
    runs.sort((a, b) => b.j - a.j || a.c0 - b.c0);
    const raw = [];
    let prevRow = new Map(), curRow = new Map(), curJ = null;
    for (const r of runs) {
      if (r.j !== curJ) {
        prevRow = curJ !== null && r.j === curJ - 1 ? curRow : new Map();
        curRow = new Map();
        curJ = r.j;
      }
      const key = r.c0 * 1e6 + r.c1;
      let blk = prevRow.get(key);
      if (blk && r.key <= hBot(r.j) + eps) blk.jTop = r.j;
      else { blk = { c0: r.c0, c1: r.c1, jBot: r.j, jTop: r.j, key: r.key }; raw.push(blk); }
      curRow.set(key, blk);
    }
    // Μισό κελί προς τα πλάγια, ώστε το υγρό να ακουμπά τα τοιχώματα.
    const ext = c * 0.45;
    const blocks = raw.map((b) => {
      const blk = {
        u0: U0 + b.c0 * c - ext, u1: U0 + (b.c1 + 1) * c + ext,
        h0: hBot(b.jBot), h1: hBot(b.jTop) + c, key: b.key,
      };
      drawEdges(blk, b);
      return blk;
    });
    const below = grid[start + nu];
    const pool = {
      frame: f, blocks, Smax, open,
      Smin: blocks.reduce((m, b) => Math.min(m, b.h0), Infinity),
      base: below >= 2 ? prev[below - 2] || null : null,
      count: 0, spillCell, spillInto, spillTo: null,
      // Το σημείο του χείλους από όπου χύνεται, για να φαίνεται το νερό που πέφτει.
      spillU: spillCell >= 0 ? U0 + ((spillCell % nu) + 0.5) * c : null,
      spillH: Smax,
    };
    pool.cap = poolArea(pool, Smax);
    return pool;
  };

  const basins = [];
  const bottomOf = new Map();
  let lostCells = 0;
  for (const [landing, cnt] of fromLanding) {
    let b = bottomOf.get(landing);
    if (b === undefined) { b = descend(landing); bottomOf.set(landing, b); }
    if (b === LOST) {
      lostCells += cnt;
      continue;
    }
    if (b === OPEN) {
      if (!last) return null;
      lostCells += cnt;
      continue;
    }
    let bi = label[b];
    if (bi < 0) { bi = basins.length; basins.push(flood(b, bi)); }
    basins[bi].count += cnt;
  }

  // Πού πέφτει ό,τι ξεχειλίζει από κάθε λεκάνη. Από το χείλος το υγρό πέφτει και κυλά
  // όπως και όταν χύνεται, ώσπου να βρει άλλη λεκάνη, ακόμη και άδεια. Αν φτάσει στο
  // ανοιχτό δάπεδο, χάνεται.
  for (let q = 0; q < basins.length && basins.length < 16; q++) {
    const p = basins[q];
    if (p.open) continue;
    if (p.spillInto >= 0) { p.spillTo = basins[p.spillInto]; continue; }
    if (p.spillCell < 0) continue;
    const l = land[p.spillCell];
    if (l < 0) continue;
    const bottom = descend(l);
    if (bottom === OPEN || bottom === LOST) continue;
    const from = dropAt >= 0 ? dropAt : p.spillCell;
    p.spillU = U0 + ((from % nu) + 0.5) * c;
    p.spillH = hBot((from / nu) | 0);
    let bi = label[bottom];
    if (bi < 0) { bi = basins.length; basins.push(flood(bottom, bi)); }
    if (basins[bi] !== p) p.spillTo = basins[bi];
  }

  let lost = (area * lostCells) / T, kept = 0;
  for (const p of basins) p.W = (area * p.count) / T;
  for (let pass = 0; pass < 16; pass++) {
    let moved = false;
    for (const p of basins) {
      if (p.W <= p.cap + 1e-12) continue;
      if (p.open && !last) return null;
      const ex = p.W - p.cap;
      p.W = p.cap;
      if (p.spillTo) { p.spillTo.W += ex; moved = true; } else lost += ex;
    }
    if (!moved) break;
  }
  const pools = [];
  for (const p of basins) {
    if (p.W > p.cap) { lost += p.W - p.cap; p.W = p.cap; }
    p.W0 = p.W;
    p.S0 = p.S = poolLevel(p, p.W);
    p.D = 0;
    p.shift = 0;
    p.lostW = 0;
    p.flow = 0;
    kept += p.W;
    pools.push(p);
  }
  return { pools, lost, kept };
}

// Κύματα
//
// Η επιφάνεια κάθε λεκάνης είναι μια σειρά από στήλες που ανεβοκατεβαίνουν. Κάθε
// στήλη τραβιέται προς τις διπλανές της, οπότε μια διαταραχή απλώνεται προς τις
// δύο μεριές και ανακλάται στα τοιχώματα. Η ταχύτητα του κύματος είναι η ρίζα του
// g επί το βάθος, όπως στα κύματα των ρηχών νερών, άρα τα κύματα τρέχουν πιο αργά
// στη Σελήνη και σε ρηχό νερό. Ένα σώμα που περνά την επιφάνεια τη σπρώχνει μαζί
// του, και τα κύματα σβήνουν σιγά σιγά. Η μέση στάθμη δεν αλλάζει από τα κύματα.

export function makeWave(pool, g, dt) {
  let u0 = Infinity, u1 = -Infinity;
  for (const b of pool.blocks) {
    if (b.u0 < u0) u0 = b.u0;
    if (b.u1 > u1) u1 = b.u1;
  }
  const span = Math.max(u1 - u0, 1e-3);
  const c = Math.sqrt(g * Math.max(pool.S - pool.Smin, 0.005));
  let n = 160;
  const duMin = (1.3 * c * dt) / 12;
  if (span / n < duMin) n = Math.max(8, Math.floor(span / duMin));
  return {
    u0, du: span / n, n,
    eta: new Float64Array(n + 1), vel: new Float64Array(n + 1), act: new Uint8Array(n + 1),
    forcing: [],
  };
}

// Το ύψος του κύματος σε μια θέση u.
export function waveAt(pool, u) {
  const W = pool.wave;
  if (!W) return 0;
  const x = (u - W.u0) / W.du;
  const i = Math.floor(x);
  if (i < 0 || i >= W.n) return 0;
  const t = x - i;
  return W.eta[i] * (1 - t) + W.eta[i + 1] * t;
}

// Το ύψος του κύματος γύρω από ένα σώμα που απλώνεται από ua έως ub. Μετριέται λίγο
// έξω από τις δύο άκρες του, ώστε το σώμα να νιώθει τα κύματα που έρχονται προς αυτό
// και όχι το βαθούλωμα που φτιάχνει το ίδιο. Αλλιώς, όταν κατεβαίνει, θα έχανε άνωση
// και θα κατέβαινε ακόμη περισσότερο.
export function waveAround(pool, ua, ub) {
  const W = pool.wave;
  if (!W) return 0;
  const a = ua - 2 * W.du, b = ub + 2 * W.du;
  const inA = a >= W.u0 && W.act[Math.round((a - W.u0) / W.du)];
  const inB = b <= W.u0 + W.n * W.du && W.act[Math.round((b - W.u0) / W.du)];
  if (inA && inB) return (waveAt(pool, a) + waveAt(pool, b)) / 2;
  if (inA) return waveAt(pool, a);
  if (inB) return waveAt(pool, b);
  return 0;
}

export function stepWave(pool, g, dt) {
  const W = pool.wave;
  if (!W) return;
  const { n, eta, vel, act, du } = W;
  act.fill(0);
  for (const [a, b] of poolSurface(pool)) {
    const i0 = Math.max(0, Math.ceil((a - W.u0) / du)), i1 = Math.min(n, Math.floor((b - W.u0) / du));
    for (let i = i0; i <= i1; i++) act[i] = 1;
  }
  const depth = Math.min(Math.max(pool.S - pool.Smin, 0.005), 100);
  const c = Math.sqrt(g * depth);
  // Ένα σώμα που ανεβοκατεβαίνει σπρώχνει την επιφάνεια από κάτω του, ανάλογα με την
  // ταχύτητά του, αλλά όχι πιο γρήγορα από ένα μέρος της ταχύτητας του κύματος, γιατί
  // το νερό ξεφεύγει προς τα πλάγια. Ένα σώμα που ηρεμεί δεν φτιάχνει κύματα.
  const vmax = 0.5 * c;
  for (const fo of W.forcing) {
    const push = Math.max(-vmax, Math.min(vmax, -fo.vg)) * WAVE_PUSH;
    const i0 = Math.max(0, Math.ceil((fo.ua - W.u0) / du)), i1 = Math.min(n, Math.floor((fo.ub - W.u0) / du));
    for (let i = i0; i <= i1; i++) {
      if (act[i]) vel[i] = Math.max(-vmax, Math.min(vmax, vel[i] + push));
    }
  }
  W.forcing.length = 0;
  const sub = Math.min(16, Math.max(1, Math.ceil((1.3 * c * dt) / du)));
  const h = dt / sub;
  const kk = Math.min((g * depth) / (du * du), 0.8 / (h * h));
  const gamma = 0.8;
  for (let s = 0; s < sub; s++) {
    for (let i = 0; i <= n; i++) {
      if (!act[i]) continue;
      const l = i > 0 && act[i - 1] ? eta[i - 1] : eta[i];
      const r = i < n && act[i + 1] ? eta[i + 1] : eta[i];
      vel[i] += (kk * (l + r - 2 * eta[i]) - gamma * vel[i]) * h;
    }
    for (let i = 0; i <= n; i++) if (act[i]) eta[i] += vel[i] * h;
  }
  let se = 0, sv = 0, cnt = 0;
  for (let i = 0; i <= n; i++) if (act[i]) { se += eta[i]; sv += vel[i]; cnt++; }
  const me = cnt ? se / cnt : 0, mv = cnt ? sv / cnt : 0;
  const lim = depth * 0.5;
  for (let i = 0; i <= n; i++) {
    if (!act[i]) { eta[i] = 0; vel[i] = 0; continue; }
    eta[i] = Math.max(-lim, Math.min(lim, eta[i] - me));
    vel[i] -= mv;
  }
}
