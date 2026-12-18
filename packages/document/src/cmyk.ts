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

/** CMYK de 8 bits por canal con la aproximación propia (transparencia aplanada sobre blanco). */
export function approxCmykBytes(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const out = new Uint8Array((rgba.length / 4) * 4); let o = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    const c = rgbToCmyk(rgba[i] * a + 255 * (1 - a), rgba[i + 1] * a + 255 * (1 - a), rgba[i + 2] * a + 255 * (1 - a));
    out[o++] = Math.round(c.c * 255); out[o++] = Math.round(c.m * 255); out[o++] = Math.round(c.y * 255); out[o++] = Math.round(c.k * 255);
  }
  return out;
}

/**
 * TIFF CMYK sin compresión (baseline, little-endian, un solo bloque) a partir de píxeles RGBA.
 * Los píxeles transparentes se aplanan sobre blanco. Con `opts.cmyk` se usan esos canales ya convertidos (p. ej. con un perfil ICC) y con `opts.icc` se incrusta el perfil (etiqueta 34675). El valor 255 es tinta completa. Conversión aproximada
 * (sin perfil ICC); el archivo declara `InkSet` CMYK para que Photoshop, Affinity o InDesign lo abran como CMYK.
 */
export function encodeTiffCmyk(
  rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, dpi = 300,
  opts: { cmyk?: Uint8Array; icc?: Uint8Array } = {},
): Uint8Array {
  const dataLen = width * height * 4;
  const icc = opts.icc && opts.icc.length ? opts.icc : null;
  const entries = icc ? 14 : 13, ifdOff = 8, ifdLen = 2 + entries * 12 + 4;
  const bpsOff = ifdOff + ifdLen, resOff = bpsOff + 8, iccOff = resOff + 16, dataOff = iccOff + (icc ? icc.length + (icc.length % 2) : 0);
  const out = new Uint8Array(dataOff + dataLen); const v = new DataView(out.buffer);
  out[0] = 0x49; out[1] = 0x49; v.setUint16(2, 42, true); v.setUint32(4, ifdOff, true);
  v.setUint16(ifdOff, entries, true);
  let p = ifdOff + 2;
  const tag = (id: number, type: 3 | 4 | 5 | 7, count: number, value: number) => {
    v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(p + 8, value, true); else v.setUint32(p + 8, value, true);
    p += 12;
  };
  tag(256, 4, 1, width); tag(257, 4, 1, height); tag(258, 3, 4, bpsOff); tag(259, 3, 1, 1); tag(262, 3, 1, 5);
  tag(273, 4, 1, dataOff); tag(277, 3, 1, 4); tag(278, 4, 1, height); tag(279, 4, 1, dataLen);
  tag(282, 5, 1, resOff); tag(283, 5, 1, resOff + 8); tag(296, 3, 1, 2); tag(332, 3, 1, 1);
  if (icc) tag(34675, 7, icc.length, iccOff);
  v.setUint32(p, 0, true);
  for (let i = 0; i < 4; i++) v.setUint16(bpsOff + i * 2, 8, true);
  v.setUint32(resOff, dpi, true); v.setUint32(resOff + 4, 1, true); v.setUint32(resOff + 8, dpi, true); v.setUint32(resOff + 12, 1, true);
  if (icc) out.set(icc, iccOff);
  if (opts.cmyk) { out.set(opts.cmyk.subarray(0, dataLen), dataOff); return out; }
  let o = dataOff;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    const c = rgbToCmyk(rgba[i] * a + 255 * (1 - a), rgba[i + 1] * a + 255 * (1 - a), rgba[i + 2] * a + 255 * (1 - a));
    out[o++] = Math.round(c.c * 255); out[o++] = Math.round(c.m * 255); out[o++] = Math.round(c.y * 255); out[o++] = Math.round(c.k * 255);
  }
  return out;
}

/** Modo de color del documento (ADR 0026): ausente = RGB. Devuelve el mismo objeto si no cambia nada. */
export function setColorMode<T extends { colorMode?: "cmyk" }>(doc: T, mode: "rgb" | "cmyk"): T {
  if (mode === "cmyk") return doc.colorMode === "cmyk" ? doc : { ...doc, colorMode: "cmyk" };
  if (!doc.colorMode) return doc;
  const { colorMode: _drop, ...rest } = doc;
  return rest as T;
}
