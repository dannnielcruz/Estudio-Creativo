/**
 * Panoramas: puntos característicos, emparejamiento, giro de cada toma (la cámara rota sobre sí misma),
 * proyección cilíndrica o esférica, igualado de exposición y mezcla por bandas. Todo se calcula en el equipo.
 */
import { downscaleDeep, newDeep, type Deep } from "./deep";
import { luma } from "./hdr";
import { collapse, gaussianPyramid, laplacianPyramid, levelsFor, plane, type Plane } from "./pyramid";

export interface Feature { x: number; y: number; bits: Uint32Array }
type V3 = [number, number, number];
export type M3 = [number, number, number, number, number, number, number, number, number];

// ---------- Puntos característicos ----------

const PATCH = 15;
/** Pares fijos de comparación (BRIEF), generados una vez con una semilla. */
const PAIRS = (() => {
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  const g = () => Math.max(-PATCH + 1, Math.min(PATCH - 1, Math.round(Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd()) * (PATCH / 2.5))));
  return Int8Array.from({ length: 256 * 4 }, g);
})();

/** Esquinas de Harris repartidas por toda la imagen, con descriptor orientado. */
export function findFeatures(g: Plane, max = 1500): Feature[] {
  const { w, h, d } = g;
  const smooth = plane(w, h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    let s = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += d[(y + j) * w + x + i];
    smooth.d[y * w + x] = s / 25;
  }
  const xx = plane(w, h), yy = plane(w, h), xy = plane(w, h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, gx = d[i + 1] - d[i - 1], gy = d[i + w] - d[i - w];
    xx.d[i] = gx * gx; yy.d[i] = gy * gy; xy.d[i] = gx * gy;
  }
  const score = new Float32Array(w * h), margin = PATCH + 3;
  for (let y = margin; y < h - margin; y++) for (let x = margin; x < w - margin; x++) {
    let a = 0, b = 0, c = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = (y + j) * w + x + i; a += xx.d[k]; b += yy.d[k]; c += xy.d[k]; }
    score[y * w + x] = a * b - c * c - 0.04 * (a + b) * (a + b);
  }
  const cell = 48, found: { x: number; y: number; s: number }[] = [];
  const cells = Math.max(1, Math.ceil(w / cell) * Math.ceil(h / cell)), perCell = Math.max(2, Math.ceil(max / cells));
  for (let cy = margin; cy < h - margin; cy += cell) for (let cx = margin; cx < w - margin; cx += cell) {
    const here: { x: number; y: number; s: number }[] = [];
    for (let y = cy; y < Math.min(cy + cell, h - margin); y++) for (let x = cx; x < Math.min(cx + cell, w - margin); x++) {
      const i = y * w + x, s = score[i];
      if (s <= 1e-6 || s < score[i - 1] || s <= score[i + 1] || s < score[i - w] || s <= score[i + w] || s < score[i - w - 1] || s <= score[i + w + 1] || s < score[i - w + 1] || s <= score[i + w - 1]) continue;
      here.push({ x, y, s });
    }
    found.push(...here.sort((a, b) => b.s - a.s).slice(0, perCell));
  }
  return found.sort((a, b) => b.s - a.s).slice(0, max).map(({ x, y }) => {
    let mx = 0, my = 0;
    for (let j = -PATCH; j <= PATCH; j++) for (let i = -PATCH; i <= PATCH; i++) {
      if (i * i + j * j > PATCH * PATCH) continue;
      const v = smooth.d[(y + j) * w + x + i];
      mx += i * v; my += j * v;
    }
    const angle = Math.atan2(my, mx), cos = Math.cos(angle) * 0.7, sin = Math.sin(angle) * 0.7;
    const bits = new Uint32Array(8);
    const at = (px: number, py: number) => smooth.d[(y + Math.round(px * sin + py * cos)) * w + x + Math.round(px * cos - py * sin)];
    for (let k = 0; k < 256; k++) if (at(PAIRS[k * 4], PAIRS[k * 4 + 1]) < at(PAIRS[k * 4 + 2], PAIRS[k * 4 + 3])) bits[k >> 5] |= 1 << (k & 31);
    // posición afinada con una parábola sobre la respuesta
    const i = y * w + x, sub = (a: number, b: number, c: number) => { const den = a - 2 * b + c; return den ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0; };
    return { x: x + sub(score[i - 1], score[i], score[i + 1]), y: y + sub(score[i - w], score[i], score[i + w]), bits };
  });
}

