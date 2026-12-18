/**
 * Aproximación de CMYK para vista de prueba (sin perfiles ICC): conversión con sustitución de gris (GCR),
 * límite de tinta total y tintas que no llegan al brillo de la pantalla. Sirve para anticipar colores
 * que se apagan al imprimir; no sustituye a una prueba de imprenta.
 */
export interface Cmyk { c: number; m: number; y: number; k: number } // 0..1

/** Cobertura total máxima (suma de C+M+Y+K) típica de offset en papel estucado: 300 %. */
export const TOTAL_INK = 3;

export function rgbToCmyk(r: number, g: number, b: number): Cmyk {
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const k = 1 - Math.max(rr, gg, bb);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 1 };
  let c = (1 - rr - k) / (1 - k), m = (1 - gg - k) / (1 - k), y = (1 - bb - k) / (1 - k);
  let kk = k;
  const total = c + m + y + kk;
  if (total > TOTAL_INK) {
    // Se baja el CMY y se compensa con negro, como haría un perfil real.
    const f = (TOTAL_INK - kk) / (c + m + y);
    c *= f; m *= f; y *= f;
  }
  return { c, m, y, k: kk };
}

/** Color en pantalla que daría esa tinta: las tintas reales absorben menos que el 100 % ideal. */
export function cmykToRgb({ c, m, y, k }: Cmyk): [number, number, number] {
  const ch = (v: number) => 255 * (1 - Math.min(1, v * 0.92)) * (1 - Math.min(1, k * 0.94));
  return [Math.round(ch(c)), Math.round(ch(m)), Math.round(ch(y))];
}

/** Pasa un color RGB por CMYK y de vuelta: lo que se vería impreso. */
export function proofRgb(r: number, g: number, b: number): [number, number, number] {
  return cmykToRgb(rgbToCmyk(r, g, b));
}

/** Aplica la prueba a datos RGBA (en su sitio). Devuelve cuántos píxeles cambian de forma notable. */
export function proofImageData(data: Uint8ClampedArray, tolerance = 24): number {
  let off = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const [r, g, b] = proofRgb(data[i], data[i + 1], data[i + 2]);
    if (Math.abs(r - data[i]) + Math.abs(g - data[i + 1]) + Math.abs(b - data[i + 2]) > tolerance) off++;
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
  }
  return off;
}

/** Texto corto «C 12 M 80 Y 0 K 3» (porcentajes). */
export const cmykLabel = ({ c, m, y, k }: Cmyk) =>
  `C ${Math.round(c * 100)} M ${Math.round(m * 100)} Y ${Math.round(y * 100)} K ${Math.round(k * 100)}`;
