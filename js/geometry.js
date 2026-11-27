// Γεωμετρία για τη μετατροπή του σχεδίου σε σώματα.
// Τα σημεία είναι πίνακες [x, y]. Ο άξονας y δείχνει προς τα κάτω, όπως στην οθόνη.

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pathLength(pts, closed = false) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) s += dist(pts[pts.length - 1], pts[0]);
  return s;
}

// Ξαναδειγματοληψία σε ίσες αποστάσεις, ώστε η εξομάλυνση να μη εξαρτάται
// από το πόσο γρήγορα κινήθηκε το χέρι.
export function resample(pts, spacing, closed = false) {
  if (pts.length < 2) return pts.slice();
  const src = closed ? pts.concat([pts[0]]) : pts;
  const out = [src[0].slice()];
  let carry = 0;
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1], b = src[i];
    const seg = dist(a, b);
    if (seg === 0) continue;
    let t = spacing - carry;
    while (t <= seg) {
      out.push([a[0] + ((b[0] - a[0]) * t) / seg, a[1] + ((b[1] - a[1]) * t) / seg]);
      t += spacing;
    }
    carry = seg - (t - spacing);
  }
  const lastSrc = src[src.length - 1];
  if (!closed && dist(out[out.length - 1], lastSrc) > spacing * 0.3) out.push(lastSrc.slice());
  if (closed && out.length > 1 && dist(out[out.length - 1], out[0]) < spacing * 0.5) out.pop();
  return out;
}

// Κινητός μέσος όρος, για να φύγει το τρέμουλο του χεριού.
export function smooth(pts, closed, radius = 2) {
  const n = pts.length;
  if (n < 5) return pts.slice();
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i < radius || i >= n - radius)) { out.push(pts[i]); continue; }
    let sx = 0, sy = 0, c = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = closed ? (i + k + n) % n : i + k;
      sx += pts[j][0]; sy += pts[j][1]; c++;
    }
    out.push([sx / c, sy / c]);
  }
  return out;
}

function perpDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Απλοποίηση γραμμής Ramer Douglas Peucker.
export function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = perpDist(pts[i], pts[s], pts[e]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

// Απλοποιεί ώσπου να μείνουν το πολύ maxPts σημεία.
export function simplify(pts, eps, maxPts) {
  let out = rdp(pts, eps);
  let e = eps;
  while (out.length > maxPts && e < 200) {
    e *= 1.4;
    out = rdp(pts, e);
  }
  return out;
}

export function signedArea(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function centroid(poly) {
  const A = signedArea(poly);
  if (Math.abs(A) < 1e-9) {
    const s = poly.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
    return [s[0] / poly.length, s[1] / poly.length];
  }
  let cx = 0, cy = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    const f = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * f;
    cy += (p[1] + q[1]) * f;
  }
  return [cx / (6 * A), cy / (6 * A)];
}

export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (y < y0) y0 = y;
    if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

// Αφαιρεί διπλά και σχεδόν συνευθειακά διαδοχικά σημεία.
export function cleanPolygon(poly, minDist = 1e-4) {
  let out = [];
  for (const p of poly) {
    if (!out.length || dist(out[out.length - 1], p) > minDist) out.push(p);
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= minDist) out.pop();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const scale = Math.max(dist(a, b), dist(b, c), 1e-9);
      if (Math.abs(cross(a, b, c)) / scale < minDist * 0.5) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

function segIntersect(p1, p2, p3, p4) {
  const d1 = cross(p3, p4, p1), d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3), d4 = cross(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function selfIntersects(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segIntersect(a, b, poly[j], poly[(j + 1) % n])) return true;
    }
  }
  return false;
}

function pointInTri(p, a, b, c) {
  const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p);
  return d1 >= 0 && d2 >= 0 && d3 >= 0;
}

// Τριγωνοποίηση με αποκοπή αυτιών. Το πολύγωνο πρέπει να έχει θετικό εμβαδόν.
export function earClip(poly) {
  const n = poly.length;
  if (n < 3) return null;
  const idx = [...Array(n).keys()];
  const tris = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let found = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
      const a = poly[i0], b = poly[i1], c = poly[i2];
      if (cross(a, b, c) <= 1e-12) continue;
      let inside = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (pointInTri(poly[j], a, b, c)) { inside = true; break; }
      }
      if (inside) continue;
      tris.push([i0, i1, i2]);
      idx.splice(i, 1);
      found = true;
      break;
    }
    if (!found) return null;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

