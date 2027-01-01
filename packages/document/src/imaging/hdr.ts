/**
 * HDR por fusión de exposiciones (Mertens y otros): de cada foto se toma lo mejor expuesto, sin paso
 * intermedio de mapeo de tonos, así que el resultado se ve natural. Todo se calcula en el equipo.
 */
import { newDeep, type Deep } from "./deep";
import { collapse, down, gaussianPyramid, levelsFor, plane, pyramidScratch, type Plane } from "./pyramid";

/** La luz de cada píxel. `out` permite reutilizar un plano: en fotos grandes cada uno son decenas de MB. */
export const luma = (d: Deep, out = plane(d.width, d.height)): Plane => {
  for (let i = 0, j = 0; i < out.d.length; i++, j += 3) out.d[i] = (0.2126 * d.data[j] + 0.7152 * d.data[j + 1] + 0.0722 * d.data[j + 2]) / 65535;
  return out;
};

const percentile = (p: Plane, q: number) => {
  const h = new Uint32Array(1024);
  for (let i = 0; i < p.d.length; i += 3) h[Math.min(1023, Math.max(0, (p.d[i] * 1023) | 0))]++;
  let total = 0, sum = 0;
  for (const n of h) total += n;
  for (let v = 0; v < 1024; v++) if ((sum += h[v]) >= total * q) return v / 1023;
  return 1;
};

/**
 * Desplazamiento (dx, dy) de `img` respecto de `ref` con mapas de la mediana (Ward): no depende de la
 * exposición. Corrige pulso a mano; no corrige giros ni cambios de encuadre grandes.
 */
export function alignOffset(ref: Plane, img: Plane): { dx: number; dy: number } {
  const levels = levelsFor(ref.w, ref.h, 7);
  const a = gaussianPyramid(ref, levels), b = gaussianPyramid(img, levels);
  // La mediana de una foto muy oscura o quemada no separa nada: se usa el mismo percentil útil en las dos.
  const mean = (p: Plane) => { let s = 0; for (const v of p.d) s += v; return s / p.d.length; };
  const mr = mean(ref), mi = mean(img);
  const q = Math.min(mr, mi) < 0.2 ? 0.8 : Math.max(mr, mi) > 0.8 ? 0.2 : 0.5;
  let dx = 0, dy = 0;
  for (let l = levels - 1; l >= 0; l--) {
    dx *= 2; dy *= 2;
    const r = a[l], m = b[l], tr = percentile(r, q), tm = percentile(m, q), step = Math.max(1, Math.floor(Math.sqrt((r.w * r.h) / 250_000)));
    let best = Infinity, bx = dx, by = dy;
    for (let oy = dy - 1; oy <= dy + 1; oy++) for (let ox = dx - 1; ox <= dx + 1; ox++) {
      let diff = 0, n = 0;
      for (let y = 0; y < r.h; y += step) {
        const sy = y + oy;
        if (sy < 0 || sy >= m.h) continue;
        for (let x = 0; x < r.w; x += step) {
          const sx = x + ox;
          if (sx < 0 || sx >= m.w) continue;
          const va = r.d[y * r.w + x], vb = m.d[sy * m.w + sx];
          if (Math.abs(va - tr) < 0.015 || Math.abs(vb - tm) < 0.015) continue; // zona dudosa
          diff += (va > tr) !== (vb > tm) ? 1 : 0; n++;
        }
      }
      // A igualdad, gana el que menos mueve.
      const score = (n ? diff / n : 1) + (Math.abs(ox) + Math.abs(oy)) * 1e-7;
      if (score < best) { best = score; bx = ox; by = oy; }
    }
    dx = bx; dy = by;
  }
  return { dx, dy };
}

/** Desplaza la foto. Con `inPlace` lo hace sobre ella misma, recorriéndola en el orden que no pisa lo que falta. */
function shift(d: Deep, dx: number, dy: number, inPlace: boolean): Deep {
  if (!dx && !dy) return d;
  const { width: w, height: h } = d, out = inPlace ? d : newDeep(w, h), line = new Uint16Array(w * 3);
  for (let n = 0; n < h; n++) {
    const y = dy >= 0 ? n : h - 1 - n, sy = Math.min(h - 1, Math.max(0, y + dy));
    const from = d.data.subarray(sy * w * 3, (sy + 1) * w * 3);
    for (let x = 0; x < w; x++) {
      const sx = Math.min(w - 1, Math.max(0, x + dx)) * 3, o = x * 3;
      line[o] = from[sx]; line[o + 1] = from[sx + 1]; line[o + 2] = from[sx + 2];
    }
    out.data.set(line, y * w * 3);
  }
  return out;
}

/** Cuánto «vale» cada píxel de una foto: contraste, color y estar bien expuesto. */
function weights(d: Deep, g: Plane, out: Plane): Plane {
  const { width: w, height: h } = d;
  luma(d, g);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i * 3;
    const r = d.data[j] / 65535, gg = d.data[j + 1] / 65535, b = d.data[j + 2] / 65535, m = (r + gg + b) / 3;
    const contrast = Math.abs(4 * g.d[i] - g.d[y > 0 ? i - w : i] - g.d[y < h - 1 ? i + w : i] - g.d[x > 0 ? i - 1 : i] - g.d[x < w - 1 ? i + 1 : i]);
    const sat = Math.sqrt(((r - m) ** 2 + (gg - m) ** 2 + (b - m) ** 2) / 3);
    const well = Math.exp(-((r - 0.5) ** 2 + (gg - 0.5) ** 2 + (b - 0.5) ** 2) / (2 * 0.2 ** 2));
    out.d[i] = (contrast + 0.02) * (sat + 0.05) * well + 1e-9;
  }
  return out;
}