const popcount = (v: number) => {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};

/** Parejas que se eligen mutuamente y claramente mejores que la segunda opción. */
export function matchFeatures(a: Feature[], b: Feature[]): [number, number][] {
  const best = new Int32Array(a.length).fill(-1), dist = new Int32Array(a.length), second = new Int32Array(a.length).fill(999);
  const back = new Int32Array(b.length).fill(-1), backDist = new Int32Array(b.length).fill(999);
  dist.fill(999);
  for (let i = 0; i < a.length; i++) {
    const p = a[i].bits;
    for (let j = 0; j < b.length; j++) {
      const q = b[j].bits;
      let n = 0;
      for (let k = 0; k < 8; k++) n += popcount(p[k] ^ q[k]);
      if (n < dist[i]) { second[i] = dist[i]; dist[i] = n; best[i] = j; } else if (n < second[i]) second[i] = n;
      if (n < backDist[j]) { backDist[j] = n; back[j] = i; }
    }
  }
  const out: [number, number][] = [];
  for (let i = 0; i < a.length; i++) if (best[i] >= 0 && dist[i] < 80 && dist[i] < second[i] * 0.85 && back[best[i]] === i) out.push([i, best[i]]);
  return out;
}

// ---------- Giros ----------

const IDENTITY: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a: M3, b: M3): M3 => {
  const o = new Array(9) as M3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};
const apply = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const transpose = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** Autovectores de una matriz simétrica (Jacobi), de menor a mayor autovalor. */
function eigen(m: number[][]): { value: number; vector: number[] }[] {
  const n = m.length, a = m.map((r) => [...r]), v: number[][] = m.map((_, i) => m.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const t0 = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
    }
  }
  return a.map((_, i) => ({ value: a[i][i], vector: v.map((r) => r[i]) })).sort((x, y) => x.value - y.value);
}

/** El giro que mejor lleva cada `from` a su `to` (método de Horn con cuaterniones). */
export function bestRotation(from: V3[], to: V3[]): M3 {
  const s = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let n = 0; n < from.length; n++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s[i][j] += from[n][i] * to[n][j];
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = s;
  const q = eigen([
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
  ])[3].vector;
  const [w, x, y, z] = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

const ray = (x: number, y: number, f: number): V3 => { const n = Math.hypot(x, y, f); return [x / n, y / n, f / n]; };
/** Error en píxeles de llevar el punto de una foto a la otra. */
const reproject = (r: M3, v: V3, x: number, y: number, f: number) => { const p = apply(r, v); return p[2] <= 0.1 ? 1e9 : Math.hypot((f * p[0]) / p[2] - x, (f * p[1]) / p[2] - y); };

export interface Pair { a: number; b: number; /** coordenadas respecto del centro, de cada lado */ pts: [number, number, number, number][]; rotation: M3 }

/** Giro de la foto `a` hacia la `b` (RANSAC con dos correspondencias). */
function solvePair(pts: [number, number, number, number][], f: number, tolerance: number): { rotation: M3; inliers: [number, number, number, number][] } {
  const from = pts.map((p) => ray(p[0], p[1], f)), to = pts.map((p) => ray(p[2], p[3], f));
  let seed = 7, best: number[] = [];
  const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
  const inliersOf = (r: M3) => { const out: number[] = []; for (let i = 0; i < pts.length; i++) if (reproject(r, from[i], pts[i][2], pts[i][3], f) < tolerance) out.push(i); return out; };
  for (let it = 0; it < 600 && pts.length >= 2; it++) {
    const i = rnd(pts.length), j = rnd(pts.length);
    if (i === j) continue;
    const found = inliersOf(bestRotation([from[i], from[j]], [to[i], to[j]]));
    if (found.length > best.length) best = found;
  }
  let rotation = IDENTITY;
  for (let it = 0; it < 3 && best.length >= 2; it++) {
    rotation = bestRotation(best.map((i) => from[i]), best.map((i) => to[i]));
    best = inliersOf(rotation);
  }
  return { rotation, inliers: best.map((i) => pts[i]) };
}

const fromAxis = (x: number, y: number, z: number): M3 => {
  const t = Math.hypot(x, y, z);
  if (t < 1e-12) return IDENTITY;
  const c = Math.cos(t), s = Math.sin(t), [a, b, d] = [x / t, y / t, z / t], k = 1 - c;
  return [c + a * a * k, a * b * k - d * s, a * d * k + b * s, b * a * k + d * s, c + b * b * k, b * d * k - a * s, d * a * k - b * s, d * b * k + a * s, c + d * d * k];
};

function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]]; [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(a[c][c]) < 1e-12) continue;
    for (let r = c + 1; r < n; r++) {
      const k = a[r][c] / a[c][c];
      if (!k) continue;
      for (let j = c; j < n; j++) a[r][j] -= k * a[c][j];
      b[r] -= k * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let j = r + 1; j < n; j++) s -= a[r][j] * x[j];
    x[r] = Math.abs(a[r][r]) < 1e-12 ? 0 : s / a[r][r];
  }
  return x;
}

