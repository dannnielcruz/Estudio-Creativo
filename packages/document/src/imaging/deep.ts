/**
 * Fotos de 16 bits por canal (RAW, HDR y panoramas): se guardan como PNG de 16 bits dentro del proyecto (las
 * versiones anteriores de la app lo abren igual, a 8 bits) y se revelan sin pasar por 8 bits.
 */
import { Unzlib, Zlib } from "fflate";
import type { Adjustments } from "../types";
import { applyColorOps, developPixel, hasLens, isNeutral, lensSource, prepareDevelop } from "../develop";
import { hasLocalEffect, localMask, type LocalAdjust } from "../localadj";
import { crc32 } from "../motion-export";

/** RGB entrelazado, 3 valores de 16 bits por píxel. */
export interface Deep { width: number; height: number; data: Uint16Array }
export const newDeep = (width: number, height: number): Deep => ({ width, height, data: new Uint16Array(width * height * 3) });

const chunk = (type: string, body: Uint8Array) => {
  const out = new Uint8Array(12 + body.length), v = new DataView(out.buffer);
  v.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  v.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
};

/** Une trozos en un solo bloque (solo cuando hace falta: duplica la memoria de lo que une). */
function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/**
 * El PNG en trozos, comprimido por franjas: nunca hay en memoria una segunda copia de la foto sin comprimir
 * ni una del archivo entero. Los trozos sirven tal cual para un `Blob`.
 */
export function encodePng16Parts(d: Deep): Uint8Array[] {
  const { width: w, height: h, data } = d, row = w * 6, band = Math.max(1, Math.floor(1_000_000 / (row + 1)));
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, w); v.setUint32(4, h); head[8] = 16; head[9] = 2;
  const parts = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10), chunk("IHDR", head)];
  const zip = new Zlib({ level: 1 });
  zip.ondata = (packed) => { if (packed.length) parts.push(chunk("IDAT", packed)); };
  const line = new Uint8Array(row);
  for (let y0 = 0; y0 < h; y0 += band) {
    const rows = Math.min(band, h - y0), raw = new Uint8Array((row + 1) * rows);
    for (let y = 0; y < rows; y++) {
      for (let i = 0, j = (y0 + y) * w * 3; i < row; i += 2, j++) { line[i] = data[j] >> 8; line[i + 1] = data[j] & 255; }
      const at = y * (row + 1);
      raw[at] = 1; // filtro «izquierda»: barato y comprime bien las fotos
      for (let i = 0; i < row; i++) raw[at + 1 + i] = line[i] - (i >= 6 ? line[i - 6] : 0);
    }
    zip.push(raw, y0 + rows >= h);
  }
  parts.push(chunk("IEND", new Uint8Array()));
  return parts;
}
export const encodePng16 = (d: Deep): Uint8Array => join(encodePng16Parts(d));

/** ¿Es un PNG de 16 bits RGB? Basta con su cabecera (los primeros 26 bytes). */
export const isPng16 = (b: Uint8Array) => b.length > 25 && b[0] === 0x89 && b[1] === 0x50 && b[24] === 16 && b[25] === 2;

/** Lee los PNG RGB de 16 bits sin entrelazado (los que escribe esta app). */
export function decodePng16(b: Uint8Array): Deep {
  if (!isPng16(b) || b[28] !== 0) throw new Error("No es una imagen de 16 bits compatible.");
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = v.getUint32(16), h = v.getUint32(20), row = w * 6;
  const out = newDeep(w, h);
  let prev = new Uint8Array(row), line = new Uint8Array(row), y = 0, filled = 0, filter = -1;
  // Se descomprime por trozos y cada renglón se convierte en cuanto está completo.
  const take = (raw: Uint8Array) => {
    for (let at = 0; at < raw.length && y < h; ) {
      if (filter < 0) { filter = raw[at++]; continue; }
      const n = Math.min(row - filled, raw.length - at);
      line.set(raw.subarray(at, at + n), filled);
      at += n; filled += n;
      if (filled < row) continue;
      if (filter) for (let i = 0; i < row; i++) {
        const left = i >= 6 ? line[i - 6] : 0, up = prev[i];
        let p = 0;
        if (filter === 1) p = left;
        else if (filter === 2) p = up;
        else if (filter === 3) p = (left + up) >> 1;
        else if (filter === 4) {
          const c = i >= 6 ? prev[i - 6] : 0, q = left + up - c, a = Math.abs(q - left), bb = Math.abs(q - up), cc = Math.abs(q - c);
          p = a <= bb && a <= cc ? left : bb <= cc ? up : c;
        }
        line[i] += p;
      }
      for (let i = 0, j = y * w * 3; i < row; i += 2, j++) out.data[j] = (line[i] << 8) | line[i + 1];
      [prev, line] = [line, prev];
      y++; filled = 0; filter = -1;
    }
  };
  const unzip = new Unzlib(take);
  for (let at = 8; at + 12 <= b.length; ) {
    const len = v.getUint32(at), type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    // En trozos pequeños para que lo descomprimido no se acumule.
    if (type === "IDAT") for (let k = 0; k < len; k += 65536) unzip.push(b.subarray(at + 8 + k, at + 8 + Math.min(len, k + 65536)));
    if (type === "IEND") break;
    at += 12 + len;
  }
  unzip.push(new Uint8Array(0), true);
  if (y < h) throw new Error("La imagen de 16 bits está incompleta.");
  return out;
}

