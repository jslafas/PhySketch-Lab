// Απόδοση με υφή κηρομπογιάς και χαρτιού.
import { seeded, bbox } from './geometry.js';

function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// Γραμμή κηρομπογιάς. Σχεδιάζεται σε μερικά περάσματα με μικρή μετατόπιση,
// ώστε να μοιάζει με κερί που αφήνει ανομοιόμορφο ίχνος.
export function crayonStroke(ctx, pts, closed, width, color, rand) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const passes = 4;
  for (let p = 0; p < passes; p++) {
    const j = width * 0.22;
    ctx.strokeStyle = rgba(color, 0.42 + rand() * 0.2);
    ctx.lineWidth = width * (0.5 + rand() * 0.35);
    ctx.beginPath();
    pts.forEach((q, i) => {
      const x = q[0] + (rand() - 0.5) * j;
      const y = q[1] + (rand() - 0.5) * j;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    if (closed) ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

// Γέμισμα με διαγώνιες μουτζούρες, όπως όταν χρωματίζουμε με κηρομπογιά.
function crayonFill(ctx, pathFn, box, color, rand) {
  ctx.save();
  pathFn();
  ctx.fillStyle = rgba(color, 0.22);
  ctx.fill();
  ctx.clip();
  ctx.lineCap = 'round';
  const step = 5;
  const span = box.w + box.h;
  for (let s = -box.h; s < span; s += step) {
    ctx.strokeStyle = rgba(color, 0.18 + rand() * 0.18);
    ctx.lineWidth = 2.2 + rand() * 1.6;
    ctx.beginPath();
    const x0 = box.x0 + s + (rand() - 0.5) * 3;
    ctx.moveTo(x0, box.y0 - 4);
    ctx.lineTo(x0 + box.h + 8, box.y1 + 4 + (rand() - 0.5) * 3);
    ctx.stroke();
  }
  ctx.restore();
}

// Μικρά κενά στο κερί, που δίνουν την κοκκώδη υφή της κηρομπογιάς.
function grain(ctx, w, h, rand, amount) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const n = Math.floor(w * h * amount);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.25 + rand() * 0.5})`;
    const s = 0.6 + rand() * 1.1;
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
  ctx.restore();
}

export function drawPin(ctx, x, y) {
  ctx.save();
  ctx.fillStyle = '#e8b13a';
  ctx.strokeStyle = '#7a5a12';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(x - 1.6, y - 1.6, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Φτιάχνει μια εικόνα για το αντικείμενο, μία φορά. Μετά απλώς τη μετακινούμε
// και την περιστρέφουμε σε κάθε καρέ, που είναι πολύ γρήγορο και σε tablet.
// Το shape είναι σε pixel, με αρχή το κέντρο του σώματος.
export function makeSprite(shape, color, fixed, seed, outline = null) {
  const edge = outline || color;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rand = seeded(seed);
  let pts;
  if (shape.kind === 'circle') {
    pts = [[-shape.r, -shape.r], [shape.r, shape.r]];
  } else {
    pts = shape.points;
  }
  const lineW = shape.kind === 'line' ? shape.width : 4.5;
  const pad = lineW + 6;
  const b = bbox(pts);
  const w = Math.ceil(b.w + pad * 2), h = Math.ceil(b.h + pad * 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * dpr));
  canvas.height = Math.max(1, Math.ceil(h * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const ox = -b.x0 + pad, oy = -b.y0 + pad;
  ctx.translate(ox, oy);

  if (shape.kind === 'circle') {
    const box = { x0: -shape.r, y0: -shape.r, x1: shape.r, y1: shape.r, w: shape.r * 2, h: shape.r * 2 };
    crayonFill(ctx, () => { ctx.beginPath(); ctx.arc(0, 0, shape.r, 0, Math.PI * 2); }, box, color, rand);
    const ring = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      ring.push([Math.cos(a) * shape.r, Math.sin(a) * shape.r]);
    }
    crayonStroke(ctx, ring, true, lineW, edge, rand);
    // Μια ακτίνα, για να φαίνεται ότι ο κύκλος γυρίζει.
    crayonStroke(ctx, [[0, 0], [shape.r * 0.75, 0]], false, 2.5, edge, rand);
  } else if (shape.kind === 'poly') {
    crayonFill(ctx, () => {
      ctx.beginPath();
      shape.points.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      ctx.closePath();
    }, b, color, rand);
    crayonStroke(ctx, shape.points, true, lineW, edge, rand);
  } else {
    crayonStroke(ctx, shape.points, false, lineW, edge, rand);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  grain(ctx, w, h, rand, 0.05);
  if (fixed) drawPin(ctx, ox, oy);
  return { canvas, ox, oy, w, h };
}

// Χαρτί με ελαφριά υφή, ζωγραφισμένο μία φορά για όλη την οθόνη.
export function makePaper(width, height) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const c = document.createElement('canvas');
  c.width = Math.ceil(width * dpr);
  c.height = Math.ceil(height * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#fbf7ee';
  ctx.fillRect(0, 0, width, height);
  const rand = seeded(7);
  const n = Math.floor(width * height * 0.012);
  for (let i = 0; i < n; i++) {
    const dark = rand() < 0.5;
    ctx.fillStyle = dark ? `rgba(120,100,60,${rand() * 0.07})` : `rgba(255,255,255,${rand() * 0.5})`;
    ctx.fillRect(rand() * width, rand() * height, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
  ctx.strokeStyle = 'rgba(140,120,80,0.035)';
  ctx.lineWidth = 1;
  for (let i = 0; i < height / 3; i++) {
    const y = rand() * height;
    ctx.beginPath();
    ctx.moveTo(rand() * width * 0.3, y);
    ctx.lineTo(width * (0.7 + rand() * 0.3), y + (rand() - 0.5) * 6);
    ctx.stroke();
  }
  return c;
}

// Εικόνα για μια λεκάνη υγρού: διάφανο χρώμα με κυματιστές γραμμές,
// ώστε να φαίνονται τα σώματα που βρίσκονται μέσα του.
export function makeLiquidSprite(points, color, seed) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rand = seeded(seed);
  const b = bbox(points);
  const pad = 8;
  const w = Math.ceil(b.w + pad * 2), h = Math.ceil(b.h + pad * 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * dpr));
  canvas.height = Math.max(1, Math.ceil(h * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const ox = -b.x0 + pad, oy = -b.y0 + pad;
  ctx.translate(ox, oy);
  const path = () => {
    ctx.beginPath();
    points.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
    ctx.closePath();
  };
  ctx.save();
  path();
  ctx.fillStyle = rgba(color, 0.32);
  ctx.fill();
  ctx.clip();
  ctx.lineCap = 'round';
  for (let y = b.y0 + 10; y < b.y1; y += 14) {
    ctx.strokeStyle = rgba(color, 0.35 + rand() * 0.2);
    ctx.lineWidth = 2 + rand() * 1.2;
    ctx.beginPath();
    for (let x = b.x0 - 10; x <= b.x1 + 10; x += 6) {
      const yy = y + Math.sin((x + rand() * 2) / 11 + y) * 2.2;
      if (x === b.x0 - 10) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
  crayonStroke(ctx, points, true, 4, color, rand);
  return { canvas, ox, oy, w, h };
}