/** Afina a la vez los giros (y la focal) con todas las parejas (Levenberg-Marquardt). `rot[i]` va de cámara a mundo. */
function refine(rot: M3[], f: number, pairs: Pair[], fixed: number, freeFocal: boolean): { rot: M3[]; f: number } {
  const n = rot.length, size = n * 3 + 1;
  const sample = pairs.map((p) => ({ ...p, pts: p.pts.filter((_, i) => i % Math.max(1, Math.ceil(p.pts.length / 80)) === 0) }));
  const res = (ra: M3, rb: M3, p: number[], focal: number): V3 => {
    const u = apply(ra, ray(p[0], p[1], focal)), v = apply(rb, ray(p[2], p[3], focal));
    // en píxeles, con tope para que una pareja mala no tire del resto
    const e: V3 = [(u[0] - v[0]) * focal, (u[1] - v[1]) * focal, (u[2] - v[2]) * focal], m = Math.hypot(...e), k = m > 2 ? Math.sqrt(2 / m) : 1;
    return [e[0] * k, e[1] * k, e[2] * k];
  };
  const cost = (r: M3[], focal: number) => { let s = 0; for (const p of sample) for (const q of p.pts) { const e = res(r[p.a], r[p.b], q, focal); s += e[0] ** 2 + e[1] ** 2 + e[2] ** 2; } return s; };
  let lambda = 1e-3, current = cost(rot, f);
  const eps = 1e-5;
  for (let it = 0; it < 30; it++) {
    const h = Array.from({ length: size }, () => new Array(size).fill(0)), g = new Array(size).fill(0);
    for (const p of sample) {
      const ra = rot[p.a], rb = rot[p.b];
      const da = [0, 1, 2].map((k) => mul(fromAxis(k === 0 ? eps : 0, k === 1 ? eps : 0, k === 2 ? eps : 0), ra));
      const db = [0, 1, 2].map((k) => mul(fromAxis(k === 0 ? eps : 0, k === 1 ? eps : 0, k === 2 ? eps : 0), rb));
      const idx = [p.a * 3, p.a * 3 + 1, p.a * 3 + 2, p.b * 3, p.b * 3 + 1, p.b * 3 + 2, size - 1];
      for (const q of p.pts) {
        const e = res(ra, rb, q, f);
        const moved = [...da.map((m) => res(m, rb, q, f)), ...db.map((m) => res(ra, m, q, f)), freeFocal ? res(ra, rb, q, f * (1 + eps)) : e];
        const j = moved.map((m) => [(m[0] - e[0]) / eps, (m[1] - e[1]) / eps, (m[2] - e[2]) / eps]);
        for (let r = 0; r < 7; r++) {
          g[idx[r]] -= j[r][0] * e[0] + j[r][1] * e[1] + j[r][2] * e[2];
          for (let c = 0; c < 7; c++) h[idx[r]][idx[c]] += j[r][0] * j[c][0] + j[r][1] * j[c][1] + j[r][2] * j[c][2];
        }
      }
    }
    for (let i = 0; i < size; i++) h[i][i] *= 1 + lambda;
    for (let k = 0; k < 3; k++) { const i = fixed * 3 + k; for (let j = 0; j < size; j++) h[i][j] = h[j][i] = 0; h[i][i] = 1; g[i] = 0; }
    if (!h[size - 1][size - 1]) h[size - 1][size - 1] = 1;
    const dx = solveLinear(h, g);
    const next = rot.map((r, i) => mul(fromAxis(dx[i * 3], dx[i * 3 + 1], dx[i * 3 + 2]), r));
    const nf = f * (1 + Math.max(-0.1, Math.min(0.1, dx[size - 1])));
    const c = cost(next, nf);
    if (c < current) { const done = (current - c) / current < 1e-4; rot = next; f = nf; current = c; lambda /= 4; if (done) break; }
    else { lambda *= 8; if (lambda > 1e6) break; }
  }
  return { rot, f };
}

