import { featherMask, growMask, maskIsEmpty, trimMask, type Mask } from "./selection";

/**
 * Selección de sujeto local (sin IA): estima el fondo con los colores del borde de la imagen y deja lo que se aparta de él.
 * Funciona bien con fondos lisos o con degradados suaves; con fondos complejos conviene afinar con la varita o el pincel.
 */
export interface SubjectOptions {
  /** 0.3..2: más alto = más sensible (agarra más); 1 = automático */
  sensitivity?: number;
}

const MAX_SIDE = 360;

function downscale(rgba: Uint8ClampedArray, w: number, h: number) {
  const s = Math.min(1, MAX_SIDE / Math.max(w, h)); const sw = Math.max(1, Math.round(w * s)), sh = Math.max(1, Math.round(h * s));
  if (s === 1) return { data: rgba, sw: w, sh: h };
  const out = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    // promedio del bloque que cubre
    const xa = Math.floor((x * w) / sw), xb = Math.max(xa + 1, Math.floor(((x + 1) * w) / sw)), ya = Math.floor((y * h) / sh), yb = Math.max(ya + 1, Math.floor(((y + 1) * h) / sh));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const p = (yy * w + xx) * 4; r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2]; a += rgba[p + 3]; n++; }
    const o = (y * sw + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
  }
  return { data: out, sw, sh };
}

/** Colores dominantes del anillo exterior (hasta 4). */
function borderColors(d: Uint8ClampedArray, w: number, h: number): [number, number, number][] {
  const t = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>(); let total = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= t && y >= t && x < w - t && y < h - t) { x = w - t - 1; continue; }
    const p = (y * w + x) * 4; if (d[p + 3] < 128) continue; total++;
    const key = (d[p] >> 4) * 256 + (d[p + 1] >> 4) * 16 + (d[p + 2] >> 4);
    const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }; e.n++; e.r += d[p]; e.g += d[p + 1]; e.b += d[p + 2]; bins.set(key, e);
  }
  const list = [...bins.values()].sort((a, b) => b.n - a.n);
  const out = list.filter((e, i) => i === 0 || e.n >= total * 0.06).slice(0, 4).map((e) => [e.r / e.n, e.g / e.n, e.b / e.n] as [number, number, number]);
  return out;
}

function otsu(values: Float32Array, max: number): number {
  const bins = new Float64Array(256); for (const v of values) bins[Math.min(255, Math.floor((v / max) * 255))]++;
  const total = values.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * bins[i];
  let wB = 0, sB = 0, best = 0, thr = 0;
  for (let i = 0; i < 256; i++) {
    wB += bins[i]; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sB += i * bins[i]; const mB = sB / wB, mF = (sum - sB) / wF; const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = i; }
  }
  return ((thr + 1) / 255) * max;
}

/** Componentes conexos (4 vecinos) de un binario; devuelve etiquetas y áreas. */
function components(bin: Uint8Array, w: number, h: number) {
  const lab = new Int32Array(w * h); const areas: number[] = [0]; const stack: number[] = [];
  for (let s = 0; s < bin.length; s++) {
    if (!bin[s] || lab[s]) continue; const id = areas.length; let area = 0; stack.push(s); lab[s] = id;
    while (stack.length) {
      const p = stack.pop()!; area++; const x = p % w, y = (p - x) / w;
      if (x > 0 && bin[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack.push(p - 1); }
      if (x < w - 1 && bin[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack.push(p + 1); }
      if (y > 0 && bin[p - w] && !lab[p - w]) { lab[p - w] = id; stack.push(p - w); }
      if (y < h - 1 && bin[p + w] && !lab[p + w]) { lab[p + w] = id; stack.push(p + w); }
    }
    areas.push(area);
  }
  return { lab, areas };
}

/** Promedio 3×3 de un binario y umbral (redondea esquinas y quita pelusa). */
function smooth(bin: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; s += bin[yy * w + xx]; n++; }
    out[y * w + x] = s * 2 > n ? 1 : 0;
  }
  return out;
}