/** TIFF RGB de 16 bits sin compresión: lo abre cualquier programa de foto o imprenta. */
export function encodeTiff16Parts(d: Deep): Uint8Array[] {
  const bytes = d.data.length * 2, entries = 12;
  const bitsAt = 8 + 2 + entries * 12 + 4, resAt = bitsAt + 6, dataAt = resAt + 16;
  const out = new Uint8Array(dataAt), v = new DataView(out.buffer);
  out.set([0x49, 0x49, 42, 0]); v.setUint32(4, 8, true); v.setUint16(8, entries, true);
  const tags: [number, number, number, number][] = [
    [256, 4, 1, d.width], [257, 4, 1, d.height], [258, 3, 3, bitsAt], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, dataAt],
    [277, 3, 1, 3], [278, 4, 1, d.height], [279, 4, 1, bytes], [282, 5, 1, resAt], [283, 5, 1, resAt + 8], [296, 3, 1, 2],
  ];
  tags.forEach(([tag, type, count, value], i) => {
    const e = 10 + i * 12;
    v.setUint16(e, tag, true); v.setUint16(e + 2, type, true); v.setUint32(e + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(e + 8, value, true); else v.setUint32(e + 8, value, true);
  });
  for (let i = 0; i < 3; i++) v.setUint16(bitsAt + i * 2, 16, true);
  for (const at of [resAt, resAt + 8]) { v.setUint32(at, 300, true); v.setUint32(at + 4, 1, true); }
  // Los píxeles van tal como están en memoria (todos los equipos de la app guardan el byte bajo primero).
  return [out, new Uint8Array(d.data.buffer, d.data.byteOffset, bytes)];
}
export const encodeTiff16 = (d: Deep): Uint8Array => join(encodeTiff16Parts(d));

/** Reduce por promedio de bloques hasta que el lado mayor no pase de `max`. */
export function downscaleDeep(d: Deep, max: number): Deep {
  const k = Math.min(1, max / Math.max(d.width, d.height));
  if (k >= 1) return d;
  const w = Math.max(1, Math.round(d.width * k)), h = Math.max(1, Math.round(d.height * k)), out = newDeep(w, h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * d.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * d.height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * d.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * d.width) / w));
      let r = 0, g = 0, b = 0;
      for (let sy = y0; sy < y1; sy++) for (let sx = x0, i = (sy * d.width + x0) * 3; sx < x1; sx++, i += 3) { r += d.data[i]; g += d.data[i + 1]; b += d.data[i + 2]; }
      const n = (x1 - x0) * (y1 - y0), o = (y * w + x) * 3;
      out.data[o] = Math.round(r / n); out.data[o + 1] = Math.round(g / n); out.data[o + 2] = Math.round(b / n);
    }
  }
  return out;
}

/** Muestra bilineal (en píxeles, con el borde repetido), en 0..1. */
export function sampleDeep(d: Deep, x: number, y: number, c: number): number {
  const w = d.width, h = d.height;
  const fx = x < 0 ? 0 : x > w - 1 ? w - 1 : x, fy = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  const x0 = fx | 0, y0 = fy | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0, ax = fx - x0, ay = fy - y0;
  const a = d.data[(y0 * w + x0) * 3 + c], b = d.data[(y0 * w + x1) * 3 + c], e = d.data[(y1 * w + x0) * 3 + c], f = d.data[(y1 * w + x1) * 3 + c];
  return ((a + (b - a) * ax) * (1 - ay) + (e + (f - e) * ax) * ay) / 65535;
}

/**
 * El desenfoque de 3×3 muestras separadas `k` píxeles, renglón a renglón (pedidos en orden): primero en
 * horizontal y, guardando solo los renglones que hacen falta, en vertical. Da lo mismo que muestrear los nueve.
 */