/** Endereza el horizonte: el «arriba» es el que queda perpendicular a todos los ejes horizontales de las cámaras. */
function straighten(rot: M3[]): M3[] {
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], down = [0, 0, 0], forward = [0, 0, 0];
  for (const r of rot) {
    const x = [r[0], r[3], r[6]];
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i][j] += x[i] * x[j]; down[i] += r[i * 3 + 1]; forward[i] += r[i * 3 + 2]; }
  }
  const e = eigen(m);
  // Con casi una sola dirección de cámara no hay con qué estimar la vertical: se usa la de las fotos.
  let y = (rot.length > 2 && e[1].value > 0.02 * e[2].value ? e[0].vector : down) as number[];
  if (y[0] * down[0] + y[1] * down[1] + y[2] * down[2] < 0) y = y.map((v) => -v);
  const norm = (v: number[]) => { const n = Math.hypot(...v) || 1; return v.map((k) => k / n); };
  y = norm(y);
  const d = forward[0] * y[0] + forward[1] * y[1] + forward[2] * y[2];
  const z = norm(forward.map((v, i) => v - d * y[i]));
  const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const world: M3 = [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]];
  return rot.map((r) => mul(world, r));
}

// ---------- Cámaras ----------

export interface Cameras {
  /** índices de las fotos que se pudieron unir */
  used: number[];
  /** giro cámara → mundo de cada una de `used` */
  rot: M3[];
  /** focal en píxeles de la imagen de análisis */
  focal: number;
  /** tamaño de la imagen de análisis respecto del original */
  scale: number;
}