/** La luz de `ref` traducida a la exposición de `img` (igualando histogramas). */
function exposureMap(ref: Plane, img: Plane): Float32Array {
  const cdf = (p: Plane) => {
    const h = new Float64Array(256);
    for (const v of p.d) h[Math.min(255, Math.max(0, (v * 255) | 0))]++;
    for (let i = 1; i < 256; i++) h[i] += h[i - 1];
    return h;
  };
  const a = cdf(ref), b = cdf(img), out = new Float32Array(256);
  for (let v = 0, k = 0; v < 256; v++) { while (k < 255 && b[k] < a[v]) k++; out[v] = k / 255; }
  return out;
}

/** Baja el peso de lo que se movió entre fotos (personas, hojas, coches): ahí manda la foto de referencia. */
function deghost(w: Plane, ref: Plane, img: Plane) {
  const map = exposureMap(ref, img);
  let moved = plane(ref.w, ref.h);
  for (let i = 0; i < moved.d.length; i++) {
    const r = ref.d[i];
    // donde la referencia está quemada o ciega no se puede comparar
    if (r < 0.03 || r > 0.97) continue;
    const expected = map[(r * 255) | 0];
    if (expected < 0.04 || expected > 0.96) continue;
    moved.d[i] = Math.min(1, Math.max(0, (Math.abs(img.d[i] - expected) - 0.08) / 0.08));
  }
  // suavizado para que no queden bordes duros alrededor de lo que se movió
  const small = down(down(moved));
  moved = plane(ref.w, ref.h);
  for (let y = 0; y < ref.h; y++) for (let x = 0; x < ref.w; x++) moved.d[y * ref.w + x] = small.d[Math.min(small.h - 1, y >> 2) * small.w + Math.min(small.w - 1, x >> 2)];
  for (let i = 0; i < w.d.length; i++) w.d[i] *= 1 - 0.999 * Math.min(1, moved.d[i] * 2);
}

export interface HdrOptions {
  align: boolean;
  deghost: boolean;
  /** quien llama ya no necesita las fotos: se sustituyen por las alineadas para no tener dos copias */
  release?: boolean;
}
export interface HdrResult { image: Deep; offsets: { dx: number; dy: number }[]; reference: number }

/** Funde 2 o más exposiciones del mismo tamaño. */
export function mergeHdr(shots: Deep[], o: HdrOptions, progress: (f: number) => void = () => {}): HdrResult {
  if (shots.length < 2) throw new Error("Elige al menos dos fotos con distinta exposición.");
  const { width: w, height: h } = shots[0];
  if (shots.some((s) => s.width !== w || s.height !== h)) throw new Error("Las fotos del HDR deben tener el mismo tamaño (misma cámara y orientación).");
  // La referencia es la exposición del medio.
  const gray = plane(w, h);
  const order = shots.map((shot, i) => { let s = 0; for (const v of luma(shot, gray).d) s += v; return [s, i]; }).sort((a, b) => a[0] - b[0]);
  const reference = order[order.length >> 1][1];
  const base = luma(shots[reference]);
  const offsets = shots.map((shot, i) => (o.align && i !== reference ? alignOffset(base, luma(shot, gray)) : { dx: 0, dy: 0 }));
  // La de referencia no se mueve, así que su luz sigue valiendo después de alinear.
  const aligned = shots.map((shot, i) => shift(shot, offsets[i].dx, offsets[i].dy, !!o.release));
  progress(0.15);
  const scratch = plane(w, h);
  const weightOf = (i: number) => {
    const p = weights(aligned[i], gray, scratch);
    if (o.deghost && i !== reference) deghost(p, base, gray);
    return p;
  };
  const total = plane(w, h);
  for (let i = 0; i < aligned.length; i++) { const p = weightOf(i); for (let k = 0; k < total.d.length; k++) total.d[k] += p.d[k]; progress(0.15 + (0.25 * (i + 1)) / aligned.length); }
  const levels = levelsFor(w, h, 9);
  const pyramid = pyramidScratch(w, h, levels);
  const blended = [0, 1, 2].map(() => pyramid.sizes.map(([a, b]) => plane(a, b)));
  const ch = plane(w, h);
  for (let i = 0; i < aligned.length; i++) {
    const p = weightOf(i);
    for (let k = 0; k < p.d.length; k++) p.d[k] /= total.d[k];
    const mask = pyramid.mask(p);
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < ch.d.length; k++) ch.d[k] = aligned[i].data[k * 3 + c] / 65535;
      pyramid.accumulate(blended[c], ch, mask);
      progress(0.4 + (0.55 * (i * 3 + c + 1)) / (aligned.length * 3));
    }
  }
  const image = newDeep(w, h);
  for (let c = 0; c < 3; c++) {
    const p = collapse(blended[c]);
    for (let k = 0; k < p.d.length; k++) image.data[k * 3 + c] = Math.round(Math.min(1, Math.max(0, p.d[k])) * 65535);
  }
  progress(1);
  return { image, offsets, reference };
}