export function blurRows(src: Deep, k: number): (y: number) => Float32Array {
  const { width: w, height: h, data } = src, keep = 2 * Math.ceil(k) + 3;
  const cache = new Map<number, Float32Array>(), out = new Float32Array(w * 3);
  const clampAt = (v: number, n: number) => (v < 0 ? 0 : v > n - 1 ? n - 1 : v);
  const horizontal = (y: number) => {
    let row = cache.get(y);
    if (row) return row;
    row = cache.size >= keep ? cache.get(cache.keys().next().value!)! : new Float32Array(w * 3);
    if (cache.size >= keep) cache.delete(cache.keys().next().value!);
    const base = y * w * 3;
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (const d of [-k, 0, k]) {
        const at = clampAt(x + d, w), x0 = at | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, a = at - x0;
        const i = base + x0 * 3, j = base + x1 * 3;
        r += data[i] + (data[j] - data[i]) * a; g += data[i + 1] + (data[j + 1] - data[i + 1]) * a; b += data[i + 2] + (data[j + 2] - data[i + 2]) * a;
      }
      row[x * 3] = r; row[x * 3 + 1] = g; row[x * 3 + 2] = b;
    }
    cache.set(y, row);
    return row;
  };
  return (y) => {
    out.fill(0);
    for (const d of [-k, 0, k]) {
      const at = clampAt(y + d, h), y0 = at | 0, y1 = y0 < h - 1 ? y0 + 1 : y0, a = at - y0;
      const top = horizontal(y0);
      for (let i = 0; i < out.length; i++) out[i] += top[i] * (1 - a);
      if (a) { const bottom = horizontal(y1); for (let i = 0; i < out.length; i++) out[i] += bottom[i] * a; }
    }
    for (let i = 0; i < out.length; i++) out[i] /= 9 * 65535;
    return out;
  };
}

/** Un revelado completo a 16 bits, con la misma matemática que la vista previa (incluye detalle local y ruido). */
function developPass(src: Deep, adj: Adjustments, progress: (f: number) => void): Deep {
  const { width: w, height: h } = src, out = newDeep(w, h), ctx = prepareDevelop(adj);
  const lens = hasLens(adj), radius = Math.max(1, Math.max(w, h) / 1500);
  const dn = adj.denoise / 100, sigma = 0.03 + dn * 0.2, step = 1 + dn * 1.5;
  const blur = (x: number, y: number, k: number, c: number) => {
    let s = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += sampleDeep(src, x + i * k, y + j * k, c);
    return s / 9;
  };
  // Sin corrección de lente el desenfoque cae en píxeles enteros: se calcula por renglones, varias veces más rápido.
  const rows = (k: number, used: boolean) => (used && !lens ? blurRows(src, k) : null);
  const forTexture = rows(radius * 0.6, adj.texture !== 0), forSharpen = rows(radius, adj.sharpen > 0), forClarity = rows(radius * 4, adj.clarity !== 0);
  let rowT: Float32Array | undefined, rowS: Float32Array | undefined, rowC: Float32Array | undefined;
  const local = adj.texture !== 0 || adj.sharpen > 0 || adj.clarity !== 0;
  let px = 0, py = 0, s0 = 0, s1 = 0, s2 = 0;
  const detail = (r: number, g: number, b: number): [number, number, number] => {
    const c: [number, number, number] = [r, g, b], s = [s0, s1, s2];
    if (adj.texture) for (let i = 0; i < 3; i++) c[i] += (s[i] - (rowT ? rowT[(px | 0) * 3 + i] : blur(px, py, radius * 0.6, i))) * (adj.texture / 100) * 1.2;
    if (adj.sharpen > 0) for (let i = 0; i < 3; i++) c[i] += (s[i] - (rowS ? rowS[(px | 0) * 3 + i] : blur(px, py, radius, i))) * (adj.sharpen / 100) * 1.5;
    if (adj.clarity) {
      const l = Math.max(0, Math.min(1, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])), mid = 1 - (2 * l - 1) ** 2;
      for (let i = 0; i < 3; i++) c[i] += (s[i] - (rowC ? rowC[(px | 0) * 3 + i] : blur(px, py, radius * 4, i))) * (adj.clarity / 100) * 0.8 * mid;
    }
    return c;
  };
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    rowT = forTexture?.(y); rowS = forSharpen?.(y); rowC = forClarity?.(y);
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, o = (y * w + x) * 3;
      px = x; py = y;
      if (lens) {
        const at = lensSource(adj, u, v);
        px = at.g[0] * w - 0.5; py = at.g[1] * h - 0.5;
        s0 = sampleDeep(src, at.r[0] * w - 0.5, at.r[1] * h - 0.5, 0); s1 = sampleDeep(src, px, py, 1); s2 = sampleDeep(src, at.b[0] * w - 0.5, at.b[1] * h - 0.5, 2);
      } else { s0 = src.data[o] / 65535; s1 = src.data[o + 1] / 65535; s2 = src.data[o + 2] / 65535; }
      if (dn > 0) {
        const c0 = sampleDeep(src, px, py, 0), c1 = sampleDeep(src, px, py, 1), c2 = sampleDeep(src, px, py, 2);
        let t0 = 0, t1 = 0, t2 = 0, ws = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const a = sampleDeep(src, px + i * step, py + j * step, 0), b = sampleDeep(src, px + i * step, py + j * step, 1), c = sampleDeep(src, px + i * step, py + j * step, 2);
          const g = Math.exp(-((a - c0) ** 2 + (b - c1) ** 2 + (c - c2) ** 2) / (2 * sigma * sigma));
          t0 += a * g; t1 += b * g; t2 += c * g; ws += g;
        }
        const m = Math.min(1, dn * 1.2);
        s0 = c0 + (t0 / ws - c0) * m; s1 = c1 + (t1 / ws - c1) * m; s2 = c2 + (t2 / ws - c2) * m;
      }
      // El grano usa la coordenada vertical del sombreador (de abajo arriba).
      const rgb = developPixel([s0, s1, s2], ctx, u, adj.grain ? 1 - v : v, local ? detail : undefined);
      out.data[o] = Math.round(rgb[0] * 65535); out.data[o + 1] = Math.round(rgb[1] * 65535); out.data[o + 2] = Math.round(rgb[2] * 65535);
    }
    if ((y & 63) === 0) progress(y / h);
  }
  applyColorOps(out.data, adj, 65535, 3);
  return out;
}