/** Calcula desde dónde mira cada toma. `focal35`: focal equivalente a 35 mm si la cámara la dice. */
export function solveCameras(shots: Deep[], focal35: number | null, progress: (f: number) => void = () => {}): Cameras {
  if (shots.length < 2) throw new Error("Elige al menos dos fotos que se traslapen.");
  const small = shots.map((s) => downscaleDeep(s, 1000));
  const scale = small[0].width / shots[0].width;
  const feats = small.map((s, i) => { const f = findFeatures(luma(s)); progress((0.5 * (i + 1)) / shots.length); return f; });
  const matched: { a: number; b: number; pts: [number, number, number, number][] }[] = [];
  for (let a = 0; a < shots.length; a++) for (let b = a + 1; b < shots.length; b++) {
    const m = matchFeatures(feats[a], feats[b]);
    if (m.length >= 12) matched.push({
      a, b, pts: m.map(([i, j]) => [feats[a][i].x - small[a].width / 2, feats[a][i].y - small[a].height / 2, feats[b][j].x - small[b].width / 2, feats[b][j].y - small[b].height / 2]),
    });
    progress(0.5 + (0.3 * (a + 1)) / shots.length);
  }
  const long = Math.max(small[0].width, small[0].height), diag = Math.hypot(small[0].width, small[0].height);
  // Sin dato de la cámara se prueban focales típicas y gana la que explica más coincidencias.
  const known = focal35 && focal35 > 5 ? (focal35 * diag) / 43.27 : null;
  const probe = [...matched].sort((x, y) => y.pts.length - x.pts.length).slice(0, 3);
  const candidates = known ? [known] : [0.55, 0.7, 0.85, 1, 1.25, 1.6, 2.2, 3.2].map((k) => k * long);
  let focal = candidates[0], top = -1;
  for (const f of candidates) {
    let score = 0;
    for (const p of probe) { const r = solvePair(p.pts, f, 3); for (const q of r.inliers) score += 1 - reproject(r.rotation, ray(q[0], q[1], f), q[2], q[3], f) / 3; }
    if (score > top) { top = score; focal = f; }
  }
  const pairs: Pair[] = [];
  for (const p of matched) {
    const r = solvePair(p.pts, focal, known ? 3 : 5);
    if (r.inliers.length >= Math.max(12, 8 + 0.2 * p.pts.length)) pairs.push({ a: p.a, b: p.b, pts: r.inliers, rotation: r.rotation });
  }
  if (!pairs.length) throw new Error("No encontré zonas en común entre las fotos. Toma cada una traslapando cerca de un tercio con la anterior.");
  // Árbol de máximas coincidencias desde la pareja más fuerte.
  pairs.sort((x, y) => y.pts.length - x.pts.length);
  const rot = new Map<number, M3>([[pairs[0].a, IDENTITY]]);
  for (;;) {
    const p = pairs.find((q) => rot.has(q.a) !== rot.has(q.b));
    if (!p) break;
    // rotation lleva rayos de `a` a `b`; rot[] va de cámara a mundo
    if (rot.has(p.a)) rot.set(p.b, mul(rot.get(p.a)!, transpose(p.rotation)));
    else rot.set(p.a, mul(rot.get(p.b)!, p.rotation));
  }
  const used = [...rot.keys()].sort((a, b) => a - b);
  const index = new Map(used.map((u, i) => [u, i]));
  const inside = pairs.filter((p) => index.has(p.a) && index.has(p.b)).map((p) => ({ ...p, a: index.get(p.a)!, b: index.get(p.b)! }));
  const refined = refine(used.map((u) => rot.get(u)!), focal, inside, index.get(pairs[0].a)!, !known);
  progress(1);
  return { used, rot: straighten(refined.rot), focal: refined.f, scale };
}

// ---------- Proyección y mezcla ----------

export type Projection = "cylindrical" | "spherical";
export interface PanoOptions { crop: boolean; /** tope de píxeles del resultado */ maxPixels: number }
export interface PanoResult { image: Deep; used: number[]; projection: Projection; focal: number }

export interface Canvas { projection: Projection; scale: number; x0: number; y0: number; width: number; height: number; boxes: { x: number; y: number; w: number; h: number }[] }

