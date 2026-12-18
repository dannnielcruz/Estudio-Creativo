/** Filtros adicionales (relieve, bordes, remolino, ondas, viñeta, desenfoque radial, mediana). Puros sobre RGBA. */

const luma = (d: Uint8ClampedArray, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Muestreo bilineal de los 4 canales con bordes repetidos. */
function sample(src: Uint8ClampedArray, w: number, h: number, x: number, y: number, out: number[]) {
  x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  for (let c = 0; c < 4; c++) {
    const a = src[(y0 * w + x0) * 4 + c], b = src[(y0 * w + x1) * 4 + c], e = src[(y1 * w + x0) * 4 + c], f = src[(y1 * w + x1) * 4 + c];
    out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
  }
}

/** Relieve direccional: gris medio con luces y sombras según el ángulo (grados) y la profundidad (1..10). */
export function emboss(d: Uint8ClampedArray, w: number, h: number, angle: number, depth: number) {
  const src = new Uint8ClampedArray(d);
  const a = (angle * Math.PI) / 180, dx = Math.round(Math.cos(a)), dy = -Math.round(Math.sin(a));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const p = (clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)) * 4;
    const q = (clamp(y - dy, 0, h - 1) * w + clamp(x - dx, 0, w - 1)) * 4;
    const v = 128 + (luma(src, p) - luma(src, q)) * depth;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  return d;
}

/** Detección de bordes (Sobel): bordes claros sobre negro, o líneas oscuras sobre blanco si `invertir` = 1. */
export function edges(d: Uint8ClampedArray, w: number, h: number, strength: number, invertir: boolean) {
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = luma(d, i * 4);
  const at = (x: number, y: number) => L[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = -at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1) + at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1);
    const gy = -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
    let m = Math.min(255, Math.hypot(gx, gy) * (strength / 100));
    if (invertir) m = 255 - m;
    const i = (y * w + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = m;
  }
  return d;
}

/** Remolino: gira los píxeles alrededor del centro; el giro baja a cero en el borde del radio (% del lado menor). */
export function swirl(d: Uint8ClampedArray, w: number, h: number, angle: number, radiusPct: number) {
  const src = new Uint8ClampedArray(d);
  const cx = w / 2, cy = h / 2, R = (Math.min(w, h) / 2) * (radiusPct / 100);
  const out = [0, 0, 0, 0], rad = (angle * Math.PI) / 180;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
    if (r >= R) continue;
    const t = rad * (1 - r / R) * (1 - r / R), cs = Math.cos(t), sn = Math.sin(t);
    sample(src, w, h, cx + dx * cs - dy * sn, cy + dx * sn + dy * cs, out);
    const i = (y * w + x) * 4;
    d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = out[3];
  }
  return d;
}

/** Ondulación: desplaza cada fila (sinusoide horizontal) y cada columna (vertical) con la amplitud y longitud de onda dadas. */
export function wave(d: Uint8ClampedArray, w: number, h: number, amplitude: number, wavelength: number, both: boolean) {
  const src = new Uint8ClampedArray(d);
  const out = [0, 0, 0, 0], k = (2 * Math.PI) / Math.max(2, wavelength);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x + Math.sin(y * k) * amplitude;
    const sy = both ? y + Math.sin(x * k) * amplitude : y;
    sample(src, w, h, sx, sy, out);
    const i = (y * w + x) * 4;
    d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = out[3];
  }
  return d;
}

/** Viñeta: oscurece (cantidad > 0) o aclara (< 0) hacia las esquinas; `size` = radio claro en % de la diagonal. */
export function vignetteFilter(d: Uint8ClampedArray, w: number, h: number, amount: number, size: number) {
  const cx = w / 2, cy = h / 2, maxR = Math.hypot(cx, cy);
  const inner = (size / 100) * maxR;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x - cx, y - cy);
    if (r <= inner) continue;
    const t = clamp((r - inner) / Math.max(1, maxR - inner), 0, 1), f = t * t * (3 - 2 * t);
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) d[i + c] = amount >= 0 ? d[i + c] * (1 - (amount / 100) * f) : d[i + c] + (255 - d[i + c]) * (-amount / 100) * f;
  }
  return d;
}

/** Desenfoque radial: "zoom" (hacia el centro) o "giro" (alrededor del centro). `amount` = intensidad 1..100. */
export function radialBlur(d: Uint8ClampedArray, w: number, h: number, amount: number, spin: boolean) {
  const src = new Uint8ClampedArray(d);
  const cx = w / 2, cy = h / 2, N = 12, out = [0, 0, 0, 0];
  const s = amount / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy;
    let r = 0, g = 0, b = 0, a = 0;
    for (let k = 0; k < N; k++) {
      const t = (k / (N - 1) - 0.5) * s;
      let sx: number, sy: number;
      if (spin) { const th = t * 0.6, cs = Math.cos(th), sn = Math.sin(th); sx = cx + dx * cs - dy * sn; sy = cy + dx * sn + dy * cs; }
      else { const f = 1 + t * 0.5; sx = cx + dx * f; sy = cy + dy * f; }
      sample(src, w, h, sx, sy, out);
      r += out[0]; g += out[1]; b += out[2]; a += out[3];
    }
    const i = (y * w + x) * 4;
    d[i] = r / N; d[i + 1] = g / N; d[i + 2] = b / N; d[i + 3] = a / N;
  }
  return d;
}

/** Mediana por canal en una ventana (2r+1)²: quita ruido sal y pimienta conservando bordes. */
export function median(d: Uint8ClampedArray, w: number, h: number, radius: number) {
  const r = Math.max(1, Math.min(4, Math.round(radius)));
  const src = new Uint8ClampedArray(d);
  const buf: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 4; c++) {
      buf.length = 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) buf.push(src[(yy * w + xx) * 4 + c]);
      buf.sort((p, q) => p - q);
      d[i + c] = buf[buf.length >> 1];
    }
  }
  return d;
}

/** Mínimo (extiende lo oscuro) o máximo (extiende lo claro) en un cuadrado; separable. Deja el alfa como está. */
export function minMax(d: Uint8ClampedArray, w: number, h: number, radius: number, max: boolean) {
  const r = Math.max(1, Math.min(20, Math.round(radius)));
  const pass = (src: Uint8ClampedArray, horizontal: boolean) => {
    const out = new Uint8ClampedArray(src);
    const len = horizontal ? w : h, lines = horizontal ? h : w;
    for (let line = 0; line < lines; line++) for (let i = 0; i < len; i++) {
      const o = (horizontal ? line * w + i : i * w + line) * 4;
      for (let c = 0; c < 3; c++) {
        let v = max ? 0 : 255;
        for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r); k++) {
          const q = src[(horizontal ? line * w + k : k * w + line) * 4 + c];
          if (max ? q > v : q < v) v = q;
        }
        out[o + c] = v;
      }
    }
    return out;
  };
  d.set(pass(pass(d, true), false));
  return d;
}