function isConvexIdx(poly, ids) {
  const n = ids.length;
  for (let i = 0; i < n; i++) {
    if (cross(poly[ids[i]], poly[ids[(i + 1) % n]], poly[ids[(i + 2) % n]]) < -1e-12) return false;
  }
  return true;
}

// Ενώνει τρίγωνα σε κυρτά κομμάτια, κατά Hertel Mehlhorn.
export function mergeConvex(poly, tris) {
  const parts = tris.map((t) => t.slice());
  let merged = true;
  while (merged) {
    merged = false;
    outer:
    for (let i = 0; i < parts.length; i++) {
      const P = parts[i];
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length];
        for (let j = i + 1; j < parts.length; j++) {
          const Q = parts[j];
          const m = Q.indexOf(b);
          if (m < 0 || Q[(m + 1) % Q.length] !== a) continue;
          const ri = [];
          for (let s = 0; s < P.length; s++) ri.push(P[(k + 1 + s) % P.length]);
          const rj = [];
          for (let s = 0; s < Q.length; s++) rj.push(Q[(m + 1 + s) % Q.length]);
          const candidate = ri.concat(rj.slice(1, -1));
          if (isConvexIdx(poly, candidate)) {
            parts[i] = candidate;
            parts.splice(j, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
  }
  return parts.map((ids) => ids.map((id) => poly[id]));
}

// Κυρτό περίβλημα με τη μέθοδο της μονότονης αλυσίδας.
export function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

// Χωρίζει ένα πολύγωνο σε κυρτά κομμάτια. Αν το σχήμα τέμνει τον εαυτό του,
// χρησιμοποιεί το κυρτό περίβλημα, που είναι η πιο ασφαλής λύση.
export function decompose(poly, minDist = 1e-4) {
  let P = cleanPolygon(poly, minDist);
  if (P.length < 3) return { parts: [], poly: P, fallback: true };
  if (signedArea(P) < 0) P = P.slice().reverse();
  if (selfIntersects(P)) {
    const hull = convexHull(P);
    return { parts: [hull], poly: hull, fallback: true };
  }
  const tris = earClip(P);
  if (!tris) {
    const hull = convexHull(P);
    return { parts: [hull], poly: hull, fallback: true };
  }
  return { parts: mergeConvex(P, tris), poly: P, fallback: false };
}

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function distToPolyline(p, pts, closed) {
  let d = Infinity;
  const n = pts.length;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) d = Math.min(d, perpDist(p, pts[i], pts[(i + 1) % n]));
  return d;
}

export function ellipsePoints(rx, ry, count = 32) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    out.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return out;
}

// Ψευδοτυχαίοι αριθμοί με σπόρο, ώστε η υφή κάθε αντικειμένου να μένει ίδια.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Αποκοπή ενός πολυγώνου από ένα κυρτό πολύγωνο, κατά Sutherland Hodgman.
// Χρησιμεύει για να βρούμε πόσο μέρος ενός σώματος είναι μέσα σε ένα υγρό.
export function clipConvex(subject, clip) {
  let c = clip;
  if (signedArea(c) < 0) c = c.slice().reverse();
  let out = subject;
  for (let i = 0; i < c.length && out.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length];
      const pin = cross(a, b, p) >= 0, qin = cross(a, b, q) >= 0;
      if (pin) out.push(p);
      if (pin !== qin) {
        const dx = q[0] - p[0], dy = q[1] - p[1];
        const ex = b[0] - a[0], ey = b[1] - a[1];
        const den = dx * ey - dy * ex;
        if (Math.abs(den) > 1e-12) {
          const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den;
          out.push([p[0] + t * dx, p[1] + t * dy]);
        }
      }
    }
  }
  return out;
}

// Εμβαδόν και κέντρο ενός πολυγώνου, με θετικό εμβαδόν ανεξάρτητα από τη φορά.
export function areaCentroid(poly) {
  if (poly.length < 3) return { area: 0, cx: 0, cy: 0 };
  const a = signedArea(poly);
  if (Math.abs(a) < 1e-12) return { area: 0, cx: 0, cy: 0 };
  const [cx, cy] = centroid(poly);
  return { area: Math.abs(a), cx, cy };
}