/** Tamaño del lienzo y la zona que ocupa cada foto. `focals` son las focales en píxeles de cada original. */
export function layout(cams: Cameras, shots: Deep[], maxPixels: number): Canvas {
  const focal = cams.focal / cams.scale;
  const bounds = cams.used.map((u, i) => {
    const { width: w, height: h } = shots[u], pts: [number, number][] = [];
    for (let k = 0; k <= 32; k++) {
      const t = k / 32;
      for (const [x, y] of [[t * w, 0], [t * w, h], [0, t * h], [w, t * h]]) {
        const d = apply(cams.rot[i], ray(x - w / 2, y - h / 2, focal));
        pts.push([Math.atan2(d[0], d[2]), Math.asin(Math.max(-1, Math.min(1, d[1])))]);
      }
    }
    // el ángulo se mide alrededor del centro de la foto para no partirla en ±180°
    const c = apply(cams.rot[i], [0, 0, 1]), mid = Math.atan2(c[0], c[2]);
    const lon = pts.map((p) => mid + Math.atan2(Math.sin(p[0] - mid), Math.cos(p[0] - mid)));
    const lat = pts.map((p) => p[1]);
    return { lon0: Math.min(...lon), lon1: Math.max(...lon), lat0: Math.min(...lat), lat1: Math.max(...lat) };
  });
  const lat0 = Math.min(...bounds.map((b) => b.lat0)), lat1 = Math.max(...bounds.map((b) => b.lat1));
  const lon0 = Math.min(...bounds.map((b) => b.lon0)), lon1 = Math.max(...bounds.map((b) => b.lon1));
  // El cilindro mantiene rectas las verticales, pero se dispara hacia arriba y abajo.
  const projection: Projection = Math.max(-lat0, lat1) < 1.0 ? "cylindrical" : "spherical";
  const vertical = (lat: number) => (projection === "cylindrical" ? Math.tan(Math.max(-1.35, Math.min(1.35, lat))) : lat);
  const spanX = lon1 - lon0, spanY = vertical(lat1) - vertical(lat0);
  const scale = Math.min(focal, Math.sqrt(maxPixels / (spanX * spanY)));
  const x0 = lon0 * scale, y0 = vertical(lat0) * scale;
  const width = Math.max(1, Math.floor(spanX * scale)), height = Math.max(1, Math.floor(spanY * scale));
  const boxes = bounds.map((b) => {
    const x = Math.max(0, Math.floor(b.lon0 * scale - x0)), y = Math.max(0, Math.floor(vertical(b.lat0) * scale - y0));
    return { x, y, w: Math.min(width, Math.ceil(b.lon1 * scale - x0)) - x, h: Math.min(height, Math.ceil(vertical(b.lat1) * scale - y0)) - y };
  });
  return { projection, scale, x0, y0, width, height, boxes };
}

/** Para cada píxel de una caja del lienzo, dónde leer en la foto; llama `put` también fuera de ella (con borde repetido). */
function warp(canvas: Canvas, box: { x: number; y: number; w: number; h: number }, rot: M3, shot: Deep, focal: number, step: number,
  put: (i: number, sx: number, sy: number, inside: number) => void) {
  const inv = transpose(rot), { width: w, height: h } = shot, cyl = canvas.projection === "cylindrical";
  const bw = Math.ceil(box.w / step), bh = Math.ceil(box.h / step);
  const sin = new Float64Array(bw), cos = new Float64Array(bw);
  for (let x = 0; x < bw; x++) { const lon = (canvas.x0 + box.x + x * step + 0.5) / canvas.scale; sin[x] = Math.sin(lon); cos[x] = Math.cos(lon); }
  for (let y = 0; y < bh; y++) {
    const v = (canvas.y0 + box.y + y * step + 0.5) / canvas.scale;
    const dy = cyl ? v : Math.sin(v), k = cyl ? 1 : Math.cos(v);
    for (let x = 0; x < bw; x++) {
      const dx = sin[x] * k, dz = cos[x] * k;
      const cz = inv[6] * dx + inv[7] * dy + inv[8] * dz;
      let sx = -1, sy = -1, inside = 0;
      if (cz > 0.05) {
        sx = (focal * (inv[0] * dx + inv[1] * dy + inv[2] * dz)) / cz + w / 2 - 0.5;
        sy = (focal * (inv[3] * dx + inv[4] * dy + inv[5] * dz)) / cz + h / 2 - 0.5;
        // distancia al borde de la foto: 0 fuera
        const e = Math.min(sx + 0.5, w - 0.5 - sx) / w, f = Math.min(sy + 0.5, h - 0.5 - sy) / h;
        inside = e > 0 && f > 0 ? e * f * 4 + 1e-6 : 0;
      }
      put(y * bw + x, sx, sy, inside);
    }
  }
}