/** Ajustes globales y locales de Revelado sobre una foto de 16 bits. */
export function developDeep(src: Deep, adj: Adjustments | undefined, local?: LocalAdjust[], progress: (f: number) => void = () => {}): Deep {
  const passes = hasLocalEffect(local) ? local!.filter((l) => l.enabled && !isNeutral(l.adj) && !(l.kind === "brush" && !l.strokes.length)) : [];
  const total = passes.length + 1;
  let out = !adj || isNeutral(adj) ? (passes.length ? { ...src, data: src.data.slice() } : src) : developPass(src, adj, (f) => progress(f / total));
  passes.forEach((l, n) => {
    const dev = developPass(out, l.adj, (f) => progress((n + 1 + f) / total));
    const mask = localMask(l, out.width, out.height);
    for (let i = 0; i < mask.length; i++) {
      const a = mask[i] / 255;
      if (a) for (let c = 0, j = i * 3; c < 3; c++, j++) out.data[j] = Math.round(out.data[j] + (dev.data[j] - out.data[j]) * a);
    }
  });
  progress(1);
  return out;
}

export interface Framing { x: number; y: number; width: number; height: number; rotation?: number }
/**
 * Encuadra la foto como se ve en el lienzo (recorte y enderezado), pero a la resolución del original: devuelve
 * la parte de la capa que cae dentro del lienzo `docW`×`docH`.
 */
export function frameDeep(src: Deep, f: Framing, docW: number, docH: number): Deep {
  const k = src.width / f.width, ky = src.height / f.height;
  const rad = ((f.rotation ?? 0) * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const cx = f.x + f.width / 2, cy = f.y + f.height / 2;
  const hw = (Math.abs(cos) * f.width + Math.abs(sin) * f.height) / 2, hh = (Math.abs(sin) * f.width + Math.abs(cos) * f.height) / 2;
  const x0 = Math.max(0, cx - hw), x1 = Math.min(docW, cx + hw), y0 = Math.max(0, cy - hh), y1 = Math.min(docH, cy + hh);
  const w = Math.max(1, Math.round((x1 - x0) * k)), h = Math.max(1, Math.round((y1 - y0) * ky));
  if (!rad && w === src.width && h === src.height && Math.abs(x0 - f.x) * k < 0.5 && Math.abs(y0 - f.y) * ky < 0.5) return src;
  const out = newDeep(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x0 + (x + 0.5) / k - cx, dy = y0 + (y + 0.5) / ky - cy;
    const sx = (dx * cos + dy * sin + f.width / 2) * k - 0.5, sy = (-dx * sin + dy * cos + f.height / 2) * ky - 0.5;
    const o = (y * w + x) * 3, inside = sx >= -0.6 && sy >= -0.6 && sx <= src.width - 0.4 && sy <= src.height - 0.4;
    for (let c = 0; c < 3; c++) out.data[o + c] = inside ? Math.round(sampleDeep(src, sx, sy, c) * 65535) : 65535;
  }
  return out;
}