/** Máscara (0/255) del sujeto para una imagen RGBA, o null si no se distingue ninguno. */
export function selectSubject(rgba: Uint8ClampedArray, w: number, h: number, opts: SubjectOptions = {}): Mask | null {
  if (w < 4 || h < 4) return null;
  const { data, sw, sh } = downscale(rgba, w, h);
  const bg = borderColors(data, sw, sh);
  const dist = new Float32Array(sw * sh);
  for (let i = 0; i < dist.length; i++) {
    const p = i * 4; if (data[p + 3] < 128) { dist[i] = 0; continue; }
    if (!bg.length) { dist[i] = 255; continue; }
    let m = Infinity; for (const c of bg) { const d = Math.hypot(data[p] - c[0], data[p + 1] - c[1], data[p + 2] - c[2]); if (d < m) m = d; }
    dist[i] = m;
  }
  // las partes transparentes de la imagen original que no son fondo opaco cuentan como fondo; lo opaco que se aparta, como sujeto
  const sens = Math.min(2, Math.max(0.3, opts.sensitivity ?? 1));
  const thr = Math.min(140, Math.max(16, otsu(dist, 442))) / sens;
  let bin: Uint8Array = new Uint8Array(sw * sh); let count = 0;
  for (let i = 0; i < bin.length; i++) if (dist[i] > thr && data[i * 4 + 3] >= 128) { bin[i] = 1; count++; }
  if (count < sw * sh * 0.004) return null;
  bin = smooth(smooth(bin, sw, sh), sw, sh);
  // se queda con los componentes grandes
  const { lab, areas } = components(bin, sw, sh);
  const largest = Math.max(0, ...areas); if (!largest) return null;
  const keep = new Uint8Array(sw * sh);
  for (let i = 0; i < keep.length; i++) { const a = areas[lab[i]]; if (lab[i] && a >= largest * 0.12 && a >= sw * sh * 0.002) keep[i] = 1; }
  // rellena huecos: el fondo es lo que se alcanza desde el borde sin cruzar el sujeto
  const bgReach = new Uint8Array(sw * sh); const st: number[] = [];
  const push = (p: number) => { if (!keep[p] && !bgReach[p]) { bgReach[p] = 1; st.push(p); } };
  for (let x = 0; x < sw; x++) { push(x); push((sh - 1) * sw + x); } for (let y = 0; y < sh; y++) { push(y * sw); push(y * sw + sw - 1); }
  while (st.length) {
    const p = st.pop()!; const x = p % sw, y = (p - x) / sw;
    if (x > 0) push(p - 1); if (x < sw - 1) push(p + 1); if (y > 0) push(p - sw); if (y < sh - 1) push(p + sw);
  }
  let fg = 0; const filled = new Uint8Array(sw * sh); for (let i = 0; i < filled.length; i++) if (!bgReach[i]) { filled[i] = 1; fg++; }
  if (fg > sw * sh * 0.94 || fg < sw * sh * 0.004) return null;
  // sube a la resolución original con interpolación bilinear y umbral suave
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5)); const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5)); const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const v = (filled[y0 * sw + x0] * (1 - tx) + filled[y0 * sw + x1] * tx) * (1 - ty) + (filled[y1 * sw + x0] * (1 - tx) + filled[y1 * sw + x1] * tx) * ty;
      out[y * w + x] = Math.round(Math.min(1, Math.max(0, (v - 0.5) * 3 + 0.5)) * 255);
    }
  }
  const m = trimMask({ x: 0, y: 0, width: w, height: h, data: out });
  return maskIsEmpty(m) ? null : m;
}

// ---------- Refinar borde ----------

export interface RefineOptions {
  /** px: redondea esquinas y quita pelusa (0..40) */
  smooth: number;
  /** px: pluma (0..80) */
  feather: number;
  /** 0..100: endurece el borde suave */
  contrast: number;
  /** px: negativo contrae, positivo amplía (-40..40) */
  shift: number;
}
export const NO_REFINE: RefineOptions = { smooth: 0, feather: 0, contrast: 0, shift: 0 };

const curve = (m: Mask, k: number): Mask => { const d = new Uint8ClampedArray(m.data.length); for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.max(0, (m.data[i] - 127.5) * k + 127.5)); return trimMask({ ...m, data: d }); };

/** Afina el borde de una máscara: desplazar, suavizar, pluma y contraste (en ese orden). */
export function refineMask(m: Mask, o: RefineOptions, W: number, H: number): Mask {
  let r = m;
  const shift = Math.round(Math.max(-40, Math.min(40, o.shift))); if (shift) r = growMask(r, shift, W, H);
  const sm = Math.round(Math.max(0, Math.min(40, o.smooth))); if (sm && !maskIsEmpty(r)) r = curve(featherMask(r, sm, W, H), 12);
  const fe = Math.round(Math.max(0, Math.min(80, o.feather))); if (fe && !maskIsEmpty(r)) r = featherMask(r, fe, W, H);
  const co = Math.max(0, Math.min(100, o.contrast)); if (co && !maskIsEmpty(r)) r = curve(r, 1 + (co / 100) * 7);
  return r;
}

/** Máscara a partir del canal alfa de una imagen RGBA (p. ej. el resultado de «quitar fondo»); null si casi no hay nada opaco. */
export function maskFromAlpha(rgba: Uint8ClampedArray, w: number, h: number): Mask | null {
  const data = new Uint8ClampedArray(w * h); let n = 0;
  for (let i = 0; i < data.length; i++) { const a = rgba[i * 4 + 3]; data[i] = a; if (a > 127) n++; }
  if (n < w * h * 0.004) return null;
  const m = trimMask({ x: 0, y: 0, width: w, height: h, data });
  return maskIsEmpty(m) ? null : m;
}