const bilinear = (d: Deep, x: number, y: number, c: number) => {
  const w = d.width, h = d.height;
  const fx = x < 0 ? 0 : x > w - 1 ? w - 1 : x, fy = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  const x0 = fx | 0, y0 = fy | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0, ax = fx - x0, ay = fy - y0;
  const a = d.data[(y0 * w + x0) * 3 + c], b = d.data[(y0 * w + x1) * 3 + c], e = d.data[(y1 * w + x0) * 3 + c], f = d.data[(y1 * w + x1) * 3 + c];
  return ((a + (b - a) * ax) * (1 - ay) + (e + (f - e) * ax) * ay) / 65535;
};

/** Una ganancia por foto para que coincidan donde se traslapan. */
function exposureGains(canvas: Canvas, cams: Cameras, shots: Deep[], focal: number): number[] {
  const n = cams.used.length, step = Math.max(1, Math.round(Math.sqrt((canvas.width * canvas.height) / 200_000)));
  const full = { x: 0, y: 0, w: canvas.width, h: canvas.height }, cw = Math.ceil(canvas.width / step), ch = Math.ceil(canvas.height / step);
  const maps = cams.used.map((u, i) => {
    const m = new Float32Array(cw * ch).fill(-1);
    warp(canvas, full, cams.rot[i], shots[u], focal, step, (k, sx, sy, inside) => { if (inside > 0) m[k] = 0.2126 * bilinear(shots[u], sx, sy, 0) + 0.7152 * bilinear(shots[u], sx, sy, 1) + 0.0722 * bilinear(shots[u], sx, sy, 2); });
    return m;
  });
  const a = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  const sn = 0.04, sg = 0.25;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue;
    let si = 0, sj = 0, count = 0;
    for (let k = 0; k < maps[i].length; k++) {
      const u = maps[i][k], v = maps[j][k];
      // lo quemado o muy oscuro no sirve para comparar
      if (u > 0.02 && u < 0.97 && v > 0.02 && v < 0.97) { si += u; sj += v; count++; }
    }
    if (count < 20) continue;
    const u = si / count, v = sj / count;
    a[i][i] += count * ((u * u) / (sn * sn) + 1 / (sg * sg)); a[i][j] -= (count * u * v) / (sn * sn); b[i] += count / (sg * sg);
  }
  for (let i = 0; i < n; i++) if (!a[i][i]) { a[i][i] = 1; b[i] = 1; }
  return solveLinear(a, b).map((g) => Math.max(0.5, Math.min(2, g)));
}

/** Une las fotos ya resueltas. */
export function composePanorama(shots: Deep[], cams: Cameras, o: PanoOptions, progress: (f: number) => void = () => {}): PanoResult {
  const canvas = layout(cams, shots, o.maxPixels), focal = cams.focal / cams.scale, n = cams.used.length;
  const { width: W, height: H } = canvas;
  const gains = exposureGains(canvas, cams, shots, focal);
  // Quién manda en cada píxel: la foto para la que está más lejos de su borde.
  const owner = new Int8Array(W * H).fill(-1), bestWeight = new Float32Array(W * H);
  cams.used.forEach((u, i) => {
    const box = canvas.boxes[i];
    warp(canvas, box, cams.rot[i], shots[u], focal, 1, (k, _sx, _sy, inside) => {
      const at = (box.y + ((k / box.w) | 0)) * W + box.x + (k % box.w);
      if (inside > bestWeight[at]) { bestWeight[at] = inside; owner[at] = i; }
    });
  });
  progress(0.15);
  const levels = levelsFor(W, H, 6), align = 1 << (levels - 1);
  const size = [[W, H]];
  for (let l = 1; l < levels; l++) size.push([(size[l - 1][0] + 1) >> 1, (size[l - 1][1] + 1) >> 1]);
  const acc = [0, 1, 2].map(() => size.map(([w, h]) => plane(w, h)));
  const total = size.map(([w, h]) => plane(w, h));
  cams.used.forEach((u, i) => {
    // La caja se amplía para que la mezcla tenga margen y sus niveles caigan en píxeles enteros del lienzo.
    const b = canvas.boxes[i], pad = align * 2;
    const x = Math.max(0, Math.floor((b.x - pad) / align) * align), y = Math.max(0, Math.floor((b.y - pad) / align) * align);
    const box = { x, y, w: Math.min(W - x, Math.ceil((b.x + b.w + pad - x) / align) * align), h: Math.min(H - y, Math.ceil((b.y + b.h + pad - y) / align) * align) };
    const mask = plane(box.w, box.h), pos = new Float32Array(box.w * box.h * 2);
    warp(canvas, box, cams.rot[i], shots[u], focal, 1, (k, sx, sy) => {
      pos[k * 2] = sx; pos[k * 2 + 1] = sy;
      mask.d[k] = owner[(box.y + ((k / box.w) | 0)) * W + box.x + (k % box.w)] === i ? 1 : 0;
    });
    const masks = gaussianPyramid(mask, levels);
    const add = (target: Plane[], source: Plane[], weighted: boolean) => source.forEach((lv, l) => {
      const ox = box.x >> l, oy = box.y >> l, t = target[l], m = masks[l].d;
      for (let yy = 0; yy < lv.h && oy + yy < t.h; yy++) for (let xx = 0; xx < lv.w && ox + xx < t.w; xx++) {
        const k = yy * lv.w + xx;
        t.d[(oy + yy) * t.w + ox + xx] += weighted ? lv.d[k] * m[k] : lv.d[k];
      }
    });
    add(total, masks, false);
    for (let c = 0; c < 3; c++) {
      const ch = plane(box.w, box.h);
      for (let k = 0; k < ch.d.length; k++) ch.d[k] = Math.min(1, bilinear(shots[u], pos[k * 2], pos[k * 2 + 1], c) * gains[i]);
      add(acc[c], laplacianPyramid(ch, levels), true);
      progress(0.15 + (0.75 * (i * 3 + c + 1)) / (n * 3));
    }
  });
  const image = newDeep(W, H);
  for (let c = 0; c < 3; c++) {
    acc[c].forEach((lv, l) => { for (let k = 0; k < lv.d.length; k++) lv.d[k] = total[l].d[k] > 1e-4 ? lv.d[k] / total[l].d[k] : 0; });
    const p = collapse(acc[c]);
    for (let k = 0; k < p.d.length; k++) image.data[k * 3 + c] = owner[k] < 0 ? 65535 : Math.round(Math.min(1, Math.max(0, p.d[k])) * 65535);
  }
  progress(1);
  return { image: o.crop ? cropTo(image, largestRect(owner, W, H)) : image, used: cams.used, projection: canvas.projection, focal: cams.focal };
}

/** El rectángulo más grande sin huecos (`owner` ≥ 0). */
export function largestRect(owner: Int8Array, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const up = new Int32Array(w), stack = new Int32Array(w + 1);
  let best = { x: 0, y: 0, w: 0, h: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) up[x] = owner[y * w + x] >= 0 ? up[x] + 1 : 0;
    let top = 0;
    for (let x = 0; x <= w; x++) {
      const cur = x < w ? up[x] : 0;
      while (top && up[stack[top - 1]] >= cur) {
        const height = up[stack[--top]], left = top ? stack[top - 1] + 1 : 0;
        if (height * (x - left) > best.w * best.h) best = { x: left, y: y - height + 1, w: x - left, h: height };
      }
      stack[top++] = x;
    }
  }
  return best;
}

export function cropTo(d: Deep, r: { x: number; y: number; w: number; h: number }): Deep {
  if (r.w < 8 || r.h < 8 || (r.w === d.width && r.h === d.height)) return d;
  const out = newDeep(r.w, r.h);
  for (let y = 0; y < r.h; y++) out.data.set(d.data.subarray(((r.y + y) * d.width + r.x) * 3, ((r.y + y) * d.width + r.x + r.w) * 3), y * r.w * 3);
  return out;
}

export function stitchPanorama(shots: Deep[], focal35: number | null, o: PanoOptions, progress: (f: number) => void = () => {}): PanoResult {
  const cams = solveCameras(shots, focal35, (f) => progress(f * 0.5));
  return composePanorama(shots, cams, o, (f) => progress(0.5 + f * 0.5));
}
